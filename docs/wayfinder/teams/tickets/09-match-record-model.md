---
status: open
type: grilling
blocked_by: []
---

## Question

Define Novastack's own normalized **Match record**, the common denominator across sims. The research
found no shared replay format and different card-ID schemes per sim (`docs/research/cyberpunk-sim-replays.md`),
so the record is ours and adapters map into it. Use `/domain-modeling`; add terms to `CONTEXT.md`
("Match" is already Melee's word for a Tournament round pairing, so name this to avoid the clash: e.g.
**Game Record**).

Decide:

- **Fields.** Result, first or second player, turns, own Legend trio, opponent Legend trio, own deck link
  (nullable), source sim, source id, played-at, optional opponent label. Which are required for a
  record to be useful, since only some sims give decklists.
- **What is stored.** Normalized record only, or the raw replay too? Raw blobs are large relative to D1
  limits and carry the opponent's information. Recommend normalized record only, parsed in the browser,
  with the raw file discarded.
- **Privacy scope.** A game belongs to its recorder. Which Teams can see it? swuforge's "recording
  scope" decouples where a deck is filed from which teams a game counts for; recommend a per-record
  list of Teams, default none, so joining a Team never retroactively exposes history.
- **Trust.** The Cyberdeck Tools replay carries an unkeyed SHA-256 digest, so it is forgeable. Decide
  whether records are self-reported (and labelled so) or whether anything verifies them. Recommend
  self-reported, never shown as "verified", and never used for ranking.
- **Deck linking.** By Legend trio plus deck name against the user's own decks, with a manual override.
- Retention and deletion: a user can delete a record and all of theirs; account deletion removes them.

## Resolution

_(open)_
