/**
 * How the tournament pages name things. Turns the slugs `EventView` carries into the Cards the
 * dataset knows, and a Legend's full name into the short one a row has room for.
 */
import { legendBaseName } from '../cards/derive.ts';
import { dataset } from '../cards/index.ts';
import type { Color } from '../cards/vocabulary.ts';

const bySlug = new Map(dataset.cards.map((card) => [card.slug, card]));

export const cardOf = (slug: string) => bySlug.get(slug);

/** Whether the dataset has a Legend by this slug. */
export const isLegend = (slug: string) => bySlug.get(slug)?.cardType === 'Legend';

/** A Legend line's key: three card slugs joined by `+`. Anything else is not a line. */
export const LINE = /^[a-z0-9-]{1,80}(\+[a-z0-9-]{1,80}){2}$/;

/**
 * Whether a Legend line (`a+b+c`) could be one: every part a Legend the dataset knows, none repeated. A
 * well-formed line that fails this is one nobody can have played, so no query needs to ask. The order of the
 * parts is not checked: how a stored line is sorted is the writer's business, and a miss here only costs a
 * query.
 */
export function isPossibleLine(line: string): boolean {
	const slugs = line.split('+');
	return new Set(slugs).size === slugs.length && slugs.every(isLegend);
}

/** What each Legend provides today: the RAM a letter of the `YYR` shorthand stands for. */
export const RAM_PER_LEGEND = dataset.ramPerLegend;

/** A Card's full name, or its slug for one the dataset doesn't have (a newer set than our data). */
export const cardName = (slug: string) => bySlug.get(slug)?.name ?? slug;

/** A Legend's name without its subtitle: `Adam Smasher`, not `Adam Smasher: Ender of Legends`. */
export function legendShort(slug: string): string {
	const card = bySlug.get(slug);
	return card ? legendBaseName(card) : slug;
}

export const legendNames = (slugs: readonly string[]) => slugs.map(legendShort).join(' · ');

/** `Nov 16, 2026`, in UTC: Melee's dates are UTC, and a viewer's timezone shouldn't move an event's day. */
export const formatDate = (ms: number) =>
	new Date(ms).toLocaleDateString('en-US', {
		month: 'short',
		day: 'numeric',
		year: 'numeric',
		timeZone: 'UTC'
	});

const COLOUR_ORDER: readonly Color[] = ['Red', 'Yellow', 'Green', 'Blue'];

/**
 * An event's Legend picks as colour segments, as percent widths, for a field-composition bar. A Legend
 * the dataset doesn't know contributes nothing: a colour we can't state would be a guess.
 */
export function fieldByColour(counts: readonly { slug: string; decks: number }[]) {
	const by = new Map<Color, number>();
	for (const { slug, decks } of counts) {
		const colour = bySlug.get(slug)?.color;
		if (colour) by.set(colour, (by.get(colour) ?? 0) + decks);
	}
	const total = [...by.values()].reduce((a, b) => a + b, 0) || 1;
	return COLOUR_ORDER.filter((c) => by.has(c)).map((colour) => ({
		colour,
		width: ((by.get(colour) ?? 0) / total) * 100
	}));
}

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st: English ordinals, teens included. */
export function ordinal(n: number): string {
	const teen = n % 100 >= 11 && n % 100 <= 13;
	const suffix = teen
		? 'th'
		: (({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th');
	return `${n}${suffix}`;
}

/**
 * "Who and where" on one line without saying the same thing twice. An organizer is often also the
 * venue ("Holodex" at "Holodex"), or the venue extends it ("Nexus Entertainment" at "Nexus
 * Entertainment - Tempe"); then only the more specific one is shown.
 */
export function wherePlayed(organizer: string, venue: string | null): string {
	if (!venue) return organizer;
	const [o, v] = [organizer.toLowerCase(), venue.toLowerCase()];
	if (v.includes(o)) return venue;
	if (o.includes(v)) return organizer;
	return `${organizer} · ${venue}`;
}

/** How a win rate reads at a glance: green from 55%, red up to 45%, plain between, muted when there is none. */
export const winTone = (rate: number | null) =>
	rate === null
		? 'text-muted'
		: rate >= 0.55
			? 'text-card-green'
			: rate <= 0.45
				? 'text-card-red'
				: 'text-body';
