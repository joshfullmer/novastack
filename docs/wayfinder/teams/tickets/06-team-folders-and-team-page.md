---
status: open
type: task
blocked_by:
  [03-membership-invites-and-roles, 04-permission-and-visibility-guards, 05-prototype-the-team-ui]
---

## Question

Implement the winning prototype for real:

- `/teams` and `/teams/[id]` (final route shape from ticket 05): roster, role controls, invite links,
  the per-team "edit each other's decks" switch, leave and delete.
- Team Folders on `/decks`: create, rename, delete, move decks in and out through the guards from
  ticket 04.
- A recent-changes feed from `deck_versions` (author, deck, when), built on `buildHistory`'s diffs
  (`src/lib/decks/history.ts`) so a change reads the same as it does on a deck's own History tab.
  Needs the author on the version row or a derivation; if `deck_versions` has no `savedBy`, decide whether
  to add a nullable column (additive) or derive from deck owner plus the edit guard.
- e2e coverage with a real form submission for every mutating action (a query-only form action drops
  the page's query string; page.request.post misses that, per the project's own notes).

## Resolution

_(open)_
