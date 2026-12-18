/**
 * The meta statistics, as grouped aggregates over the ingested tables (`docs/spec/tournaments.md` §6).
 *
 * SQL does the counting so a view's cost grows with the number of *groups* it returns, not with the
 * number of decks it reads into memory. (D1 still bills by rows scanned; the indexes in schema.ts are
 * what keep that down, and `rows_read` is measured on the real thing, not here.) Every query takes a
 * `Period`: a Tournament counts when its start falls in the window.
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
	min,
	ne,
	sql,
	type SQL,
	type SQLWrapper
} from 'drizzle-orm';
import { alias, type SQLiteColumn } from 'drizzle-orm/sqlite-core';
import {
	buildCardStats,
	buildCardUsage,
	type ConversionRow,
	type SwissRow,
	type CardStat,
	type CardUsage
} from '#lib/tournaments/cards.js';
import {
	buildMirrors,
	type MirrorBoard,
	type MirrorRow,
	type MirrorView
} from '#lib/tournaments/mirrors.js';
import {
	buildLines,
	buildMeta,
	matrixCount,
	TOP_64,
	type MatrixSize,
	type GroupStat,
	type LineRow,
	type MetaView,
	type Phase
} from '#lib/tournaments/meta.js';
import { EVENT_KINDS, type EventKind } from '#lib/tournaments/kind.js';
import type { MetaRow, Period } from '#lib/tournaments/period.js';
import type { DayRow } from '#lib/tournaments/trend.js';
import type { Db, Paged } from './tournaments.js';
import {
	metas,
	players,
	standings,
	tournamentDeckCards,
	tournamentDecks,
	tournamentMatches,
	tournamentRounds,
	tournaments
} from './schema.js';

/**
 * The scope as a condition on the Tournament: its start within the window, and, when set, its kinds and
 * size. No condition for anything unbounded.
 */
export const inPeriod = (period: Period, withResultsOnly = false): SQL | undefined =>
	and(
		// An event kept for its results alone (`results_only`: nobody published a list) is in no statistic about
		// decks, and there are ten of them to every ordinary event, so leaving it out is the default and
		// including it, which only a Team's results views do, is asked for.
		withResultsOnly ? undefined : eq(tournaments.resultsOnly, false),
		period.from === null ? undefined : gte(tournaments.startsAt, new Date(period.from)),
		period.to === null ? undefined : lt(tournaments.startsAt, new Date(period.to)),
		period.kinds.length === 0 ? undefined : inArray(tournaments.kind, [...period.kinds]),
		period.minPlayers === null ? undefined : gte(tournaments.playerCount, period.minPlayers),
		period.eventId == null ? undefined : eq(tournaments.id, period.eventId)
	);

/** `SUM(expr)` that is 0 rather than NULL for an empty group, as a number. */
const total = (expression: SQL) => sql<number>`coalesce(sum(${expression}), 0)`.mapWith(Number);

const one = (condition: SQL) => sql`case when ${condition} then 1 else 0 end`;

/** The kinds of event ingested so far, so a selector offers only choices that can match something. */
export async function getEventKinds(db: Db): Promise<EventKind[]> {
	const rows = await db
		.selectDistinct({ kind: tournaments.kind })
		.from(tournaments)
		.where(eq(tournaments.resultsOnly, false));
	return EVENT_KINDS.filter((kind) => rows.some((row) => row.kind === kind));
}

/** Every `metas` row, for the period selector. */
export async function getMetas(db: Db): Promise<MetaRow[]> {
	return db.select().from(metas);
}

/** The aggregates every grouping reads: decks, record, top 8s, wins, best finish. Shared with a Team's own cut. */
export const recordColumns = {
	decks: count(),
	matchWins: total(sql`${standings.matchWins}`),
	matchLosses: total(sql`${standings.matchLosses}`),
	matchDraws: total(sql`${standings.matchDraws}`),
	top8: total(one(sql`${standings.rank} <= 8`)),
	top64: total(one(sql`${standings.rank} <= ${TOP_64}`)),
	wins: total(one(sql`${standings.rank} = 1`)),
	// Stages are read off the event (`structureOf`): a rank at or inside its Day 2 field or its cut size made it. Only
	// events that had the stage are in the `...Of` denominators, so a one-day event is neither a miss nor a hit.
	dayTwo: total(one(sql`${standings.rank} <= ${tournaments.dayTwoPlayers}`)),
	dayTwoOf: total(one(sql`${tournaments.dayTwoPlayers} is not null`)),
	cut: total(one(sql`${standings.rank} <= ${tournaments.cutSize}`)),
	cutOf: total(one(sql`${tournaments.cutSize} is not null`)),
	best: min(standings.rank).mapWith(Number)
};

/** How decks are grouped into archetypes: by their three Legends, or by the RAM those provide together. */
export type Grouping = 'line' | 'ram';

/** The column a grouping reads, on `tournament_decks` or an alias of it. */
const groupColumn = <T extends { ram: SQLiteColumn; legendLine: SQLiteColumn }>(
	by: Grouping,
	decks: T
) => (by === 'ram' ? decks.ram : decks.legendLine);

