/**
 * Team Folder writes and reads against a real SQLite built from the repo's migrations, foreign keys on.
 * The rules are the ones in `permissions.spec.ts`; what is checked here is that the database does them
 * (including when a second request lands between a check and its write) and that a list never carries
 * more than its reader may see.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
	createTeamFolder,
	deleteTeamFolder,
	fileDeck,
	listMyTeamFolders,
	listRecentChanges,
	listTeamDecks,
	listTeamFolders,
	listUnfiledDecks,
	renameTeamFolder,
	setFolderAudience,
	unfileDeck
} from './team-folders.js';
import { moveDeckToFolder } from './folders.js';
import { setDeckVisibility } from './decks.js';
import { createTestDb } from './test-db.js';

type AppDb = Parameters<typeof listTeamFolders>[0];
let db: AppDb;
let sqlite: ReturnType<typeof createTestDb>['sqlite'];
/** Runs just before the next statement whose SQL matches: a request that lands in the gap. */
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
	for (const id of ['ow', 'co', 'co2', 'vi', 'cy', 'other']) {
		sqlite.exec(
			`INSERT INTO user (id, name, email, username) VALUES ('${id}', '${id}', '${id}@example.test', '${id}_name')`
		);
	}
	sqlite.exec(`
		INSERT INTO teams (id, code, name) VALUES ('t1', 'k7m2qx9v4t', 'Night Shift'), ('t2', 'zzzzzzzzzz', 'Elsewhere');
		INSERT INTO team_members (team_id, user_id, role) VALUES
			('t1', 'ow', 'owner'), ('t1', 'co', 'competitor'), ('t1', 'co2', 'competitor'), ('t1', 'vi', 'viewer'),
			('t2', 'other', 'owner'), ('t2', 'co', 'viewer');
		INSERT INTO team_folders (id, team_id, name, created_by, audience) VALUES
			('open', 't1', 'Open', 'ow', 'everyone'), ('closed', 't1', 'Closed', 'ow', 'competitors'),
			('empty', 't1', 'Empty', 'ow', 'competitors'), ('elsewhere', 't2', 'Elsewhere', 'other', 'everyone');
	`);
});

const deck = (id: string, owner: string, extra = '') =>
	sqlite.exec(
		`INSERT INTO decks (id, owner_id, name, visibility, share_code${extra ? ', ' + extra.split('=')[0] : ''})
		 VALUES ('${id}', '${owner}', 'Deck ${id}', 'public', '${id.padEnd(10, 'x')}'${extra ? ", '" + extra.split('=')[1] + "'" : ''})`
	);
const filed = (id: string) =>
	(sqlite
		.prepare(`SELECT team_folder_id f, folder_id p, visibility v FROM decks WHERE id = ?`)
		.get(id) ?? {}) as { f: string | null; p: string | null; v: string };
const folderRow = (id: string) =>
	sqlite.prepare(`SELECT * FROM team_folders WHERE id = ?`).get(id) as
		{ name: string; audience: string } | undefined;
const reason = (result: { ok: boolean } & Record<string, unknown>) =>
	result.ok ? 'ok' : (result.reason as string);

describe('createTeamFolder', () => {
	it.each(['ow', 'co'])('lets %s create one, with the audience they chose', async (who) => {
		const made = await createTeamFolder(db, who, 't1', '  Scouting  ', 'competitors');
		expect(made.ok && made.folder).toMatchObject({
			name: 'Scouting',
			audience: 'competitors',
			teamId: 't1',
			createdBy: who
		});
	});

	it.each(['vi', 'cy'])('refuses %s: a Viewer or an outsider', async (who) => {
		expect(reason(await createTeamFolder(db, who, 't1', 'X', 'everyone'))).toBe('forbidden');
	});

	it('refuses a blank, an overlong name and an unknown audience', async () => {
		expect(reason(await createTeamFolder(db, 'ow', 't1', '   ', 'everyone'))).toBe('invalid-name');
		expect(reason(await createTeamFolder(db, 'ow', 't1', 'x'.repeat(41), 'everyone'))).toBe(
			'invalid-name'
		);
		expect(reason(await createTeamFolder(db, 'ow', 't1', 'ok', 'public'))).toBe('invalid-name');
		expect(reason(await createTeamFolder(db, 'ow', 't1', 'ok', undefined))).toBe('invalid-name');
	});
});

