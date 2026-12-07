import { beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '#lib/server/db/test-db.js';
import { seedTeamWorld, WORLD } from '#lib/server/db/team-world.js';
import { GET } from './+server.ts';

type Event = Parameters<typeof GET>[0];
let db: unknown;

const visit = (id: string, userId: string | null) =>
	GET({ params: { id }, locals: { db, user: userId ? { id: userId } : null } } as unknown as Event);

beforeEach(() => {
	const test = createTestDb();
	db = test.db;
	seedTeamWorld(test.sqlite);
});

describe('/decks/[id], the old UUID link', () => {
	it('still redirects to the short link for an ordinary deck, as it always has', async () => {
		await expect(visit(WORLD.plainPublic.id, null)).rejects.toMatchObject({
			status: 301,
			location: `/d/${WORLD.plainPublic.code}`
		});
	});

	it('does not confirm a Team deck exists, or hand out its code, to someone who cannot read it', async () => {
		await expect(visit(WORLD.filedPublic.id, WORLD.cy)).rejects.toMatchObject({ status: 404 });
		await expect(visit(WORLD.filedPublic.id, null)).rejects.toMatchObject({ status: 404 });
		await expect(visit(WORLD.filedClosed.id, WORLD.vi)).rejects.toMatchObject({ status: 404 });
	});

	it('redirects a Member who can read the Team deck', async () => {
		await expect(visit(WORLD.filedClosed.id, WORLD.bo)).rejects.toMatchObject({
			status: 301,
			location: `/d/${WORLD.filedClosed.code}`
		});
	});
});
