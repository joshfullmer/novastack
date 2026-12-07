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

## Progress

**Slice 1, the team shell: done.** Everything above except Team Folders, the recent-changes feed and the
`/decks` additions. Shipped:

- `/teams` (list with role and "run by", create), `/teams/[code]/people` (roster tiered by Role, Viewers searchable
  and paged 25 at a time, role change, remove, invites: create, copy, revoke), `/teams/[code]/settings` (rename,
  leave, delete, each confirming with the filed-deck count), `/teams/join/[code]` (the Invite landing, open to anyone
  holding the link). Nav gets a Teams link for signed-in people. `/teams/[code]` currently redirects to People; it
  becomes Decks in slice 2.
- **Return after sign-in**: a validated `?next=` path (`src/lib/return-to.ts`, which refuses `//host` and `/\host`),
  carried through email sign-in, registration, Discord (including a new Discord user's username picker) and the
  username gate in `hooks.server.ts`. Only a failed Discord attempt loses it. Used by `requireUser`.
- Reads in `src/lib/server/db/team-roster.ts`: the tiering is applied in the query, so a Viewer's response never contains
  another Viewer. Every action re-derives the Role per request (`requireMember`).
- **Mock data**: `pnpm seed:teams` (`src/lib/server/db/dev-team-seed.ts`), local only. ~460 fake users on six Teams
  built to exercise each view; three signable accounts, `seed.owner`, `seed.competitor`, `seed.viewer`, password
  `seed-password`. `--me <username>` puts your own account on them; `--at-cap` puts you on five; `--clear` removes it
  all. It needs the local database migrated first (`pnpm exec wrangler d1 migrations apply DB --local`).
- Tests: `team-roster.spec.ts` (25), `return-to.spec.ts` (12), `dev-team-seed.spec.ts` (13), and `e2e/teams.spec.ts` (4:
  register from an invite link, join, search, change role, remove, 404 once out; last-Owner and delete; stranger 404 and
  a dead invite; sign-in returns to `/teams`).
- Found while building: a form action's bare `?/name` drops the page's query, so a role change on page 2 of a search
  would reset it. People's forms build their action from the current query (`act()`), and the e2e asserts it.

**Slice 2, Team Folders: open.** Folders (create, rename, delete, audience), filing and unfiling, the Decks section as
the team's front door, the `/decks` Folder picker section and Team-only pill, disabling the visibility selector on a
Team deck, and the recent-changes feed.

## Resolution

_(open)_
