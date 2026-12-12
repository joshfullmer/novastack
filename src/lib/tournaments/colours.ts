/**
 * How a deck group is painted in a chart. A RAM wears its own colours, the ones its letters wear, as a gradient:
 * YYR holds yellow, then blends to red, in the proportion it has them, so YYR and YYB share a dominant colour but
 * end in different ones. A set of Legends has no RAM to wear, so it is one plain colour from a fixed palette.
 * Shared by the Trends lines and an event's meta-share pie.
 */
import type { Color } from '../cards/vocabulary.ts';
import { ramParts } from './ram.ts';

/** The game's colours, as the site paints them. */
export const CARD_COLOURS: Record<Color, string> = {
	Red: 'var(--color-card-red)',
	Yellow: 'var(--color-card-yellow)',
	Green: 'var(--color-card-green)',
	Blue: 'var(--color-card-blue)'
};

/** For Legends lines, which have no RAM colours: distinct hues at one lightness, so none outweighs another. */
export const PALETTE = [
	'oklch(76% 0.15 195)',
	'oklch(74% 0.17 27)',
	'oklch(82% 0.15 105)',
	'oklch(72% 0.15 150)',
	'oklch(72% 0.15 300)',
	'oklch(76% 0.14 60)',
	'oklch(74% 0.15 350)',
	'oklch(72% 0.14 250)'
] as const;

/** What a group with no colours of its own (the "Other" slice) is painted. */
export const NEUTRAL = 'oklch(45% 0.02 260)';

/** A colour stop, `at` in 0–1 along the group's paint; a group with one stop is a plain colour. */
export type Stop = { color: string; at: number };

/**
 * A group's stops, first colour first. A RAM is a stop per colour, each at its purest in the middle of its
 * share of the RAM and blending between; anything else is the `i`th palette colour.
 */
export function stopsFor(by: 'ram' | 'line', key: string, i: number): Stop[] {
	if (by !== 'ram') return [{ color: PALETTE[i % PALETTE.length], at: 0 }];
	const parts = ramParts(key);
	const total = parts.reduce((n, part) => n + part.amount, 0);
	let before = 0;
	return parts.map((part) => {
		const at = (before + part.amount / 2) / total;
		before += part.amount;
		return { color: CARD_COLOURS[part.colour], at };
	});
}

/** The same paint as a CSS background, for a swatch: a plain colour, or a gradient left to right. */
export const cssPaint = (stops: readonly Stop[]): string =>
	stops.length > 1
		? `linear-gradient(90deg, ${stops.map((stop) => `${stop.color} ${Math.round(stop.at * 100)}%`).join(', ')})`
		: stops[0].color;
