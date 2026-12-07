/**
 * Melee Links: an account's self-declared claims on Melee usernames (`CONTEXT.md`, ticket 07 for the decisions
 * and ticket 14 for this). The only place route code writes `melee_links` and `melee_link_disputes`.
 *
 * Nothing here proves anything: a claim is a claim. What keeps that from being a free-for-all is arithmetic the
 * database does, and a person who rules on the rest:
 * - **a name has one holder**: the primary key is the lowercased username, so of two simultaneous claims
 *   exactly one inserts (`onConflictDoNothing ... returning`);
 * - **an account holds at most `MELEE_LINK_CAP`**: insert, recount, take the row back if the count went over, the
 *   same soft-cap pattern as `teams.ts`, so two racing claims can both fail but never both succeed;
 * - **a contested name is the operator's call** (`scripts/melee-links.ts`): a dispute is recorded and the link is
 *   marked, never moved by the site itself.
 */
import { and, count, countDistinct, eq, isNull, sql } from 'drizzle-orm';
import {
	cleanMeleeUsername,
	DISPUTE_CAP,
	DISPUTE_NOTE_MAX,
	MELEE_LINK_CAP
} from '#lib/melee/links.js';
import type { getDb } from './index.js';
import { meleeLinkDisputes, meleeLinks, players, standings, teamMembers, user } from './schema.js';

type Db = ReturnType<typeof getDb>;

export type LinkFailure = {
	ok: false;
	reason: 'invalid' | 'cap' | 'taken' | 'not-found' | 'own' | 'dispute-cap';
	message: string;
};
const fail = (reason: LinkFailure['reason'], message: string): LinkFailure => ({
	ok: false,
	reason,
	message
});

/** Events we hold results for under a username: the typo check on a claim, and what a link is worth. */
export async function countEventsFor(db: Db, key: string) {
	const [row] = await db
		.select({ n: countDistinct(standings.tournamentId) })
		.from(standings)
		.innerJoin(players, eq(players.id, standings.playerId))
		.where(sql`lower(${players.username}) = ${key}`);
	return row?.n ?? 0;
}

async function linkCount(db: Db, userId: string) {
	const [row] = await db
		.select({ n: count() })
		.from(meleeLinks)
		.where(eq(meleeLinks.userId, userId));
	return row?.n ?? 0;
}

/** An account's own links, each with how many events we hold under it, oldest first. */
export async function listMeleeLinks(db: Db, userId: string) {
	const rows = await db
		.select({
			username: meleeLinks.username,
			displayUsername: meleeLinks.displayUsername,
			claimedAt: meleeLinks.claimedAt,
			disputed: sql<number>`${meleeLinks.disputedAt} is not null`
		})
		.from(meleeLinks)
		.where(eq(meleeLinks.userId, userId))
		.orderBy(meleeLinks.claimedAt, meleeLinks.username);
	return Promise.all(
		rows.map(async (row) => ({
			name: row.displayUsername,
			key: row.username,
			claimedAt: row.claimedAt,
			disputed: Boolean(row.disputed),
			events: await countEventsFor(db, row.username)
		}))
	);
}

/**
 * Claims a Melee username for an account. First claim wins. A name already held by **someone else** is refused
 * with `taken` (the page offers to dispute it); one already held by **this** account is a quiet success, so a
 * double click is not an error.
 */
export async function claimMeleeLink(db: Db, userId: string, raw: unknown) {
	const name = cleanMeleeUsername(raw);
	if (!name.ok) return fail('invalid', name.message);
	const capMessage = `You can link ${MELEE_LINK_CAP} Melee usernames. Remove one first`;
	if ((await linkCount(db, userId)) >= MELEE_LINK_CAP) return fail('cap', capMessage);

	const [claimed] = await db
		.insert(meleeLinks)
		.values({ username: name.key, displayUsername: name.display, userId })
		.onConflictDoNothing()
		.returning({ username: meleeLinks.username });

	if (!claimed) {
		const [holder] = await db
			.select({ userId: meleeLinks.userId })
			.from(meleeLinks)
			.where(eq(meleeLinks.username, name.key));
		if (holder?.userId === userId) {
			return { ok: true as const, name: name.display, events: await countEventsFor(db, name.key) };
		}
		return fail('taken', 'Someone has already linked that username');
	}

	// Recount: a second request may have slipped in between the check and the insert.
	if ((await linkCount(db, userId)) > MELEE_LINK_CAP) {
		await db.delete(meleeLinks).where(eq(meleeLinks.username, name.key));
		return fail('cap', capMessage);
	}
	return { ok: true as const, name: name.display, events: await countEventsFor(db, name.key) };
}

