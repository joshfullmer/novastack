---
status: open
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

_(open)_
