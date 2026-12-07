/**
 * Teams write paths against a real SQLite built from the repo's migrations, with foreign keys on, so the
 * cascades and the `SET NULL`s are the ones D1 runs. `src/lib/teams/permissions.spec.ts` covers the Role
 * by action matrix; this covers what the database does with it, and the rules that need a count.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { INVITE_CAP, INVITE_TTL_MS, TEAM_CAP } from '#lib/teams/limits.js';
import {
	changeRole,
	countFiledDecks,
	createInvite,
	createTeam,
	deleteTeam,
	getMemberRole,
	getTeamRunBy,
	prepareAccountDeletion,
	previewInvite,
	redeemInvite,
	removeMember,
	renameTeam,
	revokeInvite
} from './teams.js';
import { teamInvites, teamMembers, teams } from './schema.js';
import { createTestDb } from './test-db.js';

type AppDb = Parameters<typeof createTeam>[0];
let db: AppDb;
let sqlite: ReturnType<typeof createTestDb>['sqlite'];

const users = ['ow', 'ow2', 'co', 'vi', 'cy', 'dd'];
beforeEach(() => {
	const test = createTestDb();
	test.sqlite.exec('PRAGMA foreign_keys = ON');
	db = test.db as unknown as AppDb;
	sqlite = test.sqlite;
	for (const id of users) {
		sqlite.exec(
			`INSERT INTO user (id, name, email, username) VALUES ('${id}', '${id}', '${id}@example.test', '${id}_name')`
		);
	}
});

/** A Team with `ow` as Owner, `co` a Competitor and `vi` a Viewer, and one folder. */
async function team() {
	const made = await createTeam(db, 'ow', 'Night Shift');
	if (!made.ok) throw new Error(made.message);
	const id = made.team.id;
	sqlite.exec(`
		INSERT INTO team_members (team_id, user_id, role) VALUES ('${id}', 'co', 'competitor'), ('${id}', 'vi', 'viewer');
		INSERT INTO team_folders (id, team_id, name, created_by) VALUES ('tf', '${id}', 'Lists', 'ow');
	`);
	return id;
}
const roleOf = (teamId: string, userId: string) => getMemberRole(db, teamId, userId);
const fileDeck = (id: string, owner: string, visibility = 'public') =>
	sqlite.exec(
		`INSERT INTO decks (id, owner_id, name, visibility, team_folder_id) VALUES ('${id}', '${owner}', '${id}', '${visibility}', 'tf')`
	);
const owners = (teamId: string) =>
	Number(
		sqlite
			.prepare(`SELECT count(*) AS n FROM team_members WHERE team_id = ? AND role = 'owner'`)
			.get(teamId)?.n
	);
const invite = async (teamId: string, role: 'owner' | 'competitor' | 'viewer' = 'viewer') => {
	const made = await createInvite(db, 'ow', teamId, role);
	if (!made.ok) throw new Error(made.message);
	return made.invite.code;
};

