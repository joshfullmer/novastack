# Research: how swuforge.com integrates "teams"

Gathered **2026-12-06**. Public pages only: no login, no account, no forms. About 25 GETs to `swuforge.com` and
`swu-forge.gitbook.io`, with an identifying User-Agent and 2 s between requests. Tags: **[obs]** read on a
first-party page, **[inferred]** my reading, **UNVERIFIED** not reachable without an account. No third-party
write-ups were used. Per the standing rule, `/llms.txt` was checked first.

**Where the primary sources live.** `swuforge.com/llms.txt` and `/docs/llms.txt` both return 404. The site's
docs are a first-party GitBook linked from the homepage footer, and that GitBook publishes its own
`llms.txt`, per-page `.md` and a 374 KB `llms-full.txt`. Almost every claim below comes from those docs,
since the team UI itself (`/teams`) is behind sign-in (303 redirect to `/`).

## Summary

- **swuforge has a real Teams feature**, and it is the heaviest part of the product after the Battle Log. A team
  is a named group of profiles, with four roles (OWNER, ADMIN, EDITOR, VIEWER), that shares **deck folders**,
  **deck tags**, **recorded Karabast games** (replays plus aggregate stats), and a **replay-review queue**.
  Home page copy: "Share decks, stats, and replay reviews with your playgroup." <https://swuforge.com/>
- **The team is built around playtesting practice, not around tournaments.** There is no tournament, league,
  event or team-standings feature anywhere in the docs, sitemap, blog or terms. The team's purpose is a shared
  deck library plus a shared win/loss record against the metagame (matchup matrix, opponent log, per-meta
  stat periods).
- **The central design idea is two independent axes.** Where a deck is _filed_ (team folder vs personal)
  decides who can find and edit it. A per-user **recording scope** decides which teams a _game_ counts for.
  The two are deliberately decoupled, and the blog post explains it because users got confused by it.
  <https://swuforge.com/blog/2026-09-25-deck-placement>
- **Teams are not paywalled.** The membership tiers list nothing team-related; the only limit found is **3 teams
  per person** (creator-Discord-role teams excluded). [obs] absence on the tier tables, so gating by omission
  is **[inferred]**. <https://swu-forge.gitbook.io/docs/account/membership.md>
- **What I could not see:** the create-team, invite, join-link, member-management and team-settings screens
  (no doc page covers them, and the UI is signed-in only), and the "content creator Discord role" team
  variety, which is only named in passing.

## Findings

### Data model (all **[inferred]** from documented behaviour unless a source is cited)

