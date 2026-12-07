# Research: do Cyberpunk TCG simulators expose replays, game logs or match history, and is a swuforge-style Battle Log feasible?

Gathered **2026-12-06**. Question: swuforge's Battle Log (Kara Tracker extension records Karabast games, matches them to saved
decks, computes win rates and replays; see `swuforge-features.md`, `swuforge-teams.md`, `swuforge-ecosystem.md`) has no obvious
Cyberpunk equivalent. Does any Cyberpunk TCG online simulator offer an exportable replay, game log, match-history export or API
that Novastack could build on?

Primary sources only: each sim's own pages, ToS/privacy, robots/llms.txt, GitHub repos, and the sims' published client JavaScript.
Tags: **[obs]** seen on a first-party page, repo, or in a published client bundle; **[inferred]** my reading; **UNVERIFIED** not
confirmed. "Client bundle" claims describe what the shipped JS does, not what a server returns. No logins, no accounts, no forms,
no gameplay sessions. Where a sim's `robots.txt` disallows `/api/`, I did **not** call its API (EdgeDeck, CHOOMDECK, choom.gg,
Cyberdeck Tools sim). PUNKSIM documents its read endpoints publicly and does not disallow them; I made a handful of GETs there.
`/llms.txt` checked on every host first (results in the table). Not committed.

## Summary and verdict

- **No Cyberpunk sim has a Karabast-style single dominant client (inferred; only one publishes volume), and none offers a documented
  partner API** (PUNKSIM's public replay endpoints are the closest). There are at
  least seven sims (plus three GitHub leads), run by different people, each with its own replay shape and its own card-ID scheme.
  A browser extension would need one adapter per sim; Kara Tracker needs one.
- **Real exportable files exist in exactly two places**, plus one that only covers games against an AI:
  - **Cyberdeck Tools sim** (cyberpunk-tcg-sim.online): "Save Replay File" downloads a JSON document, and an "Upload Saved Game
    Replay" button loads it back. Format `cyberpunk-tcg-replay`, `schemaVersion: 2`, SHA-256 digest, snapshot/patch timeline. **[obs,
    client bundle]**. Also the only sim with published volume: 66,347 Standard games and 4,714 players in one week. **[obs]**
  - **PUNKSIM** (punksim.net): public, unauthenticated, documented `GET /api/replays` and `GET /api/replays/:key/file` returning
    JSONL. **[obs, repo README + live call]** But replays are spectator-masked (no decklists), and 42 of the 45 finished games it
    listed were bot-vs-bot.
  - **cptcg** (GitHub Pages sim): `EXPORT` writes a ~1 KB `{seed, decks, actions}` JSON. **[obs, source]** Games are human-vs-AI
    only, no license, and the replay only re-runs inside cptcg's own Python engine.
- **Account-bound, no export:** choom.gg ("Choom Table" at play.choom.gg: saved replays, share by link, stats "from your verified
  replays"), CHOOMDECK (saved replays are a paid CHOOM+ perk, stored on the CHOOMDEX account), EdgeDeck (in-app replays and history,
  account data export of unknown contents). The Chrome Grid logs full replays server-side but I found no user-facing replay or export.
- **Verdict.**
  1. **Not a Kara Tracker clone today.** Nothing I can call "official partner API" exists. Scraping an authenticated client is against
     the ToS of CHOOMDECK ("do not scrape the sites or use automated tools against them"), choom.gg ("scrape it abusively"), and EdgeDeck
     (no "automated play or attempts to reach other people's data"). Cyberdeck Tools bans "unauthorized automation to manipulate
     matches" and "bypass access controls" but says nothing explicit about passive recording.
  2. **Most feasible first step: user-uploaded replay files, Cyberdeck Tools sim first.** Reverse-engineer the schema (minified code,
     no spec; it can change under us), parse client-side, extract result + first/second + Legend trios, link to a deck by Legend trio.
     PUNKSIM can be a second adapter by replay key, but it carries less (no decklists, few human games).
  3. **Best medium-term path: ask for a partner export.** choom.gg (named dev, already a data relationship via collection import, owns
     deck UUIDs, replays and per-deck stats in one place) and Cyberdeck Tools (single dev, largest published volume, Discord-keyed
     synced history with Legend IDs) are the two worth a request. CHOOMDEX/CHOOMDECK is a company with a scraping ban, so only a
     commercial/partner ask.
  4. **Extension is last resort.** Fragile (hashed minified chunks, rotating build IDs, WebSocket/SSE transports), needs host permissions
     per sim, per-sim adapters, ToS exposure, and Chrome Web Store review.
  5. **Be honest about what a v1 Battle Log can show.** Replays rarely carry full decklists (PUNKSIM: only `deckKey`; Cyberdeck Tools:
     name + Legend IDs in history rows; cptcg and CHOOMDECK carry full lists). Win rate by deck/Legend trio and by opponent Legend trio
     is realistic. Per-card stage stats (opening hand, drawn, played) need an own-perspective event stream with own card IDs; only
     Cyberdeck Tools' recorder-perspective replay plausibly has it, and I could not check a real file. **UNVERIFIED**
- **No shared format. cptcg's cannot be the interchange** (reasons below). A Novastack-owned normalized match record with per-sim
  adapters is the realistic common denominator.

## Per-sim table

