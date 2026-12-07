/**
 * Melee Links against a real SQLite built from the repo's migrations, foreign keys on. A link is self-declared,
 * so the tests are about the three things the database does hold: one holder per name, a cap per account, and
 * who a Team's tournament views are allowed to see.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { DISPUTE_CAP, MELEE_LINK_CAP } from '#lib/melee/links.js';
import {
	claimMeleeLink,
	countEventsFor,
	holderOf,
	disputeMeleeLink,
	linkedUsernamesForTeam,
	listMeleeLinks,
	removeMeleeLink
} from './melee-links.js';
import { createTestDb } from './test-db.js';
import { seedEvent } from './test-seed.js';

type AppDb = Parameters<typeof listMeleeLinks>[0];
let db: AppDb;
let sqlite: ReturnType<typeof createTestDb>['sqlite'];
/** Runs just before the next statement whose SQL matches: a request landing in the gap. */
let interleave: { match: RegExp; run: () => void } | null = null;

beforeEach(() => {
	interleave = null;
	const test = createTestDb({
		onQuery: (sql) => {
			if (interleave?.match.test(sql)) {
				const { run } = interleave;
				interleave = null;
				run();
			}
		}
	});
	test.sqlite.exec('PRAGMA foreign_keys = ON');
	db = test.db as unknown as AppDb;
	sqlite = test.sqlite;
	for (const id of ['ana', 'bo', 'cy', 'dd', 'ow', 'co', 'vi']) {
		sqlite.exec(
			`INSERT INTO user (id, name, email, username) VALUES ('${id}', '${id}', '${id}@example.test', '${id}_name')`
		);
	}
});

const holder = (key: string) =>
	(
		sqlite.prepare(`SELECT user_id u FROM melee_links WHERE username = ?`).get(key) as
			{ u: string } | undefined
	)?.u;
const linkRows = (userId: string) =>
	(
		sqlite.prepare(`SELECT count(*) n FROM melee_links WHERE user_id = ?`).get(userId) as {
			n: number;
		}
	).n;
const reason = (result: { ok: boolean } & Record<string, unknown>) =>
	result.ok ? 'ok' : (result.reason as string);

describe('claimMeleeLink', () => {
	it('links a name, keeping what was typed and the lowercase key', async () => {
		const result = await claimMeleeLink(db, 'ana', '  Kapi ');
		expect(result).toMatchObject({ ok: true, name: 'Kapi', events: 0 });
		expect(
			sqlite.prepare(`SELECT username, display_username d FROM melee_links`).get()
		).toMatchObject({ username: 'kapi', d: 'Kapi' });
	});

	it('gives a name one holder, whatever the case: the first claim wins', async () => {
		await claimMeleeLink(db, 'ana', 'Kapi');
		expect(reason(await claimMeleeLink(db, 'bo', 'KAPI'))).toBe('taken');
		expect(holder('kapi')).toBe('ana');
	});

	it('is a quiet success to claim a name you already hold, and adds no second row', async () => {
		await claimMeleeLink(db, 'ana', 'Kapi');
		expect((await claimMeleeLink(db, 'ana', 'kapi')).ok).toBe(true);
		expect(linkRows('ana')).toBe(1);
	});

	it('lets exactly one of two simultaneous claims of the same name win', async () => {
		const [a, b] = await Promise.all([
			claimMeleeLink(db, 'ana', 'Race'),
			claimMeleeLink(db, 'bo', 'race')
		]);
		expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
		expect(sqlite.prepare(`SELECT count(*) n FROM melee_links`).get()).toMatchObject({ n: 1 });
	});

	it('refuses an empty name, the placeholder and a control character', async () => {
		for (const bad of ['', '   ', '__placeholder__', 'a\nb', undefined]) {
			expect(reason(await claimMeleeLink(db, 'ana', bad))).toBe('invalid');
		}
		expect(linkRows('ana')).toBe(0);
	});

	it('holds an account to the cap', async () => {
		for (let i = 0; i < MELEE_LINK_CAP; i += 1) {
			expect((await claimMeleeLink(db, 'ana', `name${i}`)).ok).toBe(true);
		}
		expect(reason(await claimMeleeLink(db, 'ana', 'one-too-many'))).toBe('cap');
		expect(linkRows('ana')).toBe(MELEE_LINK_CAP);
	});

	it('holds the cap when a second claim lands between the check and the insert', async () => {
		for (let i = 0; i < MELEE_LINK_CAP - 1; i += 1) await claimMeleeLink(db, 'ana', `name${i}`);
		interleave = {
			match: /insert into "melee_links"/i,
			run: () =>
				sqlite.exec(
					`INSERT INTO melee_links (username, display_username, user_id) VALUES ('sneak', 'sneak', 'ana')`
				)
		};
		expect(reason(await claimMeleeLink(db, 'ana', 'late'))).toBe('cap');
		expect(linkRows('ana')).toBe(MELEE_LINK_CAP);
		expect(holder('late')).toBeUndefined();
	});

	it('counts the events we hold under the name, whatever the case it was ingested in', async () => {
		seedEvent(sqlite, {
			id: 1,
			name: 'E1',
			startsAt: '2026-11-01T00:00:00Z',
			players: [{ id: 10, name: 'x', rank: 1, wins: 1, losses: 0 }]
		});
		seedEvent(sqlite, {
			id: 2,
			name: 'E2',
			startsAt: '2026-11-08T00:00:00Z',
			players: [{ id: 20, name: 'x', rank: 1, wins: 1, losses: 0 }]
		});
		// Per-event ids, one person: the same username under both, in different case.
		sqlite.exec(`UPDATE players SET username = 'Kapi' WHERE id = 10`);
		sqlite.exec(`UPDATE players SET username = 'KAPI' WHERE id = 20`);
		expect(await countEventsFor(db, 'kapi')).toBe(2);
		expect(await claimMeleeLink(db, 'ana', 'kApI')).toMatchObject({ ok: true, events: 2 });
		expect(await countEventsFor(db, 'someone-else')).toBe(0);
	});

	it('is refused by the database itself if a key is not lowercase', () => {
		expect(() =>
			sqlite.exec(
				`INSERT INTO melee_links (username, display_username, user_id) VALUES ('Kapi', 'Kapi', 'ana')`
			)
		).toThrow();
	});
});

