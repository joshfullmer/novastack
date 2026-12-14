/**
 * A Team's tournament views: the Melee results of its **Owners and Competitors** who have linked a Melee username
 * (`docs/wayfinder/teams/tickets/08-*`; who appears is ticket 07's decision).
 *
 * **Who is in is decided by one join, in this file**: `melee_links` of accounts that are an Owner or Competitor of
 * *this* Team *now*. A Viewer's link, a person who left, an account with no link, never reach a row, so a view cannot
 * show one by forgetting a filter. Everything here starts from that join and reuses the period and the aggregates of
 * the public meta pages (`tournament-stats.ts`) rather than re-deriving them.
 *
 * **Matching is by username, case-insensitively** (`players.username_key`, which is `lower(username)`, equals
 * `melee_links.username`), never by `Player.ID`, which is per event. Two indexes make it a lookup rather than a scan:
 * `players_username_key_idx` and `standings_player_idx` (`team-tournaments.spec.ts` reads the query plan). Standings with no deck are results too: a
 * member who registered no list still finished somewhere.
 */
import {
	and,
	asc,
	count,
	countDistinct,
	desc,
	eq,
	inArray,
	isNotNull,
	max,
	sql,
	type SQL
} from 'drizzle-orm';
import type { Period } from '#lib/tournaments/period.js';
import { inPeriod, recordColumns } from './tournament-stats.js';
import type { Db } from './tournaments.js';
import {
	meleeLinks,
	players,
	standings,
	teamMembers,
	tournamentDecks,
	tournaments,
	user
} from './schema.js';

/** The roles whose results a Team shows. Viewers are followers, not the roster. */
const RUNNERS = ['owner', 'competitor'] as const;

/**
 * The `Player.ID`s (one per event) of everyone whose username an Owner or Competitor of this Team has linked.
 * **The one place who is in is decided.** A Viewer's link, someone who left, an unlinked name and another Team's
 * member are not in this list, so nothing downstream can show them.
 */
const teamPlayerIds = (db: Db, teamId: string) =>
	db
		.select({ id: players.id })
		.from(meleeLinks)
		.innerJoin(
			teamMembers,
			and(
				eq(teamMembers.userId, meleeLinks.userId),
				eq(teamMembers.teamId, teamId),
				inArray(teamMembers.role, RUNNERS)
			)
		)
		.innerJoin(players, eq(players.usernameKey, meleeLinks.username));

/**
 * `from` the team's standings: every standing of those players, in the period. `select` is the caller's columns.
 *
 * **Shaped so the planner starts from the Team's players and looks their standings up** (`standings_player_idx`),
 * not from every standing: `player_id IN (subquery)`, with the join back for names, rather than one chain of joins,
 * which SQLite ran from the standings table outward (`team-tournaments.spec.ts` reads the plan to keep it so). Each
 * username has one holder (the primary key of `melee_links`), so joining a player back to its link finds exactly the
 * link the subquery found.
 */
function teamStandings<T extends Record<string, unknown>>(
	db: Db,
	teamId: string,
	period: Period,
	select: T,
	/** One more condition on the same query: Drizzle takes a single `where`. */
	also?: SQL
) {
	return db
		.select(select as never)
		.from(standings)
		.innerJoin(players, eq(players.id, standings.playerId))
		.innerJoin(meleeLinks, eq(meleeLinks.username, players.usernameKey))
		.innerJoin(user, eq(user.id, meleeLinks.userId))
		.innerJoin(tournaments, eq(tournaments.id, standings.tournamentId))
		.leftJoin(tournamentDecks, eq(tournamentDecks.guid, standings.deckGuid))
		.where(
			and(inArray(standings.playerId, teamPlayerIds(db, teamId)), inPeriod(period, true), also)
		);
}

const resultColumns = {
	eventId: tournaments.id,
	eventName: tournaments.name,
	startsAt: tournaments.startsAt,
	kind: tournaments.kind,
	playerCount: tournaments.playerCount,
	memberId: meleeLinks.userId,
	member: sql<string>`coalesce(${user.username}, ${user.name})`,
	meleeName: meleeLinks.displayUsername,
	rank: standings.rank,
	wins: standings.matchWins,
	losses: standings.matchLosses,
	draws: standings.matchDraws,
	deckGuid: tournamentDecks.guid,
	deckName: tournamentDecks.name,
	legendLine: tournamentDecks.legendLine
};

export type TeamResult = {
	eventId: number;
	eventName: string;
	startsAt: Date;
	kind: string;
	playerCount: number;
	memberId: string;
	member: string;
	meleeName: string;
	rank: number;
	wins: number;
	losses: number;
	draws: number;
	deckGuid: string | null;
	deckName: string | null;
	/** `a+b+c`, sorted; null when there is no deck or its Legends could not be read. */
	legendLine: string | null;
};

