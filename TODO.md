- Combining Chips and Sliders makes things break

## Mobile: pages scroll sideways when they shouldn't

Seen on a phone: some pages need horizontal scrolling where nothing should overflow. Not yet
audited, so which routes and which elements are unknown. Sweep every route at 390px (and 360px) with
Playwright, find what is wider than the viewport (`document.documentElement.scrollWidth >
innerWidth`), and fix the cause rather than clipping with `overflow-x: hidden` on the body. Likeliest
suspects are fixed-width panels, wide tables and rows, and long unbroken strings (deck and card names,
share codes). Related, and separate: the Binder spread below, and the deckbuilder's mobile layout
(`docs/spec/deckbuilder.md`, open question 4).

## Binders on a phone: a spread is the wrong shape for 390px

A shared Binder now fits the screen from `sm` up — the spread takes its aspect ratio from its own
card grid and the browser sizes it against the height available
(`/collection/binders/[id]/+page.svelte`). Below `sm` none of that applies, and the result is the
one left standing: six Pockets across a 390px viewport is ~45px per card, filling the top third of
the screen with the rest empty. Fitting won't help — it's already the full width.

The only real fix is to stop showing two Pages at once on a phone, which contradicts the page's own
stated invariant ("two Pages at a time, always, because that is what a binder is"). So it's a
deliberate open question, not an oversight:

- **One Page at a time below `sm`?** Doubles the card size immediately. Costs the spread metaphor
  and needs the turn animation to mean something different — a leaf swinging about a spine it no
  longer has.
- **Or keep the spread and let it be small**, on the grounds that a phone is not where you show
  someone a binder.

Whichever wins, the page strip's arrows are already the primary control at that width (the flanking
arrows are `hidden sm:flex`), so navigation doesn't block the decision.

## Card click: zoom-in detail overlay — built on `/collection`, not elsewhere

`CardDetailOverlay.svelte` does this on `/collection`: the card flies from the tile it was clicked
in, details land beside it, other printings switch in place, and copies and wanting are managed
from there. Recon on the interaction it was modelled on is in
`docs/research/collection-recon/cyberdecktools-card-detail.md`, including the measured timings.

Settled while building it, so it doesn't need re-deciding:

- **An overlay, not a route.** A route would have re-run the layout's session check and this page's
  wantlist queries to show a card the browser already had — and lost the grid's scroll position,
  which is the whole point on a 332-tile checklist. Deep links come from `?card=<printingId>`
  pushed shallowly, so Back closes and a link still opens the right card.
- **The FLIP is a `transform`**, not animated `width`/`height`/`left`/`top` (which is what
  cyberdecktools does, and is layout on every frame for the same movement).
- **The tile's art is a `<button>`.** It was inert before; the stepper and want button sit above it
  as siblings, so their clicks never reach it.

Remaining surfaces, none of them done:

- `/cards` — a tile click selects into `CardPane`; a second click follows the link. Deciding
  whether the overlay replaces that pane, or only exists on narrow screens where the pane is
  hidden, is the open question.
- `/sets/[id]` — `CardTile` is a real `<a href>` to `/cards/[slug]`. An overlay must not break
  middle-click, open-in-new-tab, or keyboard activation, which is exactly why it's a link today.
- `/collection/binders/[id]` — a filled Pocket is a drag handle with a clear button; clicking the
  art does nothing, and whatever lands there must not eat the drag gesture.

## Prices: launch day, 2026-11-06

English retail goes on sale on both marketplaces, and the price join needs a human look afterwards.
Retail is already mapped, with no price, so it should light up by itself — but check:

- **Cardmarket has no retail expansion yet** (0 cards), so `CARDMARKET_EXPANSIONS` has none for it.
  Add them once they exist; until then a retail printing has no Cardmarket quote at all.
- **Read the Daily prices run's log** (or run `pnpm prices` yourself) **and its report.** TCGplayer retail numbers that don't join today
  (`005a`/`005b` against its `005`, the high numbers 143–167, `EOR01`/`NCB01` entries that aren't
  listed yet) may start to. `tcgplayer-beta-complete` guards beta only, so a retail gap will not
  fail a run — only the report shows it.
