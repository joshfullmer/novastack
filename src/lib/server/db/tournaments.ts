/**
 * Tournament data access — the only place route code reads the Melee-ingested tables
 * (`docs/spec/tournaments.md` §3). Read-only: `pnpm melee` is the one writer.
 *
 * Selects rows and hands them to `event-view.ts`, which is where the page's shape is decided and tested.
 */
import {
	and,
	count,
	desc,
	eq,
	gte,
	inArray,
	isNotNull,
	lt,
	lte,
	max,
	min,
	or,
	sum
} from 'drizzle-orm';
import {
	ANY_EVENT,
	buildEventList,
	eventPageCount,
	EVENTS_PER_PAGE,
	type EventListItem,
	type EventListPage,
	type EventQuery
} from '#lib/tournaments/event-list.js';
import { EVENT_KINDS } from '#lib/tournaments/kind.js';
import {
	buildEventSummary,
	deckView,
	matchView,
	standingView,
	type DeckView,
	type EventSummary,
	type MatchView,
	type StandingView
} from '#lib/tournaments/event-view.js';
import { isPlayoffRound } from '#lib/tournaments/rounds.js';
import { alias, type BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import { contains } from './like.js';
import type * as schema from './schema.js';
import {
	players,
	standings,
	tournamentDeckCards,
	tournamentDecks,
	tournamentMatches,
	tournamentRounds,
	tournaments
} from './schema.js';

/**
 * The common base of D1's Drizzle database and the test harness's (`test-db.ts`), so these functions
 * run in production against D1 and in tests against a real SQLite, unchanged.
 */
export type Db = BaseSQLiteDatabase<'async', unknown, typeof schema>;

/**
 * One Tournament's header: its row, its rounds and how many decks it has, and nothing that grows with the field. Every
 * view of the event shares it (the layout loads it once); the lists each view shows are the functions below, a page
 * at a time. A 1,700-player event used to be one read of every standing, deck, card and match, which is why its page
 * took seconds.
 */
export async function getEventSummary(db: Db, id: number): Promise<EventSummary | null> {
	const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, id));
	if (!tournament) return null;
	const [rounds, [decks]] = await Promise.all([
		db.select().from(tournamentRounds).where(eq(tournamentRounds.tournamentId, id)),
		db
			.select({ n: count() })
			.from(standings)
			.where(and(eq(standings.tournamentId, id), isNotNull(standings.deckGuid)))
	]);
	return buildEventSummary({ tournament, rounds, deckCount: decks?.n ?? 0 });
}

/** Standings per page: a screenful or three, and a page that is fast to read, render and send. */
export const STANDINGS_PER_PAGE = 50;
/** Matches per page of a round. */
export const MATCHES_PER_PAGE = 50;

export type Paged<T> = { rows: T[]; total: number; page: number; pages: number };

const pagesOf = (total: number, size: number) => Math.max(1, Math.ceil(total / size));

/** Which of an event's decks a standings page is narrowed to: those of one RAM, or of one set of Legends. */
export type DeckFilter = { ram?: string | null; line?: string | null };

/**
 * The standings the event was ranked into, `STANDINGS_PER_PAGE` at a time, best first, optionally only the players of
 * one RAM or one set of Legends (`filter`). A page past the end is the last.
 */
export async function getEventStandings(
	db: Db,
	id: number,
	asked: number,
	filter: DeckFilter = {}
): Promise<Paged<StandingView>> {
	const where = and(
		eq(standings.tournamentId, id),
		filter.ram ? eq(tournamentDecks.ram, filter.ram) : undefined,
		filter.line ? eq(tournamentDecks.legendLine, filter.line) : undefined
	);
	const [totals] = await db
		.select({ n: count() })
		.from(standings)
		.leftJoin(tournamentDecks, eq(tournamentDecks.guid, standings.deckGuid))
		.where(where);
	const total = totals?.n ?? 0;
	const pages = pagesOf(total, STANDINGS_PER_PAGE);
	const page = Math.min(Math.max(1, asked), pages);
	const rows = await db
		.select({
			standing: standings,
			player: { id: players.id, displayName: players.displayName },
			deck: {
				guid: tournamentDecks.guid,
				name: tournamentDecks.name,
				legendLine: tournamentDecks.legendLine,
				ram: tournamentDecks.ram
			}
		})
		.from(standings)
		.innerJoin(players, eq(players.id, standings.playerId))
		.leftJoin(tournamentDecks, eq(tournamentDecks.guid, standings.deckGuid))
		.where(where)
		// Rank, then player: a tie (a derived ranking) still pages without a gap or a repeat.
		.orderBy(standings.rank, standings.playerId)
		.limit(STANDINGS_PER_PAGE)
		.offset((page - 1) * STANDINGS_PER_PAGE);
	return {
		rows: rows.map((row) => standingView({ ...row, deck: row.deck?.guid ? row.deck : null })),
		total,
		page,
		pages
	};
}

