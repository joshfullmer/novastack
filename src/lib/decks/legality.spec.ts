/**
 * Deck legality (`legality.ts`) is pure functions over synthetic Card/DeckEntry fixtures — see
 * `docs/spec/deckbuilder.md` §2 and §4 for the rules these implement.
 */
import { describe, expect, it } from 'vitest';
import { makeCard } from '#lib/cards/fixtures.js';
import type { MostWantedChange } from '#lib/cards/most-wanted.js';
import { EMPTY_BUDGET } from '#lib/filters/budget.js';
import {
	MAX_DECK_SIZE,
	MIN_DECK_SIZE,
	SIDEBOARD_SIZE,
	budgetFromLegends,
	canCompleteWithLegend,
	combinedEntries,
	copiesOf,
	deckIssues,
	deckSizeStatus,
	legendNameConflicts,
	mostWantedCards,
	notLegalCards,
	ramViolations,
	sideboardStatus,
	type DeckEntry
} from './legality.js';

/** A Legend fixture with an explicit base name and subtitle, matching the real API shape. */
const legend = (name: string, subtitle: string) =>
	makeCard({ cardType: 'Legend', name: `${name}: ${subtitle}`, subtitle });

describe('budgetFromLegends', () => {
	it('sums each chosen Legend’s own ramProvided per color, not a slot count × a constant', () => {
		const legends = [
			makeCard({ color: 'Red', cardType: 'Legend', ramProvided: 2 }),
			makeCard({ color: 'Red', cardType: 'Legend', ramProvided: 3 }), // deliberately non-uniform
			makeCard({ color: 'Blue', cardType: 'Legend', ramProvided: 2 })
		];

		expect(budgetFromLegends(legends)).toEqual({ Red: 5, Blue: 2, Yellow: 0, Green: 0 });
	});

	it('is the empty budget for zero Legends', () => {
		expect(budgetFromLegends([])).toEqual(EMPTY_BUDGET);
	});

	it('treats a null ramProvided as zero', () => {
		const legends = [makeCard({ color: 'Green', cardType: 'Legend', ramProvided: null })];
		expect(budgetFromLegends(legends)).toEqual({ Red: 0, Yellow: 0, Green: 0, Blue: 0 });
	});
});

describe('deckSizeStatus', () => {
	it('is "under" below the minimum, "legal" within range, "over" above the maximum', () => {
		expect(deckSizeStatus(MIN_DECK_SIZE - 1)).toBe('under');
		expect(deckSizeStatus(MIN_DECK_SIZE)).toBe('legal');
		expect(deckSizeStatus(MAX_DECK_SIZE)).toBe('legal');
		expect(deckSizeStatus(MAX_DECK_SIZE + 1)).toBe('over');
	});
});

describe('sideboardStatus', () => {
	it('treats an empty sideboard as legal, not unfinished — tournament rules §C.2.2', () => {
		expect(sideboardStatus(0)).toBe('empty');
	});

	it('is "incomplete" between 1 and 6, "legal" at exactly 7, "over" above it', () => {
		expect(sideboardStatus(1)).toBe('incomplete');
		expect(sideboardStatus(SIDEBOARD_SIZE - 1)).toBe('incomplete');
		expect(sideboardStatus(SIDEBOARD_SIZE)).toBe('legal');
		expect(sideboardStatus(SIDEBOARD_SIZE + 1)).toBe('over');
	});
});

describe('combinedEntries', () => {
	it('sums quantities per card across both piles', () => {
		const shared = makeCard({ slug: 'chrome-fang', cardType: 'Unit' });
		const mainOnly = makeCard({ slug: 'militech', cardType: 'Gear' });

		expect(
			combinedEntries(
				[
					{ card: shared, quantity: 2 },
					{ card: mainOnly, quantity: 1 }
				],
				[{ card: shared, quantity: 1 }]
			)
		).toEqual([
			{ card: shared, quantity: 3 },
			{ card: mainOnly, quantity: 1 }
		]);
	});

	it('drops printingId — no merged entry can honestly carry one', () => {
		const card = makeCard({ slug: 'chrome-fang', cardType: 'Unit' });
		const merged = combinedEntries(
			[{ card, quantity: 1, printingId: 'A' }],
			[{ card, quantity: 1, printingId: 'B' }]
		);
		expect(merged).toEqual([{ card, quantity: 2 }]);
	});

	it('leaves each pile alone — no mutation of the inputs', () => {
		const card = makeCard({ slug: 'chrome-fang', cardType: 'Unit' });
		const entries: DeckEntry[] = [{ card, quantity: 2 }];
		combinedEntries(entries, [{ card, quantity: 1 }]);
		expect(entries).toEqual([{ card, quantity: 2 }]);
	});
});