|                                                   | cptcg                                                               | PUNKSIM                                                                                                          | EdgeDeck                                                                                                                     | CHOOMDECK                                                                                     | Choom.gg (Choom Table)                                                                                                   | The Chrome Grid                                                                                         | Cyberdeck Tools sim                                                                                                              |
| ------------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| URL                                               | renatom11.github.io/cyberpunk-tcg                                   | punksim.net                                                                                                      | edgedeck.net                                                                                                                 | choomdeck.com                                                                                 | play.choom.gg (site: choom.gg)                                                                                           | thechromegrid.com                                                                                       | cyberpunk-tcg-sim.online (hub: cyberdecktools.com)                                                                               |
| Replay / log / history                            | Replay file via `EXPORT`; CLI `replay`; WATCH tab. Vs AI only [obs] | Public replay list + file API (JSONL); recorded for every match [obs]                                            | In-app replay of finished games, history with "Ver repeticion" and rival deck, account export, public profiles [obs, bundle] | Saved replays (CHOOM+ perk) + per-account match record + deck record page [obs]               | Every game saved as a replay (last 25 / 50 supporter), share private link or public, stats from "verified replays" [obs] | Server-side game log incl. full replay blob posted at game end; no user-facing view found [obs, bundle] | "Save Replay File" JSON download + upload; local IndexedDB recorder; Discord-synced history; public meta reports [obs]           |
| Format                                            | JSON `{seed, decks, actions[int], rules, cards, format:1}`          | JSONL: `game_start`, `keyframe`, `patch`..., `game_end`, `fmt: 2`                                                | UNVERIFIED (API response not called)                                                                                         | Journal `{seed, first, rv, players[{name,deck}], history, result, turns, code}`               | UNVERIFIED                                                                                                               | `{version:1, initial, turns[{stateBefore, actions, stateAfter}]}`                                       | JSON `format:"cyberpunk-tcg-replay"`, `schemaVersion:2`, `timeline.{initialSnapshot,frames}`, `integrity.sha256`                 |
| Exportable by the user?                           | Yes (download)                                                      | Yes (public GET by key)                                                                                          | No file found; account "export all my data" exists (contents UNVERIFIED)                                                     | No (replays live on account)                                                                  | No file found; video export listed as "not live yet"                                                                     | No                                                                                                      | Yes (download + re-upload)                                                                                                       |
| API                                               | None (static site)                                                  | Documented, public, no auth for replays [obs]                                                                    | Undocumented; robots Disallow `/api/`                                                                                        | Undocumented, authenticated `/api/cdx/*`; robots Disallow `/api/`                             | Undocumented; robots Disallow `/api/`; no API in llms.txt                                                                | Undocumented; robots allow all                                                                          | Undocumented; robots Disallow `/api/`; community AI-bot hooks exist                                                              |
| Game identifiable by decklist / deck ID / player? | Full decklists (slug counts) in file; no player identity            | `deckKey` (server key or free-text local name) + player name (anonymous `PUNK-xxxx` for humans); **no decklist** | History shows deck + rival deck (depth UNVERIFIED); player alias public on leaderboard                                       | Journal carries `players[].deck`; record keyed by Legend trio ("a deck is its three Legends") | Plays a saved choom.gg deck "as is" (UUID deck IDs on choom.gg); per-deck records [obs]                                  | Deck names + both full shuffled card-ID orders in server blob                                           | History rows: `deckName` + `deck.legendIds` for both sides + opponent name + matchId; replay file: players + snapshots           |
| ToS / privacy / robots on third-party tools       | No ToS, no robots (GitHub Pages)                                    | No ToS/privacy page found; robots allow all; SDK invites bots                                                    | Terms: no "automated play or attempts to reach other people's data"; robots Disallow `/api/`                                 | Terms: **no scraping or automated tools**; robots Disallow `/api/`                            | Terms: no abusive scraping or access to others' data; robots Disallow `/api/` + AI-trainer bans                          | No ToS/privacy found; robots allow all                                                                  | Terms: no unauthorized automation / access-control bypass; robots Disallow `/api/`, AI-agent bans (incl. ClaudeBot, Claude-User) |
| Open source / license                             | Repo public, **no license**; art (c) CDPR "personal use"            | Engine MIT; SDK repo **no license file**; game server closed                                                     | Closed                                                                                                                       | Closed (client JS readable)                                                                   | Closed site; Twitch extension MIT                                                                                        | Closed                                                                                                  | Closed                                                                                                                           |
| Who                                               | `renatom11`, anonymous GitHub, Claude co-authored commits           | `orzdk` ("JC", Copenhagen)                                                                                       | Named: Germán Cerdán Lorencio                                                                                                | Company CHOOMDEX, Los Angeles                                                                 | Named: "Nick" (Lovecore, rootflag.io)                                                                                    | Ko-fi `ericprieur`; likely GitHub `EricPrieur` (**inferred**)                                           | Anonymous solo dev ("I"), "Cyberpunk TCG Sim contributors"                                                                       |
| `/llms.txt`                                       | 404                                                                 | 404                                                                                                              | 404                                                                                                                          | 404                                                                                           | exists, lists no sim/API                                                                                                 | 404                                                                                                     | 404 (both hosts)                                                                                                                 |

## Per-sim notes

### cptcg (renatom11/cyberpunk-tcg; copy daboozed/cyberpunk-tcg2)

