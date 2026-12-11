---
status: open
tracker: local-markdown
---

# Teams Map

## Where we are (2026-12-11)

- **Phases A and B are built and committed, nothing pushed or deployed**: tickets 01-08 and 13-15 are closed. Migrations
  0017, 0018 and 0019 are applied to the local database only; production has 0016. The user owns applying them, deploying,
  and running the results-only backfill (`docs/runbooks/melee-cron.md`).
- **Not released: the Teams link is out of the nav** (desktop and mobile, removed 2026-12-11 at the user's request). `/teams`
  and the Account page's Melee panel are still reachable by URL. To restore the link, revert the commit that removed it from
  `src/lib/components/Nav.svelte`.
- **Next: ticket 09** (Game Record model, a grilling; unblocked). It is designed around the two real samples in hand:
  a ChoomBattler replay (decklist partial, see `docs/research/choombattler-replays.md`) and, still missing, a Cyberdeck Tools file.
- **Then 10 and 12**: 10 is blocked on 09 and on ticket 11's answers (ChoomBattler forbids scripted collection); 12 on 09 and 10.
- **Ticket 11 is the user's** (outreach to ChoomBattler, Cyberdeck Tools, WeirdCo). Nothing else waits on it except 10.
- Features not on this map, if the user wants more before Phase C: head-to-head and round tables from ingested matches,
  Discord/Metafy joining, deck comments, an event lock-list snapshot.

## Destination

Players can form **Teams** on Novastack and work together on lists. Delivered in three phases, each
shippable on its own; a later phase never blocks an earlier one.

- **Phase A, Playgroup.** A signed-in user creates a Team, invites others by single-use link, and assigns roles.
  A Team owns **Team Folders**; Members see what is in them, and each deck stays editable only by its
  creator. Team decks never appear in any public surface. This is the swuforge-shaped half and the one
  that ports cheaply.
- **Phase B, Tournament layer.** A Team is a roster that can be read against the Melee data Novastack
  already ingests: members' Standings, Tournament Decks and a team-scoped meta view. swuforge has no
  equivalent (it does not ingest tournaments). Needs accounts to be linked to Melee players, which
  nothing does today, and by `Username`, since a Melee `Player.ID` is per event. Events with no
  published decklists are not ingested today (ticket 13 reopens that).
- **Phase C, Match records.** Teams (and individuals) can record games and read win rates by Legend
  trio, opponent and deck. The route in is **user-uploaded replay files**, Cyberdeck Tools first, plus
  a request for a partner export. No browser-extension recorder. This is the swuforge Battle Log
  reduced to what the data honestly supports.

Build-as-you-go, like the other maps: a ticket is done when its code ships, not when its question is
answered.

## Why this shape

Grounded in the research notes, all dated 2026-12-06:

- `docs/research/swuforge-teams.md`: what swuforge's Teams are (roles, shared folders, guardrails,
  recording scope, replay reviews) and which half depends on recorded games.
- `docs/research/swuforge-features.md`: the wider product, plus an audit of which borrowable ideas
  Novastack already has.
- `docs/research/cyberpunk-sim-replays.md`: no Cyberpunk sim has a documented partner API; two have
  real exportable replays (Cyberdeck Tools sim, PUNKSIM), the rest are account-bound or ToS-hostile.
- `docs/research/swuforge-ecosystem.md`: swuforge is closed-source, anonymous-operated, paid-tier
  funded; its terms ban bulk scraping.

TODO.md already says "Teams / co-owned decks, as Piltover Archive has. Only worth it with a user base."
This map is the answer to "what would it be", not a verdict that the user base is there. Phase A is the
cheap proof; stop after it if nobody uses it.

## Notes

- **Prod has real users.** Every schema change is additive with a prod path (new tables, nullable
  columns, no backfill requirement). Nothing here may clobber existing decks or folders.
- **Precedent to match.** Decklist Folders (map in `.scratch/decklist-folders/`,
  schema `deckFolders` in `src/lib/server/db/schema.ts`) already reserve `parentFolderId`; decks are
  zero-or-one folder; visibility words are **Shared** and **Unlisted** (`CONTEXT.md`, Visibility).
  Team Folders should be a variant of that, not a parallel mechanism. The folders map explicitly
  decided against tags and multi-folder membership; do not reopen that here.
- **Flat Collection.** `docs/adr/0003-the-collection-is-flat-and-binders-are-showcases.md` and
  `CONTEXT.md` say a Collection is one per user and always private. Teams do **not** share Collections.
  Team-level "who owns what" is explicitly out of scope; swuforge does not do it either.
- **Prerender and edge cache.** `/cards`, `/` and the like are prerendered; team data must never leak
  into a cacheable response (`src/lib/server/signed-in-hint.ts`, `docs/spec/deckbuilder.md` §32).
- **One identity per account.** swuforge has per-profile membership (up to 5 profiles per account) and
  sym links as the bridge. Novastack has one identity per account; skip all of it.
- **Guardrails worth copying from swuforge** (each is a cheap invariant, all `[obs]` in the teams note):
  1. card-list edits restricted to the deck's creator by default, behind a per-team switch (off),
     even for admins;
  2. a deck stays in the team and only its creator can take it out;
  3. team decks and their history never appear in public browse, search, sitemap or OG;
  4. team names unique case-insensitively and distinct from usernames (**not adopted**, ticket 01: we
     have no directory, so names are non-unique labels);
  5. a hard cap on teams per person (swuforge: 3; ours is 5, counting Owner and Competitor only);
  6. promote and demote a deck between personal and team only at the top level of a folder tree (moot:
     Team Folders are flat).