describe('removeMeleeLink', () => {
	it('frees the name at once for anyone to claim', async () => {
		await claimMeleeLink(db, 'ana', 'Kapi');
		expect((await removeMeleeLink(db, 'ana', 'KAPI')).ok).toBe(true);
		expect((await claimMeleeLink(db, 'bo', 'Kapi')).ok).toBe(true);
		expect(holder('kapi')).toBe('bo');
	});

	it('does not remove someone else’s', async () => {
		await claimMeleeLink(db, 'ana', 'Kapi');
		expect(reason(await removeMeleeLink(db, 'bo', 'Kapi'))).toBe('not-found');
		expect(holder('kapi')).toBe('ana');
	});

	it('frees every name when the account is deleted', async () => {
		await claimMeleeLink(db, 'ana', 'Kapi');
		await claimMeleeLink(db, 'ana', 'Kapi2');
		sqlite.exec(`DELETE FROM user WHERE id = 'ana'`);
		expect(sqlite.prepare(`SELECT count(*) n FROM melee_links`).get()).toMatchObject({ n: 0 });
	});
});

describe('disputeMeleeLink', () => {
	beforeEach(async () => {
		await claimMeleeLink(db, 'ana', 'Kapi');
	});
	const reports = () =>
		sqlite
			.prepare(`SELECT username, reported_by r, note, resolved_at FROM melee_link_disputes`)
			.all();
	const disputedAt = () =>
		(
			sqlite.prepare(`SELECT disputed_at d FROM melee_links WHERE username = 'kapi'`).get() as {
				d: number | null;
			}
		).d;

	it('records a report with the reporter and a trimmed note, and marks the link, which stays with its holder', async () => {
		const result = await disputeMeleeLink(db, 'bo', 'KAPI', '  that is me, I renamed  ');
		expect(result).toMatchObject({ ok: true, duplicate: false });
		expect(reports()).toEqual([
			{ username: 'kapi', r: 'bo', note: 'that is me, I renamed', resolved_at: null }
		]);
		expect(disputedAt()).not.toBeNull();
		expect(holder('kapi')).toBe('ana');
	});

	it('is a quiet success to report again while your report is open, and adds no second one', async () => {
		await disputeMeleeLink(db, 'bo', 'kapi', null);
		expect(await disputeMeleeLink(db, 'bo', 'kapi', 'again')).toMatchObject({
			ok: true,
			duplicate: true
		});
		expect(reports()).toHaveLength(1);
	});

	it('refuses disputing your own name, or one nobody holds', async () => {
		expect(reason(await disputeMeleeLink(db, 'ana', 'kapi', null))).toBe('own');
		expect(reason(await disputeMeleeLink(db, 'bo', 'nobody', null))).toBe('not-found');
		expect(reports()).toEqual([]);
		expect(disputedAt()).toBeNull();
	});

	it('limits one account to a few open reports', async () => {
		for (let i = 0; i < DISPUTE_CAP; i += 1) {
			await claimMeleeLink(db, 'cy', `held${i}`);
			expect((await disputeMeleeLink(db, 'bo', `held${i}`, null)).ok).toBe(true);
		}
		await claimMeleeLink(db, 'dd', 'one-more');
		expect(reason(await disputeMeleeLink(db, 'bo', 'one-more', null))).toBe('dispute-cap');
	});

	it('keeps the report when the reporter’s account is deleted', async () => {
		await disputeMeleeLink(db, 'bo', 'kapi', 'mine');
		sqlite.exec(`DELETE FROM user WHERE id = 'bo'`);
		expect(reports()).toEqual([{ username: 'kapi', r: null, note: 'mine', resolved_at: null }]);
	});
});