- **There is still no French run** on either marketplace; don't borrow the English price.
- Optional, and the owner's to do: apply to TCGplayer's Impact affiliate programme so the buy
  links earn something (`docs/research/prices.md` §2.2).

## Notation: launch checklist

**Retiring (2026-12-16).** Hidden from the nav; pages still live and in the sitemap.

- [ ] **Discuss the retirement properly.** Decide what "retire" means: leave the pages up
      unlinked, `noindex` them, drop them from the sitemap (`NOTATION_LAUNCHED`), or 301 `/notation/*`
      elsewhere — and what happens to the launch items below (audit sign-off, print tests,
      `novanotation.net` redirect, archiving the old repo). Maybe delete the section and
      `docs/spec/notation.md`.

Folded in from the sibling `novanotation` repo. `/notation`, `/notation/reference`,
`/notation/scoresheet` (with `/notation/scoresheet/full-page`) and `/notation/check` are live, no longer linked from the nav, indexable and in the
sitemap (`NOTATION_LAUNCHED` in `src/lib/notation/launch.ts` is `true`). Decisions:
`docs/spec/notation.md`.

- [ ] **Read the audit once more and sign it off.** Every game rule cites the CR (as of 2026-10-28),
      overtime and one-roll-in-a-turn are enforced, swap is `A<>B'`, the soft cap is a convention and
      Reactions are reserved. Re-check the section numbers if the CR has been revised since — see
      `docs/research/notation-cr-audit.md`.
- [ ] **Print the full-page scoresheet** on Letter and A4 and try it at a real event; only then think about a
      pinned PDF. Set the print dialog to no headers/footers, 100% scale.
- [ ] **Print the notepad sheet** (`/notation/scoresheet`) on A5 and half-letter, and scan the
      QR code off the paper. The type is small (key 2.2 mm); check it on a mono printer.
- [x] **Nav:** `Notation` was a top-level link and `Sets` sits under a `Cards` dropdown. Link removed 2026-12-16.
- [x] **Launch:** `NOTATION_LAUNCHED = true` — `noindex` is gone and the four pages are in the sitemap.
- [ ] **Redirect `novanotation.net` → `https://novastack.gg/notation`** (301, Cloudflare redirect rule),
      then archive the old repo with a README pointer here.

## Most Wanted follow-ups

Built 2026-12-04 and empty until WeirdCo lists a card. Not yet done:

- [ ] **A `heat:` query key**, so "show me every 2★ card" works. `banned:` and `legal:` already respect bans.
- [ ] **A Heat badge on grid tiles and the card pane**, not only the detail page and `/banlist`.
- [ ] **Flag Melee-ingested decks that were illegal when played.** A deck is judged against the day it
      was played, not today; needs the list's history, which the log already keeps.
- [ ] **A meta boundary per Change** (`docs/spec/tournaments.md`, "Which metas?") once the first one lands.
- [ ] **Settle the effective time and zone** with WeirdCo's wording (UTC midnight is assumed — spec §4).

## Ideas — not started

From a scan of the other Cyberpunk TCG sites and of Magic/sibling-TCG deck sites (2026-10-07).
Context worth keeping: the sim and cyberdecktools already cover prices, ranked play, tournaments,
Draw Starting Hand / Draw %, and a Dice Play companion, so head-on parity with those is not the
play. Melee is the official organized-play platform and does **no validation** for Cyberpunk lists.

- **Format-aware legality (Standard / Wild / Pre-Release)** — premature. It assumed set rotation, and
  WeirdCo's legality post (2026-12-04) says rotation is not before 2030 and a non-rotating format will
  stay. The near-term model is one format plus Night City's Most Wanted, which is built
  (`docs/runbooks/most-wanted.md`). Revisit when a rotation is announced; it still needs a curated
  table, since the API exposes no cycle data (`CONTEXT.md`, "Cycle").
