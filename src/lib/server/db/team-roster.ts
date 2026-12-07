/**
 * What the Teams pages read: your Teams, one Team for one of its Members, who is on it, and its open
 * Invites. Reads only; every write is `teams.ts`.
 *
 * **The roster is tiered by the reader's Role** (ticket 01, `can(role, 'see-full-roster')`):
 * - Owners and Competitors see everyone: all Owners, all Competitors, and Viewers paged and searchable;
 * - a Viewer sees the Owners and Competitors, **how many** Viewers there are, and themselves.
 * The tiering is applied here, in the query, not in the page: a Viewer's response never contains another
 * Viewer, so nothing a page forgets to hide can leak one.
 *
 * Only a username is ever returned for a person. No email, no id beyond what a form needs to act on them.
 * Owners and Competitors are listed whole, not paged: they are the people running a Team, and no cap says
 * how many there can be, so if a Team ever grows hundreds of them this is where to add a page.
 */
import { and, asc, count, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { normalizeShareCode } from '#lib/short-id.js';
import { can } from '#lib/teams/permissions.js';
import type { TeamRole } from '#lib/teams/roles.js';
import type { getDb } from './index.js';
import { getMemberRole } from './teams.js';
import { decks, teamFolders, teamInvites, teamMembers, teams, user } from './schema.js';

type Db = ReturnType<typeof getDb>;

export const ROSTER_PAGE_SIZE = 25;

export type RosterMember = {
	userId: string;
	username: string;
	role: TeamRole;
	joinedAt: Date;
	/**
	 * Decks they have filed in this Team's folders: what removing them would hand back. Only counted for an
	 * Owner reading, who is the only one who can remove anyone; `null` for every other reader.
	 */
	filedDecks: number | null;
};

/** The label for a person: their username, falling back to the name every account has. */
const label = sql<string>`coalesce(${user.username}, ${user.name})`;

/** Who runs each Team: its first Owner by join date. Correlated on `teams.id`, so it rides along in a query. */
const runBy = sql<string | null>`(
	select coalesce(u.username, u.name) from team_members o
	join user u on u.id = o.user_id
	where o.team_id = ${teams.id} and o.role = 'owner'
	order by o.joined_at, o.user_id limit 1)`;
const memberCount = sql<number>`(select count(*) from team_members m where m.team_id = ${teams.id})`;

/**
 * Teams `userId` is on, with their Role, who runs each, and how many people are on it: the `/teams` list.
 * One query: the two derived columns are correlated subqueries, so a Viewer on many Teams costs no more
 * round trips than an Owner of one.
 */
export async function listTeamsFor(db: Db, userId: string) {
	return db
		.select({
			code: teams.code,
			name: teams.name,
			role: teamMembers.role,
			runBy,
			members: memberCount
		})
		.from(teamMembers)
		.innerJoin(teams, eq(teams.id, teamMembers.teamId))
		.where(eq(teamMembers.userId, userId))
		.orderBy(asc(teams.name), asc(teams.id));
}

/**
 * The Team at `rawCode`, `userId`'s Role on it, who runs it and how many are on it, or null: no such Team,
 * or not on it. The same answer for both, so a code cannot be used to ask whether a Team exists.
 */
export async function getTeamForMember(db: Db, rawCode: string, userId: string) {
	const code = normalizeShareCode(rawCode);
	if (!code) return null;
	const [row] = await db
		.select({
			id: teams.id,
			code: teams.code,
			name: teams.name,
			role: teamMembers.role,
			runBy,
			members: memberCount
		})
		.from(teams)
		.innerJoin(teamMembers, and(eq(teamMembers.teamId, teams.id), eq(teamMembers.userId, userId)))
		.where(eq(teams.code, code));
	return row ?? null;
}

/** A Team's public code, from its id: to send someone to it after they joined. */
export async function getTeamCode(db: Db, teamId: string) {
	const [row] = await db.select({ code: teams.code }).from(teams).where(eq(teams.id, teamId));
	return row?.code ?? null;
}

const memberColumns = {
	userId: teamMembers.userId,
	username: label,
	role: teamMembers.role,
	joinedAt: teamMembers.joinedAt,
	filedDecks: sql<number | null>`null`
};

/** Escapes `%`, `_` and the escape character, so a search for `100%` finds that and not everything. */
const matchesName = (q: string) =>
	sql`${label} like ${`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`} escape '\\'`;

export type Roster = {
	owners: RosterMember[];
	competitors: RosterMember[];
	viewers: {
		/** Every Viewer on the Team, whatever the search, so the page can say how many there are. */
		total: number;
		/** The Viewers to list: a page of them for a runner; only the reader themselves for a Viewer. */
		items: RosterMember[];
		/** Matching the search. Equal to `total` when there is none. */
		matching: number;
		page: number;
		pages: number;
		/** False for a Viewer reading: they get the count and themselves, not a list to search or page. */
		listed: boolean;
	};
};

export async function getRoster(
	db: Db,
	teamId: string,
	reader: { id: string; role: TeamRole },
	options: { q?: string; page?: number } = {}
): Promise<Roster> {
	const roster = await readRoster(db, teamId, reader, options);
	if (!can(reader.role, 'remove-member')) return roster;
	return withFiledDecks(db, teamId, roster);
}

/** Adds each listed Member's filed-deck count in one grouped query, for the Owner who may remove them. */
async function withFiledDecks(db: Db, teamId: string, roster: Roster): Promise<Roster> {
	const everyone = [...roster.owners, ...roster.competitors, ...roster.viewers.items];
	const counts = new Map<string, number>();
	if (everyone.length > 0) {
		const folders = db
			.select({ id: teamFolders.id })
			.from(teamFolders)
			.where(eq(teamFolders.teamId, teamId));
		const rows = await db
			.select({ ownerId: decks.ownerId, n: count() })
			.from(decks)
			.where(
				and(
					inArray(decks.teamFolderId, folders),
					inArray(
						decks.ownerId,
						everyone.map((m) => m.userId)
					)
				)
			)
			.groupBy(decks.ownerId);
		for (const row of rows) counts.set(row.ownerId, row.n);
	}
	const add = (m: RosterMember): RosterMember => ({ ...m, filedDecks: counts.get(m.userId) ?? 0 });
	return {
		owners: roster.owners.map(add),
		competitors: roster.competitors.map(add),
		viewers: { ...roster.viewers, items: roster.viewers.items.map(add) }
	};
}

async function readRoster(
	db: Db,
	teamId: string,
	reader: { id: string; role: TeamRole },
	options: { q?: string; page?: number }
): Promise<Roster> {
	const ofRole = (...roles: TeamRole[]) =>
		db
			.select(memberColumns)
			.from(teamMembers)
			.innerJoin(user, eq(user.id, teamMembers.userId))
			.where(and(eq(teamMembers.teamId, teamId), inArray(teamMembers.role, roles)))
			.orderBy(asc(teamMembers.joinedAt), asc(teamMembers.userId));
	const [owners, competitors] = await Promise.all([ofRole('owner'), ofRole('competitor')]);

	const viewerRows = and(eq(teamMembers.teamId, teamId), eq(teamMembers.role, 'viewer'));
	const [{ total }] = await db.select({ total: count() }).from(teamMembers).where(viewerRows);

	if (!can(reader.role, 'see-full-roster')) {
		const items = await db
			.select(memberColumns)
			.from(teamMembers)
			.innerJoin(user, eq(user.id, teamMembers.userId))
			.where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, reader.id)));
		return {
			owners,
			competitors,
			viewers: {
				total,
				items,
				matching: total,
				page: 1,
				pages: 1,
				listed: false
			}
		};
	}

	const q = options.q?.trim() ?? '';
	const matches = q ? and(viewerRows, matchesName(q)) : viewerRows;
	const [{ matching }] = await db
		.select({ matching: count() })
		.from(teamMembers)
		.innerJoin(user, eq(user.id, teamMembers.userId))
		.where(matches);
	const pages = Math.max(1, Math.ceil(matching / ROSTER_PAGE_SIZE));
	const page = Math.min(Math.max(1, Math.floor(options.page ?? 1) || 1), pages);
	const items = await db
		.select(memberColumns)
		.from(teamMembers)
		.innerJoin(user, eq(user.id, teamMembers.userId))
		.where(matches)
		.orderBy(asc(label), asc(teamMembers.userId))
		.limit(ROSTER_PAGE_SIZE)
		.offset((page - 1) * ROSTER_PAGE_SIZE);
	return { owners, competitors, viewers: { total, items, matching, page, pages, listed: true } };
}

/** Open Invites, newest first. Owners only (`manage-invites`): anyone else gets `null`, not an empty list. */
export async function listOpenInvites(db: Db, actorId: string, teamId: string) {
	if (!can(await getMemberRole(db, teamId, actorId), 'manage-invites')) return null;
	return db
		.select({
			code: teamInvites.code,
			role: teamInvites.role,
			expiresAt: teamInvites.expiresAt,
			createdAt: teamInvites.createdAt
		})
		.from(teamInvites)
		.where(
			and(
				eq(teamInvites.teamId, teamId),
				isNull(teamInvites.redeemedAt),
				isNull(teamInvites.revokedAt),
				gt(teamInvites.expiresAt, new Date())
			)
		)
		.orderBy(sql`${teamInvites.createdAt} desc`, asc(teamInvites.code));
}

/** How many Owners a Team has: whether the reader is the last one (they cannot leave, and say so). */
export async function countOwners(db: Db, teamId: string) {
	const [row] = await db
		.select({ n: count() })
		.from(teamMembers)
		.where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.role, 'owner')));
	return row?.n ?? 0;
}
