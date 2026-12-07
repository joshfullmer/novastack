---
status: open
type: task
blocked_by:
  [03-membership-invites-and-roles, 04-permission-and-visibility-guards, 05-prototype-the-team-ui]
---

## Question

Implement the winning prototype for real:

- `/teams` (a list showing "run by ..." under each team and your role) and the team page, per the verdict
  in ticket 05: the Account page's layout (a left-hand section nav for Decks, People and Settings,
  sticky on large screens, a strip on small ones), wider overall than its `max-w-5xl`. Roster, role controls,
  invite links, leave and delete. No edit-each-other's-decks switch (not in Phase A).
- Team Folders: create (with an audience), rename, delete an empty one, move decks in and out through the
  guards from ticket 04. On `/decks` the only change is the Folder picker's `Team: {name}` section and the
  Team-only pill; nothing else team-shaped lives on My decks.
- A recent-changes feed from `deck_versions` (author, deck, when), built on `buildHistory`'s diffs
  (`src/lib/decks/history.ts`) so a change reads the same as it does on a deck's own History tab.
  Needs the author on the version row or a derivation; if `deck_versions` has no `savedBy`, decide whether
  to add a nullable column (additive) or derive from deck owner plus the edit guard.
- e2e coverage with a real form submission for every mutating action (a query-only form action drops
  the page's query string; page.request.post misses that, per the project's own notes).

## Resolution

_(open)_
