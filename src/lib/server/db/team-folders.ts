/**
 * Team Folders: the writes that create, change and fill them, and the reads the team's Decks page needs
 * (`docs/wayfinder/teams/tickets/06-*`, ADR 0005). Roster, Invites and the end of a Team are `teams.ts`.
 *
 * **Every write re-derives the actor's Role from `team_members` and asks `can()`** (or `canFileDeck`,
 * `canDeleteFolder`, `canSetAudience`), as `teams.ts` does, and answers `{ ok: false, reason, message }`.
 *
 * **Filing is the one write that touches two columns, and it keeps the rule they share:** a deck is in at
 * most one of a personal folder and a Team Folder. Filing sets `team_folder_id` and clears `folder_id` in
 * the same statement; taking a deck out clears `team_folder_id` (landing it unfiled), and
 * `moveDeckToFolder` (personal folders) clears it too.
 *
 * **Two rules need "is it empty?" and a count would race**: a Competitor may delete, or re-aim, only a
 * folder with no decks in it, and between counting and writing a teammate could file one. So for anyone but
 * an Owner the statement itself carries `AND NOT EXISTS (a deck in it)`, as the last-Owner guard in
 * `teams.ts` carries its own. An Owner is not so bound, so their write needs no such clause.
 */
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { legendRefsFromJson } from '#lib/decks/schema.js';
import { diffVersions, isEmptyDiff } from '#lib/decks/version-diff.js';
import { cleanFolderName } from '#lib/teams/limits.js';
import {
	can,
	canDeleteFolder,
	canFileDeck,
	canReadFolder,
	canSetAudience
} from '#lib/teams/permissions.js';
import { FOLDER_AUDIENCES, type TeamRole } from '#lib/teams/roles.js';
import type { getDb } from './index.js';
import { decks, deckVersions, teamFolders, teamMembers, teams, user } from './schema.js';
import { getMemberRole, type Failure } from './teams.js';

type Db = ReturnType<typeof getDb>;

const fail = (reason: Failure['reason'], message: string): Failure => ({
	ok: false,
	reason,
	message
});
const FORBIDDEN = fail('forbidden', 'You can’t do that on this team');
const NO_FOLDER = fail('not-found', 'That folder isn’t on this team');
const NO_DECK = fail('not-found', 'That deck isn’t yours to file');

/** A folder, only if it belongs to this Team: a folder id from a form is never trusted to be in it. */
async function folderOf(db: Db, teamId: string, folderId: unknown) {
	if (typeof folderId !== 'string') return null;
	const [row] = await db
		.select()
		.from(teamFolders)
		.where(and(eq(teamFolders.id, folderId), eq(teamFolders.teamId, teamId)));
	return row ?? null;
}

async function deckCount(db: Db, folderId: string) {
	const [row] = await db.select({ n: count() }).from(decks).where(eq(decks.teamFolderId, folderId));
	return row?.n ?? 0;
}

/** True while no deck is filed in the folder. Appended to a statement's WHERE for non-Owners. */
const folderIsEmpty = sql`not exists (select 1 from decks d where d.team_folder_id = team_folders.id)`;

// ---- Folders

export async function createTeamFolder(
	db: Db,
	actorId: string,
	teamId: string,
	rawName: unknown,
	rawAudience: unknown
) {
	if (!can(await getMemberRole(db, teamId, actorId), 'create-folder')) return FORBIDDEN;
	const name = cleanFolderName(rawName);
	if (!name.ok) return fail('invalid-name', name.message);
	const audience = FOLDER_AUDIENCES.find((a) => a === rawAudience);
	if (!audience) return fail('invalid-name', 'Pick who can see this folder');
	const [folder] = await db
		.insert(teamFolders)
		.values({ teamId, name: name.name, audience, createdBy: actorId })
		.returning();
	return { ok: true as const, folder };
}

export async function renameTeamFolder(
	db: Db,
	actorId: string,
	teamId: string,
	folderId: unknown,
	rawName: unknown
) {
	if (!can(await getMemberRole(db, teamId, actorId), 'rename-folder')) return FORBIDDEN;
	const name = cleanFolderName(rawName);
	if (!name.ok) return fail('invalid-name', name.message);
	const folder = await folderOf(db, teamId, folderId);
	if (!folder) return NO_FOLDER;
	await db.update(teamFolders).set({ name: name.name }).where(eq(teamFolders.id, folder.id));
	return { ok: true as const };
}

