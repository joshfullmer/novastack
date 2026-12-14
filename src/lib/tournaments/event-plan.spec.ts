import { describe, expect, it } from 'vitest';
import { sectionDetail, sectionOf } from './event-plan.ts';

const rounds = [
	...Array.from({ length: 11 }, (_, i) => ({ number: i + 1, name: `Round ${i + 1}` })),
	{ number: 12, name: 'Top 16' },
	{ number: 13, name: 'Quarterfinals' },
	{ number: 14, name: 'Semifinals' },
	{ number: 15, name: 'Finals' }
];
const twoDay = {
	rounds,
	playerCount: 1715,
	dayTwoRound: 9,
	dayTwoPlayers: 211,
	dayTwoPoints: 18,
	cutSize: 16
};

describe('sectionDetail', () => {
	it('says who played each part of the EOR Chicago main event', () => {
		expect(
			(['Day 1', 'Day 2', 'Top cut'] as const).map((section) => sectionDetail(section, twoDay))
		).toEqual(['1,715 players', '211 players with 18+ points', 'Top 16']);
	});

	it('leaves out what is not known: the points, the cut', () => {
		const event = { ...twoDay, dayTwoPoints: null, cutSize: null };
		expect(sectionDetail('Day 2', event)).toBe('211 players');
		expect(sectionDetail('Top cut', event)).toBeNull();
	});
});

describe('sectionOf', () => {
	it('names the part of a two-day event a round is in', () => {
		expect(rounds.map((round) => sectionOf(round, twoDay))).toEqual([
			...Array(8).fill('Day 1'),
			...Array(3).fill('Day 2'),
			...Array(4).fill('Top cut')
		]);
	});

	it('is null for an event with one day', () => {
		expect(sectionOf(rounds[0], { dayTwoRound: null })).toBeNull();
	});
});
