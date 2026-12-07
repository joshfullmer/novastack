/**
 * Melee Links (`CONTEXT.md`, `docs/wayfinder/teams/tickets/07-*`): the numbers and the one piece of input
 * cleaning, shared by the Account page and the data layer. None of this is a database constraint except the
 * lowercase key (`melee_links_username_lower`).
 */

/** Melee usernames one account may hold: a few, for renames (the old name stays linked so its history keeps matching). */
export const MELEE_LINK_CAP = 5;

/** Open disputes one account may have at once, so a report form cannot be used to flood the operator. */
export const DISPUTE_CAP = 5;

export const MELEE_USERNAME_MAX = 64;
export const DISPUTE_NOTE_MAX = 500;

/**
 * Folds a username the way **SQLite's `lower()`** does, which is what matching uses
 * (`lower(players.username) = key`): ASCII letters only. `toLowerCase()` would also fold `É` to `é`, which
 * SQLite does not, and a key the match cannot find is a link that silently matches nothing.
 */
export const foldUsername = (username: string) =>
	username.replace(/[A-Z]/g, (letter) => letter.toLowerCase());

/**
 * A Melee username as typed: trimmed, 1 to 64 characters (as people count them), no control characters or
 * line breaks, and not Melee's `__placeholder__` (an unclaimed player, which has no key). Returns what to
 * show and the lowercase key, or why not. Nothing else is restricted: we have never seen Melee's own rules, so
 * a rule here would only turn a real name away.
 */
export function cleanMeleeUsername(
	raw: unknown
): { ok: true; display: string; key: string } | { ok: false; message: string } {
	if (typeof raw !== 'string') return { ok: false, message: 'Enter your Melee username' };
	const display = raw.trim();
	if (display.length === 0) return { ok: false, message: 'Enter your Melee username' };
	if ([...display].length > MELEE_USERNAME_MAX) {
		return { ok: false, message: `A Melee username is at most ${MELEE_USERNAME_MAX} characters` };
	}
	// eslint-disable-next-line no-control-regex
	if (/[\u0000-\u001f\u007f]/.test(display)) {
		return { ok: false, message: 'That doesn’t look like a Melee username' };
	}
	const key = foldUsername(display);
	if (key === '__placeholder__') {
		return { ok: false, message: 'That isn’t a real Melee username' };
	}
	return { ok: true, display, key };
}
