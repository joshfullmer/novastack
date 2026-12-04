# Spec — Deckbuilder (stage 2)

An account-backed deckbuilder for the Cyberpunk TCG, built on top of novastack's card database.
This document is implementation-ready: every design decision it records has been made, and the
places where one hasn't are collected under [Open questions](#open-questions).

**Scope.** Deck construction and legality, persistence, deck library management, sharing/export,
and a minimal public deck explorer. Playtesting/hand-drawing simulators and tournament/meta
analytics are explicitly **out of scope** — separate future projects, not deferred parts of this
one.

**Rationale lives elsewhere.** This spec says _what_; the reasoning, the false starts, and the
mid-design corrections are in `.scratch/deckbuilder/` (map + six resolved tickets) and in the
prototype code at `src/routes/prototype/deckbuilder/`. Terminology is defined once in `CONTEXT.md`
and used here without redefinition — in particular **Legend**, **RAM Required** / **RAM
Provided**, and **Deck Entry**, all already stubbed there under "Decks (stage 2)."

---

## 1. Hard constraints

Inherited from `docs/spec/card-database.md`, unchanged for the card database itself:

1. **No type coercion.** `as`, `!`, and other assertions are forbidden.
2. **Never trust the source API's shape.** Unchanged — the deckbuilder consumes the same committed
   card snapshot, never the live API.
3. **Never hotlink card images.**

**Revised for this stage:**