describe('renameTeamFolder', () => {
	it('lets a Competitor rename, and not a Viewer', async () => {
		expect((await renameTeamFolder(db, 'co', 't1', 'open', 'Renamed')).ok).toBe(true);
		expect(folderRow('open')?.name).toBe('Renamed');
		expect(reason(await renameTeamFolder(db, 'vi', 't1', 'open', 'Nope'))).toBe('forbidden');
	});

	it('does not reach a folder of another Team by its id', async () => {
		expect(reason(await renameTeamFolder(db, 'ow', 't1', 'elsewhere', 'Mine now'))).toBe(
			'not-found'
		);
		expect(folderRow('elsewhere')?.name).toBe('Elsewhere');
	});
});

describe('deleteTeamFolder', () => {
	it('lets a Competitor delete an empty folder', async () => {
		expect((await deleteTeamFolder(db, 'co', 't1', 'empty')).ok).toBe(true);
		expect(folderRow('empty')).toBeUndefined();
	});

	it('refuses a Competitor a folder with decks in it, and leaves it and them alone', async () => {
		deck('d1', 'co2');
		sqlite.exec(`UPDATE decks SET team_folder_id = 'open' WHERE id = 'd1'`);
		const result = await deleteTeamFolder(db, 'co', 't1', 'open');
		expect(reason(result)).toBe('forbidden');
		expect(folderRow('open')).toBeDefined();
		expect(filed('d1').f).toBe('open');
	});

	it('lets an Owner delete one with decks, and every deck goes back to its creator unfiled', async () => {
		deck('d1', 'co');
		deck('d2', 'co2');
		sqlite.exec(`UPDATE decks SET team_folder_id = 'open'`);
		const result = await deleteTeamFolder(db, 'ow', 't1', 'open');
		expect(result).toMatchObject({ ok: true, unfiledDecks: 2 });
		expect(filed('d1')).toMatchObject({ f: null, v: 'public' });
		expect(filed('d2').f).toBeNull();
		expect(sqlite.prepare(`SELECT count(*) n FROM decks`).get()).toMatchObject({ n: 2 });
	});

	it('refuses a Viewer, an outsider, and a folder from another Team', async () => {
		expect(reason(await deleteTeamFolder(db, 'vi', 't1', 'empty'))).toBe('forbidden');
		expect(reason(await deleteTeamFolder(db, 'cy', 't1', 'empty'))).toBe('forbidden');
		expect(reason(await deleteTeamFolder(db, 'ow', 't1', 'elsewhere'))).toBe('not-found');
		expect(reason(await deleteTeamFolder(db, 'ow', 't1', undefined))).toBe('not-found');
	});

	it('holds when a deck is filed between the count and the delete: a Competitor cannot delete it', async () => {
		deck('late', 'co2');
		interleave = {
			match: /delete from "team_folders"/i,
			run: () => sqlite.exec(`UPDATE decks SET team_folder_id = 'empty' WHERE id = 'late'`)
		};
		const result = await deleteTeamFolder(db, 'co', 't1', 'empty');
		expect(reason(result)).toBe('not-empty');
		expect(folderRow('empty')).toBeDefined();
		expect(filed('late').f).toBe('empty');
	});
});

describe('setFolderAudience', () => {
	it('lets a Competitor change an empty folder, and refuses once it has decks', async () => {
		expect((await setFolderAudience(db, 'co', 't1', 'empty', 'everyone')).ok).toBe(true);
		expect(folderRow('empty')?.audience).toBe('everyone');

		deck('d1', 'co2');
		sqlite.exec(`UPDATE decks SET team_folder_id = 'closed' WHERE id = 'd1'`);
		expect(reason(await setFolderAudience(db, 'co', 't1', 'closed', 'everyone'))).toBe('forbidden');
		expect(folderRow('closed')?.audience).toBe('competitors');
	});

	it('lets an Owner change a folder that has decks in it', async () => {
		deck('d1', 'co2');
		sqlite.exec(`UPDATE decks SET team_folder_id = 'closed' WHERE id = 'd1'`);
		expect((await setFolderAudience(db, 'ow', 't1', 'closed', 'everyone')).ok).toBe(true);
		expect(folderRow('closed')?.audience).toBe('everyone');
	});

	it('refuses a Viewer and an unknown audience', async () => {
		expect(reason(await setFolderAudience(db, 'vi', 't1', 'empty', 'everyone'))).toBe('forbidden');
		expect(reason(await setFolderAudience(db, 'ow', 't1', 'empty', 'public'))).toBe('invalid-name');
	});

	it('holds when a deck is filed in the gap: a Competitor cannot re-aim it', async () => {
		deck('late', 'co2');
		interleave = {
			match: /update "team_folders"/i,
			run: () => sqlite.exec(`UPDATE decks SET team_folder_id = 'empty' WHERE id = 'late'`)
		};
		expect(reason(await setFolderAudience(db, 'co', 't1', 'empty', 'everyone'))).toBe('not-empty');
		expect(folderRow('empty')?.audience).toBe('competitors');
	});
});

