/**
 * Decklist Folders data access (`.scratch/decklist-folders/map.md`) — a user's own grouping of
 * their decks, independent of deck visibility. See `schema.ts` for the shape.
 */
import { and, eq, isNull } from 'drizzle-orm';
import { normalizeShareCode } from '#lib/short-id.js';
import { getLatestVersion } from './decks.js';
import type { getDb } from './index.js';
import { freshFolderShareCode } from './share-codes.js';
import { deckFolders, decks, user } from './schema.js';

type Db = ReturnType<typeof getDb>;
type FolderVisibility = NonNullable<(typeof deckFolders.$inferInsert)['visibility']>;

export async function listFoldersForOwner(db: Db, ownerId: string) {
	return db.select().from(deckFolders).where(eq(deckFolders.ownerId, ownerId));
}

export async function getFolder(db: Db, folderId: string) {
	const [row] = await db
		.select({ folder: deckFolders, ownerName: user.name })
		.from(deckFolders)
		.innerJoin(user, eq(user.id, deckFolders.ownerId))
		.where(eq(deckFolders.id, folderId));
	return row ? { ...row.folder, ownerName: row.ownerName } : null;
}

/** A folder by **either** identifier — share code or UUID. See `getDeckByRef` for the reasoning. */
export async function getFolderByRef(db: Db, ref: string) {
	const code = normalizeShareCode(ref);
	const [row] = await db
		.select({ folder: deckFolders, ownerName: user.name })
		.from(deckFolders)
		.innerJoin(user, eq(user.id, deckFolders.ownerId))
		.where(code === null ? eq(deckFolders.id, ref) : eq(deckFolders.shareCode, code));
	return row ? { ...row.folder, ownerName: row.ownerName } : null;
}

export async function createFolder(db: Db, ownerId: string, name: string) {
	const [folder] = await db
		.insert(deckFolders)
		.values({ ownerId, name, shareCode: await freshFolderShareCode(db) })
		.returning();
	return folder;
}

export async function renameFolder(db: Db, folderId: string, name: string) {
	await db.update(deckFolders).set({ name }).where(eq(deckFolders.id, folderId));
}

export async function setFolderVisibility(db: Db, folderId: string, visibility: FolderVisibility) {
	await db.update(deckFolders).set({ visibility }).where(eq(deckFolders.id, folderId));
}

/** Un-groups every deck in the folder before deleting it — done explicitly rather than relying
 * on `decks.folder_id`'s `ON DELETE SET NULL`, since that column was added via `ALTER TABLE ADD
 * COLUMN` (migration 0004), which SQLite doesn't carry FK actions through as reliably as a
 * `CREATE TABLE` column. */
export async function deleteFolder(db: Db, folderId: string) {
	await db.update(decks).set({ folderId: null }).where(eq(decks.folderId, folderId));
	await db.delete(deckFolders).where(eq(deckFolders.id, folderId));
}

/**
 * Puts a deck in one of its owner's personal folders, or in none. **Also takes it out of any Team Folder**
 * in the same write: a deck is in at most one of the two, and the personal picker is how its creator
 * chooses where it lives (`team-folders.ts` is the other half).
 */
export async function moveDeckToFolder(db: Db, deckId: string, folderId: string | null) {
	await db.update(decks).set({ folderId, teamFolderId: null }).where(eq(decks.id, deckId));
}

/** Every deck in the folder, any visibility — the shared-folder route (`/decks/folders/[id]`)
 * filters out `private` ones itself for a non-owner viewer, mirroring how `/decks/[id]` gates a
 * single deck's own `load`, rather than parameterizing the query. */
export async function listDecksInFolder(db: Db, folderId: string) {
	// `team_folder_id IS NULL` is belt and braces: filing in a Team Folder clears `folder_id`, so a Team
	// deck should never match, but a shared personal folder must not be one missed write from leaking one.
	const rows = await db
		.select()
		.from(decks)
		.where(and(eq(decks.folderId, folderId), isNull(decks.teamFolderId)));
	return Promise.all(
		rows.map(async (deck) => ({ deck, version: await getLatestVersion(db, deck.id) }))
	);
}
