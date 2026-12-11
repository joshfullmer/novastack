# novastack

An unofficial, art-forward card database for the Cyberpunk TCG, built from card data on
`api.netdeck.gg`: browse and filter every card, build and share decks, and track a collection —
binders, wantlists, a collecting goal, and what a deck is missing. Decks and collections import
and export (official-builder, Melee and JSON text; CSV).

**Unofficial fan project. Not associated with or endorsed by the publisher.** Card names, art and
rules text belong to their respective owners.

SvelteKit 3 · Svelte 5 (runes) · TypeScript · Tailwind v4 · Valibot · Cloudflare Workers with D1
(accounts, decks, collections). The card database prerenders; the account-backed routes do not.

---

## Quickstart

```sh
pnpm install
pnpm dev
```

The build never touches the network — it reads a committed snapshot. You only need `pnpm ingest`
when refreshing the data.

| script              | does                                                                                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------- |
| `pnpm dev`          | dev server                                                                                               |
| `pnpm build`        | build + prerender every route (133 card pages, `/cards`, `/`)                                            |
| `pnpm preview`      | serve the production build                                                                               |
| `pnpm check`        | `svelte-check` over `src`, `scripts` and `e2e`                                                           |
| `pnpm lint`         | Prettier + ESLint                                                                                        |
| `pnpm test:unit`    | Vitest — the pure core, plus assertions against the committed snapshot                                   |
| `pnpm test:e2e`     | Playwright against a built app, desktop and mobile                                                       |
| `pnpm test`         | both                                                                                                     |
| `pnpm ingest`       | refetch the source API, mirror images, rewrite the snapshot                                              |
| `pnpm ingest:data`  | same, skipping images (reuses mirrored ThumbHashes)                                                      |
| `pnpm ingest:check` | report what a refresh _would_ change, and write nothing                                                  |
| `pnpm prices`       | refetch TCGplayer + Cardmarket prices, rewrite `static/prices.json`                                      |
| `pnpm prices:check` | report what a price refresh _would_ change, and write nothing                                            |
| `pnpm melee:links`  | rule on a disputed Melee username (`disputes`, `dismiss`, `release`, `give`)                             |
| `pnpm melee:events` | how far the Melee ingest is behind: the event catalog against what is held, waiting, skipped and missing |
| `pnpm seed:teams`   | mock Teams data in the **local** database (`--me <you>`, `--clear`)                                      |

---

## How it fits together

```
scripts/ingest.ts            the only thing that touches the network
  ├─ lib/netdeck.ts          slug enumeration + detail fetch (the list endpoint strips printings)
  ├─ lib/images.ts           mirror → 3 derivative tiers → ThumbHash
  └─ lib/stable-json.ts      sorted keys, tab indent: drift must read as a reviewable diff

src/lib/cards/
  vocabulary.ts              closed value sets (Color, Card Type, Keyword, Rarity)
  sets.ts                    the curated Set Identifier map — the API does not expose it
  schema.ts                  the two Valibot schemas: the API's shape, and ours
  rules-text.ts              five markup systems → structured segments (pure)
  normalize.ts               API shape → our model (pure)
  derive.ts                  color/type order, RAM per Legend, set counts (pure)
  assertions.ts              the checks that fail the build (pure)
  dataset.ts                 the runtime view: search haystack, lookups, facet domains
  cards.json                 generated, committed — 277 KB / 41 KB gzipped
  landing.json               generated, committed — stats + 7 hero cards, 1.7 KB
  index.ts                   parses the snapshot once, at module scope

src/lib/filters/
  predicate.ts               the predicate tree + evaluate() → Match[] (pure)
  budget.ts                  the colored RAM budget: admits(budget, card) (pure)
  sort.ts                    comparators, nulls always last (pure)
  state.ts                   URL ⇄ FilterState ⇄ predicate tree
  shallow.ts                 reading the URL under shallow routing — read its doc comment
```

