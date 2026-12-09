---
status: open
type: task
blocked_by: [09-match-record-model]
---

## Question

Build a client-side importer for Cyberdeck Tools "Save Replay File" JSON
(`format: "cyberpunk-tcg-replay"`, `schemaVersion: 2`, snapshot and patch timeline, per
`docs/research/cyberpunk-sim-replays.md`).

**Blocked on a real sample.** The research read the published client bundle, not a real file, so the
schema is a reading of minified code and the recorder-perspective event stream is unverified. First
step: get one or two real exported replays (the user can export them from the sim; they are the user's
own games) and write the schema from the files, not the bundle. Without that, do not build.

Then:

- Parse in the browser, validate with valibot (as `DeckVersionPayloadSchema` does), reject unknown
  `schemaVersion` with a clear message rather than guessing. The format can change under us; version
  the adapter.
- Map card ids to Novastack slugs (Cyberdeck Tools uses set codes; `docs/research/cyberpunk-sim-replays.md`
  notes the mismatch) and report unresolved ids instead of dropping them silently.
- Output a Game Record per ticket 09; show a preview before saving, in the spirit of the collection
  import's dry run.
- A second adapter (PUNKSIM replay key, JSONL) is a stretch goal; it carries no decklists and few human
  games, so it is low value.
- Check Cyberdeck Tools' terms before shipping: they ban "unauthorized automation" but say nothing
  about a user uploading their own file; get the dev's blessing anyway (ticket 11).

## Update 2026-12-09: a second source turned up, and it changes the first step

The user supplied a real replay, but from **ChoomBattler** (choombattler.com), not Cyberdeck Tools. Findings are in
`docs/research/choombattler-replays.md`. In short:

- It is a seed plus an action log, as JSON, with winner, turn count, both Legend trios, display names, format and the
  match it belongs to. Decklists are **partial**: cards not yet seen in play are the literal `hidden-card` unless their owner
  reveals them. Card ids are ChoomBattler's own (`cb-…`).
- It is readable with no login through a public API call, **but its About page forbids collecting "games, replays or other
  data with a script"**. A Novastack server or extension reading replays by link is therefore not allowed without the
  operator's agreement, and there is no download button for a user to export a file. (Two API calls were made to learn the
  shape, before the rules were read; see the note.)
- So for ChoomBattler **nothing is built until ticket 11 gets an answer**. It becomes a second adapter if they agree
  (a pasted link read in the user's own browser, or an export they add).
- The Cyberdeck Tools part of this ticket is unchanged and still needs a real file from that sim.
- Neither format yet has a sample that fits ticket 09's "own deck link" field better than "Legend trio plus a name":
  design the Game Record so the decklist is optional and may be partial.

## Resolution

_(open)_
