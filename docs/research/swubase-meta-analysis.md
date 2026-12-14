# Research: swubase's meta and data-analysis features, inventoried for a Cyberpunk TCG comparison

Gathered **2026-12-14**. Sources: the live site <https://swubase.com> read in a browser (client-rendered SPA, so
page text was read from the rendered DOM, plus the site's own JSON endpoints it calls), and the open-source repo
`the-medo/swu-collection` (AGPL-3.0, read via `raw.githubusercontent.com`, branch `main` on the day, no commit
pinned). Tags: **[live]** seen on swubase.com, **[src]** read in the repo, **[inferred]** my reading,
**not stated** = no page or code says. Nothing here is third-party except one article swubase itself links to
(section 3.6). This note describes behaviour and formulas in my own words and copies no code (AGPL).

It is deliberately a **second pass** over ground already covered by `swubase-surfaces.md` (2026-11-16, source
first), `swubase-deck-view.md` and `swubase-bracket.md`. What is new here: live numbers on a 1,958-player event,
the definitions swubase prints on its own pages, the exact draw/bye/mirror handling, and **two corrections** to
the earlier note (see "Corrections" below).

## Scope and method

- **Checked first, per standing rule:** `https://swubase.com/llms.txt` and `https://swubase.com/docs/llms.txt`
  both return HTTP 200 with the same 2,203-byte SPA HTML shell, so neither exists. `/sitemap.xml` returns the
  same SPA shell (3,317 bytes, HTML), so there is no sitemap. `/robots.txt` is a Cloudflare-managed file:
  `User-agent: *` gets `Content-Signal: search=yes,ai-train=no,use=reference` and `Allow: /`, and a long list
  of named AI-training crawlers (including `ClaudeBot`, `anthropic-ai`, `Claude-Web`, `GPTBot`, `CCBot`) is
  `Disallow: /`. <https://swubase.com/robots.txt>. **Flag for the reader:** this research was a user-directed
  read with a browser, not a crawl, and it stayed on a handful of pages, but the file says "no AI training"
  and "reference use". Treat the content as reference for design decisions, do not republish or train on it.
- **Pages read live (no login, no form submission, no cookie banner accepted):** `/meta` (default Premier,
  "Icons 27 [Premier - IC27 S2]", min type Planetary Qualifier) with Meta Analysis in Chart/Table/Plot/APR modes,
  Matchups (several modes, the custom filter, one drill-down dialog), All Decks, Card Statistics (All Cards and
  Leader); `/tournaments/featured`, `/tournaments/all`, `/tournaments/planetary-qualifiers`; and the largest
  tournament in the database, **Galactic Championship - Day One** (1,958 players, 3 days, 255 on day two), tabs
  Details, Meta Analysis (Table), Matchups, All Decks (one deck opened).
  `https://swubase.com/tournaments/a9919d4b-2417-4efe-aaa8-cd6167bed63b/details`.
- **Their JSON endpoints are anonymous** and are the same ones the SPA calls: `GET /api/meta`, `POST /api/cards`,
  `GET /api/tournament?...`, `POST /api/tournament/bulk/data`. I called `GET /api/tournament` once myself,
  sorted by attendance, to find the biggest event. No documentation for any of them exists (no OpenAPI, no
  public API page, no changelog or methodology page found in the nav or the repo tree); treat them as an
  internal contract that can change. <https://swubase.com/api/tournament?format=1&sort=tournament.attendance&order=desc&limit=5&offset=0>
- **Repo files read** (all under
  `https://github.com/the-medo/swu-collection/blob/main/frontend/src/components/app/`, abbreviated `repo:`):
  `tournaments/TournamentMeta/{TournamentMetaAnalyzer.tsx, isMetaPartEntry.ts, tournamentMetaApr.ts,
TournamentMetaDataTable.tsx, TournamentMetaPieChart.tsx, tournamentMetaSearch.ts, TournamentMetaAprChart.tsx}`,
  `tournaments/TournamentMatchups/{hooks/useMatchupData.ts, hooks/useFilteredMatches.ts,
utils/createMatchupResult.ts, utils/getWinrateColorClass.ts, components/MatchupTableCell.tsx}`,
  `meta/LeaderProfile/{LeaderProfile.tsx, leaderProfileData.ts, LeaderBreakdownLink.tsx, ProfileMatchups.tsx}`,
  `meta/MetaTabs/MetaTabs.tsx`. Repo tree: <https://api.github.com/repos/the-medo/swu-collection/git/trees/main?recursive=1>.
- **Request accounting (honest):** swubase.com: 4 plain GETs (llms, docs/llms, robots, sitemap), 2 full browser
  page loads (`/meta`, the GC tournament page) at roughly 25 requests each counting scripts and fonts, about 10
  further SPA API calls from client-side tab changes, 1 hand-issued `fetch`. That is an estimate of about 65-70,
  under the ~80 cap, but I did not export the browser's network log to count exactly. Spacing: plain GETs 1 s
  apart; browser actions were driven by me one at a time, roughly 1-3 s apart. GitHub: 1 tree call and about 16
  raw-file fetches, 1 s apart. `swu.report`: 1 fetch. Browser snapshots were written by the tool to
  `.playwright-mcp/` (git-ignored); scratch copies of repo files are in `/tmp/swu_raw/`. Neither is part of
  the repo.