/**
 * Deletes a folder. An Owner may delete one with decks in it, and they go back **unfiled to their
 * creators** (the foreign key does it); anyone else only an empty one.
 */
export async function deleteTeamFolder(db: Db, actorId: string, teamId: string, folderId: unknown) {
	const role = await getMemberRole(db, teamId, actorId);
	const folder = role ? await folderOf(db, teamId, folderId) : null;
	if (!role) return FORBIDDEN;
	if (!folder) return NO_FOLDER;

	const decksIn = await deckCount(db, folder.id);
	if (!canDeleteFolder(role, decksIn)) {
		return can(role, 'delete-empty-folder')
			? fail('forbidden', 'Only an Owner can delete a folder that has decks in it')
			: FORBIDDEN;
	}
	const deleted = await db
		.delete(teamFolders)
		.where(and(eq(teamFolders.id, folder.id), role === 'owner' ? undefined : folderIsEmpty))
		.returning({ id: teamFolders.id });
	if (deleted.length === 0) {
		return fail('not-empty', 'A deck was just filed in that folder, so it can’t be deleted');
	}
	return { ok: true as const, unfiledDecks: decksIn };
}

/** Changes who can read a folder. An Owner any time; anyone else only while it is empty. */
export async function setFolderAudience(
	db: Db,
	actorId: string,
	teamId: string,
	folderId: unknown,
	rawAudience: unknown
) {
	const role = await getMemberRole(db, teamId, actorId);
	if (!role) return FORBIDDEN;
	const audience = FOLDER_AUDIENCES.find((a) => a === rawAudience);
	if (!audience) return fail('invalid-name', 'Pick who can see this folder');
	const folder = await folderOf(db, teamId, folderId);
	if (!folder) return NO_FOLDER;

	if (!canSetAudience(role, await deckCount(db, folder.id))) {
		return can(role, 'set-audience-empty-folder')
			? fail('forbidden', 'Only an Owner can change who sees a folder that has decks in it')
			: FORBIDDEN;
	}
	const changed = await db
		.update(teamFolders)
		.set({ audience })
		.where(and(eq(teamFolders.id, folder.id), role === 'owner' ? undefined : folderIsEmpty))
		.returning({ id: teamFolders.id });
	if (changed.length === 0) {
		return fail('not-empty', 'A deck was just filed in that folder, so who sees it can’t change');
	}
	return { ok: true as const };
}

// ---- Filing

/**
 * Files one of **your own** decks in a Team Folder. Nobody files someone else's deck, an Owner included
 * (ADR 0005). The statement carries the checks that can change under it (it is your deck; you are an Owner
 * or Competitor of that folder's Team *now*), so removing someone while they file cannot leave their deck
 * filed in a Team they are no longer on.
 */
export async function fileDeck(db: Db, actorId: string, deckId: unknown, folderId: unknown) {
	if (typeof deckId !== 'string' || typeof folderId !== 'string') return NO_DECK;
	const [deck] = await db
		.select({ ownerId: decks.ownerId })
		.from(decks)
		.where(eq(decks.id, deckId));
	if (!deck || deck.ownerId !== actorId) return NO_DECK;
	const [folder] = await db
		.select({ teamId: teamFolders.teamId })
		.from(teamFolders)
		.where(eq(teamFolders.id, folderId));
	if (!folder) return NO_FOLDER;
	const role = await getMemberRole(db, folder.teamId, actorId);
	if (!canFileDeck(role, { isCreator: true, into: 'team-folder' })) return FORBIDDEN;

	const filed = await db
		.update(decks)
		.set({ teamFolderId: folderId, folderId: null })
		.where(
			and(
				eq(decks.id, deckId),
				eq(decks.ownerId, actorId),
				sql`exists (select 1 from team_members m join team_folders f on f.team_id = m.team_id
					where f.id = ${folderId} and m.user_id = ${actorId} and m.role in ('owner', 'competitor'))`
			)
		)
		.returning({ id: decks.id });
	return filed.length > 0 ? { ok: true as const } : FORBIDDEN;
}

/**
 * Takes your own deck out of whatever Team Folder it is in. **Any Role may**, a Viewer demoted since filing
 * included: a deck must never be stuck somewhere its creator can no longer reach. It lands unfiled, with
 * the visibility it always had (ADR 0005). Idempotent: a deck already out is not an error.
 */