- **What it is.** A Python rules engine, AI agents (random, heuristic, learned) and mass-simulation harness; the web client runs the
  engine in-browser via Pyodide, built by `tools/build_site.py`. Default branch is `claude/wizardly-archimedes-e20tzv` (the Pages
  source); a second branch `transfer/stage1-inputs`. Created 2026-09-09, last push 2026-09-27; recent commits co-authored by Claude.
  **[obs]** <https://github.com/renatom11/cyberpunk-tcg>
- **Claims verified against source.**
  - Deterministic engine: "fully deterministic given `(ruleset hash, decklists, seed, action indices)`". **[obs]** README
  - Replay file: `src/cptcg/sim/record.py` defines `Replay{seed, decks[2], actions[int], rules, agents, winner, end_reason, turns,
format, cards, meta}`; `FORMAT = 1`. The demo replay (`data/replays/demo_heist_vs_embracing_power.json`) is **1,689 bytes** for a
    15-turn game; README says "~1 KB". **[obs]**
  - Deck representation: name, 3 Legend slugs, `main` map of card slug to count. **[obs]**
  - Versioning: `rules` (digest of the rules config) is **enforced on load** (`ValueError` on mismatch); `cards` (card data/script
    digest) is **recorded, never compared**; `format` is an int, `1`. No migration logic. **[obs]**
  - `EXPORT` button on the PLAY screen downloads `cptcg-game-<id>.json`. `WATCH` tab steps through a replay with both hands visible.
    CLI: `python -m cptcg replay out/replays/g000042_0.json --step`; `cptcg sim ... --replays DIR` writes one per game. **[obs]**
  - **Gap vs the claim:** WATCH lists files from the engine's virtual filesystem (shipped demo + files written there); I found **no
    file-upload control** in `app.js`, `boot.js` or `worker.js` (grep for `FileReader`, `upload`, `.files`). **[obs]** So a user cannot
    drop an exported file back into the hosted WATCH tab; the CLI can replay it.
  - **Only vs AI.** "Play against the AI with the real cards"; exported replays record agents as `["human", <agent>]`. No human-vs-human.
    **[obs]**
- **License:** none. No `LICENSE` file and GitHub reports `license: null`. README adds: art is (c) CD PROJEKT S.A. / WeirdCo, "included
  for personal use of this tool only". By default that is all rights reserved. **[inferred]**
- **ToS/privacy/robots:** none; GitHub Pages returns 404 for `robots.txt` and `llms.txt`. **[obs]**
- **Card IDs:** cptcg slugs. Against Novastack's `cards.json` (153 cards): **133 of 151 match exactly, 17 more match after stripping
  non-alphanumerics (apostrophe slugs such as `afterparty-at-lizzies` vs `afterparty-at-lizzie-s`), 1 does not (`mtod12-flathead` vs
  `mt0d12-flathead`)**. **[obs, computed]**

### PUNKSIM (punksim.net; orzdk/cyber-sim-sdk, orzdk/cyber-sim-engine)

- **Operator.** GitHub `orzdk` ("JC", Copenhagen); contact in the client bundle: cyberpunksim@zohomail.eu; Discord link in client.
  Fly.io hosted. **[obs]**
- **Source.** `cyber-sim-engine` is **MIT** (rules stepper, card data, seeded mulberry32 PRNG). `cyber-sim-sdk` (bot SDK, README with
  full HTTP API) has **no license file**; both repos are one-shot pushes with no git history ("PRs will not work, raise an issue").
  The live game server is not published. **[obs]** <https://github.com/orzdk/cyber-sim-sdk>, <https://github.com/orzdk/cyber-sim-engine>