### Corrections to `swubase-surfaces.md`

1. **The Table view's "%" columns are not conversion rates.** Live, each "% " is the key's _share of that stage's
   field_: on the GC event Han Solo shows Day 2 Count 74 and Day 2 % 29.0%, and 74 / 255 day-two players =
   29.0%; Top 64 19 / 64 = 29.7%. A true conversion rate (decks of that key that reached the stage / all decks of
   that key) is computed in the code (`conversionTop8`, `conversionDay2`, `conversionTop64`,
   `conversionChampions`, repo: `tournaments/TournamentMeta/TournamentMetaAnalyzer.tsx`) and passed into the
   Chart view's pie data for its tooltip, **[src]**; I did not hover the tooltip live, so what text it shows is
   unverified.
2. The matchup match filter labelled **"Advancing player matches"** is the code's `day2` filter; its exact rule is
   in section 3.3. The earlier note called it "day 2".

## 1. Site map relevant to meta analysis

Left nav, EXPLORE group **[live]** <https://swubase.com/meta>: Meta analysis, Tournaments, Tournament map,
Public decks, Favorite Decks, Creators (Beta), Collections, Wantlists. PLAY group: Sealed deck, Teams, Comparer.
Top: Search cards, Card database. Version string `v9.23.0`.

There is **no** top-level Players, Trends, Tiers, Leaders/Bases index, or "insights" page in the nav **[live]**.
Time movement lives inside Tournaments (week-to-week) and the meta-period selector. Per-leader detail lives
inside `/meta` (Card Statistics and the Leader Profile). Per-player surfaces: none public (accounts only), see
`swubase-surfaces.md` section 1.

Global controls on `/meta` **[live]**: **Format** (Premier shown; list not opened), **Meta period** ("Icons 27
[Premier - IC27 S2]"), **Min. type** (tournament tier: LGS tournament, Store Showdown, 1-day Major Tournament,
Planetary Qualifier, 2-day Major Tournament, Open, Sector Qualifier, Regional Qualifier, Galactic Championship,
in that dropdown order). All are URL state (`formatId`, `minTournamentType`, `page`).
<https://swubase.com/meta?formatId=1&minTournamentType=pq&page=meta>. Tournament type rows carry a numeric
`sortValue` and a `major` flag in the API (Galactic Championship 500, 1-day Major 150, PQ 200 from the request
`minType=200`). <https://swubase.com/api/tournament?minType=200&format=1&maxDate=2026-12-14&meta=22&sort=tournament.date&order=desc&limit=250&offset=0>
"Min. type" is a **>= filter on tier**, not an exact type.

## 2. Feature inventory by section

### 2.1 Meta Analysis (`/meta?page=meta`, and the same tab inside any event or group)

Header facts **[live]** for the default scope: **54 tournaments**, **"Total decks analyzed: 2006"**.
Consistency check: the APR panel says 48 tournaments / 1,778 field decks for the Field to Top 8 stage and one
2-day event with 228 decks, 1,778 + 228 = 2,006. <https://swubase.com/meta?formatId=1&minTournamentType=pq&page=meta&maViewMode=apr>