export const RESULTS_PER_PAGE = 40;

/** Members' results, newest event first, then by finish. One page of them, and how many there are. */
export async function getTeamResults(
	db: Db,
	teamId: string,
	period: Period,
	page = 1
): Promise<{ rows: TeamResult[]; total: number; pages: number; page: number }> {
	const [{ n }] = (await teamStandings(db, teamId, period, { n: count() })) as { n: number }[];
	const pages = Math.max(1, Math.ceil(n / RESULTS_PER_PAGE));
	const at = Math.min(Math.max(1, Math.floor(page) || 1), pages);
	const rows = (await teamStandings(db, teamId, period, resultColumns)
		.orderBy(
			desc(tournaments.startsAt),
			desc(tournaments.id),
			asc(standings.rank),
			asc(meleeLinks.username)
		)
		.limit(RESULTS_PER_PAGE)
		.offset((at - 1) * RESULTS_PER_PAGE)) as TeamResult[];
	return { rows, total: n, pages, page: at };
}

/** One row per member: events played, record, finishes. */
export async function getTeamMemberSummary(db: Db, teamId: string, period: Period) {
	const rows = (await teamStandings(db, teamId, period, {
		memberId: meleeLinks.userId,
		member: sql<string>`coalesce(${user.username}, ${user.name})`,
		events: countDistinct(tournaments.id),
		lastPlayed: max(tournaments.startsAt),
		...recordColumns,
		// Not `recordColumns.decks`, which counts every standing: a result with no list is a result, not a deck.
		decks: count(standings.deckGuid)
	})
		.groupBy(meleeLinks.userId)
		.orderBy(desc(countDistinct(tournaments.id)), asc(user.username))) as {
		memberId: string;
		member: string;
		events: number;
		lastPlayed: Date | number | null;
		decks: number;
		matchWins: number;
		matchLosses: number;
		matchDraws: number;
		top8: number;
		wins: number;
		best: number;
	}[];
	return rows;
}

/**
 * The Team's decks grouped by Legend line, as the rows the public meta builds its lines from (`LineRow`), so the
 * same `buildLines` reads both. Only entries with a deck and readable Legends.
 */
export async function getTeamLineRows(db: Db, teamId: string, period: Period) {
	return (await teamStandings(
		db,
		teamId,
		period,
		{ line: tournamentDecks.legendLine, ...recordColumns },
		isNotNull(tournamentDecks.legendLine)
	).groupBy(tournamentDecks.legendLine)) as {
		line: string | null;
		decks: number;
		matchWins: number;
		matchLosses: number;
		matchDraws: number;
		top8: number;
		top64: number;
		wins: number;
		dayTwo: number;
		dayTwoOf: number;
		cut: number;
		cutOf: number;
		best: number;
	}[];
}

/** How many of the Team's Owners and Competitors have linked a Melee username: the honesty line on every view. */
export async function getTeamCoverage(db: Db, teamId: string) {
	const [row] = await db
		.select({
			runners: count(),
			// Written out, not interpolated: a one-table select leaves a column unqualified, and inside the subquery it would
			linked:
				// then name `ml`'s own `user_id` and match every row.
				sql<number>`count(distinct (select ml.user_id from melee_links ml where ml.user_id = team_members.user_id))`
		})
		.from(teamMembers)
		.where(and(eq(teamMembers.teamId, teamId), inArray(teamMembers.role, RUNNERS)));
	return { runners: row?.runners ?? 0, linked: Number(row?.linked ?? 0) };
}

/**
 * One event as the Team saw it: its header, and every member who played it with their deck. `null` for an event
 * that does not exist; an event none of the Team played is an empty list, not an error.
 */
export async function getTeamEvent(db: Db, teamId: string, eventId: number) {
	const [event] = await db
		.select({
			id: tournaments.id,
			name: tournaments.name,
			startsAt: tournaments.startsAt,
			kind: tournaments.kind,
			playerCount: tournaments.playerCount
		})
		.from(tournaments)
		.where(eq(tournaments.id, eventId));
	if (!event) return null;
	const everything: Period = {
		id: null,
		name: 'All time',
		from: null,
		to: null,
		param: null,
		kinds: [],
		minPlayers: null
	};
	const rows = (await teamStandings(
		db,
		teamId,
		everything,
		resultColumns,
		eq(tournaments.id, eventId)
	).orderBy(asc(standings.rank), asc(meleeLinks.username))) as TeamResult[];
	return { event, rows };
}
