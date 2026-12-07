/**
 * The leak audit, data layer: every query that lists or resolves a deck, against a real SQLite built
 * from the repo's migrations, with a Team deck stored `public` in the room. The route-level half is
 * `src/routes/d/[code]/page.server.spec.ts`.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { duplicateDeck, getDeckByRef, listPublicDecks } from './decks.js';
import { listDecksInFolder } from './folders.js';
import { decks } from './schema.js';
import { deckReadAccessFor, getDeckFiling, getDeckTeamInfo } from './team-access.js';
import { createTestDb } from './test-db.js';
import { seedTeamWorld, WORLD } from './team-world.js';

type AppDb = Parameters<typeof getDeckByRef>[0];
let db: AppDb;
let sqlite: ReturnType<typeof createTestDb>['sqlite'];

beforeEach(() => {
	const test = createTestDb();
	db = test.db as unknown as AppDb;
	sqlite = test.sqlite;
	seedTeamWorld(sqlite);
});

const deck = async (ref: string) => {
	const row = await getDeckByRef(db, ref);
	if (!row) throw new Error(`no deck ${ref}`);
	return row;
};

describe('getDeckFiling', () => {
	it('is null for a deck that is not in a Team Folder', async () => {
		expect(await getDeckFiling(db, await deck(WORLD.plainPublic.code), WORLD.ana)).toBeNull();
	});

	it('gives the folder’s audience and the reader’s Role on that Team', async () => {
		const d = await deck(WORLD.filedClosed.code);
		expect(await getDeckFiling(db, d, WORLD.ow)).toEqual({
			audience: 'competitors',
			role: 'owner'
		});
		expect(await getDeckFiling(db, d, WORLD.vi)).toEqual({
			audience: 'competitors',
			role: 'viewer'
		});
		expect(await getDeckFiling(db, d, WORLD.cy)).toEqual({ audience: 'competitors', role: null });
		expect(await getDeckFiling(db, d, null)).toEqual({ audience: 'competitors', role: null });
	});

	it('re-reads the Role each time, so a demotion or a removal takes effect at once', async () => {
		const d = await deck(WORLD.filedPublic.code);
		expect((await getDeckFiling(db, d, WORLD.bo))?.role).toBe('competitor');
		sqlite.exec(`UPDATE team_members SET role = 'viewer' WHERE user_id = 'bo'`);
		expect((await getDeckFiling(db, d, WORLD.bo))?.role).toBe('viewer');
		sqlite.exec(`DELETE FROM team_members WHERE user_id = 'bo'`);
		expect((await getDeckFiling(db, d, WORLD.bo))?.role).toBeNull();
	});
});

describe('deckReadAccessFor', () => {
	const ok = { ok: true };
	const hidden = { ok: false, status: 404 };

	it('shows a deck in an `everyone` folder to every Member and no one else', async () => {
		const d = await deck(WORLD.filedPublic.code);
		for (const reader of [WORLD.ow, WORLD.ana, WORLD.bo, WORLD.vi]) {
			expect(await deckReadAccessFor(db, d, reader)).toEqual(ok);
		}
		expect(await deckReadAccessFor(db, d, WORLD.cy)).toEqual(hidden);
		expect(await deckReadAccessFor(db, d, null)).toEqual(hidden);
	});

	it('shows a deck in a `competitors` folder to Owners, Competitors and its creator, not a Viewer', async () => {
		const d = await deck(WORLD.filedClosed.code);
		for (const reader of [WORLD.ow, WORLD.ana, WORLD.bo]) {
			expect(await deckReadAccessFor(db, d, reader)).toEqual(ok);
		}
		expect(await deckReadAccessFor(db, d, WORLD.vi)).toEqual(hidden);
		expect(await deckReadAccessFor(db, d, WORLD.cy)).toEqual(hidden);
	});

	it('still shows a filed deck to its creator after they stop being a Member', async () => {
		sqlite.exec(`DELETE FROM team_members WHERE user_id = 'ana'`);
		expect(await deckReadAccessFor(db, await deck(WORLD.filedClosed.code), WORLD.ana)).toEqual(ok);
	});

	it('shows a deck back to everyone the moment it is taken out, as whatever it was stored as', async () => {
		sqlite.exec(`UPDATE decks SET team_folder_id = NULL WHERE id = 'd-filed-public'`);
		expect(await deckReadAccessFor(db, await deck(WORLD.filedPublic.code), WORLD.cy)).toEqual(ok);
		sqlite.exec(`UPDATE decks SET team_folder_id = NULL WHERE id = 'd-filed-closed'`);
		expect(await deckReadAccessFor(db, await deck(WORLD.filedClosed.code), WORLD.cy)).toEqual({
			ok: false,
			status: 403
		});
	});

	it('leaves the rule for an unfiled deck as it was', async () => {
		expect(await deckReadAccessFor(db, await deck(WORLD.plainPublic.code), WORLD.cy)).toEqual(ok);
		expect(await deckReadAccessFor(db, await deck(WORLD.plainPrivate.code), WORLD.cy)).toEqual({
			ok: false,
			status: 403
		});
		expect(await deckReadAccessFor(db, await deck(WORLD.plainPrivate.code), WORLD.ana)).toEqual(ok);
	});
});

describe('every list a stranger can reach', () => {
	it('Explore lists the plain public deck and not the public deck in a Team Folder', async () => {
		const names = (await listPublicDecks(db, { viewerId: null })).map((row) => row.deck.name);
		expect(names).toEqual(['Plain public']);
	});

	it('Explore stays free of Team decks when filtered to their creator', async () => {
		const names = (await listPublicDecks(db, { ownerId: WORLD.ana, viewerId: WORLD.cy })).map(
			(row) => row.deck.name
		);
		expect(names).toEqual(['Plain public']);
	});

	it('Explore stays free of Team decks even for a Member of the Team', async () => {
		const names = (await listPublicDecks(db, { viewerId: WORLD.bo })).map((row) => row.deck.name);
		expect(names).not.toContain('Filed public');
	});

	it('a shared personal folder lists no Team deck, even one a bad write left pointing at it', async () => {
		sqlite.exec(`
			INSERT INTO deck_folders (id, owner_id, name, visibility) VALUES ('pf', 'ana', 'Personal', 'shared');
			UPDATE decks SET folder_id = 'pf' WHERE id IN ('d-filed-public', 'd-plain-public');
		`);
		const names = (await listDecksInFolder(db, 'pf')).map(({ deck: row }) => row.name);
		expect(names).toEqual(['Plain public']);
	});
});

describe('Duplicate', () => {
	it('copies a Team deck out as a plain, private, unfiled deck of the copier’s own', async () => {
		const copy = await duplicateDeck(db, WORLD.filedPublic.id, WORLD.bo);
		expect(copy).toMatchObject({ ownerId: WORLD.bo, visibility: 'private', teamFolderId: null });
		const [row] = await db.select().from(decks).where(eq(decks.id, copy!.id));
		expect(row?.folderId).toBeNull();
	});
});

describe('getDeckTeamInfo', () => {
	it('names the folder, audience and Team for a filed deck, and nothing for a plain one', async () => {
		expect(await getDeckTeamInfo(db, await deck(WORLD.filedClosed.code), WORLD.ana)).toEqual({
			folderName: 'Closed',
			audience: 'competitors',
			teamName: 'Night Shift',
			teamCode: 'k7m2qx9v4t'
		});
		expect(await getDeckTeamInfo(db, await deck(WORLD.plainPublic.code), WORLD.ana)).toBeNull();
	});

	it('hands the Team’s code only to a Member of it, never to a signed-out or outside reader', async () => {
		const filed = await deck(WORLD.filedPublic.code);
		expect((await getDeckTeamInfo(db, filed, WORLD.vi))?.teamCode).toBe('k7m2qx9v4t');
		expect((await getDeckTeamInfo(db, filed, WORLD.cy))?.teamCode).toBeNull();
		expect((await getDeckTeamInfo(db, filed, null))?.teamCode).toBeNull();
		expect((await getDeckTeamInfo(db, filed))?.teamCode).toBeNull();
	});

	it('never carries the Team’s internal id', async () => {
		const info = await getDeckTeamInfo(db, await deck(WORLD.filedPublic.code), WORLD.ana);
		expect(JSON.stringify(info)).not.toContain(WORLD.team);
	});
});
