/**
 * The Teams pages' reads, against a real SQLite built from the repo's migrations. The roster's tiering
 * is the one a Viewer's privacy hangs on, so most of this is about what a reader must *not* get back.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
	getRoster,
	getTeamCode,
	getTeamForMember,
	listOpenInvites,
	listTeamsFor,
	ROSTER_PAGE_SIZE
} from './team-roster.js';
import { createInvite } from './teams.js';
import { createTestDb } from './test-db.js';

type AppDb = Parameters<typeof listTeamsFor>[0];
let db: AppDb;
let sqlite: ReturnType<typeof createTestDb>['sqlite'];

const person = (id: string, username: string | null = id) =>
	sqlite.exec(
		`INSERT INTO user (id, name, email, username) VALUES ('${id}', 'name-${id}', '${id}@example.test', ${
			username === null ? 'NULL' : `'${username}'`
		})`
	);
const join = (teamId: string, userId: string, role: string, joinedAt: number) =>
	sqlite.exec(
		`INSERT INTO team_members (team_id, user_id, role, joined_at) VALUES ('${teamId}', '${userId}', '${role}', ${joinedAt})`
	);

beforeEach(() => {
	const test = createTestDb();
	test.sqlite.exec('PRAGMA foreign_keys = ON');
	db = test.db as unknown as AppDb;
	sqlite = test.sqlite;
	for (const id of ['ow', 'ow2', 'co', 'vi', 'cy']) person(id);
	sqlite.exec(`INSERT INTO teams (id, code, name) VALUES ('t1', 'k7m2qx9v4t', 'Night Shift')`);
	join('t1', 'ow', 'owner', 1);
	join('t1', 'ow2', 'owner', 2);
	join('t1', 'co', 'competitor', 3);
	join('t1', 'vi', 'viewer', 4);
});

/** `n` more Viewers named `fan-001`…, joined in that order. */
function addViewers(n: number) {
	for (let i = 1; i <= n; i += 1) {
		const id = `fan-${String(i).padStart(3, '0')}`;
		person(id);
		join('t1', id, 'viewer', 100 + i);
	}
}

describe('listTeamsFor', () => {
	it('lists each Team with your Role, who runs it, and how many are on it', async () => {
		sqlite.exec(`INSERT INTO teams (id, code, name) VALUES ('t2', 'zzzzzzzzzz', 'Another')`);
		join('t2', 'cy', 'owner', 1);
		join('t2', 'vi', 'competitor', 2);
		expect(await listTeamsFor(db, 'vi')).toEqual([
			{ code: 'zzzzzzzzzz', name: 'Another', role: 'competitor', runBy: 'cy', members: 2 },
			{ code: 'k7m2qx9v4t', name: 'Night Shift', role: 'viewer', runBy: 'ow', members: 4 }
		]);
	});

	it('names the first Owner by join date as who runs it', async () => {
		sqlite.exec(`UPDATE team_members SET joined_at = 0 WHERE user_id = 'ow2'`);
		const [team] = await listTeamsFor(db, 'co');
		expect(team.runBy).toBe('ow2');
	});

	it('falls back to the account name for someone with no username yet', async () => {
		person('nu', null);
		sqlite.exec(`UPDATE team_members SET joined_at = 0 WHERE user_id = 'ow'`);
		sqlite.exec(`DELETE FROM team_members WHERE user_id = 'ow2'`);
		sqlite.exec(`UPDATE team_members SET user_id = 'nu' WHERE user_id = 'ow'`);
		expect((await listTeamsFor(db, 'co'))[0].runBy).toBe('name-nu');
	});

	it('lists nothing for someone on no Team', async () => {
		expect(await listTeamsFor(db, 'cy')).toEqual([]);
	});

	it('does not list another person’s Teams', async () => {
		expect(await listTeamsFor(db, 'co')).toHaveLength(1);
	});
});

