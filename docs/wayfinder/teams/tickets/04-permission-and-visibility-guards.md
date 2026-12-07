---
status: closed
type: task
blocked_by: [01-domain-model-and-vocabulary]
---

## Question

One small, pure, well-tested permission module (in the spirit of `src/lib/entitlements.ts` and its
`can()`), plus the audit that proves a Team Folder's contents never leak.

- **Module.** `can(role, action)` style, pure and unit-tested across the role by action matrix:
  view (depends on the folder's audience: a Viewer cannot see an Owners-and-Competitors folder), add deck
  to folder, edit card list (creator only; no co-edit switch), rename a folder, delete an empty folder,
  delete or change the audience of a folder that has decks (Owner only), take a deck out (creator only),
  manage invites, manage members, delete team.
- **Leak audit, every surface that lists or serves a deck**, with a test for each: `/explore`, search,
  `/sitemap.xml`, `robots`, OG tags and the deck image route, `/d/[code]` for a non-member (403 vs 404:
  pick the one that does not confirm existence), the History tab, likes, Duplicate, export routes,
  `/f/[code]` folder links, tournament deck matching, any "recent decks" list. Also the edge-cache
  question: a team deck page must be uncacheable or `private`.
- **Guardrails** from the map Notes: creator-only edits and removal. Moot now: the per-team edit switch
  and "top-level only" (folders are flat). Ticket 01 settles the rest.
- Decide how Bookmarks, the Guide and Collection tab behave for a teammate viewing someone's deck (the
  Collection tab is the viewer's own, which is right; confirm nothing reads the owner's collection).

## Resolution

Shipped 2026-12-07. The rule and the guards exist and are tested; **nothing in the app can file a deck
into a Team Folder yet** (ticket 03 and 06), so on production every deck still takes the old path and
this changes no behaviour except the two noted below.

**Module.** `src/lib/teams/permissions.ts`, pure and shared client and server, with
`src/lib/teams/permissions.spec.ts` asserting the whole Role by action matrix against the ticket 01 table,
row by row.

- `can(role, action)` over 16 actions; `null` (not a Member) and an unknown Role answer `false` for all.
- `canFileDeck`, `canDeleteFolder`, `canSetAudience`, `canReadFolder` for the rules that depend on the
  actor (creator?) or the folder (has decks? which audience?).
- `effectiveVisibility(deck)`: `team` while `teamFolderId` is set, never written.
- `deckReadAccess(deck, readerId, filing)`: 403 for a private personal deck (as before), **404** for a Team
  deck the reader may not see, so nothing confirms it exists; the deck's own `visibility` is ignored.
- The creator can always take their own deck out, whatever Role they have since been given or lost. The
  matrix has no "edit card list": editing is the creator's alone everywhere (`requireOwnedDeck`), so it is
  not a Team permission.

**Read path.** `src/lib/server/db/team-access.ts` resolves the folder's audience and the reader's Role,
**re-read from `team_members` on every request** (a demotion or removal applies at once), and hands them to
the pure rule. Every surface that serves or lists a deck:

- `/d/[code]` page, History tab and Guide: guarded; the check runs **before** the UUID-to-code redirect, so
  a UUID is answered like a code. A Team deck's page sends `cache-control: private, no-store`.
- `Copy` and `Like` actions: same guard. A Team deck can be copied by whoever can read it (a Viewer
  included); the copy is the copier's own, private and unfiled.
- `/decks/[id]` (old UUID redirect): a Team deck's 301 is a 404 to someone who cannot read it, since the 301
  would confirm the deck and hand over its code. An ordinary deck's redirect is unchanged.
- `/explore` (`listPublicDecks`) and `/f/[code]` (`listDecksInFolder`): filter `team_folder_id IS NULL`
  in the query itself, so a list pays no lookup per row. The second is belt and braces.
- `/sitemap.xml`: holds no deck, folder or Team URL (a test pins it).
- `/decks/[id]/edit`, rename, delete, visibility, bookmark: creator-only already, unchanged.
- OG tags and the deck image: there is no server route for either; the Meta tags render inside the page,
  which a refused load never reaches, so a link-preview crawler gets a 404 and no card. The deck image is
  drawn in the browser.
- The Collection tab is the viewer's own (`/api/collection` reads `locals.user`); nothing reads the owner's
  Collection. Bookmarks are editor-only and never sent to the view. The Guide goes to everyone who can
  open the deck, as ticket 01 settled.

**Tests (53 new).** `permissions.spec.ts` (35), `team-access.spec.ts` against real SQLite (14, including
that a demotion applies at once, that a filed deck returns to its stored visibility on exit, and that every
list excludes a public Team deck), `src/routes/d/[code]/page.server.spec.ts` (13: load, Copy and Like for
each reader), `src/routes/decks/[id]/redirect.spec.ts` (3), `src/routes/sitemap.xml/sitemap.spec.ts` (1).
The list filters were mutation-checked: removing either makes four tests fail. Full unit suite 101 files,
1667 passed; lint and check clean. There are no e2e specs for decks, so none were run.

**Behaviour changes to existing decks (both on purpose).**

- **Like** now refuses a deck the liker cannot read. It previously did not check visibility at all, so a
  non-owner could like a **private** deck by its code. That is now a 404.
- A non-owner opening a **private** deck by its UUID now gets the 403 at once, where it used to get a 301
  to the code and then the 403.

**Left for later tickets.**

- A creator's **visibility selector** is still writable while the deck is filed (the stored value is
  paused, not lost). Ticket 06 disables it in the UI and shows the Team-only banner; the page load already
  returns `teamInfo` for it, and the page still shows `visibility` for now.
- **Demotion.** Demoting a Competitor to Viewer leaves their decks filed (they can take them out, and
  still read them). Ticket 03 decides whether a demotion should unfile them instead.
- The permission module is not yet called by any write path, because none exists. Ticket 03 must route
  every action through `can()`, not Role comparisons in route files.
