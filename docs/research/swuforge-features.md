# Research: swuforge.com product and UX feature inventory, and what Novastack can borrow

Gathered **2026-12-06**. Scope is user-facing product only. Teams are noted where they touch other
features but not covered. Tech, API, business and swudb history belong to other notes.

Primary sources only. Tags: **[docs]** first-party docs (`swu-forge.gitbook.io/docs`, which the site
links from its home page), **[live]** a public swuforge.com page fetched, **[inferred]** my reading,
**UNVERIFIED** not reachable or not confirmed. No logins, no account creation, no form submissions.
Behind-login surfaces (Workshop, My Decks, Collection, Battle Log, replay viewer) were read **only
through the docs**, not seen live, so their behaviour is as documented, not tested.

Per the standing rule, `/llms.txt` and `/docs/llms.txt` on swuforge.com both return 404. The docs host
does publish one, and every docs page has a `.md` twin: <https://swu-forge.gitbook.io/docs/llms.txt>.
That is where almost everything below comes from.

Repo convention: `docs/research/*.md`, same tagged style as `swubase-surfaces.md`. No commit made.

## Summary

- **SWU Forge is a deckbuilder plus personal-analytics product, not just a card database.** The three
  pillars the home page advertises are search, the Workshop (deck editor), and the Battle Log (automatic
  game recording, replays, per-card win rates). Collection tracking arrived later and is now a fully
  built fourth pillar. **[live]** <https://swuforge.com/>
- **The headline differentiator is the Battle Log**: a Chrome extension (Kara Tracker) records games
  played on karabast.net (a separate web simulator, not Forge's own), then Forge matches each game to
  the deck you saved, replays it on an animated board, and computes win rate by card, by stage
  (opening hand, drawn, played, resourced, discarded), by copy count, and by opponent archetype.
  Nothing else in the inventory looks as hard to copy. **[docs]**
  <https://swu-forge.gitbook.io/docs/battle-log/battle-log.md>
- **Search is the second differentiator**: two interchangeable filter syntaxes (their own and
  Scryfall-style), filters that write themselves back into the search bar, shareable URLs that carry the
  filters rather than the query, a paid natural-language mode (multilingual) whose output is always
  editable filters, and several free local "smart" phrasings (alternatives, reprints, precons, `2/4`
  stat search). **[docs]**
- **The collection feature is deep and deck-aware**: per-printing counts (standard, hyperspace,
  showcase, prestige, serialized, promos), multiple collections, "build from collection", live
  "Missing" tags, TCGplayer prices with history, buy-missing carts, photo scanning (paid), swudb and
  sw-unlimited-db import, share links, CSV/PDF checklists. **[docs]**
  <https://swu-forge.gitbook.io/docs/collection/collection.md>
- **Free tier is generous on purpose.** Search, deck building, collection, Battle Log, replays and
  teams are free. Paid ($20/yr, $5/mo, $10/mo) gates only the AI-backed features (natural-language
  search, photo scanning) plus early access and supporter perks. Replays are explicitly "a standard
  feature, not a tier perk". **[docs]** <https://swu-forge.gitbook.io/docs/account/membership.md>
- **Migration friction is attacked directly.** Imports from swudb, swubase and Melee by URL, file or
  paste; collection import from swudb; a blog post telling swudb users which four settings make Forge
  "look like SWUDB"; deck-grouping modes that mirror swudb's. This is evidence Forge treats swudb as the
  incumbent to convert, **not** evidence it has overtaken it. **[docs]**
  <https://swuforge.com/blog/2026-09-18-search-tips>
- **The user's claim (swuforge overtook swudb because it shipped more wanted features while swudb
  stagnated) is not verifiable from first-party sources.** I found no traffic, user-count or
  market-share data from swuforge, and one web search returned nothing relevant. What the evidence does
  show is a high feature cadence (see Timeline) and a small public-deck corpus (495 listed decks on
  2026-12-06). Leave that claim to the swudb-history note. **UNVERIFIED**
- **Not found anywhere**: a PWA manifest or service worker, an accessibility statement, a public
  changelog beyond three blog posts, a roadmap page, deck comments, a live card-price or legality
  section on public card pages, tournament or meta data. Forge appears to have **no tournament or
  metagame ingest at all**; its "meta" is the user's own and their team's Battle Log data. **[live]**
  - **[docs]**

## Timeline (rough)

There is no public changelog. The only dated first-party material is the blog and two incidental dates.
Everything else is undated and ordered by inference.

