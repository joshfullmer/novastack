/**
 * Night City's Most Wanted (`most-wanted.ts`) — the log's semantics, the validation that guards the
 * real list, and the mock ban the e2e suite and the screens are built on.
 */
import { describe, expect, it } from 'vitest';
import { snapshot } from './index.ts';
import { MOCK_MOST_WANTED } from './most-wanted-list.mock.ts';
import { MOST_WANTED } from './most-wanted-list.ts';
import {
	formatEffective,
	heatLabel,
	heatOf,
	heatStars,
	incoming,
	isBanned,
	listings,
	problemsIn,
	standingOf,
	todayIso,
	type MostWantedChange
} from './most-wanted.ts';

const KNOWN = new Set(snapshot.cards.map((card) => card.slug));

const change = (overrides: Partial<MostWantedChange> = {}): MostWantedChange => ({
	slug: 'detonate',
	heat: 2,
	announcedOn: '2027-01-01',
	effectiveOn: '2027-01-15',
	rationale: 'Because.',
	...overrides
});

describe('the shipped list', () => {
	it('is sound against the real dataset — a typo here fails CI, not a visitor', () => {
		expect(problemsIn(MOST_WANTED, KNOWN)).toEqual([]);
	});
});

describe('the mock ban', () => {
	it('is sound against the real dataset', () => {
		expect(problemsIn(MOCK_MOST_WANTED, KNOWN)).toEqual([]);
	});

	it('puts one card in every situation the real list will meet', () => {
		const today = todayIso();
		expect(heatOf(MOCK_MOST_WANTED, 'take-control', today)).toBe(3);
		expect(heatOf(MOCK_MOST_WANTED, 'the-heist', today)).toBe(2);
		expect(heatOf(MOCK_MOST_WANTED, 'johnny-silverhand-rocking-renegade', today)).toBe(1);
		// Moved from 2 to 1.
		expect(heatOf(MOCK_MOST_WANTED, 'sandevistan', today)).toBe(1);
		// Banned, then lifted.
		expect(standingOf(MOCK_MOST_WANTED, 'safety-override', today)).toMatchObject({
			heat: null,
			current: { heat: null }
		});
		// Announced, not yet effective.
		expect(isBanned(MOCK_MOST_WANTED, 'kiroshi-optics', today)).toBe(false);
		expect(incoming(MOCK_MOST_WANTED, today).map((entry) => entry.slug)).toEqual([
			'kiroshi-optics'
		]);
	});
});

describe('standingOf', () => {
	it('is null for a card the list never held', () => {
		expect(standingOf([change()], 'other-card', '2027-02-01')).toBeNull();
		expect(standingOf([], 'detonate', '2027-02-01')).toBeNull();
	});

	it('is announced but not banned before the effective date — the 2-week primer', () => {
		const standing = standingOf([change()], 'detonate', '2027-01-14');
		expect(standing).toMatchObject({ heat: null, current: null, upcoming: { heat: 2 } });
	});

	it('is banned from the effective date itself, with nothing upcoming', () => {
		const standing = standingOf([change()], 'detonate', '2027-01-15');
		expect(standing).toMatchObject({ heat: 2, upcoming: null });
		expect(standing?.current?.rationale).toBe('Because.');
	});

	it('follows a Heat change, and reports the one still to come', () => {
		const log = [
			change({ heat: 3, effectiveOn: '2027-01-15' }),
			change({ heat: 1, announcedOn: '2027-02-01', effectiveOn: '2027-03-01' })
		];
		expect(standingOf(log, 'detonate', '2027-02-10')).toMatchObject({
			heat: 3,
			upcoming: { heat: 1, effectiveOn: '2027-03-01' }
		});
		expect(standingOf(log, 'detonate', '2027-03-01')).toMatchObject({ heat: 1, upcoming: null });
	});

	it('treats the lift as a change, so the card is legal again with its history intact', () => {
		const log = [change(), change({ heat: null, effectiveOn: '2027-03-01' })];
		const standing = standingOf(log, 'detonate', '2027-03-02');
		expect(standing).toMatchObject({ heat: null, current: { heat: null } });
		expect(isBanned(log, 'detonate', '2027-03-02')).toBe(false);
	});

	it('supports a re-ban after a lift', () => {
		const log = [
			change({ effectiveOn: '2027-01-15' }),
			change({ heat: null, effectiveOn: '2027-02-15' }),
			change({ heat: 3, effectiveOn: '2027-04-01' })
		];
		expect(heatOf(log, 'detonate', '2027-03-01')).toBeNull();
		expect(heatOf(log, 'detonate', '2027-04-01')).toBe(3);
	});

	it('does not depend on the order the log is written in', () => {
		const log = [change({ heat: 1, effectiveOn: '2027-03-01' }), change({ heat: 3 })];
		expect(heatOf(log, 'detonate', '2027-02-01')).toBe(3);
		expect(heatOf(log, 'detonate', '2027-03-01')).toBe(1);
	});
});

