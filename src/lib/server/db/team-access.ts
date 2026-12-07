/**
 * Resolves **where a deck is filed and what the reader's Role is there**, from the database, and hands
 * that to the pure read rule in `#lib/teams/permissions.ts`. The two halves are split on purpose: the
 * rule is tested without a database, and this is the one place that decides what a Role *is* for a
 * request, always re-derived from `team_members`, never from anything the client sent.
 *
 * Every surface that serves one deck (its page, Copy, Like) asks `deckReadAccessFor`. Every surface
 * that **lists** decks filters on `decks.team_folder_id IS NULL` itself, because a list cannot afford a
 * lookup per row: see `listPublicDecks` and `listDecksInFolder`.
 */
import { and, eq } from 'drizzle-orm';
import { deckReadAccess, type DeckFiling, type DeckReadResult } from '#lib/teams/permissions.js';
import type { getDb } from './index.js';
import type { decks } from './schema.js';
import { teamFolders, teamMembers, teams } from './schema.js';

type Db = ReturnType<typeof getDb>;

/** The audience of the folder a deck is in, and the reader's Role on that folder's Team. */
export async function getDeckFiling(
	db: Db,
	deck: { teamFolderId: string | null },
	readerId: string | null
): Promise<DeckFiling> {
	if (!deck.teamFolderId) return null;
	const [folder] = await db
		.select({ teamId: teamFolders.teamId, audience: teamFolders.audience })
		.from(teamFolders)
		.where(eq(teamFolders.id, deck.teamFolderId));
	// A dangling reference cannot happen (`SET NULL`), but if one ever did, failing closed means a deck
	// nobody can read until it is fixed, never a deck that quietly became public.
	if (!folder) return { audience: 'competitors', role: null };
	if (!readerId) return { audience: folder.audience, role: null };
	const [member] = await db
		.select({ role: teamMembers.role })
		.from(teamMembers)
		.where(and(eq(teamMembers.teamId, folder.teamId), eq(teamMembers.userId, readerId)));
	return { audience: folder.audience, role: member?.role ?? null };
}

/** May `readerId` (null: signed out) read this deck? 403, 404 or ok; see `deckReadAccess`. */
export async function deckReadAccessFor(
	db: Db,
	deck: Pick<typeof decks.$inferSelect, 'ownerId' | 'visibility' | 'teamFolderId'>,
	readerId: string | null
): Promise<DeckReadResult> {
	return deckReadAccess(deck, readerId, await getDeckFiling(db, deck, readerId));
}

/**
 * The Team and folder a deck is filed in, for a page that has to say so; null when it is not filed.
 *
 * `teamCode` is for a link to the Team, which only a Member may follow, so it is returned **only when
 * `readerId` is on that Team**: anyone else who reaches the page (the creator, never on the Team again) is
 * told the deck is Team-only and where, not handed a code to try. Reading the deck at all has already
 * been decided by `deckReadAccessFor`.
 */
export async function getDeckTeamInfo(
	db: Db,
	deck: { teamFolderId: string | null },
	readerId: string | null = null
) {
	if (!deck.teamFolderId) return null;
	const [row] = await db
		.select({
			folderName: teamFolders.name,
			audience: teamFolders.audience,
			teamId: teamFolders.teamId,
			teamName: teams.name,
			teamCode: teams.code
		})
		.from(teamFolders)
		.innerJoin(teams, eq(teams.id, teamFolders.teamId))
		.where(eq(teamFolders.id, deck.teamFolderId));
	if (!row) return null;
	const member = readerId
		? (
				await db
					.select({ role: teamMembers.role })
					.from(teamMembers)
					.where(and(eq(teamMembers.teamId, row.teamId), eq(teamMembers.userId, readerId)))
			)[0]
		: undefined;
	return {
		folderName: row.folderName,
		audience: row.audience,
		teamName: row.teamName,
		teamCode: member ? row.teamCode : null
	};
}