4. **Static-everything no longer holds site-wide — it holds everywhere except the deckbuilder.**
   `/`, `/cards`, and `/cards/[slug]` keep their exact current fully-static, fully-prerendered
   shape (`export const prerender = true`, `adapter-cloudflare`'s per-route granularity). Only the
   new deckbuilder routes (§7) are dynamic, backed by real Worker requests against D1. This is a
   deliberate, scoped exception, not an abandonment of the original constraint.

**New:**

5. **A real backend now exists, and its blast radius is scoped on purpose.** Accounts, decks, and
   likes are the only things it owns. No feature on this map may casually grow the backend's
   surface (e.g. server-rendered images, a second database) without revisiting this constraint —
   see §6's rejection of server-rendered deck images for the shape of that reasoning.

---

## 2. Deck construction rules

Stated directly by the person who knows the game; not derived, not inferred from the source API.

- Deck size: **minimum 40, maximum 50** main-deck cards. Legends do not count toward this.
- **Up to 3 copies** of a given Card, counted across **the main deck and the sideboard together**.
- **Exactly 3 Legends**, chosen separately from the main deck.
- **A sideboard of exactly 7 cards** — `SIDEBOARD_SIZE`. Added when the official tournament rules
  released (2026-09-25); the full reading of them, the one ambiguity they leave, and what
  netdeck.gg already shipped are in `docs/research/sideboards.md`. What the rules settle outright:
  - **No Legends in the sideboard** — §3.4.4, "Players may not sideboard Legend cards." The
    sideboard's card pool is therefore exactly the main deck's.
  - **The RAM budget and tournament legality cover the 7 too** — §D.1 binds every card in a
    constructed deck to the Comprehensive Rules "including but not limited to RAM values", and
    sideboard cards get swapped into the main deck mid-match anyway.
  - **An empty sideboard is legal, not unfinished** — §C.2.2's "quick" best-of-1 is played with "a
    constructed format legal best-of-1 deck with no sideboard". This is why 0 is silent while 1–6
    is reported (§4), and why every deck saved before this feature existed stays exactly as legal
    as it was.
- **No two Legends may share a base name.** Comprehensive rules, "Card Data > Name": a Legend's
  printed name is one string, `"<Name> — <Subtitle>"` (e.g. `"V — Streetkid"`), and two Legends
  whose `<Name>` matches can't both be in the same deck — "V — Streetkid" and "V — Corporate
  Exile" are both "V". There is no structured field for this; `legendBaseName()`
  (`#lib/cards/derive.ts`) parses it from the one `name` string, and `checkModelInvariants`
  (`assertions.ts`) fails the build if a Legend's name ever stops matching that shape.
- **Legality**: a Card's `ramRequired` (in its own `Color`) must not exceed the **sum of the 3
  chosen Legends' own `ramProvided`** in that Color.

  ```ts
  // src/lib/filters/budget.ts — unchanged, reused as-is
  function admits(budget: ColorBudget, card: Card): boolean {
  	const available = budget[card.color];
  	if (available <= 0) return false;
  	return card.cardType === 'Legend' || (card.ramRequired ?? 0) <= available;
  }
  ```

  The budget is built by **summing the 3 chosen Legends' actual `ramProvided`**, not by
  multiplying a slot count by the dataset's `ramPerLegend` constant. This is deliberately
  forward-compatible with Legends ever providing non-uniform RAM — several Cards already carry
  RAM costs that don't fit the uniform-2 assumption cleanly, so the deck's budget must reflect
  what the actual chosen Legends provide, not a derived stand-in. `admits()` needs no changes
  either way — it already takes a plain `ColorBudget`.

- **Tournament legality** (not the RAM-budget "Legality" above — distinct concept, same word):
  the source API marks individual Cards `"legal"` or `"not-legal"`, surfaced as
  `Card.tournamentLegal`. The API's own field, narrowed by one rule of ours: a Card with no
  Printing in a Legal Set (`LEGAL_SET_IDS`, `#lib/cards/sets.ts`: the Main Set and its starter
  decks) is not legal — see CONTEXT.md's "Tournament Legal". The deck editor's card search applies it by default as a
  filter beside the query (not text in the box), so these stay out of the way; a "Legal" chip
  beside the search box turns it off and on. The API's own `"not-legal"` is a promo stub with no
  cost/power/RAM/rules text, so it reads as "not released yet" rather than "banned"; nothing in
  this project assumes either reading, since the API exposes no reason code.

---

## 3. Data model

### 3.1 Deck schema

Mirrors `CONTEXT.md`'s Deck Entry (a Card plus a quantity, plus an optional chosen Printing)
directly:

```ts
type DeckEntry = {
	cardSlug: string;
	quantity: number; // 1–3
	printingId?: string; // optional; falls back to the Card's Default Printing
};

type DeckVersion = {
	entries: DeckEntry[];
	legends: [string, string, string] | string[]; // up to 3 Legend card slugs
	sideboard: DeckEntry[]; // the 7; `[]` on every row written before the column existed
	savedAt: string; // ISO timestamp
};
```

**The sideboard is a third array, not a `zone` field on `DeckEntry`.** A discriminator would have
left every existing consumer of `entries` — deck size, the cost curve, the color/rarity
breakdowns, the export, the deck image, Missing — type-correct while making each one silently
wrong, each needing a filter nobody is forced to remember. A separate array turns all of them into
compile-time decisions instead, which is exactly how the change was actually carried out. It also
matches how the rules think of the two: §4.1 has judges verify each section "independently of the
other".

### 3.2 Storage — D1 via Drizzle

Two tables, snapshot-versioned, not edit-by-edit:

```
decks           id, ownerId, name, visibility ('public' | 'unlisted' | 'private'), createdAt
deck_versions   id, deckId, entries (JSON), legends (JSON), sideboard (JSON), savedAt
deck_likes      deckId, userId, likedAt          — unique on (deckId, userId)
```

`sideboard` was added by `drizzle/0010_*.sql` as `text DEFAULT '[]' NOT NULL` — additive, no
backfill, because `[]` is the correct value for every row that predates it (§2).

- A deck's **current state is its latest `deck_versions` row** by `savedAt`. `decks` holds no
  denormalized copy of the current entries/legends.
- **Every explicit save creates one new `deck_versions` row** — changeset granularity, not
  edit-by-edit. No separate "commit a checkpoint" action distinct from ordinary saving; one save
  concept, matching Moxfield's own version-history granularity rather than an audit log that would
  balloon row count for no real user-facing benefit.
- **No `deck_entries` relational table.** A deck is always read and written as one whole unit —
  there is no per-entry query need (no "which decks run card X"; that's meta/analytics territory,
  explicitly out of scope). One JSON blob per version is consistent with this project's existing
  whole-document bias (`cards.json`).
- `decks.visibility` is one of three states — **public** (listed in the explorer, §8), **unlisted**
  (accessible by its link, not listed anywhere), or **private** (owner-only, no working share
  link for anyone else).

### 3.3 Accounts

**Better Auth + Drizzle ORM + Cloudflare D1**, scaffolded via SvelteKit's own CLI
(`npx sv add better-auth`, `npx sv add drizzle`) rather than hand-rolled. This is the
officially-documented, CLI-scaffolded path for exactly this combination — session handling and
password hashing are a maintained library's job.

- **Email/password now.** No email verification, no password-reset flow — deliberately deferred
  (see [Open questions](#open-questions)); an unverified email is an acceptable risk at this
  project's stakes, and skipping it keeps the new backend to exactly one dependency (D1) instead
  of two (D1 + an email-sending provider).
- **Discord OAuth is an explicit fast-follow**, not built now. Better Auth's provider list
  includes Discord, so it slots in later with no new infrastructure.

---

## 4. Legality enforcement

Building order is **free, not Legend-first** — a real correction found while reacting to a working
prototype, revising an earlier draft of this spec that assumed Legends were always chosen before
any card could be added.

- **≤3 copies of a card: blocks on add.** Checkable the instant a card is added, and there is no
  "fix it later" workflow for a 4th copy — it's noise, not a state worth representing. Counted
  across both piles (`copiesOf`), so a card already at 3 in the main deck can't also be
  sideboarded.
- **An 8th sideboard card: blocks on add**, for exactly the same reason as the 4th copy. This is
  the only other add-time block in the deckbuilder.
- **Sideboard size otherwise: reported, never blocking** — 0 is silent (it's a legal deck, §2),
  1–6 raises a `DeckIssue`, and an oversized sideboard is reported too even though the editor
  can't produce one, since a hand-edited payload can.
- **RAM budget: does not block adding at all.** A card can be added to the main deck with zero
  Legends chosen. Once at least one Legend is chosen, the deckbuilder's card browser narrows to
  what the current budget supports (§5) — but this is a display filter, not an add-time gate; the
  underlying `addCard` operation itself never rejects a card for RAM reasons.
- **Deck size (40–50): never blocks, always a visible, persistent readout.** A deck under
  construction is supposed to sit outside 40–50 most of the time. There is no sensible "block"
  moment for an unfinished count.
- **A Legend-name conflict does not block picking a Legend either** — same reasoning as RAM: there
  is no sensible moment to reject a pick, since the third slot might still resolve it.
- **A not-tournament-legal card never blocks adding or picking it either.** A handful of cards are
  `Card.tournamentLegal: false` (`#lib/cards/schema.ts`) — a promo stub the API marks `"not-legal"`,
  and cards printed only outside the Legal Sets (§2). There is no reason to assume that state is
  permanent, so the deckbuilder treats it exactly like a RAM mismatch: reported, never gated.
- **A card on Night City's Most Wanted never blocks adding it either**, for the same reason: reported,
  never gated (below).
- **RAM mismatches, an out-of-range deck size, an incomplete sideboard, Legends found in the
  sideboard, Legend-name conflicts, and not-tournament-legal cards all surface as entries in one
  persistent, non-blocking `DeckIssue` list** (`deckIssues()` in `legality.ts`) — never silent, and never blocking. This is the authoritative legality signal;
  nothing about it depends on _when_ a mismatch arose (cards added before Legends existed produce
  the identical issue to cards that became illegal after a Legend was swapped out).
  - The read-only deck view (`/decks/[id]`) renders every issue, with specifics (e.g. "Deck has 39
    cards — the legal minimum is 40."), in one banner between the title bar and the Legend row.
  - The deckbuilder screen (§5.1) renders the same list **minus deck size** — a deck under
    construction is supposed to sit outside 40–50 most of the time (previous bullet), and this
    screen already has its own live size readout, so repeating it as an "issue" here would flag
    the common case as an error. RAM mismatches, Legend-name conflicts, and not-tournament-legal
    cards are real mistakes regardless of how far along the deck is, so all three still show,
    directly below the Legend slots.
- **Night City's Most Wanted** (`CONTEXT.md`) adds two issues of kind `'most-wanted'`, from
  `mostWantedCards()` in `legality.ts`. Both run over the Legends and `combinedEntries(...)`, so a
  banned card in the sideboard or a banned Legend counts:
  - **Banned today** — one line naming every banned card with its Heat:
    `2 cards are on Night City's Most Wanted list — illegal in sanctioned play: Take Control (★★★), …`
  - **Announced, not yet in effect** — one dated line per card, `X joins Night City's Most Wanted (★★) on
January 15, 2027.` This is WeirdCo's 2-week primer made visible, so a deck can be fixed before it
    matters. Only a _new ban_ warns: a Heat change on a banned card or a lift is not news to a deck.
  - The editor's card pool, under its **Legal** chip, hides banned cards like any not-legal card (the
    `legal:` predicate is `tournamentLegal && !banned today`); the chip off shows them.
  - Judged against `todayIso()` — UTC, `YYYY-MM-DD` — at each recompute. WeirdCo has not said at what
    time or in what zone a Change takes effect; the first day it applies is the `effectiveOn` date, from
    UTC midnight. Revisit with their wording (`TODO.md`).
- **Saving an illegal deck (wrong size, a RAM mismatch, a Legend-name conflict, a
  not-tournament-legal card, or a banned card) is allowed.** A deck-in-progress is a reasonable thing to persist and
  resume later; version history makes this lower-risk either way.

---

## 5. Deckbuilder screen (`/decks/[id]`)

The winning layout from three working prototype variants — reference implementation at
`src/routes/prototype/deckbuilder/VariantA.svelte` — refined live past its first draft. Not a
modal, not the card database's own filter panel repurposed: a permanent two-panel split.

### 5.1 Layout

- **Left panel — card browser.** Two tabs, **Legends** and **Main Deck**, each with its own search
  box. **There is no third tab for the sideboard** — Legends can't be sideboarded (§2), so its
  pool is identical to the Main Deck tab's, and a third tab would have been a duplicate of the
  second one with a different destination. Instead the Main Deck tab carries a
  **`Deck` | `Sideboard n/7` target toggle** beside its search box, and a tile click fills
  whichever is active. Same conclusion netdeck reached independently
  (`docs/research/sideboards.md` §3). **Both search boxes run through the real query language** (`#lib/query/index.js`, the same
  parser `/cards` uses), intersected with the tab's own intrinsic filter:
  - **Legends tab**: `card.cardType === 'Legend'`, further narrowed to colors already present in
    the deck once the deck is non-empty (an empty deck imposes no color filter — nothing to be
    relevant to yet). A chosen Legend always stays visible regardless of the color filter, so it
    can be deselected.
  - **Main Deck tab**: `card.cardType !== 'Legend'`, and once at least one Legend is chosen, also
    narrowed to `admits(budget, card)`.
  - **RAM-inadmissible cards are filtered out of the grid entirely — never shown, greyed out, or
    disabled.** A card whose color has no budget, or whose `ramRequired` exceeds it, has no
    business being in this deck at all, so it doesn't clutter the grid.
  - **The ≤3-copy limit is a different case — the tile stays, disabled.** A card already at 3
    copies remains visible, dimmed, and unclickable, rather than disappearing from the grid.
    Filtering it out entirely reflows the grid on every 3rd copy added, which reads as the grid
    reacting to _you_, not as useful information — the disabled tile (plus its `3` badge) says
    the same thing without the layout shifting underfoot.
  - **Density control**: same affordance as `/cards` (a `−`/count/`+` stepper), **default 8**
    columns, range 2–12.
  - **Sort**: the same `DEFAULT_SORT` as `/cards` (Color → Card Type → Cost → Name) — this screen
    does not invent its own convention where one already exists.
- **Right panel — deck-in-progress, fixed width.**
  - **3 Legend slots** at the top, each showing the chosen Legend's art or an empty placeholder.
    Clicking a filled slot removes that Legend (equivalent to deselecting it in the Legends tab).
    The combined RAM budget (per Color) is shown beneath the slots.
  - **Issues banner** (§4) — RAM mismatches, Legend-name conflicts, and not-tournament-legal
    cards, not deck size — shown only when non-empty, directly below the Legend slots so it's
    visible regardless of which tab is active.
  - **Main Deck header**: live count against 40–50, tinted by status (on-track / over), plus a
    **List/Gallery toggle**. List view shows compact rows (quantity × name, remove button) with a
    **hover-preview** of the full card art; Gallery view shows a thumbnail grid with quantity
    badges, click-to-remove-one.
  - **Sideboard section**, below the main-deck list and above the toolbar, with its own `n/7`
    readout. **It follows the List/Gallery toggle on both screens**, same as the main deck — one
    preference for "how I like reading a deck's cards", not one per pile. List gives rows
    (quantity × name, remove button, hover preview) matching the main deck's exactly; Gallery
    gives a thumbnail grid, click-to-remove-one. On the read-only view the List rows use the same
    column track as the main deck's table (qty / name / cost / power / RAM) with no type-group
    headers — at 7 cards they'd outnumber the rows they label. Empty is a legal state, so the
    empty case says so rather than reading as an error.
  - What distinguishes it from the main deck is **the framing, not the rendering**: a heavier rule
    and a darker ground in the editor; a frame, a tint and a neon accent on the view. A plain
    labelled strip of same-size art directly below the deck read as the deck's last row. In the
    view's Gallery the grid is also tighter than the main deck's own (7 columns against 5), which
    makes a complete sideboard exactly one row wide.
  - **Bottom toolbar**: Export (§6) and Save deck (§3.2 — creates one new `deck_versions` row).

### 5.2 A layout detail worth stating explicitly

The panel must be viewport-fixed below the shared nav (`position: fixed`, sized to the remaining
viewport), **not** a plain full-height block in normal document flow. The latter, combined with
the shared layout's nav and footer, produces a page taller than the viewport — a confusing
double-scroll where the last row of the card grid is reachable only by first exhausting the
grid's own inner scroll and then discovering an outer page scroll was also needed.

---

## 6. Sharing & export

- **Visibility** is the three-state model from §3.2. A share link works for public and unlisted
  decks; a private deck has no working link for anyone but its owner.
- **Share links are live**, not frozen at share time — a link points at the deck, and whatever the
  owner most recently saved is what a viewer sees. Version history (§3.2) already answers "what
  did this look like before" for anyone who needs it; the link itself carries no separate version
  concept.
- **Text export**, both copy-to-clipboard and file download, in one dialog (`DeckExportDialog`):
  a tab per format, a live preview of exactly what gets copied, and Copy / Download
  (`#lib/decks/export.ts`):

  **Default** — the official deckbuilder's own export shape, taken from a real export, and the
  format to use everywhere except Melee:

  ```
  # New Deck

  // Legends (3)
  1 V: Streetkid
  ...

  // Units (15)
  3 Chrome Fang
  ...

  // Sideboard (7)
  1 La Llorona: Ghost of the Past
  ```

  Sections are `Legends`, then one `{Type}s` per card type in deck order, then `Sideboard`; each
  heading's count is copies, not distinct cards; empty sections are omitted. Lines are
  `{quantity} {name}` with subtitled cards written `Name: Subtitle`.

  **Melee** — the paste for a Melee decklist submission, the tournament software: bare
  `MainDeck` / `Legends` / `Sideboard` headers, `{quantity} {name}` lines (no `x`, no collector
  number), the latter two omitted when empty, and subtitled cards written `Name | Subtitle`
  (pipe, confirmed against live Melee submissions).

  **JSON** — a standardized alternative for anything that wants structure instead of a line
  format. Each `id` is the bare Collector Number of the card's Default Printing (`printings[0]`),
  never a `<Category>-<CollectorNumber>` string; it carries a `sideboard` key unconditionally,
  `[]` included.

- **Image export, client-side canvas, no new backend surface.** Composited entirely in the
  browser from the deck's already-mirrored, same-origin static card art (`drawImage()` into a
  `<canvas>`, then `toBlob()` for download) — zero new Worker cost. A dialog (`DeckImageDialog`)
  shows a live preview with a tab per layout and a **Stats** toggle; it composes only while open,
  so the card art isn't fetched for a visitor who never asks
  (`#lib/decks/deck-image.ts`).

  **One look, two layouts.** Both are 1600×1000 and grow taller only when the cards can't fit at a
  legible size. The ground is near-black with the deck's Legend colors as _accents_ — pips, tile
  borders, a soft glow per Legend. The earlier Legend-tinted gradient under a 55% scrim read as
  muddy, and a dark ground is what lets the cards' own colors carry. All text is set in
  Monaspace Krypton — the same face the site now uses for its mono text (`--font-mono`) — and a
  card's quantity is a chamfered `×N` badge
  bottom-left (bottom-right sat on a Unit's printed Power), and a slim footer holds the wordmark
  and a small white QR. There is deliberately **no URL text**: nobody types a link off an image,
  and the QR is the one link-back that works from one.

  - **Spread** — the deck as art. A Legends column on the left, then Units / Gear / Programs as
    labelled columns that share one cell size, solved as the largest the columns allow while every
    group still fits the height. The sideboard drops, smaller, under whichever column leaves it
    the most room. For showing the cards off.
  - **List** — the deck as a decklist. A big title and the Legends on the left, a two-column list
    on the right: one row per distinct card with a cost chip in the card's color, its name over a
    dim crop of its own art, and the copy count; the sideboard is the last section. For reading
    the list.

  **Stats** — type counts, the cost curve and the Eddiable share — are on by default and can be
  switched off; whether they earn their space is not settled.

  **Server-rendered images at a stable, hotlinkable URL were considered and rejected.** The
  `satori` + `resvg-wasm` pattern (the standard Workers-compatible stack for this) would add real
  new infrastructure — a rendering pipeline and a Worker route — for a capability client-side
  canvas already covers, violating this spec's own §1.5 constraint on backend blast radius.
  A link-preview (OG) image is the one case that genuinely needs a stable URL; it is tracked as
  an idea in `TODO.md`, not part of this section.

### 6.1 Import

- **Pasted text, into the editor, as an unsaved draft.** An import dialog, opened by an icon button
  at the right of the editor's title row (and by `/decks`'s import icon, which makes an empty deck
  and lands in the editor with the dialog already open), parses client-side against the card data
  the editor already holds, previews the result live, and **Replace draft** swaps it in. Nothing is
  written until the existing Save, so Save stays the only write path and "Discard changes" is the
  undo. Importing never renames the deck.
- **One tolerant parser for every format in circulation** (`#lib/decks/import.ts`): the numbered
  list's `# Legends` / `# Main Deck` / `# Sideboard` with `{qty}x {number} {name}` lines, the official
  builder's `// Legends (3)` / `// Units (24)` / `// Sideboard (7)` with `{qty} {name}` lines, and
  Melee's bare `MainDeck` / `Legends` / `Sideboard`. The official and Melee shapes were read out of
  the official site's bundle (`cyberpunktcg.com`), not from live exports. `#` is a section in the
  numbered list and a deck name in the official one, so known section words win.
- **Name is the key; the collector number is only a fallback.** Resolution is by a punctuation-
  and diacritic-insensitive name key, which is unique across all cards today and makes the
  `:` / `-` / `—` Legend separators interchangeable (the separator has already changed twice). A
  leading code token is stripped only when the whole line doesn't resolve.
- **Never guess.** A line that doesn't match exactly one card is listed as unresolved, with up to
  three clickable suggestions (an ambiguous bare Legend name lists its candidates).
- **The two add-time limits clamp, with a warning each** (§4): a 4th copy, counted across both
  piles, and an 8th sideboard card (later lines lose). Every other illegality imports as-is and
  surfaces in the usual issues banner.
- **Printings are carried by card** from the draft being replaced; an import never chooses one.
- **Collection import** is a separate page, `/collection/import`, linked from Account → Your data
  (beside Export) and from `/collection` itself only while the Collection is empty: a CSV or pasted spreadsheet rows
  (comma or tab), resolved by `printing_id`, else set identifier + collector number + locale. It
  **sets** each row's Owned Count, never deletes anything the file doesn't mention, and previews
  new / changed / decreasing / unresolved rows before committing through `POST /api/collection`.

---

## 7. Routes

| route                 | rendering | contents                                                                                             |
| --------------------- | --------- | ---------------------------------------------------------------------------------------------------- |
| `/decks`              | dynamic   | Tabbed: **My Decks** (§8) and **Explore** (§9)                                                       |
| `/decks/new`          | client    | The builder on a local draft (§10.5); its form action creates an empty deck, then `/decks/[id]/edit` |
| `/decks/[id]`         | dynamic   | The deckbuilder screen (§5) — owner sees an editor, others a viewer, gated by visibility             |
| `/decks/[id]/@[user]` | —         | Not a real route; a user's public decks are a filtered view of §9, not a new surface                 |

Auth routes (`/auth/login`, `/auth/logout`) use Better Auth's session/email-password logic from
the `sv add better-auth` scaffold, but with **custom-styled pages matching this site's own visual
conventions** (dark theme, existing component patterns) rather than the scaffold's generic demo
markup — updated during implementation once it was clear the raw scaffold pages would look out of
place on an otherwise art-forward, deliberately-themed site. The library's auth _logic_ is still
the decision; its default _pages_ are not what ships.

`/`, `/cards`, `/cards/[slug]` are unchanged from `docs/spec/card-database.md` and keep prerendering.

---

## 8. Deck library (`/decks`, "My Decks" tab)

- **Row operations, all from the list, no need to open the deck**: rename, duplicate, delete,
  change visibility.
  - Duplicate is a quick-action icon directly on the row — verified live on swudb.com's own deck
    list.
- **No cap on saved decks.** The backend is D1, not local storage; there's no size-pressure reason
  to limit it, and none of the three inspiration sites impose one.
- **Row content**: deck name, the 3 Legend portraits, main-deck card count against 40–50, a
  visibility badge, last-saved date (the latest `deck_versions.savedAt`). No social/count columns
  — those belong to the Explore tab, not "my decks."
- **Sorted by that same last-saved date, most recent first.** `decks` has no `updatedAt` of its
  own; "recently updated" means the latest `deck_versions.savedAt`, the same value the row
  already shows, not `decks.createdAt` (`listDecksForOwner` — `#lib/server/db/decks.ts`).

---

## 9. Public deck explorer (`/decks`, "Explore" tab)

Grown out of §3.2's visibility model: "public" is meaningless without somewhere to list public
decks, so this is part of the destination even though it wasn't in the original scope survey.

- **Lives as a tab on `/decks`**, not a separate route — matches swudb.com's own `/decks/` area
  (My Decks / Hot / Discussed / New / Top all under one route).
- **Sort options: Hot, Newest, Most-liked.** This requires a real **likes** feature (`deck_likes`,
  §3.2) — a signed-in user can like a public deck once, and decks carry a count. All three
  inspiration sites treat some form of like/favorite count as load-bearing for their own
  hot/explorer pages, not decorative.
- **"Hot" is likes within a rolling recent window (~14 days), not all-time popularity** — distinct
  from "Newest" (recency only) and "Most-liked" (all-time). A simple, explainable heuristic
  matching genre convention.
- **Search and column filters (by color, Legend, name) are deliberately not in this first cut** —
  see [Open questions](#open-questions).
- **Row content**: deck name, owner (a link — a user's public decks are the same row-list, filtered
  by owner, not a new surface), the 3 Legend portraits, main-deck card count, like count with a
  like toggle for signed-in viewers, creation date. No visibility badge — the tab itself is
  filtered to public decks only.

---

## 10. Editor additions (2026-11)

From a review of RiftAtlas's builder. Filter applied: **builder-adjacent only** — features that
sharpen deck construction or build on the Collection. Their AI Fit, tournament/event data, sealed
and simulator are out; so are version restore, filter-chip facet counts, resizable panels and the
alt-art count. Order of build is the order below.

### 10.1 Ownership in the editor

- The editor loads the viewer's Owned Counts, so `owned:` works in **both** search boxes (§5.1).
- Each tile shows its **Card-level** owned count — every Printing rolled up, the same rule as
  **Missing** (`CONTEXT.md`).
- The deck panel shows a **Missing** total linking into the existing Wantlist flow.
- **Ownership is information, never a gate.** A card you own too few of is never hidden, dimmed or
  disabled; a deck of cards you don't have yet is a normal thing to build. (Contrast the ≤3-copy
  limit in §5.1, which does disable.)
- Signed out (§10.5) there is no Collection, so none of this renders.

### 10.2 Bookmarks

A **Bookmark** (`CONTEXT.md`) is a per-Deck flag on a Card: "consider this for _this_ deck".

- **No pile, no deck-panel space.** It is a ribbon hanging from the top edge of each catalog tile (quiet until the tile is hovered or focused, always on once set; the tail lengthens on hover) — a physical mark rather than an icon —, on any Card including
  Legends, and a filter on the card-selection side.
- **Filter:** a `bookmarked:` query field (`yes`/`no`) and a bookmark chip beside each search box that
  writes it in and out of the query using the existing chip write-back (`query-edit.ts`), so it
  composes (`bookmarked:yes c:calm cost<=3`).
- **Editor-only.** The field exists only where a Deck does. On `/cards` it is an unknown field and
  degrades like any other. With no Bookmarks, `bookmarked:yes` is an empty grid, as `owned:yes` is
  for an empty Collection.
- **Written immediately**, not on Save: a nullable JSON column on `decks` (additive, no backfill),
  its own endpoint, an optimistic toggle that rolls back on failure. Bookmarks are **not** in the
  Save payload — Save would otherwise overwrite a toggle made in another tab — and "Discard changes"
  does not undo them: they are not a change to the deck.
- Duplicate carries them. `/d/[code]` never shows them.

### 10.3 Drag to add

Native HTML5 drag from a catalog tile (the `/decks` folder drag is the precedent). Click-to-add stays
the primary path and is the only one on touch. Drop zones:

- **Main Deck** and **Sideboard** — a drop onto the Sideboard adds there regardless of the
  `Deck | Sideboard` toggle (§5.1); a drop onto the Main Deck likewise.
- **Legend slots**, for Legend tiles.
- Dragging a deck or sideboard row **onto the card grid** removes **one copy**, like its `−` — not
  the whole entry, so a stray drag costs nothing that one click can't put back.
- Dragging a row **onto the other pile** moves one copy. Moving keeps the copy count, so it skips
  the copy limit, but still honours a full sideboard.
- A tile at 3 copies is not draggable, matching its disabled state.

The Binder's pointer-drag (`pocket-drag.svelte.ts`) is the fallback if native drag doesn't feel
right.

### 10.4 Guide

The **Guide** (`CONTEXT.md`) is Markdown prose about playing the deck.

- A nullable text column on `decks`, additive, **written on Save** with the name and visibility. Not
  in `deck_versions`: it isn't part of the card list and would only add noise to the diff.
- Edited in the editor with a **Preview** tab; shown on `/d/[code]` under the Legends for public and
  unlisted decks. A private deck's Guide is owner-only, like the deck.
- Rendered through a sanitizing Markdown pipeline — this is user content on a public page.

### 10.5 Signed-out local draft

- **`/decks/new` is the front door.** `GET /decks/new` renders the **same editor** (`DeckEditor`) over a
  `localStorage` draft, labelled "Local draft". It is client-rendered (`ssr = false`) because the
  draft only exists in the browser. Signed out, `/decks` redirects there instead of to login.
- The editor is one component with two hosts: `/decks/[id]/edit` (a saved deck) and `/decks/new` (a
  draft). The presence of `DraftControls` is the mode. In draft mode the name and Bookmarks stay local,
  every change is written through to `localStorage` (validated on read — never trusted as typed), and
  "Discard draft" starts over.
- **Save while signed out** sets a short-lived `resume-draft` cookie and goes to login. Every sign-in
  path (password, registration, Discord) ends at `/decks`, which spends the cookie and redirects to
  `/decks/new?finish`; there the draft is saved without another click. A `?redirectTo` was rejected:
  none of the four sign-in paths carries one.
- **Save while signed in** posts the draft (entries, Legends, sideboard, name, Bookmarks, Guide) to
  `POST /decks/new/create`, which validates it like any boundary, strips Printings unless the user may
  choose them, creates the deck, and returns its URL. The local copy is then cleared.
- `+ New deck` on `/decks` still makes an empty account-backed deck — now as the default **form
  action** of `/decks/new`, because a browser form POST to a route that has a page is routed to the
  page, never to a `+server.ts` beside it.
- Signed out: no Collection request (so no ownership, no Missing), and no Printing picker.

---

## Open questions

Things a reader will reasonably ask that this spec does not answer.

1. **Deck statistics / analysis breakdown** — color balance, cost curve, sellable (Eddiable)
   ratio. Called out directly as important, but not sharp enough to spec: does it live on the
   deckbuilder screen itself, a separate tab, or only on a saved deck's viewer page?
2. **Printing selection UX within the deck-building flow** — where and how a Deck Entry's optional
   Printing gets overridden from its Default. Minor; not addressed by the prototype.
3. ~~**Import from another deckbuilder's format.**~~ **Resolved 2026-10-06** — see §6.1.
4. **Mobile/responsive behavior for the deckbuilder screen.** Not addressed by the prototype,
   which was built and reviewed desktop-only.
5. **Exact 3-Legend RAM-threshold solving.** The Legends tab's color-presence filter (§5.1) is a
   coarse approximation, not a full combinatorial solve of "could some combination of 3 Legends
   cover this deck." The RAM-violation banner (§4) is the authoritative signal regardless; this
   filter is convenience narrowing only, and could be sharpened later.
6. **Discord OAuth login.** An explicit fast-follow to email/password auth (§3.3); Better Auth
   supports it as a provider with no new infrastructure, but it isn't built now.
7. **Email verification & password-reset flows.** Deliberately deferred alongside the backend
   decision (§3.3); would need an email-sending provider (e.g. Resend), a dependency not added yet.
8. **Explorer search/filtering** (§9) — by color, Legend, or name. Deferred until there's enough
   deck volume to justify it.

---

## Provenance

| document                                          | holds                                                                        |
| ------------------------------------------------- | ---------------------------------------------------------------------------- |
| `CONTEXT.md`                                      | the domain glossary — Legend, RAM Required/Provided, Deck Entry              |
| `docs/spec/card-database.md`                      | stage 1; this spec's own conventions and the card data this stage builds on  |
| `.scratch/deckbuilder/map.md`                     | the wayfinder map — destination, notes, all six resolved tickets             |
| `.scratch/deckbuilder/issues/01-…` through `06-…` | the individual decisions, with full reasoning and rejected alternatives      |
| `src/routes/prototype/deckbuilder/`               | working prototype code for §5's screen layout, plus `NOTES.md`               |
| `src/lib/filters/budget.ts`                       | `admits(budget, card)`, reused unchanged for deck legality                   |
| `docs/research/sideboards.md`                     | the tournament rules on sideboards, quoted, and this feature's own decisions |
