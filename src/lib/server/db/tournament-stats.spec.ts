/**
 * The meta aggregates, run for real: the actual queries over a SQLite built from our migrations, against
 * a world small enough to count by hand. Every expected number below is worked out in the comments.
 *
 * Three Legend lines: X = a+b+c, Y = a+b+d, Z = e+f+g.
 *
 *   Nov 15, event 1 (4 players)            Nov 16, event 2 (3 players)
 *   P1 rank 1  3-0  X                      P5 rank 1  2-0  Y
 *   P2 rank 2  2-1  X                      P6 rank 2  1-1  X
 *   P3 rank 3  1-2  Y                      P7 rank 3  0-2  (no deck)
 *   P4 rank 4  0-3  Z
 */
import { describe, expect, it } from 'vitest';
import { MATRIX_SIZE } from '#lib/tournaments/meta.js';
import { ALL_TIME, type Period, ANY_EVENTS } from '#lib/tournaments/period.js';
import {
	getEventKinds,
	getLines,
	getDailyRows,
	getMatchupMatches,
	getMeta,
	getMetas,
	getMirrorGroups,
	getMirrorRows
} from './tournament-stats.js';
import { createTestDb } from './test-db.js';
import { seedEvent } from './test-seed.js';
import { world as buildWorld, X, X_RAM, Y, Y_RAM } from './test-world.js';

const world = () => buildWorld().db;

