import { describe, expect, it } from 'vitest';
import type { LineRow } from '#lib/tournaments/meta.js';
import { groupByEvent, ordinal, recordText, teamLines, type ResultRow } from './tournaments.js';

const row = (overrides: Partial<ResultRow>): ResultRow => ({
	eventId: 1,
	eventName: 'Event 1',
	startsAt: new Date(0),
	kind: 'Showdown',
	playerCount: 16,
	memberId: 'ana',
	member: 'ana',
	meleeName: 'Ana',
	rank: 1,
	wins: 4,
	losses: 0,
	draws: 0,
	deckGuid: null,
	deckName: null,
	legendLine: null,
	...overrides
});
const line = (key: string, decks: number, matchWins = 0, matchLosses = 0): LineRow => ({
	line: key,
	decks,
	matchWins,
	matchLosses,
	matchDraws: 0,
	top8: 0,
	top64: 0,
	wins: 0,
	dayTwo: 0,
	dayTwoOf: 0,
	cut: 0,
	cutOf: 0,
	best: 1
});

describe('recordText', () => {
	it('shows draws only when there were some', () => {
		expect(recordText({ wins: 3, losses: 1, draws: 0 })).toBe('3-1');
		expect(recordText({ wins: 3, losses: 1, draws: 2 })).toBe('3-1-2');
	});
});

describe('ordinal', () => {
	it.each([
		[1, '1st'],
		[2, '2nd'],
		[3, '3rd'],
		[4, '4th'],
		[11, '11th'],
		[12, '12th'],
		[13, '13th'],
		[21, '21st'],
		[22, '22nd'],
		[101, '101st'],
		[111, '111th']
	])('%i is %s', (n, text) => expect(ordinal(n)).toBe(text));
});

describe('groupByEvent', () => {
	it('groups in order, splits a line into Legends, and treats no deck as no Legends', () => {
		const events = groupByEvent([
			row({ eventId: 2, eventName: 'B', memberId: 'ana', legendLine: 'a+b+c' }),
			row({ eventId: 2, eventName: 'B', memberId: 'bo', rank: 5 }),
			row({ eventId: 1, eventName: 'A', memberId: 'ana' })
		]);
		expect(events.map((event) => [event.eventId, event.results.length])).toEqual([
			[2, 2],
			[1, 1]
		]);
		expect(events[0].results[0].legends).toEqual(['a', 'b', 'c']);
		expect(events[0].results[1].legends).toEqual([]);
	});

	it('is empty for no rows', () => {
		expect(groupByEvent([])).toEqual([]);
	});
});

describe('teamLines', () => {
	it('lists the Team’s lines most-played first, beside each line’s share of the whole field', () => {
		const lines = teamLines(
			[line('a+b+c', 3, 6, 2), line('d+e+f', 1, 1, 1)],
			[line('a+b+c', 20), line('d+e+f', 5), line('g+h+i', 75)]
		);
		expect(lines.map((l) => l.key)).toEqual(['a+b+c', 'd+e+f']);
		expect(lines[0]).toMatchObject({ decks: 3, share: 0.75, fieldShare: 0.2, matches: 8 });
		expect(lines[0].winRate).toBe(0.75);
		expect(lines[1].fieldShare).toBe(0.05);
	});

	it('says 0 for a line nobody else ran, and copes with an empty field', () => {
		expect(teamLines([line('a+b+c', 1)], [])[0].fieldShare).toBe(0);
		expect(teamLines([line('a+b+c', 1)], [line('x+y+z', 4)])[0].fieldShare).toBe(0);
	});
});