describe('fileDeck', () => {
	it('files your own deck, clears its personal folder, and leaves its stored visibility alone', async () => {
		sqlite.exec(`INSERT INTO deck_folders (id, owner_id, name) VALUES ('pf', 'co', 'Mine')`);
		deck('d1', 'co');
		sqlite.exec(`UPDATE decks SET folder_id = 'pf' WHERE id = 'd1'`);
		expect((await fileDeck(db, 'co', 'd1', 'open')).ok).toBe(true);
		expect(filed('d1')).toEqual({ f: 'open', p: null, v: 'public' });
	});

	it('lets an Owner file their own deck', async () => {
		deck('d1', 'ow');
		expect((await fileDeck(db, 'ow', 'd1', 'closed')).ok).toBe(true);
	});

	it('does not let anyone file somebody else’s deck, an Owner included', async () => {
		deck('d1', 'co');
		expect(reason(await fileDeck(db, 'ow', 'd1', 'open'))).toBe('not-found');
		expect(filed('d1').f).toBeNull();
	});

	it('refuses a Viewer, an outsider, and a folder on a Team you are not on', async () => {
		deck('d1', 'vi');
		deck('d2', 'cy');
		deck('d3', 'co2');
		expect(reason(await fileDeck(db, 'vi', 'd1', 'open'))).toBe('forbidden');
		expect(reason(await fileDeck(db, 'cy', 'd2', 'open'))).toBe('forbidden');
		expect(reason(await fileDeck(db, 'co2', 'd3', 'elsewhere'))).toBe('forbidden');
		expect(reason(await fileDeck(db, 'co2', 'd3', 'no-such-folder'))).toBe('not-found');
		expect(reason(await fileDeck(db, 'co2', 'no-such-deck', 'open'))).toBe('not-found');
		expect(reason(await fileDeck(db, 'co2', undefined, 'open'))).toBe('not-found');
		expect([filed('d1').f, filed('d2').f, filed('d3').f]).toEqual([null, null, null]);
	});

	it('does not file a deck for someone removed from the Team while they were filing', async () => {
		deck('d1', 'co2');
		interleave = {
			match: /update "decks"/i,
			run: () => sqlite.exec(`DELETE FROM team_members WHERE user_id = 'co2'`)
		};
		expect(reason(await fileDeck(db, 'co2', 'd1', 'open'))).toBe('forbidden');
		expect(filed('d1').f).toBeNull();
	});
	it('does not file a deck for someone demoted to Viewer while they were filing', async () => {
		deck('d1', 'co2');
		interleave = {
			match: /update "decks"/i,
			run: () => sqlite.exec(`UPDATE team_members SET role = 'viewer' WHERE user_id = 'co2'`)
		};
		expect(reason(await fileDeck(db, 'co2', 'd1', 'open'))).toBe('forbidden');
		expect(filed('d1').f).toBeNull();
	});
});

describe('unfileDeck', () => {
	it('takes your deck out and it lands unfiled, visibility as it was', async () => {
		deck('d1', 'co');
		sqlite.exec(`UPDATE decks SET team_folder_id = 'open' WHERE id = 'd1'`);
		expect((await unfileDeck(db, 'co', 'd1')).ok).toBe(true);
		expect(filed('d1')).toEqual({ f: null, p: null, v: 'public' });
	});

	it('lets someone demoted to Viewer take their deck out of a folder they can no longer file in', async () => {
		deck('d1', 'co');
		sqlite.exec(`UPDATE decks SET team_folder_id = 'open' WHERE id = 'd1'`);
		sqlite.exec(`UPDATE team_members SET role = 'viewer' WHERE user_id = 'co' AND team_id = 't1'`);
		expect((await unfileDeck(db, 'co', 'd1')).ok).toBe(true);
		expect(filed('d1').f).toBeNull();
	});

	it('does not take out somebody else’s deck, an Owner included', async () => {
		deck('d1', 'co');
		sqlite.exec(`UPDATE decks SET team_folder_id = 'open' WHERE id = 'd1'`);
		expect(reason(await unfileDeck(db, 'ow', 'd1'))).toBe('not-found');
		expect(filed('d1').f).toBe('open');
	});

	it('is not an error to take out a deck that is already out', async () => {
		deck('d1', 'co');
		expect((await unfileDeck(db, 'co', 'd1')).ok).toBe(true);
	});
});