/** One row per group with its record. The key is in `line`, whichever grouping it is. */
async function groupRows(db: Db, period: Period, by: Grouping): Promise<LineRow[]> {
	const column = groupColumn(by, tournamentDecks);
	return db
		.select({ line: column, ...recordColumns })
		.from(tournamentDecks)
		.innerJoin(standings, eq(standings.deckGuid, tournamentDecks.guid))
		.innerJoin(tournaments, eq(tournaments.id, tournamentDecks.tournamentId))
		.where(and(isNotNull(column), inPeriod(period)))
		.groupBy(column);
}

/** One row per Legend line with its record: the first half of `getMeta`, for pages that only need that. */
export const lineRows = (db: Db, period: Period) => groupRows(db, period, 'line');

/** One row per RAM (`rryyyy`) with its record. */
export const ramRows = (db: Db, period: Period) => groupRows(db, period, 'ram');

/** The Legend lines in a period, most-played first. */
export async function getLines(db: Db, period: Period): Promise<GroupStat[]> {
	return buildLines(await lineRows(db, period));
}

/**
 * The whole meta view for a period: decks and results grouped by Legend line and by single Legend,
 * and who beat whom among the eight most-played lines.
 */
export async function getMeta(
	db: Db,
	period: Period,
	/** Which expensive parts to compute; a view that doesn't draw one shouldn't pay for it. */
	parts: {
		legends: boolean;
		rams: boolean;
		matchups: Grouping | false;
		/** Which rounds the matrix counts: all of them unless said. */
		phase?: Phase;
		/** How many groups the matrix is drawn for: the most-played ten unless said. */
		size?: MatrixSize;
	} = {
		legends: true,
		rams: true,
		matchups: 'line'
	}
): Promise<MetaView> {
	const phase = parts.phase ?? 'all';
	const matrixSize = matrixCount(parts.size ?? 'top');
	const [lines, rams, legends] = await Promise.all([
		lineRows(db, period),
		parts.rams || parts.matchups === 'ram' ? ramRows(db, period) : Promise.resolve([]),
		parts.legends
			? db
					.select({ line: tournamentDeckCards.cardSlug, ...recordColumns })
					.from(tournamentDeckCards)
					.innerJoin(standings, eq(standings.deckGuid, tournamentDeckCards.deckGuid))
					.innerJoin(tournaments, eq(tournaments.id, standings.tournamentId))
					.where(and(eq(tournamentDeckCards.board, 'legend'), inPeriod(period)))
					.groupBy(tournamentDeckCards.cardSlug)
			: Promise.resolve([])
	]);

	// The matrix is drawn for the most-played groups only, so those are found first and then used to
	// bound the matches query.
	const top = (parts.matchups === 'ram' ? rams : lines)
		.flatMap((row) => (row.line ? [row] : []))
		.sort(
			(a, b) => b.decks - a.decks || b.wins - a.wins || (a.line ?? '').localeCompare(b.line ?? '')
		)
		.slice(0, matrixSize)
		.flatMap((row) => (row.line ? [row.line] : []));

	const [matchups, crossMatchesTotal, totals] = parts.matchups
		? await Promise.all([
				getMatchups(db, period, parts.matchups, top, phase),
				countCrossMatches(db, period, parts.matchups, phase),
				getGroupTotals(db, period, parts.matchups, top, phase)
			])
		: [[], undefined, []];
	const [{ days }] = await db
		.select({ days: count() })
		.from(tournaments)
		.where(and(inPeriod(period), isNotNull(tournaments.dayTwoRound)));
	return buildMeta({
		lines,
		rams,
		legends,
		matchups,
		matrixBy: parts.matchups || 'line',
		matrixSize,
		crossMatchesTotal,
		totals,
		dayTwoEvents: days
	});
}

/**
 * A round is in `phase`: any, a Swiss round, or the playoff. A Swiss round is named "Round 4" and anything
 * else is the playoff (`isPlayoffRound`, which a regex says and SQLite can't: this is its glob). A two-day
 * event's Swiss rounds are `day1` up to its `day_two_round` and `day2` from it; an event with no second day
 * is all Day 1 and has no Day 2. `top64` is no round but a field: a match between two players who both finished
 * in the top 64 of their event, `sa` and `sb` being the match's two standings.
 */
const inPhase = (
	phase: Phase,
	sa: { rank: SQLiteColumn },
	sb: { rank: SQLiteColumn }
): SQL | undefined => {
	const name = sql`lower(trim(${tournamentRounds.name}))`;
	const swiss = sql`${name} glob 'round [0-9]*' and ${name} not glob 'round *[^0-9 ]*'`;
	switch (phase) {
		case 'all':
			return undefined;
		case 'swiss':
			return swiss;
		case 'cut':
			return sql`not (${swiss})`;
		case 'day1':
			return sql`${swiss} and (${tournaments.dayTwoRound} is null or ${tournamentRounds.number} < ${tournaments.dayTwoRound})`;
		case 'day2':
			return sql`${swiss} and ${tournamentRounds.number} >= ${tournaments.dayTwoRound}`;
		case 'top64':
			return sql`${sa.rank} <= ${TOP_64} and ${sb.rank} <= ${TOP_64}`;
	}
};