describe('createTeam', () => {
	it('makes the creator its Owner and gives it a code', async () => {
		const made = await createTeam(db, 'ow', '  Night Shift  ');
		expect(made).toMatchObject({ ok: true, team: { name: 'Night Shift' } });
		if (!made.ok) return;
		expect(made.team.code).toMatch(/^[0-9a-z]{10}$/);
		expect(await roleOf(made.team.id, 'ow')).toBe('owner');
	});

	it('refuses an empty or too long name, counting characters as people do', async () => {
		for (const name of ['', '   ', 'x'.repeat(41), 7, null]) {
			expect(await createTeam(db, 'ow', name)).toMatchObject({ ok: false, reason: 'invalid-name' });
		}
		expect(await createTeam(db, 'ow', '🎲'.repeat(40))).toMatchObject({ ok: true });
		expect(await createTeam(db, 'ow', '🎲'.repeat(41))).toMatchObject({ ok: false });
	});

	it('lets two Teams share a name', async () => {
		expect(await createTeam(db, 'ow', 'Night Shift')).toMatchObject({ ok: true });
		expect(await createTeam(db, 'cy', 'Night Shift')).toMatchObject({ ok: true });
	});

	it(`stops at ${TEAM_CAP} Teams as an Owner or Competitor, and leaves nothing behind`, async () => {
		for (let i = 0; i < TEAM_CAP; i += 1)
			expect(await createTeam(db, 'ow', `T${i}`)).toMatchObject({ ok: true });
		expect(await createTeam(db, 'ow', 'One too many')).toMatchObject({
			ok: false,
			reason: 'team-cap'
		});
		expect(
			sqlite.prepare(`SELECT count(*) AS n FROM teams WHERE name = 'One too many'`).get()
		).toEqual({ n: 0 });
	});

	it('does not count Viewer memberships, so a follower can read any number of Teams', async () => {
		for (let i = 0; i < 8; i += 1) {
			const other = await createTeam(db, 'cy', `Theirs ${i % TEAM_CAP}`);
			if (other.ok)
				sqlite.exec(
					`INSERT INTO team_members (team_id, user_id, role) VALUES ('${other.team.id}', 'ow', 'viewer')`
				);
		}
		expect(await createTeam(db, 'ow', 'Mine')).toMatchObject({ ok: true });
	});

	it('counts a Competitor membership toward the cap', async () => {
		for (let i = 0; i < TEAM_CAP; i += 1) {
			const other = await createTeam(db, 'cy', `Theirs ${i}`);
			if (other.ok)
				sqlite.exec(
					`INSERT INTO team_members (team_id, user_id, role) VALUES ('${other.team.id}', 'ow', 'competitor')`
				);
		}
		expect(await createTeam(db, 'ow', 'Mine')).toMatchObject({ ok: false, reason: 'team-cap' });
	});
});

describe('createInvite and revokeInvite', () => {
	it('is the Owner’s alone', async () => {
		const id = await team();
		for (const actor of ['co', 'vi', 'cy']) {
			expect(await createInvite(db, actor, id, 'viewer')).toMatchObject({
				ok: false,
				reason: 'forbidden'
			});
		}
		expect(await createInvite(db, 'ow', id, 'competitor')).toMatchObject({ ok: true });
	});

	it('records the Role the Owner chose, who made it, and a 7-day expiry', async () => {
		const id = await team();
		const before = Date.now();
		const made = await createInvite(db, 'ow', id, 'competitor');
		if (!made.ok) throw new Error('expected an invite');
		expect(made.invite).toMatchObject({
			role: 'competitor',
			createdBy: 'ow',
			redeemedAt: null,
			revokedAt: null
		});
		const ttl = made.invite.expiresAt.getTime() - before;
		expect(ttl).toBeGreaterThanOrEqual(INVITE_TTL_MS - 1000);
		expect(ttl).toBeLessThanOrEqual(INVITE_TTL_MS + 1000);
	});

	it(`caps open Invites at ${INVITE_CAP}, and does not count used, revoked or expired ones`, async () => {
		const id = await team();
		const expires = Date.now() + 86_400_000;
		const values = Array.from(
			{ length: INVITE_CAP },
			(_, i) => `('c${String(i).padStart(9, '0')}', '${id}', 'viewer', ${expires})`
		);
		sqlite.exec(
			`INSERT INTO team_invites (code, team_id, role, expires_at) VALUES ${values.join(',')}`
		);
		expect(await createInvite(db, 'ow', id, 'viewer')).toMatchObject({
			ok: false,
			reason: 'invite-cap'
		});

		sqlite.exec(`UPDATE team_invites SET revoked_at = 1 WHERE code = 'c000000000'`);
		sqlite.exec(`UPDATE team_invites SET redeemed_at = 1 WHERE code = 'c000000001'`);
		sqlite.exec(`UPDATE team_invites SET expires_at = 1 WHERE code = 'c000000002'`);
		expect(await createInvite(db, 'ow', id, 'viewer')).toMatchObject({ ok: true });
		expect(await createInvite(db, 'ow', id, 'viewer')).toMatchObject({ ok: true });
		expect(await createInvite(db, 'ow', id, 'viewer')).toMatchObject({ ok: true });
		expect(await createInvite(db, 'ow', id, 'viewer')).toMatchObject({
			ok: false,
			reason: 'invite-cap'
		});
	});

	it('revokes an unused Invite, and only for an Owner', async () => {
		const id = await team();
		const code = await invite(id);
		expect(await revokeInvite(db, 'co', id, code)).toMatchObject({
			ok: false,
			reason: 'forbidden'
		});
		expect(await revokeInvite(db, 'ow', id, code)).toMatchObject({ ok: true });
		expect(await redeemInvite(db, 'cy', code)).toMatchObject({
			ok: false,
			reason: 'invalid-invite'
		});
	});

	it('cannot un-spend an Invite, and cannot reach another Team’s Invite', async () => {
		const id = await team();
		const other = await createTeam(db, 'cy', 'Other');
		if (!other.ok) throw new Error('no team');
		const code = await invite(id);
		await redeemInvite(db, 'cy', code);
		await revokeInvite(db, 'ow', id, code);
		expect(sqlite.prepare(`SELECT revoked_at FROM team_invites WHERE code = ?`).get(code)).toEqual({
			revoked_at: null
		});

		const live = await invite(id);
		await revokeInvite(db, 'cy', other.team.id, live);
		expect(await previewInvite(db, live)).not.toBeNull();
	});
});

