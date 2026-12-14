import { describe, expect, it } from 'vitest';
import type { GroupStat } from './meta.ts';
import { winShare } from './plot.ts';

const group = (
	key: string,
	decks: number,
	share: number,
	winRate: number | null,
	matches: number
) =>
	({
		key,
		legends: [],
		decks,
		share,
		winRate,
		matches,
		top8: 0,
		top64: 0,
		wins: 0,
		dayTwo: 0,
		dayTwoOf: 0,
		cut: 0,
		cutOf: 0,
		power: null,
		tier: null
	}) satisfies GroupStat;

describe('winShare', () => {
	it('leaves off decks with too few decks or no matches, and counts them', () => {
		const plot = winShare([
			group('big', 100, 0.5, 0.55, 300),
			group('few', 2, 0.01, 0.9, 6),
			group('idle', 50, 0.2, null, 0)
		]);
		expect(plot.points.map((p) => p.group.key)).toEqual(['big']);
		expect(plot.hidden).toBe(2);
	});

	it('draws the biggest first and sizes by area, so the biggest is radius 1', () => {
		const plot = winShare([group('a', 25, 0.1, 0.5, 80), group('b', 100, 0.4, 0.5, 300)]);
		expect(plot.points.map((p) => [p.group.key, p.radius])).toEqual([
			['b', 1],
			['a', 0.5]
		]);
	});

	it('puts a wide range around a short record, and always takes in 50% on the y axis', () => {
		const [short, long] = winShare([
			group('short', 10, 0.1, 0.7, 20),
			group('long', 10, 0.1, 0.7, 2000)
		]).points.sort((a, b) => a.group.matches - b.group.matches);
		expect(short.hi - short.lo).toBeGreaterThan(long.hi - long.lo);
		const { y } = winShare([
			group('top', 10, 0.1, 0.9, 2000),
			group('x', 10, 0.2, 0.8, 2000)
		]).domain;
		expect(y[0]).toBeLessThanOrEqual(0.5);
		expect(y[1]).toBeGreaterThanOrEqual(0.9);
	});

	it('copes with nothing to plot', () => {
		expect(winShare([]).points).toEqual([]);
	});
});
