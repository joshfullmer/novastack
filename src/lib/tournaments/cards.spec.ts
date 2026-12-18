import { describe, expect, it } from 'vitest';
import { buildConversion, buildSwiss, MIN_CONVERSION_DECKS, swissRate } from './cards.ts';

describe('buildConversion', () => {
	const row = (slug: string, decks: number, dayTwo: number) => ({ slug, decks, dayTwo });

	it('drops cards with too few decks to say anything', () => {
		const rows = [
			row('few', MIN_CONVERSION_DECKS - 1, MIN_CONVERSION_DECKS - 1),
			row('enough', MIN_CONVERSION_DECKS, 1)
		];
		expect(buildConversion(rows).map((c) => c.slug)).toEqual(['enough']);
	});

	it('orders by rate, then the bigger sample, then the name', () => {
		const out = buildConversion([
			row('low', 20, 2),
			row('b', 10, 5),
			row('a', 10, 5),
			row('big', 40, 20),
			row('top', 10, 8)
		]);
		expect(out.map((c) => c.slug)).toEqual(['top', 'big', 'a', 'b', 'low']);
		expect(out[0]?.rate).toBeCloseTo(0.8);
	});
});

describe('buildSwiss', () => {
	const row = (slug: string, decks: number, won: number, lost: number, drawn = 0) => ({
		slug,
		decks,
		won,
		lost,
		drawn
	});

	it('scores a win 1 and a draw a half, and nothing for no matches', () => {
		expect(swissRate(row('a', 10, 6, 3, 2))).toBeCloseTo(7 / 11);
		expect(swissRate(row('a', 10, 0, 0, 0))).toBeNull();
	});

	it('drops thin samples and matchless cards, best record first', () => {
		const out = buildSwiss([
			row('few', MIN_CONVERSION_DECKS - 1, 9, 0),
			row('none', MIN_CONVERSION_DECKS, 0, 0),
			row('mid', 10, 5, 5),
			row('top', 10, 8, 2)
		]);
		expect(out.map((c) => c.slug)).toEqual(['top', 'mid']);
	});
});
