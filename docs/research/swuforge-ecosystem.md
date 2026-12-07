# Research: swuforge.com, its history against swudb, tech/data surface, and business model

Gathered **2026-12-06**. Scope: history vs swudb, tech/data/API, business/community. UI feature inventory and
teams are covered elsewhere. Tags: **[observed]** seen on a first-party page or registry, **[inferred]** my
reading, **UNVERIFIED** not reachable from primary sources. Third-party and community material is marked
**[lead]** and is never the sole basis for a claim. Only normal page loads were made (a handful of requests per
host, no logins, no forms). `https://swuforge.com/llms.txt` and `/docs/llms.txt` both 404; swudb.com/llms.txt
404s too. The docs live on GitBook, which does publish one:
`https://swu-forge.gitbook.io/docs/llms.txt` (used below).

## Summary

- **The takeover claim is not supported by primary sources.** swuforge.com is a young site (domain registered
  2026-03-06; first dated blog post 2026-09-04). swudb.com is still actively maintained as of today (front page
  carries Icons 2027 Edition previews). I found no maintainer statement, migration notice or traffic data that
  shows swuforge replacing swudb. What I can show is narrower: swuforge targets swudb refugees/users (imports
  swudb decks and collections, has a "make SWU Forge look like SWUDB" guide) and explicitly succeeds KaraBuddy.
- **They are different products with partial overlap.** swudb = card database + deck builder + market prices,
  one-person, ad-free, Patreon-funded. swuforge = deck builder + collection + Karabast game recorder/replays +
  teams, subscription-funded. swuforge's differentiator is the Battle Log (Karabast game capture), which swudb
  has nothing like.
- **Naming trap:** "swudb" is at least three different sites (swudb.com, swu-db.com, sw-unlimited-db.com). See
  below. Any "swudb stagnated" folklore may be about a different one.
- **No public API, no open source, no tournament ingestion** on the swuforge side. Docs say nothing about card
  data provenance. Prices are TCGplayer.
- **Monetization:** free tier + Stripe subscriptions ($20/yr to $10/mo) + Ko-fi donations; explicitly no ads.
  Operator is anonymous ("run from the United States"). Unaffiliated with FFG/Disney; no publisher relationship
  stated.

## Which "swudb"?

| Site                        | What                                                                                                                                                                                                                  | Source                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| swudb.com                   | The big one. Solo dev "Parker" (nerdparker). Cards, decks, markets, Discord bot. Registered 2023-05-24.                                                                                                               | footer/FAQ at `https://swudb.com/docs/faq`; RDAP `https://rdap.org/domain/swudb.com` **[observed]** |
| swu-db.com / api.swu-db.com | Separate community card DB with a public search API; code at `https://github.com/kwilson47/swudb-repo` (AWS; README documents `/cards/search` and `/cards/{set}/{card}`). Not clearly the same operator as swudb.com. | repo README **[observed]**; operator relationship **UNVERIFIED** (site page names no operator)      |
| sw-unlimited-db.com         | Older Umbraco-based DB; swuforge collection import accepts its export.                                                                                                                                                | `https://swu-forge.gitbook.io/docs/collection/collection.md` **[observed]**                         |

swuforge's docs treat "SWUDB" (deck URLs `swudb.com/deck/...`) and "sw-unlimited-db" as separate sources, so
they mean swudb.com.

## Timeline: swudb vs swuforge