describe('previewInvite', () => {
	it('shows the Team’s name, who runs it, and the Role on offer, and nothing more', async () => {
		const id = await team();
		const code = await invite(id, 'competitor');
		expect(await previewInvite(db, code)).toEqual({
			teamName: 'Night Shift',
			runBy: 'ow_name',
			role: 'competitor'
		});
	});

	it('reads a code the way a person types it', async () => {
		const id = await team();
		const code = await invite(id);
		expect(await previewInvite(db, code.toUpperCase())).not.toBeNull();
		expect(await previewInvite(db, `${code.slice(0, 5)}-${code.slice(5)}`)).not.toBeNull();
	});

	it('is null for every Invite that does not work, whatever the reason', async () => {
		const id = await team();
		const used = await invite(id);
		await redeemInvite(db, 'cy', used);
		const revoked = await invite(id);
		await revokeInvite(db, 'ow', id, revoked);
		const expired = await invite(id);
		sqlite.exec(`UPDATE team_invites SET expires_at = 1 WHERE code = '${expired}'`);
		const orphan = await invite(id);
		sqlite.exec(`DELETE FROM teams WHERE id = '${id}'`);
		for (const code of [used, revoked, expired, orphan, 'zzzzzzzzzz', 'not a code', '']) {
			expect(await previewInvite(db, code)).toBeNull();
		}
	});
});

describe('redeemInvite', () => {
	it('makes the redeemer a Member in the offered Role, and spends the Invite', async () => {
		const id = await team();
		const code = await invite(id, 'competitor');
		expect(await redeemInvite(db, 'cy', code)).toEqual({
			ok: true,
			teamId: id,
			role: 'competitor',
			joined: true
		});
		expect(await roleOf(id, 'cy')).toBe('competitor');
		expect(sqlite.prepare(`SELECT redeemed_by FROM team_invites WHERE code = ?`).get(code)).toEqual(
			{ redeemed_by: 'cy' }
		);
	});

	it('works once: a second person gets the same answer as for a code that never existed', async () => {
		const id = await team();
		const code = await invite(id);
		await redeemInvite(db, 'cy', code);
		const second = await redeemInvite(db, 'dd', code);
		const nonsense = await redeemInvite(db, 'dd', 'zzzzzzzzzz');
		expect(second).toEqual(nonsense);
		expect(second).toMatchObject({ ok: false, reason: 'invalid-invite' });
		expect(await roleOf(id, 'dd')).toBeNull();
	});

	it('lets exactly one of two simultaneous redeemers in', async () => {
		const id = await team();
		const code = await invite(id);
		const results = await Promise.all([redeemInvite(db, 'cy', code), redeemInvite(db, 'dd', code)]);
		expect(results.filter((r) => r.ok)).toHaveLength(1);
		const members = [await roleOf(id, 'cy'), await roleOf(id, 'dd')].filter(Boolean);
		expect(members).toHaveLength(1);
	});

	it('does nothing for someone already on the Team: no new Role, and the Invite stays unspent', async () => {
		const id = await team();
		const code = await invite(id, 'owner');
		expect(await redeemInvite(db, 'vi', code)).toEqual({
			ok: true,
			teamId: id,
			role: 'viewer',
			joined: false
		});
		expect(await roleOf(id, 'vi')).toBe('viewer');
		expect(await previewInvite(db, code)).not.toBeNull();
	});

	it('refuses an expired, revoked or deleted-Team Invite', async () => {
		const id = await team();
		const expired = await invite(id);
		sqlite.exec(`UPDATE team_invites SET expires_at = 1 WHERE code = '${expired}'`);
		const revoked = await invite(id);
		await revokeInvite(db, 'ow', id, revoked);
		const gone = await invite(id);
		await deleteTeam(db, 'ow', id);
		for (const code of [expired, revoked, gone]) {
			expect(await redeemInvite(db, 'cy', code)).toMatchObject({
				ok: false,
				reason: 'invalid-invite'
			});
		}
	});

	describe('at the Team cap', () => {
		async function atCap(userId: string) {
			for (let i = 0; i < TEAM_CAP; i += 1) {
				const made = await createTeam(db, userId, `Mine ${i}`);
				if (!made.ok) throw new Error('setup');
			}
		}

		it('refuses a Competitor Invite and leaves it unspent, so someone else can still use it', async () => {
			const id = await team();
			await atCap('cy');
			const code = await invite(id, 'competitor');
			expect(await redeemInvite(db, 'cy', code)).toMatchObject({ ok: false, reason: 'team-cap' });
			expect(await roleOf(id, 'cy')).toBeNull();
			expect(await redeemInvite(db, 'dd', code)).toMatchObject({ ok: true });
		});

		it('refuses an Owner Invite too', async () => {
			const id = await team();
			await atCap('cy');
			expect(await redeemInvite(db, 'cy', await invite(id, 'owner'))).toMatchObject({
				reason: 'team-cap'
			});
		});

		it('never blocks a Viewer Invite', async () => {
			const id = await team();
			await atCap('cy');
			expect(await redeemInvite(db, 'cy', await invite(id, 'viewer'))).toMatchObject({
				ok: true,
				role: 'viewer'
			});
		});
	});
});

