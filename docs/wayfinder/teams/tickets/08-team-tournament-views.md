---
status: open
type: task
blocked_by: [06-team-folders-and-team-page, 07-link-account-to-melee-player]
---

## Question

Read the existing tournament data through a Team lens, reusing the queries in
`src/lib/server/db/tournament-decks.ts` and `tournament-stats.ts` filtered to a set of `playerId`s:

- Members' Standings and Tournament Decks, per event and over time.
- A team-scoped meta view: Legend and line shares for the roster against the field.
- A "what did our members play at this event" page.

Decide whether any of this is members-only or can be a public team page; recommend members-only to
start so linked players are not newly exposed by a roster. Respect the period and meta machinery
(`src/lib/tournaments/period.ts`, `metas`, `meta_version`) rather than reimplementing it, and keep the
query budget in mind (`scale.spec.ts`, D1 row-read costs).

## Resolution

_(open)_