- **Roles.** swuforge has OWNER/ADMIN/EDITOR/VIEWER plus a per-folder override that can only lower a
  role. Settled in ticket 01: three (Owner, Competitor, Viewer), no override, no Admin.
- Consult `sveltekit-svelte5-tailwind` and `svelte-core-bestpractices` skills, and the `svelte` MCP
  server, for anything touching Svelte. Use `/grilling` and `/domain-modeling` for ticket 01 and 10,
  `/prototype` for ticket 05.

## Tickets

Phase A, Playgroup

- [01 Domain model and vocabulary](tickets/01-domain-model-and-vocabulary.md)
- [02 Schema and additive migration](tickets/02-schema-and-additive-migration.md)
- [03 Membership, invites and roles](tickets/03-membership-invites-and-roles.md)
- [04 Permission and visibility guards](tickets/04-permission-and-visibility-guards.md)
- [05 Prototype the team UI](tickets/05-prototype-the-team-ui.md)
- [06 Team Folders and the team page](tickets/06-team-folders-and-team-page.md)

Phase B, Tournament layer

- [07 Link an account to a Melee player](tickets/07-link-account-to-melee-player.md)
- [08 Team tournament views](tickets/08-team-tournament-views.md)
- [14 Melee link build](tickets/14-melee-link-build.md)
- [13 Results-only tournaments](tickets/13-results-only-tournaments.md)
- [15 Results-only build](tickets/15-results-only-build.md)

Phase C, Match records

- [09 Match record model](tickets/09-match-record-model.md)
- [10 Replay upload: Cyberdeck Tools first](tickets/10-replay-upload-cyberdeck-tools.md)
- [11 Partner export outreach](tickets/11-partner-export-outreach.md)
- [12 Team Battle Log](tickets/12-team-battle-log.md)

## Decisions so far

- **Scope settled with the user, 2026-12-06:** a Team means both a playgroup and a tournament roster,
  phased; the plan covers the replay path as Phase C.
- **Domain model settled, ticket 01, 2026-12-07.** Full detail in the ticket's Resolution; terms in
  `CONTEXT.md` ("Teams"); ADR `docs/adr/0005`. In short:
  - Roles: **Owner, Competitor, Viewer**. Several Owners allowed, at least one always. Viewer from day one.
  - Anyone on a Team is a **Member** (the role names are the three above).
  - Decks stay creator-owned; the Team owns flat **Team Folders**; filed decks are **Team-only** by
    effective visibility, never a rewrite. No co-editing in Phase A.
  - Join by **single-use, revocable, 7-day Invite** the Owner makes and shares directly. Discord and
    Metafy sign-up are later sources for the same membership.
  - Caps: 5 teams per person (Owner/Competitor only; Viewer uncapped), no member cap, 200 unredeemed
    Invites per Team. Names are non-unique labels.
  - Nothing public. Tiered roster: Viewers see Owners, Competitors and a Viewer count, not each other.
  - Last Owner cannot leave. Team deletion unfiles every deck back to its creator.
- **Prototype verdict, ticket 05, 2026-12-07.** Teams is its own area (nav item, `/teams` list, team page);
  My decks changes only by a team section in its Folder picker and a Team-only pill. Team page layout is
  the Account page's (left-hand section nav: Decks, People, Settings), wider overall. Team Folders get an **audience** (Everyone, or
  Owners and Competitors); a Competitor deletes only empty folders; Team Folders live in their own table.

- **Melee Links settled, ticket 07, 2026-12-07.** Account-wide and self-declared; several usernames per account, one account
  per username (first claim wins); disputes judged by hand; a rename means adding the new name and keeping the old; never
  public; team views show Owners and Competitors only. Evidence (hri.gg, CyberpunkTCG.com's own Melee link, Melee's profile
  page being unreadable) is in the ticket. Build is ticket 14.

- **Team tournament views built, ticket 08, 2026-12-07**: a Tournaments tab (members, what the team plays against the
  field, results by event, one event), Owners and Competitors only. Migration 0018 fixes two query-cost problems the build
  found. Events with no published lists are still not counted (ticket 13).

- **Results-only events settled, ticket 13, 2026-12-07**: ingest every event with no published decklists in full (standings,
  rounds and matches), marked results-only, after its 3-day window lapses; out of every deck-based statistic and the event
  list, but in a Team's views. Chosen over a standings-only version on the strength of what hri.gg builds from matches.
  Build is ticket 15.

- **ChoomBattler found as a replay source, 2026-12-09** (user-supplied link): JSON seed + action log, partial decklists (`hidden-card`), public API, **but its About page bans collecting replays by script**. Nothing built until ticket 11 gets an answer; the Game Record must allow an optional, partial decklist. See `docs/research/choombattler-replays.md`.

## Out of scope

- Browser-extension game recording (Kara Tracker style): fragile, ToS exposure, one adapter per sim,
  Chrome Web Store review. Revisit only if a sim publishes a partner API.
- Replay-review queue with Discord announcements, stats periods, saved archetype dashboards. Parked
  until Phase C has real data; swuforge's versions of these assume automatic recording.
- Shared Collections, team wantlists, team Binders (flat-collection ADR).
- Multiple profiles per account, content-creator/coach Discord-role teams (swuforge's mechanism for
  the latter is undocumented).
- Paid tiers and gating. Teams are not gated on swuforge either.
