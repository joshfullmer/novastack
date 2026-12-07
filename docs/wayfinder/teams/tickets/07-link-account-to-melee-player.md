---
status: closed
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

Settled with the user, 2026-12-07 (grilling). **Build is ticket 14.**

**What the research found**

- **swuforge** ingests no tournaments and has no identity linking to copy (its only Melee mention is a decklist export).
- **hri.gg** (Holocron Rating Index, ratings for Star Wars: Unlimited from Melee) keys players by Melee **username**
  (`/players/{username}`). Profiles have "Claim this profile", which leads to an email-and-password sign-up carrying
  `return_to_claim=<username>`; how ownership is verified is not stated anywhere public. Its Teams are managed by a "team
  manager" account entering a roster, not by players proving identity. **Renames are handled by hand:** its changelog
  (2026-11-20, v6.158.0) says "24 players who renamed on Melee had their history split across two rows; we merged them",
  that it happens "often to add a team tag", and that one proposed pair was left apart because "both names are still live
  on Melee, so they are two people". Its feedback form has "Melee change" and "Merge accounts" options a maintainer acts on.
  **Players adding a team tag is exactly what teams will do**, which is the case a self-serve alias covers.
- **CyberpunkTCG.com** has an official Melee link ("Connect Melee" / "Cyberpunk TCG ID" in Melee's game-specific info,
  shared with WeirdCo on registration), but nothing we ingest carries that id, and no public API or OAuth for third parties
  was found. If one exists it would be real proof; ticket 11's outreach now asks.
- **Melee refuses an automated read of a profile page** (one request, HTTP 403), so "put a code in your profile and we
  check it" is not buildable. Melee's help pages do not say whether an old username is released for reuse.

**Decisions**

- **Claim method: account-wide, self-declared.** An account types a Melee username on its Account page; no proof. Matching is
  `lower(players.username) = lower(link.username)`, so every stored Standing and Tournament Deck under it matches at once, with
  no backfill. Self-declared is the deliberate trade: cheapest, and the harm is bounded by the rules below.
- **Cardinality.** An account holds **several** usernames (renames); a username belongs to **at most one** account, first claim
  wins. A small cap per account (5) stops one account hoarding names.
- **Contesting is by hand.** A claimed name offers "Dispute this", which records a report with both accounts and tells the
  operator. The link stays and shows as **disputed**. The operator decides by evidence only the real owner has (a screenshot
  of their Melee account settings), and moves or removes the link. Volume will be tiny; automating it (an event display-name
  code the ingest can verify) is the upgrade if disputes become frequent, and is not built now.
- **Renames.** Someone who renames on Melee **adds the new name and keeps the old**, so the history joins; nothing is
  detected automatically (a Melee `Player.ID` is per event, so there is nothing to follow). The Account panel says so, the way
  hri.gg's feedback form has to be asked.
- **Moving a name between accounts.** Unlinking is instant and frees the name for anyone to claim. If the old account is gone
  or unreachable, dispute it. No transfer handshake: the dispute path covers the case.
- **Privacy.** A link is **never public**. A claimant's Standings are already public on Novastack; what a link adds is "this
  account is that player", which only teammates see. Unlinking removes the person's results from their teams' views.
- **Who appears in a team's tournament views: Owners and Competitors only.** Joining as a Competitor means the results are the
  team's, so a linked account's results show with no per-team opt-in. A **Viewer never appears**, linked or not: Viewers are
  followers, and the roster is tiered so Viewers are not shown to each other. Leaving the team, a demotion to Viewer, or
  unlinking removes someone.
- **Out of scope.** Placeholder players (no username, 1 of 4,548) and roster entries for players with no account.

**Accepted risk**

If Melee releases an old username for reuse, a stranger who takes it would have the old holder's history attach to whoever
claims it. Unverifiable from public docs; the dispute path is the remedy, and a link records when it was claimed so the
operator can see the order.

**How a dispute is ruled in practice:** `docs/runbooks/melee-link-disputes.md`.

**To check when building:** there is no index on `players.username` (only the primary key), so matching needs an expression
index on `lower(username)`; re-run the recurrence counts on prod (the 297-event figures are local).
