/**
 * Teams data access: creating a Team, its Invites, who is on it in which Role, and how it ends
 * (`docs/wayfinder/teams/tickets/01-*`, `docs/adr/0005`). The only place route code writes the Teams
 * tables.
 *
 * **Every function takes the acting user and re-derives their Role from `team_members`**, then asks
 * `can()` (`#lib/teams/permissions.ts`). Nothing trusts a Role a form posted, and no caller compares
 * Role strings; a refusal comes back as `{ ok: false, reason, message }` for the caller to show, never a
 * thrown error.
 *
 * **D1 has no multi-statement transaction here**, so each invariant that two concurrent requests could
 * break is held by a *single conditional statement*, which D1 runs atomically:
 * - a Team keeps an Owner: the `DELETE` or `UPDATE` that would remove the last one carries
 *   `... AND (select count(*) of Owners) > 1`, so of two Owners demoting each other, one matches no row;
 * - an Invite is used once: `UPDATE ... WHERE redeemed_at IS NULL AND revoked_at IS NULL AND
 *   expires_at > now RETURNING`, so the second of two clicks gets nothing back.
 * The two soft caps (5 Teams, 200 Invites) insert and then recount, and take their own row back if the
 * count went over: two racing requests can both fail, never both succeed.
 *
 * What is not atomic is unfiling a departing Member's decks, which follows the removal as its own
 * statement. In between, the Team's other Members could still read the deck; nothing is lost or exposed
 * to anyone new, and the next request sees it unfiled.
 */
import { and, count, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import {
	countsTowardTeamCap,
	INVITE_CAP,
	INVITE_TTL_MS,
	TEAM_CAP,
	cleanTeamName
} from '#lib/teams/limits.js';
import { can } from '#lib/teams/permissions.js';
import type { TeamRole } from '#lib/teams/roles.js';
import { normalizeShareCode } from '#lib/short-id.js';
import type { getDb } from './index.js';
import { freshCodeFor } from './share-codes.js';
import { decks, teamFolders, teamInvites, teamMembers, teams, user } from './schema.js';

type Db = ReturnType<typeof getDb>;

export type TeamFailure =
	| 'invalid-name'
	| 'team-cap'
	| 'invite-cap'
	| 'invalid-invite'
	| 'forbidden'
	| 'not-found'
	| 'last-owner'
	| 'not-empty';
export type Failure = { ok: false; reason: TeamFailure; message: string };
const fail = (reason: TeamFailure, message: string): Failure => ({ ok: false, reason, message });

const FORBIDDEN = fail('forbidden', 'You can’t do that on this team');
/** Said for every invite that does not work, whatever the cause: used, revoked, expired, never existed,
 * its team deleted. One answer, so a stranger learns nothing from which it was. */
const INVALID_INVITE = fail('invalid-invite', 'This invite isn’t valid');

/** The Role `userId` holds on `teamId`, or null: not a Member. */
export async function getMemberRole(db: Db, teamId: string, userId: string) {
	const [row] = await db
		.select({ role: teamMembers.role })
		.from(teamMembers)
		.where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)));
	return row?.role ?? null;
}

/** Memberships that count toward the cap: Owner and Competitor. */
async function capCount(db: Db, userId: string) {
	const [row] = await db
		.select({ n: count() })
		.from(teamMembers)
		.where(and(eq(teamMembers.userId, userId), ne(teamMembers.role, 'viewer')));
	return row?.n ?? 0;
}

/** Who runs a Team, for the line that tells two same-named Teams apart: its first Owner by join date. */
export async function getTeamRunBy(db: Db, teamId: string) {
	const [row] = await db
		.select({ username: user.username, name: user.name })
		.from(teamMembers)
		.innerJoin(user, eq(user.id, teamMembers.userId))
		.where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.role, 'owner')))
		.orderBy(teamMembers.joinedAt)
		.limit(1);
	return row ? (row.username ?? row.name) : null;
}