describe('copiesOf', () => {
	it('counts the main deck and the sideboard together — see the doc comment for why', () => {
		const card = makeCard({ slug: 'chrome-fang', cardType: 'Unit' });
		const other = makeCard({ slug: 'militech', cardType: 'Gear' });

		expect(copiesOf(card, [{ card, quantity: 2 }], [{ card, quantity: 1 }])).toBe(3);
		expect(copiesOf(card, [{ card: other, quantity: 3 }], [])).toBe(0);
		expect(copiesOf(card, [], [])).toBe(0);
	});
});

describe('ramViolations', () => {
	it('lists entries whose card the current budget does not admit', () => {
		const budget = { Red: 2, Yellow: 0, Green: 0, Blue: 0 };
		const withinBudget: DeckEntry = {
			card: makeCard({ color: 'Red', cardType: 'Unit', ramRequired: 2 }),
			quantity: 1
		};
		const overBudget: DeckEntry = {
			card: makeCard({ color: 'Red', cardType: 'Unit', ramRequired: 3 }),
			quantity: 1
		};
		const offColor: DeckEntry = {
			card: makeCard({ color: 'Blue', cardType: 'Unit', ramRequired: 0 }),
			quantity: 1
		};

		expect(ramViolations([withinBudget, overBudget, offColor], budget)).toEqual([
			overBudget,
			offColor
		]);
	});

	it('is empty when every entry is admitted, including the empty-deck case', () => {
		expect(ramViolations([], EMPTY_BUDGET)).toEqual([]);
	});

	it('flags every entry against an empty budget (zero Legends chosen)', () => {
		const entry: DeckEntry = {
			card: makeCard({ color: 'Red', cardType: 'Unit', ramRequired: 0 }),
			quantity: 1
		};
		expect(ramViolations([entry], EMPTY_BUDGET)).toEqual([entry]);
	});
});

describe('legendNameConflicts', () => {
	it('groups Legends that share a base name', () => {
		const v1 = legend('V', 'Streetkid');
		const v2 = legend('V', 'Corporate Exile');
		const goro = legend('Goro Takemura', 'Hands Unclean');

		expect(legendNameConflicts([v1, v2, goro])).toEqual([{ baseName: 'V', legends: [v1, v2] }]);
	});

	it('is empty when every chosen Legend has a distinct base name', () => {
		const legends = [
			legend('V', 'Streetkid'),
			legend('Goro Takemura', 'Hands Unclean'),
			legend('Rebecca', 'Having a Moment')
		];
		expect(legendNameConflicts(legends)).toEqual([]);
	});

	it('is empty for zero or one Legend', () => {
		expect(legendNameConflicts([])).toEqual([]);
		expect(legendNameConflicts([legend('V', 'Streetkid')])).toEqual([]);
	});
});

describe('notLegalCards', () => {
	it('collects legends and main-deck cards the source API marks not-legal', () => {
		const stubLegend = makeCard({ cardType: 'Legend', tournamentLegal: false });
		const legalLegend = makeCard({ cardType: 'Legend' });
		const stubEntry: DeckEntry = {
			card: makeCard({ cardType: 'Unit', tournamentLegal: false }),
			quantity: 1
		};
		const legalEntry: DeckEntry = { card: makeCard({ cardType: 'Unit' }), quantity: 1 };

		expect(notLegalCards([stubLegend, legalLegend], [stubEntry, legalEntry])).toEqual([
			stubLegend,
			stubEntry.card
		]);
	});

	it('is empty when every legend and entry is tournament legal', () => {
		expect(notLegalCards([makeCard({ cardType: 'Legend' })], [])).toEqual([]);
	});
});

