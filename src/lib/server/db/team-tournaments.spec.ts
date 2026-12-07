/**
 * A Team's tournament views against a real SQLite built from the migrations. The point of most of these is who
 * is *not* in the result: a Viewer, someone who left, an account with no link, another Team's member, and
 * anything Melee's per-event player ids might otherwise let through.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { ALL_TIME, ANY_EVENTS, type Period } from '#lib/tournaments/period.js';
import {
	getTeamCoverage,
	getTeamEvent,
	getTeamLineRows,
	getTeamMemberSummary,
	getTeamResults,
	RESULTS_PER_PAGE
} from './team-tournaments.js';
import { createTestDb } from './test-db.js';
import { seedEvent, type SeedPlayer } from './test-seed.js';

type AppDb = Parameters<typeof getTeamResults>[0];
let db: AppDb;
let sqlite: ReturnType<typeof createTestDb>['sqlite'];
let captured: { sql: string; params: unknown[] }[];

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 1);
const L = (n: number) => `legend-${n}`;

/** Seeds an event, then names its players: `seedEvent` leaves usernames empty. Player ids are per event, as Melee's are. */
function event(
	id: number,
	day: number,
	people: { username: string | null; rank: number; wins: number; losses: number; deck?: number[] }[]
) {
	const players: SeedPlayer[] = people.map((p, i) => ({
		id: id * 100 + i,
		name: `${p.username ?? 'anon'}-display`,
		rank: p.rank,
		wins: p.wins,
		losses: p.losses,
		deck: p.deck
			? { guid: `g-${id}-${i}`, legends: p.deck.map(L), name: `deck ${id}-${i}` }
			: undefined
	}));
	seedEvent(sqlite, {
		id,
		name: `Event ${id}`,
		startsAt: new Date(T0 + day * DAY).toISOString(),
		players,
		kind: 'Showdown'
	});
	people.forEach((p, i) => {
		if (p.username)
			sqlite.exec(`UPDATE players SET username = '${p.username}' WHERE id = ${id * 100 + i}`);
	});
}
const link = (userId: string, name: string) =>
	sqlite.exec(
		`INSERT INTO melee_links (username, display_username, user_id) VALUES ('${name.toLowerCase()}', '${name}', '${userId}')`
	);

beforeEach(() => {
	captured = [];
	const test = createTestDb({ onQuery: (sql, params) => captured.push({ sql, params }) });
	test.sqlite.exec('PRAGMA foreign_keys = ON');
	db = test.db as unknown as AppDb;
	sqlite = test.sqlite;
	for (const id of ['ana', 'bo', 'vi', 'cy', 'zed']) {
		sqlite.exec(
			`INSERT INTO user (id, name, email, username) VALUES ('${id}', '${id}', '${id}@example.test', '${id}_name')`
		);
	}
	sqlite.exec(`
		INSERT INTO teams (id, code, name) VALUES ('t1', 'k7m2qx9v4t', 'Night Shift'), ('t2', 'zzzzzzzzzz', 'Other');
		INSERT INTO team_members (team_id, user_id, role) VALUES
			('t1', 'ana', 'owner'), ('t1', 'bo', 'competitor'), ('t1', 'vi', 'viewer'), ('t2', 'zed', 'owner');
	`);
	link('ana', 'Anaconda');
	link('bo', 'Bobcat');
	link('vi', 'Viewerbird');
	link('cy', 'Stranger');
	link('zed', 'Zebra');

	// Three events; the same people appear with a new player id each time and in a different case.
	event(1, 0, [
		{ username: 'anaconda', rank: 1, wins: 4, losses: 0, deck: [1, 2, 3] },
		{ username: 'Bobcat', rank: 5, wins: 2, losses: 2, deck: [1, 2, 3] },
		{ username: 'Viewerbird', rank: 2, wins: 3, losses: 1, deck: [4, 5, 6] },
		{ username: 'Stranger', rank: 3, wins: 3, losses: 1, deck: [1, 2, 3] },
		{ username: 'nobody', rank: 4, wins: 3, losses: 1, deck: [7, 8, 9] }
	]);
	event(2, 10, [
		{ username: 'ANACONDA', rank: 9, wins: 1, losses: 3 },
		{ username: 'bobcat', rank: 2, wins: 3, losses: 1, deck: [1, 2, 4] },
		{ username: 'Zebra', rank: 1, wins: 4, losses: 0, deck: [1, 2, 3] }
	]);
	event(3, 20, [
		{ username: 'Anaconda', rank: 3, wins: 3, losses: 1, deck: [1, 2, 3] },
		{ username: null, rank: 4, wins: 3, losses: 1, deck: [1, 2, 3] }
	]);
});