| Entity                | What the docs say                                                                                                                                                                                                                                                                                                                             |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Team                  | Unique name, case-insensitive, trimmed and space-collapsed. Cannot equal another player's username (so a team cannot be mistaken for a person). Has a photo, or an initial avatar. [obs] <https://swu-forge.gitbook.io/docs/teams/team-folders.md>                                                                                            |
| Membership            | **Per profile, not per account.** An account has a permanent default profile plus optional extra profiles; a team membership belongs to the profile that accepted the invite. [obs] <https://swu-forge.gitbook.io/docs/account/profiles.md>                                                                                                   |
| Role                  | OWNER, ADMIN, EDITOR, VIEWER on the membership. Optional **per-folder override**, lateral or downward only (an EDITOR cannot be given an ADMIN override). [obs] team-folders.md                                                                                                                                                               |
| Folder                | A deck folder has a scope, personal or team. Subfolders inherit scope. A new team starts with one folder, "Team Decks". "Promote" (personal to team) and "demote" (team to personal) apply to top-level folders only and move the whole subtree. A team's folder order is one shared order; personal order is per user. [obs] team-folders.md |
| Deck                  | A deck lives in one folder, so it carries a team scope. Its creator stays its owner: a teammate's deck "always stays in its team" and only its creator can take it elsewhere. [obs] team-folders.md                                                                                                                                           |
| Sym link              | One deck, one card list, shown in several places (another profile, another team's folder). Each place keeps its own replays and stats. [obs] <https://swu-forge.gitbook.io/docs/decks/managing-decks/sym-linking-decks.md>                                                                                                                    |
| Tag                   | Tags are personal or team-owned. A team tag can only be applied to decks in that team's folders (a sym-linked deck counts). Moving a deck out of the team strips its team tags. [obs] <https://swu-forge.gitbook.io/docs/decks/managing-decks/tagging-decks.md>                                                                               |
| Match (recording)     | Carries a **set of teams** it is scoped to, seeded from the recorder's recording scope when first recorded, then editable per match. A match counts toward exactly the teams in its set. [obs] <https://swu-forge.gitbook.io/docs/teams/team-battle-log.md>                                                                                   |
| Review roster         | Per match, a list of reviewer rows. A row is a team or a person, with state Requested, Reviewing or Reviewed. A team row accumulates people who have acted. [obs] <https://swu-forge.gitbook.io/docs/teams/team-replay-reviews.md>                                                                                                            |
| Stats period ("meta") | Admin-defined named cut-points with a start date, used to window all team stats. [obs] <https://swu-forge.gitbook.io/docs/teams/team-battle-log/team-stats-periods.md>                                                                                                                                                                        |
| Team settings         | Mentioned: "Let members edit each other's decks" toggle, Discord server and channel for review announcements, stats periods, saved Archetypes picklist for the dashboard chart (max 8). [obs] team-folders.md, team-replay-reviews.md, team-battle-log.md                                                                                     |

### Membership, invites, limits

- **Roles:** OWNER, ADMIN, EDITOR, VIEWER. [obs] team-folders.md
- **Invites:** email invites exist ("team invitations" are an email you still get with product emails off, and
  an invite sent to an email without an account is auto-attached to the new default profile at signup). The accept
  screen lets you choose which of your profiles joins. [obs] <https://swu-forge.gitbook.io/docs/account/settings.md>,
  profiles.md
- **Join links** exist ("accepting an invite or a join link tells you you're at the limit"). How they are created
  and whether they carry a role is **UNVERIFIED**. [obs] team-folders.md
- **Cap:** 3 teams per person, counted across all profiles, any role. At the cap, Create team is disabled and
  accepting an invite is refused; the invite stays open so you can accept it after leaving a team.
  [obs] team-folders.md
- **Content-creator teams:** teams entered via "a content creator's Discord role" do not count toward the cap.
  Terms add that "Content creators may limit their content to their supporters, for example by checking a role in
  their Discord server" and that "a team owner or content creator decides who can join and what each member can
  do". The mechanism is **UNVERIFIED** (no doc page). [obs] <https://swuforge.com/terms>
- **Leaving / removal:** you can leave any time; on leaving or removal you lose access to what was shared, and
  what you shared stays with the team. Deleting your deck removes it from every team. [obs] terms, section 5.
  A sym-linked deck vanishes from the team when its owner leaves, and returns on re-join. [obs] sym-linking-decks.md
- **Owner lifecycle:** a profile that owns a team cannot be deleted until ownership is transferred. A non-owner
  deleting a profile removes its team memberships. [obs] profiles.md. How transfer is done is **UNVERIFIED**.

### Permissions (what a role can do)

The team-folders page has the full matrix. The shape is what matters: [obs] team-folders.md

- **Everyone, VIEWER included:** read, export, proxy PDF and share-image any team deck; **record games against a
  linkable team deck**; see the team Battle Log and dashboard; request replay reviews (any member).
- **EDITOR+:** edit own decks; rename, reformat and re-note teammates' decks; manage versions and branches;
  move teammates' decks between the team's folders; toggle a deck's public link; **delete decks**; create,
  rename and move team folders; create and apply team tags.
- **ADMIN+:** publish team decks to public browse/search lists; delete team folders; move teammates'
  sym-linked decks; curate any match shared with the team; manage stats periods; connect the Discord channel;
  pick dashboard archetypes; toggle deck editing.
- **OWNER only:** demote a team folder back to personal.
- **Editing a teammate's card list is off by default**, even for admins, until an OWNER or ADMIN turns on "Let
  members edit each other's decks". The stated reason: a shared deck can be loaded into a live Karabast game, so a
  save can cost a teammate that game. A warning banner shows on teammates' decks.
- **Per-folder VIEWER override** makes a member read-only on one folder (lock icon in UI).
- **Privacy rules worth copying as a pattern:** team decks never appear in public browse/search by default;
  a team deck's decklist can be URL-shared but its match history and replays "are never world-public"; roster
  and review activity are invisible to non-members even on a public match link. [obs] team-folders.md,
  team-replay-reviews.md

### UX flows

- **My Decks page:** a scope strip of chips (All, Personal, one per team) appears only when you are on a team.
  The left sidebar has a Teams section. Team folders show the team photo; viewer-only folders show a lock;
  team decks carry a team badge after the format badge. "Created by me" is the one view that mixes scopes, under
  section headers. The Save dialog's folder picker groups Personal and per-team folders and hides folders you
  cannot write to. [obs] team-folders.md, <https://swu-forge.gitbook.io/docs/decks/workshop.md>
- **Moving between scopes:** right-click menu "Move to <team>" (promote) and "Make personal" (demote);
  drag-and-drop into writable team folders; cross-scope folder drags are blocked on purpose. [obs] team-folders.md
- **Team Decks page:** tree of all team folders with expand/collapse-all, and a trophy on the best-performing
  version of each archetype (leader plus base, at least 10 decided games). [obs] team-folders.md
- **Team home dashboard:** KPI strip (games logged, team win rate **against the field**, with games between two
  teammates excluded), a win/loss-over-time chart (net record per archetype, top 5 by default or an admin-curated
  up to 8, saved on the team), win rate by archetype (at least 10 decided games), most played. [obs] team-battle-log.md
- **Team Battle Log:** archetype rollup grouped by Leader+Base, Leader, Base type or Pilot, with Pilot, Archetype,
  Opponent, tag, date and min-games filters; archetype detail with a radar and a win/loss timeline. Plus
  **Team Activity** feed (newest match first, cursor-paginated), **Team Matchups** matrix (rows our archetypes,
  columns opponents, cells under 3 games dimmed), **Opponent's Log** (opponent-perspective record, sorted by
  who beats us most), and **Stats periods**. [obs] the five `teams/team-battle-log*` doc pages