/** Every match between two decks of different groups, whichever: the matrix's context. */
async function countCrossMatches(
	db: Db,
	period: Period,
	by: Grouping,
	phase: Phase = 'all'
): Promise<number> {
	const sa = alias(standings, 'sa');
	const sb = alias(standings, 'sb');
	const da = alias(tournamentDecks, 'da');
	const db2 = alias(tournamentDecks, 'db2');
	const m = tournamentMatches;
	const [row] = await db
		.select({ n: count() })
		.from(m)
		.innerJoin(tournaments, eq(tournaments.id, m.tournamentId))
		.leftJoin(
			tournamentRounds,
			and(eq(tournamentRounds.tournamentId, m.tournamentId), eq(tournamentRounds.number, m.round))
		)
		.innerJoin(sa, and(eq(sa.tournamentId, m.tournamentId), eq(sa.playerId, m.playerA)))
		.innerJoin(sb, and(eq(sb.tournamentId, m.tournamentId), eq(sb.playerId, m.playerB)))
		.innerJoin(da, eq(da.guid, sa.deckGuid))
		.innerJoin(db2, eq(db2.guid, sb.deckGuid))
		.where(
			and(
				inPeriod(period),
				inArray(m.kind, ['played', 'draw']),
				isNotNull(groupColumn(by, da)),
				isNotNull(groupColumn(by, db2)),
				ne(groupColumn(by, da), groupColumn(by, db2)),
				inPhase(phase, sa, sb)
			)
		);
	return row?.n ?? 0;
}

/**
 * Matches between two decks of different groups (Legend lines, or RAMs), both among `keys`, grouped by the
 * pair as they were drawn. `score` is the first side's: a win is 1, a draw (or equal games) 0.5, a loss 0.
 * Byes and forfeits, mirrors, and players with no deck are left out.
 */
async function getMatchups(
	db: Db,
	period: Period,
	by: Grouping,
	keys: string[],
	phase: Phase = 'all'
) {
	if (keys.length < 2) return [];
	const sa = alias(standings, 'sa');
	const sb = alias(standings, 'sb');
	const da = alias(tournamentDecks, 'da');
	const db2 = alias(tournamentDecks, 'db2');
	const m = tournamentMatches;

	return db
		.select({
			a: groupColumn(by, da),
			b: groupColumn(by, db2),
			matches: count(),
			score: total(
				sql`case when ${m.kind} = 'draw' or ${m.gamesA} = ${m.gamesB} then 0.5 when ${m.gamesA} > ${m.gamesB} then 1 else 0 end`
			)
		})
		.from(m)
		.innerJoin(tournaments, eq(tournaments.id, m.tournamentId))
		.leftJoin(
			tournamentRounds,
			and(eq(tournamentRounds.tournamentId, m.tournamentId), eq(tournamentRounds.number, m.round))
		)
		.innerJoin(sa, and(eq(sa.tournamentId, m.tournamentId), eq(sa.playerId, m.playerA)))
		.innerJoin(sb, and(eq(sb.tournamentId, m.tournamentId), eq(sb.playerId, m.playerB)))
		.innerJoin(da, eq(da.guid, sa.deckGuid))
		.innerJoin(db2, eq(db2.guid, sb.deckGuid))
		.where(
			and(
				inPeriod(period),
				inArray(m.kind, ['played', 'draw']),
				inArray(groupColumn(by, da), keys),
				inArray(groupColumn(by, db2), keys),
				ne(groupColumn(by, da), groupColumn(by, db2)),
				inPhase(phase, sa, sb)
			)
		)
		.groupBy(groupColumn(by, da), groupColumn(by, db2));
}

/**
 * How each of `keys` did against every other group, not only the other `keys`: its matches and the score in them (a win 1,
 * a draw 0.5), by the same rules as the matrix (no mirrors, byes, forfeits or deck-less players). A match is stored with
 * one player first, so a group is counted from both sides.
 */
