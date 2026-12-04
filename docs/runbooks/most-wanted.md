# Runbook: a card is added to Night City's Most Wanted

Status: **built and tested, list empty** (2026-12-04). WeirdCo's post: <https://cyberpunktcg.com/blog/legality-philosophy>.
The model and its decisions are in `src/lib/cards/most-wanted.ts` and `docs/adr/0004-most-wanted-is-a-curated-dated-log.md`.

## When a ban (or a Heat change, or a lift) is announced

One file: `src/lib/cards/most-wanted-list.ts`. Append — never edit or delete an old entry; the history is
what lets a lifted or cooled card explain itself.

1. **Per card, from the post:** the slug (the last part of `/cards/<slug>`), the Heat (1–3), `announcedOn`
   (the post's date), `effectiveOn` (the first day it is banned), and `rationale` — one sentence of our own words.
2. **A Heat change** is a new entry with the new `heat`. **A lift** is a new entry with `heat: null`. **A re-ban**
   after a lift is another entry. A card can have as many as it needs.
3. `pnpm test:unit --run src/lib/cards/most-wanted.spec.ts` — the first test validates the real list against
   the dataset: an unknown slug, an impossible date, an `effectiveOn` before `announcedOn`, two changes on one
   day, a repeated Heat, or removing a card that was never listed all fail here, not for a visitor.
4. Commit to `main`. Workers Builds deploys it. The card pages and `/banlist` are rendered per request and
   edge-cached for up to an hour (`s-maxage=3600`), so allow that long.

Announcing ahead is the normal case: put the entry in with a future `effectiveOn` the day it is announced. The
card pages say "Banned soon … legal until then", `/banlist` lists it under _Banned soon_, and every deck that
contains it gets a dated line in the editor — all before anything changes in play. On `effectiveOn` it becomes
a ban with no further commit.

## What a ban does, everywhere

| Surface                | Behaviour                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| `/banlist`             | The card, under its Heat, with the date and reason; links to the card page and the post    |
| `/cards/<slug>`        | A **Banned ★★** notice: since when, why, what the Heat means; or _Banned soon_ / _Removed_ |
| Deck editor, `/d/<id>` | A `most-wanted` issue naming every banned card (Legends and sideboard included)            |
| Deck editor pool       | Hidden under the **Legal** chip; shown with it off                                         |
| `legal:true` query     | Excludes the card; `legal:false` finds it                                                  |
| `banned:true` query    | Finds exactly the cards banned today; every boolean key also takes `yes`/`t`/`y`/`1` etc.  |
| Saving, adding cards   | **Never blocked** — a ban is reported, not enforced (spec §4)                              |

## Proving it works before there is a ban

The e2e suite runs the whole app against a **mock ban** — a populated list over real cards, one per situation
(banned at 3★/2★/1★, a banned Legend, a card that cooled, a lifted card, an announced ban):

```
pnpm test:mock-ban
```

It serves the app with `vite dev --mode mock-ban`, which swaps `most-wanted-list.ts` for
`most-wanted-list.mock.ts` at build time (`vite.config.ts`). To look at it by hand:
`pnpm exec vite dev --mode mock-ban`, then `/banlist`, `/cards/take-control`, and a draft at `/decks/new`.
`e2e/banlist.spec.ts` covers the shipped, empty state against the real build. The unit specs
(`most-wanted.spec.ts`, plus cases in `legality`, `deck-state` and `predicate`) cover the rules.

## Not handled here

- **A Legend errata** (WeirdCo may errata a Legend instead of banning it): that changes card text, which
  comes from the API. It arrives on the next ingest, not through this list.
- **Copy-limit reductions.** WeirdCo prefers outright bans; `MAX_COPIES` stays a single constant.
- **Rotation.** Not before 2030 (`TODO.md`).