/** Decks `userId` has filed in `teamId`'s folders: what leaving, removal or deletion hands back. */
export async function countFiledDecks(db: Db, teamId: string, userId?: string) {
	const folderIds = db
		.select({ id: teamFolders.id })
		.from(teamFolders)
		.where(eq(teamFolders.teamId, teamId));
	const [row] = await db
		.select({ n: count() })
		.from(decks)
		.where(
			and(inArray(decks.teamFolderId, folderIds), userId ? eq(decks.ownerId, userId) : undefined)
		);
	return row?.n ?? 0;
}

// ---- Creating a Team

export async function createTeam(db: Db, userId: string, rawName: unknown) {
	const cleaned = cleanTeamName(rawName);
	if (!cleaned.ok) return fail('invalid-name', cleaned.message);
	if ((await capCount(db, userId)) >= TEAM_CAP) {
		return fail('team-cap', `You can be an Owner or Competitor on ${TEAM_CAP} teams at once`);
	}

	const [team] = await db
		.insert(teams)
		.values({ code: await freshCodeFor(db, teams.code), name: cleaned.name })
		.returning();
	await db.insert(teamMembers).values({ teamId: team.id, userId, role: 'owner' });

	// Recount: a second request in another tab may have slipped in between the check and the insert.
	if ((await capCount(db, userId)) > TEAM_CAP) {
		await db.delete(teams).where(eq(teams.id, team.id));
		return fail('team-cap', `You can be an Owner or Competitor on ${TEAM_CAP} teams at once`);
	}
	return { ok: true as const, team };
}

// ---- Invites

/** An open Invite: not used, not revoked, not past its expiry. */
const open = (now: Date) =>
	and(
		isNull(teamInvites.redeemedAt),
		isNull(teamInvites.revokedAt),
		gt(teamInvites.expiresAt, now)
	);

async function openInviteCount(db: Db, teamId: string) {
	const [row] = await db
		.select({ n: count() })
		.from(teamInvites)
		.where(and(eq(teamInvites.teamId, teamId), open(new Date())));
	return row?.n ?? 0;
}

export async function createInvite(db: Db, actorId: string, teamId: string, role: TeamRole) {
	if (!can(await getMemberRole(db, teamId, actorId), 'manage-invites')) return FORBIDDEN;
	const capMessage = `A team can have ${INVITE_CAP} open invites at once. Revoke some, or wait for them to expire`;
	if ((await openInviteCount(db, teamId)) >= INVITE_CAP) return fail('invite-cap', capMessage);

	const now = Date.now();
	const [invite] = await db
		.insert(teamInvites)
		.values({
			code: await freshCodeFor(db, teamInvites.code),
			teamId,
			role,
			createdBy: actorId,
			expiresAt: new Date(now + INVITE_TTL_MS)
		})
		.returning();
	if ((await openInviteCount(db, teamId)) > INVITE_CAP) {
		await db.delete(teamInvites).where(eq(teamInvites.code, invite.code));
		return fail('invite-cap', capMessage);
	}
	return { ok: true as const, invite };
}

/** Revokes an Invite that has not been used. Revoking one already used or revoked is not an error. */
export async function revokeInvite(db: Db, actorId: string, teamId: string, code: string) {
	if (!can(await getMemberRole(db, teamId, actorId), 'manage-invites')) return FORBIDDEN;
	await db
		.update(teamInvites)
		.set({ revokedAt: new Date() })
		.where(
			and(
				eq(teamInvites.code, code),
				eq(teamInvites.teamId, teamId),
				isNull(teamInvites.redeemedAt),
				isNull(teamInvites.revokedAt)
			)
		);
	return { ok: true as const };
}

/**
 * What someone holding an Invite may see before they accept: the Team's name, who runs it, and the Role on
 * offer. Nothing else: no roster, no decks. `null` for every Invite that does not work, for whatever
 * reason, so the page cannot be used to ask whether a Team exists.
 */
export async function previewInvite(db: Db, rawCode: string) {
	const code = normalizeShareCode(rawCode);
	if (!code) return null;
	const [row] = await db
		.select({ role: teamInvites.role, teamId: teamInvites.teamId, teamName: teams.name })
		.from(teamInvites)
		.innerJoin(teams, eq(teams.id, teamInvites.teamId))
		.where(and(eq(teamInvites.code, code), open(new Date())));
	if (!row) return null;
	return { role: row.role, teamName: row.teamName, runBy: await getTeamRunBy(db, row.teamId) };
}

