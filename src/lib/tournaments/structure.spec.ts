import { describe, expect, it } from 'vitest';
import { structureOf, type StructureMatch } from './structure.ts';

/** Players paired in order: 1 v 2, 3 v 4 …; the first of each pair wins, 2-0. */
const round = (
	number: number,
	ids: number[]
): (StructureMatch & {
	tournamentId: number;
	gamesA: number;
	gamesB: number;
	draws: number;
	kind: 'played';
})[] =>
	Array.from({ length: Math.floor(ids.length / 2) }, (_, index) => ({
		tournamentId: 1,
		round: number,
		playerA: ids[index * 2],
		playerB: ids[index * 2 + 1],
		gamesA: 2,
		gamesB: 0,
		draws: 0,
		kind: 'played' as const
	}));
const range = (from: number, to: number) =>
	Array.from({ length: to - from + 1 }, (_, i) => from + i);
const names = (swiss: number, ...playoff: string[]) => [
	...Array.from({ length: swiss }, (_, i) => ({ number: i + 1, name: `Round ${i + 1}` })),
	...playoff.map((name, i) => ({ number: swiss + i + 1, name }))
];

describe('structureOf', () => {
	it('reads a one-day event with ordinary attrition as one day with a cut', () => {
		const matches = [
			...round(1, range(1, 64)),
			...round(2, range(1, 60)),
			...round(3, range(1, 56)),
			...round(4, [1, 2, 3, 4, 5, 6, 7, 8]),
			...round(5, [1, 3, 5, 7])
		];
		expect(structureOf(names(3, 'Top 8', 'Quarterfinals'), matches)).toEqual({
			dayTwoRound: null,
			dayTwoPlayers: null,
			dayTwoPoints: null,
			cutSize: 8
		});
	});

	it('finds the cut to Day 2: far fewer matches, played by players from the round before (465376)', () => {
		const matches = [
			...round(1, range(1, 100)),
			...round(2, range(1, 96)),
			...round(3, range(1, 92)),
			...round(4, range(1, 30)),
			...round(5, range(1, 30)),
			...round(6, [1, 2, 3, 4, 5, 6, 7, 8]),
			...round(7, [1, 3, 5, 7])
		];
		expect(structureOf(names(5, 'Top 8', 'Semifinals'), matches)).toMatchObject({
			dayTwoRound: 4,
			dayTwoPlayers: 30,
			cutSize: 8
		});
	});

	it('does not take a handful of matches halving for a second day', () => {
		const matches = [...round(1, range(1, 12)), ...round(2, range(1, 4))];
		expect(structureOf(names(2), matches).dayTwoRound).toBeNull();
	});

	it('does not take a smaller round of different players for Day 2', () => {
		const matches = [...round(1, range(1, 100)), ...round(2, range(101, 130))];
		expect(structureOf(names(2), matches).dayTwoRound).toBeNull();
	});

	it('has no cut size without a playoff', () => {
		expect(
			structureOf(names(2), [...round(1, range(1, 8)), ...round(2, range(1, 8))]).cutSize
		).toBeNull();
	});
});

describe('the points needed for Day 2', () => {
	it('is the fewest points among the players who made it, from the rounds before it', () => {
		// The first player of each pairing wins 2-0, so over two rounds of the same pairings every odd id has 6 points.
		const odds = range(1, 100).filter((id) => id % 2 === 1);
		const matches = [
			...round(1, range(1, 100)),
			...round(2, range(1, 100)),
			...round(3, odds.slice(0, 40))
		];
		expect(structureOf(names(3), matches)).toMatchObject({ dayTwoRound: 3, dayTwoPoints: 6 });
	});

	it('is null for a one-day event', () => {
		expect(structureOf(names(1), round(1, range(1, 8))).dayTwoPoints).toBeNull();
	});
});
