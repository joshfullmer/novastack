---
status: accepted
---

# Night City's Most Wanted is a curated, dated log, judged against a day

WeirdCo's ban list (announced 2026-12-04) has three properties the data model has to carry: changes are
announced about two weeks before they take effect, a card's Heat can move, and a card can come back. The
source API's `legality` carries none of it — no dates, no Heat, no reason code.

We keep a **curated log of changes** in `src/lib/cards/most-wanted-list.ts` — one entry per card per
announcement, append-only — and compute everything as a pure function of `(log, today)`. Nothing is written
into `cards.json`, and `today` is always a parameter (default: UTC, `YYYY-MM-DD`).

## Considered Options

- **A field on `Card`, filled by ingest.** Rejected: a ban would need an ingest run (images and all) instead
  of an edit, and it would bake one day's answer into the snapshot — wrong the next morning.
- **A D1 table, like `metas`.** Rejected for now: a list that changes a few times a year and needs a deploy
  anyway gains nothing from a database, and a table would need an additive production migration to start
  with. Revisit if bans ever need to be edited without a deploy.
- **A boolean `banned` plus a separate "banned soon" list.** Rejected: Heat changes, lifts and re-bans would
  each be a special case. A log of dated changes covers all of them with one rule: the latest change in effect
  is the standing, the next one announced is the primer.

## Consequences

- A ban is one append and a commit. `most-wanted.spec.ts` validates the real list on every CI run, and the
  daily ingest run, so a typo'd slug fails a build rather than a visitor.
- The edge cache (`s-maxage=3600`) bounds how late a change shows; fine for something announced two weeks ahead.
- The effective time and zone are assumed (UTC midnight). If WeirdCo says otherwise, `todayIso()` is the only
  place that changes.
- The e2e `mock-ban` project swaps the list at build time rather than through a runtime flag, so production
  has no switch to leave on.
