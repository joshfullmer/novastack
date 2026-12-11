import { describe, expect, it } from 'vitest';
import {
	asFound,
	catalogIds,
	coverage,
	covered,
	deepStart,
	emptyCatalog,
	parseCatalog,
	record,
	serializeCatalog,
	walked
} from './catalog.ts';
import type { Found } from './discover.ts';

const event = (id: number, status = 'Ended', over: Partial<Found> = {}): Found => ({
	id,
	name: `Event ${id}`,
	date: '2026-11-21',
	status,
	players: 12,
	organizer: null,
	...over
});

describe('recording what the search shows', () => {
	it('records Ended and Canceled events, and only those', () => {
		const next = record(emptyCatalog(), [
			event(1),
			event(2, 'In Progress'),
			event(3, 'Registration'),
			event(4, 'Canceled')
		]);
		expect(catalogIds(next)).toEqual([1, 4]);
		expect(next.events['4']).toMatchObject({ canceled: true });
		expect(next.events['1']).not.toHaveProperty('canceled');
	});

	it('never rewrites a row it already holds', () => {
		const first = record(emptyCatalog(), [event(1, 'Ended', { players: 12, name: 'Old name' })]);
		const again = record(first, [event(1, 'Ended', { players: 99, name: 'Renamed' })]);
		expect(again).toBe(first);
		expect(again.events['1']).toMatchObject({ players: 12, name: 'Old name' });
	});

	it('returns the same catalog when nothing is new, and does not mutate the one it was given', () => {
		const first = record(emptyCatalog(), [event(1)]);
		const before = JSON.stringify(first);
		expect(record(first, [event(2, 'Registration')])).toBe(first);
		record(first, [event(5)]);
		expect(JSON.stringify(first)).toBe(before);
	});

	it('records an id once when a page shift shows it twice', () => {
		expect(catalogIds(record(emptyCatalog(), [event(7), event(7)]))).toEqual([7]);
	});
});

describe('the file', () => {
	it('round-trips, one event to a line with ids in order', () => {
		const catalog = record(emptyCatalog(), [event(30), event(4, 'Canceled'), event(12)]);
		const text = serializeCatalog(catalog);
		expect(parseCatalog(text)).toEqual(catalog);
		expect(text.split('\n').filter((line) => /^\t\t"\d+"/.test(line))).toHaveLength(3);
		expect([...text.matchAll(/^\t\t"(\d+)"/gm)].map((m) => Number(m[1]))).toEqual([4, 12, 30]);
	});

	it('serialises an empty catalog to valid JSON that parses back to empty', () => {
		expect(parseCatalog(serializeCatalog(emptyCatalog()))).toEqual(emptyCatalog());
	});

	it('reads an absent or blank file as empty, and refuses a malformed one', () => {
		expect(parseCatalog(null)).toEqual(emptyCatalog());
		expect(parseCatalog('  \n')).toEqual(emptyCatalog());
		expect(() => parseCatalog('{"walk":{"complete":false},"events":{"x":{}}}')).toThrow();
		expect(() => parseCatalog('[]')).toThrow();
	});

	it('adding events changes only the added lines (a small commit)', () => {
		const a = serializeCatalog(record(emptyCatalog(), [event(1), event(3)])).split('\n');
		const b = serializeCatalog(
			record(record(emptyCatalog(), [event(1), event(3)]), [event(2)])
		).split('\n');
		expect(b.filter((line) => !a.includes(line))).toHaveLength(1);
	});
});

