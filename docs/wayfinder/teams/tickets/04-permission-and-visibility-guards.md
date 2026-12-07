---
status: open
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

_(open)_