/** Releases one of your own names. Instant, and anyone may claim it afterwards. Not an error if it is not yours. */
export async function removeMeleeLink(db: Db, userId: string, raw: unknown) {
	const name = cleanMeleeUsername(raw);
	if (!name.ok) return fail('invalid', name.message);
	const removed = await db
		.delete(meleeLinks)
		.where(and(eq(meleeLinks.username, name.key), eq(meleeLinks.userId, userId)))
		.returning({ username: meleeLinks.username });
	return removed.length > 0
		? { ok: true as const }
		: fail('not-found', 'You haven’t linked that username');
}

/**
 * "That Melee username is mine, not theirs." Records a report for the operator and marks the link disputed; the link
 * stays where it is until they rule. You cannot dispute your own name, a name nobody holds (just claim it), or
 * again while your earlier report on it is still open (that is a quiet success: the report is already in). At most
 * `DISPUTE_CAP` open reports per account.
 */
export async function disputeMeleeLink(
	db: Db,
	reporterId: string,
	rawName: unknown,
	rawNote: unknown
) {
	const name = cleanMeleeUsername(rawName);
	if (!name.ok) return fail('invalid', name.message);
	const note =
		typeof rawNote === 'string' && rawNote.trim()
			? rawNote.trim().slice(0, DISPUTE_NOTE_MAX)
			: null;

	const [link] = await db
		.select({ userId: meleeLinks.userId })
		.from(meleeLinks)
		.where(eq(meleeLinks.username, name.key));
	if (!link)
		return fail('not-found', 'Nobody has linked that username, so you can link it yourself');
	if (link.userId === reporterId)
		return fail('own', 'That username is already linked to your account');

	const open = (extra = sql`1`) =>
		and(eq(meleeLinkDisputes.reportedBy, reporterId), isNull(meleeLinkDisputes.resolvedAt), extra);
	const [already] = await db
		.select({ n: count() })
		.from(meleeLinkDisputes)
		.where(open(eq(meleeLinkDisputes.username, name.key)));
	if (already.n > 0) return { ok: true as const, name: name.display, duplicate: true as const };

	const [mine] = await db.select({ n: count() }).from(meleeLinkDisputes).where(open());
	if (mine.n >= DISPUTE_CAP) {
		return fail(
			'dispute-cap',
			`You already have ${DISPUTE_CAP} open reports. Wait for those to be answered`
		);
	}

	await db.insert(meleeLinkDisputes).values({ username: name.key, reportedBy: reporterId, note });
	await db
		.update(meleeLinks)
		.set({ disputedAt: new Date() })
		.where(and(eq(meleeLinks.username, name.key), isNull(meleeLinks.disputedAt)));
	return { ok: true as const, name: name.display, duplicate: false as const };
}

/** Who holds a username, as a name to show the operator (never to another user), or null. */
export async function holderOf(db: Db, key: string) {
	const [row] = await db
		.select({ name: sql<string>`coalesce(${user.username}, ${user.name})` })
		.from(meleeLinks)
		.innerJoin(user, eq(user.id, meleeLinks.userId))
		.where(eq(meleeLinks.username, key));
	return row?.name ?? null;
}

/**
 * The Melee usernames (lowercase keys) of a Team's **Owners and Competitors**, for ticket 08's tournament views. The
 * rule from ticket 07, "a Viewer never appears, linked or not", is in the query and not left to the caller, so a
 * view cannot forget it: a Viewer's link, like a person who left or was demoted, is simply not selected.
 */
export async function linkedUsernamesForTeam(db: Db, teamId: string) {
	const rows = await db
		.select({ username: meleeLinks.username })
		.from(meleeLinks)
		.innerJoin(teamMembers, eq(teamMembers.userId, meleeLinks.userId))
		.where(and(eq(teamMembers.teamId, teamId), sql`${teamMembers.role} in ('owner', 'competitor')`))
		.orderBy(meleeLinks.username);
	return rows.map((row) => row.username);
}
