/**
 * Migration `0018_*`: a generated `players.username_key` (`lower(username)`), the index that makes a Melee Link a join
 * rather than a scan, and an index on a player's standings. Production meets it on top of every earlier table,
 * holding real tournament history, none of which it may touch or need rewriting.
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
const target = files.findIndex((name) => name.startsWith('0018_'));
const plan = (sqlite: DatabaseSync, sql: string) =>
	sqlite
		.prepare(`EXPLAIN QUERY PLAN ${sql}`)
		.all()
		.map((row) => String(row.detail))
		.join('\n');

describe('the team tournament lookups migration', () => {
	const sqlite = new DatabaseSync(':memory:');
	sqlite.exec('PRAGMA foreign_keys = ON');
	for (const file of files.slice(0, target)) apply(sqlite, file);
	sqlite.exec(`
		INSERT INTO tournaments (id, name, kind, starts_at, organizer_id, organizer_name, format, format_id, player_count)
			VALUES (1, 'E1', 'Other', 1000, 1, 'Org', 'Constructed', 'f', 3);
		INSERT INTO players (id, display_name, username) VALUES (10, 'A', 'Kapi'), (11, 'B', 'ÉCOLE'), (12, 'C', NULL);
		INSERT INTO standings (tournament_id, player_id, rank, points, match_wins, match_losses, match_draws, game_wins, game_losses, game_draws)
			VALUES (1, 10, 1, 3, 1, 0, 0, 2, 0, 0);
	`);
	const before = sqlite.prepare('SELECT id, display_name, username FROM players ORDER BY id').all();
	apply(sqlite, files[target] ?? '');

	it('is the migration after the melee links one', () => {
		expect(target).toBeGreaterThan(0);
		expect(files[target - 1]).toMatch(/^0017_/);
	});

	it('gives every existing player a key with nothing backfilled, folding ASCII only as SQLite does', () => {
		expect(sqlite.prepare('SELECT id, username_key k FROM players ORDER BY id').all()).toEqual([
			{ id: 10, k: 'kapi' },
			{ id: 11, k: 'École' },
			{ id: 12, k: null }
		]);
	});

	it('leaves the existing rows as they were', () => {
		expect(
			sqlite.prepare('SELECT id, display_name, username FROM players ORDER BY id').all()
		).toEqual(before);
	});

	it('writes no data and rebuilds no table', () => {
		const sql = readFileSync(new URL(files[target] ?? '', MIGRATIONS), 'utf8');
		expect(sql).not.toMatch(/DROP TABLE|RENAME|PRAGMA|UPDATE |INSERT /i);
		expect(sql.match(/ALTER TABLE/g)).toHaveLength(1);
	});

	it('follows a new or renamed player without anything writing the key', () => {
		sqlite.exec(`INSERT INTO players (id, display_name, username) VALUES (20, 'N', 'NewName')`);
		sqlite.exec(`UPDATE players SET username = 'Renamed' WHERE id = 20`);
		expect(sqlite.prepare('SELECT username_key k FROM players WHERE id = 20').get()).toEqual({
			k: 'renamed'
		});
		expect(() => sqlite.exec(`UPDATE players SET username_key = 'x' WHERE id = 20`)).toThrow(
			/generated/i
		);
		sqlite.exec(`DELETE FROM players WHERE id = 20`);
	});

	it('serves a lookup by key from its index (the join is read in team-tournaments.spec.ts)', () => {
		const used = plan(sqlite, `SELECT id FROM players WHERE username_key = 'kapi'`);
		expect(used).toContain('SEARCH');
		expect(used).toContain('players_username_key_idx');
	});

	it('indexes a player’s standings, which the primary key (event first) cannot serve', () => {
		expect(plan(sqlite, `SELECT rank FROM standings WHERE player_id = 10`)).toContain(
			'standings_player_idx'
		);
	});

	it('drops the expression index it replaces', () => {
		const names = sqlite
			.prepare(`SELECT name FROM pragma_index_list('players')`)
			.all()
			.map((row) => String(row.name));
		expect(names).toContain('players_username_key_idx');
		expect(names).not.toContain('players_username_lower_idx');
	});
});