export async function unfileDeck(db: Db, actorId: string, deckId: unknown) {
	if (typeof deckId !== 'string') return NO_DECK;
	const out = await db
		.update(decks)
		.set({ teamFolderId: null })
		.where(and(eq(decks.id, deckId), eq(decks.ownerId, actorId)))
		.returning({ id: decks.id });
	return out.length > 0 ? { ok: true as const } : NO_DECK;
}

// ---- Reads

/** The folders this Role may read in a Team, each with how many decks are filed in it. */
export async function listTeamFolders(db: Db, teamId: string, role: TeamRole) {
	const rows = await db
		.select({
			id: teamFolders.id,
			name: teamFolders.name,
			audience: teamFolders.audience,
			decks: sql<number>`(select count(*) from decks d where d.team_folder_id = team_folders.id)`
		})
		.from(teamFolders)
		.where(eq(teamFolders.teamId, teamId))
		.orderBy(sql`${teamFolders.name} collate nocase`, teamFolders.id);
	// A Viewer is not shown a folder they may not read, nor how many decks it holds.
	return rows.filter((folder) => canReadFolder(role, folder.audience));
}

/** Decks listed on the Decks page, newest save first. The cap is a guard, not a feature: no page of it is built. */
const DECK_LIST_LIMIT = 300;

/** The newest `deck_versions` value of one column, for the deck in this row. */
const latest = (column: string) =>
	sql<
		string | null
	>`(select v.${sql.raw(column)} from deck_versions v where v.deck_id = ${decks.id} order by v.saved_at desc limit 1)`;

/**
 * Every deck filed in a folder this Role may read, with who made it and its latest card count and Legends.
 * The audience filter is in the query (a subquery over the Team's folders, so no list of ids is bound),
 * so a Viewer's response cannot contain a deck from an Owners-and-Competitors folder whatever the page does.
 */
export async function listTeamDecks(db: Db, teamId: string, role: TeamRole) {
	const readable = db
		.select({ id: teamFolders.id })
		.from(teamFolders)
		.where(
			and(
				eq(teamFolders.teamId, teamId),
				can(role, 'see-full-roster') ? undefined : eq(teamFolders.audience, 'everyone')
			)
		);
	const savedAt = sql<
		number | null
	>`(select max(v.saved_at) from deck_versions v where v.deck_id = ${decks.id})`;
	const rows = await db
		.select({
			id: decks.id,
			shareCode: decks.shareCode,
			name: decks.name,
			ownerId: decks.ownerId,
			ownerName: sql<string>`coalesce(${user.username}, ${user.name})`,
			folderId: decks.teamFolderId,
			entries: latest('entries'),
			legends: latest('legends'),
			savedAt
		})
		.from(decks)
		.innerJoin(user, eq(user.id, decks.ownerId))
		.where(inArray(decks.teamFolderId, readable))
		.orderBy(desc(savedAt), desc(decks.id))
		.limit(DECK_LIST_LIMIT);

	return rows.map((row) => {
		const entries = row.entries ? (JSON.parse(row.entries) as { quantity: number }[]) : [];
		return {
			id: row.id,
			shareCode: row.shareCode,
			name: row.name,
			ownerId: row.ownerId,
			ownerName: row.ownerName,
			folderId: row.folderId as string,
			cardCount: entries.reduce((sum, entry) => sum + entry.quantity, 0),
			legends: legendRefsFromJson(row.legends ? JSON.parse(row.legends) : []),
			savedAt: row.savedAt === null ? null : new Date(row.savedAt)
		};
	});
}

/**
 * The newest edits to the Team's decks: who, which deck, when, and how many cards in and out. Built on the
 * same diff as a deck's own History tab (`version-diff.ts`), so a change reads the same in both.
 *
 * **The author is the deck's creator, by derivation rather than a new column.** In Phase A nobody edits
 * someone else's deck (ticket 01), so every version of a deck was saved by the person whose deck it is. If
 * co-editing ever lands, the version row needs its own author, and this is the one place that assumes it.
 * A deck's first version (its creation, an empty list) and a save that changed nothing are not changes.
 */