const names = (rows: { meleeName: string; eventId: number }[]) =>
	rows.map((row) => `${row.eventId}:${row.meleeName}`);

describe('who is in', () => {
	it('shows Owners’ and Competitors’ results, newest event first, matched whatever the case or player id', async () => {
		const { rows, total } = await getTeamResults(db, 't1', ALL_TIME);
		expect(total).toBe(5);
		expect(names(rows)).toEqual(['3:Anaconda', '2:Bobcat', '2:Anaconda', '1:Anaconda', '1:Bobcat']);
	});

	it('never shows a Viewer, someone with no team, another Team’s member, or an unlinked name', async () => {
		const text = JSON.stringify((await getTeamResults(db, 't1', ALL_TIME)).rows);
		for (const absent of ['Viewerbird', 'Stranger', 'Zebra', 'nobody']) {
			expect(text).not.toContain(absent);
		}
	});

	it('drops someone who is demoted to Viewer or leaves, and one who unlinks', async () => {
		sqlite.exec(`UPDATE team_members SET role = 'viewer' WHERE user_id = 'bo'`);
		expect(
			(await getTeamResults(db, 't1', ALL_TIME)).rows.every((r) => r.member === 'ana_name')
		).toBe(true);
		sqlite.exec(`DELETE FROM team_members WHERE user_id = 'ana'`);
		expect((await getTeamResults(db, 't1', ALL_TIME)).total).toBe(0);
		sqlite.exec(`UPDATE team_members SET role = 'competitor' WHERE user_id = 'bo'`);
		sqlite.exec(`DELETE FROM melee_links WHERE user_id = 'bo'`);
		expect((await getTeamResults(db, 't1', ALL_TIME)).total).toBe(0);
	});

	it('keeps results under an old name when a renamed player adds the new one', async () => {
		event(4, 30, [{ username: 'AnacondaNew', rank: 2, wins: 3, losses: 1, deck: [1, 2, 3] }]);
		link('ana', 'AnacondaNew');
		const summary = await getTeamMemberSummary(db, 't1', ALL_TIME);
		const ana = summary.find((row) => row.memberId === 'ana');
		expect(ana?.events).toBe(4);
		expect(summary.filter((row) => row.memberId === 'ana')).toHaveLength(1);
	});
});

describe('the results themselves', () => {
	it('carries each member’s finish, record and deck, and a result with no deck is still a result', async () => {
		const { rows } = await getTeamResults(db, 't1', ALL_TIME);
		const noDeck = rows.find((row) => row.eventId === 2 && row.meleeName === 'Anaconda');
		expect(noDeck).toMatchObject({ rank: 9, wins: 1, losses: 3, deckGuid: null, legendLine: null });
		const first = rows.find((row) => row.eventId === 1 && row.meleeName === 'Anaconda');
		expect(first).toMatchObject({
			member: 'ana_name',
			rank: 1,
			deckGuid: 'g-1-0',
			legendLine: 'legend-1+legend-2+legend-3',
			eventName: 'Event 1',
			playerCount: 5
		});
	});

	it('is cut by the period, as the public pages are', async () => {
		const recent: Period = {
			id: 1,
			name: 'recent',
			from: T0 + 5 * DAY,
			to: T0 + 15 * DAY,
			param: null,
			...ANY_EVENTS
		};
		expect(names((await getTeamResults(db, 't1', recent)).rows)).toEqual([
			'2:Bobcat',
			'2:Anaconda'
		]);
	});

	it('pages, and clamps a page past the end', async () => {
		for (let i = 0; i < RESULTS_PER_PAGE; i += 1) {
			event(100 + i, 40 + i, [{ username: 'Anaconda', rank: 1, wins: 1, losses: 0 }]);
		}
		const first = await getTeamResults(db, 't1', ALL_TIME, 1);
		expect(first.rows).toHaveLength(RESULTS_PER_PAGE);
		expect(first).toMatchObject({ total: 5 + RESULTS_PER_PAGE, pages: 2, page: 1 });
		const last = await getTeamResults(db, 't1', ALL_TIME, 99);
		expect(last.page).toBe(2);
		expect(last.rows).toHaveLength(5);
	});

	it('sums a member’s record and finishes', async () => {
		const summary = await getTeamMemberSummary(db, 't1', ALL_TIME);
		const ana = summary.find((row) => row.memberId === 'ana');
		expect(ana).toMatchObject({
			member: 'ana_name',
			events: 3,
			matchWins: 8,
			matchLosses: 4,
			top8: 2,
			wins: 1,
			decks: 2
		});
		expect(summary.map((row) => row.memberId)).toEqual(['ana', 'bo']);
	});
});