describe('getMeta, all time', () => {
	it('counts decks per Legend line and ranks them, ignoring the player with no deck', async () => {
		const meta = await getMeta(world(), ALL_TIME);
		expect(meta.decks).toBe(6); // D1..D6: P7 has no deck
		// X: D1 D2 D6; Y: D3 D5; Z: D4
		expect(meta.byLine.map((g) => [g.key, g.decks])).toEqual([
			['a+b+c', 3],
			['a+b+d', 2],
			['e+f+g', 1]
		]);
		expect(meta.byLine.map((g) => g.share)).toEqual([3 / 6, 2 / 6, 1 / 6]);
	});

	it('recovers each line’s Legends from its key', async () => {
		const meta = await getMeta(world(), ALL_TIME);
		expect(meta.byLine[0].legends).toEqual(['a', 'b', 'c']);
	});

	it('works out match win rate, top 8 and event wins per line', async () => {
		const [x, y, z] = (await getMeta(world(), ALL_TIME)).byLine;
		// X: matches won 3+2+1 = 6, lost 0+1+1 = 2  -> 6/8; all three in the top 8; D1 won event 1
		expect(x).toMatchObject({ matches: 8, winRate: 6 / 8, top8: 3, wins: 1 });
		// Y: won 1+2 = 3, lost 2+0 = 2 -> 3/5; D5 won event 2
		expect(y).toMatchObject({ matches: 5, winRate: 3 / 5, top8: 2, wins: 1 });
		// Z: 0-3
		expect(z).toMatchObject({ matches: 3, winRate: 0, top8: 1, wins: 0 });
	});

	it('counts a deck once per Legend when grouping by Legend', async () => {
		const meta = await getMeta(world(), ALL_TIME);
		const by = new Map(meta.byLegend.map((g) => [g.key, g]));
		// a and b are in X (3 decks) and Y (2 decks); c only X; d only Y; e f g only Z
		expect([...by.keys()].sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
		expect(by.get('a')).toMatchObject({ decks: 5, legends: ['a'], matches: 13 }); // 9 won + 4 lost
		expect(by.get('a')?.winRate).toBeCloseTo(9 / 13);
		expect(by.get('c')?.decks).toBe(3);
		expect(by.get('e')?.decks).toBe(1);
	});

	it('builds the matchup matrix from decks of different lines, both ways round', async () => {
		const meta = await getMeta(world(), ALL_TIME);
		expect(meta.matrixLines).toEqual(['a+b+c', 'a+b+d', 'e+f+g']);
		const cell = (a: string, b: string) => meta.matrix.find((c) => c.a === a && c.b === b);
		// X v Y: X won 1 of 3 (R1 won; R3 lost; event 2 lost)
		expect(cell('a+b+c', 'a+b+d')).toMatchObject({ matches: 3, winRate: 1 / 3 });
		expect(cell('a+b+d', 'a+b+c')).toMatchObject({ matches: 3, winRate: 2 / 3 });
		// X v Z: X won both
		expect(cell('a+b+c', 'e+f+g')).toMatchObject({ matches: 2, winRate: 1 });
		expect(cell('e+f+g', 'a+b+c')).toMatchObject({ matches: 2, winRate: 0 });
		// Y v Z: Y won the one
		expect(cell('a+b+d', 'e+f+g')).toMatchObject({ matches: 1, winRate: 1 });
	});

	it('gives each row its overall win rate against the whole field', async () => {
		const meta = await getMeta(world(), ALL_TIME);
		const total = (key: string) => meta.matrixTotals.find((t) => t.key === key);
		// X met Y three times (won 1) and Z twice (won both); Y met X three times (won 2) and Z once (won it); Z lost all three
		expect(total('a+b+c')).toEqual({ key: 'a+b+c', matches: 5, winRate: 3 / 5 });
		expect(total('a+b+d')).toEqual({ key: 'a+b+d', matches: 4, winRate: 3 / 4 });
		expect(total('e+f+g')).toEqual({ key: 'e+f+g', matches: 3, winRate: 0 });
	});

	it('counts the Swiss rounds, or only the playoff, in the matrix', async () => {
		const { db, sqlite } = buildWorld();
		// Event 1's last round is its playoff: "Round 3" becomes "Finals". It holds X v Z (X won) and X v Y (Y won).
		sqlite.exec(
			"UPDATE tournament_rounds SET name = 'Finals' WHERE tournament_id = 1 AND number = 3"
		);
		const scope = { legends: false, rams: false, matchups: 'line' } as const;
		const [all, swiss, cut] = await Promise.all(
			(['all', 'swiss', 'cut'] as const).map((phase) => getMeta(db, ALL_TIME, { ...scope, phase }))
		);
		const cell = (meta: typeof all, a: string, b: string) =>
			meta.matrix.find((c) => c.a === a && c.b === b);
		expect(cell(cut, 'a+b+c', 'e+f+g')).toMatchObject({ matches: 1, winRate: 1 });
		expect(cell(cut, 'a+b+c', 'a+b+d')).toMatchObject({ matches: 1, winRate: 0 });
		expect(cut.crossMatches).toBe(2);
		expect(cell(cut, 'e+f+g', 'a+b+d')).toMatchObject({ matches: 0, winRate: null });
		// Every match is in one phase or the other
		expect(swiss.crossMatches + cut.crossMatches).toBe(all.crossMatches);
		expect(swiss.crossMatchesTotal + cut.crossMatchesTotal).toBe(all.crossMatchesTotal);
		expect(cell(swiss, 'a+b+c', 'e+f+g')).toMatchObject({ matches: 1 });
	});

	it('splits an event’s Swiss rounds at its second day, and offers that split only where one exists', async () => {
		const { db, sqlite } = buildWorld();
		const scope = { legends: false, rams: false, matchups: 'line' } as const;
		const at = (phase: 'swiss' | 'day1' | 'day2') => getMeta(db, ALL_TIME, { ...scope, phase });
		expect((await at('swiss')).dayTwoEvents).toBe(0);
		// No second day: every Swiss round is Day 1, and there is no Day 2.
		expect((await at('day1')).crossMatches).toBe((await at('swiss')).crossMatches);
		expect((await at('day2')).crossMatches).toBe(0);

		// Event 1 now ran two days, the second from round 3 (X v Z, X won; X v Y, Y won).
		sqlite.exec('UPDATE tournaments SET day_two_round = 3 WHERE id = 1');
		const [swiss, day1, day2] = await Promise.all([at('swiss'), at('day1'), at('day2')]);
		expect(swiss.dayTwoEvents).toBe(1);
		expect(day2.crossMatches).toBe(2);
		expect(day1.crossMatches + day2.crossMatches).toBe(swiss.crossMatches);
		const cell = (a: string, b: string) => day2.matrix.find((c) => c.a === a && c.b === b);
		expect(cell('a+b+c', 'e+f+g')).toMatchObject({ matches: 1, winRate: 1 });
		expect(cell('a+b+c', 'a+b+d')).toMatchObject({ matches: 1, winRate: 0 });
	});

	it('counts decks that made Day 2 and the cut, out of those at events that had them', async () => {
		const { db, sqlite } = buildWorld();
		// Event 1: Day 2 for the top 3, a top-2 cut. Event 2 is a one-day event with neither.
		sqlite.exec('UPDATE tournaments SET day_two_players = 3, cut_size = 2 WHERE id = 1');
		const [x, y, z] = (await getMeta(db, ALL_TIME)).byLine;
		// X: D1 (rank 1) and D2 (rank 2) in event 1 made both; D6 is at event 2 and is in no denominator
		expect(x).toMatchObject({ dayTwo: 2, dayTwoOf: 2, cut: 2, cutOf: 2 });
		// Y: D3 (rank 3) made Day 2 but not the cut; D5 is at event 2
		expect(y).toMatchObject({ dayTwo: 1, dayTwoOf: 1, cut: 0, cutOf: 1 });
		// Z: D4 (rank 4) made neither
		expect(z).toMatchObject({ dayTwo: 0, dayTwoOf: 1, cut: 0, cutOf: 1 });
	});

	it('counts decks that finished in the top 64', async () => {
		const { db, sqlite } = buildWorld();
		// Z's D4 (event 1, rank 4) fell to 65th; everything else is still inside the 64.
		sqlite.exec("UPDATE standings SET rank = 65 WHERE deck_guid = 'D4'");
		const [x, y, z] = (await getMeta(db, ALL_TIME)).byLine;
		expect(x).toMatchObject({ decks: 3, top64: 3 });
		expect(y).toMatchObject({ decks: 2, top64: 2 });
		expect(z).toMatchObject({ decks: 1, top64: 0 });
	});

	it('counts only matches between two top 64 finishers when asked for the top 64', async () => {
		const { db, sqlite } = buildWorld();
		// Z's D4 fell to 65th, so its three matches (two against X, one against Y) are out; X v Y's three stay.
		sqlite.exec("UPDATE standings SET rank = 65 WHERE deck_guid = 'D4'");
		const scope = { legends: false, rams: false, matchups: 'line' } as const;
		const meta = await getMeta(db, ALL_TIME, { ...scope, phase: 'top64' });
		expect(meta.crossMatches).toBe(3);
		expect(meta.crossMatchesTotal).toBe(3);
		expect(meta.matrix.find((c) => c.a === 'a+b+c' && c.b === 'a+b+d')).toMatchObject({
			matches: 3,
			winRate: 1 / 3
		});
		expect(meta.matrix.find((c) => c.a === 'a+b+c' && c.b === 'e+f+g')).toMatchObject({
			matches: 0,
			winRate: null
		});
		expect(meta.matrixTotals.find((t) => t.key === 'e+f+g')).toMatchObject({
			matches: 0,
			winRate: null
		});
	});

	it('leaves mirrors, byes and matches with a deck-less player out of the matrix', async () => {
		const meta = await getMeta(world(), ALL_TIME);
		// 6 cross-deck matches; not the X mirror, the no-deck player's match, or the bye
		expect(meta.crossMatches).toBe(6);
		expect(meta.crossMatchesTotal).toBe(6); // all three lines are in the matrix
		expect(meta.matrix.find((c) => c.a === 'a+b+c' && c.b === 'a+b+c')).toMatchObject({
			matches: 0,
			winRate: null
		});
	});
});

describe('getMatchupMatches', () => {
	const between = (a: string, b: string, phase: 'all' | 'cut' = 'all', page = 1) =>
		getMatchupMatches(world(), ALL_TIME, 'line', { a, b }, phase, page);

	it('lists the matches behind a cell, from the first group’s side', async () => {
		const x = await between('a+b+c', 'a+b+d');
		// The matrix says X won 1 of these 3 (see above), newest event first.
		expect(x).toMatchObject({ total: 3, page: 1, pages: 1 });
		expect(x.rows.map((m) => m.eventId)).toEqual([2, 1, 1]);
		expect(x.rows.filter((m) => m.gamesA > m.gamesB)).toHaveLength(1);
		const y = await between('a+b+d', 'a+b+c');
		expect(y.rows.filter((m) => m.gamesA > m.gamesB)).toHaveLength(2);
		expect(y.rows.map((m) => m.a.name)).not.toEqual(x.rows.map((m) => m.a.name));
	});

	it('matches the cell’s own count, and is empty for a pair that never met', async () => {
		const meta = await getMeta(world(), ALL_TIME);
		for (const cell of meta.matrix.filter((c) => c.a !== c.b)) {
			expect((await between(cell.a, cell.b)).total).toBe(cell.matches);
		}
		expect(await between('a+b+c', 'nope')).toMatchObject({ rows: [], total: 0, pages: 1 });
	});

	it('serves a page past the end as the last', async () => {
		expect(await between('a+b+c', 'a+b+d', 'all', 9)).toMatchObject({ page: 1, total: 3 });
	});
});

describe('getMeta, by RAM', () => {
	it('groups decks by what their Legends provide together, one group per RAM', async () => {
		const meta = await getMeta(world(), ALL_TIME);
		// X (3 decks) is rryyyy, Y (2) is rrrryy, Z (1) is bbbbgg.
		expect(meta.byRam.map((g) => [g.key, g.decks])).toEqual([
			['rryyyy', 3],
			['rrrryy', 2],
			['bbbbgg', 1]
		]);
		expect(meta.byRam[0]).toMatchObject({ legends: [], winRate: 6 / 8, top8: 3, wins: 1 });
		expect(meta.byRam.map((g) => g.share)).toEqual([3 / 6, 2 / 6, 1 / 6]);
	});

	it('keeps YYR and RRY apart, though both are Red and Yellow', async () => {
		const meta = await getMeta(world(), ALL_TIME);
		expect(meta.byRam.filter((g) => g.key.includes('y') && g.key.includes('r'))).toHaveLength(2);
	});

	it('leaves out decks whose RAM is unknown, and counts shares of the rest', async () => {
		const { db, sqlite } = createTestDb();
		seedEvent(sqlite, {
			id: 1,
			name: 'E',
			startsAt: '2026-11-15T12:00:00Z',
			players: [
				{
					id: 1,
					name: 'P1',
					rank: 1,
					wins: 1,
					losses: 0,
					deck: { guid: 'A', legends: X, ram: X_RAM }
				},
				{ id: 2, name: 'P2', rank: 2, wins: 0, losses: 1, deck: { guid: 'B', legends: Y } }
			],
			matches: [{ round: 1, a: 1, b: 2, gamesA: 2, gamesB: 0 }]
		});
		const meta = await getMeta(db, ALL_TIME);
		expect(meta.byRam.map((g) => [g.key, g.decks, g.share])).toEqual([['rryyyy', 1, 1]]);
		expect(meta.byLine).toHaveLength(2); // the lines are still known
	});

	it('draws the matrix over RAMs, where two lines with the same RAM are one deck and do not meet', async () => {
		const { db, sqlite } = createTestDb();
		// Two different Legend lines that both come to rryyyy (Smasher/River/Viktor, Smasher/River/Muamar),
		// and one rrrryy. P1 and P2 play the same RAM, so that match is a mirror.
		seedEvent(sqlite, {
			id: 1,
			name: 'E',
			startsAt: '2026-11-15T12:00:00Z',
			players: [
				{
					id: 1,
					name: 'P1',
					rank: 1,
					wins: 2,
					losses: 0,
					deck: { guid: 'A', legends: X, ram: X_RAM }
				},
				{
					id: 2,
					name: 'P2',
					rank: 2,
					wins: 1,
					losses: 1,
					deck: { guid: 'B', legends: ['a', 'b', 'm'], ram: X_RAM }
				},
				{
					id: 3,
					name: 'P3',
					rank: 3,
					wins: 0,
					losses: 2,
					deck: { guid: 'C', legends: Y, ram: Y_RAM }
				}
			],
			matches: [
				{ round: 1, a: 1, b: 2, gamesA: 2, gamesB: 0 },
				{ round: 2, a: 1, b: 3, gamesA: 2, gamesB: 0 },
				{ round: 3, a: 2, b: 3, gamesA: 2, gamesB: 1 }
			]
		});
		const byLine = await getMeta(db, ALL_TIME, { legends: false, rams: false, matchups: 'line' });
		expect(byLine.matrixLines).toHaveLength(3);
		expect(byLine.crossMatches).toBe(3);

		const byRam = await getMeta(db, ALL_TIME, { legends: false, rams: true, matchups: 'ram' });
		expect(byRam.matrixBy).toBe('ram');
		expect(byRam.matrixLines).toEqual(['rryyyy', 'rrrryy']);
		expect(byRam.crossMatches).toBe(2); // A and B beat C; A v B is a mirror
		expect(byRam.crossMatchesTotal).toBe(2);
		const cell = byRam.matrix.find((c) => c.a === 'rryyyy' && c.b === 'rrrryy');
		expect(cell).toMatchObject({ matches: 2, winRate: 1 });
	});
});

describe('getMeta, with more lines than the matrix draws', () => {
	const PLAYERS = MATRIX_SIZE + 2;
	// Two more players than the matrix has lines, each a different one-deck line meeting the next: a match
	// between decks of different lines for every pair of neighbours, but the matrix draws only MATRIX_SIZE.
	function crowded() {
		const { db, sqlite } = createTestDb();
		seedEvent(sqlite, {
			id: 1,
			name: 'Crowded',
			startsAt: '2026-11-15T12:00:00Z',
			players: Array.from({ length: PLAYERS }, (_, i) => ({
				id: i + 1,
				name: `P${i + 1}`,
				rank: i + 1,
				wins: 1,
				losses: 0,
				deck: { guid: `G${i + 1}`, legends: [`l${i + 1}a`, `l${i + 1}b`, `l${i + 1}c`] }
			})),
			matches: Array.from({ length: PLAYERS - 1 }, (_, i) => ({
				round: 1,
				a: i + 1,
				b: i + 2,
				gamesA: 2,
				gamesB: 0
			}))
		});
		return db;
	}

	it('counts every cross-line match as the total, and only the drawn lines in the matrix', async () => {
		const meta = await getMeta(crowded(), ALL_TIME);
		expect(meta.matrixLines).toHaveLength(MATRIX_SIZE);
		expect(meta.crossMatchesTotal).toBe(PLAYERS - 1);
		// a match counts in the matrix only when BOTH its lines are drawn
		const drawn = new Set(meta.matrixLines);
		const line = (n: number) => [`l${n}a`, `l${n}b`, `l${n}c`].sort().join('+');
		const expected = Array.from({ length: PLAYERS - 1 }, (_, i) => i + 1).filter(
			(n) => drawn.has(line(n)) && drawn.has(line(n + 1))
		).length;
		expect(meta.crossMatches).toBe(expected);
		expect(meta.crossMatches).toBeLessThan(meta.crossMatchesTotal);
	});

	it('draws more of them, and so counts more matches, when asked for the larger matrix', async () => {
		const db = crowded();
		const scope = { legends: false, rams: false, matchups: 'line' } as const;
		const [top, all] = await Promise.all([
			getMeta(db, ALL_TIME, scope),
			getMeta(db, ALL_TIME, { ...scope, size: 'all' })
		]);
		expect(top.matrixLines).toHaveLength(MATRIX_SIZE);
		expect(all.matrixLines).toHaveLength(PLAYERS);
		// Every line is drawn, so every cross match is in the matrix.
		expect(all.crossMatches).toBe(all.crossMatchesTotal);
		expect(all.matrix).toHaveLength(PLAYERS * PLAYERS);
	});
});

describe('getMeta, by period', () => {
	const nov16: Period = {
		id: 2,
		name: 'Nov 16',
		from: Date.parse('2026-11-16T00:00:00Z'),
		to: Date.parse('2026-11-17T00:00:00Z'),
		param: null,
		...ANY_EVENTS
	};

	it('counts only the events that started inside the window', async () => {
		const meta = await getMeta(world(), nov16);
		expect(meta.decks).toBe(2); // D5 and D6
		expect(meta.byLine.map((g) => [g.key, g.decks]).sort()).toEqual([
			['a+b+c', 1],
			['a+b+d', 1]
		]);
		expect(meta.crossMatches).toBe(1); // only P5 v P6
	});

	it('treats the end as exclusive and an open side as unbounded', async () => {
		const upToNov16: Period = {
			id: 3,
			name: 'x',
			from: null,
			to: Date.parse('2026-11-16T12:00:00Z'),
			param: null,
			...ANY_EVENTS
		};
		expect((await getMeta(world(), upToNov16)).decks).toBe(4); // event 2 starts exactly at `to`
		const fromNov16: Period = {
			id: 4,
			name: 'y',
			from: Date.parse('2026-11-16T12:00:00Z'),
			to: null,
			param: null,
			...ANY_EVENTS
		};
		expect((await getMeta(world(), fromNov16)).decks).toBe(2); // and `from` is inclusive
	});

	it('is empty, not an error, for a window with nothing in it', async () => {
		const none: Period = {
			id: 9,
			name: 'none',
			from: Date.parse('2030-01-01'),
			to: null,
			param: null,
			...ANY_EVENTS
		};
		const meta = await getMeta(world(), none);
		expect(meta).toMatchObject({ decks: 0, byLine: [], byLegend: [], matrixLines: [], matrix: [] });
	});
});

describe('getMeta, scoped to one event', () => {
	const only = (eventId: number): Period => ({ ...ALL_TIME, eventId });

	it('counts the decks of that event alone: event 1 has X twice, Y and Z once', async () => {
		const meta = await getMeta(world(), only(1));
		expect(meta.decks).toBe(4);
		expect(meta.byLine.map((g) => [g.key, g.decks])).toEqual([
			['a+b+c', 2],
			['a+b+d', 1],
			['e+f+g', 1]
		]);
		expect(meta.byLine.map((g) => g.share)).toEqual([2 / 4, 1 / 4, 1 / 4]);
	});

	it('shares by RAM the same way', async () => {
		const meta = await getMeta(world(), only(1), { legends: false, rams: true, matchups: 'ram' });
		expect(meta.byRam.map((g) => [g.key, g.decks])).toEqual([
			[X_RAM, 2],
			['bbbbgg', 1], // a tie on decks and wins goes to the name
			[Y_RAM, 1]
		]);
	});

	it('draws a matrix from that event’s matches only', async () => {
		const meta = await getMeta(world(), only(1));
		const cell = (a: string, b: string) => meta.matrix.find((c) => c.a === a && c.b === b);
		// X v Y in event 1: P1 (X) beat P3 (Y) in R1, P3 beat P2 (X) in R3. Event 2's P5 (Y) v P6 (X) is not counted.
		expect(cell('a+b+c', 'a+b+d')).toMatchObject({ matches: 2, winRate: 1 / 2 });
		expect(cell('a+b+c', 'e+f+g')).toMatchObject({ matches: 2, winRate: 1 });
		expect(meta.crossMatches).toBe(5); // and Y v Z once
	});

	it('is empty for an event that is not there', async () => {
		const meta = await getMeta(world(), only(999));
		expect(meta.decks).toBe(0);
		expect(meta.byLine).toEqual([]);
	});
});

describe('getMetas', () => {
	it('reads the metas table (empty until someone seeds it)', async () => {
		const { db, sqlite } = createTestDb();
		expect(await getMetas(db)).toEqual([]);
		sqlite.exec("INSERT INTO metas (name, starts_on, ends_on) VALUES ('Launch', 1000, NULL)");
		const [meta] = await getMetas(db);
		expect(meta).toMatchObject({ name: 'Launch', endsOn: null });
		expect(meta.startsOn.getTime()).toBe(1000);
	});
});

describe('narrowing which events count', () => {
	const counts = async (scope: Partial<Period>) =>
		Object.fromEntries(
			(await getLines(world(), { ...ALL_TIME, ...scope })).map((g) => [g.key, g.decks])
		);

	it('counts every event by default: X 3, Y 2, Z 1', async () => {
		expect(await counts({})).toEqual({ 'a+b+c': 3, 'a+b+d': 2, 'e+f+g': 1 });
	});

	it('keeps only events with enough players: event 1 has 4, event 2 has 3', async () => {
		expect(await counts({ minPlayers: 4 })).toEqual({ 'a+b+c': 2, 'a+b+d': 1, 'e+f+g': 1 });
		expect(await counts({ minPlayers: 5 })).toEqual({});
	});

	it('keeps only events of a kind: event 1 is a Showdown, event 2 a Regional', async () => {
		expect(await counts({ kinds: ['Regional'] })).toEqual({ 'a+b+c': 1, 'a+b+d': 1 });
		expect(await counts({ kinds: ['Brawl'] })).toEqual({});
	});

	it('keeps events of any of several kinds, and all of them when none is chosen', async () => {
		const both = await counts({ kinds: ['Regional', 'Showdown'] });
		expect(both).toEqual(await counts({}));
		expect(await counts({ kinds: ['Showdown', 'Brawl'] })).toEqual(
			await counts({ kinds: ['Showdown'] })
		);
		expect(await counts({ kinds: ['Regional', 'Brawl'] })).toEqual(
			await counts({ kinds: ['Regional'] })
		);
	});

	it('combines with the window and with each other', async () => {
		const nov16 = Date.parse('2026-11-16T00:00:00Z');
		expect(await counts({ from: nov16, kinds: ['Showdown'] })).toEqual({});
		expect(await counts({ from: nov16, kinds: ['Regional'], minPlayers: 3 })).toEqual({
			'a+b+c': 1,
			'a+b+d': 1
		});
	});

	it('reaches the Legend and card aggregates, not just the lines', async () => {
		const meta = await getMeta(world(), { ...ALL_TIME, kinds: ['Regional'] });
		expect(meta.byLegend.map((g) => [g.key, g.decks])).toEqual([
			['a', 2],
			['b', 2],
			// c and d are tied on decks; d is in D5, the event winner's, so it ranks first.
			['d', 1],
			['c', 1]
		]);
	});

	it('lists the kinds that exist, in the usual order, so a selector offers only real choices', async () => {
		expect(await getEventKinds(world())).toEqual(['Regional', 'Showdown']);
		expect(await getEventKinds(createTestDb().db)).toEqual([]);
	});
});

describe('the mirror breaker', () => {
	// The world's one mirror: R2 of event 1, D1 (X; m1×3 m2×2, side s1) beat D2 (X; m1×3). The X-vs-Y and
	// X-vs-Z matches are not mirrors, and P5's bye and P6's win over a player with no deck are not matches.
	const mirrors = (scope: { line: string | null; ram: string | null }) =>
		getMirrorRows(world(), ALL_TIME, scope);

	it('counts the winner’s deck, the loser’s, and both, per Card and board', async () => {
		const { matches, rows } = await mirrors({ line: 'a+b+c', ram: null });
		expect(matches).toBe(1);
		expect(rows.toSorted((a, b) => a.slug.localeCompare(b.slug))).toEqual([
			// Both decks are X, so both ran all three Legends: nothing to tell them apart.
			{ slug: 'a', board: 'legend', winners: 1, losers: 1, both: 1 },
			{ slug: 'b', board: 'legend', winners: 1, losers: 1, both: 1 },
			{ slug: 'c', board: 'legend', winners: 1, losers: 1, both: 1 },
			{ slug: 'm1', board: 'main', winners: 1, losers: 1, both: 1 },
			{ slug: 'm2', board: 'main', winners: 1, losers: 0, both: 0 },
			{ slug: 's1', board: 'side', winners: 1, losers: 0, both: 0 }
		]);
	});

	it('reads a RAM the same way: X and Y share colours, not a RAM', async () => {
		expect((await mirrors({ line: null, ram: X_RAM })).matches).toBe(1);
		// Y's two decks (D3, D5) never met, so there is nothing to count.
		expect(await mirrors({ line: null, ram: Y_RAM })).toEqual({ matches: 0, rows: [] });
	});

	it('tells apart the Legends of a RAM mirror: two lines with one RAM', async () => {
		const { db, sqlite } = createTestDb();
		const cousin = (guid: string, legends: string[]) => ({ guid, legends, ram: X_RAM });
		seedEvent(sqlite, {
			id: 9,
			name: 'Cousins',
			startsAt: '2026-11-15T12:00:00Z',
			rounds: 1,
			players: [
				{ id: 1, name: 'P1', rank: 1, wins: 1, losses: 0, deck: cousin('W', ['a', 'b', 'c']) },
				{ id: 2, name: 'P2', rank: 2, wins: 0, losses: 1, deck: cousin('L', ['a', 'b', 'e']) }
			],
			matches: [{ round: 1, a: 1, b: 2, gamesA: 2, gamesB: 0 }]
		});
		const { matches, rows } = await getMirrorRows(db, ALL_TIME, { line: null, ram: X_RAM });
		expect(matches).toBe(1);
		expect(rows.toSorted((a, b) => a.slug.localeCompare(b.slug))).toEqual([
			{ slug: 'a', board: 'legend', winners: 1, losers: 1, both: 1 },
			{ slug: 'b', board: 'legend', winners: 1, losers: 1, both: 1 },
			{ slug: 'c', board: 'legend', winners: 1, losers: 0, both: 0 },
			{ slug: 'e', board: 'legend', winners: 0, losers: 1, both: 0 }
		]);
		// The same two decks are not a mirror of either one's Legends.
		expect((await getMirrorRows(db, ALL_TIME, { line: 'a+b+c', ram: null })).matches).toBe(0);
	});

	it('counts nothing for a line nobody mirrored, and for no scope at all', async () => {
		expect(await mirrors({ line: 'e+f+g', ram: null })).toEqual({ matches: 0, rows: [] });
		expect(await mirrors({ line: null, ram: null })).toEqual({ matches: 0, rows: [] });
	});

	it('offers the groups that have mirrors, most first', async () => {
		expect(await getMirrorGroups(world(), ALL_TIME, 'line')).toEqual([
			{ key: 'a+b+c', matches: 1 }
		]);
		expect(await getMirrorGroups(world(), ALL_TIME, 'ram')).toEqual([{ key: X_RAM, matches: 1 }]);
		// ...and leaves out a group with fewer mirrors than asked for.
		expect(await getMirrorGroups(world(), ALL_TIME, 'line', 2)).toEqual([]);
	});

	it('leaves out an event outside the period', async () => {
		const nov16 = Date.parse('2026-11-16T00:00:00Z');
		expect(
			(await getMirrorRows(world(), { ...ALL_TIME, from: nov16 }, { line: 'a+b+c', ram: null }))
				.matches
		).toBe(0);
	});
});

describe('getDailyRows', () => {
	it('counts decks and match results per day and Legend line', async () => {
		const rows = await getDailyRows(world(), ALL_TIME, 'line');
		const at = (day: string, key: string) => rows.find((r) => r.day === day && r.key === key);
		// Nov 15: X is D1 (3-0) and D2 (2-1); Y is D3 (1-2); Z is D4 (0-3).
		expect(at('2026-11-15', 'a+b+c')).toMatchObject({ decks: 2, wins: 5, losses: 1, draws: 0 });
		expect(at('2026-11-15', 'a+b+d')).toMatchObject({ decks: 1, wins: 1, losses: 2 });
		expect(at('2026-11-15', 'e+f+g')).toMatchObject({ decks: 1, wins: 0, losses: 3 });
		// Nov 16: Y is D5 (2-0), X is D6 (1-1); P7 has no deck.
		expect(at('2026-11-16', 'a+b+d')).toMatchObject({ decks: 1, wins: 2, losses: 0 });
		expect(at('2026-11-16', 'a+b+c')).toMatchObject({ decks: 1, wins: 1, losses: 1 });
		expect(rows).toHaveLength(5);
	});

	it('groups by RAM the same way, and honours the period', async () => {
		const nov16 = Date.parse('2026-11-16T00:00:00Z');
		const rows = await getDailyRows(world(), { ...ALL_TIME, from: nov16 }, 'ram');
		expect(rows.map((r) => [r.day, r.key, r.decks]).sort()).toEqual([
			['2026-11-16', Y_RAM, 1],
			['2026-11-16', X_RAM, 1]
		]);
	});
});
