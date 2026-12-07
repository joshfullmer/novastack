/**
 * Migration `0019_*`: one nullable-free column on `tournaments`, `results_only`, defaulting to 0. Production meets it
 * holding every ingested event, none of which may change or be rewritten: each is, correctly, an event with decks.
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
const target = files.findIndex((name) => name.startsWith('0019_'));
const columns = (sqlite: DatabaseSync, table: string) =>
	sqlite
		.prepare(`SELECT name, type, "notnull", dflt_value FROM pragma_table_info('${table}')`)
		.all()
		.map((row) => ({ ...row }));

describe('the results-only migration', () => {
	const sqlite = new DatabaseSync(':memory:');
	sqlite.exec('PRAGMA foreign_keys = ON');
	for (const file of files.slice(0, target)) apply(sqlite, file);
	sqlite.exec(`
		INSERT INTO tournaments (id, name, kind, starts_at, organizer_id, organizer_name, format, format_id, player_count)
			VALUES (1, 'E1', 'Showdown', 1000, 1, 'Org', 'Constructed', 'f', 12), (2, 'E2', 'Other', 2000, 1, 'Org', 'Constructed', 'f', 8);
		INSERT INTO players (id, display_name, username) VALUES (10, 'A', 'a');
		INSERT INTO standings (tournament_id, player_id, rank, points, match_wins, match_losses, match_draws, game_wins, game_losses, game_draws)
			VALUES (1, 10, 1, 3, 1, 0, 0, 2, 0, 0);
	`);
	const was = columns(sqlite, 'tournaments');
	const before = sqlite.prepare('SELECT * FROM tournaments ORDER BY id').all();
	apply(sqlite, files[target] ?? '');

	it('is the migration after the team tournament lookups', () => {
		expect(target).toBeGreaterThan(0);
		expect(files[target - 1]).toMatch(/^0018_/);
	});

	it('indexes events by the mark and their date, for the list and every statistic', () => {
		const used = sqlite
			.prepare(
				'EXPLAIN QUERY PLAN SELECT id FROM tournaments WHERE results_only = 0 AND starts_at > 0'
			)
			.all()
			.map((row) => String(row.detail))
			.join(' ');
		expect(used).toContain('tournaments_results_only_idx');
	});

	it('adds one column, not null, defaulting to 0, and changes no other', () => {
		const now = columns(sqlite, 'tournaments');
		expect(now.slice(0, was.length)).toEqual(was);
		expect(now.slice(was.length)).toEqual([
			{ name: 'results_only', type: 'INTEGER', notnull: 1, dflt_value: 'false' }
		]);
	});

	it('leaves every existing event an event with decks, and its other columns untouched', () => {
		const after = sqlite.prepare('SELECT * FROM tournaments ORDER BY id').all();
		expect(after).toEqual(before.map((row) => ({ ...row, results_only: 0 })));
		expect(sqlite.prepare('SELECT count(*) n FROM standings').get()).toEqual({ n: 1 });
	});

	it('is one ALTER and nothing rebuilt or rewritten', () => {
		const sql = readFileSync(new URL(files[target] ?? '', MIGRATIONS), 'utf8');
		expect(sql.match(/ALTER TABLE/g)).toHaveLength(1);
		expect(sql.match(/CREATE INDEX/g)).toHaveLength(1);
		expect(sql).not.toMatch(/DROP|RENAME|PRAGMA|UPDATE |INSERT /i);
	});

	it('stores a new event unmarked unless told, and a marked one as 1', () => {
		sqlite.exec(
			`INSERT INTO tournaments (id, name, kind, starts_at, organizer_id, organizer_name, format, format_id, player_count) VALUES (3, 'E3', 'Other', 1, 1, 'O', 'C', 'f', 8)`
		);
		sqlite.exec(
			`INSERT INTO tournaments (id, name, kind, starts_at, organizer_id, organizer_name, format, format_id, player_count, results_only) VALUES (4, 'E4', 'Other', 1, 1, 'O', 'C', 'f', 8, 1)`
		);
		expect(
			sqlite.prepare('SELECT id, results_only r FROM tournaments WHERE id >= 3 ORDER BY id').all()
		).toEqual([
			{ id: 3, r: 0 },
			{ id: 4, r: 1 }
		]);
	});
});
