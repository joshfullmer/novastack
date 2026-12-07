---
status: open
type: task
blocked_by: [13-results-only-tournaments]
---

## Question

Build what ticket 13 settled: keep every event with no published decklists, in full, marked results-only, without
changing any statistic that is about decks.

- **Schema, additive** (`drizzle/0019_*`): `tournaments.results_only` integer boolean, `NOT NULL DEFAULT 0`. Check the
  `ALTER TABLE ADD COLUMN ... DEFAULT` is accepted by D1 and rewrites nothing. Pin it in a migration spec.
- **Ingest** (`src/lib/tournaments/ingest.ts`): an option meaning "this event was already refused for having no lists, keep
  it as results-only". With it, an event that shows no list is **built without decks and marked**, skipping the
  per-player list check and the decklist fetch; an event that does show lists is an ordinary ingest. Without the option
  nothing changes (a refusal stays a refusal). `checkTournament` and `reviewDecks` must accept a deckless event.
- **Writer** (`src/lib/tournaments/sql.ts`): writes `results_only`; `diffAgainstStored` and the promote path compare it;
  `--force` clears it when lists have appeared. The `--promote` copy names its columns (see ticket 08).
- **CLI** (`scripts/melee.ts`): `--pending --results-only` ingests the **lapsed** ids as results-only (today they are kept
  but never retried), removing each on success; a lapsed id that now has lists is an ordinary ingest. The request budget per
  run is unchanged. `scripts/melee-cron.sh` passes it only when `MELEE_RESULTS_ONLY=1`.
- **Every query that is about decks ignores results-only events**: `tournament-stats.ts`, `tournament-decks.ts`,
  `tournaments.ts` (event list, counts, kinds), mirrors, trends, card usage, matchups. Prove it with a test that seeds
  a results-only event and asserts every exported read function returns exactly what it returned without it, except the
  event's own page and the Team views.
- **Event page** opens a results-only event and says no lists were published; the Team Tournaments tab needs no change but
  gets a test.
- **Cost**: re-run the scale audit (`TOURNAMENT_SCALE`) with results-only events in the corpus before the backfill, and
  report `rows_read` after the first production batch.
- Update `docs/spec/tournaments.md` (§4.1 and §7.5: the decision is reversed, with the date) and
  `docs/runbooks/melee-cron.md` (how to run the backfill, what it costs, how to stop it).

## Resolution

_(open)_