describe('getTeamForMember', () => {
	it('returns the Team and your Role', async () => {
		expect(await getTeamForMember(db, 'k7m2qx9v4t', 'vi')).toMatchObject({
			id: 't1',
			name: 'Night Shift',
			role: 'viewer'
		});
	});

	it('is the same null for a stranger and for a Team that does not exist', async () => {
		expect(await getTeamForMember(db, 'k7m2qx9v4t', 'cy')).toBeNull();
		expect(await getTeamForMember(db, 'nosuchteam', 'vi')).toBeNull();
		expect(await getTeamForMember(db, '', 'vi')).toBeNull();
	});

	it('reads the code the way a person types it', async () => {
		expect(await getTeamForMember(db, 'K7M2-QX9V4T', 'vi')).not.toBeNull();
	});
});

describe('getTeamCode', () => {
	it('finds a Team’s code from its id', async () => {
		expect(await getTeamCode(db, 't1')).toBe('k7m2qx9v4t');
		expect(await getTeamCode(db, 'nope')).toBeNull();
	});
});

describe('getRoster, read by an Owner or a Competitor', () => {
	it.each(['owner', 'competitor'] as const)('shows %s every tier', async (role) => {
		addViewers(3);
		const roster = await getRoster(db, 't1', { id: 'x', role });
		expect(roster.owners.map((m) => m.username)).toEqual(['ow', 'ow2']);
		expect(roster.competitors.map((m) => m.username)).toEqual(['co']);
		expect(roster.viewers).toMatchObject({ total: 4, matching: 4, listed: true });
		expect(roster.viewers.items.map((m) => m.username)).toEqual([
			'fan-001',
			'fan-002',
			'fan-003',
			'vi'
		]);
	});

	it('pages Viewers and clamps a page past the end', async () => {
		addViewers(ROSTER_PAGE_SIZE + 5);
		const reader = { id: 'ow', role: 'owner' as const };
		const first = await getRoster(db, 't1', reader);
		expect(first.viewers.items).toHaveLength(ROSTER_PAGE_SIZE);
		expect(first.viewers).toMatchObject({ page: 1, pages: 2, total: ROSTER_PAGE_SIZE + 6 });
		const second = await getRoster(db, 't1', reader, { page: 2 });
		expect(second.viewers.items).toHaveLength(6);
		expect(second.viewers.items.at(-1)?.username).toBe('vi');
		expect((await getRoster(db, 't1', reader, { page: 99 })).viewers.page).toBe(2);
		expect((await getRoster(db, 't1', reader, { page: -3 })).viewers.page).toBe(1);
		expect((await getRoster(db, 't1', reader, { page: Number.NaN })).viewers.page).toBe(1);
	});

	it('searches Viewers by username, case-insensitively, and reports how many matched', async () => {
		addViewers(30);
		const roster = await getRoster(db, 't1', { id: 'ow', role: 'owner' }, { q: 'FAN-02' });
		expect(roster.viewers.items.map((m) => m.username)).toEqual(
			Array.from({ length: 10 }, (_, i) => `fan-02${i}`)
		);
		expect(roster.viewers).toMatchObject({ matching: 10, total: 31 });
	});

	it('takes % and _ in a search literally', async () => {
		person('50%', '50%_off');
		join('t1', '50%', 'viewer', 5);
		const reader = { id: 'ow', role: 'owner' as const };
		expect((await getRoster(db, 't1', reader, { q: '%' })).viewers.matching).toBe(1);
		expect((await getRoster(db, 't1', reader, { q: '_' })).viewers.matching).toBe(1);
		expect((await getRoster(db, 't1', reader, { q: 'vi' })).viewers.matching).toBe(1);
	});

	it('does not search or list Owners and Competitors as Viewers', async () => {
		const roster = await getRoster(db, 't1', { id: 'ow', role: 'owner' }, { q: 'co' });
		expect(roster.viewers.items).toEqual([]);
	});

	it('never returns an email', async () => {
		const roster = await getRoster(db, 't1', { id: 'ow', role: 'owner' });
		expect(JSON.stringify(roster)).not.toContain('@');
	});
});

