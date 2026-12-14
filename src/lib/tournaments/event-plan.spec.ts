import { describe, expect, it } from 'vitest';
import { eventPlan, sectionOf } from './event-plan.ts';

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

describe('eventPlan', () => {
	it('lays out the two days and the cut, as at the EOR Chicago main event', () => {
		expect(eventPlan(twoDay)).toEqual([
			{ label: 'Day 1', detail: '8 rounds · 1,715 players' },
			{ label: '18+ points', detail: 'to play Day 2' },
			{ label: 'Day 2', detail: '3 rounds · 211 players' },
			{ label: 'Top 16', detail: 'single elimination' }
		]);
	});

	it('leaves out what is not known: the points, the cut', () => {
		const plan = eventPlan({ ...twoDay, dayTwoPoints: null, cutSize: null });
		expect(plan?.map((step) => step.label)).toEqual(['Day 1', 'Day 2']);
	});

	it('has no plan for a one-day event, with a cut or not', () => {
		expect(eventPlan({ ...twoDay, dayTwoRound: null, dayTwoPlayers: null })).toBeNull();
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
