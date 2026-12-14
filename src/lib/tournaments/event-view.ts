/**
 * One Tournament, shaped for its pages — the contract the event views (standings, podium, rounds) share.
 *
 * Pure: it takes the rows the data layer selected and returns plain values, so the page's behaviour is tested
 * against the same fixtures the ingest is, with no database. The Cards in a deck are slugs here, not `Card`s:
 * resolving them to names and art is the view's job, which keeps this module free of the dataset and free to run on
 * the server.
 *
 * **An event is not one load.** A big one is 1,700 standings, 6,000 matches and 1,700 decks of fifty cards each, and
 * a page shows a screenful of it. So the header (`EventSummary`) is its own small read, and each view asks for its
 * slice: a page of standings, a page of one round, the playoff. Nothing here holds a whole event.
 */
import { isPlayoffRound } from './rounds.ts';
import type { EventKind } from './kind.ts';
import type {
	players,
	standings,
	tournamentDeckCards,
	tournamentDecks,
	tournamentMatches,
	tournamentRounds,
	tournaments
} from '../server/db/schema.ts';

export type CardCount = { slug: string; quantity: number };

/** What a standing row, a match side or a bracket seat shows of a deck. */
export type DeckSummary = {
	guid: string;
	/** The player's own label for it; not an archetype. */
	name: string;
	/** The deck's Legend slugs, sorted. Normally three. */
	legends: string[];
	/** What the Legends provide together, as a `legends:` value (`ram.ts`); null when unknown. */
	ram: string | null;
};

/** A deck read in full: the lists, for the few places that open one (the podium). */
export type DeckView = DeckSummary & {
	main: CardCount[];
	side: CardCount[];
	/** Lines that named no single Card when the deck was read. */
	unresolved: number;
};

export type StandingView<D extends DeckSummary = DeckSummary> = {
	rank: number;
	playerId: number;
	name: string;
	points: number;
	wins: number;
	losses: number;
	draws: number;
	/** Null: this player registered no list (or a blank one). */
	deck: D | null;
};

export type MatchSide = { playerId: number; name: string; legends: string[] };
export type MatchView = {
	/** `RoundView.number`, not Melee's round id. */
	round: number;
	table: number | null;
	a: MatchSide;
	/** Null for a bye. */
	b: MatchSide | null;
	gamesA: number;
	gamesB: number;
	draws: number;
	kind: 'played' | 'draw' | 'bye' | 'forfeit';
};

export type RoundView = { number: number; name: string };

/** How an event was laid out (`structure.ts`, `tournaments.day_two_*`, `cut_size`). */
export type EventLayout = {
	/** The first round of Day 2, or null for a one-day event. */
	dayTwoRound: number | null;
	/** Players who made it. */
	dayTwoPlayers: number | null;
	/** The fewest points one had entering it. */
	dayTwoPoints: number | null;
	/** Players in the top cut's first round, or null without a cut. */
	cutSize: number | null;
};

/** Everything the header and the tabs need, and nothing that grows with the field. */
export type EventSummary = EventLayout & {
	id: number;
	name: string;
	/** Milliseconds since the epoch, UTC. */
	startsAt: number;
	organizer: string;
	playerCount: number;
	deckCount: number;
	/** Kept for its results alone: nobody published a list, so there are no decks to show (`tournaments.results_only`). */
	resultsOnly: boolean;
	/** Melee never published the last round's standings; the ranking was derived from the matches (`tournaments.standings_derived`). */
	standingsDerived: boolean;
	/** Decided from the name by `kind.ts` when ingested; see `tournaments.kind`. */
	kind: EventKind;
	/** From Melee's page header; each null when it couldn't be read. */
	venue: string | null;
	tournamentType: string | null;
	entryFee: string | null;
	registration: string | null;
	capacity: number | null;
	/** The same Tournament on Melee. */
	meleeUrl: string;
	rounds: RoundView[];
	/** Whether it had a playoff: a round Melee names something other than "Round N". */
	hasCut: boolean;
};

