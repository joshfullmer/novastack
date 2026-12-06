---
status: open
type: prototype
blocked_by: [01-domain-model-and-vocabulary]
---

## Question

Use `/prototype` to build throwaway UI variants and let the user pick, as the folders map did
(`?variant=A|B|C`). Open design questions to answer by looking, not guessing:

- **Where does a Team live in the nav and on `/decks`?** A Team Folder among the user's own folders
  (inline, with a team marker), a separate "Teams" section, or a team switcher.
- **What is on a team page?** Roster with roles, the team's decks, recent changes (derivable from
  `deck_versions`: who saved what, when), invite link controls.
- **How does a deck move into a team and back out?** Drag between folders already exists on `/decks`;
  does dragging into a team folder feel safe, and what confirms that it just became team-only?
- **How is "this is team-only" signalled** on a deck page so nobody shares a link expecting it to work.

Mobile at 390px is part of the review; the open TODO items on mobile overflow apply.

## Resolution

_(open)_