describe('changeRole', () => {
	it('is the Owner’s alone', async () => {
		const id = await team();
		for (const actor of ['co', 'vi', 'cy']) {
			expect(await changeRole(db, actor, id, 'vi', 'competitor')).toMatchObject({
				ok: false,
				reason: 'forbidden'
			});
		}
		expect(await roleOf(id, 'vi')).toBe('viewer');
	});

	it('promotes and demotes', async () => {
		const id = await team();
		expect(await changeRole(db, 'ow', id, 'vi', 'competitor')).toEqual({ ok: true });
		expect(await roleOf(id, 'vi')).toBe('competitor');
		expect(await changeRole(db, 'ow', id, 'co', 'owner')).toEqual({ ok: true });
		expect(await changeRole(db, 'ow', id, 'co', 'viewer')).toEqual({ ok: true });
	});

	it('refuses to demote the last Owner, who can name a successor first', async () => {
		const id = await team();
		expect(await changeRole(db, 'ow', id, 'ow', 'competitor')).toMatchObject({
			ok: false,
			reason: 'last-owner'
		});
		expect(await roleOf(id, 'ow')).toBe('owner');
		await changeRole(db, 'ow', id, 'co', 'owner');
		expect(await changeRole(db, 'ow', id, 'ow', 'competitor')).toEqual({ ok: true });
		expect(owners(id)).toBe(1);
	});

	it('leaves one Owner when two demote each other at once', async () => {
		const id = await team();
		await changeRole(db, 'ow', id, 'co', 'owner');
		await Promise.all([
			changeRole(db, 'ow', id, 'co', 'viewer'),
			changeRole(db, 'co', id, 'ow', 'viewer')
		]);
		expect(owners(id)).toBe(1);
	});

	it('says someone is not on the Team rather than blaming the last-Owner rule', async () => {
		const id = await team();
		expect(await changeRole(db, 'ow', id, 'cy', 'viewer')).toMatchObject({ reason: 'not-found' });
	});
});

