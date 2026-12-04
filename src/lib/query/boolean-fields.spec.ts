/**
 * The boolean fields — `eddiable:`, `legal:`, `banned:` and (in the deck editor) `bookmarked:` —
 * share one parser and one set of spellings: `true`/`false`, `yes`/`no`, `t`/`f`, `y`/`n`, `1`/`0`. `banned:` is the field Night City's Most Wanted adds (`#lib/cards/most-wanted.ts`).
 */
import { describe, expect, it } from 'vitest';
import { createDataset } from '#lib/cards/dataset.js';
import { makeCard, makeSnapshot } from '#lib/cards/fixtures.js';
import type { MostWantedChange } from '#lib/cards/most-wanted.js';
import { evaluate, NOTHING_OWNED, type Predicate } from '#lib/filters/predicate.js';
import { parseQuery } from './index.ts';

const change = (slug: string, heat: 1 | 2 | 3 | null, effectiveOn: string): MostWantedChange => ({
	slug,
	heat,
	announcedOn: '2000-01-01',
	effectiveOn,
	rationale: 'Mock.'
});

const dataset = createDataset(
	makeSnapshot([
		makeCard({ slug: 'plain', eddiable: false }),
		makeCard({ slug: 'eddie', eddiable: true }),
		makeCard({ slug: 'banned-now' }),
		makeCard({ slug: 'banned-soon' }),
		makeCard({ slug: 'was-banned' }),
		makeCard({ slug: 'stub', tournamentLegal: false })
	]),
	[
		change('banned-now', 2, '2000-02-01'),
		change('banned-soon', 2, '2999-01-01'),
		change('was-banned', 1, '2000-02-01'),
		change('was-banned', null, '2000-03-01')
	]
);

const parsed = (source: string, options?: { deck?: boolean }) =>
	parseQuery(source, dataset, options);
const slugs = (source: string, options?: { deck?: boolean }) =>
	evaluate(dataset, parsed(source, options).predicate, NOTHING_OWNED, (slug) => slug === 'plain')
		.map((match) => match.card.slug)
		.sort();

describe('boolean spellings', () => {
	const fields: [string, Predicate['kind'], { deck?: boolean } | undefined][] = [
		['eddiable', 'eddiable', undefined],
		['legal', 'tournamentLegal', undefined],
		['banned', 'banned', undefined],
		['bookmarked', 'bookmarked', { deck: true }]
	];
	const YES = ['true', 't', 'yes', 'y', '1', 'TRUE', 'Y'];
	const NO = ['false', 'f', 'no', 'n', '0', 'FALSE', 'N'];

	it.each(fields)('%s: reads every spelling of true and false', (field, kind, options) => {
		for (const yes of YES) {
			const { predicate, warnings } = parsed(`${field}:${yes}`, options);
			expect([predicate, warnings]).toEqual([{ kind, value: true }, []]);
		}
		for (const no of NO) {
			const { predicate, warnings } = parsed(`${field}:${no}`, options);
			expect([predicate, warnings]).toEqual([{ kind, value: false }, []]);
		}
	});

	it.each([
		'eddiable:2',
		'legal:tru',
		'banned:maybe',
		'banned:yeah',
		'banned:2',
		'eddiable:none',
		'banned:has'
	])('rejects %s rather than guessing', (source) => {
		const { predicate, warnings } = parsed(source);
		expect(predicate).toEqual({ kind: 'all' });
		expect(warnings).not.toHaveLength(0);
	});

	it('negates like any other', () => {
		expect(slugs('-eddiable:t')).toEqual(slugs('eddiable:f'));
		expect(slugs('legal:0')).toEqual(slugs('-legal:1'));
	});

	it('leaves owned: and copies: alone — there 1 and 0 are counts, and yes/no is comparison sugar', () => {
		expect(parsed('owned:1').predicate).toMatchObject({ kind: 'numeric', field: 'owned' });
		expect(parsed('owned:t').warnings).not.toHaveLength(0);
		expect(parsed('owned:y').warnings).not.toHaveLength(0);
		expect(parsed('owned:yes').warnings).toEqual([]);
	});
});

describe('banned:', () => {
	it('finds exactly the cards on the list today', () => {
		expect(slugs('banned:true')).toEqual(['banned-now']);
		expect(slugs('banned:1')).toEqual(['banned-now']);
	});

	it('is not banned yet while the ban is only announced, and not any more once lifted', () => {
		expect(slugs('banned:true')).not.toContain('banned-soon');
		expect(slugs('banned:true')).not.toContain('was-banned');
	});

	it('banned:false is everything else — including cards that were never legal', () => {
		expect(slugs('banned:false')).toEqual(
			['plain', 'eddie', 'banned-soon', 'was-banned', 'stub'].sort()
		);
	});

	it('is not legal:false — an unreleased card is not banned, and a banned card is printed legal', () => {
		expect(slugs('legal:false').sort()).toEqual(['banned-now', 'stub']);
		expect(slugs('banned:true legal:false')).toEqual(['banned-now']);
		expect(slugs('banned:true legal:true')).toEqual([]);
	});

	it('composes with the rest of the language', () => {
		expect(slugs('banned:t eddiable:f')).toEqual(['banned-now']);
		expect(slugs('banned:t or eddiable:t')).toEqual(['banned-now', 'eddie']);
	});

	it('finds nothing against the shipped, empty list', () => {
		const empty = createDataset(
			makeSnapshot([makeCard({ slug: 'a' }), makeCard({ slug: 'b' })]),
			[]
		);
		expect(evaluate(empty, parseQuery('banned:true', empty).predicate)).toEqual([]);
		expect(evaluate(empty, parseQuery('banned:false', empty).predicate)).toHaveLength(2);
	});
});
