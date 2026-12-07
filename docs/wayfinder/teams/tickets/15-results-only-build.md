---
status: closed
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

Built, 2026-12-07. **Migration `0019_results_only` is applied to the local database only; apply it, with 0017 and 0018,
to production before deploying or running a `--remote` backfill.** Nothing has been ingested into production.

- **Schema**: `tournaments.results_only` (`NOT NULL DEFAULT false`, so every stored event stays "has decks") and
  `tournaments_results_only_idx (results_only, starts_at)`. `migration-results-only.spec.ts` pins both, and the local D1
  (workerd) applied it, leaving all 297 events at 0.
- **Ingest**: `ingestTournament(..., { resultsOnly: true })` keeps an event that shows no list, built without decks and marked,
  **without asking Melee about each player again** (the earlier refusal did); an event that does show a list is an ordinary
  ingest, so a late list is never discarded. Without the option, a refusal is unchanged. 7 new tests.
- **CLI**: `--pending --results-only` takes the **lapsed** no-list ids, newest first, within the request budget;
  `pnpm melee <id> --results-only` does one. `melee-cron.sh` passes it only if `MELEE_RESULTS_ONLY=1`. The writer, `--check`
  and `--promote` carry the column (tested: write, rewrite when lists turn up, `--check` notices a wrong mark).
- **Run for real** against Melee into a throwaway local database: `pnpm melee 522587 --results-only` took **6 requests** and
  stored 7 standings and 12 matches, marked, no decks; `--pending --results-only --max-requests 24` kept three more
  newest-first and stopped at the budget, saying so. The repo's pending file was not touched (a first run did forget 522587
  from it; reverted).
- **Exclusion is proven, not asserted**: `results-only-exclusion.spec.ts` seeds the same ordinary events with and without
  results-only neighbours and compares every exported read function of the three tournament query modules (all equal), plus
  the event list, its counts and kinds. The event page opens a results-only event ("No lists were published...").
- **Cost** (scale audit, 300 ordinary + 3,000 results-only events, 281k matches against 25k): found first that the matchup
  matrix went 28 to 100 ms because it read every match; **`tournaments_results_only_idx` fixed it and every other query**, which
  are now within ~10% of the numbers without results-only events and scan none of the tables that grew
  (`results-only-exclusion.spec.ts` pins "no scan of matches, standings or players"). Two other fixes I tried, a
  `CROSS JOIN` on the deck list and a `tournament_id IN (...)` on matches, turned out to be unnecessary once the index
  existed, and were removed.
- Team views include results-only events (tested). Spec §4.1 and §7.5 updated with the reversal;
  `docs/runbooks/melee-cron.md` has the backfill, its cost and how to stop it.

**Not done**: the backfill itself (yours to run, in batches), a re-check for lists on a stored results-only event beyond
`--force`, and anything that _uses_ the matches of these events (ratings, head-to-head, round tables).
