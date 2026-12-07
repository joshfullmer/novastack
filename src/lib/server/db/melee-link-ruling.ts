/**
 * The SQL for the operator's ruling on a disputed Melee Link (`scripts/melee-links.ts`, ticket 07: disputes are
 * decided by hand). Kept apart from the script so a test can run it against the real schema.
 *
 * Every ruling **resolves the open reports on that name** (sets `resolved_at`), clears the link's disputed mark, and
 * is one file, so it commits or rolls back together. Values are inlined, not bound, because it is written as a file
 * for `wrangler d1 execute`; `quote` is the only door for text and every call goes through it.
 */
const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;

export type Ruling =
	| { action: 'dismiss'; key: string }
	| { action: 'release'; key: string }
	| { action: 'give'; key: string; toUserId: string };

export function rulingSql(ruling: Ruling, now = Date.now()): string {
	const key = quote(ruling.key);
	const resolve = `UPDATE melee_link_disputes SET resolved_at = ${now} WHERE username = ${key} AND resolved_at IS NULL;`;
	switch (ruling.action) {
		case 'dismiss':
			// The holder keeps it.
			return `${resolve}\nUPDATE melee_links SET disputed_at = NULL WHERE username = ${key};`;
		case 'release':
			// Nobody holds it; anyone may claim it.
			return `${resolve}\nDELETE FROM melee_links WHERE username = ${key};`;
		case 'give':
			// Moves to the other account, whatever the cap: a ruling outranks it.
			return `${resolve}\nUPDATE melee_links SET user_id = ${quote(ruling.toUserId)}, disputed_at = NULL, claimed_at = ${now} WHERE username = ${key};`;
	}
}