describe('removeMember, and leaving', () => {
	it('returns a removed Member’s decks unfiled with their visibility intact, and touches nobody else’s', async () => {
		const id = await team();
		fileDeck('mine', 'co', 'public');
		fileDeck('also-mine', 'co', 'private');
		fileDeck('theirs', 'ow');
		expect(await removeMember(db, 'ow', id, 'co')).toEqual({ ok: true, unfiledDecks: 2 });
		expect(await roleOf(id, 'co')).toBeNull();
		const row = (deck: string) =>
			sqlite.prepare(`SELECT visibility, team_folder_id FROM decks WHERE id = ?`).get(deck);
		expect(row('mine')).toEqual({ visibility: 'public', team_folder_id: null });
		expect(row('also-mine')).toEqual({ visibility: 'private', team_folder_id: null });
		expect(row('theirs')).toEqual({ visibility: 'public', team_folder_id: 'tf' });
	});

	it('lets anyone leave, a Viewer too, and the same write returns their decks', async () => {
		const id = await team();
		fileDeck('mine', 'co');
		expect(await removeMember(db, 'co', id, 'co')).toEqual({ ok: true, unfiledDecks: 1 });
		expect(await removeMember(db, 'vi', id, 'vi')).toEqual({ ok: true, unfiledDecks: 0 });
		expect(await roleOf(id, 'vi')).toBeNull();
	});

	it('lets only an Owner remove someone else', async () => {
		const id = await team();
		for (const [actor, target] of [
			['co', 'vi'],
			['vi', 'co'],
			['cy', 'vi'],
			['cy', 'co']
		]) {
			expect(await removeMember(db, actor, id, target)).toMatchObject({
				ok: false,
				reason: 'forbidden'
			});
		}
		expect(await roleOf(id, 'vi')).toBe('viewer');
		expect(await roleOf(id, 'co')).toBe('competitor');
	});

	it('keeps the last Owner on the Team, whether they leave or are removed', async () => {
		const id = await team();
		expect(await removeMember(db, 'ow', id, 'ow')).toMatchObject({
			ok: false,
			reason: 'last-owner'
		});
		expect(await roleOf(id, 'ow')).toBe('owner');
		await changeRole(db, 'ow', id, 'co', 'owner');
		expect(await removeMember(db, 'co', id, 'ow')).toEqual({ ok: true, unfiledDecks: 0 });
		expect(await removeMember(db, 'co', id, 'co')).toMatchObject({ reason: 'last-owner' });
	});

	it('leaves one Owner when two remove each other at once', async () => {
		const id = await team();
		await changeRole(db, 'ow', id, 'co', 'owner');
		await Promise.all([removeMember(db, 'ow', id, 'co'), removeMember(db, 'co', id, 'ow')]);
		expect(owners(id)).toBe(1);
	});

	it('answers not-found for someone who is not on the Team', async () => {
		const id = await team();
		expect(await removeMember(db, 'ow', id, 'cy')).toMatchObject({ reason: 'not-found' });
	});

	it('counts what a removal would hand back, for the confirmation before the click', async () => {
		const id = await team();
		fileDeck('a', 'co');
		fileDeck('b', 'co');
		fileDeck('c', 'ow');
		expect(await countFiledDecks(db, id, 'co')).toBe(2);
		expect(await countFiledDecks(db, id)).toBe(3);
	});
});

