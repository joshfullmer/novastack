---
status: open
type: task
blocked_by: [01-domain-model-and-vocabulary]
---

## Question

One small, pure, well-tested permission module (in the spirit of `src/lib/entitlements.ts` and its
`can()`), plus the audit that proves a Team Folder's contents never leak.

- **Module.** `can(role, action)` style, pure and unit-tested across the role by action matrix:
  view, add deck to folder, edit card list (depends on the per-team switch and on being the creator),
  rename or delete the folder, take a deck out (creator only), manage invites, manage members, delete
  team.
- **Leak audit, every surface that lists or serves a deck**, with a test for each: `/explore`, search,
  `/sitemap.xml`, `robots`, OG tags and the deck image route, `/d/[code]` for a non-member (403 vs 404:
  pick the one that does not confirm existence), the History tab, likes, Duplicate, export routes,
  `/f/[code]` folder links, tournament deck matching, any "recent decks" list. Also the edge-cache
  question: a team deck page must be uncacheable or `private`.
- **Guardrails** from the map Notes (creator-only edits by default, creator-only removal, top-level
  promote and demote only).
- Decide how Bookmarks, the Guide and Collection tab behave for a teammate viewing someone's deck (the
  Collection tab is the viewer's own, which is right; confirm nothing reads the owner's collection).

## Resolution

_(open)_