describe('listings and incoming', () => {
	const log = [
		change({ slug: 'b-card', heat: 1 }),
		change({ slug: 'a-card', heat: 3 }),
		change({ slug: 'c-card', heat: 3 }),
		change({ slug: 'lifted', heat: null, effectiveOn: '2027-01-10' }),
		change({ slug: 'soon-late', effectiveOn: '2027-03-01' }),
		change({ slug: 'soon-early', effectiveOn: '2027-02-15' })
	];

	it('lists only what is banned today, hottest first then by slug', () => {
		expect(listings(log, '2027-02-01').map((entry) => entry.slug)).toEqual([
			'a-card',
			'c-card',
			'b-card'
		]);
	});

	it('lists upcoming bans soonest first, and not the ones already in effect', () => {
		expect(incoming(log, '2027-02-01').map((entry) => entry.slug)).toEqual([
			'soon-early',
			'soon-late'
		]);
	});

	it('is empty for an empty log', () => {
		expect(listings([], '2027-02-01')).toEqual([]);
		expect(incoming([], '2027-02-01')).toEqual([]);
	});
});

describe('problemsIn', () => {
	it('accepts an empty log and a well-formed one', () => {
		expect(problemsIn([], KNOWN)).toEqual([]);
		expect(problemsIn([change()], KNOWN)).toEqual([]);
	});

	it('rejects a slug that is not in the dataset', () => {
		expect(problemsIn([change({ slug: 'detonat' })], KNOWN)).toEqual([
			'detonat: no card with that slug in the dataset'
		]);
	});

	it.each([
		['a heat of 4', { heat: 4 }],
		['a heat of 0', { heat: 0 }],
		['a malformed date', { effectiveOn: '15/01/2027' }],
		['an impossible date', { announcedOn: '2027-02-31' }],
		['an empty rationale', { rationale: '' }],
		['an unknown field (a typo for a real one)', { effectiveOn: '2027-01-15', effective: 'x' }]
	])('rejects %s', (_, bad) => {
		expect(problemsIn([{ ...change(), ...bad }], KNOWN)).not.toEqual([]);
	});

	it('rejects a ban that takes effect before it was announced', () => {
		expect(
			problemsIn([change({ announcedOn: '2027-02-01', effectiveOn: '2027-01-15' })], KNOWN)
		).toEqual(['detonate: effective 2027-01-15 before announced 2027-02-01']);
	});

	it('rejects removing a card that was never listed', () => {
		expect(problemsIn([change({ heat: null })], KNOWN)).toEqual([
			'detonate: first change on 2027-01-15 removes a card that was never listed'
		]);
	});

	it('rejects a change that repeats the previous Heat', () => {
		const log = [change(), change({ effectiveOn: '2027-02-01' })];
		expect(problemsIn(log, KNOWN)).toEqual([
			'detonate: change on 2027-02-01 repeats the previous heat'
		]);
	});

	it('rejects two changes landing on one day', () => {
		const log = [change(), change({ heat: 3 })];
		expect(problemsIn(log, KNOWN)).toEqual(['detonate: two changes take effect on 2027-01-15']);
	});

	it('does not enforce the 2-week notice — that is WeirdCo’s promise, not our invariant', () => {
		expect(
			problemsIn([change({ announcedOn: '2027-01-14', effectiveOn: '2027-01-15' })], KNOWN)
		).toEqual([]);
	});
});

describe('formatting', () => {
	it('renders Heat as stars and as a label', () => {
		expect(heatStars(2)).toBe('★★');
		expect(heatLabel(1)).toBe('1 star');
		expect(heatLabel(3)).toBe('3 stars');
	});

	it('renders the date the same on every machine', () => {
		expect(formatEffective('2027-01-15')).toBe('January 15, 2027');
	});

	it('reads today in UTC', () => {
		expect(todayIso(new Date('2027-01-15T23:59:59Z'))).toBe('2027-01-15');
		expect(todayIso(new Date('2027-01-16T00:00:00Z'))).toBe('2027-01-16');
	});
});