- **Documented public API.** README "Raw HTTP API": rooms, SSE state streams, spectate endpoints, snapshots, an arena, a leaderboard,
  and **Replays**: `GET /api/replays?limit=N` ("list finished matches (winner known)"), `GET /api/replays/:key/file` ("the recording
  (.jsonl)"). "Playback is entirely client-side". Rate limits exist but are not listed. **[obs]**
- **Live probe (read-only GETs, ~2 s apart):**
  - `GET /api/replays?limit=100` returned 45 entries dated 2026-11-25 to 2026-12-06. Fields: `key`, `roomId`, `createdAt`, `p1`/`p2`
    `{name, deckKey, botModel}`, `finished`, `winner`, `winnerName`, `turns`, `reason`. **42 of 45 are bot-vs-bot, 3 have one human**,
    44 ended `natural`, 1 `concede`. **[obs]**
  - `GET /api/replays/<key>/file` on a current key returned JSONL (`application/jsonl`), 135,233 bytes, 168 lines: one `game_start`
    (`fmt: 2`, `firstPlayer`, `players{name, deckKey, botModel}`), one `keyframe` (full masked state), 165 `patch` events (`pid`, the
    submitted `input` action, a state diff `d`, a `log[]`), one `game_end` (`winner`, `turns`, `reason`). **[obs]**
  - **Replays are spectator-masked.** Hidden zones carry only `iid`s; `card_id`s appear as cards are revealed (14 distinct card IDs in
    a 14-turn game). **No decklist or seed is in the file.** Card IDs look like `WNTC-015`, `EP-001`. **[obs]**
  - Anomalies: an older list response (`limit=3`) returned 2026-11-08 human-vs-human entries that did not appear in the `limit=100`
    list, and `GET .../JEQMYOS0-871475f0235978-g1/file` returned 404 `Replay not found`; `GET /api/leaderboard/top` (documented)
    returned "Cannot GET". **List, files and docs have drifted; retention is unclear.** **[obs]**
  - `GET /api/decks` lists server deck keys (`RRG_Arasaka_Onslaught`, ...). A deck is otherwise an opaque `deckKey`, and users can
    bring `deckDef`/local decks, so a `deckKey` rarely resolves to a decklist. **[obs]**
- **Player identity.** Humans get generated names (`PUNK-F24EC4B5`); the client mints a userId slug ("identity beacon"). Nothing ties a
  replay to a Novastack user except the user supplying the replay key. **[obs]** `reveal-pref` lets a seat opt into "reveal at end";
  what that adds to the file is UNVERIFIED.
- **ToS/privacy:** no terms or privacy page found in the shipped bundle or SDK; SDK footer: "unofficial and not affiliated with the
  publisher". `robots.txt`: `Allow: /`. **[obs]** The SDK invites third-party bots to the same API; replay GET is documented as public.
  I found no statement about third-party analytics tools. **UNVERIFIED** whether the maintainer is fine with a site pulling replays.
- **Card IDs:** `WNTC-###` / `EP-###`; decks as text `NxCARDID` lines. Needs a code-to-slug map. **[obs]**

### EdgeDeck (edgedeck.net)

- **What it is.** Unofficial fan sim; web + Windows/Android apps; Discord/Google sign-in or guest; Ranked, weekly tournaments,
  AI opponent, Bo3 with sideboarding, six UI languages. **[obs]** <https://edgedeck.net/en>, <https://edgedeck.net/en/guide/faq>
- **Replay/history.** Guide: "a play log, rewind in local games and replays of finished games". **[obs]**
  <https://edgedeck.net/en/guide/how-to-play> The client bundle calls `/api/me/history`, `/api/me/history/:id/rival`,
  `/api/replays/:id`, `/api/me/replays/:id`, `/api/players/:id`, `/api/ranked`, `/api/meta?days=`, `/api/me/export`, and the UI has
  "Match history" and a per-row "view replay" action plus "rival deck". **[obs, bundle]** I did **not** call any of it (robots Disallow
  `/api/`), so formats, whether a replay link is shareable, and whether `/api/replays/:id` is public are **UNVERIFIED**.
- **Privacy.** Keeps alias, uploaded decks, "match history (date, mode, decks, result and turns)". "From the user menu you can export
  all your data and delete your account"; after deletion games remain as anonymous results. Alias, rating and tournament results are
  public on the leaderboard; the Meta page publishes only aggregated deck data. **[obs]** <https://edgedeck.net/privacidad>
- **Terms.** "No offensive aliases, harassment, cheating, bug abuse, **automated play or attempts to reach other people's data**."
  Spanish law. **[obs]** <https://edgedeck.net/terminos>
- **Robots.** `Disallow: /api/` (one og-image exception). **[obs]**
- **Who/open source.** "Non-profit personal project run by Germán Cerdán Lorencio" (soporte@edgedeck.net). No public repo found
  (GitHub search for the name returned unrelated projects). **[obs]**
- **Card IDs:** URL slugs match Novastack's style (`afterparty-at-lizzie-s`, `mt0d12-flathead`) per its sitemap. **[obs]**

### CHOOMDECK (choomdeck.com) / CHOOMDEX

- **Operator.** "CHOOMDEX (choomdex.com) and CHOOMDECK ... owned and run by CHOOMDEX, Los Angeles, California"; one account on both;
  contact admin@choomdex.com. **Not the same as choom.gg.** **[obs]** <https://choomdeck.com/terms>
- **Replays.** Engine runs in the browser; online matches run both clients in lockstep. "Saved replays let you scrub back through any
  match." Per ToS §7, **saved replays are a CHOOM+ perk** (CHOOM+ $5.99/mo). Privacy: "Replays: only when you save them, on your
  CHOOMDEX account". The game-over bar shows "SAVE REPLAY" and, if not a member, "(a CHOOM+ perk)". **[obs]**
  <https://choomdeck.com/privacy>, <https://choomdeck.com/terms>, `js/ui.js`
- **Format (client JS).** A "journal" is "a seed plus the ANSWERS to every question the engine asked", stamped with a rules revision
  `rv` (1 to 5 between 2026-10-19 and 2026-11-04; journals with no `rv` replay as 1). Saved replay POST body:
  `payload{seed, first, rv, players[{name, deck}], history, result, turns, code}`. Same design family as cptcg. **[obs, bundle]**
- **Match record.** Signed-in games POST to `/api/cdx/deck-match` with `result`, `turns`, `deck_name`, `rival_name`, `legends[]` and
  `rival_legends[]` (card slugs), `first`, and the kept hand; the comment says "a deck is its three Legends". `/api/cdx/deck-record`
  serves win/loss by deck/trio. `/api/cdx/deck-replays` lists saved replays. All use account auth headers. **[obs, bundle]**
- **No export** of replays or records found in the client (the only `download` handlers are deck images and `.ics` event files).
  **[obs, bundle]** Data export/deletion is by emailing admin@choomdex.com ("contact for export or deletion"). **[obs]**
- **Server-side logging.** Anonymous game log of both decklists, first player, winner, and for every online/AI/hot-seat game "the
  moves", kept "for the prediction model" and to tune the AI. No account/name/IP. **[obs]** (Privacy page)
- **ToS on tools.** "Do not scrape the sites or use automated tools against them. Do not cheat, run bots ... " **[obs]**
  Robots: `Disallow: /api/`. `/llms.txt` on choomdex.com returns the SPA shell, not a file. **[obs]**
- **Open source:** no. Client JS is readable but not licensed.

### Choom.gg (choom.gg) and its Choom Table (play.choom.gg)

- **Not just a database.** Besides the companion app, it runs an online sim ("Choom Table"). The play page says: "Finish a game and it
  is saved as a replay you can step back through ... Your last 25 games are kept, or 50 as a supporter. Share one privately, by link,
  or make it public. Pin your best to your profile." "Stats: Per-card, Legend and deck records come from your **verified replays**."
  "Hit Play on any deck you built ... Your list loads onto the table as is." **[obs]** <https://play.choom.gg/>
- "Verified" is not defined on the page. Replay format, link shape and any API are **UNVERIFIED**; I found no public docs and did not
  call `/api/` (robots Disallow). `/llms.txt` lists Cards, Decks, Market, Guides, Meta, Binder, Custom Cards, Support; nothing
  about replays or an API. **[obs]** <https://choom.gg/llms.txt>
- **Deck linking.** choom.gg decks have UUID IDs (e.g. `/decks/09b82814-...`) with Play, Stats and History tabs. A game played from a
  deck is therefore keyed to a choom.gg deck ID on their side. Novastack already imports choom.gg collection exports. **[obs]**
- **Related, not replays.** Crews have a "Local Tracker" and a "Locals" tab that pools results into crew totals with CSV download
  (real-life games, manually logged). **[obs]** <https://choom.gg/changelog> (current entry, "Dec 5-11, 2026"). A search-engine summary
  of older changelog entries claimed the Table opened 2026-09-24 to 09-29 and later added arrows to replays; the changelog page I
  loaded shows only one entry, so that is **[lead only]**.
- **Support page:** replays appear under member perks ("more room"); a rendered **video export** of replays is listed as "not live
  yet"; "Watching your replays stays free for everyone"; "exporting your own data ... free for everyone and always will be". **[obs]**
  <https://choom.gg/support>
- **Privacy:** match results and decklists stored; for Go Solo games vs the bot, "a record of its moves (both sides' plays and the two
  decklists)" is sent and stored privately; not shown to others. **[obs]** <https://choom.gg/privacy>
