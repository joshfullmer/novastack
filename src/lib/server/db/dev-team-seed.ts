/**
 * Mock Teams data for a **local** database: `pnpm seed:teams` (`scripts/seed-teams.ts`).
 *
 * Teams are only interesting with a lot of people on them (a roster that pages, Viewers who outnumber
 * everyone, a deck filed by someone you have never heard of), and one dev account cannot show that.
 * This builds the SQL for a world of ~400 fake users across several Teams, each shaped to exercise a
 * different part of the UI: a big Team you own, one you only compete on, one you only watch, two with the
 * same name, one you are alone on, one you are not on at all, and (`atCap`) the 5-Team limit.
 *
 * - **Every row's id starts `seed_`**, which is the whole of how it is found again: `clearSeedSql` deletes
 *   by that prefix and the foreign keys cascade the rest. Nothing real is touched; a deck of yours that
 *   you filed into a seed Team just comes back unfiled, as when any Team is deleted.
 * - **Pure**: a string out, no database, no clock unless asked. The script decides where it runs (never
 *   `--remote`); the spec runs it into the migration-built test database and checks the invariants the
 *   app holds (a Team has an Owner, a filed deck's creator is a Member who can file, no unique clashes).
 * - Three accounts are **signable**: `seed.owner`, `seed.competitor` and `seed.viewer` all share
 *   `SEED_PASSWORD` and sit on the first Team in those Roles, so every view is one sign-in away without
 *   touching your own account. Every other fake user has no credentials.
 */
import { randomShareCode } from '../../short-id.ts';
import { foldUsername } from '../../melee/links.ts';
import { INVITE_TTL_MS } from '../../teams/limits.ts';
import type { FolderAudience, TeamRole } from '../../teams/roles.ts';

export const SEED_PREFIX = 'seed_';
export const SEED_PASSWORD = 'seed-password';
/**
 * A Melee Link the seed made carries this `claimed_at` (1 Jan 2000, before the site existed), because a link held by
 * *your* account has no `seed_` id to find it by: this is how `--clear` tells it from one you linked yourself.
 */
export const SEED_CLAIMED_AT = Date.UTC(2000, 0, 1);

const DAY = 24 * 60 * 60 * 1000;

type Cell = string | number | null;
const lit = (value: Cell) =>
	value === null
		? 'NULL'
		: typeof value === 'number'
			? String(value)
			: `'${value.replaceAll("'", "''")}'`;

/** Multi-row INSERTs, batched so no single statement grows past D1's size limit. */
function insert(table: string, columns: string[], rows: Cell[][], batch = 25): string[] {
	const out: string[] = [];
	for (let at = 0; at < rows.length; at += batch) {
		const values = rows
			.slice(at, at + batch)
			.map((row) => `(${row.map(lit).join(', ')})`)
			.join(',\n  ');
		out.push(`INSERT INTO ${table} (${columns.join(', ')}) VALUES\n  ${values};`);
	}
	return out;
}

/** Deterministic, so two runs build the same world and a failing spec reproduces. */
function prng(seed: number) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const ADJECTIVES = [
	'neon',
	'chrome',
	'rusty',
	'silent',
	'quick',
	'static',
	'ghost',
	'wired',
	'hollow',
	'feral',
	'sunset',
	'rogue'
];
const NOUNS = [
	'fox',
	'runner',
	'fixer',
	'ronin',
	'splicer',
	'drifter',
	'broker',
	'raven',
	'nomad',
	'cipher',
	'wraith',
	'hound'
];
const titleCase = (word: string) => word[0].toUpperCase() + word.slice(1);
const DECK_WORDS = [
	'Burn',
	'Control',
	'Tempo',
	'Combo',
	'Midrange',
	'Aggro',
	'Ramp',
	'Stall',
	'Swarm',
	'Heist'
];

export type SeedOptions = {
	/** Your own local account, put on the seed Teams in the Roles each one is built to give you. */
	me?: { id: string; username: string };
	/** Add two filler Teams so you are on 5 as Owner or Competitor: the cap, to test its refusal. */
	atCap?: boolean;
	/** The hash of `SEED_PASSWORD`, from better-auth's own `hashPassword`. */
	passwordHash: string;
	/** Card slugs to build decks from. */
	legends: readonly string[];
	cards: readonly string[];
	/**
	 * Real Melee usernames from the local tournament data, most-played first, to link to the seed accounts so a Team's
	 * tournament views have results to show. Without them nothing is linked and those views are empty.
	 */
	meleeUsernames?: readonly string[];
	now?: number;
	rngSeed?: number;
};

