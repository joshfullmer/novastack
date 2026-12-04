/**
 * The field table for the query language — one row per `Predicate` leaf kind, keyed by the
 * keyword a reader types. This is the single source of truth for the parser *and* the `/syntax`
 * page's generated tables (spec §11): the page renders straight from `FIELDS`, so a new field or
 * alias can't be added to the parser without the page picking it up.
 *
 * Spec: `docs/spec/query-language.md` §3.
 */
import { PRINT_TREATMENTS } from '#lib/cards/derive.js';
import { CARD_TYPES, COLORS, KEYWORDS, RARITY_ORDER } from '#lib/cards/vocabulary.js';

export const FIELD_KINDS = [
	'color',
	'cardType',
	'keyword',
	'tag',
	'cost',
	'power',
	'ram',
	'eddiable',
	'tournamentLegal',
	'banned',
	'set',
	'rarity',
	'treatment',
	'owned',
	'copies',
	'bookmarked',
	'name',
	'rules',
	'text',
	'legends'
] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

export type ValueKind = 'enum' | 'string' | 'numeric' | 'boolean' | 'text' | 'legends';

export type FieldSpec = {
	kind: FieldKind;
	/** The canonical keyword chips always emit — `null` for bare-word text search. */
	canonical: string | null;
	aliases: readonly string[];
	value: ValueKind;
	/** `> < >= <=` and the chained-interval sugar. */
	comparisons: boolean;
	/** Accepts `none`/`has`. */
	nullable: boolean;
	/** The known enum values, in display order, for `value: 'enum'` fields. */
	enum?: readonly string[];
	/**
	 * Only exists where a Deck does — the deck editor. Everywhere else the keyword is not a field at
	 * all, so it degrades like any other unknown one (spec §6) rather than being a field that
	 * silently matches nothing. `lookupField` is where that is decided; `parse` opts in with
	 * `{ deck: true }`.
	 */
	deckOnly?: boolean;
};