- **Replay review queue:** any member can request a review of a match shared with the team, from the team or from
  named teammates. Tabs: For you, For the team, You reviewed, Completed, You requested, All. Commenting on the
  replay _is_ the review; "Done reviewing" is the only explicit control. A count badge on Teams in the site header
  sums matches waiting on you. Optional Discord channel announcements (never leak replay contents) and DMs to
  linked Discord accounts. "Nothing is emailed." [obs] team-replay-reviews.md

### Integrations with decks and tournaments

- **Decks:** deep. Folders, tags, sym links, versions and branches, share images (a QR code only for the owner or
  team members) all understand team scope. [obs] managing-decks, tagging-decks, sym-linking-decks, team-folders.md
- **Games:** the team's core data comes from a **browser extension that records Karabast games** ("Kara Tracker").
  Recording scope (settings, "Team recording scope", one checkbox per team, joining a team auto-checks it) decides
  which teams a new match is shared with; "orphaned" and "unshared" matches have admin-visible repair controls.
  Only games played with a deck linked to a saved SWU Forge deck feed team stats ("Unlinked decks" are replay-only).
  [obs] <https://swu-forge.gitbook.io/docs/battle-log/battle-log/recording-scope.md>, blog post, team-battle-log.md
- **Tournaments / leagues:** **none found.** No team standings, no tournament entry, no league, no pairing. The
  sitemap has ~470 URLs, almost all `/decks/{id}`, plus `/`, `/public-decks`, `/search`, none matching
  team/tournament/league. [obs] <https://swuforge.com/sitemap.xml>. The only "tournament" mentions in the docs are
  example tag and version labels, plus a Melee export format. [obs] llms-full.txt
- **Discord:** used for team review announcements (admin connects server and channel) and for supporter/creator
  role gating. OAuth asks only for identity. [obs] team-replay-reviews.md, connect-discord.md
- **Public API:** `/openapi.json`, `/api/docs`, `/about` all 404. No public API found.

### Pricing and gating

- **Free** includes "build and save decks, track your collection, Battle Log". Paid tiers (Foundry Apprentice
  $20/yr, Foundry Smith $5/mo, Forge Master $10/mo) list Plain Language Search, card scanning, beta access, Discord
  roles and feature-request priority. No tier mentions teams. [obs] membership.md, <https://swuforge.com/subscribe>
- **Inferred:** teams are free for everyone and the 3-team cap is the only product limit. It reads as an anti-abuse
  and clutter limit, not a revenue lever. **[inferred]**

### Nearest analogues not covered by "team"

- **Content creators and coaches** are first-class in the Terms ("creator's community", "a coach"), gated by Discord
  role. Whether this is a variant of the same Team entity is **UNVERIFIED**; the cap exemption suggests it is
  a team with a different join path. [obs] terms, section 5
- **Multiple profiles per account** (e.g. one per team) with sym links as the bridge between them. A power-user
  answer to "I am on two teams and don't want results to mix". [obs] profiles.md, sym-linking-decks.md

## Implications for novastack