Most of the risk sits in pure functions, which is deliberate: `evaluate`, `admits`, the sort
comparators, the rules-text segmenter and every ingest assertion are testable without a browser.

---

## Things that will bite

- **A null is a distinct bucket and never zero.** `power: 0` is real on 9 cards; `power: null`
  means the stat does not apply, as it does on all 27 Programs. No bound ever admits null — each
  numeric control carries an explicit `— N` toggle for the null bucket.
- **RAM means two opposite things.** A Legend _provides_ RAM; everything else _requires_ it. The
  source API uses one field for both, so the model splits it into `ramProvided`/`ramRequired`.
- **Never read the card-level `rarity` / `artist` / `set` / `print_number`.** They are copies of
  one printing, and one card in four has a printing that contradicts them. Ingest discards them.
  See `docs/adr/0002-discard-the-flattened-printing-fields.md`.
- **`page.url` does not update under shallow routing.** Read `currentUrl()` from
  `#lib/filters/shallow.js` instead. This one shipped as a bug first.
- **Prerendered pages cannot read a query string.** `/cards` prerenders unfiltered and narrows on
  hydration; that is the trade, not a defect.
- **Never set `run_worker_first`**, and never route assets through the Workers Caching API. Both
  make asset requests billable, and asset requests are the only traffic this site has at volume.

---

## Refreshing the data

Three ways in, depending on whether you want to _look_ or to _act_.

### Check for updates without changing anything

```sh
pnpm ingest:check
```

Fetches every card, runs every assertion, normalizes, and reports what **would** change — then
writes nothing. It implies `--skip-images`, because downloading 47 MB of art to answer "is there
anything new?" is the wrong shape of question.

```
! card data has changed:
  new cards: 1 — mantis-blades
  changed cards: 1 — v-streetkid
  new printings: 6 — MS01-WNC-025, MS01-WNC-β025, …
  counts: 132 → 133 cards, 383 → 389 printings
```

Exit codes are the interface, so a caller can branch on them:

| code | meaning                                                  |
| ---- | -------------------------------------------------------- |
| `0`  | the committed snapshot is current                        |
| `1`  | the snapshot would move — a normal answer, not a failure |
| `2`  | an assertion was violated, or the run could not complete |

The `1` / `2` split matters. "There is new data" and "the source API broke our assumptions" are
different events, and a caller that conflates them treats a violated assertion as a routine
update.

Cards are compared on their whole serialised form, so a reworded rules text or a re-rendered art
URL counts, not just a new slug. ThumbHashes come from the committed snapshot wherever a printing
already exists — otherwise a stale local `mirror/` would report changes that are not there.

### Apply an update

```sh
pnpm ingest        # full: data + art + derivatives + ThumbHashes
pnpm ingest:data   # data only, reusing the mirrored art
```

`pnpm ingest` fetches every card from the detail endpoint, asserts every assumption this project
makes about the source API, mirrors any changed art, and rewrites the snapshot. Only art whose
`source_image_url` moved is re-fetched, so a data-only change is quick.

A violated assertion **fails the run**. The source API is undocumented and has been observed
changing within hours, so a failure means a decision needs revisiting, not that a check needs
relaxing.

`generatedAt` records when the data last _changed_, not when ingest last ran, so a no-op run
leaves the snapshot byte-identical and produces no diff.

### Let it happen on a schedule

The **Daily ingest** workflow runs every day, and it **checks before it acts**: if
`ingest:check` reports nothing new, the run stops there in seconds. Only when data has actually
moved does it run the full ingest, verify it, and open a PR.

That gate earns its keep because `mirror/` is gitignored, so a fresh runner has neither the
originals nor the manifest that let ingest skip unchanged art. Without it, every day would
re-download 47 MB and re-encode all 1,167 derivatives to produce, usually, no change at all —
and any difference in `sharp`'s output bytes would land as 1,167 changed binary files in a pull
request that changed nothing. When the gate does open, `mirror/` is restored from the Actions
cache so only art whose `source_image_url` actually moved is re-fetched.