/** Matches with each side's name and Legends, for the rounds asked (`inRounds`), in table order. */
async function matchesOf(
	db: Db,
	id: number,
	inRounds: readonly number[],
	range?: { limit: number; offset: number }
): Promise<MatchView[]> {
	const [pa, pb] = [alias(players, 'pa'), alias(players, 'pb')];
	const [sa, sb] = [alias(standings, 'sa'), alias(standings, 'sb')];
	const [da, dbk] = [alias(tournamentDecks, 'da'), alias(tournamentDecks, 'dbk')];
	const m = tournamentMatches;
	const query = db
		.select({
			match: m,
			aName: pa.displayName,
			bName: pb.displayName,
			aLine: da.legendLine,
			bLine: dbk.legendLine
		})
		.from(m)
		.innerJoin(pa, eq(pa.id, m.playerA))
		.leftJoin(pb, eq(pb.id, m.playerB))
		.leftJoin(sa, and(eq(sa.tournamentId, m.tournamentId), eq(sa.playerId, m.playerA)))
		.leftJoin(sb, and(eq(sb.tournamentId, m.tournamentId), eq(sb.playerId, m.playerB)))
		.leftJoin(da, eq(da.guid, sa.deckGuid))
		.leftJoin(dbk, eq(dbk.guid, sb.deckGuid))
		.where(and(eq(m.tournamentId, id), inArray(m.round, [...inRounds])))
		.orderBy(m.round, m.tableNumber, m.id);
	const rows = await (range ? query.limit(range.limit).offset(range.offset) : query);
	return rows.map((row) =>
		matchView({
			match: row.match,
			a: { name: row.aName, line: row.aLine },
			b: row.bName === null ? null : { name: row.bName, line: row.bLine }
		})
	);
}

/** One round's matches, `MATCHES_PER_PAGE` at a time. A page past the end is the last. */
export async function getEventRound(
	db: Db,
	id: number,
	round: number,
	asked: number
): Promise<Paged<MatchView>> {
	const [totals] = await db
		.select({ n: count() })
		.from(tournamentMatches)
		.where(and(eq(tournamentMatches.tournamentId, id), eq(tournamentMatches.round, round)));
	const total = totals?.n ?? 0;
	const pages = pagesOf(total, MATCHES_PER_PAGE);
	const page = Math.min(Math.max(1, asked), pages);
	const rows = await matchesOf(db, id, [round], {
		limit: MATCHES_PER_PAGE,
		offset: (page - 1) * MATCHES_PER_PAGE
	});
	return { rows, total, page, pages };
}

/** Finishers shown without a bracket: the podium, the top eight, then chips for the field. */
export const PODIUM_FIELD = 64;

/**
 * The end of the event: the best-ranked standings (the playoff's players, or `PODIUM_FIELD` of a Swiss-only event), the
 * playoff's matches, and the lists of the top three, which the podium opens. Whatever else is in the field is the
 * standings' to page through.
 */
