/**
 * What the event pages are built from, over the captured tournament 485070 — the same fixtures the ingest is tested
 * with, run through the ingest's own builder and then through this one, so the two halves are tested against each
 * other rather than against hand-written rows.
 */
import { describe, expect, it } from 'vitest';
import { dataset } from '../cards/index.ts';
import { buildTournament } from './build.ts';
import {
	buildEventSummary,
	deckView,
	legendsOfLine,
	matchView,
	standingView,
	type MatchRow
} from './event-view.ts';
import { ID, WINNER_DECK, deckText, details, info, matches, standings, view } from './testing.ts';

const onlyWinnerHasADeck = standings.map((standing) =>
	standing.Rank === 1 ? standing : { ...standing, Decklists: [] }
);
const built = buildTournament({
	details,
	info,
	rounds: view.rounds,
	standings: onlyWinnerHasADeck,
	matches,
	deckTexts: new Map([[WINNER_DECK, deckText]]),
	cards: dataset.cards
});

/** What the data layer selects for the built Tournament. */
const tournament = {
	...built.tournament,
	kind: built.tournament.kind ?? 'Other',
	id: ID,
	venue: built.tournament.venue ?? null,
	tournamentType: built.tournament.tournamentType ?? null,
	entryFee: built.tournament.entryFee ?? null,
	registration: built.tournament.registration ?? null,
	capacity: built.tournament.capacity ?? null,
	resultsOnly: false,
	standingsDerived: false,
	dayTwoRound: null,
	dayTwoPlayers: null,
	dayTwoPoints: null,
	cutSize: null,
	ingestedAt: new Date(0)
};
const deckRow = (guid: string) => {
	const deck = built.decks.find((d) => d.guid === guid);
	if (!deck) throw new Error(`no deck ${guid}`);
	return {
		...deck,
		legendLine: deck.legendLine ?? null,
		ram: deck.ram ?? null,
		unresolved: deck.unresolved ?? 0
	};
};
const nameOf = (id: number) =>
	built.players.find((p) => p.id === id)?.displayName ?? `Player ${id}`;

describe('the event summary', () => {
	const summary = buildEventSummary({ tournament, rounds: built.rounds, deckCount: 1 });

	it('describes the event and links back to Melee', () => {
		expect(summary).toMatchObject({
			id: 485070,
			name: 'The Hungry Dragon, Cyberpunk TCG: Night City Showdown',
			organizer: 'The_hungry_dragon',
			playerCount: 14,
			deckCount: 1,
			meleeUrl: 'https://melee.gg/Tournament/View/485070'
		});
		expect(summary.startsAt).toBe(Date.parse('2026-11-16T00:30:00Z'));
	});

	it("carries the header's fields and a kind derived from the name", () => {
		expect(summary).toMatchObject({
			kind: 'Showdown',
			venue: 'the hungry dragon',
			tournamentType: 'Tabletop',
			entryFee: '$20.00 (External to Melee)',
			registration: 'Open Registration',
			capacity: 32
		});
	});

	it('numbers its rounds in order, and knows it had no playoff', () => {
		expect(summary.rounds.map((r) => r.number)).toEqual([1, 2, 3, 4]);
		expect(summary.hasCut).toBe(false);
	});

	it('knows an event had a playoff from a round Melee names something other than "Round N"', () => {
		const rounds = [...built.rounds, { ...built.rounds[0], number: 5, name: 'Finals' }];
		expect(buildEventSummary({ tournament, rounds, deckCount: 1 }).hasCut).toBe(true);
	});

	it('carries the layout: a second day and the size of the cut', () => {
		const twoDay = {
			...tournament,
			dayTwoRound: 9,
			dayTwoPlayers: 211,
			dayTwoPoints: 18,
			cutSize: 16
		};
		expect(
			buildEventSummary({ tournament: twoDay, rounds: built.rounds, deckCount: 1 })
		).toMatchObject({
			dayTwoRound: 9,
			dayTwoPlayers: 211,
			dayTwoPoints: 18,
			cutSize: 16
		});
	});
});

describe('a standing', () => {
	const winner = built.standings.find((s) => s.rank === 1)!;
	const loser = built.standings.find((s) => s.rank === 2)!;
	const row = (standing: typeof winner, deck: ReturnType<typeof deckRow> | null) =>
		standingView({
			standing: { ...standing, deckGuid: standing.deckGuid ?? null },
			player: { id: standing.playerId, displayName: nameOf(standing.playerId) },
			deck
		});

	it('carries its record', () => {
		expect(row(winner, null)).toMatchObject({
			rank: 1,
			name: 'TentacleMom',
			points: 12,
			wins: 4,
			losses: 0,
			draws: 0
		});
	});

	it("reads its deck's Legends from the stored line, and its RAM", () => {
		const deck = row(winner, deckRow(WINNER_DECK)).deck;
		expect(deck?.legends).toHaveLength(3);
		expect(deck?.legends).toEqual([...(deck?.legends ?? [])].sort());
		expect(deck?.ram).toMatch(/^[bgry]+$/);
	});

	it('is deck-less, not missing, when its player registered no list', () => {
		expect(row(loser, null).deck).toBeNull();
	});

	it('splits a legend line into its slugs, and an unreadable one into none', () => {
		expect(legendsOfLine('a+b+c')).toEqual(['a', 'b', 'c']);
		expect(legendsOfLine(null)).toEqual([]);
	});
});

describe('a deck in full', () => {
	const deck = deckView(
		deckRow(WINNER_DECK),
		built.deckCards.map((card, id) => ({ ...card, id }))
	);

	it('is three Legends and copy-sorted boards', () => {
		expect(deck.legends).toHaveLength(3);
		expect(deck.main.reduce((n, c) => n + c.quantity, 0)).toBe(40);
		expect(deck.side.reduce((n, c) => n + c.quantity, 0)).toBe(7);
		const quantities = deck.main.map((c) => c.quantity);
		expect(quantities).toEqual([...quantities].sort((a, b) => b - a));
	});
});

describe('a match', () => {
	const first = {
		id: 1,
		...built.matches[0],
		tableNumber: built.matches[0].tableNumber ?? null,
		playerB: built.matches[0].playerB ?? null
	};
	const side = (id: number | null) => (id === null ? null : { name: nameOf(id), line: 'a+b+c' });
	const rowOf = (match: typeof first): MatchRow => ({
		match,
		a: side(match.playerA)!,
		b: side(match.playerB)
	});

	it('names both sides with their Legends', () => {
		const shown = matchView(rowOf(first));
		expect(shown.a).toMatchObject({
			playerId: first.playerA,
			name: nameOf(first.playerA),
			legends: ['a', 'b', 'c']
		});
		expect(shown.b?.playerId).toBe(first.playerB);
		expect(shown.round).toBe(first.round);
	});

	it('keeps a bye as a match with no opponent', () => {
		expect(matchView(rowOf({ ...first, playerB: null, kind: 'bye' }))).toMatchObject({
			b: null,
			kind: 'bye'
		});
	});
});
