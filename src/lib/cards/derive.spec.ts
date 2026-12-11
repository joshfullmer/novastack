import { describe, expect, it } from 'vitest';
import {
	orderingSequence,
	cardTypeRunsWithinColors,
	collapseToUniqueCards,
	collectorNumberSortKey,
	deriveRamPerLegend,
	deriveSets,
	isTournamentLegal,
	legendBaseName,
	placeSets,
	printTreatment,
	printingsInSet,
	runOrder,
	setExclusiveSlugs,
	splitCardName
} from './derive.ts';
import { makeCard, makePrinting } from './fixtures.ts';
import type { Card } from './schema.ts';
import { SET_IDENTIFIERS } from './sets.ts';

describe('collectorNumberSortKey', () => {
	it('orders numerically, not lexically', () => {
		expect(
			['121', '9', '10'].sort((a, b) => collectorNumberSortKey(a)[0] - collectorNumberSortKey(b)[0])
		).toEqual(['9', '10', '121']);
	});

	it('reads through a β prefix and a letter suffix to the number', () => {
		expect(collectorNumberSortKey('β005a')).toEqual([5, 'β005a']);
	});

	it('parks a number-free collector number last rather than treating it as zero', () => {
		expect(collectorNumberSortKey('PROMO')[0]).toBe(Number.MAX_SAFE_INTEGER);
	});
});

describe('runOrder', () => {
	it('reports order of first appearance and one run per value when grouped', () => {
		expect(runOrder(['Red', 'Red', 'Yellow', 'Yellow', 'Green'])).toEqual({
			order: ['Red', 'Yellow', 'Green'],
			runs: 3
		});
	});

	it('reports more runs than values when the grouping is broken', () => {
		// This is the failure the assertion exists to catch: an order derived from an
		// interleaved sequence is not merely stale, it is meaningless.
		expect(runOrder(['Red', 'Yellow', 'Red'])).toEqual({ order: ['Red', 'Yellow'], runs: 3 });
	});

	it('reports nothing for an empty sequence', () => {
		expect(runOrder([])).toEqual({ order: [], runs: 0 });
	});
});

describe('orderingSequence', () => {
	it('excludes beta printings by their β prefix and sorts by collector number', () => {
		const cards = [
			makeCard({
				color: 'Yellow',
				cardType: 'Unit',
				printings: [
					makePrinting({ setId: 'MS01-WNC', collectorNumber: '040' }),
					makePrinting({ setId: 'MS01-WNC', collectorNumber: 'β040' })
				]
			}),
			makeCard({
				color: 'Red',
				cardType: 'Legend',
				printings: [makePrinting({ setId: 'MS01-WNC', collectorNumber: '001' })]
			}),
			makeCard({
				color: 'Blue',
				cardType: 'Gear',
				printings: [makePrinting({ setId: 'SD01-HEI', collectorNumber: '001' })]
			})
		];

		expect(orderingSequence(cards)).toEqual([
			{ color: 'Red', cardType: 'Legend', collectorNumber: '001' },
			{ color: 'Yellow', cardType: 'Unit', collectorNumber: '040' }
		]);
	});
});

describe('cardTypeRunsWithinColors', () => {
	it('counts runs within each color block, not globally', () => {
		const sequence = [
			{ color: 'Red', cardType: 'Legend' },
			{ color: 'Red', cardType: 'Unit' },
			{ color: 'Blue', cardType: 'Legend' },
			{ color: 'Blue', cardType: 'Unit' }
		] as const;

		// Four runs, not two: a color change restarts the run even when the type repeats.
		expect(cardTypeRunsWithinColors(sequence)).toEqual({ order: ['Legend', 'Unit'], runs: 4 });
	});
});

describe('deriveRamPerLegend', () => {
	it('returns the value and the evidence that it is uniform', () => {
		const cards = [
			makeCard({ cardType: 'Legend', ramProvided: 2 }),
			makeCard({ cardType: 'Legend', ramProvided: 2 }),
			makeCard({ cardType: 'Unit', ramRequired: 6, ramProvided: null })
		];
		expect(deriveRamPerLegend(cards)).toEqual({ value: 2, distinct: [2] });
	});

	it('ignores a Legend with no RAM at all', () => {
		const cards = [
			makeCard({ cardType: 'Legend', ramProvided: 2 }),
			makeCard({ cardType: 'Legend', ramProvided: null })
		];
		expect(deriveRamPerLegend(cards)).toEqual({ value: 2, distinct: [2] });
	});

	it('surfaces every distinct value so a non-uniform dataset fails the build', () => {
		const cards = [
			makeCard({ cardType: 'Legend', ramProvided: 3 }),
			makeCard({ cardType: 'Legend', ramProvided: 2 })
		];
		expect(deriveRamPerLegend(cards)).toEqual({ value: 3, distinct: [2, 3] });
	});
});