| Date                              | Event                                                                                                                                                                                                                                                        | Source                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| >= 2026-03-23                     | Earliest `lastmod` of any public deck in the sitemap; site is live by then (lower bound only, `lastmod` is last edit).                                                                                                                                       | [live] <https://swuforge.com/sitemap.xml>                              |
| 2026-05-11                        | Kara Tracker extension privacy policy last updated, so Battle Log recording existed by then.                                                                                                                                                                 | [live] <https://swuforge.com/privacy/karabast-extension>               |
| 2026-09-04                        | First product-update email/blog post: Browse vs Workshop, the five builder preferences. "This is the first of these emails."                                                                                                                                 | [live] <https://swuforge.com/blog/2026-09-04-deck-builder-preferences> |
| 2026-09-18                        | Search Tips post. Roadmap teaser: "collection tracking, setting up a board state by hand, uploading games you played in person". Foundry Smith gets early access.                                                                                            | [live] <https://swuforge.com/blog/2026-09-18-search-tips>              |
| 2026-09-25                        | Team folders / personal folders / sym links / recording scope explained.                                                                                                                                                                                     | [live] <https://swuforge.com/blog/2026-09-25-deck-placement>           |
| between 2026-09-18 and 2026-12-06 | Collection tracking shipped: it was future work on 09-18, and is on the home page and fully documented now. **[inferred]**                                                                                                                                   | [live] home page, [docs] collection                                    |
| by 2026-12-06                     | Icons 2027 Edition has released and is in the normal pool; replay comments, review requests, animated board replay, Twin Suns format, Trilogy format, suspended-card stamps, preview-card handling all shipped. Legacy replay viewer "will soon be removed". | [docs]                                                                 |
| open                              | Docs still say "a list page of published decks does NOT exist yet" while `/public-decks` exists: docs lag the product.                                                                                                                                       | [docs] managing-decks vs [live] public-decks                           |

Cadence: a roughly weekly update email (opt-out) mirrored to `/blog`. Only three posts are public, all
September 2026, so the blog is either new or older posts are not listed. **[inferred]** Short
notices go by email only. **[docs]** <https://swu-forge.gitbook.io/docs/more/blog.md>

## Feature inventory by area

### 1. Card database, search and filters

- **Browse (`/search`)** is the hub. Desktop: left sidebar of Sort and Filters; mobile: slide-out
  Filters panel with tappable chips, two cards per row. Grid or list view, card-size control (6/8/10/12
  columns in settings), infinite scroll in batches of 100. **[docs]**
  <https://swu-forge.gitbook.io/docs/cards-and-search/searching-cards.md>
- **Two filter syntaxes, auto-detected.** Forge syntax `aspect(red) cost(<=3)` and Scryfall-style
  `c:r r<=3`. Typing either switches the saved preference. Filters include set, rarity, ability,
  keyword, trait, text, rotation, legal, suspended, reprint, vanilla, showcase/prestige, piloting cost,
  upgrade power/HP, `or()` groups, and stat math (`power(>cost)`, `>= cost + 2`). Invalid queries get a
  red border and "did you mean" suggestions. **[docs]**
  <https://swu-forge.gitbook.io/docs/cards-and-search/searching-cards/search-syntax.md>
- **Filters write themselves into the search bar.** Clicking a dropdown rewrites the query text in the
  chosen syntax, so the UI teaches the syntax and the user can see what a new search will replace. If a
  query can't be expressed as filters, the bar keeps the user's words. Notable UX decision. **[docs]**
- **Shareable searches.** The URL carries the filters (not a frozen card list), including
  Premier/Eternal and sort; opening someone's link never changes your settings; Back leaves the search
  instead of replaying every click. Works for non-subscribers even if built with paid natural-language
  search. **[docs]**
- **Premier/Eternal pool toggle** on the search bar, sticky across pages, synced to the open deck's
  format, with automatic fallback to Eternal (and a pulse + warning) when a name search finds nothing in
  Premier. **[docs]**
- **Tri-state filters** (required / optional / excluded / off) for ability, keyword and trait;
  aspects have any / all / not plus a "Deck" mode. **[docs]**
- **Plain Language Search (paid)**: describe cards in everyday words, MTG jargon ("board wipes",
  "tutors", "ramp") or another language (`unidades rebeldes que cuestan 2`). Output is always a visible,
  editable filter set plus a one-line explanation, never a card recommendation. Deck-advice questions
  ("what's good with Vader") get an explicit "not supported yet" notice; pasting a decklist gets a
  pointer to import. A user-facing `/suggestions` form lets members submit queries that misfired, with
  expected cards, an admin accept/reject status, and accepted ones feed the system prompt. An
  "Opt out of AI queries" setting guarantees nothing typed reaches a model. **[docs]**
  <https://swu-forge.gitbook.io/docs/more/prompt-suggestions.md>,
  <https://swu-forge.gitbook.io/docs/account/settings.md>
- **Free local "smart phrasings" (no AI)**: `2/4` power/HP search; "alternatives to / similar to /
  cards like X" (same type, stats within +-1, shares an aspect); "reprints in IC27", "non-reprints";
  "Blood Brothers precon" (lists the whole 80-card deck, switches to Eternal); name or leaders
  accepted with typo tolerance; "what's suspended". **[docs]**