- **ToS:** "do not ... scrape it abusively, or access other users' data." Fan project, DMCA contact nick@rootflag.io. Robots: Disallow
  `/api/` and `/admin`, many AI-training crawlers blocked. **[obs]** <https://choom.gg/terms>, <https://choom.gg/robots.txt>
- **Who/open source.** "Nick" (GitHub `Lovecore`, rootflag.io). The Twitch viewer extension is **MIT**, public source
  (`Lovecore/choom-extension`), talking to a Cloudflare Workers relay; the site itself is closed. **[obs]**
  <https://github.com/Lovecore/choom-extension>

### The Chrome Grid (thechromegrid.com)

- **What it is.** Browser sim with online, vs AI, bot battles, deck manager (per-deck "Export JSON"), tournaments (Swiss, Bo1/Bo3),
  meta decks, "games in progress", Discord link; support via Ko-fi `ericprieur`. **[obs]**
- **Logging.** The client builds `O._replay = {version:1, initial:{gameMode, firstPlayer, playerDeckName, opponentDeckName,
playerDeckOrder:[card ids], opponentDeckOrder, playerLegends, opponentLegends, startedAt}, turns:[{turn, side, stateBefore,
actions:[{a,...}], stateAfter}]}` and POSTs it with the game result to `/api/log-game-end` (also `/api/log-game`,
  `/api/log-game-snapshot`, `/api/track-deck`, `/api/decks/meta`). No user-facing replay viewer, history page or export surfaced in
  the bundle. **[obs, bundle]** Whether the owner can see these is not stated; there is no privacy page or ToS. **[obs]**
- **Robots:** `Allow: /`, sitemap only. No `/llms.txt`. **[obs]**
- **Who/open source:** closed; GitHub `EricPrieur` has unrelated repos. **UNVERIFIED** that it is the same person.

### Cyberdeck Tools (cyberdecktools.com) and its simulator (cyberpunk-tcg-sim.online)

- **Structure.** cyberdecktools.com is a hub (deck builder, collection tracker, dice play) linking to the sim at
  **cyberpunk-tcg-sim.online**, which holds the gameplay, History, Ranked, Tournaments and public Meta reports. **[obs]**
  <https://cyberdecktools.com/>, <https://cyberpunk-tcg-sim.online/>
