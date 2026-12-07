import { APIError } from 'better-auth/api';
import { beforeEach, describe, expect, it } from 'vitest';
import { beforeAccountDelete } from './account-deletion.js';
import { createTeam, changeRole } from './db/teams.js';
import { createTestDb } from './db/test-db.js';

type AppDb = Parameters<typeof createTeam>[0];
let db: AppDb;
let sqlite: ReturnType<typeof createTestDb>['sqlite'];

beforeEach(() => {
	const test = createTestDb();
	test.sqlite.exec('PRAGMA foreign_keys = ON');
	db = test.db as unknown as AppDb;
	sqlite = test.sqlite;
	sqlite.exec(
		`INSERT INTO user (id, name, email) VALUES ('a', 'A', 'a@x.test'), ('b', 'B', 'b@x.test')`
	);
});

describe('the account-deletion hook', () => {
	it('refuses the last Owner of a Team with other people, with a message the form can show', async () => {
		const made = await createTeam(db, 'a', 'Night Shift');
		if (!made.ok) throw new Error('no team');
		sqlite.exec(
			`INSERT INTO team_members (team_id, user_id, role) VALUES ('${made.team.id}', 'b', 'viewer')`
		);
		const error = await beforeAccountDelete(db)({ id: 'a' }).catch((thrown: unknown) => thrown);
		expect(error).toBeInstanceOf(APIError);
		expect((error as APIError).message).toContain('Night Shift');
		expect((error as APIError).status).toBe('BAD_REQUEST');
	});

	it('lets them through once another Owner exists', async () => {
		const made = await createTeam(db, 'a', 'Night Shift');
		if (!made.ok) throw new Error('no team');
		sqlite.exec(
			`INSERT INTO team_members (team_id, user_id, role) VALUES ('${made.team.id}', 'b', 'viewer')`
		);
		await changeRole(db, 'a', made.team.id, 'b', 'owner');
		await expect(beforeAccountDelete(db)({ id: 'a' })).resolves.toBeUndefined();
	});

	it('lets a user with no Teams through', async () => {
		await expect(beforeAccountDelete(db)({ id: 'b' })).resolves.toBeUndefined();
	});
});
