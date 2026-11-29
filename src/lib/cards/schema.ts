/**
 * The two schemas the pipeline runs through:
 *
 * ```
 * fetch  →  v.parse(NetdeckCardSchema, raw)   ← the API's shape; catches drift, field by field
 *        →  normalize()
 *        →  v.parse(SnapshotSchema, …)        ← our model; the single source of app types
 *        →  write cards.json
 * ```
 *
 * Types are always `v.InferOutput<…>` — never hand-maintained, never generated from the
 * data's accidents. Valibot is a runtime dependency because coercion is banned: `v.parse` is
 * the only route from JSON to a typed value.
 */
import * as v from 'valibot';
import { FaqSchema } from './faq.ts';
import { ParagraphSchema } from './rules-text.ts';
import { SetIdentifierSchema, SetKindSchema } from './sets.ts';
import {
	CardTypeSchema,
	ColorSchema,
	IMAGE_WIDTHS,
	KeywordSchema,
	LocaleSchema,
	RaritySchema,
	type ImageWidth
} from './vocabulary.ts';

// ---------------------------------------------------------------------------
// The source API's shape
// ---------------------------------------------------------------------------

const text = (field: string) => v.string(`${field}: expected a string`);
const nonEmptyText = (field: string) =>
	v.pipe(text(field), v.nonEmpty(`${field}: expected a non-empty string`));
const count = (field: string) => v.number(`${field}: expected a number`);

export const NetdeckPrintingSchema = v.object({
	id: nonEmptyText('printings[].id'),
	collector_number: nonEmptyText('printings[].collector_number'),
	set: v.object(
		{
			code: nonEmptyText('printings[].set.code'),
			name: nonEmptyText('printings[].set.name')
		},
		'printings[].set: expected an object'
	),
	rarity: RaritySchema,
	artist: nonEmptyText('printings[].artist'),
	/** Declared on every printing, `null` on all 389. Asserted still-null at ingest. */
	finish: v.nullable(text('printings[].finish')),
	/** Signed, ~24h TTL. Used during ingest and never stored. */
	image_url: nonEmptyText('printings[].image_url'),
	/** Stable identity, not fetchable. This is what invalidation diffs on. */
	source_image_url: nonEmptyText('printings[].source_image_url')
});
export type NetdeckPrinting = v.InferOutput<typeof NetdeckPrintingSchema>;

export const NetdeckCardSchema = v.object({
	id: nonEmptyText('id'),
	external_id: nonEmptyText('external_id'),
	slug: nonEmptyText('slug'),
	name: nonEmptyText('name'),
	subname: v.nullable(text('subname')),
	display_name: nonEmptyText('display_name'),
	rules_text: v.nullable(text('rules_text')),
	flavor_text: v.nullable(text('flavor_text')),
	color: ColorSchema,
	card_type: CardTypeSchema,
	cost: v.nullable(count('cost')),
	power: v.nullable(count('power')),
	/** One field, two opposite meanings. Split by card type in `normalize.ts`. */
	ram: v.nullable(count('ram')),
	classifications: v.array(nonEmptyText('classifications[]'), 'classifications: expected an array'),
	/** `[]` on all 133. The real keywords are `{Brace}` markup in `rules_text`. */
	keywords: v.array(text('keywords[]'), 'keywords: expected an array'),
	is_eddiable: v.boolean('is_eddiable: expected a boolean'),
	/** `"legal"` on every card until 2026-09; `"not-legal"` appeared on one promo stub since.
	 * Normalized to `Card.tournamentLegal`. A third value is a schema drift, not a card-data
	 * change, so it fails parsing here rather than surfacing as a `checkRawInvariants` violation. */
	legality: v.picklist(['legal', 'not-legal'], 'not a known legality'),
	/** `null` in list responses, a UUID in detail responses. */
	selected_printing_id: v.nullable(text('selected_printing_id')),
	printings: v.array(NetdeckPrintingSchema, 'printings: expected an array')
});
export type NetdeckCard = v.InferOutput<typeof NetdeckCardSchema>;

export const NetdeckPageSchema = v.object({
	items: v.array(NetdeckCardSchema, 'items: expected an array'),
	total: count('total')
});

// ---------------------------------------------------------------------------
// Our model
// ---------------------------------------------------------------------------