- **Replay file.** From the shipped bundles (`replay-recorder.worker`, `PixiSandboxApp`, `localReplayBrowser`):
  - A worker records frames to **IndexedDB**; the History page says "Replays are available for matches recorded on this device".
    `Save Replay File` exports via `downloadLocalReplay`; a hidden `<input type=file accept=".json,application/json">` behind
    **"Upload Saved Game Replay"** calls `loadReplayFromFile`. **[obs, bundle]**
  - Document shape: `{format:"cyberpunk-tcg-replay", schemaVersion:2, exportedAt, match:{matchId, mode, category, gameNumber,
startedAt, finishedAt, perspective{kind:player|hotseat, label, playerId}, players, result, serverVersion,
cardCatalogFingerprint, cardPoolRevision}, timeline{frameCount, initialSnapshot, frames[]}, integrity{algorithm:"sha256",
digest}}`. Each frame has `seq`, `at`, `elapsedMs`, an `action{label, actorLabel, actionId}`, and either a `patch` or a `keyframe`
    flagged `resync`. Validator caps: **at most 10,000 frames, 32 MiB**. Unknown `schemaVersion` is rejected. File name:
    `cyberpunk-tcg-sim-replay-<mode>-<p1>-vs-<p2>-<matchId8>.json`. **[obs, bundle]**
  - Sanitiser strips `accountId`, `discordId`, tokens, `chat`, `availableDecks`, `rankedResult`, `undo`. **[obs, bundle]**
  - The digest is an unkeyed SHA-256 over the document: tamper-evident for accidents, not authenticity (anyone can recompute it).
    **[inferred]** Perspective is the recorder's seat, so the opponent's hidden zones should be masked. **[inferred]** Whether the
    initial snapshot lists the recorder's full decklist is **UNVERIFIED** (I could not obtain a real file).
- **Synced history.** Login with Discord; "synced match records"; `GET /api/player-history`. The row renderer reads `matchId`,
  `matchCategory` (ranked/normal), `finishedAt`, `result`, `player.deckName`, `player.deck.legendIds`, `opponent.name`,
  `opponent.deck.legendIds`. Authenticated, not called. **[obs, bundle]**
- **Volume and public data.** `/meta` publishes weekly snapshots: "66,347 Standard games, 4,714 players" for Nov 22 to Nov 28, plus
  Season-1 ranked reports and tournament reports with top-8 decklists. Aggregate only. **[obs]** <https://cyberpunk-tcg-sim.online/meta>
- **Community AI bots.** ToS: "If you select an externally hosted community AI bot, the gameplay state and action information ... may
  be sent to its operator". `/api/ai/bots` exists. Suggests third-party integration is tolerated in at least that direction. **[obs]**
- **ToS.** Forbids: interfering with the service; "bypass access controls, probe for vulnerabilities, or attempt unauthorized access
  to accounts, rooms, systems, or data"; "use cheats, exploits, or unauthorized automation to manipulate matches, rankings, rewards,
  or tournament results". Nothing on reading your own data. Match records "may be visible to opponents, spectators ... or the public".
  **[obs]** <https://cyberpunk-tcg-sim.online/terms-of-service/>, <https://cyberpunk-tcg-sim.online/legal-notice/>
- **Robots.** Both hosts `Disallow: /api/`; the sim's `robots.txt` also names dozens of AI agents (GPTBot, ClaudeBot, Claude-User,
  Perplexity-User, ...) as `Disallow: /` with `Content-Signal: search=yes, ai-train=no`. **[obs]**
- **Who/open source.** A single developer ("I spend almost all of my personal time developing ..."), funded via Ko-fi/Metafy; "Cyberpunk TCG Sim
  contributors"; contact via Cloudflare-obfuscated email. No repo found. **[obs]** <https://cyberdecktools.com/support/>
- **Card IDs:** printing codes such as `W001`, `WB`, `H`, `E`, `N`, `XB`, `S` per set; deck import accepts several formats. **[obs, bundle]**

### Other leads (not evaluated)

- `Brentcop/night-city-trainer` (MIT): bot-vs-bot practice sim with deck import/export for choom.gg text, "Official" format, and the Sim's
  deck JSON; says card data comes from cyberpunk-tcg-sim.online's catalog (itself sourced from netdeck.gg). Useful as evidence that
  deck-text interchange already exists. **[obs]** <https://github.com/Brentcop/night-city-trainer>
- `marcuserlandsson/cyberpunk_tcg_simulator` (no license): browser AI-vs-AI batch sim with JSON/CSV export of its own runs.
  `cyotee/game-cyberpunk-tcg-sim` (no license): in-development online game. "ChoomBattler" is named in the first repo's README as an
  "Official"-format source; not visited. **UNVERIFIED**

## Interchange and feasibility analysis

### Do any sims share a format?

No. Five distinct shapes, each tied to its engine:

| Sim                 | Shape                                                             | Replayable outside its engine?                                              |
| ------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------- |
| cptcg               | `{seed, decks, actions[int], rules-digest}`                       | No: actions are indices into cptcg's legal-move list; rules digest enforced |
| CHOOMDECK           | journal `{seed, first, rv, players, history}`                     | No: needs CHOOMDECK's engine at the matching `rv`                           |
| PUNKSIM             | JSONL keyframe + state patches + input actions                    | State view only; no engine needed to _read_ it, but spectator-masked        |
| Cyberdeck Tools sim | JSON snapshot/patch timeline, `schemaVersion: 2`                  | State view only; recorder-perspective                                       |
| Chrome Grid         | `{version:1, turns[stateBefore/actions/stateAfter]}`, server-side | Not exposed                                                                 |

Card IDs also differ: cptcg slugs (133/151 exact vs Novastack), PUNKSIM `WNTC-###`/`EP-###`, Cyberdeck Tools printing codes, EdgeDeck
and CHOOMDECK slugs close to Novastack's. Novastack's Card Id is the slug (`CONTEXT.md`), so every adapter needs a mapping layer
(slug normalization covers most of cptcg; set-code tables are needed for PUNKSIM and Cyberdeck Tools).

### Could cptcg's deterministic format be the interchange?