| feature                         | what it shows                                                                                                                                                                               | filters / controls                                                                                                                                      | metric definition                                                                                                                                                                                                                    | source                                                                                                                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chart view                      | Bar chart of count per group plus a pie; an "Others" bucket; an "Unknown" group for decks that cannot be read                                                                               | Highlight-leader text search; "meta part"; "group by"                                                                                                   | Count = decks per key. Pie shows the first 20 keys then folds the rest into "Others" (default constant `visibleItemLimit = 20`; the live legend showed 9 named slices plus Others, so the pie may use a different cut, unreconciled) | live <https://swubase.com/meta?formatId=1&minTournamentType=pq&page=meta>; src `repo:tournaments/TournamentMeta/tournamentMetaSearch.ts`                                                                  |
| Table view                      | One row per key. Columns: Count, Percentage, Winrate, Top 64 Count, Top 64 %, Day 2 Count, Day 2 %, Top 8 Count, Top 8 %, Champions Count, Champions %                                      | **Min. deck count** number box (hides keys with fewer decks, default none); same part/group controls                                                    | Percentage = key's count / decks in _that_ stage. Stage columns are counts and shares of each stage's field, not conversion. Winrate = see section 3.1                                                                               | live <https://swubase.com/meta?formatId=1&minTournamentType=pq&page=meta&maViewMode=table>; src `repo:tournaments/TournamentMeta/TournamentMetaDataTable.tsx`                                             |
| Plot view                       | Bubble scatter, "91 deck groups"; x = win rate 0-100%, y = meta share, bubble size = occurrences; hover/focus for detail, select to open decks                                              | Highlight leader                                                                                                                                        | "Small samples are enlarged for visibility" (stated on the page). No confidence interval                                                                                                                                             | live <https://swubase.com/meta?formatId=1&minTournamentType=pq&page=meta&maViewMode=map>                                                                                                                  |
| APR view                        | Ranked list of groups with five columns: Combined APR, Field to Day 2, Field to Top 8, Day 2 to Top 8, Top 8 to Champion, each with the "n to m decks" it came from; "81 of 91 deck groups" | **Min. recorded decks** (default 2 in source), sort by any of the five columns, "Show more" paging, "Tournaments and sample counts by stage" disclosure | See section 3.6 (stated formula)                                                                                                                                                                                                     | live <https://swubase.com/meta?formatId=1&minTournamentType=pq&page=meta&maViewMode=apr>; src `repo:tournaments/TournamentMeta/tournamentMetaApr.ts`, `TournamentMetaAprChart.tsx`                        |
| Meta part ("part of the field") | Re-scopes everything to a subset of decks                                                                                                                                                   | **All Decks / Top 8 / Champions**; **Day 2** appears only when _every_ tournament in scope is multi-day; Top 64 exists as a table column and in code    | All = every deck; Top 8 = placement <= 8; Champions = placement 1; Day 2 = placement <= the event's recorded day-two player count (needs that count); Top 64 = placement <= 64                                                       | src `repo:tournaments/TournamentMeta/isMetaPartEntry.ts`; live: the event page offers "All Decks / Day 2 / Top 8 / Champions" <https://swubase.com/tournaments/a9919d4b-2417-4efe-aaa8-cd6167bed63b/meta> |
| Group by ("meta info", 7)       | The key a deck is bucketed under                                                                                                                                                            | Leaders, Leaders & Bases, Bases, Aspects, Aspects (Base), Aspects (Detailed), Sets                                                                      | Key derived from the deck's leader/base card ids and aspect counts. For Aspects a double-aspect deck counts once per aspect and the page warns percentages are skewed (source note)                                                  | live same URL; src `repo:tournaments/TournamentMeta/TournamentMetaAnalyzer.tsx`                                                                                                                           |
| Methodology note on the page    | "Winrates are computed from filtered decks, so decks in top 8 will have naturally higher winrates than others. Mirror matches are not cleared from this view."                              | n/a                                                                                                                                                     | Stated verbatim on the page                                                                                                                                                                                                          | live <https://swubase.com/meta?formatId=1&minTournamentType=pq&page=meta>                                                                                                                                 |

Example live rows (default scope): Mace Windu (IC27) 283 decks, 14.1% share, 51.9% winrate, 64 in Top 8 (16.3% of
the Top 8 field), 5 champions (10.2%); Lando Calrissian (LAW) 224 decks, 58% winrate, 15 champions (30.6%); Doctor
Hemlock (HMW) 157 decks, 60.3% winrate. <https://swubase.com/meta?formatId=1&minTournamentType=pq&page=meta&maViewMode=table>

### 2.2 Matchups (`page=matchups`, event, group)

| feature                             | what it shows                                                                                                                                                                                                                                                                                                                                                                                               | filters / controls                                                                                                                                          | metric definition                                                                                                                                                                                                                                                                                                                                                                 | source                                                                                                                                                                                                                            |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Matchup matrix                      | Keys sorted by total decisive matches (descending), each row against each column; diagonal "-"; every row has a total cell (e.g. Mace Windu 564/580) and the header cell shows total matches ("Total 6188 mtch")                                                                                                                                                                                            | Group by (same 7 options as meta); **Display mode** 4: M W/L (match wins/losses), M WR%, G W/L (game wins/losses), G WR%; row/column "Table filters"        | M WR% = wins / (wins + losses) for the row key against the column key; draws excluded; mirrors excluded; byes excluded (section 3.2)                                                                                                                                                                                                                                              | live <https://swubase.com/meta?formatId=1&minTournamentType=pq&page=matchups>; src `repo:tournaments/TournamentMatchups/hooks/useMatchupData.ts`                                                                                  |
| Match filter                        | Which matches feed the matrix                                                                                                                                                                                                                                                                                                                                                                               | **All matches / Advancing player matches / Top 8 / Custom filter** (custom: **Min rd**, **Min pts**)                                                        | Advancing = at least one of the two players placed at or inside the event's day-two cut (events with no day-two count contribute no matches); Top 8 = both players finished top 8 (any round, not just elimination rounds, inferred from the code); Custom = round >= min and **either** player's points entering the match >= min (the code comment calls this a simplification) | live `...&page=matchups&maMatchFilter=custom` <https://swubase.com/meta?formatId=1&minTournamentType=pq&page=matchups&maViewMode=map&maMatchFilter=custom>; src `repo:tournaments/TournamentMatchups/hooks/useFilteredMatches.ts` |
| Cell colouring                      | Cells shaded by win rate in eight bands                                                                                                                                                                                                                                                                                                                                                                     | none                                                                                                                                                        | >= 58% strongest green, 54, 52, 50 (very light green), 48 (very light red), 46, 42, below 42 strongest red. **No minimum sample is applied to a cell**; a 1-0 cell colours like a 100-0 cell (live matrix shows tiny cells such as 3/0 and 1/0)                                                                                                                                   | src `repo:tournaments/TournamentMatchups/utils/getWinrateColorClass.ts`, `components/MatchupTableCell.tsx`                                                                                                                        |
| Drill-down dialog                   | Click an off-diagonal cell: "Matchup: Mace Windu (IC27) vs Lando Calrissian (LAW)", "202 matches matching the current matchup filters", record 68 - 110. Rows: tournament and date and size ("PQ - Bern, CH 12/13/26 (42 players)"), round ("R1 of 6", "Semifinals"), each player with deck label, points entering the match, **final record and points** ("Final 7-1-1 (13 pts)") and username, game score | Min. tournament attendance, Min. round, Deck A result (Any/Win/Loss), Both players top %, Top cut rounds only, Clear filters; click a deck to open its list | Note 202 matches vs 178 decisive (68 + 110): the 24-match gap is consistent with draws being listed but not counted (inferred)                                                                                                                                                                                                                                                    | live, dialog opened from the M WR% matrix                                                                                                                                                                                         |
| Saved filters                       | Signed-in users can save row/column filters per format                                                                                                                                                                                                                                                                                                                                                      | accounts                                                                                                                                                    | not studied live                                                                                                                                                                                                                                                                                                                                                                  | src per `swubase-surfaces.md` section 4.2                                                                                                                                                                                         |
| Leader Profile: per-leader matchups | Matchup table scoped to one leader's decks, rows = that leader's bases, columns = opponent decks, "No eligible matches for this selection" empty state                                                                                                                                                                                                                                                      | route `maProfileLeader`, optional base                                                                                                                      | Match counted once per (tournament, round, both decks) even if duplicated in the data; an entry whose duplicates disagree is dropped; byes and same-leader+base pairs excluded; **draws are kept as a third count here**                                                                                                                                                          | src `repo:meta/LeaderProfile/leaderProfileData.ts`, `ProfileMatchups.tsx`. Not reached live: the "leader breakdown" link did not appear on Card Statistics, so UNVERIFIED live                                                    |

