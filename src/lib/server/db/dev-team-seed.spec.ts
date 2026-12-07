import { describe, expect, it } from 'vitest';
import { buildTeamSeedSql, clearSeedSql, SEED_PREFIX } from './dev-team-seed.ts';
import { createTestDb } from './test-db.js';

function seededWith(meleeUsernames: string[]) {
	const { sqlite } = createTestDb();
	sqlite.exec('PRAGMA foreign_keys = ON');
	sqlite.exec(
		`INSERT INTO user (id, name, email, email_verified, created_at, updated_at, username)
		 VALUES ('${ME.id}', 'me', 'me@example.com', 1, 0, 0, 'me')`
	);
	sqlite.exec(buildTeamSeedSql({ ...options, me: ME, meleeUsernames }).sql);
	return { sqlite };
}

const options = {
	passwordHash: 'hash',
	legends: ['legend-a', 'legend-b', 'legend-c', 'legend-d'],
	cards: Array.from({ length: 60 }, (_, n) => `card-${n}`),
	now: Date.UTC(2026, 11, 7)
};

/** A real local user, standing in for the developer's own account. */
const ME = { id: 'real-me', username: 'me' };

function seeded(withMe = true, atCap = false) {
	const { sqlite } = createTestDb();
	sqlite.exec('PRAGMA foreign_keys = ON');
	sqlite.exec(
		`INSERT INTO user (id, name, email, email_verified, created_at, updated_at, username)
		 VALUES ('${ME.id}', 'me', 'me@example.com', 1, 0, 0, 'me')`
	);
	const { sql, summary } = buildTeamSeedSql({ ...options, me: withMe ? ME : undefined, atCap });
	sqlite.exec(sql);
	const rows = <T>(query: string) => sqlite.prepare(query).all() as T[];
	return { sqlite, rows, summary };
}

