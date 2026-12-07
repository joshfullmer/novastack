/**
 * The Teams tables arrive in one migration (`0016_*`). Production meets it the way this test does: on top
 * of every earlier table, holding real users, decks and folders, none of which it may touch. Foreign keys
 * are ON, as D1 has them, so the cascade and `SET NULL` rules are the ones that would run.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const MIGRATIONS = new URL('../../../../drizzle/', import.meta.url);
const apply = (sqlite: DatabaseSync, file: string) => {
	for (const statement of readFileSync(new URL(file, MIGRATIONS), 'utf8').split(
		'--> statement-breakpoint'
	)) {
		if (statement.trim()) sqlite.exec(statement);
	}
};

const files = readdirSync(MIGRATIONS)
	.filter((name) => /^\d{4}_.*\.sql$/.test(name))
	.sort();
const target = files.findIndex((name) => name.startsWith('0016_'));

const tables = (sqlite: DatabaseSync) =>
	sqlite
		.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)
		.all()
		.map((row) => String(row.name))
		.sort();
const columns = (sqlite: DatabaseSync, table: string) =>
	sqlite
		.prepare(`SELECT name, type, "notnull", dflt_value FROM pragma_table_info('${table}')`)
		.all()
		.map((row) => ({ ...row }));
const indexes = (sqlite: DatabaseSync, table: string) =>
	sqlite
		.prepare(`SELECT name FROM pragma_index_list('${table}')`)
		.all()
		.map((row) => String(row.name));
const count = (sqlite: DatabaseSync, table: string, where = '1') =>
	Number(sqlite.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).get()?.n);
const value = (sqlite: DatabaseSync, sql: string) =>
	Object.values(sqlite.prepare(sql).get() ?? {})[0];

/** A database as production is just before this migration, with the data that matters to it. */
function before() {
	const sqlite = new DatabaseSync(':memory:');
	sqlite.exec('PRAGMA foreign_keys = ON');
	for (const file of files.slice(0, target)) apply(sqlite, file);
	sqlite.exec(`
		INSERT INTO user (id, name, email) VALUES ('ana', 'Ana', 'ana@example.com'), ('bo', 'Bo', 'bo@example.com');
		INSERT INTO deck_folders (id, owner_id, name, visibility) VALUES ('f1', 'ana', 'Brewing', 'shared');
		INSERT INTO decks (id, owner_id, name, visibility, folder_id, share_code)
			VALUES ('d1', 'ana', 'In a folder', 'public', 'f1', 'k7m2qx9v4t'),
			       ('d2', 'ana', 'Loose', 'private', NULL, 'p4d9wzh3v8'),
			       ('d3', 'bo', 'Bo''s', 'unlisted', NULL, NULL);
		INSERT INTO deck_versions (id, deck_id, entries, legends) VALUES ('v1', 'd1', '[]', '[]');
	`);
	return sqlite;
}

