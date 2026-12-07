/**
 * The numbers Teams are bounded by (ticket 01), in one file so tuning one is a code change and no
 * migration. None is a database constraint: each is enforced in `#lib/server/db/teams.ts`, where a
 * refusal can say why.
 */
import type { TeamRole } from './roles.js';

/** Teams one person may be an Owner or Competitor of. **Viewer memberships are not counted**: a Viewer
 * creates and contributes nothing, so a follower can read as many Teams as they like. */
export const TEAM_CAP = 5;

/** Unredeemed, unrevoked, unexpired Invites a Team may hold at once: enough to onboard a big audience
 * a link at a time, small enough that a stolen Owner session cannot mint thousands. */
export const INVITE_CAP = 200;

/** How long an Invite lives if nobody uses it. */
export const INVITE_TTL_DAYS = 7;
export const INVITE_TTL_MS = INVITE_TTL_DAYS * 24 * 60 * 60 * 1000;

export const TEAM_NAME_MAX = 40;

/** Whether holding this Role counts toward `TEAM_CAP`. */
export const countsTowardTeamCap = (role: TeamRole): boolean => role !== 'viewer';

/**
 * A Team name, trimmed and checked: 1 to 40 characters (counted as people count them, not as UTF-16 code
 * units, so an emoji is one). Not unique, and no other rule: it is a display label (ticket 01).
 * Returns the cleaned name, or the reason it was refused.
 */
export function cleanTeamName(
	raw: unknown
): { ok: true; name: string } | { ok: false; message: string } {
	if (typeof raw !== 'string') return { ok: false, message: 'Give the team a name' };
	const name = raw.trim();
	if (name.length === 0) return { ok: false, message: 'Give the team a name' };
	if ([...name].length > TEAM_NAME_MAX) {
		return { ok: false, message: `A team name is at most ${TEAM_NAME_MAX} characters` };
	}
	return { ok: true, name };
}

/** A Team Folder's name, in the same words: trimmed, 1 to 40 characters, not unique within a Team. */
export const FOLDER_NAME_MAX = 40;
export function cleanFolderName(
	raw: unknown
): { ok: true; name: string } | { ok: false; message: string } {
	if (typeof raw !== 'string') return { ok: false, message: 'Give the folder a name' };
	const name = raw.trim();
	if (name.length === 0) return { ok: false, message: 'Give the folder a name' };
	if ([...name].length > FOLDER_NAME_MAX) {
		return { ok: false, message: `A folder name is at most ${FOLDER_NAME_MAX} characters` };
	}
	return { ok: true, name };
}