export function buildEventSummary(rows: {
	tournament: typeof tournaments.$inferSelect;
	rounds: readonly (typeof tournamentRounds.$inferSelect)[];
	deckCount: number;
}): EventSummary {
	const { tournament } = rows;
	const rounds = rows.rounds
		.map((round) => ({ number: round.number, name: round.name }))
		.sort((a, b) => a.number - b.number);
	return {
		id: tournament.id,
		name: tournament.name,
		startsAt: tournament.startsAt.getTime(),
		organizer: tournament.organizerName,
		playerCount: tournament.playerCount,
		deckCount: rows.deckCount,
		resultsOnly: tournament.resultsOnly,
		standingsDerived: tournament.standingsDerived,
		kind: tournament.kind,
		venue: tournament.venue,
		tournamentType: tournament.tournamentType,
		entryFee: tournament.entryFee,
		registration: tournament.registration,
		capacity: tournament.capacity,
		meleeUrl: `https://melee.gg/Tournament/View/${tournament.id}`,
		rounds,
		hasCut: rounds.some((round) => isPlayoffRound(round.name)),
		dayTwoRound: tournament.dayTwoRound,
		dayTwoPlayers: tournament.dayTwoPlayers,
		dayTwoPoints: tournament.dayTwoPoints,
		cutSize: tournament.cutSize
	};
}

/** A deck's Legends as `tournament_decks.legend_line` stores them: slugs, sorted, joined with `+`. */
export const legendsOfLine = (line: string | null): string[] => (line ? line.split('+') : []);

type DeckRow = Pick<typeof tournamentDecks.$inferSelect, 'guid' | 'name' | 'legendLine' | 'ram'>;

export type StandingRow = {
	standing: typeof standings.$inferSelect;
	// Named, not the whole row: `players.username_key` is the database's own copy of the username for matching,
	// and a page does not need to carry it.
	player: Pick<typeof players.$inferSelect, 'id' | 'displayName'>;
	deck: DeckRow | null;
};

const summaryOf = (deck: DeckRow): DeckSummary => ({
	guid: deck.guid,
	name: deck.name,
	legends: legendsOfLine(deck.legendLine),
	ram: deck.ram ?? null
});

export const standingView = ({ standing, player, deck }: StandingRow): StandingView => ({
	rank: standing.rank,
	playerId: player.id,
	name: player.displayName,
	points: standing.points,
	wins: standing.matchWins,
	losses: standing.matchLosses,
	draws: standing.matchDraws,
	deck: deck ? summaryOf(deck) : null
});

export type MatchRow = {
	match: typeof tournamentMatches.$inferSelect;
	a: { name: string; line: string | null };
	/** Null for a bye. */
	b: { name: string; line: string | null } | null;
};

export const matchView = ({ match, a, b }: MatchRow): MatchView => ({
	round: match.round,
	table: match.tableNumber,
	a: { playerId: match.playerA, name: a.name, legends: legendsOfLine(a.line) },
	b:
		match.playerB === null || !b
			? null
			: { playerId: match.playerB, name: b.name, legends: legendsOfLine(b.line) },
	gamesA: match.gamesA,
	gamesB: match.gamesB,
	draws: match.draws,
	kind: match.kind
});

const byQuantityThenSlug = (a: CardCount, b: CardCount) =>
	b.quantity - a.quantity || a.slug.localeCompare(b.slug);

/** A deck with its lists, from its row and its cards. */
export function deckView(
	deck: typeof tournamentDecks.$inferSelect,
	cards: readonly (typeof tournamentDeckCards.$inferSelect)[]
): DeckView {
	const board = (which: 'main' | 'legend' | 'side') =>
		cards
			.filter((card) => card.board === which)
			.map((card) => ({ slug: card.cardSlug, quantity: card.quantity }))
			.sort(byQuantityThenSlug);
	return {
		guid: deck.guid,
		name: deck.name,
		legends: board('legend')
			.map((card) => card.slug)
			.sort(),
		ram: deck.ram ?? null,
		main: board('main'),
		side: board('side'),
		unresolved: deck.unresolved
	};
}