### 2.3 All Decks (`page=decks`)

| feature                  | what it shows                                                                                                                                                                                                                     | filters / controls                          | definition                                                                                                                                        | source                                                                                                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Decks table              | `#` placement, Deck (leader, base, aspect tags), Score, Player. Score is **W-L-D**, e.g. 7-1-1, 13-1-1                                                                                                                            | **Leader**, **Base**, **Reset Filters (n)** | Placement = final standing in that event                                                                                                          | live <https://swubase.com/meta?formatId=1&minTournamentType=pq&page=decks>                                                                                                                |
| Best placement by leader | Strip of chips "#1 #3 #4 #7 ..." per leader in the event                                                                                                                                                                          | event page only                             | not stated; reads as the best finish per leader                                                                                                   | live <https://swubase.com/tournaments/a9919d4b-2417-4efe-aaa8-cd6167bed63b/decks>                                                                                                         |
| Deck panel with path     | Select a row: Decklist / Charts / Image tabs, layout and group-by, main deck 50 / sideboard 10, price, export, "Add to comparer", "Duplicate"; plus the player's **path through the event** (opponent, opponent deck, game score) | `maDeckId` in the URL, linkable             | Path coverage looked partial: the GC deck listed 6 opponent rows then `0-0` placeholders (inferred: matches imported incompletely for that event) | live `.../decks?maDeckId=733c35a9-e0f0-492d-8f75-e6495175b80b` <https://swubase.com/tournaments/a9919d4b-2417-4efe-aaa8-cd6167bed63b/decks?maDeckId=733c35a9-e0f0-492d-8f75-e6495175b80b> |
| Compare presets          | After picking a leader in the PQ view: "Best 5", "Best 10", "Top 8", "Top 16" ("The 5 highest-placed distinct lists in this analysis") then "Compare 5 decks" into `/comparer`; also "Show decks", "Card statistics"              | PQ page selection                           | "distinct lists" wording; dedupe rule not stated                                                                                                  | live <https://swubase.com/tournaments/planetary-qualifiers?weekId=all&metaId=22>                                                                                                          |

### 2.4 Card Statistics (`page=card-stats`)

| feature                                                   | what it shows                                                                                                                                                                                              | filters                                                                                                                          | definition                                                                                                                                                                                                                                                                                                                        | source                                                                                        |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| All Cards / Aspect / Leader / Leader-Base / Matchup stats | Per card: **MD (+SB)** copies, **Avg. MD (+SB)**, **Deck count**, **Included in %**, **Win rate** (e.g. Lost and Forgotten: MD 1585 (+111), avg 2.43 (2.61), 651 decks, included in 33.2%, win rate 54.7%) | Sort by (MD count default), Group by (None, type, cost, set), **Min. decks**, card search; leader/base pickers on the last three | Avg MD = copies / decks containing the card (1585 / 651 = 2.43). Included in = decks containing the card / decks in scope (Leader view: 267 / 283 = 94.3% for Overgrowth under Mace Windu, the page shows "Deck count: 283"). Win rate basis: **not stated on the page**; earlier source read says wins/losses weighted by copies | live <https://swubase.com/meta?formatId=1&minTournamentType=pq&page=card-stats&csPage=leader> |
| Scope caveat                                              | Card stats are precomputed per meta period, per event and per curated group, so they ignore the "Min. type" filter                                                                                         | n/a                                                                                                                              | stated in a tooltip per `swubase-surfaces.md` section 5                                                                                                                                                                                                                                                                           | src (earlier note)                                                                            |