describe('deckIssues', () => {
	const legal = {
		totalCards: MIN_DECK_SIZE,
		sizeStatus: 'legal' as const,
		sideboardCards: SIDEBOARD_SIZE,
		sideboardStatus: 'legal' as const,
		sideboardLegends: [],
		violations: [],
		nameConflicts: [],
		notLegal: [],
		banned: [],
		incomingBans: []
	};

	it('is empty for a fully legal deck', () => {
		expect(deckIssues(legal)).toEqual([]);
	});

	it('reports an under-sized deck with the specific count and the legal minimum', () => {
		const issues = deckIssues({ ...legal, totalCards: 39, sizeStatus: 'under' });
		expect(issues).toEqual([
			{ kind: 'size', message: `Deck has 39 cards — the legal minimum is ${MIN_DECK_SIZE}.` }
		]);
	});

	it('reports an over-sized deck with the specific count and the legal maximum', () => {
		const issues = deckIssues({ ...legal, totalCards: 51, sizeStatus: 'over' });
		expect(issues).toEqual([
			{ kind: 'size', message: `Deck has 51 cards — the legal maximum is ${MAX_DECK_SIZE}.` }
		]);
	});

	it('says nothing about an empty sideboard — a legal deck without one', () => {
		expect(deckIssues({ ...legal, sideboardCards: 0, sideboardStatus: 'empty' })).toEqual([]);
	});

	it('reports a part-built sideboard with its count and the required size', () => {
		const issues = deckIssues({ ...legal, sideboardCards: 4, sideboardStatus: 'incomplete' });
		expect(issues).toEqual([
			{
				kind: 'sideboard',
				message: `Sideboard has 4 cards — a constructed sideboard is exactly ${SIDEBOARD_SIZE}.`
			}
		]);
	});

	it('reports an oversized sideboard — only reachable via a hand-edited payload', () => {
		const issues = deckIssues({ ...legal, sideboardCards: 8, sideboardStatus: 'over' });
		expect(issues).toEqual([
			{ kind: 'sideboard', message: `Sideboard has 8 cards — the maximum is ${SIDEBOARD_SIZE}.` }
		]);
	});

	it('reports Legends found in the sideboard by name', () => {
		const smasher = makeCard({ name: 'Adam Smasher: Full Chrome', cardType: 'Legend' });
		const issues = deckIssues({ ...legal, sideboardLegends: [smasher] });
		expect(issues).toEqual([
			{
				kind: 'sideboard',
				message: "Legends can't go in the sideboard: Adam Smasher: Full Chrome."
			}
		]);
	});

	it('reports RAM violations by card name', () => {
		const overBudget: DeckEntry = {
			card: makeCard({ name: 'Cyberdeck', cardType: 'Unit', ramRequired: 4 }),
			quantity: 1
		};
		const issues = deckIssues({ ...legal, violations: [overBudget] });
		expect(issues).toEqual([
			{ kind: 'ram', message: "1 card exceeds this deck's Legends' RAM: Cyberdeck." }
		]);
	});

	it('reports a Legend-name conflict by both full names and the shared base name', () => {
		const v1 = legend('V', 'Streetkid');
		const v2 = legend('V', 'Corporate Exile');
		const issues = deckIssues({
			...legal,
			nameConflicts: legendNameConflicts([v1, v2])
		});
		expect(issues).toEqual([
			{
				kind: 'legend-names',
				message: 'Legends can\'t share a name: V: Streetkid and V: Corporate Exile are both "V".'
			}
		]);
	});

	it('reports not-legal legends and cards by name', () => {
		const stub = makeCard({ name: 'Rebecca: Having a Moment', tournamentLegal: false });
		const issues = deckIssues({ ...legal, notLegal: [stub] });
		expect(issues).toEqual([
			{ kind: 'not-legal', message: "1 card isn't tournament legal: Rebecca: Having a Moment." }
		]);
	});

	it('combines every kind of issue at once', () => {
		const overBudget: DeckEntry = {
			card: makeCard({ name: 'Cyberdeck', cardType: 'Unit', ramRequired: 4 }),
			quantity: 1
		};
		const v1 = legend('V', 'Streetkid');
		const v2 = legend('V', 'Corporate Exile');
		const stub = makeCard({ name: 'Rebecca: Having a Moment', tournamentLegal: false });
		const issues = deckIssues({
			totalCards: 39,
			sizeStatus: 'under',
			sideboardCards: 4,
			sideboardStatus: 'incomplete',
			sideboardLegends: [],
			violations: [overBudget],
			nameConflicts: legendNameConflicts([v1, v2]),
			notLegal: [stub],
			banned: [{ card: overBudget.card, heat: 2 }],
			incomingBans: [{ card: stub, heat: 1, effectiveOn: '2027-01-15' }]
		});
		expect(issues.map((issue) => issue.kind)).toEqual([
			'size',
			'sideboard',
			'ram',
			'legend-names',
			'not-legal',
			'most-wanted',
			'most-wanted'
		]);
	});
});