export const FIELDS: readonly FieldSpec[] = [
	{
		kind: 'color',
		canonical: 'color',
		aliases: ['c'],
		value: 'enum',
		comparisons: false,
		nullable: false,
		enum: COLORS
	},
	{
		kind: 'cardType',
		canonical: 'type',
		aliases: ['t'],
		value: 'enum',
		comparisons: false,
		nullable: false,
		enum: CARD_TYPES
	},
	{
		kind: 'keyword',
		canonical: 'keyword',
		aliases: ['kw'],
		value: 'enum',
		comparisons: false,
		nullable: true,
		enum: KEYWORDS
	},
	{
		kind: 'tag',
		canonical: 'tag',
		aliases: [],
		value: 'string',
		comparisons: false,
		nullable: true
	},
	{
		kind: 'cost',
		canonical: 'cost',
		aliases: [],
		value: 'numeric',
		comparisons: true,
		nullable: true
	},
	{
		kind: 'power',
		canonical: 'power',
		aliases: ['pow'],
		value: 'numeric',
		comparisons: true,
		nullable: true
	},
	{
		kind: 'ram',
		canonical: 'ram',
		aliases: [],
		value: 'numeric',
		comparisons: true,
		nullable: true
	},
	{
		kind: 'eddiable',
		canonical: 'eddiable',
		aliases: ['ed'],
		value: 'boolean',
		comparisons: false,
		nullable: false
	},
	{
		// The source API's own `legality`, narrowed to Cards printed in a Legal Set — see
		// `Card.tournamentLegal` (`#lib/cards/schema.ts`) and CONTEXT.md's "Tournament Legal".
		kind: 'tournamentLegal',
		canonical: 'legal',
		aliases: [],
		value: 'boolean',
		comparisons: false,
		nullable: false
	},
	{
		// On Night City's Most Wanted *today* (`#lib/cards/most-wanted.ts`) — not "announced", not
		// "lifted", and not the same as `legal:false`, which also holds cards that were never legal.
		kind: 'banned',
		canonical: 'banned',
		aliases: [],
		value: 'boolean',
		comparisons: false,
		nullable: false
	},
	{
		kind: 'set',
		canonical: 'set',
		aliases: ['s'],
		value: 'string',
		comparisons: false,
		nullable: false
	},
	{
		kind: 'rarity',
		canonical: 'rarity',
		aliases: ['r'],
		value: 'enum',
		comparisons: true,
		nullable: false,
		enum: RARITY_ORDER
	},
	{
		/**
		 * Print Treatment (`CONTEXT.md`) — retail or the Kickstarter-only beta run, read off the
		 * Collector Number's `β` prefix. Per-printing like Set and Rarity, so `rarity:iconic
		 * treatment:retail` means a printing that is both.
		 */
		kind: 'treatment',
		canonical: 'treatment',
		aliases: ['tr'],
		value: 'enum',
		comparisons: false,
		nullable: false,
		enum: PRINT_TREATMENTS
	},
	{
		/**
		 * Owned Count — how many copies of a Printing the viewer holds (`CONTEXT.md`).
		 *
		 * Numeric rather than boolean, so the question a collection tracker exists to answer —
		 * "where am I short of a playset?" — is expressible as `owned<4`. `owned:yes`/`owned:no`
		 * are parser-level sugar for `owned>=1` / `owned:0`, matching the syntax people already
		 * type on other trackers.
		 *
		 * `nullable: false`: zero is a real answer, so there is no null bucket and no
		 * `none`/`has`. Unlike Cost, a Printing is never "unknown", only owned zero times.
		 */
		kind: 'owned',
		canonical: 'owned',
		aliases: ['have'],
		value: 'numeric',
		comparisons: true,
		nullable: false
	},
	{
		/**
		 * Copies of *this Printing* — `owned:` without the roll-up to the Card.
		 *
		 * A second field rather than a mode of `owned:`, because the two answer genuinely
		 * different questions and neither one can stand in for the other: `owned:0` is "a Card I
		 * don't have", `copies:0` is "an art I don't have". Per-printing is the right scope for a
		 * checklist and the wrong one for a Card grid, where §4's existential match makes it true
		 * of nearly everything — so the language offers both and says which is which, rather than
		 * silently meaning one thing on `/cards` and another on `/collection`.
		 *
		 * Same shape as `owned:` otherwise: numeric, comparable, no null bucket, `yes`/`no` sugar.
		 */
		kind: 'copies',
		canonical: 'copies',
		aliases: [],
		value: 'numeric',
		comparisons: true,
		nullable: false
	},
	{
		/**
		 * A Card flagged for consideration in *this* Deck (`CONTEXT.md`, Bookmark) — a boolean per
		 * Card, `yes`/`no`, never null. Deck-only: a Bookmark belongs to a Deck, so outside the editor
		 * there is nothing for it to mean.
		 */
		kind: 'bookmarked',
		canonical: 'bookmarked',
		aliases: [],
		value: 'boolean',
		comparisons: false,
		nullable: false,
		deckOnly: true
	},
	{
		// `name:none`/`name:has` parse but always drop as inapplicable (spec §3.4) — no card
		// ever has an empty name — so `nullable` is false here, not just syntactically accepted.
		kind: 'name',
		canonical: 'name',
		aliases: [],
		value: 'text',
		comparisons: false,
		nullable: false
	},
	{
		kind: 'rules',
		canonical: 'rules',
		aliases: [],
		value: 'text',
		comparisons: false,
		nullable: true
	},
	// Bare words carry no keyword at all — never looked up by name, only produced directly by
	// the parser when a clause has no `field:` prefix. `none`/`has` have no special meaning for
	// a bare word at all — "none" typed alone is a literal search term, not a presence test.
	{
		kind: 'text',
		canonical: null,
		aliases: [],
		value: 'text',
		comparisons: false,
		nullable: false
	},
	{
		kind: 'legends',
		canonical: 'legends',
		aliases: [],
		value: 'legends',
		comparisons: false,
		nullable: false
	}
];

/** Every field kind eligible for `> < >= <=` and the chained-interval sugar (spec §3.2). */
export const COMPARABLE_FIELDS: readonly FieldKind[] = FIELDS.filter((f) => f.comparisons).map(
	(f) => f.kind
);

/** Case-insensitive keyword → field kind, built once. Bare text has no entry here. */
const KEYWORD_LOOKUP: ReadonlyMap<string, FieldKind> = new Map(
	FIELDS.flatMap((field) =>
		field.canonical === null
			? []
			: [field.canonical, ...field.aliases].map((k) => [k, field.kind] as const)
	)
);

export function lookupField(keyword: string, deck = false): FieldKind | null {
	const kind = KEYWORD_LOOKUP.get(keyword.toLowerCase()) ?? null;
	if (kind === null) return null;
	return deck || !fieldSpec(kind).deckOnly ? kind : null;
}

export function fieldSpec(kind: FieldKind): FieldSpec {
	// FIELDS is exhaustive over FieldKind by construction, so this never actually returns
	// undefined — `find` just can't express that in its own type.
	const spec = FIELDS.find((f) => f.kind === kind);
	if (spec === undefined) throw new Error(`unreachable: no FieldSpec for ${kind}`);
	return spec;
}