describe('setDeckVisibility', () => {
	it('is refused while the deck is filed, keeps the stored value, and works again once it is out', async () => {
		deck('d1', 'co');
		await fileDeck(db, 'co', 'd1', 'open');
		expect(await setDeckVisibility(db as never, 'd1', 'private')).toBe(false);
		expect(filed('d1').v).toBe('public');

		await unfileDeck(db, 'co', 'd1');
		expect(await setDeckVisibility(db as never, 'd1', 'private')).toBe(true);
		expect(filed('d1').v).toBe('private');
	});
});

describe('moveDeckToFolder (personal folders)', () => {
	it('also takes a deck out of its Team Folder, so it is never in both', async () => {
		sqlite.exec(`INSERT INTO deck_folders (id, owner_id, name) VALUES ('pf', 'co', 'Mine')`);
		deck('d1', 'co');
		await fileDeck(db, 'co', 'd1', 'open');
		await moveDeckToFolder(db as never, 'd1', 'pf');
		expect(filed('d1')).toMatchObject({ f: null, p: 'pf' });
		await fileDeck(db, 'co', 'd1', 'open');
		await moveDeckToFolder(db as never, 'd1', null);
		expect(filed('d1')).toMatchObject({ f: null, p: null });
	});
});

describe('listTeamFolders', () => {
	beforeEach(() => {
		deck('d1', 'co');
		deck('d2', 'co');
		sqlite.exec(`UPDATE decks SET team_folder_id = 'open' WHERE id = 'd1'`);
		sqlite.exec(`UPDATE decks SET team_folder_id = 'closed' WHERE id = 'd2'`);
	});

	it('shows Owners and Competitors every folder, with deck counts', async () => {
		for (const role of ['owner', 'competitor'] as const) {
			const folders = await listTeamFolders(db, 't1', role);
			expect(folders.map((f) => [f.id, f.decks])).toEqual([
				['closed', 1],
				['empty', 0],
				['open', 1]
			]);
		}
	});

	it('shows a Viewer only the folders they may read, and not a count from the others', async () => {
		const folders = await listTeamFolders(db, 't1', 'viewer');
		expect(folders.map((f) => f.id)).toEqual(['open']);
	});
});

describe('listTeamDecks', () => {
	beforeEach(() => {
		deck('d1', 'co');
		deck('d2', 'co2');
		deck('d3', 'other');
		deck('d4', 'co');
		sqlite.exec(`
			UPDATE decks SET team_folder_id = 'open' WHERE id = 'd1';
			UPDATE decks SET team_folder_id = 'closed' WHERE id = 'd2';
			UPDATE decks SET team_folder_id = 'elsewhere' WHERE id = 'd3';
			INSERT INTO deck_versions (id, deck_id, entries, legends, saved_at) VALUES
				('v1', 'd1', '[{"cardSlug":"a","quantity":3},{"cardSlug":"b","quantity":2}]', '["leg-a"]', 1000),
				('v2', 'd1', '[{"cardSlug":"a","quantity":3},{"cardSlug":"b","quantity":4}]', '[{"cardSlug":"leg-a"}]', 2000);
		`);
	});

	it('lists what an Owner or Competitor may read, with the creator and the latest save', async () => {
		const list = await listTeamDecks(db, 't1', 'competitor');
		expect(list.map((d) => d.id).sort()).toEqual(['d1', 'd2']);
		const first = list.find((d) => d.id === 'd1');
		expect(first).toMatchObject({ ownerName: 'co_name', folderId: 'open', cardCount: 7 });
		expect(first?.legends).toEqual([{ cardSlug: 'leg-a' }]);
		expect(first?.savedAt).toEqual(new Date(2000));
	});

	it('never includes a deck from a folder a Viewer may not read', async () => {
		const list = await listTeamDecks(db, 't1', 'viewer');
		expect(list.map((d) => d.id)).toEqual(['d1']);
	});

	it('never includes another Team’s decks or an unfiled one', async () => {
		const ids = (await listTeamDecks(db, 't1', 'owner')).map((d) => d.id);
		expect(ids).not.toContain('d3');
		expect(ids).not.toContain('d4');
	});

	it('copes with a deck that has no version yet', async () => {
		const row = (await listTeamDecks(db, 't1', 'owner')).find((d) => d.id === 'd2');
		expect(row).toMatchObject({ cardCount: 0, legends: [], savedAt: null });
	});
});