async function getGroupTotals(
	db: Db,
	period: Period,
	by: Grouping,
	keys: string[],
	phase: Phase
): Promise<{ key: string; matches: number; score: number }[]> {
	if (keys.length === 0) return [];
	const m = tournamentMatches;
	const [sa, sb] = [alias(standings, 'sa'), alias(standings, 'sb')];
	const [da, db2] = [alias(tournamentDecks, 'da'), alias(tournamentDecks, 'db2')];
	const [ga, gb] = [groupColumn(by, da), groupColumn(by, db2)];
	const oneSide = (own: SQLiteColumn, mine: SQL<number>) =>
		db
			.select({ key: own, matches: count(), score: total(mine) })
			.from(m)
			.innerJoin(tournaments, eq(tournaments.id, m.tournamentId))
			.leftJoin(
				tournamentRounds,
				and(eq(tournamentRounds.tournamentId, m.tournamentId), eq(tournamentRounds.number, m.round))
			)
			.innerJoin(sa, and(eq(sa.tournamentId, m.tournamentId), eq(sa.playerId, m.playerA)))
			.innerJoin(sb, and(eq(sb.tournamentId, m.tournamentId), eq(sb.playerId, m.playerB)))
			.innerJoin(da, eq(da.guid, sa.deckGuid))
			.innerJoin(db2, eq(db2.guid, sb.deckGuid))
			.where(
				and(
					inPeriod(period),
					inArray(m.kind, ['played', 'draw']),
					inArray(own, keys),
					isNotNull(ga),
					isNotNull(gb),
					ne(ga, gb),
					inPhase(phase, sa, sb)
				)
			)
			.groupBy(own);
	const drawn = sql`${m.kind} = 'draw' or ${m.gamesA} = ${m.gamesB}`;
	const [first, second] = await Promise.all([
		oneSide(
			ga,
			sql<number>`case when ${drawn} then 0.5 when ${m.gamesA} > ${m.gamesB} then 1 else 0 end`
		),
		oneSide(
			gb,
			sql<number>`case when ${drawn} then 0.5 when ${m.gamesB} > ${m.gamesA} then 1 else 0 end`
		)
	]);
	const totals = new Map<string, { matches: number; score: number }>();
	for (const row of [...first, ...second]) {
		const so_far = totals.get(String(row.key)) ?? { matches: 0, score: 0 };
		totals.set(String(row.key), {
			matches: so_far.matches + row.matches,
			score: so_far.score + row.score
		});
	}
	return [...totals].map(([key, v]) => ({ key, ...v }));
}

/** Matches a matchup cell's list shows at a time. */
export const MATCHUP_MATCHES_PER_PAGE = 50;

/** One match of a matchup cell, from the first group's side: who it was, and the games each won. */
export type MatchupMatch = {
	eventId: number;
	event: string;
	round: number;
	roundName: string;
	/** The first group's player, and the second's. */
	a: { id: number; name: string };
	b: { id: number; name: string };
	gamesA: number;
	gamesB: number;
	draw: boolean;
};

/**
 * The matches behind one cell of the matrix: every match between a deck of group `a` and one of group `b` (not a mirror,
 * bye or forfeit), newest event and latest round first, `MATCHUP_MATCHES_PER_PAGE` a page. A page past the end is the last.
 */