| Date                       | Event                                                                                                                                         | Source                                                                                             |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 2023-05-24                 | swudb.com domain registered                                                                                                                   | RDAP `https://rdap.org/domain/swudb.com` [observed]                                                |
| Summer 2023                | Parker says he started swudb "as a little toy experiment" (HTMX, minimal JS)                                                                  | Patreon/search summary [lead, snippet only; not read directly]                                     |
| 2023-12-05                 | Parker launches the Force Unlimited podcast ("November was a slow month for swudb")                                                           | `https://twitter.com/NerdParkerPDX/status/1732052750677287172` [lead via search snippet]           |
| 2024-03-08                 | swudb ToS last modified                                                                                                                       | `https://swudb.com/docs/tos` [observed]                                                            |
| 2025-08-19                 | swudb Patreon release: collection improvements, official errata, grouping by Cards/Variants/Printings; started coding in-site Patreon support | `https://www.patreon.com/SWUDB/posts/release-errata-136808931` [search summary; page 403 to fetch] |
| 2025-10-11                 | swudb Patreon release "Quality of Life": market page, tokens in picklists, compact decks; Deck Folders announced as next supporter feature    | `https://www.patreon.com/cw/SWUDB` (title/date observed), content via search summary [lead]        |
| 2026-03-06                 | swuforge.com domain registered                                                                                                                | RDAP `https://rdap.org/domain/swuforge.com` [observed]                                             |
| 2026-08-06                 | Earliest deck-ID timestamp in a small sample of public decks (cuid decode)                                                                    | decks in search results [inferred; sample of 5, not a launch date]                                 |
| 2026-09-04 / 09-18 / 09-25 | Only three blog posts: deck builder preferences, search tips (incl. SWUDB-style layout), team folders/sym links                               | `https://swuforge.com/blog` [observed]                                                             |
| 2026-10-26                 | swuforge privacy policy last updated                                                                                                          | `https://swuforge.com/privacy` [observed]                                                          |
| ~2026-10                   | KaraBuddy page says SWU Forge is the successor; KaraBuddy runs until Legacy of Skywalker (2027); teams can migrate, replays/stats cannot      | `https://karabuddy.app/swu-forge` [observed; "~62 days old" per search metadata]                   |
| 2026-12-06                 | swudb front page links Icons 2027 Edition previews, Homeworlds weekly-play, 2026 judge/gift box promos; swudb still shipping                  | `https://swudb.com/` [observed]                                                                    |

No launch announcement, changelog entry or maintainer post for swuforge's public launch was found. Sitemap
lists ~498 URLs (mostly public decks), `https://swuforge.com/sitemap.xml` [observed].

### Evidence on the claim "swuforge took over because it shipped what people wanted while swudb stagnated"

- **Against "stagnated":** swudb is current through Dec 2026 (new sets/promos previewed), shipped Patreon
  releases through at least Oct 2025, and gets pricing/market work. [observed] I could not find any swudb Patreon
  post dated 2026 (Patreon is mostly 403 to fetch and the public page shows only the Oct 2025 post), so the
  2026 feature cadence is **UNVERIFIED**; the site's content freshness is the only 2026 signal.
- **Against "took over":** swuforge is ~9 months old by domain age; swudb has a 3.5-year head start. No
  traffic, user-count or ranking data from any primary source. The only community mention is a stale list
  (SWU Competitive Hub) that lists SWUDB, SWU BASE, swumeta, SWU Meta Stats and SWU Forge side by side
  `https://www.swu-competitivehub.com/community-links/` [lead; page about 622 days old per search metadata, so
  unreliable as a current signal].
- **For "swuforge ships things swudb doesn't":** true on features: Battle Log/replays, teams, deck versioning,
  deck history, notes, "maybe board", trilogy support, card scanning from photo, plain language search
  (Anthropic-backed per privacy policy). swudb has none of these in what I could see. But that is a
  different-niche claim, not a displacement claim. Another agent covers the feature inventory.
- **Where there is real displacement evidence:** KaraBuddy (explicit successor statement). Not swudb.
- **Maintainer statements on swudb vs swuforge:** none found on either side. swuforge docs mention SWUDB only as
  an import source and a UI-style tip.
- Likely truth **[inferred]**: swuforge is a competitor that wins players who want game tracking/teams, and it
  courts swudb users, but swudb remains the reference DB. "Took over" is at best an unverified community
  impression.

## Tech, data and API

**Stack [observed from normal page-load headers/markup]:**

- SvelteKit app (`x-sveltekit-page: true`, `/_app/immutable/...` assets), Auth.js session cookie
  (`__Secure-authjs.callback-url`), Google and Discord sign-in. Hosted on **Railway** (`x-railway-request-id`,
  `x-railway-edge`) behind **Cloudflare** (CDN, file storage, security per the privacy policy). App database on
  Railway. Error reports via Sentry, email via Resend, payments Stripe, plain-language search and photo scanning
  via Anthropic. Source: `https://swuforge.com/` headers, `https://swuforge.com/privacy`.
- Docs on GitBook (`https://swu-forge.gitbook.io/docs`), which exposes llms.txt, per-page `.md` and an MCP server.
- Closed source: no GitHub org/repo found by search (a negative search result, not proof).