describe('getRoster, read by a Viewer', () => {
	it('shows Owners and Competitors, a count of Viewers, and only themselves', async () => {
		addViewers(40);
		const roster = await getRoster(db, 't1', { id: 'vi', role: 'viewer' });
		expect(roster.owners).toHaveLength(2);
		expect(roster.competitors).toHaveLength(1);
		expect(roster.viewers).toMatchObject({ total: 41, listed: false });
		expect(roster.viewers.items.map((m) => m.userId)).toEqual(['vi']);
	});

	it('does not let a search or a page reach the other Viewers', async () => {
		addViewers(40);
		const roster = await getRoster(db, 't1', { id: 'vi', role: 'viewer' }, { q: 'fan', page: 2 });
		expect(roster.viewers.items.map((m) => m.userId)).toEqual(['vi']);
		expect(JSON.stringify(roster)).not.toContain('fan-');
	});
});

describe('getRoster, filed decks', () => {
	function file(deck: string, owner: string, folderTeam = 't1') {
		sqlite.exec(
			`INSERT OR IGNORE INTO team_folders (id, team_id, name) VALUES ('f-${folderTeam}', '${folderTeam}', 'F')`
		);
		sqlite.exec(
			`INSERT INTO decks (id, owner_id, name, visibility, share_code, team_folder_id) VALUES ('${deck}', '${owner}', 'x', 'private', '${deck}', 'f-${folderTeam}')`
		);
	}

	it('counts what removing each person would hand back, for an Owner', async () => {
		file('d1', 'co');
		file('d2', 'co');
		file('d3', 'vi');
		const roster = await getRoster(db, 't1', { id: 'ow', role: 'owner' });
		expect(roster.competitors[0].filedDecks).toBe(2);
		expect(roster.viewers.items[0]).toMatchObject({ username: 'vi', filedDecks: 1 });
		expect(roster.owners.map((m) => m.filedDecks)).toEqual([0, 0]);
	});

	it('counts only decks filed in this Team, not another one the person is also on', async () => {
		sqlite.exec(`INSERT INTO teams (id, code, name) VALUES ('t2', 'zzzzzzzzzz', 'Other')`);
		join('t2', 'co', 'competitor', 1);
		file('d1', 'co', 't2');
		expect((await getRoster(db, 't1', { id: 'ow', role: 'owner' })).competitors[0].filedDecks).toBe(
			0
		);
	});

	it('is not counted for a reader who cannot remove anyone', async () => {
		file('d1', 'co');
		for (const reader of [
			{ id: 'co', role: 'competitor' as const },
			{ id: 'vi', role: 'viewer' as const }
		]) {
			const roster = await getRoster(db, 't1', reader);
			const all = [...roster.owners, ...roster.competitors, ...roster.viewers.items];
			expect(all.every((m) => m.filedDecks === null)).toBe(true);
		}
	});
});

describe('listOpenInvites', () => {
	it('lists open Invites to an Owner, newest first, and not used, revoked or expired ones', async () => {
		const a = await createInvite(db, 'ow', 't1', 'viewer');
		const b = await createInvite(db, 'ow', 't1', 'competitor');
		if (!a.ok || !b.ok) throw new Error('setup');
		sqlite.exec(`UPDATE team_invites SET created_at = 1000 WHERE code = '${a.invite.code}'`);
		sqlite.exec(`UPDATE team_invites SET created_at = 2000 WHERE code = '${b.invite.code}'`);
		await createInvite(db, 'ow', 't1', 'viewer').then((r) => {
			if (r.ok)
				sqlite.exec(`UPDATE team_invites SET revoked_at = 1 WHERE code = '${r.invite.code}'`);
		});
		await createInvite(db, 'ow', 't1', 'viewer').then((r) => {
			if (r.ok)
				sqlite.exec(`UPDATE team_invites SET expires_at = 1 WHERE code = '${r.invite.code}'`);
		});
		const list = await listOpenInvites(db, 'ow', 't1');
		expect(list?.map((i) => i.code)).toEqual([b.invite.code, a.invite.code]);
	});

	it.each(['co', 'vi', 'cy'])('refuses %s: only an Owner reads the codes', async (who) => {
		await createInvite(db, 'ow', 't1', 'viewer');
		expect(await listOpenInvites(db, who, 't1')).toBeNull();
	});
});
