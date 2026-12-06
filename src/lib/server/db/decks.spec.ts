/** `saveDeckVersion` against a real SQLite built from the repo's migrations. */
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createDeck, saveDeckVersion } from './decks.js';
import { deckVersions } from './schema.js';
import { createTestDb } from './test-db.js';

const entry = (quantity: number, printingId?: string) => ({ cardSlug: 'a', quantity, printingId });
const payload = (entries: ReturnType<typeof entry>[]) => ({ entries, legends: [], sideboard: [] });

// `saved_at` is millisecond-resolution and "latest" is the newest by it, so back-to-back saves need to
// land in different milliseconds. People never save that fast; a test does.
const tick = () => new Promise((resolve) => setTimeout(resolve, 3));

// The real-SQLite stand-in speaks the same Drizzle API as D1 but isn't typed as it; the deck queries
// are typed against D1 because that is all the app ever hands them.
type AppDb = Parameters<typeof saveDeckVersion>[0];
let db: AppDb;
let deckId: string;
const rowCount = async () =>
	(await db.select().from(deckVersions).where(eq(deckVersions.deckId, deckId))).length;

beforeEach(async () => {
	const test = createTestDb();
	db = test.db as unknown as AppDb;
	test.sqlite.exec(`INSERT INTO user (id, name, email) VALUES ('u1', 'U', 'u@example.test')`);
	deckId = (await createDeck(db, 'u1', 'Deck')).id;
});

describe('saveDeckVersion', () => {
	it('writes a row for a change', async () => {
		await tick();
		expect(await saveDeckVersion(db, deckId, payload([entry(1)]))).toBe(true);
		expect(await rowCount()).toBe(2); // creation + this
	});

	it('writes nothing when the save is identical to the latest version', async () => {
		await tick();
		await saveDeckVersion(db, deckId, payload([entry(1)]));
		await tick();
		expect(await saveDeckVersion(db, deckId, payload([entry(1)]))).toBe(false);
		expect(await rowCount()).toBe(2);
	});

	it('still writes a Printing-only change, so the deck page shows the new art', async () => {
		await tick();
		await saveDeckVersion(db, deckId, payload([entry(1)]));
		await tick();
		expect(await saveDeckVersion(db, deckId, payload([entry(1, 'MS01-WNC-005')]))).toBe(true);
		expect(await rowCount()).toBe(3);
	});

	it('compares against the latest version, not any earlier one', async () => {
		await tick();
		await saveDeckVersion(db, deckId, payload([entry(1)]));
		await tick();
		await saveDeckVersion(db, deckId, payload([entry(2)]));
		await tick();
		// Same as version 2 back, but not as the latest: a change.
		expect(await saveDeckVersion(db, deckId, payload([entry(1)]))).toBe(true);
	});
});