describe('canCompleteWithLegend', () => {
	const unit = (color: 'Red' | 'Green' | 'Blue' | 'Yellow', ramRequired = 0): DeckEntry => ({
		card: makeCard({ color, cardType: 'Unit', ramRequired }),
		quantity: 1
	});
	const legendOf = (color: 'Red' | 'Green' | 'Blue' | 'Yellow') =>
		makeCard({ color, cardType: 'Legend', ramProvided: 2 });

	it('keeps every Legend eligible for an empty deck', () => {
		expect(canCompleteWithLegend([], legendOf('Green'), [], 2)).toBe(true);
	});

	it('keeps a color the deck does not use eligible while a slot is spare', () => {
		expect(canCompleteWithLegend([], legendOf('Green'), [unit('Red')], 2)).toBe(true);
	});

	it('drops a Legend that would leave too few slots for the deck’s colors', () => {
		const entries = [unit('Red'), unit('Blue'), unit('Yellow')];
		expect(canCompleteWithLegend([], legendOf('Green'), entries, 2)).toBe(false);
		expect(canCompleteWithLegend([], legendOf('Red'), entries, 2)).toBe(true);
	});

	it('counts the chosen Legends toward the colors the deck needs', () => {
		const entries = [unit('Red'), unit('Blue')];
		expect(
			canCompleteWithLegend([legendOf('Red'), legendOf('Blue')], legendOf('Green'), entries, 2)
		).toBe(true);
		expect(
			canCompleteWithLegend([legendOf('Green'), legendOf('Green')], legendOf('Red'), entries, 2)
		).toBe(false);
	});

	it('reserves slots for a color whose costliest card needs more than one Legend', () => {
		const entries = [unit('Red', 4), unit('Blue')];
		expect(canCompleteWithLegend([], legendOf('Green'), entries, 2)).toBe(false);
		expect(canCompleteWithLegend([], legendOf('Red'), entries, 2)).toBe(true);
	});

	it('is false when every slot is already taken', () => {
		const chosen = [legendOf('Red'), legendOf('Red'), legendOf('Red')];
		expect(canCompleteWithLegend(chosen, legendOf('Blue'), [], 2)).toBe(false);
	});
});

