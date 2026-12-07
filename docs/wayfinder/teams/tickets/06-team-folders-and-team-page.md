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

Carried over from ticket 03 (`src/lib/server/db/teams.ts` is the data layer; call it, do not re-implement):

- the join landing page and **returning to the Invite after sign-in**, which has no mechanism today (only the
  deck-draft `RESUME_COOKIE`); it has to cover email sign-in, registration, Discord and the username gate;
- the roster query, tiered by Role, with Viewers searchable and paged, and the `/teams` list with "run by";
- removal and Team-deletion confirmations that say how many decks go back (`countFiledDecks`);
- Team Folder writes (create, rename, delete, audience, file and unfile a deck) are **not** in `teams.ts`
  yet: they are this ticket's, through `can()`, `canFileDeck`, `canDeleteFolder` and `canSetAudience`, and
  filing must clear `decks.folder_id` in the same write as it sets `team_folder_id`, and the reverse.

## Resolution

_(open)_