export async function getEventPodium(db: Db, event: EventSummary) {
	const upTo = event.hasCut ? Math.max(event.cutSize ?? 0, 8) : PODIUM_FIELD;
	const playoff = event.rounds.filter((round) => isPlayoffRound(round.name)).map((r) => r.number);
	const [rows, matches] = await Promise.all([
		db
			.select({
				standing: standings,
				player: { id: players.id, displayName: players.displayName },
				deck: {
					guid: tournamentDecks.guid,
					name: tournamentDecks.name,
					legendLine: tournamentDecks.legendLine,
					ram: tournamentDecks.ram
				}
			})
			.from(standings)
			.innerJoin(players, eq(players.id, standings.playerId))
			.leftJoin(tournamentDecks, eq(tournamentDecks.guid, standings.deckGuid))
			.where(and(eq(standings.tournamentId, event.id), lte(standings.rank, upTo)))
			.orderBy(standings.rank, standings.playerId),
		playoff.length > 0 ? matchesOf(db, event.id, playoff) : Promise.resolve([])
	]);
	const finishers = rows.map((row) =>
		standingView({ ...row, deck: row.deck?.guid ? row.deck : null })
	);

	// The lists of the top three (a Swiss-only event's podium panels); a bracket's players link to their deck.
	const opened = event.hasCut
		? []
		: finishers.slice(0, 3).flatMap((s) => (s.deck ? [s.deck.guid] : []));
	const [deckRows, cardRows] =
		opened.length === 0
			? [[], []]
			: await Promise.all([
					db.select().from(tournamentDecks).where(inArray(tournamentDecks.guid, opened)),
					db.select().from(tournamentDeckCards).where(inArray(tournamentDeckCards.deckGuid, opened))
				]);
	const decks: Record<string, DeckView> = Object.fromEntries(
		deckRows.map((deck) => [
			deck.guid,
			deckView(
				deck,
				cardRows.filter((card) => card.deckGuid === deck.guid)
			)
		])
	);
	return { standings: finishers, matches, decks, total: event.playerCount };
}

/** The standings at exactly these ranks, best first: whoever the event's hand-kept results (`encrypted.ts`) name. */
export async function getStandingsAtRanks(db: Db, id: number, ranks: readonly number[]) {
	const rows = await db
		.select({
			standing: standings,
			player: { id: players.id, displayName: players.displayName },
			deck: {
				guid: tournamentDecks.guid,
				name: tournamentDecks.name,
				legendLine: tournamentDecks.legendLine,
				ram: tournamentDecks.ram
			}
		})
		.from(standings)
		.innerJoin(players, eq(players.id, standings.playerId))
		.leftJoin(tournamentDecks, eq(tournamentDecks.guid, standings.deckGuid))
		.where(and(eq(standings.tournamentId, id), inArray(standings.rank, [...ranks])))
		.orderBy(standings.rank, standings.playerId);
	return rows.map((row) => standingView({ ...row, deck: row.deck?.guid ? row.deck : null }));
}

/**
 * One page of Tournaments, newest first, with what a list row or card needs.
 *
 * **Aggregates, not rows**: counts per event and one row per Legend, for this page's events only, so
 * the cost is the same at ten events and at a thousand (D1 bills by rows read; the full-deck reads
 * belong to the event page, which wants them). The "showcase" is the best-placed player who registered
 * a deck, found by joining each event's minimum deck-holding rank back to its standing.
 */
export async function getEventList(
	db: Db,
	requested: Partial<EventQuery> = {}
): Promise<EventListPage> {
	const asked = { ...ANY_EVENT, ...requested };
	const inYear =
		asked.year === null
			? undefined
			: and(
					gte(tournaments.startsAt, new Date(Date.UTC(asked.year, 0, 1))),
					lt(tournaments.startsAt, new Date(Date.UTC(asked.year + 1, 0, 1)))
				);
	const matchesText =
		asked.q === null
			? undefined
			: or(contains(tournaments.name, asked.q), contains(tournaments.organizerName, asked.q));
	// Events kept for their results alone have no decks, and the list, its counts and its filters are about decks.
	const others = and(eq(tournaments.resultsOnly, false), inYear, matchesText);
	const where = and(
		others,
		asked.kinds.length === 0 ? undefined : inArray(tournaments.kind, [...asked.kinds])
	);

	const [[totals], kindCounts, [span]] = await Promise.all([
		db
			.select({ total: count(), players: sum(tournaments.playerCount).mapWith(Number) })
			.from(tournaments)
			.where(where),
		db
			.select({ kind: tournaments.kind, count: count() })
			.from(tournaments)
			.where(others)
			.groupBy(tournaments.kind),
		db
			.select({ first: min(tournaments.startsAt), last: max(tournaments.startsAt) })
			.from(tournaments)
			.where(eq(tournaments.resultsOnly, false))
	]);
	const total = totals?.total ?? 0;
	const pages = eventPageCount(total);
	const page = Math.min(Math.max(1, asked.page), pages);

	const kinds = EVENT_KINDS.flatMap((kind) => {
		const n = kindCounts.find((row) => row.kind === kind)?.count ?? 0;
		return n > 0 || asked.kinds.includes(kind) ? [{ kind, count: n }] : [];
	});
	const newest = span?.last ? new Date(span.last).getUTCFullYear() : null;
	const oldest = span?.first ? new Date(span.first).getUTCFullYear() : null;
	const years =
		newest === null || oldest === null
			? []
			: Array.from({ length: newest - oldest + 1 }, (_, i) => newest - i);
	const frame = { total, page, pages, query: { ...asked, page }, kinds, years };

	const events = await db
		.select()
		.from(tournaments)
		.where(where)
		.orderBy(desc(tournaments.startsAt), desc(tournaments.id))
		.limit(EVENTS_PER_PAGE)
		.offset((page - 1) * EVENTS_PER_PAGE);
	return { events: await eventItems(db, events), players: totals?.players ?? 0, ...frame };
}

