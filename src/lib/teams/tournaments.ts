/**
 * Shaping a Team's Melee results for the pages (`docs/wayfinder/teams/tickets/08-*`): pure, so it is tested without a
 * database. The queries are `#lib/server/db/team-tournaments.ts`.
 */
import { buildLines, type GroupStat, type LineRow } from '#lib/tournaments/meta.js';

export type ResultRow = {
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
	legendLine: string | null;
};

export type EventResults = {
	eventId: number;
	eventName: string;
	startsAt: Date;
	playerCount: number;
	results: (ResultRow & { legends: string[] })[];
};

/** `W-L` or `W-L-D`: draws only when there were some, as a Melee record reads. */
export const recordText = (row: { wins: number; losses: number; draws: number }) =>
	row.draws > 0 ? `${row.wins}-${row.losses}-${row.draws}` : `${row.wins}-${row.losses}`;

/** `1st`, `2nd`, `3rd`, `4th`, `11th`: a finish as people say it. */
export function ordinal(n: number): string {
	const teen = n % 100 >= 11 && n % 100 <= 13;
	const suffix = teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10];
	return `${n}${suffix ?? 'th'}`;
}

/**
 * Rows from the query (newest event first, then by finish) grouped into one entry per event, keeping their order, so a
 * page can say "At Event X: ana 1st, bo 5th". A page boundary can split an event across two pages; each half is
 * grouped on its own page, which is honest about what that page holds.
 */
export function groupByEvent(rows: readonly ResultRow[]): EventResults[] {
	const events: EventResults[] = [];
	for (const row of rows) {
		let event = events.find((candidate) => candidate.eventId === row.eventId);
		if (!event) {
			event = {
				eventId: row.eventId,
				eventName: row.eventName,
				startsAt: row.startsAt,
				playerCount: row.playerCount,
				results: []
			};
			events.push(event);
		}
		event.results.push({ ...row, legends: row.legendLine ? row.legendLine.split('+') : [] });
	}
	return events;
}

export type TeamLine = GroupStat & {
	/** The line's share of **every** deck in the period, for the Team to be read against. */
	fieldShare: number;
};

/**
 * The Team's Legend lines beside the field's: what the roster plays against what everyone does. Only the Team's
 * lines are listed (most-played first); each carries the same line's share of the whole field, 0 when nobody else
 * ran it. Built by the same `buildLines` as the public meta, so a share means the same thing in both.
 */
export function teamLines(teamRows: readonly LineRow[], fieldRows: readonly LineRow[]): TeamLine[] {
	const field = new Map(
		fieldRows.flatMap((row) => (row.line ? [[row.line, row.decks] as const] : []))
	);
	const fieldTotal = [...field.values()].reduce((n, decks) => n + decks, 0);
	return buildLines(teamRows).map((line) => ({
		...line,
		fieldShare: fieldTotal ? (field.get(line.key) ?? 0) / fieldTotal : 0
	}));
}
