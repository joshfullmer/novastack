---
status: closed
type: task
blocked_by: [06-team-folders-and-team-page, 14-melee-link-build]
---

## Question

Read the existing tournament data through a Team lens, reusing the queries in
`src/lib/server/db/tournament-decks.ts` and `tournament-stats.ts` filtered to the Members' linked Melee
**usernames** (not `playerId`: that is per event and never recurs, see `docs/spec/tournaments.md` §3.1
and ticket 07), compared case-insensitively:

- Members' Standings and Tournament Decks, per event and over time.
- A team-scoped meta view: Legend and line shares for the roster against the field.
- A "what did our members play at this event" page.

**Events with no published lists are not stored today** (`docs/spec/tournaments.md` §4.1), so a Member's
results there are absent. Until ticket 13 decides otherwise, every view must say "events with no published
lists aren't counted" so a missing event does not read as a missing result.

**Settled in ticket 07:** the views are **members-only**, and show only **Owners and Competitors** who have a Melee Link
(a Viewer never appears, linked or not; leaving, demotion or unlinking removes someone; no per-team opt-in). Links come from
ticket 14's read, keyed on `lower(username)`. Respect the period and meta machinery
(`src/lib/tournaments/period.ts`, `metas`, `meta_version`) rather than reimplementing it, and keep the
query budget in mind (`scale.spec.ts`, D1 row-read costs).

## Resolution

Built, 2026-12-07. **Migration `0018_team_tournament_lookups` is applied locally, not to production; apply it with 0017
before deploying** (`docs/runbooks/melee-link-disputes.md`). Nothing about the tournament ingest changed.

**Where**: a **Tournaments** tab on the team page (`/teams/[code]/tournaments`, and `/tournaments/[id]` for one event),
open to every Member (a Viewer sees only Owners and Competitors, whom the People page already shows them). Cut by the same
**period** as the public pages (`?period=`, defaulting to the current meta), through the same `resolvePeriod`.

- **Members**: per linked member, events played, match record, top 8s, wins, best finish.
- **What the team plays**: the team's Legend lines beside each line's share of the whole field, the same `buildLines` as
  the public meta, top 10 shown. It says outright that a team plays too few decks for a win rate to mean "strong".
- **Results**: newest event first, grouped by event, 40 results per page: who, finish, record, and the deck they
  registered (with Legend art, linking to its public page) or "No list registered".
- **One event**: what the team's members played there, and a link to the whole event.
- **Honesty line on every view**: "N of M Owners and Competitors have linked a Melee username", and that an event with no
  published lists isn't counted (ticket 13 reopens that).

**Who is in is one subquery** (`teamPlayerIds`): players whose lowercased username an **Owner or Competitor of this Team**
has linked. A Viewer's link, someone demoted or gone, an unlinked name and another Team's member never reach a row;
mutation checks removing the role or the team condition fail 10 and 7 tests. A result with no deck is still a result.

**The ticket asked to keep the query budget in mind, and that found two real problems, both fixed in 0018:**

1. **An expression index is not used in a join.** `players_username_lower_idx` (migration 0017) is only used against a
   _constant_: `lower(p.username) = melee_links.username` scanned the whole index once per link, and no query hint fixed
   it. 0018 replaces it with a **virtual generated column** `players.username_key = lower(username)` and an ordinary index
   on it (nothing rewritten, no backfill, the ingest does not know it exists; workerd's SQLite accepted it and computed
   every existing row). Ticket 14's migration spec had asserted the old index existed, not that a join used it.
2. **No index on `standings(player_id)`**: the primary key leads with the event, so "this person's results" scanned every
   standing. 0018 adds `standings_player_idx`.

`team-tournaments.spec.ts` reads the query plan and fails if `players` or `standings` is scanned. Adding the column also
meant two code changes it would have been easy to miss: `--promote` copied players with `SELECT *` and would have tried to
write the generated column back (an existing test caught it; it now names its columns), and the event page's player type
no longer carries `username_key`.

**Cost**: the Team's own rows are read per request and are small. The **field** it is compared with (every deck in the
period) is public and identical for everyone, so it goes through the same `meta_version`-keyed result cache as the meta
pages. Not measured on real D1 (`rows_read` is), which is the first thing to check after deploying.

**Tests**: `team-tournaments.spec.ts` (14), `teams/tournaments.spec.ts` (16), `migration-team-tournament-lookups.spec.ts`
(8), seed and e2e (the Tournaments tab: nobody linked, then counted; a bad event id is a 404).

**Not done**: events with no published lists (ticket 13), a per-member profile page, and exporting results.