/** The events picked out to be shown first (`FEATURED_EVENTS`), as the list shows them, in the order picked. */
export async function getFeaturedEvents(db: Db, ids: readonly number[]): Promise<EventListItem[]> {
	if (ids.length === 0) return [];
	const events = await db
		.select()
		.from(tournaments)
		.where(and(inArray(tournaments.id, [...ids]), eq(tournaments.resultsOnly, false)));
	// `eventItems` lists newest first; a hand-picked list is in the order it was picked.
	const items = await eventItems(db, events);
	return ids.flatMap((id) => items.filter((item) => item.id === id));
}

/** What a list row or card shows of each event: its counts, its winner and the deck to show for it. */
async function eventItems(
	db: Db,
	events: (typeof tournaments.$inferSelect)[]
): Promise<EventListItem[]> {
	const ids = events.map((event) => event.id);
	if (ids.length === 0) return [];

	const best = db
		.select({ tournamentId: standings.tournamentId, rank: min(standings.rank).as('best_rank') })
		.from(standings)
		.where(and(isNotNull(standings.deckGuid), inArray(standings.tournamentId, ids)))
		.groupBy(standings.tournamentId)
		.as('best');

	const [rounds, decks, winners, showcase, legends] = await Promise.all([
		db
			.select({ tournamentId: tournamentRounds.tournamentId, rounds: count() })
			.from(tournamentRounds)
			.where(inArray(tournamentRounds.tournamentId, ids))
			.groupBy(tournamentRounds.tournamentId),
		db
			.select({ tournamentId: tournamentDecks.tournamentId, decks: count() })
			.from(tournamentDecks)
			.where(inArray(tournamentDecks.tournamentId, ids))
			.groupBy(tournamentDecks.tournamentId),
		db
			.select({ tournamentId: standings.tournamentId, name: players.displayName })
			.from(standings)
			.innerJoin(players, eq(players.id, standings.playerId))
			.where(and(eq(standings.rank, 1), inArray(standings.tournamentId, ids))),
		db
			.select({
				tournamentId: standings.tournamentId,
				rank: standings.rank,
				name: players.displayName,
				cardSlug: tournamentDeckCards.cardSlug
			})
			.from(standings)
			.innerJoin(
				best,
				and(eq(best.tournamentId, standings.tournamentId), eq(best.rank, standings.rank))
			)
			.innerJoin(players, eq(players.id, standings.playerId))
			.innerJoin(
				tournamentDeckCards,
				and(
					eq(tournamentDeckCards.deckGuid, standings.deckGuid),
					eq(tournamentDeckCards.board, 'legend')
				)
			),
		db
			.select({
				tournamentId: tournamentDeckCards.tournamentId,
				cardSlug: tournamentDeckCards.cardSlug,
				decks: count()
			})
			.from(tournamentDeckCards)
			.where(
				and(eq(tournamentDeckCards.board, 'legend'), inArray(tournamentDeckCards.tournamentId, ids))
			)
			.groupBy(tournamentDeckCards.tournamentId, tournamentDeckCards.cardSlug)
	]);

	return buildEventList({ tournaments: events, rounds, decks, winners, showcase, legends });
}