export const PrintingSchema = v.object({
	/** The UUID. Canonical for storage and for `static/card-art/{id}/{width}.webp`. */
	id: v.pipe(v.string(), v.nonEmpty()),
	/** Verbatim as printed, `β` included. */
	collectorNumber: v.pipe(v.string(), v.nonEmpty()),
	/** `<Category>-<Set Code>` — see `sets.ts`. */
	setId: v.pipe(v.string(), v.nonEmpty()),
	/**
	 * `<Category>-<Set Code>-<Collector Number>`, plus a `-<LOCALE>` suffix when `locale` isn't
	 * `DEFAULT_LOCALE` — a localized reprint carries the same Collector Number as the run it
	 * translates. Unique across all printings, and the URL-facing key for a printing deep-link.
	 * The UUID stays canonical for storage.
	 */
	key: v.pipe(v.string(), v.nonEmpty()),
	/** `DEFAULT_LOCALE` for every printing except a curated set of localized reprints. */
	locale: LocaleSchema,
	rarity: RaritySchema,
	artist: v.pipe(v.string(), v.nonEmpty()),
	sourceImageUrl: v.pipe(v.string(), v.nonEmpty()),
	/**
	 * `YYYY-MM-DD` (UTC) of the first ingest that saw this printing. The API exposes no date, so
	 * this is stamped by us and carried forward from the previous snapshot by printing id — it
	 * says when a printing *reached the dataset*, to the resolution of the ingest cadence (daily),
	 * not when it was announced. Printings that were in the first snapshot, or whose history
	 * predates it, carry that snapshot's date. Never recomputed: rewriting it would reorder every
	 * "newest first" view.
	 */
	revealedAt: v.pipe(v.string(), v.isoDate()),
	/** ThumbHash, base64. ~25 bytes; carries alpha, which every card image has. */
	thumbhash: v.pipe(v.string(), v.nonEmpty())
});
export type Printing = v.InferOutput<typeof PrintingSchema>;

export const CardSchema = v.object({
	/** The Card Id. Canonical everywhere — URLs, stored data, decklists. */
	slug: v.pipe(v.string(), v.nonEmpty()),
	/**
	 * Sourced from the API's `display_name`, not its `name`. The two used to be byte-identical
	 * for every card; alongside netdeck.gg's own deckbuilder, `name` narrowed to just a card's
	 * base ("V") with the subtitle moved into `subname`, while `display_name` kept the full
	 * form ("V: Streetkid") — first tried with an " — " separator and rolled back within hours,
	 * then re-shipped with ": " and kept. `display_name` was the one field that stayed correct
	 * across every shape observed, so that's what this is pinned to. See `checkRawInvariants`'
	 * `display-name-reconstructs`.
	 */
	name: v.pipe(v.string(), v.nonEmpty()),
	/**
	 * The subtitle half of a printed name, straight from the API's `subname` — `null` when a
	 * card has none. Not Legend-exclusive (e.g. La Llorona: Ghost of the Past is a Unit). Never
	 * parsed out of `name`: unlike `name`, which needed one fixed field to pin to, this has no
	 * punctuation to get wrong — the API already hands it over structured. `splitCardName`
	 * (derive.ts) is what reassembles the base name for display.
	 */
	subtitle: v.nullable(v.pipe(v.string(), v.nonEmpty())),
	color: ColorSchema,
	cardType: CardTypeSchema,
	cost: v.nullable(v.number()),
	power: v.nullable(v.number()),
	/** What a non-Legend demands of a deck. Never set on a Legend. */
	ramRequired: v.nullable(v.number()),
	/** What a Legend contributes to a deck. Never set on anything else. */
	ramProvided: v.nullable(v.number()),
	eddiable: v.boolean(),
	/** `false` for a card the source API itself marks `"not-legal"` — e.g. a promo stub with no
	 * cost/power/RAM/rules yet — or one with no Printing in a Legal Set (`isTournamentLegal`). Feeds `deckIssues()` (`#lib/decks/legality.ts`) as its own,
	 * non-blocking issue; does not remove the card from search or the deckbuilder's browser. */
	tournamentLegal: v.boolean(),
	classifications: v.array(v.pipe(v.string(), v.nonEmpty())),
	keywords: v.array(KeywordSchema),
	rulesText: v.array(ParagraphSchema),
	flavorText: v.nullable(v.string()),
	/** The untouched original. The flavour split is fragile; this makes it re-runnable. */
	rawRulesText: v.nullable(v.string()),
	/** `printings[0]` is the Default Printing, guaranteed by ingest — hence the tuple. */
	printings: v.tupleWithRest([PrintingSchema], PrintingSchema),
	/** `scope: "card"` entries from the FAQ API (`faq.ts`), sorted by `sortOrder`. `[]` for the
	 * 11 cards nobody has asked a ruling question about yet. */
	faqs: v.array(FaqSchema)
});
export type Card = v.InferOutput<typeof CardSchema>;

export const SetSummarySchema = v.object({
	...SetIdentifierSchema.entries,
	/** Derived at ingest from the Set's contents, never curated — see `deriveSets`. */
	kind: SetKindSchema,
	/** The Main Set a Derivative Set hangs from; `null` for a Main or Misc Set. */
	parentId: v.nullable(v.string()),
	cardCount: v.number(),
	printingCount: v.number()
});
export type SetSummary = v.InferOutput<typeof SetSummarySchema>;