type FolderSpec = { name: string; audience: FolderAudience; decks: number };
type TeamSpec = {
	key: string;
	name: string;
	/** Your Role here, or absent: you are not on it. */
	me?: TeamRole;
	owners: number;
	competitors: number;
	viewers: number;
	folders: FolderSpec[];
	/** Invites to leave lying around, for the Owner's invite list. */
	invites?: boolean;
	/** The three signable accounts join here. */
	signable?: boolean;
};

const TEAMS: TeamSpec[] = [
	{
		key: 'regulars',
		name: 'Night City Regulars',
		me: 'owner',
		owners: 1,
		competitors: 11,
		viewers: 250,
		invites: true,
		signable: true,
		folders: [
			{ name: 'Tournament lists', audience: 'competitors', decks: 9 },
			{ name: 'Open lists', audience: 'everyone', decks: 6 },
			{ name: 'Archive', audience: 'competitors', decks: 0 }
		]
	},
	{
		key: 'arasaka',
		name: 'Arasaka Archives',
		me: 'competitor',
		owners: 1,
		competitors: 5,
		viewers: 40,
		folders: [
			{ name: 'Scouting', audience: 'competitors', decks: 5 },
			{ name: 'Primer decks', audience: 'everyone', decks: 4 }
		]
	},
	{
		key: 'guild',
		name: 'Watchers’ Guild',
		me: 'viewer',
		owners: 3,
		competitors: 8,
		viewers: 120,
		folders: [{ name: 'Meta reads', audience: 'everyone', decks: 6 }]
	},
	// Same name as the first, run by someone else: the "run by" line is what tells them apart.
	{
		key: 'regulars-two',
		name: 'Night City Regulars',
		me: 'viewer',
		owners: 1,
		competitors: 3,
		viewers: 10,
		folders: [{ name: 'Lists', audience: 'everyone', decks: 2 }]
	},
	{
		key: 'solo',
		name: 'Solo Lab',
		me: 'owner',
		owners: 0,
		competitors: 0,
		viewers: 0,
		folders: []
	},
	// You are not on this one. Its decks must be a 404 to you.
	{
		key: 'strangers',
		name: 'Strangers’ Club',
		owners: 2,
		competitors: 4,
		viewers: 10,
		folders: [
			{ name: 'Their lists', audience: 'competitors', decks: 3 },
			{ name: 'Their open lists', audience: 'everyone', decks: 2 }
		]
	}
];

const FILLERS: TeamSpec[] = [
	{
		key: 'filler-a',
		name: 'Filler A',
		me: 'competitor',
		owners: 1,
		competitors: 1,
		viewers: 2,
		folders: []
	},
	{
		key: 'filler-b',
		name: 'Filler B',
		me: 'owner',
		owners: 0,
		competitors: 1,
		viewers: 0,
		folders: []
	}
];

/** Removes everything this file ever wrote, and nothing else. Foreign keys cascade the rest. */
export function clearSeedSql(): string {
	const seeded = (column: string) =>
		`substr(${column}, 1, ${SEED_PREFIX.length}) = '${SEED_PREFIX}'`;
	return [
		// Decks first: a real user's deck filed in a seed Team would otherwise just be unfiled, but a seed
		// deck owned by a real user (you) has to be deleted by hand: the user is not going anywhere.
		`DELETE FROM melee_links WHERE claimed_at = ${SEED_CLAIMED_AT};`,
		`DELETE FROM decks WHERE ${seeded('id')};`,
		`DELETE FROM teams WHERE ${seeded('id')};`,
		`DELETE FROM user WHERE ${seeded('id')};`
	].join('\n');
}