- **Home-page search** works signed out and accepts a name, `SOR 33`, a bare collector number
  (`196` lists every set's card 196), hyperspace/showcase/prestige numbers, or filters. **[docs]**
  <https://swu-forge.gitbook.io/docs/getting-started.md>
- **Previous searches**: dropdown of up to 10 recent queries, scoped per deck while building, or across
  decks (with deck name and aspect colours) when none is open. 20 stored per deck. **[docs]**
- **Preview/spoiler cards**: shown by default with a Preview badge in the set filter, can be hidden in
  settings, can still be added to decks. Reprint handling is careful: adding a preview reprint of a card
  already legal in Premier puts the released printing in the deck, with a one-time note, and exports to
  Karabast as the released printing. **[docs]**
  <https://swu-forge.gitbook.io/docs/cards-and-search/searching-cards/preview-cards.md>
- **Suspended-card stamps** (ban-like status per format): red SUSPENDED stamp only when the current
  deck or search is in the format where the card is suspended, including on leader/base slots and the
  deployed leader side. **[docs]**
- **Card page `/cards/{set}/{number}`**: art-style buttons (Standard, Hyperspace, Showcase, Prestige),
  a Printings strip across reprints with set and art kind, promo variants labelled by event and year
  (Weekly Play 2024, SQ Prize Wall 2025), Prev/Next within the set, and a collection panel. Any printing
  number resolves to its card with that art selected (`/cards/sor/299` is the hyperspace Death
  Trooper), and the URL updates as you switch art. **[docs]** + **[live]**
  <https://swuforge.com/cards/sor/33>
- **Observed gap on the public card page**: no price, legality, rulings or "decks that play this" were
  visible signed out (the price shows in the collection panel after sign-in, per docs). **[live]**
- Sort: default, cost, power, health (upgrades sort by the stats they add). **[docs]**

### 2. Deckbuilder (Browse deck panel + Workshop)

- **Two build surfaces with one deck state.** Browse = search results fill the page, deck in a
  collapsible, draggable-width, repositionable side panel (tab shows card count, L/B indicators, an
  unsaved dot). Workshop `/workshop` = deck-first two-column layout (search column resizable 375 to 900
  px, double-click resets, arrow-key resizable); on mobile (<768px) search is a slide-in drawer. A
  one-click button switches modes mid-build. **[docs]**
  <https://swu-forge.gitbook.io/docs/decks/workshop.md>,
  <https://swu-forge.gitbook.io/docs/decks/building-deck-browse.md>
- **Leader, then base, then pool guided flow.** New deck lands on Leaders, advances to Bases after the
  pick; filled slots disappear from results; once both exist the default pool is every card playable
  in the deck's aspects, sorted by cost. Twin Suns waits for two leaders. **[docs]**
- **Aspect penalty reading aid**: each result and deck row shows `+2` (orange) per off-aspect icon the
  leader and base don't cover, hover explains which. Deck aspect mode turns itself off when the search
  has matches but none fit the deck's colours. **[docs]**
- **Copies picker `0 1 2 3`** on every row instead of +/- (rare cards allowing more get a number box);
  mobile collapses to a compact counter with SB/MB behind a "..." button. **[docs]**
- **Sideboard and Maybe Board.** SB moves cards to the sideboard; **MB** is a deck-attached shortlist
  that never counts toward size, legality, exports or Karabast hand-off, never copied with the deck,
  and copies (not moves) into MD/SB. Imported from swubase. Differentiator-ish. **[docs]**
- **Grouping**: Cost, Card Type (Ground, Space, Events, Upgrades), Aspect (per exact icon
  combination, e.g. Vigilance vs Vigilance+Villainy), Set Order. One choice shared across Browse,
  Workshop, deck page, share image, picklist; default set in settings. **[docs]**
- **Image/list toggle** per deck view; list rows can have a sliver of card art behind stats. **[docs]**
- **Leader flip** (front, deployed or second side; special-cased Palpatine). **[docs]**
- **Autosave to browser** every 500 ms with Restore/Discard banner; "Deck imported, save to keep it"
  pulsing Save; inline rename; unsaved indicator. **[docs]**
- **Versioning with branches** (version tree graph, per-version diff, set-active, branch from any
  version, trim-after, 10 branches x 50 versions per deck) plus separate **History** (auto snapshot per
  save, diff `+2 Han Solo`, 50 retained, public if the deck link is). Versions update in place; a new
  version is a deliberate milestone. Battle Log stats bucket by version. **[docs]**
  <https://swu-forge.gitbook.io/docs/decks/managing-decks/deck-versioning.md>,
  <https://swu-forge.gitbook.io/docs/decks/managing-decks/deck-history.md>
- **Build from collection** and **Limit to owned copies** (sealed-pool behaviour: cards fade as copies
  run out, "1/2" counters, hide used-up cards), red **Missing** tags on decks and search results.
  See Collection. **[docs]**
- **Formats**: Premier, Eternal, Limited (no copy cap, builder allows 20), Twin Suns (two leaders,
  singleton, large; extra Filters panel on the deck view). **Trilogy**: groups 3 decks and validates
  cross-deck rules (unique leaders/bases, 3 copies of a card across all three). **[docs]**
  <https://swu-forge.gitbook.io/docs/decks/trilogies.md>

### 3. Deck pages, organisation and sharing

- **My Decks `/decks`**: three columns (sidebar with My Decks / Trilogies / Created by me / Personal /
  Teams; folder tree; deck grid, 20 per page). Nested folders, drag-and-drop with edge auto-scroll,
  right-click menus, folder counts that are recursive, lazy-loaded folder contents, live search that
  matches deck, folder and tag names. Sort by updated/name/created; filter by tag, format, aspect,
  leader, base (multi-select, any-of). **[docs]**
  <https://swu-forge.gitbook.io/docs/decks/managing-decks.md>
- **Tags**: personal and team tags, 8 colours, 10 per deck, applied to decks **or folders (inherited
  by the subtree)**. **[docs]**
  <https://swu-forge.gitbook.io/docs/decks/managing-decks/tagging-decks.md>
- **Archive** (a reserved folder) as an alternative to delete that keeps recorded games and stats;
  delete confirmations spell out what goes with the deck. **[docs]**
- **Deck notes**: GFM markdown, live preview, 50k chars, sanitized; stored on the deck, not versioned.
  **[docs]**
- **Share**: link toggle, Publish to public decklists, **Share Image** (JPEG with QR code, author
  credit toggle, art-variant overrides, grouping; options remembered; "Copy Image" to clipboard; works
  for any deck including someone else's, minus QR). **[docs]**
- **Deck tabs**: Deck, Metrics (cost curve, type breakdown, **Uniqueness chart**), Notes, History,
  **Draw Simulator** (draw 6, +1/+2, one-time mulligan, in-hand/remaining). Auto **Tokens Needed**
  strip derived from card behaviour (Shield, Experience, Spy, Battle Droid...). Sideboard merge toggle
  for pulling cards. **[docs]** + **[live]** (Notes, History, Draw Sim tabs present on a public deck,
  <https://swuforge.com/decks/cmwnmqa550e1k01pf3umbrwty>).
- **Export**: JSON (swudb-compatible), Melee TXT, **Picklist** (checklist with one tick box per copy,
  sideboard mixed in, tokens appended, sortable, and collection-aware: tells you which of _your_
  printings to pull, listing shortfalls under "Not in collection"). **Proxy Printer** PDF (per-card
  quantities up to 21, sideboard toggle, "Missing cards only", honours art preferences). **Buy on
  TCGplayer** (Cheapest/Prestige/Hyperspace/Standard, per-line printing menu, missing-only, total shown
  separately for unpriced cards, hidden where Cardmarket is the main store). Clone deck / Make a copy.
  **[docs]**
- **Import**: swuforge, swudb, swubase and Melee URLs, JSON files, pasted lists; format auto-detected
  from the card pool (any non-rotation card makes it Eternal); warnings on unmatched cards; drag and
  drop. Also available inline in an empty Browse/Workshop. **[docs]**
- **Public decks `/public-decks`** (495 listed on 2026-12-06): sort Hot right now / Most hearts /
  Leader / Newest, filters for format, creator, leader, base type, page size 20/40/100, and deck cards
  with leader+base art, author and a **heart** count. No views, comments or dates shown. Published
  decks show the owning **profile's** name and avatar. Starter decks on the home page ("Start from a
  popular deck") open in the Workshop as a new deck. **[live]**
  <https://swuforge.com/public-decks>

### 4. Collection and inventory

All **[docs]**: <https://swu-forge.gitbook.io/docs/collection/collection.md>

- **Per-printing counts**: standard, standard foil, hyperspace, hyperspace foil, showcase, prestige,
  foil prestige, serialized prestige (you type the actual serial numbers, e.g. `200/250`), plus event
  promos (Weekly Play, prize wall, Store Showdown, regional/galactic placings, judge...) tucked under
  "other printings". Collections belong to the account, not the profile.
- **List and Grid ("binder") views**: grid shows one tile per piece of art, with unowned art faded and a
  green border at playset. Filters: set, rarity, aspect (any / all / not), printing, foil, owned,
  playsets; search matches any printing's collector number; scroll position and filters survive
  navigating to a card and back.
- **Configurable playset rule per collection**: any copies, non-foil only, or the printing you
  filter by. Reprints across sets count toward one playset ("Also printed as" links).
- **Multiple collections** (a sealed pool, a trade binder, event pool), each with its own prices
  on/off, playset rule and share link.
- **Bulk add** that states in prose exactly what it will do ("Set 3 copies of every common, uncommon
  and rare Command card in Homeworlds, Standard printing. Affects 59 cards"), idempotent set-not-add.
- **Prices**: TCGplayer market or low, refreshed daily, per-printing, with price history chart per
  printing and change since first day; unpriced printings show a dash and are excluded from totals with
  an "(N unpriced)" note; outlier-low listings discarded; total follows the active filters; prices can
  be turned off per collection. Sort by price or value owned.
- **Buy missing**: builds a TCGplayer cart for what filters leave on screen (max 3 sets, split into
  parts for long lists).
- **Import** from swudb (auto-detected from the file) and sw-unlimited-db, with a "Check file" dry run
  and line-numbered unmatched rows; replace or merge mode.
- **Scan photo (paid, Foundry Smith+)**: camera or library upload (incl. HEIC), matched by title with
  collector number resolving the printing, blue/amber/pink confidence outlines, review modes (as in the
  photo, to-check-first, one-at-a-time with swipe keep/remove on phone), split-group for mixed
  printings, scan history with undo, optional 90-day crop retention, monthly scan-card quota.
- **Share**: per-collection link (no account needed to view, owner's name hidden, optional "include
  cards I don't own" for trade, optional prices), CSV and PDF downloads. PDF is a checklist with
  ticked boxes, aspect-coloured rows and chosen columns; a "Need" column; reset-to-default columns.
- **Build-from-collection tie-ins** with the deckbuilder, deck page ("Check collection"), proxy printer,
  picklist and buy cart (see section 2 and 3).
- Stated next: "Coming next: tell us what's awkward while you're using this." (open feedback). Plus,
  from the blog, hand-built board states and in-person game upload are planned. **[docs]** **[live]**

### 5. Battle Log, replays and personal analytics (Forge's tournament/meta substitute)

All **[docs]**: <https://swu-forge.gitbook.io/docs/battle-log/battle-log.md> unless noted.

- **Recording**: Chrome desktop extension (**Kara Tracker**) uploads finished karabast.net games.
  Per-deck "Record" (4-hour token bound to the deck's active version) or account-wide **Auto-record**
  (rolling 30-day token; matches the game's cards to your saved decks by fingerprint, robust to
  sideboarding; supports several Karabast names per profile). A second link path exists: a game site
  can push games to Forge ("Connected Services" in settings). Phones/tablets are never offered the
  extension.
- **Unlinked decks**: games with a list you never saved are kept as replay-only, excluded from every
  stat, with "Start a deck from this list" to import it. **Needs Review** parks games abandoned by
  closing the tab so you set the result yourself. Pin (exempt from pruning), tags, bulk delete,
  retention 500 rolling / 750 hard cap per deck, identical for all tiers. Opponent names are always
  hidden ("Opponent").
- **Opponent's cards seen** per match, with "Start a deck from..." that seeds a Premier deck named for
  their leader/base and the match date.
- **Replay viewer**: animated board (cards fly hand to arena, pilots drop into ships), your side
  bottom, damage/shield/experience tokens, upgrades including hostile ones, Force and Credits
  indicators, face-down opponent hand that flips on reveal, winner call-out, step/scrub/jump, speeds
  0.5x to 8x, arrow keys, action log. Legacy viewer being removed.
- **Frame-anchored comments**: discussions pinned to a frame, threaded replies, "Match feed" per match
  with mini-board thumbnails, K/J keys to walk comments across games, draggable panel/board splitter.
  Review requests and review queues exist at team level (teams touch point). **Public matches** with
  social preview images, optionally public comments.
- **Stats**: per-deck record by version, per-archetype pages (leader + base-group buckets, common bases
  of the same colour/HP normalised into one), game vs match win rate, win/loss over time, matchup list,
  radar charts, favourite archetypes (12 max), min-games filter, "Define your meta" (pick the archetypes
  your radars plot; "Meta matchups" scope switch with an Off-meta remainder row so totals stay honest).
- **Card performance** (the standout analytic): per card, win rate when it was in the deck (resolved
  from the deck's **save history as of the game date**), in kept opening hand, drawn, played (from
  action log, counting events, excluding commandeered cards), resourced, discarded; bars / scatter /
  heatmap / movers views; filter by opponent archetype (baseline switches to that matchup's win rate);
  by-copies distribution (1x vs 2x vs 3x); mulligan keep/ship rate; samples under 5 games greyed;
  leaders and bases excluded. The site says outright that this is "the deckbuilding angle no decklist-only
  site has".
- **Exports**: CSV or JSON for games, matches, decks, deck cards, summary, per-card tables; stable
  column names; `_count` suffix convention. <https://swu-forge.gitbook.io/docs/account/settings/export-your-data.md>
- **Team touch points (not covered here)**: team folders and tags, team battle log, activity,
  matchups, opponent log, stats periods ("metas" with date windows), per-team define-your-meta, replay
  reviews, trophy for the best-performing version of an archetype, recording-scope checkboxes,
  sym links. The blog post on deck placement shows the recording-scope model was confusing enough to
  need its own explainer.

### 6. Profiles, accounts, settings, notifications

- **Auth**: Google or Discord sign-in only; signed-out use covers search, card pages, public decks,
  shared collection links and public matches. **[live]** + **[docs]**
- **Up to 5 profiles per account** (decks, trilogies, team memberships, battle log, replays, Karabast
  username, name and avatar are per profile; subscription, display preferences and collections are
  account-wide). The active profile syncs across devices and switches from the avatar menu. Profiles
  present distinct personas on public deck links (competitive vs casual). No UI to move decks between
  profiles (export and re-import). **[docs]**
  <https://swu-forge.gitbook.io/docs/account/profiles.md>
- **Settings** (account-synced, so laptop and phone match): art variants (showcase > prestige >
  hyperspace priority with fallback to standard on image failure), filter layout (Default vs **Card
  Type Macros** one-click Space/Ground/Events/Upgrades), grid density 6/8/10/12, card-row art on/off,
  default deck grouping, filter syntax, AI opt-out, previews on/off, hide used-up cards, battle log
  card grid vs table, replay speed. Avatar upload (static 5MB, animated GIF 3MB). **[docs]**
  <https://swu-forge.gitbook.io/docs/account/settings.md>
- **Notifications**: only the weekly-ish product-update email (opt-out, unsubscribe link, mirrored to
  `/blog`) plus transactional mail (team invites, receipts, support replies). No in-app notification
  system documented. **[docs]**
- **Discord**: role sync for supporters via "Connect Discord"; Discord is the only social link, and
  the only support channel besides a contact form. `/support` is a form (no email, no GitHub, no FAQ,
  no roadmap). **[live]**
- **Mobile**: responsive layouts called out per surface (slide-in search drawer, filters sheet,
  split buttons under thumbs on replay, swipe keep/remove when scanning). Viewport meta has
  `maximum-scale=1`. **No web app manifest or service worker found** (`/manifest.webmanifest`,
  `/manifest.json`, `/sw.js` all 404), so no installable PWA or offline mode. **[live]**
- **Accessibility**: no statement found. Keyboard support is documented in several places (arrow
  keys on dividers, Escape to clear search, J/K in replay comments, arrow keys in search suggestions),
  and `maximum-scale=1` disables pinch zoom, which is a known a11y negative. **[docs]** + **[live]**
- **i18n**: UI is English-only as far as I can tell (`<html lang="en">`); only the paid natural
  language search accepts other languages. Currency and store follow region (Cardmarket countries
  lose Buy buttons). **[live]** + **[docs]**
- **Theme**: `data-theme="dark"` on the root; no light-mode toggle found in docs. **[live]**
- **Legal/SEO**: sitemap lists home, `/public-decks`, `/search` and every public deck (about 495);
  robots allows all; card pages are not in the sitemap. Terms and privacy pages present, plus a
  dedicated extension privacy page. **[live]**

### 7. Monetisation surface (product-facing only)

Tiers: Free; Foundry Apprentice $20/yr (annual only); Foundry Smith $5/mo or $50/yr; Forge Master
$10/mo or $100/yr; 7-day trial for new subscribers; Ko-fi membership route at $2/$5/$10; Ko-fi donation
link in the nav; Discord supporter role; "high-priority feature requests" as the top perk. One
subscription page (`/subscribe`) was fetched, and its statement that membership "unlocks a much larger
Battle Log" contradicts the docs, which say retention is identical for everyone (docs pages date
differently, so treat the subscribe-page line as stale or marketing). **[live]** + **[docs]**
Business analysis belongs to the other note.

## Differentiators vs table-stakes

**Table-stakes** (the swudb/swubase class of site already had or has these; Forge matches them):
card database with set/aspect/cost/trait filters; deck builder with leader/base/sideboard; deck
folders, tags, public links; Melee/JSON export; proxy printing; basic cost-curve metrics; collection
counts and TCGplayer prices; sign-in and public deck list.

**Looks like a real differentiator** (my judgement, **[inferred]**, ordered by how hard it is to copy):

1. **Battle Log with per-card stage win rates and replays.** Needs an extension, a game-state parser,
   deck-fingerprint matching, and a stats engine; couples Forge to Karabast. Not copyable for a game
   with no recorded simulator.
2. **Filter-text round trip and shareable filter URLs.** Cheap to build, high leverage, rare.
3. **Deck-aware collection**: Missing tags, limit-to-owned sealed-pool mode, collection-aware picklist,
   proxy printer and buy cart "missing only", playset rule per collection, reprints counted across
   sets. The cross-links between collection and deck are the product.
4. **Deck versioning with branches plus save-history-aware stats.** Heavy but turns decklists into
   histories.
5. **Migration tooling aimed at swudb users** (URL import from rivals, swudb collection import with a
   dry-run "Check file", "make it look like SWUDB" settings).
6. **Photo scanning** (paid, expensive per use): hard to build, but quota-gated, so a premium rather than
   a core feature.
7. **Free local "smart" queries** (alternatives, reprints, precon lookup, stat pairs) that feel like AI
   without a model call.
8. **Maybe Board, Draw Simulator, Tokens Needed strip, Uniqueness chart, Picklist**: small, cheap,
   and the kind of detail that earns "this site gets it" word of mouth.

**On the "shipped more features people wanted" claim**: the docs show a very high density of
feature-level polish (almost every rule is written down with an edge case), a roughly weekly update
cadence, a public suggestion pipeline for search, and a "priority feature requests" paid perk. That is
consistent with a feedback-driven shipper. It is not evidence about swudb's pace or either site's
usage. **UNVERIFIED** as a causal story.

## Ideas worth borrowing for Novastack: audited against the repo (2026-12-06)

The original ranking below was written without reading the code and was partly stale. This section
replaces it. Status is traced in code or specs (not run); `file:line` evidence lives with the audit
agents' reports, not here. Prod has real users, so every schema change needs an additive path.

**Already built, drop from the list**

- **Filters write into the search bar + shareable `?q=` URLs.** `src/lib/filters/query-edit.ts`
  (`withFacetEdit`), tested in `query-edit.spec.ts` and `e2e/grid.spec.ts`; also on `/collection`.
- **Maybe Board.** It is _Bookmarks_ (`decks.bookmarks`, `bookmarked:` query field, own endpoint,
  never in exports or history). The spec deliberately has no pile (`docs/spec/deckbuilder.md` §10.2),
  and `CONTEXT.md` says to avoid "maybeboard".
- **Deck history with diffs.** `deck_versions` is the history table (a row per save), shown at
  `/d/[code]?tab=history`, public with the deck. **Correction:** no new `deck_history` table is needed.
- **Deck Notes** exists as the Guide (`decks.guide`). **Idempotent deck "Add all"**, wantlist add and a
  Missing total with per-row marketplace links exist on the deck page's Collection tab.

**Worth doing, small (S, no migration)**

1. **History hygiene:** dedupe no-op saves and cap at 50 real changes in `saveDeckVersion`. Do it on
   write; never trim prod rows with a destructive migration.
2. **Share Image:** Copy Image button (`navigator.clipboard.write`) and remember layout/stats per
   device (localStorage, as `manage-pref.svelte.ts` does). Cross-device would need a prefs table (M).
3. **Red Missing tag on rows in the deck list itself** (today only in the Collection tab and editor
   summary). The data is already in `ownedOf`.
4. **Bulk "Set N copies of what's shown. Affects X printings"** confirm bar on `/collection`, reusing
   the query filter and `setMany`. Today the bulk is fixed at 1x on missing cards.
5. **Wantlist/Binder CSV (and print view) with a Need column.** This is the decision-safe form of
   "collection checklist for trading" (see blocked items).

**Worth doing, medium (M)** 6. **Grouping dropdown (type / cost / colour) shared by editor, deck page and tournament deck.** Grouping
is hardcoded by type in `grouping.ts`. Cookie, as `deck-cards-view` does; no schema change. 7. **Collection-aware picklist** (print view or text, ticks per copy, Need column). Proxy PDF is L; skip. 8. **Opt-in "limit to owned copies" build mode.** Needs a deliberate amendment to `deckbuilder.md` §10.1
("ownership is information, never a gate"). 9. **Similar cards block** on `/cards/[slug]` and `CardPane` (needs a similarity rule), plus a small
`reprint:` query field (S).

**Needs a decision before anyone builds it**

- **Version restore.** Cheap (re-save an old payload as a new row, no migration) but `deckbuilder.md`
  §10 lists it as out of scope.
- **Row-level mark for cards whose RAM Required exceeds the Legends' budget.** S, but the audit only
  confirmed the aggregated issue list renders, not a row badge; verify before scoping.
- **Type-breakdown chart** in `DeckStats.svelte` (S). A "uniqueness chart" doesn't map: limits are by
  copies.

**Blocked by documented decisions (don't build without reopening them)**

- **Collection share link / "include cards I don't own".** `CONTEXT.md` ~280-283: the Collection is
  always private; showing cards off is what a Binder is for.
- **Multiple collections and playset-per-collection.** `CONTEXT.md` ~269-283: one Collection per user,
  Missing is per Deck and card-level. L, plus a schema change.
- **Tags (on folders or decks).** The folders map decided against it (`.scratch/decklist-folders/
map.md`); nesting isn't even in the UI yet, so there is nothing to inherit down. **Correction:** not
  a "small follow-up", it is a new map (L; deck-only tags M).

**Skip**

- Pool fallback with a notice (3 of 153 cards are not tournament-legal; a miss is a typo).
- `2/4` stat pair (cards have no HP), "did you mean" (spec-deferred), account-synced settings (reverses
  the "device, not account" decision; cookies already serve prerendered pages), Draw Simulator (spec
  out of scope; sim and cyberdecktools cover it), branching version tree, aspect-penalty cost (RAM
  Required is a threshold, not a budget), Tokens Needed (unverified that the game has tokens).

**Open:** Battle Log feasibility depends on the Cyberpunk sim replay research
(`docs/research/cyberpunk-sim-replays.md`, in progress).

## Original ideas list (superseded; kept for the record)

Novastack already has collection, binders, wantlists, search syntax, meta, a banlist and a notation
section, so this skips what it has and favours leverage per line of code. The Cyberpunk TCG has no
Karabast equivalent, so the Battle Log pillar is out unless a play platform emerges.

1. **Filters write themselves into the search bar** (and share URLs carrying filters, not results). Pairs
   directly with the existing `/syntax` page and `docs/research/scryfall-syntax.md`; teaches the syntax
   for free. Low cost.
2. **Deck-aware collection cross-links**: Missing tags on a deck vs a chosen collection, "limit to owned
   copies" build mode, collection-aware picklist/proxy printing, shortfall-driven buy list. Highest
   value given collection and decks already exist. Check which of these `docs/research/collection-recon`
   already covers.
3. **Collection share link + CSV/PDF checklist with Need column and "include what I don't own"** for
   trading. Cheap if collections are already queryable.
4. **Idempotent bulk-add that states its effect in words** ("Set 3 copies of every ... Affects 59
   cards"). Pure copy; good fit for binders.
5. **Maybe Board** (deck-attached shortlist excluded from exports). Tiny schema, high delight.
6. **Deck history snapshots with diffs** (auto on save, deduped, capped at 50) before building branching
   versions. The snapshot half is cheap; the branching tree is probably not worth it for a small user
   base. Mind the "every schema change needs an additive prod path" rule (migrations are additive,
   `deck_history` is a new table).
7. **Share Image options remembered across decks and devices, Copy Image to clipboard, QR code**, which
   the deck-image-overhaul work may already be moving toward.
8. **Tags that can apply to folders and are inherited by the subtree.** Novastack shipped decklist
   folders; tags-on-folders is a small follow-up.
9. **Auto-fallback between pools with a visible notice** (Premier to Eternal when a name search
   misses). Equivalent for Novastack: fall back from a legal-only pool to all cards with a notice.
10. **Local "smart phrasings" before any AI**: alternatives-to-card, reprints-in-set, `2/4` stat pair.
    Deterministic, free, and they fit a 151-card pool.
11. **Aspect-penalty reading aid** is Star Wars specific, but the principle (show the cost of
    off-colour/off-faction picks in the row) maps to Cyberpunk TCG's own resource rules if any.
12. **Settings synced to the account** (card density, row art, grouping), and a **grouping dropdown shared
    by every deck view**.
13. **Weekly update email mirrored to a public `/blog`**, plus a docs site with `llms.txt` and `.md`
    twins; cheap trust-building and SEO. Optional.

Not worth borrowing: profiles-as-personas (5 per account), paid AI search, photo scanning (scale, cost
and Workers CPU limits per `MEMORY.md`), extension-based game recording.

## Open questions

- **Does swuforge actually lead swudb?** No usage data found. Candidate evidence to seek elsewhere:
  public-deck counts on both sites, Discord size, extension install count (Chrome Web Store page
  blocked behind a consent redirect), dated community posts.
- **When did each feature ship?** No changelog; weekly emails before 2026-09-04 and the Discord
  announcements channel (not public) are the likely record. Wayback returned no captures for
  `swuforge.com` or the docs host through the CDX endpoint (empty reply, not necessarily "none").
- **Relationship to Karabast**: privacy policy describes read-only access to the game's WebSocket frames
  and no partnership. "Connected Services" suggests Karabast can also push games. Unclear who built it.
- **How big is the active user base?** 495 public decks listed. A search snippet quoted 331 decks at an
  unknown earlier time, which implies growth but is undated and second-hand.
- **The Workshop, replay viewer and collection UI were not seen live.** Anything about animation,
  density or feel is from docs prose only.
- **Subscribe-page claim "a much larger Battle Log"** vs docs saying retention is the same for all
  tiers. Which is current?
- **Accessibility** beyond keyboard shortcuts: untested.

## Requests made

About 40 GETs over a few minutes, 1 second apart for scripted fetches: swuforge.com (home, `/llms.txt`,
`/docs/llms.txt`, `sitemap.xml`, `robots.txt`, `/blog` and its 3 posts, `/subscribe`, `/support`,
`/public-decks`, one card page, one public deck, `/privacy/karabast-extension`, plus 5 asset-path
probes), the docs host (`llms.txt` and 37 `.md` pages, teams pages used only for touch points), one
Wayback CDX probe set, one Chrome Web Store attempt (redirected to a consent page, not followed), two
web searches. Raw page copies are in `/tmp/swuf` (scratch, not in the repo).

## Sources

First-party:

- <https://swuforge.com/> (home), `/search`, `/public-decks`, `/subscribe`, `/support`, `/sitemap.xml`,
  `/robots.txt`
- <https://swuforge.com/blog/2026-09-04-deck-builder-preferences>
- <https://swuforge.com/blog/2026-09-18-search-tips>
- <https://swuforge.com/blog/2026-09-25-deck-placement>
- <https://swuforge.com/cards/sor/33>
- <https://swuforge.com/decks/cmwnmqa550e1k01pf3umbrwty>
- <https://swuforge.com/privacy/karabast-extension>
- Docs index: <https://swu-forge.gitbook.io/docs/llms.txt>
  - getting-started, cards-and-search/searching-cards (+ search-syntax, scryfall-syntax,
    suspended-cards, preview-cards), decks/building-deck-browse, decks/workshop, decks/managing-decks
    (+ tagging-decks, deck-versioning, deck-notes, deck-history, sym-linking-decks), decks/trilogies,
    collection/collection, battle-log/battle-log (+ battle-log-tab, match-tags, recording-scope,
    define-your-meta, bulk-delete-matches), teams/* (touch points only), account/profiles,
    account/settings (+ export-your-data), account/membership, more/blog, more/prompt-suggestions
    (all under `https://swu-forge.gitbook.io/docs/`, append `.md`)

Third-party leads (not relied on): one web search snippet quoting "331 decks" on the public-decks page.