describe('the teams migration', () => {
	const db = before();
	const existing = tables(db);
	const snapshot = new Map(existing.map((table) => [table, columns(db, table)]));
	const rows = {
		decks: db.prepare('SELECT * FROM decks ORDER BY id').all(),
		folders: db.prepare('SELECT * FROM deck_folders').all(),
		versions: db.prepare('SELECT * FROM deck_versions').all()
	};
	apply(db, files[target] ?? '');

	it('is the one migration after the tournaments', () => {
		expect(target).toBeGreaterThan(0);
		expect(target).toBe(files.length - 1);
	});

	it('adds four tables, and changes no existing one but `decks`', () => {
		const now = tables(db);
		expect(now).toEqual(expect.arrayContaining(existing));
		expect(now.filter((name) => !existing.includes(name))).toEqual([
			'team_folders',
			'team_invites',
			'team_members',
			'teams'
		]);
		for (const [table, was] of snapshot) {
			if (table === 'decks') continue;
			expect(columns(db, table)).toEqual(was);
		}
	});

	it('gives `decks` exactly one new column, nullable with no default', () => {
		const was = snapshot.get('decks') ?? [];
		const now = columns(db, 'decks');
		expect(now.slice(0, was.length)).toEqual(was);
		expect(now.slice(was.length)).toEqual([
			{ name: 'team_folder_id', type: 'TEXT', notnull: 0, dflt_value: null }
		]);
	});

	it('leaves every existing deck, folder and version as it was, with the new column null', () => {
		const decks = db.prepare('SELECT * FROM decks ORDER BY id').all();
		expect(decks).toEqual(rows.decks.map((row) => ({ ...row, team_folder_id: null })));
		expect(db.prepare('SELECT * FROM deck_folders').all()).toEqual(rows.folders);
		expect(db.prepare('SELECT * FROM deck_versions').all()).toEqual(rows.versions);
	});

	it('does not rebuild a table: nothing is dropped, renamed or has its keys switched off', () => {
		const sql = readFileSync(new URL(files[target] ?? '', MIGRATIONS), 'utf8');
		expect(sql).not.toMatch(/DROP TABLE|RENAME|PRAGMA/i);
		expect(sql.match(/ALTER TABLE/g)).toHaveLength(1);
	});

	it('carries the indexes the Teams pages are built on', () => {
		expect(indexes(db, 'teams')).toEqual(expect.arrayContaining(['teams_code_idx']));
		expect(indexes(db, 'team_members')).toEqual(
			expect.arrayContaining(['team_members_roster_idx', 'team_members_user_idx'])
		);
		expect(indexes(db, 'team_invites')).toEqual(expect.arrayContaining(['team_invites_team_idx']));
		expect(indexes(db, 'team_folders')).toEqual(expect.arrayContaining(['team_folders_team_idx']));
		expect(indexes(db, 'decks')).toEqual(expect.arrayContaining(['decks_team_folder_idx']));
	});

	describe('what deleting things does', () => {
		// Its own database: this group's setup runs when the file is collected, before any test, and its
		// writes would otherwise be in the data the checks above compare against.
		const sqlite = before();
		apply(sqlite, files[target] ?? '');
		sqlite.exec(`
			INSERT INTO teams (id, code, name) VALUES ('t1', 'aaaaaaaaaa', 'Night Shift'), ('t2', 'bbbbbbbbbb', 'Night Shift');
			INSERT INTO team_members (team_id, user_id, role) VALUES ('t1', 'ana', 'owner'), ('t1', 'bo', 'viewer');
			INSERT INTO team_folders (id, team_id, name, created_by) VALUES ('tf1', 't1', 'Lists', 'ana'), ('tf2', 't1', 'Drafts', 'bo');
			INSERT INTO team_invites (code, team_id, role, created_by, expires_at) VALUES ('cccccccccc', 't1', 'viewer', 'ana', 9999999999999);
			UPDATE decks SET team_folder_id = 'tf1', folder_id = NULL WHERE id = 'd1';
			UPDATE decks SET team_folder_id = 'tf2' WHERE id = 'd3';
		`);

		it('lets two Teams share a name, but not a code', () => {
			expect(count(sqlite, 'teams', "name = 'Night Shift'")).toBe(2);
			expect(() =>
				sqlite.exec(`INSERT INTO teams (id, code, name) VALUES ('t3', 'aaaaaaaaaa', 'Other')`)
			).toThrow(/UNIQUE/);
		});

		it('defaults a Team Folder to the narrower audience', () => {
			expect(value(sqlite, `SELECT audience FROM team_folders WHERE id = 'tf1'`)).toBe(
				'competitors'
			);
		});

		it('keeps a Team Folder when its creator’s account is deleted, and just forgets who', () => {
			sqlite.exec(`DELETE FROM user WHERE id = 'bo'`);
			expect(value(sqlite, `SELECT created_by FROM team_folders WHERE id = 'tf2'`)).toBeNull();
			expect(count(sqlite, 'team_folders', "id = 'tf2'")).toBe(1);
			// The account's own decks go with it, as before; a Member row goes too.
			expect(count(sqlite, 'decks', "id = 'd3'")).toBe(0);
			expect(count(sqlite, 'team_members', "user_id = 'bo'")).toBe(0);
		});

		it('keeps an Invite when who made it is deleted, as a record', () => {
			sqlite.exec(`INSERT INTO user (id, name, email) VALUES ('cy', 'Cy', 'cy@example.com')`);
			sqlite.exec(
				`INSERT INTO team_invites (code, team_id, role, created_by, expires_at) VALUES ('dddddddddd', 't1', 'viewer', 'cy', 9999999999999)`
			);
			sqlite.exec(`DELETE FROM user WHERE id = 'cy'`);
			expect(
				value(sqlite, `SELECT created_by FROM team_invites WHERE code = 'dddddddddd'`)
			).toBeNull();
		});

		it('returns a deck unfiled, and never deletes it, when its Team Folder is deleted', () => {
			sqlite.exec(`DELETE FROM team_folders WHERE id = 'tf1'`);
			expect(value(sqlite, `SELECT team_folder_id FROM decks WHERE id = 'd1'`)).toBeNull();
			expect(count(sqlite, 'decks', "id = 'd1'")).toBe(1);
		});

		it('takes a Team’s folders, members and Invites with it, and no deck', () => {
			sqlite.exec(
				`UPDATE decks SET team_folder_id = (SELECT id FROM team_folders WHERE team_id = 't1' LIMIT 1) WHERE id = 'd2'`
			);
			const decksBefore = count(sqlite, 'decks');
			sqlite.exec(`DELETE FROM teams WHERE id = 't1'`);
			for (const table of ['team_members', 'team_folders', 'team_invites']) {
				expect(count(sqlite, table, "team_id = 't1'")).toBe(0);
			}
			expect(count(sqlite, 'decks')).toBe(decksBefore);
			expect(value(sqlite, `SELECT team_folder_id FROM decks WHERE id = 'd2'`)).toBeNull();
		});

		it('stores a role and an audience as plain text, the sets being the application’s', () => {
			// The enum is the application's (`#lib/teams/roles.ts`), not the database's: no CHECK, because
			// adding one later means Drizzle rebuilds the table. This pins that it stays a text column.
			expect(columns(sqlite, 'team_members').find((c) => c.name === 'role')).toMatchObject({
				type: 'TEXT',
				notnull: 1
			});
		});
	});
});
