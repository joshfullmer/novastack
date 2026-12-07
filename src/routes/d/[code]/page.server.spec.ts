/**
 * The deck page's loader and its non-owner actions, run for each kind of reader against a real SQLite
 * with a Team deck stored `public` in the room (the leak audit's route half; the data half is
 * `src/lib/server/db/team-access.spec.ts`). The request is faked down to what these functions read.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '#lib/server/db/test-db.js';
import { seedTeamWorld, WORLD } from '#lib/server/db/team-world.js';
import { actions, load } from './+page.server.ts';

type Event = Parameters<typeof load>[0];

let db: unknown;
let sqlite: ReturnType<typeof createTestDb>['sqlite'];
const headers: Record<string, string> = {};

/** A request for `code` by `userId` (null: signed out). */
function request(code: string, userId: string | null, form?: Record<string, string>) {
	return {
		params: { code },
		locals: { db, user: userId ? { id: userId } : null },
		url: new URL(`http://localhost/d/${code}`),
		cookies: { get: () => undefined },
		setHeaders: (next: Record<string, string>) => Object.assign(headers, next),
		request: new Request(`http://localhost/d/${code}`, {
			method: 'POST',
			body: new URLSearchParams(form ?? {})
		})
	} as unknown as Event;
}

beforeEach(() => {
	const test = createTestDb();
	db = test.db;
	sqlite = test.sqlite;
	seedTeamWorld(test.sqlite);
	for (const key of Object.keys(headers)) delete headers[key];
});

const open = (code: string, userId: string | null) => load(request(code, userId));
const refused = (code: string, userId: string | null, status: number) =>
	expect(open(code, userId)).rejects.toMatchObject({ status });

describe('/d/[code] for a deck in an `everyone` Team Folder (stored public)', () => {
	const { code } = WORLD.filedPublic;

	it('opens for every Member, and marks the page uncacheable', async () => {
		for (const reader of [WORLD.ow, WORLD.ana, WORLD.bo, WORLD.vi]) {
			const data = await open(code, reader);
			expect(data).toMatchObject({
				deckName: 'Filed public',
				teamInfo: { folderName: 'Open', audience: 'everyone', teamName: 'Night Shift' }
			});
		}
		expect(headers['cache-control']).toBe('private, no-store');
	});

	it('is a 404 for someone off the Team and for a signed-out visitor, though stored public', async () => {
		await refused(code, WORLD.cy, 404);
		await refused(code, null, 404);
	});
});

describe('/d/[code] for a deck in a `competitors` Team Folder', () => {
	const { code } = WORLD.filedClosed;

	it('opens for Owners, Competitors and the creator', async () => {
		for (const reader of [WORLD.ow, WORLD.ana, WORLD.bo]) {
			expect(await open(code, reader)).toMatchObject({ deckName: 'Filed closed' });
		}
	});

	it('is a 404 for a Viewer, as for an outsider, so nothing says the deck exists', async () => {
		await refused(code, WORLD.vi, 404);
		await refused(code, WORLD.cy, 404);
		await refused(code, null, 404);
	});

	it('is reachable by its UUID too, and refuses the same way', async () => {
		await refused(WORLD.filedClosed.id, WORLD.vi, 404);
	});
});

describe('/d/[code] for a deck that is not in a Team Folder: unchanged', () => {
	it('shows a public deck to anyone, with no Team marker and no private header', async () => {
		expect(await open(WORLD.plainPublic.code, null)).toMatchObject({
			deckName: 'Plain public',
			teamInfo: null
		});
		expect(headers['cache-control']).toBeUndefined();
	});

	it('keeps a private deck to its creator (403)', async () => {
		await refused(WORLD.plainPrivate.code, WORLD.cy, 403);
		expect(await open(WORLD.plainPrivate.code, WORLD.ana)).toMatchObject({ teamInfo: null });
	});
});

describe('Copy', () => {
	const copy = (code: string, userId: string) => actions.copy(request(code, userId));

	it('lets a Member who can read the deck copy it, and the copy is theirs, private and unfiled', async () => {
		// A successful copy ends in a redirect to the new deck.
		await expect(copy(WORLD.filedPublic.code, WORLD.vi)).rejects.toMatchObject({
			status: 303,
			location: expect.stringMatching(/^\/(d|decks)\//)
		});
		expect(
			sqlite
				.prepare(
					`SELECT owner_id, visibility, team_folder_id, folder_id FROM decks WHERE name = 'Filed public (copy)'`
				)
				.all()
		).toEqual([
			{ owner_id: WORLD.vi, visibility: 'private', team_folder_id: null, folder_id: null }
		]);
	});

	it('is a 404 for a Viewer of a `competitors` folder and for an outsider', async () => {
		await expect(copy(WORLD.filedClosed.code, WORLD.vi)).rejects.toMatchObject({ status: 404 });
		await expect(copy(WORLD.filedPublic.code, WORLD.cy)).rejects.toMatchObject({ status: 404 });
	});

	it('still copies an ordinary public deck for anyone signed in', async () => {
		await expect(copy(WORLD.plainPublic.code, WORLD.cy)).rejects.toMatchObject({ status: 303 });
	});
});

describe('Like', () => {
	const like = (code: string, userId: string) => actions.toggleLike(request(code, userId, {}));

	it('is a 404 for someone who cannot read a Team deck', async () => {
		await expect(like(WORLD.filedPublic.code, WORLD.cy)).rejects.toMatchObject({ status: 404 });
		await expect(like(WORLD.filedClosed.code, WORLD.vi)).rejects.toMatchObject({ status: 404 });
	});

	it('is not a way to like a private deck by its code either', async () => {
		await expect(like(WORLD.plainPrivate.code, WORLD.cy)).rejects.toMatchObject({ status: 404 });
	});

	it('still lets anyone like an ordinary public deck', async () => {
		await expect(like(WORLD.plainPublic.code, WORLD.cy)).resolves.toBeUndefined();
	});
});