/**
 * Accepts an Invite: the signed-in user joins in the Role it offers.
 *
 * Already on the Team: a no-op that spends nothing and **never changes the Role**; an Invite only ever
 * creates a membership. At the Team cap (Owner and Competitor Invites only): refused, and the Invite is
 * left unspent. Otherwise one conditional `UPDATE ... RETURNING` spends it, so of two simultaneous
 * redeemers exactly one gets the row.
 */
export async function redeemInvite(db: Db, userId: string, rawCode: string) {
	const code = normalizeShareCode(rawCode);
	if (!code) return INVALID_INVITE;

	const [invite] = await db
		.select()
		.from(teamInvites)
		.where(and(eq(teamInvites.code, code), open(new Date())));
	if (!invite) return INVALID_INVITE;

	const existing = await getMemberRole(db, invite.teamId, userId);
	if (existing) {
		return { ok: true as const, teamId: invite.teamId, role: existing, joined: false as const };
	}
	const capFailure = fail(
		'team-cap',
		`You can be an Owner or Competitor on ${TEAM_CAP} teams at once. This invite is still unused`
	);
	if (countsTowardTeamCap(invite.role) && (await capCount(db, userId)) >= TEAM_CAP)
		return capFailure;

	const [spent] = await db
		.update(teamInvites)
		.set({ redeemedAt: new Date(), redeemedBy: userId })
		.where(and(eq(teamInvites.code, code), open(new Date())))
		.returning({ teamId: teamInvites.teamId, role: teamInvites.role });
	if (!spent) return INVALID_INVITE; // someone else got there first

	await db
		.insert(teamMembers)
		.values({ teamId: spent.teamId, userId, role: spent.role })
		.onConflictDoNothing();

	if (countsTowardTeamCap(spent.role) && (await capCount(db, userId)) > TEAM_CAP) {
		// Raced past the cap by another join: undo both halves, so the Invite is unspent as promised.
		await db
			.delete(teamMembers)
			.where(and(eq(teamMembers.teamId, spent.teamId), eq(teamMembers.userId, userId)));
		await db
			.update(teamInvites)
			.set({ redeemedAt: null, redeemedBy: null })
			.where(eq(teamInvites.code, code));
		return capFailure;
	}
	return { ok: true as const, teamId: spent.teamId, role: spent.role, joined: true as const };
}

// ---- Roles, leaving, removal

/** True unless the row it guards is an Owner and the only one left. Appended to a statement's WHERE. */
const notTheLastOwner = (teamId: string) =>
	sql`(${teamMembers.role} <> 'owner' or (select count(*) from team_members o where o.team_id = ${teamId} and o.role = 'owner') > 1)`;

const LAST_OWNER = fail(
	'last-owner',
	'A team always needs an Owner. Make someone else an Owner first, or delete the team'
);

/**
 * Changes a Member's Role. Owner only. Demoting the last Owner is refused by the statement itself.
 *
 * A demoted Competitor's decks stay filed: they can still read them and can take them out (ticket 04);
 * nothing they made is moved without their say.
 */
export async function changeRole(
	db: Db,
	actorId: string,
	teamId: string,
	targetId: string,
	role: TeamRole
) {
	if (!can(await getMemberRole(db, teamId, actorId), 'change-role')) return FORBIDDEN;
	const [changed] = await db
		.update(teamMembers)
		.set({ role })
		.where(
			and(
				eq(teamMembers.teamId, teamId),
				eq(teamMembers.userId, targetId),
				role === 'owner' ? undefined : notTheLastOwner(teamId)
			)
		)
		.returning({ userId: teamMembers.userId });
	if (changed) return { ok: true as const };
	// Nothing matched: either not a Member, or the last-Owner guard held. Say which.
	return (await getMemberRole(db, teamId, targetId))
		? LAST_OWNER
		: fail('not-found', 'They’re not on this team');
}

/**
 * Removes a Member, or lets the actor leave (`targetId === actorId`): the same write. Owners remove
 * others; anyone leaves. The last Owner cannot go either way. The leaver's decks return **unfiled to
 * their own space**, with their own visibility (ADR 0005), and the count is returned so the caller can say so.
 */