### 2.5 Tournaments (`/tournaments/*`)

| feature                   | what it shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | filters                                                                                                                                                                                                                                           | definition                  | source                                                                                                                                                                     |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Featured                  | Curated tournament groups for the selected meta; empty state "No featured tournament groups found" for IC27 S2                                                                                                                                                                                                                                                                                                                                                                                                                                 | Format, meta period                                                                                                                                                                                                                               | groups are hand-curated     | live <https://swubase.com/tournaments/featured?metaId=22>                                                                                                                  |
| All Tournaments           | Table: Name, Date, Type, Format, Location (country + continent), Players; "Not imported" badge (players 0); row menu                                                                                                                                                                                                                                                                                                                                                                                                                           | "Filters & Sort", "Include future tournaments", Format, meta period                                                                                                                                                                               | n/a                         | live <https://swubase.com/tournaments/all?metaId=22>                                                                                                                       |
| Planetary Qualifiers page | A week selector ("All weeks / Combined data from all weeks"), the full Meta Analysis suite scoped to the selection (here **122 tournaments, 1,778 decks**), a selected-leader panel ("249 ENTRIES IN THIS ANALYSIS" plus Show decks / Card statistics / Compare decks / Best 5-10 / Top 8-16 presets), **Imported PQs "48 / 122"**, **Upcoming 69**, **Unusual PQ champions** (leaders that won rarely), **Top 5 biggest PQs** (week, city, players: Madrid 87, Portland 77), collapsible week list with "16 / 18 tournaments" import progress | URL params `weekId`, `pageWtw=champions`, `pqWtwDataViewType=percentage`, `pqWtwViewMode=chart`, `pqSideStatView=deckKey` (week-to-week measure, count vs percentage, chart vs table). The week-to-week chart itself was not rendered in my reads | "Unusual" cutoff not stated | live <https://swubase.com/tournaments/planetary-qualifiers?weekId=all&metaId=22&pageWtw=champions&pqSideStatView=deckKey&pqWtwDataViewType=percentage&pqWtwViewMode=chart> |
| Tournament map, calendar  | Location pins; saved events                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | see `swubase-surfaces.md`                                                                                                                                                                                                                         | n/a                         | n/a                                                                                                                                                                        |

### 2.6 One tournament page (Galactic Championship - Day One, 1,958 players)

<https://swubase.com/tournaments/a9919d4b-2417-4efe-aaa8-cd6167bed63b/details> **[live]**

- **Details:** "Final standings" lists only **8 players**; "This event has no elimination bracket"; Overview
  card: date 7/25/2025, 3-day event, meta Legends of the Force (LOF Season 1), type Galactic Championship
  (Major), Premier, location United States, "Players 1958 - 255 day two".
- **Tabs:** Meta Analysis (parts All Decks / Day 2 / Top 8 / Champions, "Total decks analyzed: 1971"), Matchups
  ("Total 6401 mtch"), All Decks, Card Statistics, Community content.
- **Oddities, unexplained:** analysed decks (1,971) exceed attendance (1,958); 6,401 matches is lower than a
  1,958-player Swiss would produce (inferred: matches were imported partially, or only cross-deck matches with
  known decks count). Neither is stated on the site.
- **API row for the event:** `attendance` 1958, `dayTwoPlayerCount` 255, `days` 3, `bracketInfo` "none",
  `meleeId` 334133, each deck with `placement`, `recordWin/Draw/Lose`, `points`, `meleePlayerUsername`.
  <https://swubase.com/api/tournament?format=1&sort=tournament.attendance&order=desc&limit=5&offset=0>

## 3. Methodology details worth copying or avoiding

### 3.1 Win rate in the Meta view

- A key's win rate is **sum of the decks' recorded wins / (recorded wins + recorded losses)**; recorded draws
  are not in the numerator or the denominator. Computed from the deck's own tournament record, one decimal.
  **[src]** `repo:tournaments/TournamentMeta/TournamentMetaAnalyzer.tsx`.
- It is computed **on the filtered set**: under "Top 8" or "Champions" the win rate is of those decks only, which
  the page warns about. It includes mirror matches (stated). Whether byes count in `recordWin` depends on what
  Melee reports in the record: **not stated**.
- **Copy:** the stated warning on every view; draws kept out of the rate so a 7-0-2 deck is not penalised.
  **Avoid:** a win rate with no sample indicator (the Table has only an optional Min. deck count; the Plot only
  enlarges small bubbles). In the live table a 2-deck group shows 0% or 100% beside an 800-deck group.

### 3.2 Matchup matrix: draws, byes, mirrors, games

- **Byes skipped.** A match flagged as a bye, or with no opponent deck, is ignored. **[src]** `useMatchupData.ts`.
- **Draws excluded from match W/L** (match result is win 3, draw 1, loss 0 and only 3 and 0 are tallied) and
  therefore excluded from M WR%. In **game** counts a drawn match is recorded as 1-1 (the code assumes players
  drew after a 1-1 split, not 0-0). **[src]** same file.