describe('events kept for their results alone', () => {
	it('are in a Team’s views, as results with no list, though they are in no deck statistic', async () => {
		sqlite.exec(`DELETE FROM tournament_decks WHERE tournament_id = 3`);
		sqlite.exec(`UPDATE standings SET deck_guid = NULL WHERE tournament_id = 3`);
		sqlite.exec(`UPDATE tournaments SET results_only = 1 WHERE id = 3`);
		const { rows } = await getTeamResults(db, 't1', ALL_TIME);
		const kept = rows.find((row) => row.eventId === 3);
		expect(kept).toMatchObject({
			meleeName: 'Anaconda',
			rank: 3,
			deckGuid: null,
			legendLine: null
		});
		expect((await getTeamEvent(db, 't1', 3))?.rows).toHaveLength(1);
		expect(
			(await getTeamMemberSummary(db, 't1', ALL_TIME)).find((m) => m.memberId === 'ana')?.events
		).toBe(3);
	});
});

describe('the Team’s meta', () => {
	it('groups the Team’s decks by Legend line, with a record, and leaves out entries with no deck', async () => {
		const rows = await getTeamLineRows(db, 't1', ALL_TIME);
		const byLine = Object.fromEntries(rows.map((row) => [row.line ?? 'none', row]));
		expect(byLine['legend-1+legend-2+legend-3']).toMatchObject({ decks: 3 });
		expect(byLine['legend-1+legend-2+legend-4']).toMatchObject({ decks: 1, best: 2 });
		expect(Object.keys(byLine)).not.toContain('none');
	});
});

describe('coverage', () => {
	it('says how many Owners and Competitors have linked a name, whatever Viewers have done', async () => {
		expect(await getTeamCoverage(db, 't1')).toEqual({ runners: 2, linked: 2 });
		sqlite.exec(`DELETE FROM melee_links WHERE user_id = 'bo'`);
		expect(await getTeamCoverage(db, 't1')).toEqual({ runners: 2, linked: 1 });
		sqlite.exec(`INSERT INTO user (id, name, email) VALUES ('new', 'new', 'n@x.test')`);
		sqlite.exec(
			`INSERT INTO team_members (team_id, user_id, role) VALUES ('t1', 'new', 'competitor')`
		);
		expect(await getTeamCoverage(db, 't1')).toEqual({ runners: 3, linked: 1 });
	});
});

describe('one event', () => {
	it('lists the members who played it, best finish first', async () => {
		const found = await getTeamEvent(db, 't1', 1);
		expect(found?.event).toMatchObject({ id: 1, name: 'Event 1', playerCount: 5 });
		expect(found?.rows.map((row) => [row.member, row.rank])).toEqual([
			['ana_name', 1],
			['bo_name', 5]
		]);
	});

	it('is an empty list for an event none of the Team played, and null for one that does not exist', async () => {
		event(9, 50, [{ username: 'Zebra', rank: 1, wins: 1, losses: 0 }]);
		expect((await getTeamEvent(db, 't1', 9))?.rows).toEqual([]);
		expect(await getTeamEvent(db, 't1', 12345)).toBeNull();
	});

	it('does not show the Team’s members to another Team', async () => {
		expect((await getTeamEvent(db, 't2', 1))?.rows).toEqual([]);
		expect((await getTeamEvent(db, 't2', 2))?.rows.map((r) => r.member)).toEqual(['zed_name']);
	});
});

describe('cost', () => {
	it('reads players and standings by index, not by scanning them', async () => {
		captured.length = 0;
		await getTeamResults(db, 't1', ALL_TIME);
		const query = captured.find(({ sql }) => /from "melee_links"/i.test(sql) && /limit/i.test(sql));
		expect(query).toBeDefined();
		const bound = (query?.params ?? []).map((v) => (typeof v === 'boolean' ? Number(v) : v));
		const plan = sqlite
			.prepare(`EXPLAIN QUERY PLAN ${query?.sql}`)
			.all(...(bound as never[]))
			.map((row) => String(row.detail))
			.join('\n');
		expect(plan).toContain('players_username_key_idx');
		expect(plan).toContain('standings_player_idx');
		expect(plan).not.toMatch(/SCAN (standings|players)\b/);
	});
});
