/**
 * Melee Links arrive in one migration (`0017_*`): two tables and an index on `players`. Production meets it the
 * way this test does, on top of every earlier table holding real users and tournament history, none of which it
 * may touch. Foreign keys are ON, as D1 has them.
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
const target = files.findIndex((name) => name.startsWith('0017_'));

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

describe('the melee links migration', () => {
	const sqlite = new DatabaseSync(':memory:');
	sqlite.exec('PRAGMA foreign_keys = ON');
	for (const file of files.slice(0, target)) apply(sqlite, file);
	sqlite.exec(`
		INSERT INTO user (id, name, email) VALUES ('ana', 'Ana', 'ana@example.com');
		INSERT INTO tournaments (id, name, kind, starts_at, organizer_id, organizer_name, format, format_id, player_count)
			VALUES (1, 'E1', 'Other', 1000, 1, 'Org', 'Constructed', 'f', 2);
		INSERT INTO players (id, display_name, username) VALUES (10, 'Kapi', 'Kapi'), (11, 'Unclaimed', NULL);
		INSERT INTO standings (tournament_id, player_id, rank, points, match_wins, match_losses, match_draws, game_wins, game_losses, game_draws)
			VALUES (1, 10, 1, 3, 1, 0, 0, 2, 0, 0);
	`);
	const existing = tables(sqlite);
	const was = new Map(existing.map((table) => [table, columns(sqlite, table)]));
	const players = sqlite.prepare('SELECT * FROM players ORDER BY id').all();
	apply(sqlite, files[target] ?? '');

	it('is the migration after the Teams one', () => {
		expect(target).toBeGreaterThan(0);
		expect(files[target - 1]).toMatch(/^0016_/);
	});

	it('adds two tables and changes no existing one', () => {
		const now = tables(sqlite);
		expect(now.filter((name) => !existing.includes(name))).toEqual([
			'melee_link_disputes',
			'melee_links'
		]);
		for (const [table, columnsWas] of was) expect(columns(sqlite, table)).toEqual(columnsWas);
		expect(sqlite.prepare('SELECT * FROM players ORDER BY id').all()).toEqual(players);
	});

	it('does not rebuild a table', () => {
		const sql = readFileSync(new URL(files[target] ?? '', MIGRATIONS), 'utf8');
		expect(sql).not.toMatch(/DROP TABLE|RENAME|PRAGMA|ALTER TABLE/i);
	});

	it('indexes players on lower(username), and the match uses it', () => {
		const plan = sqlite
			.prepare(`EXPLAIN QUERY PLAN SELECT id FROM players WHERE lower(username) = 'kapi'`)
			.all()
			.map((row) => String(row.detail))
			.join(' ');
		expect(plan).toContain('players_username_lower_idx');
		expect(sqlite.prepare(`SELECT id FROM players WHERE lower(username) = 'kapi'`).all()).toEqual([
			{ id: 10 }
		]);
	});

	it('keys a link on its lowercased username: one holder, and the database refuses a mixed-case key', () => {
		sqlite.exec(
			`INSERT INTO melee_links (username, display_username, user_id) VALUES ('kapi', 'Kapi', 'ana')`
		);
		expect(() =>
			sqlite.exec(
				`INSERT INTO melee_links (username, display_username, user_id) VALUES ('kapi', 'KAPI', 'ana')`
			)
		).toThrow(/UNIQUE|PRIMARY/i);
		expect(() =>
			sqlite.exec(
				`INSERT INTO melee_links (username, display_username, user_id) VALUES ('Mixed', 'Mixed', 'ana')`
			)
		).toThrow(/CHECK/i);
	});

	it('releases a link with its account, and keeps a report when the reporter goes', () => {
		sqlite.exec(`INSERT INTO user (id, name, email) VALUES ('bo', 'Bo', 'bo@example.com')`);
		sqlite.exec(
			`INSERT INTO melee_link_disputes (id, username, reported_by, note) VALUES ('r1', 'kapi', 'bo', 'mine')`
		);
		sqlite.exec(`DELETE FROM user WHERE id = 'bo'`);
		expect(sqlite.prepare(`SELECT reported_by r FROM melee_link_disputes`).get()).toEqual({
			r: null
		});
		sqlite.exec(`DELETE FROM user WHERE id = 'ana'`);
		expect(sqlite.prepare(`SELECT count(*) n FROM melee_links`).get()).toEqual({ n: 0 });
	});
});