It also has `workflow_dispatch` — run it by hand from the Actions tab when you want the update
applied _and_ raised as a PR rather than committed straight to your working tree.

### Refreshing prices

```sh
pnpm prices:check   # exit 0 current · 1 would change · 2 invariant violated
pnpm prices         # writes static/prices.json
```

Prices come from TCGplayer (market, USD, via TCGCSV's daily export — TCGplayer's own API no longer
issues keys) and Cardmarket (trend, EUR, from its public price-guide files). They are joined onto
Printing ids and written to one static file the app fetches same-origin; nothing runs on a Worker.
A **Daily prices** workflow (`.github/workflows/prices.yml`) runs it at 01:30 UTC — after both
sources have rebuilt — and commits `static/prices.json` straight to `main` when it changed, which
Workers Builds then deploys. It can also be run by hand from the Actions tab. TCGCSV asks for **one
pull per day** and the workflow is that pull, so don't also run this locally on a day it has run
unless you need to. The file carries each
source's own rebuild time, and a run that violates an invariant (a wrong marketplace id, a renumbered
group) writes nothing and exits `2`, leaving the last file in place.

The app shows one marketplace at a time — TCGplayer (USD) or Cardmarket (EUR), chosen with the
switch in any price note and remembered in `localStorage` (`src/lib/prices/source.svelte.ts`);
they are different measures in different currencies, so nothing is ever added up across them or
converted.

Not every Printing has a price, and that is honest rather than a gap to fill: English retail is
presale until 2026-11-06, and neither marketplace lists a French run. Cardmarket has no collector
numbers, so a card with several arts in one expansion (every Legend) cannot be told apart by name
there; the arts are paired with its products by collector-number against `idProduct` order, and
**only if** Cardmarket's price order agrees with TCGplayer's wherever two arts are priced
decisively apart (the order of arts a few cents apart is noise, and is not held against it). Anything the prices
contradict or cannot check stays unjoined, and the app then treats that card as unpriced on
Cardmarket instead of pricing it at whichever art did join. The curated group and expansion ids live
in `src/lib/prices/marketplaces.ts`; the measurements and terms behind all of this are in
`docs/research/prices.md`.

### Why art mirroring lives inside ingest

`image_url` is signed with a 24-hour TTL and re-minted per request: the only moment it is usable
is the moment the record is fetched. Splitting the two would mean fetching every card twice.
Originals stay in a gitignored `mirror/`, so any tier can be regenerated offline without touching
the network.

---

## Deployment

**Cloudflare Workers Builds owns deploys.** The repo is connected on the Cloudflare side, so a
push to `main` builds and deploys automatically. There is deliberately no deploy job in
`ci.yml` — two paths racing on the same push means last-write-wins decides what is live.

The consequence is worth stating plainly: **CI does not gate the deploy.** Workers Builds clones,
installs, builds and ships regardless of whether `verify` went red. A failing schema gate marks
the commit, but it does not stop the release.

If you want production gated, the lever is **branch protection with required status checks** on
`main`. That blocks the merge, and Workers Builds only ever builds what lands — so the gate is
restored without a second deploy path. One dashboard setting rather than a second pipeline.

Manual deploys still work and bypass everything: `pnpm exec wrangler deploy`.

Never set `run_worker_first`, and never route assets through the Workers Caching API. Both make
asset requests billable, and asset requests are the only traffic this site has at volume.

---

## Documentation

| document                             | holds                                                     |
| ------------------------------------ | --------------------------------------------------------- |
| `CONTEXT.md`                         | the domain glossary — definitive on terminology           |
| `docs/spec/card-database.md`         | the stage-1 spec                                          |
| `docs/implementation-notes.md`       | measurements, and where the build diverged from the spec  |
| `docs/adr/`                          | why slug is the card id; why the flattened fields are cut |
| `docs/research/facet-cardinality.md` | the measured audit behind every facet verdict             |
| `docs/netdeck-api-notes.md`          | the original API survey                                   |