describe('where the walk may stop', () => {
	const known = (over: Partial<Parameters<typeof covered>[1]> = {}) => ({
		catalog: new Set<number>(),
		stored: new Set<number>(),
		waiting: new Set<number>(),
		skipped: new Set<number>(),
		...over
	});

	it('is a page whose final events are all known, however they are known', () => {
		const page = [event(1), event(2), event(3), event(4)];
		expect(
			covered(
				page,
				known({
					catalog: new Set([1]),
					stored: new Set([2]),
					waiting: new Set([3]),
					skipped: new Set([4])
				})
			)
		).toBe(true);
	});

	it('is not a page with one final event we have not seen', () => {
		expect(covered([event(1), event(2)], known({ catalog: new Set([1]) }))).toBe(false);
	});

	it('is not a page of open events, which proves nothing', () => {
		expect(covered([event(1, 'In Progress'), event(2, 'Registration')], known())).toBe(false);
	});

	it('is a page with open events too, once each is already being waited for', () => {
		const page = [event(1), event(2, 'Registration'), event(3, 'In Progress')];
		expect(covered(page, known({ catalog: new Set([1]), waiting: new Set([2, 3]) }))).toBe(true);
	});

	it('is not a page with an open event nobody is tracking yet, however known the rest', () => {
		const page = [event(1), event(2, 'Registration')];
		expect(covered(page, known({ catalog: new Set([1]) }))).toBe(false);
		expect(covered(page, known({ catalog: new Set([1]), waiting: new Set([2]) }))).toBe(true);
	});
});

describe('a walk that is cut off, and the next that carries on', () => {
	it('records the furthest page read, never going back', () => {
		let c = emptyCatalog();
		c = walked(c, 40, false);
		c = walked(c, 25, false);
		expect(c.walk).toEqual({ complete: false, seededThrough: 40 });
	});

	it('is complete once a walk reaches the last page, and then forgets the page', () => {
		const c = walked(walked(emptyCatalog(), 40, false), 77, true);
		expect(c.walk).toEqual({ complete: true });
		expect(walked(c, 3, false)).toBe(c);
	});

	it('starts a deep walk a few pages back from where the last stopped, or at the top', () => {
		expect(deepStart(emptyCatalog())).toBe(1);
		expect(deepStart({ ...emptyCatalog(), walk: { complete: false, seededThrough: 40 } })).toBe(38);
		expect(deepStart({ ...emptyCatalog(), walk: { complete: false, seededThrough: 1 } })).toBe(1);
		expect(deepStart({ ...emptyCatalog(), walk: { complete: true } })).toBe(1);
	});
});

describe('the catalog as events to consider', () => {
	it('lists them newest first, as the search does, with their status restored', () => {
		const c = record(emptyCatalog(), [event(5), event(9, 'Canceled'), event(2)]);
		expect(asFound(c).map((e) => [e.id, e.status])).toEqual([
			[9, 'Canceled'],
			[5, 'Ended'],
			[2, 'Ended']
		]);
	});
});

describe('coverage', () => {
	const catalog = record(emptyCatalog(), [
		event(1, 'Ended', { date: '2026-09-02' }),
		event(2, 'Ended', { date: '2026-09-20' }),
		event(3, 'Ended', { date: '2026-10-05', players: 4 }),
		event(4, 'Ended', { date: '2026-10-06' }),
		event(5, 'Canceled', { date: '2026-10-07' }),
		event(6, 'Ended', { date: '2026-11-01' }),
		event(7, 'Ended', { date: '2026-11-02' })
	]);
	const state = {
		stored: new Set([1, 90]),
		waiting: new Set([2, 91]),
		skipped: new Set([6])
	};

	it('accounts for every event in the catalog exactly once', () => {
		const c = coverage(catalog, state, 8);
		expect(c).toMatchObject({ total: 7, held: 1, waiting: 1, skipped: 1, canceled: 1 });
		expect(c.held + c.waiting + c.skipped + c.canceled + c.missing.total).toBe(c.total);
	});

	it('counts what is still to do by month, and how much of it a default run would leave alone', () => {
		const { missing } = coverage(catalog, state, 8);
		expect(missing).toEqual({
			total: 3,
			byMonth: [
				['2026-10', 2],
				['2026-11', 1]
			],
			small: 1
		});
	});

	it('counts ids we hold or wait for that the catalog has never seen, and the span it covers', () => {
		expect(coverage(catalog, state, 8)).toMatchObject({
			outside: 2,
			first: '2026-09-02',
			last: '2026-11-02'
		});
	});

	it('is all zeros for an empty catalog', () => {
		expect(coverage(emptyCatalog(), state, 8)).toMatchObject({ total: 0, outside: 5, first: null });
	});
});