export async function removeMember(db: Db, actorId: string, teamId: string, targetId: string) {
	const actorRole = await getMemberRole(db, teamId, actorId);
	const allowed = actorId === targetId ? can(actorRole, 'leave') : can(actorRole, 'remove-member');
	if (!allowed) return FORBIDDEN;

	const [removed] = await db
		.delete(teamMembers)
		.where(
			and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, targetId), notTheLastOwner(teamId))
		)
		.returning({ userId: teamMembers.userId });
	if (!removed) {
		return (await getMemberRole(db, teamId, targetId))
			? LAST_OWNER
			: fail('not-found', 'They’re not on this team');
	}

	const folderIds = db
		.select({ id: teamFolders.id })
		.from(teamFolders)
		.where(eq(teamFolders.teamId, teamId));
	const unfiled = await db
		.update(decks)
		.set({ teamFolderId: null })
		.where(and(eq(decks.ownerId, targetId), inArray(decks.teamFolderId, folderIds)))
		.returning({ id: decks.id });
	return { ok: true as const, unfiledDecks: unfiled.length };
}

/**
 * Deletes a Team: its folders, Members and Invites go; every deck in them returns **unfiled to its creator**
 * (the foreign keys do it: `team_folder_id` is `SET NULL`). No deck, version, Guide or Bookmark is lost.
 */
export async function deleteTeam(db: Db, actorId: string, teamId: string) {
	if (!can(await getMemberRole(db, teamId, actorId), 'delete-team')) return FORBIDDEN;
	const unfiledDecks = await countFiledDecks(db, teamId);
	await db.delete(teams).where(eq(teams.id, teamId));
	return { ok: true as const, unfiledDecks };
}

/** Renames a Team. Owner only. */
export async function renameTeam(db: Db, actorId: string, teamId: string, rawName: unknown) {
	if (!can(await getMemberRole(db, teamId, actorId), 'rename-team')) return FORBIDDEN;
	const cleaned = cleanTeamName(rawName);
	if (!cleaned.ok) return fail('invalid-name', cleaned.message);
	await db.update(teams).set({ name: cleaned.name }).where(eq(teams.id, teamId));
	return { ok: true as const, name: cleaned.name };
}

// ---- Account deletion

/**
 * What deleting an account does to the user's Teams, and the one thing that stops it.
 *
 * - **Last Owner of a Team that has other Members:** blocks. They promote someone or delete the Team first.
 * - **Only Member of a Team:** that Team is deleted with them; nobody else is affected.
 * - **Anything else** (a Competitor, a Viewer, one of several Owners): they simply leave. Their decks go with
 *   the account, as they always did; the Team's folders stay, `created_by` set null.
 */
export async function prepareAccountDeletion(db: Db, userId: string) {
	const mine = await db
		.select({ teamId: teamMembers.teamId, role: teamMembers.role, name: teams.name })
		.from(teamMembers)
		.innerJoin(teams, eq(teams.id, teamMembers.teamId))
		.where(eq(teamMembers.userId, userId));

	const blocking: string[] = [];
	const alone: string[] = [];
	for (const team of mine) {
		const [{ members }] = await db
			.select({ members: count() })
			.from(teamMembers)
			.where(eq(teamMembers.teamId, team.teamId));
		if (members === 1) {
			alone.push(team.teamId);
			continue;
		}
		if (team.role !== 'owner') continue;
		const [{ owners }] = await db
			.select({ owners: count() })
			.from(teamMembers)
			.where(and(eq(teamMembers.teamId, team.teamId), eq(teamMembers.role, 'owner')));
		if (owners === 1) blocking.push(team.name);
	}
	if (blocking.length > 0) {
		return {
			ok: false as const,
			blocking,
			message: `You're the only Owner of ${blocking.map((name) => `“${name}”`).join(', ')}. Make someone else an Owner, or delete the team, before deleting your account`
		};
	}
	if (alone.length > 0) await db.delete(teams).where(inArray(teams.id, alone));
	return { ok: true as const, deletedTeams: alone.length };
}
