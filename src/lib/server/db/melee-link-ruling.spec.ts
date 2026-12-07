import { beforeEach, describe, expect, it } from 'vitest';
import { rulingSql } from './melee-link-ruling.js';
import { createTestDb } from './test-db.js';

let sqlite: ReturnType<typeof createTestDb>['sqlite'];

beforeEach(() => {
	sqlite = createTestDb().sqlite;
	sqlite.exec('PRAGMA foreign_keys = ON');
	sqlite.exec(`
		INSERT INTO user (id, name, email) VALUES ('ana', 'ana', 'a@x.test'), ('bo', 'bo', 'b@x.test');
		INSERT INTO melee_links (username, display_username, user_id, disputed_at) VALUES ('kapi', 'Kapi', 'ana', 5), ('other', 'Other', 'ana', NULL);
		INSERT INTO melee_link_disputes (id, username, reported_by) VALUES ('r1', 'kapi', 'bo'), ('r2', 'kapi', 'bo'), ('r3', 'other', 'bo');
	`);
});

const link = (key: string) =>
	sqlite.prepare(`SELECT user_id u, disputed_at d FROM melee_links WHERE username = ?`).get(key) as
		{ u: string; d: number | null } | undefined;
const open = (key: string) =>
	(
		sqlite
			.prepare(
				`SELECT count(*) n FROM melee_link_disputes WHERE username = ? AND resolved_at IS NULL`
			)
			.get(key) as { n: number }
	).n;

describe('rulingSql', () => {
	it('dismiss: the holder keeps it, the mark clears, the reports are resolved', () => {
		sqlite.exec(rulingSql({ action: 'dismiss', key: 'kapi' }, 100));
		expect(link('kapi')).toEqual({ u: 'ana', d: null });
		expect(open('kapi')).toBe(0);
	});

	it('release: the name is free and the reports are resolved', () => {
		sqlite.exec(rulingSql({ action: 'release', key: 'kapi' }, 100));
		expect(link('kapi')).toBeUndefined();
		expect(open('kapi')).toBe(0);
	});

	it('give: the name moves to the other account, unmarked', () => {
		sqlite.exec(rulingSql({ action: 'give', key: 'kapi', toUserId: 'bo' }, 100));
		expect(link('kapi')).toEqual({ u: 'bo', d: null });
		expect(open('kapi')).toBe(0);
	});

	it('touches only the name ruled on', () => {
		sqlite.exec(rulingSql({ action: 'release', key: 'kapi' }, 100));
		expect(link('other')).toEqual({ u: 'ana', d: null });
		expect(open('other')).toBe(1);
	});

	it('keeps the report as the record after a ruling', () => {
		sqlite.exec(rulingSql({ action: 'release', key: 'kapi' }, 100));
		expect(sqlite.prepare(`SELECT count(*) n FROM melee_link_disputes`).get()).toEqual({ n: 3 });
	});

	it('cannot be turned into other SQL by a name', () => {
		sqlite.exec(rulingSql({ action: 'release', key: `x'; DROP TABLE melee_links; --` }, 100));
		expect(link('kapi')).toBeDefined();
	});
});