**Public API:** none documented. Terms s.13 prohibit bulk scraping/extraction without permission and reselling
card data or prices; the terms never mention an API. No OpenAPI found. (`https://swuforge.com/terms`) robots.txt
is allow-all with a sitemap. **UNVERIFIED:** whether private endpoints exist for the extension (it clearly has
upload endpoints; not probed, per scope).

**Card data source / cadence:** Not stated anywhere I could read (docs, privacy, terms). Observable behaviour:
unreleased sets appear as "Preview" cards during spoiler season
(`https://swu-forge.gitbook.io/docs/cards-and-search/searching-cards/preview-cards.md`); cards suspended from
Organized Play are stamped per format, listed by hand in docs (`.../suspended-cards.md`), so there is a
human-maintained layer. Provenance (official FFG DB vs. swu-db vs. own scrape) **UNVERIFIED**. Prices: TCGplayer
(terms s.8, privacy).

**swudb data surface [observed]:** prices from "affiliates", cached with freshness colouring (green <2h, orange
2-4h, red >4h) (`https://swudb.com/docs/faq`); no documented deck API, and robots.txt disallows `/api/`
(`https://swudb.com/robots.txt`); card errata pulled from the official site (Patreon post, search summary
[lead]). Not open source that I could find. The open community API is swu-db.com (separate).

**Tournament data:** swuforge does **not** ingest tournaments. "Meta" is user-defined from your own Battle Log
games or a hand-picked leader/base list (`.../battle-log/battle-log/define-your-meta.md`). Melee.gg is only a
deck-URL import source. This is a gap relative to swubase (see `docs/research/swubase-surfaces.md`).

**Import/export [observed, `https://swu-forge.gitbook.io/docs/decks/managing-decks.md`]:**

- Deck import: `.json` file (SWUDB or SWU Forge format), `.txt` (Melee text), pasted JSON/Melee text, or URL
  from swuforge, swudb.com (`/deck/...`), swubase.com (`/decks/...`), melee.gg (`/Decklist/View/...`). Format
  auto-set (Eternal if any non-rotation card, else Premier). Unmatched cards produce warnings. SWUBase imports
  keep the maybe board.
- Deck export: JSON, Melee TXT, and a "picklist" (tick-off checklist, sorted by cost/type/aspect/set, collection
  aware). Twin Suns decks carry both leaders. Karabast hand-off via share link import.
- Collection import: swudb "collection.csv" (Collection > Bulk Actions) or human-readable export, and
  sw-unlimited-db export; auto-detected; "Check file" dry run; replace vs merge; printing-level mapping of promo
  oddities (`.../collection/collection.md`). Export: CSV/PDF with chosen columns.
- Data export: Games, Matches, Decks, Deck cards as CSV or JSON (`.../account/settings/export-your-data.md`).
- Exact JSON schemas are not documented. So **swudb is a first-class import source** and the swudb JSON shape is
  the de-facto interchange format.

**Battle Log capture:** "Kara Tracker" browser extension (documented as Chrome) records Karabast
(karabast.net) game-state snapshots; privacy policy also lists Petranaki as a linked platform. A direct
Karabast account link to replace the extension is "planned" (KaraBuddy page). Limits: 500 games per deck
rolling, hard cap 750. (`https://swu-forge.gitbook.io/docs/battle-log/battle-log.md`,
`https://karabuddy.app/swu-forge`)

## Business and community

- **Monetization [observed]:** Free forever tier (browse, build/save decks, collection, Battle Log). Paid: Foundry
  Apprentice $20/yr (plain-language search), Foundry Smith $5/mo or $50/yr (photo scanning, previews, beta,
  Discord role), Forge Master $10/mo or $100/yr (priority feature requests, recognition); 7-day trial; Stripe;
  non-refundable; also joinable via Ko-fi. Two pages disagree slightly: `/subscribe` lists Smith/Master/Annual,
  docs list four tiers. Ko-fi donate link in the nav. **No ads, no ad trackers**
  (`https://swuforge.com/subscribe`, `https://swu-forge.gitbook.io/docs/account/membership.md`,
  `https://swuforge.com/privacy`). Pricing may differ from what the free tier's feature set implies because
  gating is on AI features (variable cost), **[inferred]**.
