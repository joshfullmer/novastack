---
status: closed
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

Settled in a grilling session with the user, 2026-12-07. Terms are in `CONTEXT.md` ("Teams (stage 5)");
the one decision with a lasting reason is `docs/adr/0005-team-decks-stay-creator-owned.md`.

**Terms.** Team; Member (anyone on a Team, any role); Role (Owner, Competitor, Viewer); Team Folder;
Team deck; Team-only; Invite. Not "admin", "editor", "co-owner", "squad", "guild", "shared deck".

**Roles.** Three, one per Member per Team. This replaces the draft owner/editor/viewer.

- **Owner**: invites, roles, removals, rename and delete the Team. A Team always has at least one; any
  Owner can promote anyone to Owner, so "transfer" is promote-then-step-down, with no feature of its own.
  The last Owner cannot leave, be demoted or be removed.
- **Competitor**: files their own decks in and out, creates, renames and deletes Team Folders.
- **Viewer**: read-only, including history and Guides; Duplicate still works.
- No per-folder override. No Admin. Nobody edits another person's deck in Phase A.

| Action                                                                           | Owner                    | Competitor | Viewer |
| -------------------------------------------------------------------------------- | ------------------------ | ---------- | ------ |
| See Team Folders and decks, read-only                                            | yes                      | yes        | yes    |
| File own deck in or out                                                          | yes                      | yes        | no     |
| Create and rename Team Folders; delete an **empty** one                          | yes                      | yes        | no     |
| Delete a Team Folder that has decks in it; change its audience once it has decks | yes                      | no         | no     |
| Invites, roles, removals                                                         | yes                      | no         | no     |
| Rename or delete the Team                                                        | yes                      | no         | no     |
| Leave                                                                            | yes (not the last Owner) | yes        | yes    |

**Deck ownership.** The creator keeps `decks.ownerId` and is the only editor. The Team owns folders,
not decks. When a creator leaves or is removed, their decks return **unfiled** to their personal space
with their own visibility, and the removal confirmation says so. Duplicate is how a teammate keeps a copy.

**Folder relationship.** A Team Folder is a flat Folder owned by the Team, surviving its creator.
A deck is in at most one folder: filing replaces its personal folder, and exit lands it unfiled (the
old folder is not remembered). Deleting a Team Folder unfiles its decks to their creators. No nesting;
`parentFolderId` stays unused. **Open for ticket 02:** `deck_folders.owner_id` is `NOT NULL` and SQLite
cannot relax that without rebuilding the table under live data; weigh a nullable `team_id` plus a
non-null creator against a separate `team_folders` table. The domain answer is the same either way.

**Visibility.** A Team deck is **Team-only** while filed: an effective visibility computed from
`folderId`, never a rewrite of `decks.visibility`. Outsiders get a 404 (not 403), and the deck is absent
from browse, search, sitemap, OG and the deck image route. The creator's visibility control is disabled
with a note. A Team Folder cannot be `shared`.

**Settled after the prototype (2026-12-07; `src/routes/teams-prototype/NOTES.md`, deleted with it).**

- **Folder audience.** Each Team Folder has an audience: **Everyone** (every Member, Viewers included) or
  **Owners and Competitors**. A deck in an Owners-and-Competitors folder is a 404 to a Viewer, is absent
  from their lists, and its Guide and History go with it. Chosen at creation by whoever creates the
  folder. Changing it after decks are in is Owner-only, because widening a folder exposes colleagues'
  decks to Viewers without asking them, and narrowing hides them. Default: **Owners and
  Competitors**, since a leaked draft cannot be taken back and a hidden one can be fixed (confirmed by
  the user 2026-12-07). The filing confirmation names the audience ("2 Competitors and 14 Viewers can see this").
- **Deleting a folder.** A Competitor deletes only an empty Team Folder; an Owner deletes any. Deleting
  one with decks unfiles each deck to its creator (Q2), so only an Owner may move colleagues' work.
- **Same-name teams.** Names stay non-unique. Wherever a Team is named outside its own page (the `/teams`
  list, the Folder picker, a deck's Team-only banner) it is followed by who runs it, "Night Shift (run by
  eli_k)": the first Owner by join date. No schema; the short code is the fallback. Confirmed by the user
  2026-12-07.
- **My decks barely changes**: the existing Folder picker gains a `Team: {name}` section for Owners and
  Competitors, and a deck filed in a team keeps its row with a "Team-only" pill instead of its visibility.
  Nothing else team-shaped lives there. Teams has its own nav item, a `/teams` list and a team page.
- **A Team Folder's creator outlives their membership**, and `deck_folders.owner_id` cascades on user
  delete; ticket 02 resolves that (below).

**Joining.**

- **Invite**: single-use, revocable before use, expires 7 days after creation, role chosen by the Owner
  who makes it. Redeemer must be signed in; signed-out visitors go through sign-in and return with the
  code kept, and the username gate runs first for accounts without one. Redemption is atomic and
  first-redeemer-wins. Failures (at cap) leave the link unspent. Opening a link for a Team you are
  already on is a no-op and never changes your role. Links only create memberships; roles change from
  the roster.
- Only Owners create Invites. Phase A has no email invites and no join requests.
- **Seam, not Phase A:** Discord-role and Metafy-status sign-up are future sources that mint a
  membership through the same path. Roles do not record how someone joined.

**Caps and names.** Constants in one file, so tuning is a code change.

- **5 teams per person**, counting Owner and Competitor memberships only. Viewer memberships are
  uncapped. A Viewer Invite is never blocked by the cap.
- **No member cap**, Viewers especially.
- **200 unredeemed, unexpired Invites per Team**, to bound a leaked Owner session.
- Names are display labels: 1-40 characters, trimmed, **not unique**, no name-based URL. A Team is
  addressed by an opaque short code. This departs from the map's guardrail 4 (swuforge's unique name
  exists to support a directory, which we do not have). Add uniqueness if a directory ever ships.

**Discovery.** Nothing public. The Team page is members-only and outsiders get a 404. No directory, no
cross-links from public pages. An Invite preview shows only the Team name and the offered role; a used,
revoked, expired or unknown code returns the same generic "this invite isn't valid" page.

- **Tiered roster.** Owners and Competitors see everyone (usernames and roles). Viewers see Owners and
  Competitors, a count of Viewers, and themselves.

**End of life.**

- Account deletion while the last Owner of a Team that has other Members: blocked until they promote
  someone or delete the Team. Deleting the Team is always available.
- Account deletion as the only Member: the Team is deleted with the account.
- Account deletion as anyone else: leaves the Team; their decks go with the account (existing cascade),
  their folders stay.
- Deleting a Team (any Owner, confirmation names it): all decks return unfiled to their creators with
  their own visibility, folders and Invites are deleted, Members removed. No deck, version, Guide or
  Bookmark is lost. No undo.

**For later tickets.** 02: the folder-storage choice is made in ticket 02, and `team_invites` is single-use so
`max_uses`/`uses` collapse to a `redeemed_at`/`redeemed_by` pair; there is no per-team edit switch and no
`name_key`. 03: the "can a Viewer be pre-assigned by the Invite" question is answered (yes, the Owner
picks the role), and the edge cases listed there are settled above. 04: 404 for outsiders, effective
visibility, no co-edit. 05: bulk "make N Viewer links" is a UI question. Phase B: "Competitor" is a Team
role and says nothing about tournament play; use "Player" for Melee data.