No, for four reasons.

1. **It is engine-bound, not a log.** `actions` are integers indexing the engine's own legal-action list at each decision. Another sim
   cannot emit them, and Novastack cannot consume them without running cptcg's Python engine (Pyodide inside a Worker is not
   realistic under Workers CPU limits). **[inferred]**
2. **Single source, vs AI only.** One anonymous developer, one practice-against-bot client, no human opponents, no license. There is
   nothing to interchange _from_.
3. **Rules drift is built in.** `rules` digest is enforced; a rules fix makes old files unreplayable. CHOOMDECK documents the same
   problem (five `rv` revisions in about two weeks), so "deterministic replay" files age quickly in a game whose rules are still
   being audited.
4. **The design is a good reference, not a standard.** `(seed, decks, decisions)` converged independently in cptcg and CHOOMDECK. If
   Novastack ever defined its own format, a _normalized match record_ (not a replay) is the right level: `{source, sourceMatchId,
playedAt, players[{name?, legends[3] slugs, deck?: {slug: count}}], first, winner, turns, mode, ranked}` plus optional raw payload
   for later reprocessing. Replays stay in each sim.

### What each path could deliver

| Path                                    | Works for                                                                                                              | Gives you                                                                                 | Cost / risk                                                                                                                                                                                                               |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **User uploads a replay file**          | Cyberdeck Tools sim (file), PUNKSIM (replay key -> server-side fetch of the public endpoint), cptcg (vs AI, low value) | Result, first/second, Legends of both sides, game length; deck link by Legend trio + name | One reverse-engineered, unversioned schema per sim; no spec; breaks on `schemaVersion` bumps. Parse client-side (up to 32 MiB). Hash is not a signature, so uploads can be forged (**inferred**); label as self-reported. |
| **Official/partner API**                | choom.gg, Cyberdeck Tools, possibly PUNKSIM and EdgeDeck                                                               | Authoritative history keyed to accounts and decks; no scraping                            | Does not exist yet. Needs a named person to say yes; expect per-user consent (OAuth/Discord) and read-only scope.                                                                                                         |
| **Browser extension on the sim client** | Any of them                                                                                                            | Real-time capture, deck match, replays                                                    | Per-sim adapter; hashed bundles; WebSocket/SSE/lockstep transports; Web Store review; ToS exposure on CHOOMDECK/choom.gg/EdgeDeck; host permissions per origin. Kara Tracker works because Karabast is one site.          |
| **Manual/CSV** (fallback)               | choom.gg Local Tracker CSV (real-life games), user-entered results                                                     | Win rate by deck/Legend trio, no replays                                                  | Low fidelity; closer to a results tracker than a Battle Log. choom.gg's own tool overlaps.                                                                                                                                |

### Linking a game to a deck on Novastack

- **Legend trio is the practical key.** CHOOMDECK defines a deck record by its three Legends; Cyberdeck Tools history rows carry
  `deck.legendIds` and `deckName` for both sides; PUNKSIM and cptcg carry Legends in snapshots / decklists. Match on Legend trio, then
  deck name, then (where present) full card counts, and let the user confirm.
- **Full decklists** are in: cptcg replays, CHOOMDECK replay payloads (`players[].deck`), Chrome Grid's server blob. They are **not** in
  PUNKSIM replays (masked; `deckKey` only). Cyberdeck Tools: UNVERIFIED.
- **Per-card stage stats** (swuforge's headline: opening hand, drawn, played) need own-perspective card IDs per event. PUNKSIM replays
  are masked so they cannot support it; Cyberdeck Tools' recorder-perspective timeline plausibly can (UNVERIFIED); choom.gg claims
  per-card stats from verified replays but exposes no data.
- **Player identity** is weak: PUNKSIM humans are anonymous generated names; Cyberdeck Tools is Discord-keyed (login only);
  choom.gg/EdgeDeck/CHOOMDECK use accounts. Only an upload or an OAuth/partner flow can attach a game to a Novastack user. The
  opponent's name appears in files; store only what the feature needs.

### Market context

Volume is concentrated but undisclosed: only Cyberdeck Tools publishes numbers (66,347 Standard games / 4,714 players in the week of
Nov 22 to 28; 37- and 86-player online events). EdgeDeck, CHOOMDECK, choom.gg and PUNKSIM publish none that I found. PUNKSIM's own list
showed 3 games with a human out of 45 finished in eleven days. **[obs]** If a single adapter is built, Cyberdeck Tools is the one with the
audience, which is also the one with a single anonymous developer to ask.

## Open questions

- Cyberdeck Tools sim: does the replay's `initialSnapshot` include the recorder's decklist and card IDs, and is `schemaVersion: 2`
  intended to be stable? Would the developer offer a read-only history export or Discord-OAuth API? (Needs one real file from a
  user; I deliberately made none.)
- choom.gg: what does "verified replay" mean, what is the shape of a shared-replay link and its backing JSON, and would Nick expose a
  per-user replay/match export? Existing collection-import relationship is the natural channel.
- PUNKSIM: replay retention (a listed Nov 8 replay 404s), whether `reveal-at-end` adds decklists to the file, and whether the
  maintainer wants a third-party site pulling replays. `/api/leaderboard/top` documented but 404.
- EdgeDeck: shape and visibility of `/api/replays/:id` and what the "export all my data" file contains. Needs a logged-in user to
  look; I did not.
- CHOOMDECK: whether CHOOMDEX would license replay/record data to a partner given CHOOM+ replays and the no-automation clause.
- Chrome Grid: whether any replay or history is user-visible.
- Legal: storing opponents' names/decks from uploaded replays; CDPR/WeirdCo have given no fan-tool policy that I found. **UNVERIFIED**
- Is there any pattern that a single sim wins (like Karabast)? Would change the extension calculus; no evidence either way beyond
  Cyberdeck Tools' numbers.

## Requests made

About 150 GETs over a few minutes, paced, plus a few page loads in Playwright. Per host: `robots.txt`, `llms.txt`, `sitemap.xml`, home,
legal pages, published JS assets (static `/assets/*.js`, `/js/*.js`), a handful of content pages. GitHub: public API reads via `gh`
(repos, trees, README, a few source files, issues list). **PUNKSIM API (documented, public):** ~8 read-only GETs 2 s apart
(`/api/replays` x3 including one 100-row list, `/api/replays/<key>/file` x2, `/api/decks`, `/api/leaderboard/top`). **No `/api/` call**
to EdgeDeck, CHOOMDECK, choom.gg, Cyberdeck Tools sim or Chrome Grid (robots Disallow, or authenticated). Playwright was used for
three JS-rendered legal pages (edgedeck.net/privacidad and /terminos, choomdeck.com/terms and /privacy) and choom.gg/changelog.
Scratch copies in `/tmp/cp` (not in repo). No accounts, forms, gameplay or Discord.

## Sources

cptcg

- <https://github.com/renatom11/cyberpunk-tcg> (README, `src/cptcg/sim/record.py`, `src/cptcg/web/static/{app.js,boot.js,worker.js,index.html}`,
  `src/cptcg/web/backend.py`, `src/cptcg/web/bridge.py`, `data/replays/demo_heist_vs_embracing_power.json`, `data/cards/wnc.json`)
  on branch `claude/wizardly-archimedes-e20tzv`
