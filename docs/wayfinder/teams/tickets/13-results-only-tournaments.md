---
status: closed
type: grilling
blocked_by: []
---

## Question

Today an event where no player has a readable decklist is **not ingested** (`docs/spec/tournaments.md`
§4.1 and §7.5, decision 2026-11-16: every page is built around decks, so there is no results-only path
and no `--no-decks`). For a Team's tournament views that drops a Competitor's results at any event whose
organizer never published lists. Reopen the decision, with the evidence below, and decide whether to
change the ingest.

**Measured 2026-12-07, on the local files only (re-measure on prod):**

- Stored: 297 events, 4,548 players; about 20% of those players have no deck (`standings.deck_guid`
  is null). A mixed event is already ingested, so a Competitor who didn't publish there is counted.
- Refused as "no decklists" and waiting in `scripts/melee-pending.json`: **3,041 events covering about
  33,000 players**, roughly ten times what is stored. The file holds everything `--discover` found, so
  many are small locals; how many matter to Teams is unknown.
- The job gives up on an event 3 days after it took place (§4.5).

**What the change would involve (a starting point, not a decision):**

- The schema mostly allows it: `standings.deck_guid` is already nullable. The `has_decks` flag was removed
  with the original decision, so a results-only marker has to come back (additive column on
  `tournaments`, default meaning "has decks" so existing rows are untouched).
- Ingest writes standings and matches for an event with no readable list once the 3-day window lapses,
  marked results-only. If lists appear later, a `--force` rewrite fills the decks in and clears the mark.
- Every deck, Legend and meta query must ignore results-only events. The matchup code already excludes
  matches whose player has no deck and counts them; check that the other aggregates do the same.
- Cost: about ten times the rows (players, standings, matches). Re-read `docs/research/scale-audit.md`
  and measure `rows_read` and write volume before backfilling thousands of events.
- Reverses a written decision, so the spec (§4.1, §7.5) must be updated.

**Decide:**

- Ingest every results-only event, or only events involving a username that has been linked (ticket 14 holds the list)? The
  second avoids the growth but needs a way to find a player's events on Melee. Nothing in the repo
  shows one; `Player/GetPlayerDetails?id=` is only known to return `decklists[]`. Look for it.
- Whether a Team view shows results-only events at all in a first version, or just states "events with
  no published lists aren't counted" (the minimum honesty either way).
- Whether the per-event results (rank, record) are shown in the same place as deck-bearing ones, or
  apart.

## Resolution

Settled with the user, 2026-12-07 (grilling). **Build is ticket 15.**

**Evidence gathered**

- Of the 3,041 refused events, **2,788** were turned away _after_ the ingest had read the final standings and asked
  Melee about the first 7 players (`none of the first 7 of its N players has one up`), and 253 after asking every
  player. So the standings, with usernames, were already in hand, and the list-check already done.
- **hri.gg** (the SWU rating site) reads **every round of every event** (its page: "We read every round of every event
  that counts") and builds from it a Glicko-2 rating per player, a round-by-round table with the opponent and game score,
  head-to-head records and a "why your rating moved" breakdown. None of that works from final standings alone, and none of
  it is something Novastack has today.

**Decision: ingest every event with no published decklists in full: standings, rounds and matches**, marked
results-only, rather than standings alone. The recommendation was standings only (about 7x the rows in `players` and
`standings`, no extra requests); the user chose the full ingest, which keeps matches available for round-by-round and
head-to-head views later and avoids a second backfill. The cost, so it is on the record: roughly **9 requests per event
(about 27,000 for the backfill)** and about 10x the rows in every tournament table.

Settled alongside it, as defaults the build follows (each reversible):

- **When.** Unchanged while an event is inside its 3-day window: a refusal is remembered and retried, because lists can
  appear after an event ends. **When the window lapses, the event is ingested as results-only instead of being given up
  on.** If lists have appeared by then it is an ordinary ingest. An event whose lists appear later is repaired by
  `pnpm melee <id> --force`, which rewrites it and clears the mark.
- **No second check for lists.** The earlier refusal already asked about the first 7 players, so a results-only ingest does
  not ask again (that alone would be another ~21,000 requests).
- **The marker is `tournaments.results_only`** (additive, default 0 so every existing row is "has decks").
- **Public pages.** A results-only event is in **no** deck, meta, trend, card or matchup statistic and **not in the event
  list or its counts**: those are built around decks. Its own event page still opens (standings, bracket, "no lists were
  published"), so a team can link to it.
- **Team views include it**, as a result with "No list registered", which the Tournaments tab already says.
- **Backfill is deliberate.** `--pending --results-only` ingests the lapsed ones, capped by the request budget per run
  (about 220 events); the scheduled job does it only if `MELEE_RESULTS_ONLY=1` is set, so unattended production writes of
  this size are opt-in.

**Not decided here, left for when they matter:** Glicko ratings, head-to-head and round-by-round player pages (the data
will exist; the pages are not planned), and a re-check for lists on a results-only event.