describe('deriveSets', () => {
	it('counts distinct cards and total printings per set', () => {
		const cards = [
			makeCard({
				printings: [
					makePrinting({ setId: 'MS01-WNC', collectorNumber: '001' }),
					makePrinting({ setId: 'MS01-WNC', collectorNumber: 'β001' })
				]
			}),
			makeCard({ printings: [makePrinting({ setId: 'SD01-HEI', collectorNumber: '001' })] })
		];

		const sets = deriveSets(cards);
		expect(sets.find((set) => set.id === 'MS01-WNC')).toMatchObject({
			cardCount: 1,
			printingCount: 2,
			kind: 'main',
			parentId: null,
			printed: 'MS01 - WNC [A]'
		});
		expect(sets.find((set) => set.id === 'SD01-HEI')).toMatchObject({
			cardCount: 1,
			printingCount: 1,
			kind: 'derivative'
		});
	});

	it('reports a set with no printings as zero rather than omitting it', () => {
		const sets = deriveSets([]);
		expect(sets).toHaveLength(SET_IDENTIFIERS.length);
		expect(sets.every((set) => set.cardCount === 0)).toBe(true);
	});
});

describe('placeSets', () => {
	const inSets = (slug: string, ...setIds: string[]) =>
		makeCard({
			slug,
			printings: setIds.map((setId, index) =>
				makePrinting({ setId, collectorNumber: String(index + 1).padStart(3, '0') })
			) as Card['printings']
		});

	it('makes a Main Set of any printed MS Category, even with no cards (Announced)', () => {
		const { placements } = placeSets([]);
		expect(placements.get('MS01-WNC')).toEqual({ kind: 'main', parentId: null });
		expect(placements.get('MS02-BUR')).toEqual({ kind: 'main', parentId: null });
	});

	it('parents a Derivative Set to the one Main Set its Cards overlap', () => {
		const { placements, unplaced } = placeSets([
			inSets('a', 'MS01-WNC', 'SD01-HEI'),
			inSets('exclusive', 'SD01-HEI')
		]);
		expect(placements.get('SD01-HEI')).toEqual({ kind: 'derivative', parentId: 'MS01-WNC' });
		expect(unplaced).toEqual([]);
	});

	it('makes a Set Misc when no single Main Set contains all its Main-Set Cards', () => {
		const { placements } = placeSets([
			inSets('wnc-card', 'MS01-WNC', 'PRM01'),
			inSets('bur-card', 'MS02-BUR', 'PRM01')
		]);
		expect(placements.get('PRM01')).toEqual({ kind: 'misc', parentId: null });
	});

	it('does not make a starter deck Misc just because one of its Cards was reprinted later', () => {
		const { placements } = placeSets([
			inSets('reprinted', 'MS01-WNC', 'MS02-BUR', 'SD01-HEI'),
			inSets('original', 'MS01-WNC', 'SD01-HEI')
		]);
		expect(placements.get('SD01-HEI')).toEqual({ kind: 'derivative', parentId: 'MS01-WNC' });
	});

	it('falls back to the Set Code when no Card is in a Main Set (the box toppers)', () => {
		const { placements } = placeSets([inSets('exclusive', 'PRM-WNC')]);
		expect(placements.get('PRM-WNC')).toEqual({ kind: 'derivative', parentId: 'MS01-WNC' });
	});

	it('leaves a Set unplaced when neither overlap nor Set Code decides', () => {
		const { placements, unplaced } = placeSets([inSets('exclusive', 'PRM01')]);
		expect(placements.has('PRM01')).toBe(false);
		expect(unplaced.map((entry) => entry.setId)).toEqual(['PRM01']);
	});

	it('skips a Set with no printings — `every-set-has-printings` reports that one', () => {
		const { placements, unplaced } = placeSets([]);
		expect(placements.has('SD01-HEI')).toBe(false);
		expect(unplaced).toEqual([]);
	});
});

describe('printingsInSet', () => {
	it('lists a card once per printing in the set, not once per card', () => {
		const twoInSet = makeCard({
			slug: 'twice',
			printings: [
				makePrinting({ setId: 'MS01-WNC', collectorNumber: '001' }),
				makePrinting({ setId: 'MS01-WNC', collectorNumber: 'β001' })
			]
		});
		const oneInSet = makeCard({
			slug: 'once',
			printings: [makePrinting({ setId: 'MS01-WNC', collectorNumber: '002' })]
		});
		const elsewhere = makeCard({
			slug: 'elsewhere',
			printings: [makePrinting({ setId: 'SD01-HEI', collectorNumber: '001' })]
		});

		const results = printingsInSet([twoInSet, oneInSet, elsewhere], 'MS01-WNC');
		expect(results).toHaveLength(3);
		expect(results.filter((result) => result.card.slug === 'twice')).toHaveLength(2);
		expect(results.every((result) => result.printing.setId === 'MS01-WNC')).toBe(true);
	});

	it('returns nothing for a set with no printings', () => {
		expect(printingsInSet([makeCard()], 'SD02-EBP')).toEqual([]);
	});
});