describe('deleteTeam', () => {
	it('is the Owner’s alone', async () => {
		const id = await team();
		for (const actor of ['co', 'vi', 'cy']) {
			expect(await deleteTeam(db, actor, id)).toMatchObject({ ok: false, reason: 'forbidden' });
		}
		expect(await db.select().from(teams).where(eq(teams.id, id))).toHaveLength(1);
	});

	it('returns every deck to its creator, unfiled and unchanged, and takes the Team’s own rows', async () => {
		const id = await team();
		fileDeck('d1', 'co', 'public');
		fileDeck('d2', 'ow', 'private');
		await invite(id);
		expect(await deleteTeam(db, 'ow', id)).toEqual({ ok: true, unfiledDecks: 2 });
		expect(
			sqlite.prepare(`SELECT id, owner_id, visibility, team_folder_id FROM decks ORDER BY id`).all()
		).toEqual([
			{ id: 'd1', owner_id: 'co', visibility: 'public', team_folder_id: null },
			{ id: 'd2', owner_id: 'ow', visibility: 'private', team_folder_id: null }
		]);
		for (const table of ['teams', 'team_members', 'team_folders', 'team_invites']) {
			expect(sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
		}
	});
});

describe('renameTeam', () => {
	it('lets an Owner rename, validated, and nobody else', async () => {
		const id = await team();
		expect(await renameTeam(db, 'co', id, 'Hijacked')).toMatchObject({ reason: 'forbidden' });
		expect(await renameTeam(db, 'ow', id, '   ')).toMatchObject({ reason: 'invalid-name' });
		expect(await renameTeam(db, 'ow', id, ' Day Shift ')).toEqual({ ok: true, name: 'Day Shift' });
	});
});

describe('getTeamRunBy', () => {
	it('names the first Owner by join date, to tell same-named Teams apart', async () => {
		const id = await team();
		await changeRole(db, 'ow', id, 'co', 'owner');
		expect(await getTeamRunBy(db, id)).toBe('ow_name');
	});
});

describe('prepareAccountDeletion', () => {
	it('stops the last Owner of a Team that has other people on it, naming the Team', async () => {
		await team();
		const result = await prepareAccountDeletion(db, 'ow');
		expect(result).toMatchObject({ ok: false, blocking: ['Night Shift'] });
		expect(result.ok === false && result.message).toContain('“Night Shift”');
	});

	it('lets them through once they have named another Owner, or deleted the Team', async () => {
		const id = await team();
		await changeRole(db, 'ow', id, 'co', 'owner');
		expect(await prepareAccountDeletion(db, 'ow')).toEqual({ ok: true, deletedTeams: 0 });

		const other = await createTeam(db, 'dd', 'Other');
		if (!other.ok) throw new Error('no team');
		sqlite.exec(
			`INSERT INTO team_members (team_id, user_id, role) VALUES ('${other.team.id}', 'cy', 'viewer')`
		);
		expect(await prepareAccountDeletion(db, 'dd')).toMatchObject({ ok: false });
		await deleteTeam(db, 'dd', other.team.id);
		expect(await prepareAccountDeletion(db, 'dd')).toEqual({ ok: true, deletedTeams: 0 });
	});

	it('deletes a Team the user is alone on', async () => {
		const made = await createTeam(db, 'cy', 'Solo');
		if (!made.ok) throw new Error('no team');
		expect(await prepareAccountDeletion(db, 'cy')).toEqual({ ok: true, deletedTeams: 1 });
		expect(await db.select().from(teams).where(eq(teams.id, made.team.id))).toHaveLength(0);
	});

	it('just lets a Competitor, a Viewer or one of several Owners go', async () => {
		const id = await team();
		await changeRole(db, 'ow', id, 'co', 'owner');
		for (const leaver of ['ow', 'co', 'vi']) {
			expect(await prepareAccountDeletion(db, leaver)).toEqual({ ok: true, deletedTeams: 0 });
		}
		expect(await db.select().from(teams).where(eq(teams.id, id))).toHaveLength(1);
	});

	it('deletes nothing when something else blocks it', async () => {
		await team();
		const solo = await createTeam(db, 'ow', 'Solo');
		if (!solo.ok) throw new Error('no team');
		expect(await prepareAccountDeletion(db, 'ow')).toMatchObject({ ok: false });
		expect(await db.select().from(teams).where(eq(teams.id, solo.team.id))).toHaveLength(1);
	});

	it('then lets the account go: their decks go with it, the Team’s folders stay', async () => {
		const id = await team();
		fileDeck('co-deck', 'co');
		await changeRole(db, 'ow', id, 'co', 'owner');
		await prepareAccountDeletion(db, 'ow');
		sqlite.exec(`DELETE FROM user WHERE id = 'ow'`);
		expect(sqlite.prepare(`SELECT created_by FROM team_folders WHERE id = 'tf'`).get()).toEqual({
			created_by: null
		});
		expect(sqlite.prepare(`SELECT team_folder_id FROM decks WHERE id = 'co-deck'`).get()).toEqual({
			team_folder_id: 'tf'
		});
		expect(await roleOf(id, 'ow')).toBeNull();
	});
});

describe('the soft caps hold their own row’s removal', () => {
	it('leaves no Team row when the cap refuses', async () => {
		for (let i = 0; i < TEAM_CAP; i += 1) await createTeam(db, 'ow', `T${i}`);
		await createTeam(db, 'ow', 'Nope');
		const rows = await db.select().from(teamMembers).where(eq(teamMembers.userId, 'ow'));
		expect(rows).toHaveLength(TEAM_CAP);
		expect(await db.select().from(teamInvites)).toHaveLength(0);
	});
});
