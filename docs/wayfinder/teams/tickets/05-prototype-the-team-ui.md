---
status: closed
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

Prototyped 2026-12-07 at `/teams-prototype` (three team-page variants over an in-memory store shaped
like the ticket 02 tables; deleted after the verdict). The first pass stretched My decks into the team
surface, and the user rejected that shape: **Teams is its own area**, and My decks changes minimally.

**Verdict.**

- **Layout: variant B, tabs, plus a right-hand sidebar.** Decks, People and Settings tabs, with the
  sidebar taking more horizontal room than the Account page's, which is a left section nav
  (`src/routes/account/+page.svelte`: `lg:grid lg:grid-cols-[11rem_minmax(0,1fr)]`, sticky, becoming a
  scrolling strip on small screens). Read as: same two-column pattern and responsive collapse, but the
  rail is on the right and holds content: who runs the team, the Viewer count and the Invite control
  (the "running this team" rail of variant C). **Confirm that reading** before building 06.
- **Nav:** a top-level Teams item, then a `/teams` list, then the team page. Not folded into `/decks`.
- **My decks:** the Folder picker's `Team: {name}` section and a Team-only pill. Nothing else.
- **Roster:** the people running the team are always listed; Viewers are a count with a search box and
  "show more". A flat list buried a team of three under 14 Viewers.
- **Filing confirmation** names the audience and the count of each role who can see the deck; removal and
  Team deletion show the deck count before the click, not after.

**Gaps it found, and where each went:**

- A Team Folder's creator outlives their membership, and `owner_id` cascades on user delete: ticket 02,
  separate `team_folders` table with a nullable `created_by`.
- Team-filed decks vanished from My decks: fixed by keeping them in the list with a pill. Needs a join.
- Same-name teams were indistinguishable: "run by {first Owner}" wherever a team is named. Ticket 01.
- A flat roster did not scale: split roster, paged Viewers, indexes in ticket 02.
- A Competitor could unfile colleagues' decks by deleting a folder: Owner-only for non-empty. Ticket 01.
- "Team-only" exposed drafts to every Viewer: folder audience. Tickets 01, 02, 04.
- A deck's Guide and History are read by every Member who can see its folder: ticket 01.
- No "filed at" time exists; skipped in Phase A.