- **Mirrors excluded from the matrix** (a key against itself is not computed; the cell shows "-"), unlike the
  Meta view's win rate, which includes mirrors. **[src]** same file; **[live]** diagonal "-".
- A match with several keys per deck (Aspects group-by) is counted once per key pair, so Aspects matrices
  double-count. **[src]** same file (nested loop over both decks' keys).
- Matches are credited from **each deck's own key in that tournament**, so decks missing a decklist are dropped
  from the matrix entirely (needs both decks known). **[src]**
- **Total opponent matches per row** are decisive matches only (wins + losses). **[src]** `useMatchupData.ts`.
- **No sample-size handling** in the matrix (no minimum n, no interval, no shrinkage). The page offers only the
  match filter and, in the drill-down dialog, a minimum tournament attendance. **Copy** the drill-down (it makes
  small cells auditable); **avoid** unmasked small cells.

### 3.3 Stage filters, precisely

- **Day 2** needs a _recorded day-two player count_ per event; without it the event contributes nothing to Day 2
  views or to "Advancing player matches". **[src]** `isMetaPartEntry.ts`, `useFilteredMatches.ts`. For an event
  with a bracket you would set a cut count the same way (swubase keeps one `dayTwoPlayerCount` integer, 255
  in the GC example).
- **Top 8 matches** = both players finished top 8 overall. Because it uses final placement, that includes
  Swiss rounds between two eventual top-8 players, not just elimination rounds (inferred). The dialog's separate
  "Top cut rounds only" toggle is the elimination-only version.
- **Custom min points** uses OR across the two players. Their comment admits this is a simplification.

### 3.4 Conversion rate (code, mostly not shown)

- Definition in code: conversion to stage S for key K = decks of K in S / all decks of K, as a percentage, for
  Top 8, Day 2, Top 64 and Champions. **[src]** `TournamentMetaAnalyzer.tsx`. Surfaced in the Chart view's pie
  tooltip data (**[inferred]**, tooltip text not read). The visible Table shows **stage shares** instead.
- Shares and conversion answer different questions. Share at Top 8 can fall while conversion rises, and
  swubase's own APR (3.6) exists to correct share-based reading of popular decks.

### 3.5 Sample-size handling (all of it, as found)

| mechanism                                      | where         | note                                                                                             |
| ---------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------ |
| Min. deck count                                | Meta Table    | optional, default none                                                                           |
| Min. recorded decks                            | APR view      | default 2 in source; page says it filters ranked entries and never changes APR                   |
| Log-scaled APR                                 | APR           | the only built-in statistical damping; page says it "is not a confidence interval or a win rate" |
| Bubble enlargement                             | Plot          | purely visual                                                                                    |
| Min. decks                                     | Card stats    | threshold box                                                                                    |
| "Others" and "Unknown" buckets                 | Chart         | cosmetic                                                                                         |
| Confidence intervals, Wilson bounds, shrinkage | nowhere found | absent                                                                                           |

### 3.6 APR: swubase's headline composite metric (and its only cited borrowed methodology)

Stated on the page ("How APR is calculated") **[live]**
<https://swubase.com/meta?formatId=1&minTournamentType=pq&page=meta&maViewMode=apr>:

- APR = ((ending share / starting share) - 1) x (log(starting decks + 1) / log(all starting decks + 1)) x 100.
  Shares use unrounded counts. The log factor reduces small-sample influence; "it is not a confidence interval
  or a win rate."
- "Methodology by The SWU Report", linked:
  <https://swu.report/2025/08/06/were-talking-about-it-wrong-championship-level-metrics-from-vegas/>. That
  article (first-party for the formula) defines **Performance Rate** PR = (later-stage share - earlier-stage
  share) / earlier-stage share and **APR** = PR x log(count + 1) / log(participants + 1) to damp small samples; it
  argues share-based PR cuts through "popularity bias" in simple conversion analysis and that PR still
  misbehaves at small n. (Same article, read 2026-12-14; its numbers use Day 2 to Day 3 of a Las Vegas
  championship.)
- Five stages: Field to Day 2, Field to Top 8, Day 2 to Top 8, Top 8 to Champion, and **Combined** (sum of the two
  Day 2 stages). Stage eligibility rules (stated): Day 2 stages use events with a recorded day-two count; Field
  to Top 8 uses events _without_ one; Top 8 to Champion uses all eligible events; each stage pools both its
  start and end shares from the **same** tournaments; combined uses only events eligible for both. Missing
  observations show a dash, not 0%. Only positive recorded placements count. Events with no target-stage results
  or no starting baseline are excluded; incomplete imports can bias results; pooled results shift with event
  size and advancement rate.
- Live example (default scope): Doctor Hemlock Combined +110.8% ("12 to 5 to 2 decks"), Field to Top 8 +41.9% (145
  to 51 decks) but Top 8 to Champion +13.9% (53 to 8). Per-stage counts panel: Field to Top 8 uses 48
  tournaments, 1,778 field decks, 384 top-8 decks; Top 8 to Champion 49 tournaments, 392 to 49.
- **Copy:** pool by event, exclude events lacking the baseline, show "a to b decks" next to every score, say what
  the number is not. **Avoid:** presenting Combined from one event (the default scope's Combined APR rests on a
  single 228-deck tournament, shown in the panel).
- Code additionally validates inputs (integer counts, advanced <= count, etc.) and returns null otherwise.
  **[src]** `tournamentMetaApr.ts`.

### 3.7 Tier definitions

**swubase has no deck tier list** in the nav or any page I read. "Tier" appears only as **tournament tier**
(type with a `sortValue` and `major` flag, the Min. type filter). Not stated anywhere: how a deck would be
tiered.

### 3.8 Trend / time handling

- Time scoping is by **meta period** (a named set + season window, hand-seeded) and by **curated tournament
  group** (e.g. PQ weeks), not by a rolling date slider on `/meta`. The tournaments list calls
  `GET /api/tournament?...maxDate=<today>&meta=22` so "today" is baked into the request.
  <https://swubase.com/meta?formatId=1&minTournamentType=pq&page=meta>
- Week-to-week movement exists only on the PQ page (count/percentage, chart/table, measure "champions" in the
  URL). No generic time-series trend chart of one leader's share was found.

## 4. What swubase does NOT show

Each is an absence in the nav and pages above, not a claim about the whole site:

- Deck **tiers**, confidence intervals, win-rate error bars, minimum-n masks on matchup cells.
- A public **player** page or player search by tournament name (accounts link a Melee identity; `swubase-surfaces.md`).
- Full **Swiss standings** or round-by-round pairings on an event page; the event page lists 8 players and a
  bracket only when the event has a recorded bracket size. On the 1,958-player GC event the page shows "8 players"
  and no bracket.
- **Play/draw** (went first) results; swubase records game wins/losses, not who went first (also true of
  `swubase-surfaces.md`'s notes on Melee).
- A per-card **tournament usage** block on the card page (also noted earlier).
- A card-level **win rate method** statement.
- A **trend line** of a leader's meta share over weeks outside the PQ page.
- A documented **API, changelog, methodology or FAQ page** beyond the APR popover.
- A plain **conversion rate column** in the meta table (code computes it; the table shows shares).

## 5. Open questions and claims I could not verify

- Whether the Chart view's pie tooltip prints the conversion rates (code passes them; tooltip not hovered).
- The **Format** dropdown contents beyond Premier (not opened); whether other formats have the same views.
- The **Leader Profile** (`maProfileLeader`, repo: `meta/LeaderProfile/*`) exists in the source, with matchup
  tables and "shelves", but I could not reach it live (the "leader breakdown" link needs `csLeaderId` in the
  URL and did not appear after selecting the Leader tab). Its live behaviour and title are UNVERIFIED.
- The week-to-week chart/table on the PQ page was never rendered in my reads; only its URL parameters are
  confirmed.
- Why GC Day One analyses 1,971 decks for 1,958 players, and why only 6,401 matches: not stated.
- How "Best placement by leader" and "distinct lists" dedupe: not stated.
- Whether bye rounds are inside `recordWin` in the Meta win rate: depends on Melee's record, not stated.
- Whether the card-level **win rate** is weighted by copies played (earlier source read says yes; the live page
  does not say).
- Payload size of `POST /api/tournament/bulk/data`: not measured. Exact total request count: estimated, not logged.
- **robots.txt posture:** see Scope and method. I did not check swubase's Terms of Service text for API reuse.
- No other TCG meta site is cited by swubase's own pages except The SWU Report (APR). Beyond that I looked at no
  third-party site, so nothing is said about Limitless, Melee analytics or others here.

## Provenance

| source                                                                                                              | used for                            |
| ------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| <https://swubase.com/llms.txt>, `/docs/llms.txt`, `/sitemap.xml`                                                    | confirmed absent (SPA shell)        |
| <https://swubase.com/robots.txt>                                                                                    | crawler and content-signal policy   |
| <https://swubase.com/meta?formatId=1&minTournamentType=pq&page=meta> (and `maViewMode=table                         | map                                 | apr`, `page=matchups | decks | card-stats`) | all `/meta` features and the APR panel text |
| <https://swubase.com/tournaments/a9919d4b-2417-4efe-aaa8-cd6167bed63b/details> (and `/meta`, `/matchups`, `/decks`) | the 1,958-player event              |
| <https://swubase.com/tournaments/planetary-qualifiers?weekId=all&metaId=22>                                         | PQ week view                        |
| <https://swubase.com/api/tournament?...>                                                                            | event/deck JSON fields              |
| <https://github.com/the-medo/swu-collection> `frontend/src/components/app/{tournaments,meta}`                       | draws/bye/mirror/filter definitions |
| <https://swu.report/2025/08/06/were-talking-about-it-wrong-championship-level-metrics-from-vegas/>                  | the APR methodology swubase cites   |
| `docs/research/swubase-surfaces.md`, `swubase-deck-view.md`, `swubase-bracket.md`                                   | prior pass; two corrections above   |

## 6. Suggestions for Novastack (added 2026-12-14, after the 1,716-player EOR Chicago main event, 465376, was ingested)

Written by the session that read this note, not by the research agent. Grounded in what Novastack already has
(`/meta` tiers by a Wilson lower bound, per-event Meta pie and Matchups, mirrors, trends, card breakdown, decks by
Legend line) and in the data held locally on 2026-12-14: 4,831 events (428 with decks), 7,940 decks, 108,961
matches, 21,815 usernames; the main event alone is 1,708 decks over 261 Legend lines and 6,136 matches with a deck
on both sides. Nothing below is built yet. Ordered by value for effort.

### 6.1 Model the event's structure first (blocks most of the rest)

465376 was a two-day event: Day 1 rounds 1-8 (1,716 players), 18+ points to advance (211 players; every player at
18+ went through, none at 17), Day 2 rounds 9-11, then a Top 16 cut (rounds 12-15). Melee names these "Round 1-11,
Top 16, Quarterfinals, ..." and marks no day boundary, so the site shows 15 flat rounds, calls the cut "Top 8"
(`rank <= 8` in `tournament-stats.ts`), and folds 211 elite players' Day 2 matches into "Swiss" win rates.

- Detect the boundary from matches: the first Swiss round with fewer than ~60% of the previous round's matches whose
  players all played the previous round. Of the 7 local events with 64+ players and Swiss rounds, only this one trips it.
- Use it for: an event banner ("Day 1 -> 18+ points -> Day 2 -> Top 16"), a Day 1 / Day 2 / Cut phase filter, a "-> Day 2"
  conversion, and a cut size that is the event's, not 8.
- swubase's Day 2 part exists only where an event records a day-two player count; ours would come from the matches.

### 6.2 Stage conversion and a performance score

- swubase's meta table shows each stage's **share**, not a conversion rate (section 3.4); a true conversion (decks of a
  line reaching the stage / all decks of that line) exists in their code and is not shown. Show it: field -> Day 2 -> cut
  -> won, per line and per RAM, with the sample size, for events that have the stages.
- APR (section 3.6): ((end share / start share) - 1) x log-weight x 100, "a -> b decks" beside every score. A fair
  composite, but its log weight is a heuristic. Prefer to keep our interval-based power (Wilson) and show the stage
  shares plainly; offer APR only as a labelled secondary column if wanted.

### 6.3 Matchup matrix: small-sample honesty

swubase colours a 1-0 cell like a 100-0 cell (section 3.5). Ours should fade or mask cells under a minimum, show the
interval on hover, exclude mirrors from the matrix (they do), count a drawn match as half (we do) and say so.
Add their best small-sample answer: **click a cell to list the matches** (round, points entering, each player, game
score). Our `tournament_matches` has rounds and both players; points entering are derivable. Very high value on an
event this size, where 261 lines make most cells thin and the top 5-8 lines make the useful ones.

### 6.4 Matchups among strong players

New with the big event, not on swubase: filter matches by points entering (both players at 12+, or Day 2 only, or cut
only). Day 1 is the field; Day 2 and the cut are the best players with their best decks, so the same matchup can read
differently, and "who beats the top 3 lines among players already winning" is the question a deck builder asks.

### 6.5 Win rate vs share scatter

swubase has a "Plot" view (win rate against meta share). A tier-coloured scatter of lines or RAMs, bubble = decks,
with the interval as whisker, answers "played too little" vs "played too much" at a glance and costs one chart.

### 6.6 Retention (not on swubase)

At 465376, 38% of the field left before round 9; the matches per round fall 859 -> 533 across Day 1. Drops by
deck (share of a line's players still playing in round 6) would show which decks lost interest early, but it is
biased: players drop when out of contention, so it measures results as much as appeal. Label it so, or leave it.

### 6.7 Card statistics per Legend line

swubase: copies, average copies, deck count, "included in %", and a win rate weighted by copies, per card, per Leader or
Leader+Base. Ours has the card breakdown (`/meta/cards`); scoping it to a Legend line and adding "included in %" and
average copies is cheap with `tournament_deck_cards`. Their card-in-matchup stats are computed on request into temporary
tables (a costly shape, section 5 of `swubase-surfaces.md`); skip.

### 6.8 People

21,815 usernames link one person across events. swubase has no public player pages (section 4). A player's results
across events, and "unusual champions" (a win from a thin line), are possible without new ingest; the Teams domain is
the nearer place for it. Decide with the Teams work, not here.

### 6.9 What not to copy

- Mirrors inside the Meta win rate (swubase includes them). Keep ours out.
- No sample guard anywhere (section 3.5).
- A bulk download computed in the visitor's browser; ours is SQL on D1, which scales to this event without a payload.
- Hand-seeded metas and curated groups: Novastack's event kinds (Regional, Regional Side Event, Showdown...) already
  cover "which events count".

### 6.10 A caution on provenance

swubase's `robots.txt` sets `ai-train=no, use=reference` and disallows ClaudeBot, anthropic-ai and Claude-Web (see
"Scope and method"). The research agent read the site with a browser tool for ~65-70 user-directed requests and read
their open-source repo; that is reference use. Do not train on, copy or republish their content; their code is AGPL-3.0.