export async function getMatchupMatches(
	db: Db,
	period: Period,
	by: Grouping,
	groups: { a: string; b: string },
	phase: Phase,
	asked: number
): Promise<Paged<MatchupMatch>> {
	const [sa, sb] = [alias(standings, 'sa'), alias(standings, 'sb')];
	const [da, db2] = [alias(tournamentDecks, 'da'), alias(tournamentDecks, 'db2')];
	const [pa, pb] = [alias(players, 'pa'), alias(players, 'pb')];
	const m = tournamentMatches;
	const [ga, gb] = [groupColumn(by, da), groupColumn(by, db2)];
	// Each match is stored once, one of the two players first, so the pair can be either way round.
	const where = and(
		inPeriod(period),
		inArray(m.kind, ['played', 'draw']),
		sql`((${ga} = ${groups.a} and ${gb} = ${groups.b}) or (${ga} = ${groups.b} and ${gb} = ${groups.a}))`,
		ne(ga, gb),
		inPhase(phase, sa, sb)
	);
	const [totals] = await db
		.select({ n: count() })
		.from(m)
		.innerJoin(tournaments, eq(tournaments.id, m.tournamentId))
		.leftJoin(
			tournamentRounds,
			and(eq(tournamentRounds.tournamentId, m.tournamentId), eq(tournamentRounds.number, m.round))
		)
		.innerJoin(sa, and(eq(sa.tournamentId, m.tournamentId), eq(sa.playerId, m.playerA)))
		.innerJoin(sb, and(eq(sb.tournamentId, m.tournamentId), eq(sb.playerId, m.playerB)))
		.innerJoin(da, eq(da.guid, sa.deckGuid))
		.innerJoin(db2, eq(db2.guid, sb.deckGuid))
		.where(where);
	const total = totals?.n ?? 0;
	const pages = Math.max(1, Math.ceil(total / MATCHUP_MATCHES_PER_PAGE));
	const page = Math.min(Math.max(1, asked), pages);
	const rows = await db
		.select({
			eventId: tournaments.id,
			event: tournaments.name,
			round: m.round,
			roundName: tournamentRounds.name,
			firstGroup: ga,
			kind: m.kind,
			gamesA: m.gamesA,
			gamesB: m.gamesB,
			playerA: { id: pa.id, name: pa.displayName },
			playerB: { id: pb.id, name: pb.displayName }
		})
		.from(m)
		.innerJoin(tournaments, eq(tournaments.id, m.tournamentId))
		.leftJoin(
			tournamentRounds,
			and(eq(tournamentRounds.tournamentId, m.tournamentId), eq(tournamentRounds.number, m.round))
		)
		.innerJoin(sa, and(eq(sa.tournamentId, m.tournamentId), eq(sa.playerId, m.playerA)))
		.innerJoin(sb, and(eq(sb.tournamentId, m.tournamentId), eq(sb.playerId, m.playerB)))
		.innerJoin(da, eq(da.guid, sa.deckGuid))
		.innerJoin(db2, eq(db2.guid, sb.deckGuid))
		.innerJoin(pa, eq(pa.id, m.playerA))
		.innerJoin(pb, eq(pb.id, m.playerB))
		.where(where)
		.orderBy(desc(tournaments.startsAt), desc(tournaments.id), desc(m.round), m.tableNumber)
		.limit(MATCHUP_MATCHES_PER_PAGE)
		.offset((page - 1) * MATCHUP_MATCHES_PER_PAGE);
	return {
		rows: rows.map((row) => {
			// Stored with one of the two players first; say it from `groups.a`'s side.
			const flip = row.firstGroup !== groups.a;
			const [mine, theirs] = flip ? [row.playerB, row.playerA] : [row.playerA, row.playerB];
			return {
				eventId: row.eventId,
				event: row.event,
				round: row.round,
				roundName: row.roundName ?? `Round ${row.round}`,
				a: mine,
				b: theirs,
				gamesA: flip ? row.gamesB : row.gamesA,
				gamesB: flip ? row.gamesA : row.gamesB,
				draw: row.kind === 'draw'
			};
		}),
		total,
		page,
		pages
	};
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

/** What a Card's stats are narrowed to besides the period: one Legend line, one RAM, both or neither. */
export type DeckScope = { line: string | null; ram: string | null };

const scopeCondition = (scope: DeckScope) =>
	and(
		scope.line === null ? undefined : eq(tournamentDecks.legendLine, scope.line),
		scope.ram === null ? undefined : eq(tournamentDecks.ram, scope.ram)
	);

/** Decks in scope (a period, and optionally a line or a RAM): the denominator of a Card's inclusion. */
async function countDecks(db: Db, period: Period, scope: DeckScope): Promise<number> {
	const [row] = await db
		.select({ n: count() })
		.from(tournamentDecks)
		.innerJoin(tournaments, eq(tournaments.id, tournamentDecks.tournamentId))
		.where(and(inPeriod(period), scopeCondition(scope)));
	return row?.n ?? 0;
}

/**
 * What is played: every Card's main-deck and sideboard usage across the decks in scope, optionally
 * narrowed to one Legend line or one RAM. Legends are left out: they are a Legend, not a "card in the deck".
 */
export async function getCardStats(
	db: Db,
	period: Period,
	scope: DeckScope = { line: null, ram: null }
): Promise<{ decks: number; cards: CardStat[] }> {
	const columns = {
		slug: tournamentDeckCards.cardSlug,
		mainDecks: total(one(sql`${tournamentDeckCards.board} = 'main'`)),
		copies: total(
			sql`case when ${tournamentDeckCards.board} = 'main' then ${tournamentDeckCards.quantity} else 0 end`
		),
		sideDecks: total(one(sql`${tournamentDeckCards.board} = 'side'`))
	};
	const [decks, rows] = await Promise.all([
		countDecks(db, period, scope),
		// Two shapes, because each wants a different driving table. Across every deck the rows are found
		// by `(board, tournament_id, card_slug)`, so a window is a range and no deck is joined. For one
		// Legend line the few decks that ran it are found first and their cards read by deck; there the
		// board test is deliberately `<>`, which that index cannot serve, or the planner prefers walking
		// every card row to starting from the line (measured: 4 ms vs 255 ms at 1,000 events).
		scope.line === null && scope.ram === null
			? db
					.select(columns)
					.from(tournamentDeckCards)
					.where(
						and(
							inArray(tournamentDeckCards.board, ['main', 'side']),
							inArray(
								tournamentDeckCards.tournamentId,
								db.select({ id: tournaments.id }).from(tournaments).where(inPeriod(period))
							)
						)
					)
					.groupBy(tournamentDeckCards.cardSlug)
			: db
					.select(columns)
					.from(tournamentDeckCards)
					.innerJoin(tournamentDecks, eq(tournamentDecks.guid, tournamentDeckCards.deckGuid))
					.innerJoin(tournaments, eq(tournaments.id, tournamentDecks.tournamentId))
					.where(
						and(ne(tournamentDeckCards.board, 'legend'), inPeriod(period), scopeCondition(scope))
					)
					.groupBy(tournamentDeckCards.cardSlug)
	]);
	return { decks, cards: buildCardStats(rows, decks) };
}

/**
 * How well decks that ran each Card on one board (`side` for a sideboard tech, `main` for a main-deck one)
 * converted to Day 2, within the decks in scope. Only events that had a Day 2 are in it (`day_two_players`
 * is null for the rest, and a one-day event is neither a miss nor a hit). `baseline` is every deck in the
 * same set, whatever it ran: what a Card's rate is read against. Every Card is returned, however few decks;
 * `buildConversion` decides which have enough to say anything.
 */
export async function getCardConversion(
	db: Db,
	period: Period,
	scope: DeckScope,
	board: 'main' | 'side'
): Promise<{ baseline: { decks: number; dayTwo: number }; cards: ConversionRow[] }> {
	const made = total(one(sql`${standings.rank} <= ${tournaments.dayTwoPlayers}`));
	const where = and(isNotNull(tournaments.dayTwoPlayers), inPeriod(period), scopeCondition(scope));
	const decks = db
		.select({ decks: count(), dayTwo: made })
		.from(tournamentDecks)
		.innerJoin(standings, eq(standings.deckGuid, tournamentDecks.guid))
		.innerJoin(tournaments, eq(tournaments.id, tournamentDecks.tournamentId));
	const [baseline, rows] = await Promise.all([
		decks.where(where),
		db
			.select({ slug: tournamentDeckCards.cardSlug, decks: count(), dayTwo: made })
			.from(tournamentDeckCards)
			.innerJoin(tournamentDecks, eq(tournamentDecks.guid, tournamentDeckCards.deckGuid))
			.innerJoin(standings, eq(standings.deckGuid, tournamentDecks.guid))
			.innerJoin(tournaments, eq(tournaments.id, tournamentDecks.tournamentId))
			.where(and(eq(tournamentDeckCards.board, board), where))
			.groupBy(tournamentDeckCards.cardSlug)
	]);
	return { baseline: baseline[0] ?? { decks: 0, dayTwo: 0 }, cards: rows };
}

/**
 * How the decks that ran each Card on one board did over every Swiss round, Day 1 and Day 2 alike: the other
 * way to ask `getCardConversion`'s question, and one that needs no Day 2 to have happened. A match counts once
 * for each of its two decks, so a Card in both decks of a match is counted for both sides. Byes and forfeits
 * are no match; a drawn match, or one that ended level on games, is a draw. `baseline` is every deck in scope.
 * Every Card is returned however few decks; `buildSwiss` decides which can be quoted.
 *
 * Each side of a match is its own plain join, summed here, rather than one union of the two: SQLite re-reads
 * a union once per row of the join it feeds when a Legend line narrows it, which took the query past a minute.
 */
export async function getCardSwiss(
	db: Db,
	period: Period,
	scope: DeckScope,
	board: 'main' | 'side'
): Promise<{ baseline: Omit<SwissRow, 'slug'>; cards: SwissRow[] }> {
	const m = tournamentMatches;
	const level = sql`(${m.kind} = 'draw' or ${m.gamesA} = ${m.gamesB})`;
	/** What one side of every Swiss match did, per Card on `board`, or all together without one. */
	const tally = (own: 'a' | 'b', cards: boolean) => {
		const standing = alias(standings, own);
		const [mine, theirs] = own === 'a' ? [m.gamesA, m.gamesB] : [m.gamesB, m.gamesA];
		const query = db
			.select({
				slug: cards ? tournamentDeckCards.cardSlug : sql<string>`''`,
				won: total(sql`case when ${level} then 0 when ${mine} > ${theirs} then 1 else 0 end`),
				lost: total(sql`case when ${level} then 0 when ${mine} < ${theirs} then 1 else 0 end`),
				drawn: total(sql`case when ${level} then 1 else 0 end`)
			})
			.from(m)
			.innerJoin(tournaments, eq(tournaments.id, m.tournamentId))
			.leftJoin(
				tournamentRounds,
				and(eq(tournamentRounds.tournamentId, m.tournamentId), eq(tournamentRounds.number, m.round))
			)
			.innerJoin(
				standing,
				and(
					eq(standing.tournamentId, m.tournamentId),
					eq(standing.playerId, own === 'a' ? m.playerA : m.playerB)
				)
			)
			.innerJoin(tournamentDecks, eq(tournamentDecks.guid, standing.deckGuid))
			.$dynamic();
		const where = and(
			inPeriod(period),
			inArray(m.kind, ['played', 'draw']),
			isNotNull(m.playerB),
			inPhase('swiss', standing, standing),
			scopeCondition(scope)
		);
		return cards
			? query
					.innerJoin(tournamentDeckCards, eq(tournamentDeckCards.deckGuid, tournamentDecks.guid))
					.where(and(where, eq(tournamentDeckCards.board, board)))
					.groupBy(tournamentDeckCards.cardSlug)
			: query.where(where);
	};
	const [decks, ran, aAll, bAll, aCards, bCards] = await Promise.all([
		countDecks(db, period, scope),
		db
			.select({ slug: tournamentDeckCards.cardSlug, decks: count() })
			.from(tournamentDeckCards)
			.innerJoin(tournamentDecks, eq(tournamentDecks.guid, tournamentDeckCards.deckGuid))
			.innerJoin(tournaments, eq(tournaments.id, tournamentDecks.tournamentId))
			.where(and(eq(tournamentDeckCards.board, board), inPeriod(period), scopeCondition(scope)))
			.groupBy(tournamentDeckCards.cardSlug),
		tally('a', false),
		tally('b', false),
		tally('a', true),
		tally('b', true)
	]);

	const sum = (rows: readonly { won: number; lost: number; drawn: number }[]) => ({
		won: rows.reduce((n, row) => n + row.won, 0),
		lost: rows.reduce((n, row) => n + row.lost, 0),
		drawn: rows.reduce((n, row) => n + row.drawn, 0)
	});
	const sides = [...aCards, ...bCards];
	return {
		baseline: { decks, ...sum([...aAll, ...bAll]) },
		cards: ran.map((row) => ({
			...row,
			...sum(sides.filter((side) => side.slug === row.slug))
		}))
	};
}

/** One Card's usage: every deck that ran it, with its finish, and how it compares with the field. */
export async function getCardUsage(db: Db, period: Period, slug: string): Promise<CardUsage> {
	const [rows, totals, lines, rams] = await Promise.all([
		db
			.select({
				rank: standings.rank,
				line: tournamentDecks.legendLine,
				ram: tournamentDecks.ram,
				main: total(
					sql`case when ${tournamentDeckCards.board} = 'main' then ${tournamentDeckCards.quantity} else 0 end`
				),
				side: total(
					sql`case when ${tournamentDeckCards.board} = 'side' then ${tournamentDeckCards.quantity} else 0 end`
				),
				legend: total(one(sql`${tournamentDeckCards.board} = 'legend'`))
			})
			.from(tournamentDeckCards)
			.innerJoin(tournamentDecks, eq(tournamentDecks.guid, tournamentDeckCards.deckGuid))
			.innerJoin(standings, eq(standings.deckGuid, tournamentDecks.guid))
			.innerJoin(tournaments, eq(tournaments.id, tournamentDecks.tournamentId))
			.where(and(eq(tournamentDeckCards.cardSlug, slug), inPeriod(period)))
			.groupBy(tournamentDecks.guid),
		db
			.select({
				decks: count(),
				winners: total(one(sql`${standings.rank} = 1`)),
				top8: total(one(sql`${standings.rank} <= 8`))
			})
			.from(tournamentDecks)
			.innerJoin(standings, eq(standings.deckGuid, tournamentDecks.guid))
			.innerJoin(tournaments, eq(tournaments.id, tournamentDecks.tournamentId))
			.where(inPeriod(period)),
		db
			.select({ line: tournamentDecks.legendLine, decks: count() })
			.from(tournamentDecks)
			.innerJoin(tournaments, eq(tournaments.id, tournamentDecks.tournamentId))
			.where(and(isNotNull(tournamentDecks.legendLine), inPeriod(period)))
			.groupBy(tournamentDecks.legendLine),
		db
			.select({ line: tournamentDecks.ram, decks: count() })
			.from(tournamentDecks)
			.innerJoin(tournaments, eq(tournaments.id, tournamentDecks.tournamentId))
			.where(and(isNotNull(tournamentDecks.ram), inPeriod(period)))
			.groupBy(tournamentDecks.ram)
	]);

	return buildCardUsage({
		slug,
		rows: rows.map((row) => ({
			rank: row.rank,
			line: row.line,
			ram: row.ram,
			main: row.main,
			side: row.side,
			asLegend: row.legend > 0
		})),
		totals: totals[0] ?? { decks: 0, winners: 0, top8: 0 },
		lines,
		rams
	});
}

// ---------------------------------------------------------------------------
// Mirrors
// ---------------------------------------------------------------------------

/**
 * The decided matches in a period, each with its winner's and loser's deck: the one subquery every mirror
 * question starts from. A drawn match, a bye, a forfeit and a player with no deck are not in it; a match is
 * one row, so a mirror is counted once. Both decks' Legend line and RAM are carried so the caller says what
 * counts as a mirror.
 */
function decidedMatches(db: Db, period: Period) {
	const sa = alias(standings, 'sa');
	const sb = alias(standings, 'sb');
	const da = alias(tournamentDecks, 'da');
	const db2 = alias(tournamentDecks, 'db2');
	const m = tournamentMatches;
	const aWon = sql`${m.gamesA} > ${m.gamesB}`;
	return db
		.select({
			winner: sql<string>`case when ${aWon} then ${sa.deckGuid} else ${sb.deckGuid} end`.as(
				'winner'
			),
			loser: sql<string>`case when ${aWon} then ${sb.deckGuid} else ${sa.deckGuid} end`.as('loser'),
			// Named, or the two decks' `legend_line` (and `ram`) would be one column of the subquery.
			aLine: sql<string | null>`${da.legendLine}`.as('a_line'),
			bLine: sql<string | null>`${db2.legendLine}`.as('b_line'),
			aRam: sql<string | null>`${da.ram}`.as('a_ram'),
			bRam: sql<string | null>`${db2.ram}`.as('b_ram')
		})
		.from(m)
		.innerJoin(tournaments, eq(tournaments.id, m.tournamentId))
		.innerJoin(sa, and(eq(sa.tournamentId, m.tournamentId), eq(sa.playerId, m.playerA)))
		.innerJoin(sb, and(eq(sb.tournamentId, m.tournamentId), eq(sb.playerId, m.playerB)))
		.innerJoin(da, eq(da.guid, sa.deckGuid))
		.innerJoin(db2, eq(db2.guid, sb.deckGuid))
		.where(and(inPeriod(period), inArray(m.kind, ['played', 'draw']), ne(m.gamesA, m.gamesB)))
		.as('decided');
}

/**
 * The matches between two decks of the same Legend line (`line`) and/or the same RAM (`ram`): a mirror.
 * Asking for neither would mean every match between two decks of any kind, which is not a mirror, so a
 * scope with neither matches nothing.
 */
const mirrorOf = (decided: ReturnType<typeof decidedMatches>, scope: DeckScope) =>
	scope.line === null && scope.ram === null
		? sql`0`
		: and(
				scope.line === null
					? undefined
					: and(eq(decided.aLine, scope.line), eq(decided.bLine, scope.line)),
				scope.ram === null
					? undefined
					: and(eq(decided.aRam, scope.ram), eq(decided.bRam, scope.ram))
			);

/**
 * Decided mirror matches per Legend line or RAM, most first: where a mirror breaker has anything to say.
 * Bounded, since the page offers only the few with a sample worth reading.
 */
export async function getMirrorGroups(
	db: Db,
	period: Period,
	by: Grouping,
	/** Groups with fewer decided mirrors than this are left out: the page has nothing to say of them. */
	min = 1,
	limit = 12
): Promise<{ key: string; matches: number }[]> {
	const decided = decidedMatches(db, period);
	// An aliased expression of the subquery is not a column to `select` or `groupBy`; the bare reference is.
	const [a, b] = (by === 'ram' ? [decided.aRam, decided.bRam] : [decided.aLine, decided.bLine]).map(
		(field) => sql<string | null>`${field}`
	);
	const rows = await db
		.select({ key: a, matches: count() })
		.from(decided)
		.where(and(isNotNull(a), eq(a, b)))
		.groupBy(a)
		.having(sql`count(*) >= ${min}`)
		.orderBy(sql`count(*) desc`, a)
		.limit(limit);
	return rows.flatMap((row) => (row.key ? [{ key: row.key, matches: row.matches }] : []));
}

/**
 * What the mirror breaker counts for one Legend line or RAM: the decided mirrors, and per Card and board in
 * how many the winner's deck ran it, the loser's did, and both did (`docs/spec/tournaments.md` §6).
 */
export async function getMirrorRows(
	db: Db,
	period: Period,
	scope: DeckScope
): Promise<{ matches: number; rows: MirrorRow[] }> {
	const decided = decidedMatches(db, period);
	const mirror = mirrorOf(decided, scope);
	const mine = alias(tournamentDeckCards, 'mine');
	const theirs = alias(tournamentDeckCards, 'theirs');

	/** Per Card, the mirrors this side ran it in, and how many of those the other side did too. */
	const side = (own: SQLWrapper, other: SQLWrapper) =>
		db
			.select({
				slug: mine.cardSlug,
				board: mine.board,
				n: count(),
				both: total(sql`case when ${theirs.cardSlug} is not null then 1 else 0 end`)
			})
			.from(decided)
			.innerJoin(mine, eq(mine.deckGuid, own))
			.leftJoin(
				theirs,
				and(
					eq(theirs.deckGuid, other),
					eq(theirs.cardSlug, mine.cardSlug),
					eq(theirs.board, mine.board)
				)
			)
			.where(and(mirror, inArray(mine.board, ['main', 'side', 'legend'])))
			.groupBy(mine.cardSlug, mine.board);

	const [[tally], won, lost] = await Promise.all([
		db.select({ n: count() }).from(decided).where(mirror),
		side(decided.winner, decided.loser),
		side(decided.loser, decided.winner)
	]);

	const cards = new Map<string, MirrorRow>();
	const rowOf = (slug: string, board: MirrorBoard): MirrorRow => {
		const key = `${board}|${slug}`;
		const found = cards.get(key) ?? { slug, board, winners: 0, losers: 0, both: 0 };
		cards.set(key, found);
		return found;
	};
	// `both` is one count seen from either side; the winners' read of it is the one kept.
	for (const r of won)
		Object.assign(rowOf(r.slug, r.board as MirrorBoard), { winners: r.n, both: r.both });
	for (const r of lost) rowOf(r.slug, r.board as MirrorBoard).losers = r.n;
	return { matches: tally?.n ?? 0, rows: [...cards.values()] };
}

/** The mirror breaker's lists for one Legend line or RAM. */
export async function getMirrors(db: Db, period: Period, scope: DeckScope): Promise<MirrorView> {
	const { matches, rows } = await getMirrorRows(db, period, scope);
	return buildMirrors(rows, matches);
}

// ---------------------------------------------------------------------------
// Trends
// ---------------------------------------------------------------------------

/**
 * Decks and their match results per day (the event's start, UTC) and group, for the trends page. Daily
 * rather than per week so one cached result serves both: `buildTrend` buckets them. Bounded by days times
 * groups, which a period keeps small, and read from the same indexed join as the tier list.
 */
export async function getDailyRows(db: Db, period: Period, by: Grouping): Promise<DayRow[]> {
	const column = groupColumn(by, tournamentDecks);
	const day = sql<string>`strftime('%Y-%m-%d', ${tournaments.startsAt} / 1000, 'unixepoch')`;
	const rows = await db
		.select({
			day,
			key: column,
			decks: count(),
			wins: total(sql`${standings.matchWins}`),
			losses: total(sql`${standings.matchLosses}`),
			draws: total(sql`${standings.matchDraws}`)
		})
		.from(tournamentDecks)
		.innerJoin(standings, eq(standings.deckGuid, tournamentDecks.guid))
		.innerJoin(tournaments, eq(tournaments.id, tournamentDecks.tournamentId))
		.where(and(isNotNull(column), inPeriod(period)))
		.groupBy(day, column);
	return rows.flatMap((row) => (row.key ? [{ ...row, key: row.key }] : []));
}