describe('holderOf', () => {
	it('names the holder for the operator, and nothing for a free name', async () => {
		await claimMeleeLink(db, 'ana', 'Kapi');
		expect(await holderOf(db, 'kapi')).toBe('ana_name');
		expect(await holderOf(db, 'free')).toBeNull();
	});
});

describe('listMeleeLinks', () => {
	it('lists your names oldest first with events, and whether one is disputed', async () => {
		await claimMeleeLink(db, 'ana', 'Old');
		await claimMeleeLink(db, 'ana', 'New');
		sqlite.exec(`UPDATE melee_links SET claimed_at = 1 WHERE username = 'old'`);
		await disputeMeleeLink(db, 'bo', 'new', null);
		const links = await listMeleeLinks(db, 'ana');
		expect(links.map((l) => [l.name, l.disputed, l.events])).toEqual([
			['Old', false, 0],
			['New', true, 0]
		]);
		expect(await listMeleeLinks(db, 'bo')).toEqual([]);
	});
});

describe('linkedUsernamesForTeam', () => {
	beforeEach(async () => {
		sqlite.exec(`
			INSERT INTO teams (id, code, name) VALUES ('t1', 'k7m2qx9v4t', 'Night Shift'), ('t2', 'zzzzzzzzzz', 'Other');
			INSERT INTO team_members (team_id, user_id, role) VALUES
				('t1', 'ow', 'owner'), ('t1', 'co', 'competitor'), ('t1', 'vi', 'viewer'), ('t2', 'bo', 'owner');
		`);
		for (const [user, name] of [
			['ow', 'Owner1'],
			['co', 'Comp1'],
			['vi', 'Viewer1'],
			['bo', 'Elsewhere1'],
			['cy', 'Stranger1']
		] as const) {
			await claimMeleeLink(db, user, name);
		}
	});

	it('is the Owners’ and Competitors’ names, and not a Viewer’s, an outsider’s, or another Team’s', async () => {
		expect(await linkedUsernamesForTeam(db, 't1')).toEqual(['comp1', 'owner1']);
	});

	it('drops someone when they are demoted to Viewer or leave', async () => {
		sqlite.exec(`UPDATE team_members SET role = 'viewer' WHERE user_id = 'co'`);
		expect(await linkedUsernamesForTeam(db, 't1')).toEqual(['owner1']);
		sqlite.exec(`DELETE FROM team_members WHERE user_id = 'ow'`);
		expect(await linkedUsernamesForTeam(db, 't1')).toEqual([]);
	});

	it('includes every name an account holds, so a rename keeps its history', async () => {
		await claimMeleeLink(db, 'co', 'Comp1-oldname');
		expect(await linkedUsernamesForTeam(db, 't1')).toEqual(['comp1', 'comp1-oldname', 'owner1']);
	});
});
