/**
 * `pnpm seed:teams` — fills your **local** database with a lot of fake people on a handful of Teams, so
 * the Teams UI can be seen at scale (`src/lib/server/db/dev-team-seed.ts` says what is in it).
 *
 * ```
 * pnpm seed:teams --me <username>   put your own local account on the Teams, in each Role
 * pnpm seed:teams                   fakes only; sign in as seed.owner / seed.competitor / seed.viewer
 * pnpm seed:teams --at-cap          also put you on 5 Teams as Owner or Competitor (needs --me)
 * pnpm seed:teams --clear           remove everything it wrote, and nothing else
 * ```
 *
 * Running it again replaces its own rows. **Local only**: there is no `--remote`, and passing one is an
 * error. The local database needs the Teams migration first
 * (`pnpm exec wrangler d1 migrations apply DB --local`).
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { hashPassword } from 'better-auth/crypto';
import {
	SEED_PASSWORD,
	buildTeamSeedSql,
	clearSeedSql
} from '../src/lib/server/db/dev-team-seed.ts';
import { select, runFile, type Target } from './lib/d1.ts';

const LOCAL: Target = { remote: false };

const { values } = parseArgs({
	options: {
		me: { type: 'string' },
		'at-cap': { type: 'boolean', default: false },
		clear: { type: 'boolean', default: false },
		remote: { type: 'boolean', default: false }
	},
	strict: true
});

if (values.remote) {
	console.error('seed:teams only ever writes the local database. There is no --remote.');
	process.exit(1);
}

if (values.clear) {
	await runFile(LOCAL, clearSeedSql());
	console.log('Removed the seeded Teams, users and decks from the local database.');
	process.exit(0);
}

let me: { id: string; username: string } | undefined;
if (values.me) {
	const username = values.me.replaceAll("'", "''");
	const [row] = select(LOCAL, `SELECT id, username FROM user WHERE username = '${username}'`);
	if (!row) {
		const names = select(LOCAL, `SELECT username FROM user WHERE username IS NOT NULL LIMIT 20`)
			.map((r) => r.username)
			.join(', ');
		console.error(`No local user "${values.me}". Local usernames: ${names || '(none)'}`);
		process.exit(1);
	}
	me = { id: String(row.id), username: String(row.username) };
} else if (values['at-cap']) {
	console.error('--at-cap puts *you* on 5 Teams, so it needs --me <username>.');
	process.exit(1);
}

const snapshot = JSON.parse(await readFile(path.join('src', 'lib', 'cards', 'cards.json'), 'utf8'));
const cards: { slug: string; cardType: string }[] = snapshot.cards ?? snapshot;
// The most-played usernames in the local tournament data, so the seed accounts have results to show.
let meleeUsernames: string[] = [];
try {
	meleeUsernames = select(
		LOCAL,
		`SELECT p.username name FROM players p JOIN standings s ON s.player_id = p.id
		 WHERE p.username IS NOT NULL GROUP BY p.username_key ORDER BY count(DISTINCT s.tournament_id) DESC, p.username LIMIT 40`
	).map((row) => String(row.name));
} catch {
	console.warn('No tournament data in the local database: no Melee usernames are linked.');
}

const { sql, summary } = buildTeamSeedSql({
	meleeUsernames,
	me,
	atCap: values['at-cap'],
	passwordHash: await hashPassword(SEED_PASSWORD),
	legends: cards.filter((c) => c.cardType === 'Legend').map((c) => c.slug),
	cards: cards.filter((c) => c.cardType !== 'Legend').map((c) => c.slug)
});

await runFile(LOCAL, sql);
console.log(
	`Seeded ${summary.teams} Teams, ${summary.users} fake users (${summary.members} memberships), ` +
		`${summary.decks} decks, ${summary.invites} invites, ${summary.links} Melee links.`
);
console.log(
	me
		? `You (${me.username}) are Owner, Competitor and Viewer across them.`
		: 'Sign in as seed.owner, seed.competitor or seed.viewer.'
);
console.log(`Password for the seed.* accounts: ${SEED_PASSWORD}`);
