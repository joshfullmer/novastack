---
status: open
type: grilling
blocked_by: []
---

## Question

Phase B depends on knowing which Melee **player** is which Novastack **account**, and nothing links
them today.

**Fact found 2026-12-07 (`docs/spec/tournaments.md` §3.1): `Player.ID` is not a person.** It is a
per-event registration id: none of 4,548 ids in 297 ingested events recurs, while 531 usernames recur under
different ids. So there is no cross-event player row to claim. The claim key is the Melee **`Username`**,
compared case-insensitively, and:

- **Retroactive matching is free.** Once an account proves a username, every stored Standing and
  Tournament Deck under it matches with `lower(players.username) = lower(link.username)`. No backfill;
  the rows already exist. Check for an index on `lower(username)` (none known).
- **A Melee username can be changed.** History stored under the old name will not match the new one, and
  we hold no id that links them. So a link is an **alias**, not an identity: an account may hold
  several, each proven separately, so a renamed player adds their new name and keeps the old.
  Proof-of-control is what makes adding aliases safe.
- **Unknown, check before building:** whether Melee ever releases an old username for reuse (if it does,
  an unclaimed old name could attach someone else's history to a new claimant), and whether Melee shows
  a changed name on old events (our rows are frozen as ingested, so they would not follow).
- **Placeholders have no key.** 1 of 4,548 here. A `__placeholder__` player's display name is free text
  and cannot be matched; the only route is an Owner attaching one registration by hand, with no history.
- The 297-event figures come from the local dev database. Re-run the counts on prod.

Decide, using `/grilling`:

- **Claim method.** Self-declared (type your Melee username, no proof), proof by a code placed in a
  Melee profile or deck name, or an admin-confirmed claim. Recommend proof-of-control, because a team
  roster built on unverified claims lets anyone attach to someone else's results.
- **Cardinality.** Several usernames to one account (renames), but one username to at most one account:
  first proven claim wins, with a way to dispute. Recommend this; confirm.
- **Privacy.** Standings are already public on Novastack. Does linking add anything private? Can a
  linked player unlink, and what happens to team views that listed them?
- **Unclaimed players** stay as they are; a Team roster entry for a player with no account is out of
  scope unless a use case appears.
- Whether this is worth doing for Phase B alone, or whether a Team's tournament view should key off
  Melee usernames entered by the Owner without accounts at all (simpler, weaker). `Player.ID` is no
  longer an option: it cannot follow a person.

If the answer is a build, add the schema (additive) and the claim flow as a follow-on ticket.

## Resolution

_(open)_