export async function listRecentChanges(db: Db, teamId: string, role: TeamRole, limit = 8) {
	const readable = db
		.select({ id: teamFolders.id })
		.from(teamFolders)
		.where(
			and(
				eq(teamFolders.teamId, teamId),
				can(role, 'see-full-roster') ? undefined : eq(teamFolders.audience, 'everyone')
			)
		);
	const before = (column: string) =>
		sql<
			string | null
		>`(select p.${sql.raw(column)} from deck_versions p where p.deck_id = ${deckVersions.deckId} and p.saved_at < ${deckVersions.savedAt} order by p.saved_at desc limit 1)`;
	// Over-fetched: some rows are creations or no-ops and drop out below.
	const rows = await db
		.select({
			versionId: deckVersions.id,
			deckId: decks.id,
			deckName: decks.name,
			shareCode: decks.shareCode,
			ownerName: sql<string>`coalesce(${user.username}, ${user.name})`,
			savedAt: deckVersions.savedAt,
			entries: deckVersions.entries,
			legends: deckVersions.legends,
			sideboard: deckVersions.sideboard,
			prevEntries: before('entries'),
			prevLegends: before('legends'),
			prevSideboard: before('sideboard')
		})
		.from(deckVersions)
		.innerJoin(decks, eq(decks.id, deckVersions.deckId))
		.innerJoin(user, eq(user.id, decks.ownerId))
		.where(inArray(decks.teamFolderId, readable))
		.orderBy(desc(deckVersions.savedAt), desc(deckVersions.id))
		.limit(limit * 4);

	const changes = [];
	for (const row of rows) {
		if (row.prevEntries === null) continue; // the deck's creation
		const diff = diffVersions(
			{
				entries: JSON.parse(row.prevEntries),
				legends: legendRefsFromJson(JSON.parse(row.prevLegends ?? '[]')),
				sideboard: JSON.parse(row.prevSideboard ?? '[]')
			},
			{
				entries: row.entries,
				legends: legendRefsFromJson(row.legends),
				sideboard: row.sideboard
			}
		);
		if (isEmptyDiff(diff)) continue;
		let plus = 0;
		let minus = 0;
		for (const entry of [...diff.entries, ...diff.sideboard]) {
			if (entry.kind === 'added') plus += entry.quantity;
			else if (entry.kind === 'removed') minus += entry.quantity;
			else if (entry.to > entry.from) plus += entry.to - entry.from;
			else minus += entry.from - entry.to;
		}
		changes.push({
			versionId: row.versionId,
			deckId: row.deckId,
			deckName: row.deckName,
			shareCode: row.shareCode,
			ownerName: row.ownerName,
			savedAt: row.savedAt,
			plus,
			minus,
			legendsChanged: diff.legendsAdded.length > 0 || diff.legendsRemoved.length > 0
		});
		if (changes.length === limit) break;
	}
	return changes;
}

/**
 * Every Team Folder of the Teams `userId` is on, with the Team's name and the person's Role there: what My
 * Decks needs for its Folder picker (`canFile`) and for the Team-only pill on a deck already filed.
 */
export async function listMyTeamFolders(db: Db, userId: string) {
	const rows = await db
		.select({
			id: teamFolders.id,
			name: teamFolders.name,
			teamName: teams.name,
			teamCode: teams.code,
			// Two Teams can share a name; who runs it is what tells the picker's groups apart.
			runBy: sql<string | null>`(
				select coalesce(u.username, u.name) from team_members o join user u on u.id = o.user_id
				where o.team_id = ${teams.id} and o.role = 'owner' order by o.joined_at, o.user_id limit 1)`,
			role: teamMembers.role
		})
		.from(teamMembers)
		.innerJoin(teams, eq(teams.id, teamMembers.teamId))
		.innerJoin(teamFolders, eq(teamFolders.teamId, teams.id))
		.where(eq(teamMembers.userId, userId))
		.orderBy(sql`${teams.name} collate nocase`, teams.id, sql`${teamFolders.name} collate nocase`);
	return rows.map(({ role, ...folder }) => ({
		...folder,
		canFile: canFileDeck(role, { isCreator: true, into: 'team-folder' })
	}));
}

/** Your decks that are not in any Team Folder: what a Team's Decks page offers to file. */
export async function listUnfiledDecks(db: Db, userId: string) {
	return db
		.select({ id: decks.id, name: decks.name })
		.from(decks)
		.where(and(eq(decks.ownerId, userId), sql`${decks.teamFolderId} is null`))
		.orderBy(sql`${decks.name} collate nocase`, decks.id);
}
