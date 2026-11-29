/**
 * The source API's shape → our model.
 *
 * Three normalizations carry real weight:
 *
 * 1. **The flattened printing fields are discarded.** `rarity`, `artist`, `set`,
 *    `print_number` and `image_url` are copies of one printing pushed onto the card. They are
 *    faithful copies of `printings[0]`, but *unrepresentative* — one card in four has a
 *    printing that contradicts them — so a rarity filter reading the card copy is silently
 *    wrong. See `docs/adr/0002-discard-the-flattened-printing-fields.md`.
 * 2. **RAM is split by card type.** One API field means opposite things: a Legend *provides*
 *    RAM, everything else *requires* it. A shared `ram` field makes the colored budget
 *    unwritable without a type check at every use site.
 * 3. **Keywords and flavour are derived from `rules_text`**, because the fields that should
 *    carry them are empty on every card.
 */
import { isTournamentLegal } from './derive.ts';
import type { Faq } from './faq.ts';
import { extractKeywords, splitRulesText, type SegmentContext } from './rules-text.ts';
import type { Card, NetdeckCard, NetdeckPrinting, Printing } from './schema.ts';
import { API_SET_CODE_TO_SET_ID, localeForApiSetCode } from './sets.ts';
import { DEFAULT_LOCALE } from './vocabulary.ts';

/**
 * Artist strings need whitespace folding before anything can render or sort them — one artist
 * is recorded with an embedded newline. Case variants and apparent typos are deliberately
 * *not* merged: those are judgement calls about identity, and artist is display-and-search
 * only, so a wrong merge costs more than a duplicate entry.
 */
export function normalizeArtist(artist: string): string {
	return artist.replace(/\s+/g, ' ').trim();
}

/**
 * Builds the lookups rules-text segmentation needs from the whole dataset — a card reference
 * can point at any card, so this cannot be done one card at a time.
 */
export function buildSegmentContext(cards: readonly NetdeckCard[]): SegmentContext {
	const slugByUpperName = new Map<string, string>();
	const classificationByUpper = new Map<string, string>();

	for (const card of cards) {
		// `display_name`, not `name` — see the note on `CardSchema.name` in schema.ts. A rules-text
		// reference is written against the full name a player sees, and only `display_name` has
		// stayed that across every observed API shape.
		slugByUpperName.set(card.display_name.toUpperCase(), card.slug);
		for (const classification of card.classifications) {
			classificationByUpper.set(classification.toUpperCase(), classification);
		}
	}

	return { slugByUpperName, classificationByUpper };
}

function normalizePrinting(
	raw: NetdeckPrinting,
	thumbhashes: ReadonlyMap<string, string>,
	revealedAt: ReadonlyMap<string, string>
): Printing {
	const setId = API_SET_CODE_TO_SET_ID[raw.set.code];
	if (setId === undefined) {
		throw new Error(
			`Unmapped API set code "${raw.set.code}" on printing ${raw.id}. ` +
				`Add it to API_SET_CODE_TO_SET_ID in src/lib/cards/sets.ts.`
		);
	}

	const thumbhash = thumbhashes.get(raw.id);
	if (thumbhash === undefined) {
		throw new Error(`No ThumbHash mirrored for printing ${raw.id} (${raw.collector_number}).`);
	}

	const revealed = revealedAt.get(raw.id);
	if (revealed === undefined) {
		throw new Error(`No reveal date for printing ${raw.id} (${raw.collector_number}).`);
	}

	const locale = localeForApiSetCode(raw.set.code);
	const key =
		locale === DEFAULT_LOCALE
			? `${setId}-${raw.collector_number}`
			: `${setId}-${raw.collector_number}-${locale.toUpperCase()}`;

	return {
		id: raw.id,
		collectorNumber: raw.collector_number,
		setId,
		key,
		locale,
		rarity: raw.rarity,
		artist: normalizeArtist(raw.artist),
		sourceImageUrl: raw.source_image_url,
		revealedAt: revealed,
		thumbhash
	};
}

export function normalizeCard(
	raw: NetdeckCard,
	ctx: SegmentContext,
	thumbhashes: ReadonlyMap<string, string>,
	revealedAt: ReadonlyMap<string, string>,
	faqsBySlug: ReadonlyMap<string, Faq[]> = new Map()
): Card {
	const isLegend = raw.card_type === 'Legend';
	const { rulesText, flavorText } = splitRulesText(raw.rules_text, ctx);
	const printings = raw.printings.map((printing) =>
		normalizePrinting(printing, thumbhashes, revealedAt)
	);

	const [defaultPrinting, ...rest] = printings;
	if (defaultPrinting === undefined) {
		throw new Error(
			`Card ${raw.slug} has no printings; the Default Printing cannot be guaranteed.`
		);
	}

	return {
		slug: raw.slug,
		name: raw.display_name,
		subtitle: raw.subname,
		color: raw.color,
		cardType: raw.card_type,
		cost: raw.cost,
		power: raw.power,
		ramRequired: isLegend ? null : raw.ram,
		ramProvided: isLegend ? raw.ram : null,
		eddiable: raw.is_eddiable,
		tournamentLegal: isTournamentLegal(raw.legality === 'legal', printings),
		classifications: raw.classifications,
		keywords: extractKeywords(raw.rules_text).keywords,
		rulesText,
		flavorText,
		rawRulesText: raw.rules_text,
		printings: [defaultPrinting, ...rest],
		faqs: faqsBySlug.get(raw.slug) ?? []
	};
}

export function normalizeCards(
	raw: readonly NetdeckCard[],
	thumbhashes: ReadonlyMap<string, string>,
	revealedAt: ReadonlyMap<string, string>,
	faqsBySlug: ReadonlyMap<string, Faq[]> = new Map()
): Card[] {
	const ctx = buildSegmentContext(raw);
	return raw
		.map((card) => normalizeCard(card, ctx, thumbhashes, revealedAt, faqsBySlug))
		.sort((a, b) => a.slug.localeCompare(b.slug));
}