Novastack's TODO already lists "Teams / co-owned decks, as Piltover Archive has. Only worth it with a user base"
(`/Users/fullmerjosh/me/novastack/TODO.md`). Points below are my reading **[inferred]**, not swuforge claims.

- **swuforge's team value is driven by data novastack does not have.** Their stats, matchup matrix, opponent log
  and review queue all depend on an automatic game-recording extension for Karabast. The Cyberpunk TCG site
  has no equivalent source, so most of their _team_ surface does not port. What does port is the cheap half:
  shared folders, roles, tags and the deck-editing guard.
- **A minimal viable team is small:** team, membership with role, team-scoped deck folders, and role checks on
  deck mutate/delete. Skip recording scope, review queue, stats periods, dashboards.
- **Steal the guardrails, they are cheap:** (1) card-list edits restricted to the creator by default behind an
  admin toggle; (2) decks stay in the team and only the creator can take one out; (3) team folders never leak into
  public browse/search; (4) team names unique case-insensitively and distinct from usernames; (5) a hard
  cap on teams per person; (6) demote and promote only at the top-level folder to avoid mixed-scope trees.
- **Mind the existing flat-collection ADR.** `docs/adr/0003-the-collection-is-flat-and-binders-are-showcases.md`
  says the collection is flat. swuforge never shares collections within a team (nothing in the docs does), only
  decks, so a team collection is unproven territory.
- **Roles collapse nicely for a small site:** swuforge's EDITOR/ADMIN split exists mostly because of live-game
  and public-listing concerns. Three roles (owner, editor, viewer) probably cover novastack until tournament-level
  features exist.
- **Migration discipline:** novastack has real users on prod D1, so any `team_*` tables and a nullable
  `team_id` on folders must be additive, with no backfill requirement. Per-profile membership (swuforge) is a
  complication novastack can skip if accounts have one identity.
- **Tournament teams are a different feature.** If the goal is team-based tournament or league support
  (squads entered in an event), swuforge is not a model for it. Novastack's existing tournament ingest would be the
  place to look instead.

## Open questions

- How are teams created, invited into and administered (UI, invite links, role assignment, ownership transfer)?
  Needs a signed-in session; nothing in the public docs covers it.
- What exactly is the creator/coach Discord-role team, and does a creator's community share decks like a team?
- Do team members see each other's personal folders anywhere? Docs say personal folders are private. [obs] blog post
- Are there team size limits (members per team)? None found. **UNVERIFIED**
- Is there activity or audit logging for team deck edits? Docs mention deck history but not a team audit log.
  Not checked beyond the pages listed.
- Linked repo `github.com/acousineau/swu-deck-visualizer` is cited by the docs for `team-top-decks` and
  `teammate-matchups` how-tos, but returned **404** (private or removed), so those two pages were not read.
- Discord invite (`discord.gg/4zqR5g9dvt`), X and Ko-fi were not opened: the Discord needs an account, the others
  are unlikely to add team detail.
- Blog posts in range: 3 posts (2026-09-04, 09-18, 09-25); only the last is about teams, and it duplicates the docs.

## Sources

All fetched 2026-12-06.

- <https://swuforge.com/> (home, nav, "Teams" feature blurb)
- <https://swuforge.com/llms.txt> and <https://swuforge.com/docs/llms.txt> (404)
- <https://swuforge.com/robots.txt>, <https://swuforge.com/sitemap.xml>
- <https://swuforge.com/teams> (303 to `/`, signed-in only)
- <https://swuforge.com/subscribe>, <https://swuforge.com/terms> (section 5, "Teams, Content Creators, and Coaching"),
  <https://swuforge.com/support> (no team content)
- <https://swuforge.com/blog> and <https://swuforge.com/blog/2026-09-25-deck-placement>
- <https://swu-forge.gitbook.io/docs/llms.txt>, <https://swu-forge.gitbook.io/docs/llms-full.txt> (docs index and full text)
- Team docs: `.../docs/teams/team-folders.md`, `team-replay-reviews.md`, `team-battle-log.md`,
  `team-battle-log/team-activity.md`, `team-matchups.md`, `team-opponent-log.md`, `team-stats-periods.md`
- Related docs: `.../docs/decks/managing-decks/sym-linking-decks.md`, `tagging-decks.md`, `.../decks/workshop.md`,
  `.../docs/battle-log/battle-log/recording-scope.md`, `.../battle-log/battle-log.md`,
  `.../account/profiles.md`, `settings.md`, `membership.md`, `connect-discord.md`, `.../more/blog.md`
