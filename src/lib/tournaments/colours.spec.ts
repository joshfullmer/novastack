import { describe, expect, it } from 'vitest';
import { CARD_COLOURS, cssPaint, PALETTE, stopsFor } from './colours.ts';

describe('a RAM’s paint', () => {
	it('is a stop per colour, each at the middle of its share, the larger first', () => {
		// YYR is yellow 4, red 2: yellow spans 0–2/3 (middle 1/3), red 2/3–1 (middle 5/6).
		const stops = stopsFor('ram', 'yyyyrr', 0);
		expect(stops.map((s) => s.color)).toEqual([CARD_COLOURS.Yellow, CARD_COLOURS.Red]);
		expect(stops[0].at).toBeCloseTo(1 / 3, 9);
		expect(stops[1].at).toBeCloseTo(5 / 6, 9);
	});

	it('tells YYR from YYB: the same first colour, a different last', () => {
		expect(stopsFor('ram', 'yyyyrr', 0)[1].color).not.toBe(stopsFor('ram', 'yyyybb', 0)[1].color);
		expect(stopsFor('ram', 'yyyyrr', 0)[0].color).toBe(stopsFor('ram', 'yyyybb', 0)[0].color);
	});

	it('is one plain colour for a RAM of a single colour', () => {
		expect(stopsFor('ram', 'yyyyyy', 0)).toEqual([{ color: CARD_COLOURS.Yellow, at: 0.5 }]);
	});
});

describe('a set of Legends’ paint', () => {
	it('is the next palette colour, wrapping round', () => {
		expect(stopsFor('line', 'a+b+c', 0)).toEqual([{ color: PALETTE[0], at: 0 }]);
		expect(stopsFor('line', 'a+b+c', PALETTE.length + 2)[0].color).toBe(PALETTE[2]);
	});
});

describe('as CSS', () => {
	it('is the colour itself, or a left-to-right gradient', () => {
		expect(cssPaint([{ color: 'red', at: 0 }])).toBe('red');
		expect(
			cssPaint([
				{ color: 'red', at: 1 / 3 },
				{ color: 'blue', at: 5 / 6 }
			])
		).toBe('linear-gradient(90deg, red 33%, blue 83%)');
	});
});