export const StatsSchema = v.object({
	cards: v.number(),
	printings: v.number(),
	/**
	 * Genuine releases — **not** every printed Set Identifier: the Main Sets that have printings,
	 * so an Announced one is not counted. One today: Welcome to Night City.
	 *
	 * There are eight sources of cards, but seven of them are starter decks, demo decks, a
	 * box-topper run, promos and a prerelease. Counting those as "sets" claims eight releases for a
	 * game that has had one, which is the sort of number that reads as marketing rather than fact.
	 */
	sets: v.number()
});
export type Stats = v.InferOutput<typeof StatsSchema>;

export const SnapshotSchema = v.object({
	/** When `pnpm ingest` ran. The dataset is not stable — every count is a snapshot. */
	generatedAt: v.pipe(v.string(), v.isoTimestamp()),
	/** Derived from the ordering reference's collector-number sequence, not hardcoded. */
	colorOrder: v.tupleWithRest([ColorSchema], ColorSchema),
	cardTypeOrder: v.tupleWithRest([CardTypeSchema], CardTypeSchema),
	/** Uniform across Legends today — asserted, because that is data and not a rule. */
	ramPerLegend: v.number(),
	sets: v.array(SetSummarySchema),
	stats: StatsSchema,
	cards: v.array(CardSchema),
	/** `scope: "game"` FAQ entries — general rulings, tied to no Card. See `faq.ts`. */
	generalFaqs: v.array(FaqSchema)
});
export type Snapshot = v.InferOutput<typeof SnapshotSchema>;

// ---------------------------------------------------------------------------
// The landing page's own tiny artifact
// ---------------------------------------------------------------------------

/**
 * `/` must not import the dataset, or the landing page downloads every card to render a
 * search box. So ingest emits the seven hero cards and the stats line separately.
 */
export const LandingSchema = v.object({
	stats: StatsSchema,
	heroes: v.array(
		v.object({
			slug: v.pipe(v.string(), v.nonEmpty()),
			name: v.pipe(v.string(), v.nonEmpty()),
			color: ColorSchema,
			printingId: v.pipe(v.string(), v.nonEmpty()),
			thumbhash: v.pipe(v.string(), v.nonEmpty())
		})
	)
});
export type Landing = v.InferOutput<typeof LandingSchema>;

/**
 * `static/card-art/{printingId}/{width}.webp` — mirrored, never hotlinked.
 *
 * A separate top-level prefix rather than living under `/cards/`, which is the *route*
 * namespace. Two reasons: an immutable `Cache-Control` rule has to match the art and must not
 * match `/cards/[slug]` HTML, and `/cards/*` is the only glob that is unambiguously supported
 * in a Cloudflare `_headers` file. Keying by printing id is unchanged.
 */
export function cardImageUrl(printingId: string, width: ImageWidth): string {
	return `/card-art/${printingId}/${width}.webp`;
}

/**
 * The card detail page's printing-chooser query param — shared between its
 * `+page.server.ts` (resolves it per request, for Open Graph tags a non-JS crawler needs
 * correct on the very first response) and its `.svelte` file's own client-side chooser (which
 * re-resolves it reactively on every shallow navigation, without a server round trip). One
 * constant so the two can't drift apart on the param name.
 */
export const PRINTING_PARAM = 'printing';

/**
 * The `?printing=` suffix for a link to `card`'s detail page that should land on `printing`
 * specifically — `''` for the Default Printing, since that's the param's absent state
 * (`+page.svelte`'s `choose()` deletes it for the same reason: one canonical URL per card).
 *
 * Anywhere a `Printing` is shown that isn't necessarily the Default one — a Set page's grid, a
 * filtered `/cards` tile, the detail pane — linking to just `/cards/[slug]` would silently swap
 * back to the Default Printing's art on arrival, which is a worse deep link than none at all.
 */
export function printingQuery(card: Card, printing: Printing): string {
	return printing.id === card.printings[0].id
		? ''
		: `?${PRINTING_PARAM}=${encodeURIComponent(printing.key)}`;
}

/** A `srcset` across every mirrored tier, so the browser picks by rendered size. */
export function cardImageSrcset(printingId: string): string {
	return IMAGE_WIDTHS.map((width) => `${cardImageUrl(printingId, width)} ${width}w`).join(', ');
}

/**
 * The printed card's own Cost badge always shows two digits, left-padded with `0` — this matches
 * that, so any rendering of Cost (badge art or plain stat) agrees with what's actually printed.
 * `null` cost is still `—`, never `'00'` — it means Cost does not apply to this Card at all, a
 * different fact than "costs zero".
 */
export function formatCost(cost: number | null): string {
	return cost === null ? '—' : String(cost).padStart(2, '0');
}
