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

## Resolution

_(open)_
