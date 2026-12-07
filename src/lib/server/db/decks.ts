/**
 * Deck data access — the only place route code touches the `decks`/`deck_versions` tables
 * directly. See `docs/spec/deckbuilder.md` §3.2: a deck's current state is its latest
 * `deck_versions` row; every save is a new row, never an update.
 */
import { and, asc, count, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import * as v from 'valibot';
import { DeckVersionPayloadSchema, type DeckVersionPayload } from '#lib/decks/schema.js';
import { isSamePayload } from '#lib/decks/version-diff.js';
import { normalizeShareCode } from '#lib/short-id.js';
import type { getDb } from './index.js';
import { freshDeckShareCode } from './share-codes.js';
import { deckLikes, decks, deckVersions, user } from './schema.js';

/** Genre convention (`docs/spec/deckbuilder.md` §9): "Hot" is a rolling window, not all-time. */
const HOT_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

type Visibility = NonNullable<(typeof decks.$inferInsert)['visibility']>;

type Db = ReturnType<typeof getDb>;

export async function createDeck(db: Db, ownerId: string, name: string) {
	const [deck] = await db
		.insert(decks)
		.values({ ownerId, name, shareCode: await freshDeckShareCode(db) })
		.returning();
	await db
		.insert(deckVersions)
		.values({ deckId: deck.id, entries: [], legends: [], sideboard: [] });
	return deck;
}

/** Joined with its owner's display name — the view screen's "by {name}" attribution. */
export async function getDeck(db: Db, deckId: string) {
	const [row] = await db
		.select({ deck: decks, ownerName: user.name })
		.from(decks)
		.innerJoin(user, eq(user.id, decks.ownerId))
		.where(eq(decks.id, deckId));
	return row ? { ...row.deck, ownerName: row.ownerName } : null;
}

/**
 * A deck by **either** identifier — its share code (`k7m2qx9v4t`) or its UUID.
 *
 * One function rather than two call sites choosing, because both public routes have to accept
 * both: `/d/[code]` is the canonical URL but must not 404 on a hand-edited UUID, and
 * `/decks/[id]` has years of already-shared UUID links pointing at it and now also receives
 * codes from the app's own internal links. The two shapes can't be confused — 10 characters of
 * Crockford base32 versus 36 of hyphenated hex — so which column to query is decided locally,
 * with no extra round trip (`normalizeShareCode` in `#lib/short-id.ts`).
 */
export async function getDeckByRef(db: Db, ref: string) {
	const code = normalizeShareCode(ref);
	const [row] = await db
		.select({ deck: decks, ownerName: user.name })
		.from(decks)
		.innerJoin(user, eq(user.id, decks.ownerId))
		.where(code === null ? eq(decks.id, ref) : eq(decks.shareCode, code));
	return row ? { ...row.deck, ownerName: row.ownerName } : null;
}

export async function getLatestVersion(db: Db, deckId: string) {
	const [version] = await db
		.select()
		.from(deckVersions)
		.where(eq(deckVersions.deckId, deckId))
		.orderBy(desc(deckVersions.savedAt))
		.limit(1);
	return version ?? null;
}

/** Every version, oldest first — the deck view page's Change History diffs each one against the
 * version before it, so it needs the whole run; `buildHistory` does the paging after the diffing. */
export async function listVersions(db: Db, deckId: string) {
	return db
		.select()
		.from(deckVersions)
		.where(eq(deckVersions.deckId, deckId))
		.orderBy(asc(deckVersions.savedAt));
}

/**
 * Every save that changes something is a new row — changeset-granularity version history, never an
 * in-place update. A save identical to the latest version (Save pressed with nothing touched) writes
 * nothing, so history doesn't fill with rows the page would only hide. Returns whether a row was
 * written.
 *
 * Identical means *everything* stored, printings included (`isSamePayload`).
 */
export async function saveDeckVersion(
	db: Db,
	deckId: string,
	payload: DeckVersionPayload
): Promise<boolean> {
	const latest = await getLatestVersion(db, deckId);
	if (latest && isSamePayload(v.parse(DeckVersionPayloadSchema, latest), payload)) return false;
	await db.insert(deckVersions).values({
		deckId,
		entries: payload.entries,
		legends: payload.legends,
		sideboard: payload.sideboard
	});
	return true;
}

export async function renameDeck(db: Db, deckId: string, name: string) {
	await db.update(decks).set({ name }).where(eq(decks.id, deckId));
}

/**
 * Adds or removes one Card's Bookmark.
 *
 * **One statement each, deliberately not read-modify-write.** Bookmarks get toggled in quick
 * succession, and those requests run concurrently: reading the list, changing it and writing it
 * back made two toggles in the same breath both start from `[]`, so the second write erased the
 * first (seen live — two bookmarks toggled, one survived a reload). SQLite's JSON functions let the
 * database do the change against its own current value, which a single `UPDATE` makes atomic.
 *
 * Absolute (`bookmarked`) rather than a toggle, so a retry after a dropped response lands in the
 * same place instead of flipping it back.
 */
export async function setDeckBookmark(
	db: Db,
	deckId: string,
	cardSlug: string,
	bookmarked: boolean
): Promise<void> {
	if (bookmarked) {
		await db
			.update(decks)
			.set({ bookmarks: sql`json_insert(${decks.bookmarks}, '$[#]', ${cardSlug})` })
			.where(
				and(
					eq(decks.id, deckId),
					sql`NOT EXISTS (SELECT 1 FROM json_each(${decks.bookmarks}) WHERE value = ${cardSlug})`
				)
			);
		return;
	}
	await db
		.update(decks)
		.set({
			bookmarks: sql`(SELECT json_group_array(value) FROM json_each(${decks.bookmarks}) WHERE value <> ${cardSlug})`
		})
		.where(eq(decks.id, deckId));
}

/** Replaces every Bookmark at once — for a deck that was just created from a draft, where there is
 * no concurrent toggle to race (`setDeckBookmark` is the one for those). */
export async function setDeckBookmarks(db: Db, deckId: string, bookmarks: string[]) {
	await db.update(decks).set({ bookmarks }).where(eq(decks.id, deckId));
}

/** `null` removes the Guide. Length and content are the caller's to have checked. */
export async function setDeckGuide(db: Db, deckId: string, guide: string | null) {
	await db.update(decks).set({ guide }).where(eq(decks.id, deckId));
}

/**
 * Sets what a deck's creator chose: public, unlisted or private. **Not while it is in a Team Folder**:
 * there it is Team-only whatever it says (ADR 0005), and its stored value is kept as it was so that taking
 * it out restores it. The condition is in the statement, so a form posted by hand is refused too, and a
 * deck filed a moment before cannot have its choice rewritten. Returns whether it was set.
 */
export async function setDeckVisibility(db: Db, deckId: string, visibility: Visibility) {
	const set = await db
		.update(decks)
		.set({ visibility })
		.where(and(eq(decks.id, deckId), isNull(decks.teamFolderId)))
		.returning({ id: decks.id });
	return set.length > 0;
}

export const TEAM_ONLY_MESSAGE =
	'This deck is Team-only while it is filed in a team folder. Take it out to change who can see it';

export async function deleteDeck(db: Db, deckId: string) {
	await db.delete(decks).where(eq(decks.id, deckId));
}

/** Copies name, Bookmarks, Guide and latest version — never the original's visibility, so a duplicate of
 * a public deck doesn't itself start out public. */
export async function duplicateDeck(db: Db, deckId: string, ownerId: string) {
	const [original] = await db.select().from(decks).where(eq(decks.id, deckId));
	if (!original) return null;

	const version = await getLatestVersion(db, deckId);
	// A copy is a new deck, so it gets its own code — never the original's, which would have two
	// decks answering one link.
	const [copy] = await db
		.insert(decks)
		.values({
			ownerId,
			name: `${original.name} (copy)`,
			bookmarks: original.bookmarks,
			guide: original.guide,
			shareCode: await freshDeckShareCode(db)
		})
		.returning();
	await db.insert(deckVersions).values({
		deckId: copy.id,
		entries: version?.entries ?? [],
		legends: version?.legends ?? [],
		sideboard: version?.sideboard ?? []
	});
	return copy;
}

/** Most-recently-updated first — "updated" means the latest `deck_versions.savedAt` (§3.2), not
 * `decks.createdAt`, so a deck edited today outranks one merely created today. The version data
 * isn't available until after the per-deck fetch below, so this sorts in JS rather than via the
 * initial query's own `.orderBy()`. */
export async function listDecksForOwner(db: Db, ownerId: string) {
	const ownedDecks = await db.select().from(decks).where(eq(decks.ownerId, ownerId));

	const withVersions = await Promise.all(
		ownedDecks.map(async (deck) => ({ deck, version: await getLatestVersion(db, deck.id) }))
	);
	return withVersions.sort(
		(a, b) => (b.version?.savedAt.getTime() ?? 0) - (a.version?.savedAt.getTime() ?? 0)
	);
}

/** The Explore tab's own data (§9) — every public deck (optionally filtered to one owner),
 * each with its latest version, its all-time and rolling-14-day like counts, and whether
 * `viewerId` has already liked it. Sorting by those counts happens in the caller — this just
 * gathers what a row needs. */
export async function listPublicDecks(
	db: Db,
	options: { ownerId?: string; starterOnly?: boolean; viewerId: string | null }
) {
	// A deck in a Team Folder is Team-only whatever its own `visibility` says (ADR 0005), so it never
	// belongs in a list anyone can browse. Filtered here, in the query, so a list pays no lookup per row.
	const conditions = [eq(decks.visibility, 'public'), isNull(decks.teamFolderId)];
	if (options.ownerId) conditions.push(eq(decks.ownerId, options.ownerId));
	if (options.starterOnly) conditions.push(eq(decks.isStarterDeck, true));

	const publicDecks = await db
		.select({ deck: decks, ownerName: user.name })
		.from(decks)
		.innerJoin(user, eq(user.id, decks.ownerId))
		.where(and(...conditions));

	const hotSince = new Date(Date.now() - HOT_WINDOW_MS);

	return Promise.all(
		publicDecks.map(async ({ deck, ownerName }) => {
			const [version, [{ likeCount }], [{ hotCount }], viewerLike] = await Promise.all([
				getLatestVersion(db, deck.id),
				db.select({ likeCount: count() }).from(deckLikes).where(eq(deckLikes.deckId, deck.id)),
				db
					.select({ hotCount: count() })
					.from(deckLikes)
					.where(and(eq(deckLikes.deckId, deck.id), gte(deckLikes.likedAt, hotSince))),
				options.viewerId
					? db
							.select()
							.from(deckLikes)
							.where(and(eq(deckLikes.deckId, deck.id), eq(deckLikes.userId, options.viewerId)))
							.limit(1)
					: []
			]);

			return {
				deck,
				ownerName,
				version,
				likeCount,
				hotCount,
				viewerHasLiked: viewerLike.length > 0
			};
		})
	);
}

export async function likeDeck(db: Db, deckId: string, userId: string) {
	await db.insert(deckLikes).values({ deckId, userId }).onConflictDoNothing();
}

export async function unlikeDeck(db: Db, deckId: string, userId: string) {
	await db.delete(deckLikes).where(and(eq(deckLikes.deckId, deckId), eq(deckLikes.userId, userId)));
}

/** A single deck's like count and whether `viewerId` has already liked it — the deck view
 * screen's own like toggle (§9), not the Explore list's (which is read-only: liking only
 * happens from a deck's own page, and only for non-owners). */
export async function getDeckLikeInfo(db: Db, deckId: string, viewerId: string | null) {
	const [{ likeCount }] = await db
		.select({ likeCount: count() })
		.from(deckLikes)
		.where(eq(deckLikes.deckId, deckId));

	const viewerHasLiked = viewerId
		? (
				await db
					.select()
					.from(deckLikes)
					.where(and(eq(deckLikes.deckId, deckId), eq(deckLikes.userId, viewerId)))
					.limit(1)
			).length > 0
		: false;

	return { likeCount, viewerHasLiked };
}