describe('mostWantedCards', () => {
	const change = (overrides: Partial<MostWantedChange> & Pick<MostWantedChange, 'slug'>) =>
		({
			heat: 2,
			announcedOn: '2027-01-01',
			effectiveOn: '2027-01-15',
			rationale: 'Because.',
			...overrides
		}) satisfies MostWantedChange;
	const smasher = makeCard({ slug: 'smasher', name: 'Adam Smasher', cardType: 'Legend' });
	const optics = makeCard({ slug: 'optics', name: 'Kiroshi Optics' });
	const clean = makeCard({ slug: 'clean', name: 'Clean Card' });

	it('is empty against an empty log — the shipped state', () => {
		expect(mostWantedCards([smasher, optics, clean], [], '2027-02-01')).toEqual({
			banned: [],
			incoming: []
		});
	});

	it('splits cards into banned today and announced-but-not-yet-effective', () => {
		const log = [
			change({ slug: 'smasher', heat: 3 }),
			change({ slug: 'optics', heat: 1, effectiveOn: '2027-03-01' })
		];

		const { banned, incoming } = mostWantedCards([smasher, optics, clean], log, '2027-02-01');

		expect(banned).toEqual([{ card: smasher, heat: 3 }]);
		expect(incoming).toEqual([{ card: optics, heat: 1, effectiveOn: '2027-03-01' }]);
	});

	it('flips on the effective date itself: banned that day, incoming the day before', () => {
		const log = [change({ slug: 'optics' })];
		expect(mostWantedCards([optics], log, '2027-01-14').banned).toEqual([]);
		expect(mostWantedCards([optics], log, '2027-01-14').incoming).toHaveLength(1);
		expect(mostWantedCards([optics], log, '2027-01-15').banned).toHaveLength(1);
		expect(mostWantedCards([optics], log, '2027-01-15').incoming).toEqual([]);
	});

	it('stops reporting a lifted card', () => {
		const log = [
			change({ slug: 'optics', effectiveOn: '2027-01-15' }),
			change({ slug: 'optics', heat: null, effectiveOn: '2027-02-15' })
		];
		expect(mostWantedCards([optics], log, '2027-02-01').banned).toHaveLength(1);
		expect(mostWantedCards([optics], log, '2027-02-15')).toEqual({ banned: [], incoming: [] });
	});

	it('does not warn about an upcoming lift or Heat change on a card already banned', () => {
		const log = [
			change({ slug: 'optics', heat: 3, effectiveOn: '2027-01-15' }),
			change({ slug: 'optics', heat: 1, effectiveOn: '2027-03-01' })
		];
		const { banned, incoming } = mostWantedCards([optics], log, '2027-02-01');
		expect(banned).toEqual([{ card: optics, heat: 3 }]);
		expect(incoming).toEqual([]);
	});

	it('reports a card once even when it is listed twice (main deck and sideboard)', () => {
		const log = [change({ slug: 'optics' })];
		expect(mostWantedCards([optics, optics], log, '2027-02-01').banned).toHaveLength(1);
	});

	it('orders the hottest first, then by name', () => {
		const log = [
			change({ slug: 'smasher', heat: 1 }),
			change({ slug: 'optics', heat: 3 }),
			change({ slug: 'clean', heat: 3 })
		];
		const { banned } = mostWantedCards([smasher, optics, clean], log, '2027-02-01');
		expect(banned.map((hit) => hit.card.slug)).toEqual(['clean', 'optics', 'smasher']);
	});

	describe('as deck issues', () => {
		const legal = {
			totalCards: MIN_DECK_SIZE,
			sizeStatus: 'legal' as const,
			sideboardCards: SIDEBOARD_SIZE,
			sideboardStatus: 'legal' as const,
			sideboardLegends: [],
			violations: [],
			nameConflicts: [],
			notLegal: [],
			banned: [],
			incomingBans: []
		};

		it('names every banned card with its Heat, and says what that means', () => {
			expect(
				deckIssues({
					...legal,
					banned: [
						{ card: optics, heat: 2 },
						{ card: smasher, heat: 1 }
					]
				})
			).toEqual([
				{
					kind: 'most-wanted',
					message:
						"2 cards are on Night City's Most Wanted list — illegal in sanctioned play: Kiroshi Optics (★★), Adam Smasher (★)."
				}
			]);
		});

		it('says "1 card is" for a single ban', () => {
			expect(deckIssues({ ...legal, banned: [{ card: optics, heat: 3 }] })[0]?.message).toMatch(
				/^1 card is on Night City's Most Wanted/
			);
		});

		it('gives each incoming ban its own dated line', () => {
			expect(
				deckIssues({
					...legal,
					incomingBans: [{ card: optics, heat: 2, effectiveOn: '2027-01-15' }]
				})
			).toEqual([
				{
					kind: 'most-wanted',
					message: "Kiroshi Optics joins Night City's Most Wanted (★★) on January 15, 2027."
				}
			]);
		});
	});
});