- **Matchups / Trends: which decks are drawn** — held off 2026-12-11. Today both pick the most-played
  groups (`MATRIX_SIZE` 10 in `meta.ts`, `TOP` 8 in `trend.ts`). Ideas, none built:
  - **Pick by tier** (power, the tier list's Wilson bound) instead of share. On the local data it drops YYY
    and BBR (D tier) and adds GGY (A tier, 2% share), which share never shows. Costs: popular-but-weak decks
    you will meet vanish; a deck needs 5 decks and 100 matches to have a power, so thin periods must fill
    from share; power leans toward big samples anyway. Matchups only: on Trends it would hide small decks'
    share lines and leave gaps in win rate (a point needs 30 matches that week).
  - **Let the reader choose** (`?pick=` in the address, a × on each column or key entry, a searchable
    picker, presets "Most played" / "Best performing", which makes a share-vs-tier toggle unnecessary).
    Selection lives in two places that must agree: the `top` list bounding `getMatchups` in
    `tournament-stats.ts` and `matrixLines` in `buildMeta`. Trends already receives every group's rows, so
    `buildTrend` only needs a key list. Watch: sort and cap the keys (cache fragmentation, query size),
    clear the pick when `by` changes, keep `?pick=` `noindex` (`metaNoindex`), key Legends colours by trio so
    removing a line does not recolour the rest, and a phone fits about 10 columns (360px is tight).
    Legends trios outside the top `LINE_LIMIT` (100) are never sent, so cannot be added.
  - Open: URL only or a cookie too (as `tournaments-nav` is)? One selection for both pages or two?
  - Known, separate: the Trends chart is a fixed 880-wide SVG, so on a phone its text is tiny.
- **Tournament-readiness check** for a Melee submission (Night City's Most Wanted is now the main thing it would check), plus a printable decklist form (SWUDB has a
  "Tournament Deck Form"). Client-side and deterministic; builds on the Melee export.
- **Deck compare / diff.** Two decks side by side: in A only, in B only, a similarity score. The
  version-diff logic already exists (`#lib/decks/version-diff.ts`).
- **Sample hand with odds** ("card X by turn N"). Small, but the sim has the basics, so low
  differentiation on its own.
- **Function tags** (removal, draw, …) searchable in the query language and shown as deck
  composition. About 150 cards, so hand-curating is tractable.
- **Community meta layer** — "played in X% of public decks with this Legend", average lists. Needs
  deck volume first; show the sample size and hide anything under about five decks. A cron
  precomputes it into a table.
- **Discord bot** (`/card`, `/deck <link>`) on a Workers HTTP interactions endpoint, reusing the
  query engine and the Discord login. Slash commands only: inline `[[card]]` lookups need a
  persistent gateway connection, which fits Workers badly.
- **Teams / co-owned decks**, as Piltover Archive has. Only worth it with a user base.
- **Per-deck link-preview (OG) image.** Prototyped as a third deck-image design and set aside: a
  Legends-only banner — three full-height Legend art strips fading into a dark panel carrying the
  title, color pips, type counts and (at full size) a cost curve. Needs a re-layout to 1200×630,
  and it must be **server-rendered** at a stable URL, which reverses `docs/spec/deckbuilder.md`
  §6's rejection of `satori` + `resvg-wasm`. It is lighter than the old composite (3 images, no
  card grid), but it needs Workers **Paid** ($5/mo) and a spike first, measuring: CPU per render,
  Worker bundle size with resvg-wasm, and whether the mirrored WebP art decodes (satori/resvg may
  not, which would add a WebP→PNG step). Cache the PNG by deck version; Discord fetches once. The
  alternative is composing it in the owner's browser and uploading to R2 on save: one renderer
  instead of two, but a write path, an R2 binding, and staleness. Today `/d/[code]` ships no
  `image` at all (see the comment above `<Meta>`).

Ruled out for now: a ranked/tournament platform or sim (Melee and the sim own those), and scanning
and mobile apps.

## Imports — what was not verified

- The "Import it" hint on an empty `/collection`, and printing choices surviving a deck import,
  were never seen in a browser (the dev user owns cards, and lacks `choose-printing`).
- The official-builder and Melee text formats were read out of their sites' code, not from live
  exports; the `A027` / `MS01-131A` code form is untested.
- No e2e for either import, or for prices: the suite has no signed-in flow.

## Housekeeping

- The README body still describes the project as it was at stage 1 ("133 card pages", …).
- `pnpm lint` fails on `main` with 10 Prettier warnings in files unrelated to recent work.