describe('the Teams mock data', () => {
	it('applies to the migrated schema with foreign keys on', () => {
		const { summary, rows } = seeded();
		expect(summary.teams).toBe(6);
		expect(rows<{ n: number }>('SELECT count(*) n FROM team_members')[0].n).toBe(summary.members);
	});

	it('is big enough to need paging', () => {
		const { rows } = seeded();
		const [{ n }] = rows<{ n: number }>(
			`SELECT count(*) n FROM team_members m JOIN teams t ON t.id = m.team_id
			 WHERE t.name = 'Night City Regulars' AND m.role = 'viewer'`
		);
		expect(n).toBeGreaterThan(100);
	});

	it('gives every team an Owner', () => {
		const { rows } = seeded();
		const ownerless = rows(
			`SELECT t.id FROM teams t WHERE NOT EXISTS
			 (SELECT 1 FROM team_members m WHERE m.team_id = t.id AND m.role = 'owner')`
		);
		expect(ownerless).toEqual([]);
	});

	it('puts the developer on each team in the role it is built for, and leaves one team alone', () => {
		const { rows } = seeded();
		const mine = rows<{ key: string; role: string }>(
			`SELECT t.id AS key, m.role FROM team_members m JOIN teams t ON t.id = m.team_id WHERE m.user_id = '${ME.id}'`
		);
		expect(
			Object.fromEntries(mine.map((r) => [r.key.replace(`${SEED_PREFIX}t_`, ''), r.role]))
		).toEqual({
			regulars: 'owner',
			arasaka: 'competitor',
			guild: 'viewer',
			'regulars-two': 'viewer',
			solo: 'owner'
		});
	});

	it('only lets Owners and Competitors create filed decks, and keeps each deck in a folder of its Team', () => {
		const { rows } = seeded();
		expect(
			rows(
				`SELECT d.id FROM decks d
				 JOIN team_folders f ON f.id = d.team_folder_id
				 LEFT JOIN team_members m ON m.team_id = f.team_id AND m.user_id = d.owner_id
				 WHERE m.role IS NULL OR m.role = 'viewer'`
			)
		).toEqual([]);
	});

	it('leaves the signable accounts and the developer a few unfiled decks to file', () => {
		const { rows } = seeded();
		const unfiled = rows<{ owner_id: string; n: number }>(
			`SELECT owner_id, count(*) n FROM decks WHERE team_folder_id IS NULL GROUP BY owner_id`
		);
		expect(unfiled.map((r) => r.owner_id).sort()).toEqual(
			[ME.id, `${SEED_PREFIX}u_001`, `${SEED_PREFIX}u_002`].sort()
		);
		expect(unfiled.every((r) => r.n === 3)).toBe(true);
	});

	it('gives every filed deck a version and leaves no personal folder set', () => {
		const { rows } = seeded();
		expect(
			rows(
				`SELECT d.id FROM decks d WHERE NOT EXISTS (SELECT 1 FROM deck_versions v WHERE v.deck_id = d.id)`
			)
		).toEqual([]);
		expect(rows(`SELECT id FROM decks WHERE folder_id IS NOT NULL`)).toEqual([]);
	});

	it('names two teams alike, run by different people, so the "run by" line has something to do', () => {
		const { rows } = seeded();
		const [first, second] = rows<{ owner: string }>(
			`SELECT (SELECT user_id FROM team_members m WHERE m.team_id = t.id AND m.role = 'owner'
			         ORDER BY joined_at LIMIT 1) AS owner
			 FROM teams t WHERE t.name = 'Night City Regulars' ORDER BY t.id`
		);
		expect(first.owner).not.toBe(second.owner);
	});

	it('leaves invites in every state for the first team', () => {
		const { rows } = seeded();
		const [row] = rows<{ open: number; dead: number; used: number }>(
			`SELECT sum(revoked_at IS NULL AND redeemed_at IS NULL AND expires_at > ${options.now}) AS open,
			        sum(revoked_at IS NOT NULL OR expires_at <= ${options.now}) AS dead,
			        sum(redeemed_at IS NOT NULL) AS used FROM team_invites`
		);
		expect(row).toMatchObject({ open: 5, dead: 2, used: 1 });
	});

	it('puts the developer at the 5-team cap on request, counting Owner and Competitor only', () => {
		const { rows } = seeded(true, true);
		const [{ n }] = rows<{ n: number }>(
			`SELECT count(*) n FROM team_members WHERE user_id = '${ME.id}' AND role <> 'viewer'`
		);
		expect(n).toBe(5);
	});

	it('runs without a developer account too, and then only fakes are on any team', () => {
		const { rows } = seeded(false);
		expect(rows(`SELECT 1 FROM team_members WHERE user_id = '${ME.id}'`)).toEqual([]);
	});

	it('links the seed accounts and the developer to real Melee names, one holder each, lowercase', () => {
		const { sqlite } = seededWith(['Kapi', 'KAPI', 'Zed', 'Quill', 'Rho']);
		const links = sqlite
			.prepare('SELECT username, display_username d, user_id u FROM melee_links')
			.all();
		// 'KAPI' folds to the same key as 'Kapi' and is skipped, so no name has two holders.
		expect(links.map((l) => l.username)).toEqual(['kapi', 'zed', 'quill', 'rho']);
		expect(links.map((l) => l.u)).toEqual([
			`${SEED_PREFIX}u_001`,
			`${SEED_PREFIX}u_002`,
			ME.id,
			expect.any(String)
		]);
	});

	it('--clear removes the links it made, and not one the developer made themselves', () => {
		const { sqlite } = seededWith(['Kapi', 'Zed', 'Quill']);
		sqlite.exec(
			`INSERT INTO melee_links (username, display_username, user_id) VALUES ('mine', 'Mine', '${ME.id}')`
		);
		sqlite.exec(clearSeedSql());
		expect(sqlite.prepare('SELECT username FROM melee_links').all()).toEqual([
			{ username: 'mine' }
		]);
	});

	it('can be run twice and replaces itself', () => {
		const { sqlite, rows } = seeded();
		const before = rows<{ n: number }>('SELECT count(*) n FROM team_members')[0].n;
		sqlite.exec(buildTeamSeedSql({ ...options, me: ME }).sql);
		expect(rows<{ n: number }>('SELECT count(*) n FROM team_members')[0].n).toBe(before);
	});

	it('clears only what it wrote: the developer’s own account and decks survive', () => {
		const { sqlite, rows } = seeded();
		sqlite.exec(
			`INSERT INTO decks (id, owner_id, name, visibility, created_at, share_code)
			 VALUES ('real-deck', '${ME.id}', 'mine', 'private', 0, 'zzzzzzzzzz')`
		);
		sqlite.exec(
			`UPDATE decks SET team_folder_id = (SELECT id FROM team_folders LIMIT 1) WHERE id = 'real-deck'`
		);
		sqlite.exec(clearSeedSql());
		expect(rows(`SELECT id FROM user WHERE id = '${ME.id}'`)).toHaveLength(1);
		// Still there, and back to unfiled, as when any Team is deleted.
		expect(rows(`SELECT team_folder_id FROM decks WHERE id = 'real-deck'`)).toEqual([
			{ team_folder_id: null }
		]);
		for (const table of ['teams', 'team_members', 'team_folders', 'team_invites', 'deck_versions'])
			expect(rows(`SELECT 1 FROM ${table}`)).toEqual([]);
		expect(rows(`SELECT id FROM user WHERE id <> '${ME.id}'`)).toEqual([]);
	});

	it('never writes a row whose id could be mistaken for a real one', () => {
		const { rows } = seeded();
		for (const [table, column] of [
			['user', 'id'],
			['teams', 'id'],
			['team_folders', 'id'],
			['decks', 'id']
		]) {
			expect(
				rows(
					`SELECT ${column} FROM ${table} WHERE ${column} NOT LIKE '${SEED_PREFIX}%' AND ${column} <> '${ME.id}'`
				)
			).toEqual([]);
		}
	});
});