- <https://github.com/daboozed/cyberpunk-tcg2> (fork, description "SIM copy for dab")
- <https://renatom11.github.io/cyberpunk-tcg/>

PUNKSIM

- <https://punksim.net/> (home HTML, `/robots.txt`, `/sitemap.xml`, `/assets/index-BkFTd8NJ.js`)
- <https://punksim.net/api/replays?limit=100>, `/api/replays/<key>/file`, `/api/decks`
- <https://github.com/orzdk/cyber-sim-sdk> (README "Raw HTTP API", "Replays"), <https://github.com/orzdk/cyber-sim-engine> (MIT, README "Determinism and replay")

EdgeDeck

- <https://edgedeck.net/en>, <https://edgedeck.net/en/guide/faq>, <https://edgedeck.net/en/guide/how-to-play>,
  <https://edgedeck.net/privacidad>, <https://edgedeck.net/terminos>, <https://edgedeck.net/robots.txt>, <https://edgedeck.net/sitemap.xml>,
  `/assets/api-5dzqdBx8.js`, `/assets/i18n-Dtn6hyw-.js`, `/assets/index-o3UvuuE8.js`

CHOOMDECK / CHOOMDEX

- <https://choomdeck.com/>, <https://choomdeck.com/terms>, <https://choomdeck.com/privacy>, <https://choomdeck.com/cyberpunk-tcg-simulator>,
  <https://choomdeck.com/ladder>, <https://choomdeck.com/robots.txt>, `/js/{engine,ui,net,tourney,account}.js`, <https://choomdex.com/robots.txt>

Choom.gg

- <https://play.choom.gg/>, <https://choom.gg/llms.txt>, <https://choom.gg/robots.txt>, <https://choom.gg/terms>, <https://choom.gg/privacy>,
  <https://choom.gg/support>, <https://choom.gg/changelog>, <https://choom.gg/crews>, <https://choom.gg/sitemap.xml>,
  <https://choom.gg/decks/09b82814-cc7a-4ea7-90ff-a9b80c4669ce>, <https://github.com/Lovecore/choom-extension>
- Search-engine summary of the changelog (lead only, not relied on)

The Chrome Grid

- <https://thechromegrid.com/>, `/robots.txt`, `/sitemap.xml`, `/assets/index-BWj3XhtV.js`; GitHub user `EricPrieur` (repo list)

Cyberdeck Tools

- <https://cyberdecktools.com/>, `/support/`, `/robots.txt`; <https://cyberpunk-tcg-sim.online/>, `/robots.txt`, `/sitemap.xml`,
  `/games-history/`, `/terms-of-service/`, `/legal-notice/`, `/support/`, `/meta`; assets `main-BRKkh7Gm.js`,
  `localReplayBrowser-B4CwNq3L.js`, `localReplayScope-BvN1E9Lu.js`, `replay-recorder.worker-D2Na87XZ.js`, `PixiSandboxApp-Dw9BuHj3.js`,
  `playerAccount-CdqXg8MF.js`, `deckImportExport-CgJCCSi3.js`

Other leads

- <https://github.com/Brentcop/night-city-trainer>, <https://github.com/marcuserlandsson/cyberpunk_tcg_simulator>,
  <https://github.com/cyotee/game-cyberpunk-tcg-sim>

Novastack-local

- `CONTEXT.md` (Card Id is the slug), `src/lib/cards/cards.json` (slug comparison), `docs/research/swuforge-*.md`