describe('printTreatment', () => {
	it('reads retail off a plain collector number', () => {
		expect(printTreatment(makePrinting({ collectorNumber: '001' }))).toBe('retail');
	});

	it('reads beta off the β prefix, nothing else', () => {
		expect(printTreatment(makePrinting({ collectorNumber: 'β001' }))).toBe('beta');
	});
});

describe('collapseToUniqueCards', () => {
	it('keeps the first occurrence per card and preserves order', () => {
		const first = {
			card: makeCard({ slug: 'a' }),
			printing: makePrinting({ collectorNumber: '001' })
		};
		const second = {
			card: makeCard({ slug: 'b' }),
			printing: makePrinting({ collectorNumber: '002' })
		};
		const dupe = { card: first.card, printing: makePrinting({ collectorNumber: 'β001' }) };

		expect(collapseToUniqueCards([first, second, dupe])).toEqual([first, second]);
	});

	it('is a no-op on a list that is already unique', () => {
		const entries = [
			{ card: makeCard({ slug: 'a' }), printing: makePrinting() },
			{ card: makeCard({ slug: 'b' }), printing: makePrinting() }
		];
		expect(collapseToUniqueCards(entries)).toEqual(entries);
	});
});

describe('setExclusiveSlugs', () => {
	it('finds cards that were never printed in any Main Set', () => {
		const cards = [
			makeCard({ slug: 'in-base', printings: [makePrinting({ setId: 'MS01-WNC' })] }),
			makeCard({ slug: 'starter-only', printings: [makePrinting({ setId: 'SD01-HEI' })] })
		];
		expect(setExclusiveSlugs(cards)).toEqual(['starter-only']);
	});
});

describe('legendBaseName', () => {
	it('strips the known subtitle suffix, whatever separates it', () => {
		expect(
			legendBaseName(makeCard({ cardType: 'Legend', name: 'V: Streetkid', subtitle: 'Streetkid' }))
		).toBe('V');
	});

	it('also strips an em-dash separator — the API has used both', () => {
		expect(
			legendBaseName(makeCard({ cardType: 'Legend', name: 'V — Streetkid', subtitle: 'Streetkid' }))
		).toBe('V');
	});

	it('is the whole name when there is no subtitle', () => {
		expect(legendBaseName(makeCard({ cardType: 'Legend', name: 'No Subtitle' }))).toBe(
			'No Subtitle'
		);
	});
});

describe('splitCardName', () => {
	it('splits a Legend name into name and subtitle', () => {
		expect(
			splitCardName(makeCard({ cardType: 'Legend', name: 'V: Streetkid', subtitle: 'Streetkid' }))
		).toEqual({
			name: 'V',
			subtitle: 'Streetkid'
		});
	});

	it('is a null subtitle when the card has none', () => {
		expect(splitCardName(makeCard({ name: 'Japantown Jonin' }))).toEqual({
			name: 'Japantown Jonin',
			subtitle: null
		});
	});
});

describe('isTournamentLegal', () => {
	const at = (setId: string) => makePrinting({ setId });

	it('passes the API verdict through for a Card in a legal Set', () => {
		expect(isTournamentLegal(true, [at('MS01-WNC')])).toBe(true);
		expect(isTournamentLegal(false, [at('MS01-WNC')])).toBe(false);
	});

	it('counts the starter decks as legal Sets, with or without a Main Set Printing', () => {
		expect(isTournamentLegal(true, [at('SD01-HEI')])).toBe(true);
		expect(isTournamentLegal(true, [at('PRM-DD2'), at('SD02-EBP')])).toBe(true);
	});

	it('is not legal when no Printing is in a legal Set, whatever the API says', () => {
		expect(isTournamentLegal(true, [at('EOR01-WNC')])).toBe(false);
		expect(isTournamentLegal(true, [at('PRM01'), at('EOR01-WNC'), at('PRM-DD1')])).toBe(false);
	});

	it('is legal once one Printing is in a legal Set', () => {
		expect(isTournamentLegal(true, [at('EOR01-WNC'), at('MS01-WNC')])).toBe(true);
	});
});