export function buildTeamSeedSql(options: SeedOptions) {
	const now = options.now ?? Date.now();
	const rand = prng(options.rngSeed ?? 7);
	const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
	const sample = <T>(list: readonly T[], n: number) => {
		const pool = [...list];
		const out: T[] = [];
		while (out.length < n && pool.length > 0)
			out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
		return out;
	};

	// ---- Users: a pool of fakes, three of them signable.
	type Fake = { id: string; username: string };
	const fakes: Fake[] = [];
	const addFake = (username: string) => {
		const fake = { id: `${SEED_PREFIX}u_${String(fakes.length + 1).padStart(3, '0')}`, username };
		fakes.push(fake);
		return fake;
	};
	const signable = {
		owner: addFake('seed.owner'),
		competitor: addFake('seed.competitor'),
		viewer: addFake('seed.viewer')
	};
	for (let n = 0; n < 460; n += 1) {
		addFake(
			`${ADJECTIVES[n % ADJECTIVES.length]}_${NOUNS[Math.floor(n / ADJECTIVES.length) % NOUNS.length]}${n}`
		);
	}
	const signableIds = new Set(Object.values(signable).map((fake) => fake.id));
	const pool = fakes.filter((fake) => !signableIds.has(fake.id));

	const statements: string[] = [clearSeedSql()];
	statements.push(
		...insert(
			'user',
			['id', 'name', 'email', 'email_verified', 'created_at', 'updated_at', 'username'],
			fakes.map((fake, n) => [
				fake.id,
				fake.username,
				`${SEED_PREFIX}${n + 1}@seed.invalid`,
				1,
				now - 90 * DAY,
				now - 90 * DAY,
				fake.username
			])
		),
		...insert(
			'account',
			[
				'id',
				'issuer',
				'account_id',
				'provider_id',
				'user_id',
				'password',
				'created_at',
				'updated_at'
			],
			Object.values(signable).map((fake) => [
				`${SEED_PREFIX}a_${fake.id}`,
				'local:credential',
				fake.id,
				'credential',
				fake.id,
				options.passwordHash,
				now - 90 * DAY,
				now - 90 * DAY
			])
		)
	);

	const teamRows: Cell[][] = [];
	const memberRows: Cell[][] = [];
	const folderRows: Cell[][] = [];
	const inviteRows: Cell[][] = [];
	const deckRows: Cell[][] = [];
	const versionRows: Cell[][] = [];
	let deckCount = 0;
	const usage = { teams: 0, members: 0, decks: 0, invites: 0, links: 0 };
	/** The people whose Melee names get linked, in the order they get them: the signable accounts, you, then the first Night City Regulars competitors. */
	const linkable: string[] = [signable.owner.id, signable.competitor.id];
	if (options.me) linkable.push(options.me.id);

	/**
	 * A deck with one to three saves. Each save after the first swaps two cards of the one before, so the
	 * Team's "recent changes" read like real tuning (+6 −6) rather than a different deck every time.
	 */
	const addDeck = (owner: string, folderId: string | null) => {
		deckCount += 1;
		usage.decks += 1;
		const deckId = `${SEED_PREFIX}d_${String(deckCount).padStart(4, '0')}`;
		const savedAt = now - Math.floor(rand() * 20) * DAY - Math.floor(rand() * 20) * 3600_000;
		// Stored visibility varies on purpose: filing makes a deck Team-only whatever it says.
		const visibility = (['private', 'unlisted', 'public'] as const)[deckCount % 3];
		deckRows.push([
			deckId,
			owner,
			`${titleCase(pick(ADJECTIVES))} ${pick(DECK_WORDS)}`,
			visibility,
			savedAt - 5 * DAY,
			folderId,
			randomShareCode()
		]);
		const legends = sample(options.legends, 3).map((cardSlug) => ({ cardSlug }));
		const versions = 1 + (deckCount % 3);
		let slugs = sample(options.cards, 14);
		for (let v = 0; v < versions; v += 1) {
			if (v > 0) {
				const keep = slugs.slice(2);
				slugs = [
					...keep,
					...sample(
						options.cards.filter((slug) => !keep.includes(slug)),
						2
					)
				];
			}
			versionRows.push([
				`${deckId}_v${v + 1}`,
				deckId,
				JSON.stringify(slugs.map((cardSlug) => ({ cardSlug, quantity: 3 }))),
				JSON.stringify(legends),
				savedAt - (versions - 1 - v) * DAY
			]);
		}
	};

	const specs = [...TEAMS, ...(options.atCap && options.me ? FILLERS : [])];
	let cursor = 0;
	for (const spec of specs) {
		const teamId = `${SEED_PREFIX}t_${spec.key}`;
		const created = now - (60 - usage.teams * 3) * DAY;
		teamRows.push([teamId, randomShareCode(), spec.name, created]);
		usage.teams += 1;

		// The fakes on this Team: a window of the pool, so Teams overlap a little but never repeat a person.
		const take = (n: number) => {
			const out: Fake[] = [];
			for (let i = 0; i < n; i += 1) out.push(pool[(cursor++ * 11) % pool.length]);
			return [...new Map(out.map((fake) => [fake.id, fake])).values()];
		};
		const owners = take(spec.owners);
		const competitors = take(spec.competitors);
		const viewers = take(spec.viewers);
		if (spec.signable) {
			owners.unshift(signable.owner);
			competitors.unshift(signable.competitor);
			viewers.unshift(signable.viewer);
		}

		if (spec.key === 'regulars') linkable.push(...competitors.slice(1, 10).map((fake) => fake.id));
		const members = new Map<string, TeamRole>();
		const joined = new Map<string, number>();
		const add = (id: string, role: TeamRole, at: number) => {
			if (members.has(id)) return;
			members.set(id, role);
			joined.set(id, at);
		};
		// The first Owner by join date is who the Team is "run by".
		owners.forEach((fake, i) => add(fake.id, 'owner', created + i * DAY));
		// Before anyone else: you founded it, so it reads "run by" you.
		if (options.me && spec.me === 'owner') add(options.me.id, 'owner', created - DAY);
		competitors.forEach((fake, i) => add(fake.id, 'competitor', created + (i + 2) * DAY));
		if (options.me && spec.me === 'competitor') add(options.me.id, 'competitor', created + 3 * DAY);
		viewers.forEach((fake, i) => add(fake.id, 'viewer', created + 4 * DAY + i * 3_600_000));
		if (options.me && spec.me === 'viewer') add(options.me.id, 'viewer', created + 5 * DAY);

		for (const [userId, role] of members) {
			memberRows.push([teamId, userId, role, Math.round(joined.get(userId) ?? created)]);
		}
		usage.members += members.size;

		// Who can file decks: Owners and Competitors, never a Viewer.
		const filers = [...members].filter(([, role]) => role !== 'viewer').map(([id]) => id);

		spec.folders.forEach((folder, index) => {
			const folderId = `${teamId}_f${index + 1}`;
			folderRows.push([
				folderId,
				teamId,
				folder.name,
				filers[0] ?? null,
				folder.audience,
				created + DAY
			]);
			for (let n = 0; n < folder.decks; n += 1) addDeck(pick(filers), folderId);
		});

		if (spec.invites) {
			const code = () => randomShareCode();
			const invite = (
				role: TeamRole,
				state: 'open' | 'expired' | 'revoked' | 'used',
				age: number
			) => {
				const createdAt = now - age * DAY;
				inviteRows.push([
					code(),
					teamId,
					role,
					filers[0] ?? null,
					createdAt,
					state === 'expired' ? createdAt + 1000 : createdAt + INVITE_TTL_MS,
					state === 'revoked' ? createdAt + 1000 : null,
					state === 'used' ? createdAt + 1000 : null,
					state === 'used' ? (viewers[0]?.id ?? null) : null
				]);
				usage.invites += 1;
			};
			for (const role of ['competitor', 'viewer', 'viewer', 'viewer', 'owner'] as const)
				invite(role, 'open', 1);
			invite('viewer', 'expired', 10);
			invite('competitor', 'revoked', 2);
			invite('viewer', 'used', 3);
		}
	}

	// Decks of your own that are filed nowhere, for the "file a deck here" pickers to offer.
	for (const owner of [signable.owner.id, signable.competitor.id, options.me?.id]) {
		if (!owner) continue;
		for (let n = 0; n < 3; n += 1) addDeck(owner, null);
	}

	const linkRows: Cell[][] = [];
	const taken = new Set<string>();
	for (const name of options.meleeUsernames ?? []) {
		const key = foldUsername(name);
		const owner = linkable[linkRows.length];
		if (!owner) break;
		if (taken.has(key)) continue;
		taken.add(key);
		linkRows.push([key, name, owner, SEED_CLAIMED_AT]);
	}
	usage.links = linkRows.length;

	statements.push(
		...insert('teams', ['id', 'code', 'name', 'created_at'], teamRows),
		...insert('team_members', ['team_id', 'user_id', 'role', 'joined_at'], memberRows, 100),
		...insert(
			'team_folders',
			['id', 'team_id', 'name', 'created_by', 'audience', 'created_at'],
			folderRows
		),
		...insert(
			'decks',
			['id', 'owner_id', 'name', 'visibility', 'created_at', 'team_folder_id', 'share_code'],
			deckRows,
			10
		),
		...insert('melee_links', ['username', 'display_username', 'user_id', 'claimed_at'], linkRows),
		...insert('deck_versions', ['id', 'deck_id', 'entries', 'legends', 'saved_at'], versionRows, 5),
		...insert(
			'team_invites',
			[
				'code',
				'team_id',
				'role',
				'created_by',
				'created_at',
				'expires_at',
				'revoked_at',
				'redeemed_at',
				'redeemed_by'
			],
			inviteRows
		)
	);

	return { sql: statements.join('\n'), summary: { users: fakes.length, ...usage } };
}
