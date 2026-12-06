---
status: open
type: grilling
blocked_by: []
---

## Question

Phase B depends on knowing which Melee **player** is which Novastack **account**, and nothing links
them today. `players` is keyed by Melee's `Player.ID`, with `username` null for `__placeholder__` and a
free-text display name that is not unique (`docs/spec/tournaments.md` §"Key people by playerId, never
username").

Decide, using `/grilling`:

- **Claim method.** Self-declared (type your Melee username, no proof), proof by a code placed in a
  Melee profile or deck name, or an admin-confirmed claim. Recommend proof-of-control, because a team
  roster built on unverified claims lets anyone attach to someone else's results.
- **Cardinality.** One account to one player, or several (people re-register on Melee)? A player claimed
  by two accounts?
- **Privacy.** Standings are already public on Novastack. Does linking add anything private? Can a
  linked player unlink, and what happens to team views that listed them?
- **Unclaimed players** stay as they are; a Team roster entry for a player with no account is out of
  scope unless a use case appears.
- Whether this is worth doing for Phase B alone, or whether a Team's tournament view should key off
  Melee `Player.ID` entered by the owner without accounts at all (simpler, weaker).

If the answer is a build, add the schema (additive) and the claim flow as a follow-on ticket.

## Resolution

_(open)_
