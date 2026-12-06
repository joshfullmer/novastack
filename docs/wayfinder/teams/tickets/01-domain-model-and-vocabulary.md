---
status: open
type: grilling
blocked_by: []
---

## Question

Settle what a **Team** is in Novastack's own words before any schema. Use `/grilling` and
`/domain-modeling`; add the resulting terms to `CONTEXT.md` (new "Teams" section) and record any
decision with a lasting reason as an ADR.

Decide, with a recommendation to start from for each:

- **Terms.** Team, Member, Role, Team Folder, Invite. Check each against existing words: "Shared" is
  already taken in Visibility; a Team Folder is not "shared" in that sense, so it needs its own word.
  Avoid "group", "squad", "org" unless the user prefers one.
- **Roles.** Recommend **owner, editor, viewer**. Owner: everything, including delete team and transfer.
  Editor: add decks to the team, edit per the per-team switch, manage invites. Viewer: read only. Decide
  whether "editor" can invite or only the owner can; and whether a per-folder role override exists
  (recommend **no** for v1: swuforge's only-lowers override is a power-user feature).
- **Deck ownership.** Recommend a deck **keeps its creator as owner** and a Team Folder is what is
  team-owned, matching swuforge guardrail 2. Which means: what happens to a deck when its owner leaves
  the team or deletes their account? (Options: deck leaves with them; deck is orphaned into the team;
  owner must move it first. Account deletion already exists, see `docs/wayfinder/account-actions`.)
- **Folder relationship.** Does a Team Folder reuse `deckFolders` with a nullable `teamId`, or is it a
  separate table? Recommend reuse, because the nesting seam, ordering and share semantics already
  exist and a deck is zero-or-one folder.
- **Visibility.** Team decks are visible to members only. Can a team deck still be `unlisted` or have
  a public link? Recommend **no**: while in a team folder a deck is team-only, and moving it out restores
  its own visibility setting. Must be explicit about what the deck's own `visibility` column means
  while it is in a team.
- **Caps and names.** Teams per person (swuforge: 3), members per team (unknown; recommend a generous
  cap, say 50, to bound abuse), team name rules (case-insensitive unique, distinct from usernames).
- **Discovery.** Is there any public team page or directory? Recommend **none** in Phase A: invite link
  only, nothing browsable.

## Resolution

_(open)_