- **swudb [observed/lead]:** no ads, no monetization of traffic; Patreon from US$2/mo pays for servers
  (`https://www.patreon.com/SWUDB/about` via search summary; the fetched about line only says "premier
  unhyphenated Star Wars Unlimited Database, offering as much SWU data as I can"). Affiliate price links
  (footer). Perks: Discord bot priority, early features (deck folders). Member count (~850) is a stale search
  snippet, **UNVERIFIED**.
- **Governance:** swuforge: anonymous operator, "SWU Forge and its creators", US-run; contact via support form
  and Discord; feature requests prioritised by tier ("high-priority feature requests" for Forge Master). swudb:
  named solo maintainer, contact `support@swudb.com`, Discord `nerd.parker`, Bluesky `@nerdparker.com`.
- **Community:** swuforge Discord `https://discord.gg/4zqR5g9dvt` (not joined). KaraBuddy maintainers invite
  feedback via either Discord and are migrating teams. swudb: Patreon, a Discord bot (A.C.K.B.A.R.), podcast
  (The Force Unlimited).
- **Contribution model:** no open-source contributions on either site; swuforge is feedback-driven (Discord,
  support form).
- **Publisher relationship:** both disclaim affiliation (swuforge: not affiliated with Disney or Fantasy Flight
  Games; swudb: not endorsed by FFG or LFL). Asmodee is never named by either. Karabast itself is fan-made and
  non-commercial and says it won't add automated tournaments/rankings
  (`https://karabast.net/Terms`, via search summary [lead]). I found no FFG/Asmodee fan-tool policy text.

## Implications for novastack

- swudb-style JSON and Melee TXT are the interchange formats SWU sites accept. For Cyberpunk, a documented
  export in an existing community format (netdeck.gg shape, per `docs/netdeck-api-notes.md`) plus a plain-text
  list is the equivalent; importing from rival sites by URL was a deliberate swuforge growth lever.
- Collection CSV import from the incumbent (swudb "Check file" dry-run, replace-vs-merge, per-row problem list)
  is a good template and matches the choom.gg import already shipped.
- Differentiator pattern: a niche feature the incumbent lacks (game recording), not a clone, is what makes
  a challenger viable. Tournament/meta ingestion is the lane swuforge leaves open and novastack already
  occupies.
- Subscription gating on AI-cost features while keeping core free and ad-free is their model; novastack has no
  such costly feature today, so nothing to copy yet.
- Don't repeat the "swudb stagnated" line without the caveat above, and watch the three-way "swudb" naming
  when citing sources.

## Open questions

- When did swuforge launch publicly, and who runs it? (No launch post, no named operator.)
- Where does swuforge's card data come from and how fast does it update? No statement.
- Is there any traffic evidence for swuforge vs swudb (SimilarWeb, Discord sizes, Reddit)? None from primary
  sources. A Reddit/Discord search by hand would be the next step.
- swudb 2026 release cadence: Patreon is login/403-gated; the posts list there beyond Oct 2025 is unverified.
- Is swu-db.com (kwilson47) the same operator as swudb.com? Unknown; likely not.
- Does swuforge have an undocumented API the extension uses (Karabast account link planned)? Not probed.
- swuforge's pricing: `/subscribe` and docs list different tiers; which is current?

## Sources

- https://swuforge.com/ (headers, nav, footer), /subscribe, /support, /terms, /privacy, /blog, /sitemap.xml, /robots.txt
- https://swu-forge.gitbook.io/docs/llms.txt and pages: getting-started, decks/managing-decks, decks/workshop,
  collection/collection, battle-log/battle-log, battle-log/battle-log/define-your-meta, account/membership,
  account/settings/export-your-data, cards-and-search/searching-cards/{preview-cards,suspended-cards}
- https://swuforge.com/blog/2026-09-18-search-tips (summary only; SWUDB layout tip)
- https://karabuddy.app/swu-forge
- https://swudb.com/ , /docs/faq, /docs/tos, /ackbar, /robots.txt
- https://www.patreon.com/SWUDB/about, https://www.patreon.com/cw/SWUDB (post bodies 403; content via search summary)
- https://rdap.org/domain/swuforge.com, https://rdap.org/domain/swudb.com
- https://github.com/kwilson47/swudb-repo (swu-db.com API)
- Leads: https://www.swu-competitivehub.com/community-links/, https://twitter.com/NerdParkerPDX/status/1732052750677287172,
  https://karabast.net/Terms, https://boardgamegeek.com/thread/3137573/swudb-deck-builder (403, not read)