describe('listRecentChanges', () => {
	const version = (id: string, deckId: string, at: number, entries: string, legends = '[]') =>
		sqlite.exec(
			`INSERT INTO deck_versions (id, deck_id, entries, legends, saved_at) VALUES ('${id}', '${deckId}', '${entries}', '${legends}', ${at})`
		);
	const card = (slug: string, quantity: number) => `{"cardSlug":"${slug}","quantity":${quantity}}`;

	beforeEach(() => {
		deck('d1', 'co');
		deck('d2', 'co2');
		sqlite.exec(`UPDATE decks SET team_folder_id = 'open' WHERE id = 'd1'`);
		sqlite.exec(`UPDATE decks SET team_folder_id = 'closed' WHERE id = 'd2'`);
	});

	it('says who changed which deck and by how much, newest first, skipping the creation', async () => {
		version('a1', 'd1', 100, '[]');
		version('a2', 'd1', 200, `[${card('x', 3)}]`);
		version('a3', 'd1', 300, `[${card('x', 1)},${card('y', 2)}]`);
		const changes = await listRecentChanges(db, 't1', 'owner');
		expect(changes.map((c) => [c.ownerName, c.deckName, c.plus, c.minus])).toEqual([
			['co_name', 'Deck d1', 2, 2],
			['co_name', 'Deck d1', 3, 0]
		]);
		expect(changes[0].savedAt).toEqual(new Date(300));
	});

	it('does not count a save that changed nothing, and notes a Legend swap', async () => {
		version('a1', 'd1', 100, `[${card('x', 3)}]`, '["l1"]');
		version('a2', 'd1', 200, `[${card('x', 3)}]`, '["l1"]');
		version('a3', 'd1', 300, `[${card('x', 3)}]`, '["l2"]');
		const changes = await listRecentChanges(db, 't1', 'owner');
		expect(changes).toHaveLength(1);
		expect(changes[0]).toMatchObject({ plus: 0, minus: 0, legendsChanged: true });
	});

	it('leaves out edits to decks in a folder a Viewer may not read', async () => {
		version('a1', 'd2', 100, '[]');
		version('a2', 'd2', 200, `[${card('x', 3)}]`);
		expect(await listRecentChanges(db, 't1', 'viewer')).toEqual([]);
		expect(await listRecentChanges(db, 't1', 'competitor')).toHaveLength(1);
	});

	it('is capped at the limit asked for', async () => {
		version('a0', 'd1', 1, '[]');
		for (let i = 1; i <= 6; i += 1)
			version(`b${i}`, 'd1', 10 * i, `[${card('x', i % 3 || 3)},${card(`c${i}`, 1)}]`);
		expect(await listRecentChanges(db, 't1', 'owner', 3)).toHaveLength(3);
	});
});

describe('listMyTeamFolders and listUnfiledDecks', () => {
	it('lists the folders of every Team you are on, and whether you may file in each', async () => {
		const folders = await listMyTeamFolders(db, 'co');
		expect(folders.map((f) => [f.teamName, f.name, f.canFile])).toEqual([
			['Elsewhere', 'Elsewhere', false],
			['Night Shift', 'Closed', true],
			['Night Shift', 'Empty', true],
			['Night Shift', 'Open', true]
		]);
	});

	it('does not list folders of a Team you are not on', async () => {
		expect(await listMyTeamFolders(db, 'cy')).toEqual([]);
	});

	it('lists only your decks that are not filed', async () => {
		deck('d1', 'co');
		deck('d2', 'co');
		deck('d3', 'co2');
		sqlite.exec(`UPDATE decks SET team_folder_id = 'open' WHERE id = 'd1'`);
		expect((await listUnfiledDecks(db, 'co')).map((d) => d.id)).toEqual(['d2']);
	});
});
