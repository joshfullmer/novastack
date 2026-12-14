/**
 * `pnpm melee <id> [id …]` — ingest Melee tournaments into D1.
 *
 * ```
 * Melee (anonymous, browser UA, 500 ms apart) → parse → check → SQL → wrangler d1 execute
 * ```
 *
 * Manually triggered, one id at a time, the way swubase does it (`docs/spec/tournaments.md` §1.3,
 * §4): there is no scan and no schedule. Writes the LOCAL database, and PRODUCTION as well with
 * `--remote`. An id a database already holds is skipped; `--force` rewrites it whole, which is also
 * how a repair works. `--promote` copies what is local to production without asking Melee again.
 * `--discover` lists the events Melee has that the local database lacks, and writes nothing.
 *
 * Exit codes are the interface, as for `pnpm prices:check`:
 *
 * - `0` — done / `--check`: what is stored is what would be written
 * - `1` — `--check` only: it would change (a normal answer, not a failure)
 * - `2` — a Tournament was refused or failed an invariant, or something could not be reached. (A sweep,
 *   `--pending` or `--discover`, doesn't count "not ready yet" as a refusal: that is its normal answer, nor
 *   a failed invariant it has already recorded.)
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as v from 'valibot';
import { SnapshotSchema, type Card } from '../src/lib/cards/schema.ts';
import { parseCli, USAGE } from '../src/lib/tournaments/args.ts';
import { MeleeClient, RequestLimitError } from '../src/lib/tournaments/client.ts';
import {
	asFound,
	catalogIds,
	coverage,
	covered,
	deepStart,
	isFinal,
	parseCatalog,
	record,
	serializeCatalog,
	walked,
	type Catalog
} from '../src/lib/tournaments/catalog.ts';
import {
	commandFor,
	eventLines,
	ingestOrder,
	openSearch,
	PAGE_SIZE,
	reconnecting,
	sift,
	walk,
	type Found
} from '../src/lib/tournaments/discover.ts';
import { copyPlan } from '../src/lib/tournaments/copy.ts';
import {
	structureOf,
	twoDayCandidates,
	type StructureMatch
} from '../src/lib/tournaments/structure.ts';
import { Refusal, SkipEvent, ingestTournament } from '../src/lib/tournaments/ingest.ts';
import {
	OWNED_TABLES,
	type EventRows,
	batchPlayersQuery,
	batchQueries,
	diffAgainstStored,
	diffEvents,
	groupByEvent,
	perTable,
	promoteStatements,
	reindexStatements,
	rekindStatements,
	restructureStatements,
	storedIdsQuery,
	storedQueries,
	toFile,
	writeStatements
} from '../src/lib/tournaments/sql.ts';
import { confirmRemote, runFile, select, targetName, type Target } from './lib/d1.ts';
import { paint } from './lib/ui.ts';
import {
	GIVE_UP_DAYS,
	PENDING_MAX_REQUESTS,
	describePending,
	describeSchedule,
	dueFirst,
	forget,
	giveUpAt,
	idsOf,
	lapsed,
	parsePending,
	RECHECK_HOURS,
	remember,
	serializePending,
	tally,
	violationReason,
	type Pending
} from '../src/lib/tournaments/pending.ts';
import {
	parseSkipped,
	serializeSkipped,
	skip,
	skippedIds,
	unskip,
	type Skipped
} from '../src/lib/tournaments/skipped.ts';

const CARDS_PATH = path.join('src', 'lib', 'cards', 'cards.json');

const say = (line = '') => console.log(line);

/** How `ingestTournament` words the refusal of an event that isn't over (`ingest.ts`). */
const NOT_ENDED = /, not Ended\./;
/** The refusal for an event no player has a list for: the ones `--results-only` keeps once their wait has run out. */
const NO_LISTS = /has no decklists/;
/**
 * The refusal for a Swiss round that was played but never ranked, **before** a run tried to rank it from the matches
 * (`derive.ts`): the ones `--derive` picks. A run that tried and failed leaves a different reason, so it isn't retried.
 */
const NOT_YET_DERIVED =
	/has results but Melee has no standings for it.*\(it is not a playoff round\)/;

/** Ids that weren't ready, remembered between runs so they are only ever looked up once. */
const PENDING_PATH = process.env.MELEE_PENDING ?? path.join('scripts', 'melee-pending.json');

async function loadPending(): Promise<Pending> {
	const text = await readFile(PENDING_PATH, 'utf8').catch((error: NodeJS.ErrnoException) => {
		if (error.code === 'ENOENT') return null;
		throw error;
	});
	return parsePending(text);
}

/** Events skipped for what they are (Sealed has no decklists), so no run looks at them twice. */
const SKIPPED_PATH = process.env.MELEE_SKIPPED ?? path.join('scripts', 'melee-skipped.json');

async function loadSkipped(): Promise<Skipped> {
	const text = await readFile(SKIPPED_PATH, 'utf8').catch((error: NodeJS.ErrnoException) => {
		if (error.code === 'ENOENT') return null;
		throw error;
	});
	return parseSkipped(text);
}

/** Events whose rows are read from local at once when copying them to production. */
const COPY_BATCH = 25;
/** Events `--promote` compares at once, in each database. */
const PROMOTE_BATCH = 40;
/** Events a `--discover` or `--pending` run copies to production; the rest wait for the next run. */
const MAX_COPIES_PER_SWEEP = 60;

/** SQLite refuses one statement past a size (`SQLITE_TOOBIG`); a backfill asks about thousands of ids. */
const ID_BATCH = 500;

/** Which of `ids` this database already holds, asked a batch at a time. */
function heldIn(target: Target, ids: readonly number[]): Set<number> {
	const held = new Set<number>();
	for (let from = 0; from < ids.length; from += ID_BATCH) {
		const rows = select(target, storedIdsQuery(ids.slice(from, from + ID_BATCH)));
		for (const row of v.parse(v.array(v.object({ id: v.number() })), rows)) held.add(row.id);
	}
	return held;
}

async function loadCards(): Promise<readonly Card[]> {
	return v.parse(SnapshotSchema, JSON.parse(await readFile(CARDS_PATH, 'utf8'))).cards;
}

/** Production is only written after a yes. Local never asks. */
async function approved(target: Target, summary: string, yes: boolean): Promise<boolean> {
	if (!target.remote || yes) return true;
	if (await confirmRemote(summary)) return true;
	say(paint.change('  ○ not written (no confirmation; pass --yes to skip the question)'));
	return false;
}

/**
 * Each event's layout (`structure.ts`) from what the database holds: the stored columns, and the layout the rounds and
 * matches say. Matches are read for the events that might have had a second day (every round) and for every playoff
 * round (the cut size), not for the thousands of ordinary Swiss rounds.
 */
function structuresOf(target: Target) {
	const stored = v.parse(
		v.array(
			v.object({
				id: v.number(),
				day_two_round: v.nullable(v.number()),
				day_two_players: v.nullable(v.number()),
				day_two_points: v.nullable(v.number()),
				cut_size: v.nullable(v.number())
			})
		),
		select(
			target,
			'SELECT id, day_two_round, day_two_players, day_two_points, cut_size FROM tournaments ORDER BY id'
		)
	);
	const rounds = v
		.parse(
			v.array(
				v.object({
					tournament_id: v.number(),
					number: v.number(),
					name: v.string(),
					matches: v.number()
				})
			),
			select(
				target,
				'SELECT r.tournament_id, r.number, r.name, count(m.round) AS matches FROM tournament_rounds r ' +
					'LEFT JOIN tournament_matches m ON m.tournament_id = r.tournament_id AND m.round = r.number ' +
					'GROUP BY r.tournament_id, r.number'
			)
		)
		.map((row) => ({
			tournamentId: row.tournament_id,
			number: row.number,
			name: row.name,
			matches: row.matches
		}));
	const candidates = [...twoDayCandidates(rounds)];

	const MatchRows = v.array(
		v.object({
			tournament_id: v.number(),
			round: v.number(),
			player_a: v.number(),
			player_b: v.nullable(v.number()),
			games_a: v.number(),
			games_b: v.number(),
			draws: v.number(),
			kind: v.picklist(['played', 'draw', 'bye', 'forfeit'])
		})
	);
	const columns =
		'm.tournament_id, m.round, m.player_a, m.player_b, m.games_a, m.games_b, m.draws, m.kind';
	const rows = [
		...v.parse(
			MatchRows,
			select(
				target,
				`SELECT ${columns} FROM tournament_matches m JOIN tournament_rounds r ON r.tournament_id = m.tournament_id ` +
					`AND r.number = m.round WHERE NOT (lower(trim(r.name)) GLOB 'round [0-9]*' ` +
					`AND lower(trim(r.name)) NOT GLOB 'round *[^0-9 ]*')`
			)
		)
	];
	for (let from = 0; from < candidates.length; from += ID_BATCH) {
		const ids = candidates.slice(from, from + ID_BATCH).join(', ');
		rows.push(
			...v.parse(
				MatchRows,
				select(
					target,
					`SELECT ${columns} FROM tournament_matches m WHERE m.tournament_id IN (${ids})`
				)
			)
		);
	}
	// A playoff round of a candidate is read twice; one copy is enough.
	const seen = new Set<string>();
	const byEvent = new Map<number, StructureMatch[]>();
	for (const row of rows) {
		const key = `${row.tournament_id}/${row.round}/${row.player_a}/${row.player_b}`;
		if (seen.has(key)) continue;
		seen.add(key);
		byEvent.set(row.tournament_id, [
			...(byEvent.get(row.tournament_id) ?? []),
			{
				tournamentId: row.tournament_id,
				round: row.round,
				playerA: row.player_a,
				playerB: row.player_b,
				gamesA: row.games_a,
				gamesB: row.games_b,
				draws: row.draws,
				kind: row.kind
			}
		]);
	}
	const roundsOf = new Map<number, { number: number; name: string }[]>();
	for (const round of rounds) {
		roundsOf.set(round.tournamentId, [...(roundsOf.get(round.tournamentId) ?? []), round]);
	}
	const structures = new Map(
		[...roundsOf].map(([id, list]) => [id, structureOf(list, byEvent.get(id) ?? [])] as const)
	);
	return [stored, structures] as const;
}

async function reparse(target: Target, cards: readonly Card[], yes: boolean): Promise<number> {
	const decks = v.parse(
		v.array(v.object({ guid: v.string(), tournament_id: v.number(), text: v.string() })),
		select(target, 'SELECT guid, tournament_id, text FROM tournament_decks ORDER BY guid')
	);
	const events = v.parse(
		v.array(v.object({ id: v.number(), name: v.string(), kind: v.string() })),
		select(target, 'SELECT id, name, kind FROM tournaments ORDER BY id')
	);
	const kinds = rekindStatements(events);
	const layout = restructureStatements(...structuresOf(target));
	if (decks.length === 0 && kinds.length === 0 && layout.length === 0) {
		say(`Nothing in the ${targetName(target)} database to re-read.`);
		return 0;
	}
	const summary =
		`Re-read ${decks.length} decks; ${kinds.length} of ${events.length} events change kind; ` +
		`${layout.length} change layout (second day, cut size).`;
	if (!(await approved(target, summary, yes))) return 2;
	await runFile(
		target,
		toFile([
			...kinds,
			...layout,
			...reindexStatements(
				decks.map(({ guid, tournament_id, text }) => ({ guid, tournamentId: tournament_id, text })),
				cards
			)
		])
	);
	say(paint.ok(`✓ ${summary}`) + paint.dim(` (${targetName(target)} database)`));
	return 0;
}

type Players = Map<number, Record<string, unknown>>;

/** Every owned row and player for these events, from one database, in a handful of SELECTs. */
function readEvents(target: Target, ids: readonly number[]) {
	const queries = batchQueries(ids);
	const batch = perTable((table) => select(target, queries[table]));
	const players: Players = new Map(
		select(target, batchPlayersQuery(ids)).map((row) => [Number(row.id), row])
	);
	return { events: groupByEvent(ids, batch), players };
}

/**
 * `--promote`: bring production up to what the local database holds, with no trip to Melee. Local is
 * the source and production the target, never the other way. Events only production has are left
 * alone. `--check` stops after the comparison.
 */
async function promote(args: { ids: number[]; check: boolean; yes: boolean }): Promise<number> {
	const local: Target = { remote: false };
	const production: Target = { remote: true };

	const heldLocally = v
		.parse(
			v.array(v.object({ id: v.number() })),
			select(local, 'SELECT id FROM tournaments ORDER BY id')
		)
		.map((row) => row.id);
	const missing = args.ids.filter((id) => !heldLocally.includes(id));
	if (missing.length > 0) {
		say(
			paint.remove(`Not in the local database: ${missing.join(', ')}. Ingest them locally first.`)
		);
		return 2;
	}
	const ids = args.ids.length > 0 ? args.ids : heldLocally;
	if (ids.length === 0) {
		say('Nothing in the local database to promote.');
		return 0;
	}

	// A few events at a time: one statement naming thousands of ids is past what D1 accepts (SQLITE_TOOBIG), and a
	// whole database in one read is past what fits in memory. Only the events that differ are kept.
	const pending: { id: number; name: string; statements: string[] }[] = [];
	const everyone = ids.length > PROMOTE_BATCH;
	for (let from = 0; from < ids.length; from += PROMOTE_BATCH) {
		const batch = ids.slice(from, from + PROMOTE_BATCH);
		const source = readEvents(local, batch);
		const target = readEvents(production, batch);
		for (const id of batch) {
			const mine = source.events.get(id);
			const theirs = target.events.get(id);
			if (!mine || !theirs) continue;
			const name = String(mine.tournaments[0]?.name ?? id);
			const differences = diffEvents(mine, theirs, source.players, target.players);
			// Thousands of "current" lines would bury the ones that matter.
			if (differences.length === 0) {
				if (!everyone) {
					say(paint.bold(`\n${id}`) + paint.dim(`  ${name}`));
					say(paint.ok('  ✓ production is current'));
				}
				continue;
			}
			say(paint.bold(`\n${id}`) + paint.dim(`  ${name}`));
			say(
				theirs.tournaments.length === 0
					? paint.change('  + not in production yet')
					: paint.change('  ~ production differs')
			);
			for (const difference of differences) say(paint.dim(`    ${difference}`));
			pending.push({ id, name, statements: promoteStatements(id, mine, source.players) });
		}
		if (everyone) {
			say(paint.dim(`  compared ${Math.min(from + PROMOTE_BATCH, ids.length)} of ${ids.length}`));
		}
	}

	if (pending.length === 0) {
		say(paint.ok(`\n✓ production already holds all ${ids.length} events`));
		return 0;
	}
	if (args.check) {
		say(paint.change(`\n${pending.length} of ${ids.length} events would change production`));
		return 1;
	}
	const summary = `Promote ${pending.length} of ${ids.length} events to production.`;
	if (!(await approved(production, summary, args.yes))) return 2;

	let exit = 0;
	for (const { id, name, statements } of pending) {
		try {
			await runFile(production, toFile(statements));
			say(paint.ok(`  ✓ ${id} ${name}`) + paint.dim(` (${statements.length} statements)`));
		} catch (error) {
			say(
				paint.remove(`  ✗ ${id} ${name}: ${error instanceof Error ? error.message : String(error)}`)
			);
			exit = 2;
		}
	}
	return exit;
}

/**
 * The event catalog: every final event the search has shown, kept between runs (`src/lib/tournaments/catalog.ts`). A
 * state file like the other two, so it is committed: it took a deep walk of ~1,100 pages to learn.
 */
const CATALOG_PATH = process.env.MELEE_CATALOG ?? path.join('scripts', 'melee-events.json');

async function loadCatalog(): Promise<Catalog> {
	const text = await readFile(CATALOG_PATH, 'utf8').catch((error: NodeJS.ErrnoException) => {
		if (error.code === 'ENOENT') return null;
		throw error;
	});
	return parseCatalog(text);
}

/** The catalog is a megabyte or two, so a walk saves it every this many pages (and when it ends, however it ends). */
const SAVE_EVERY = 25;
/** A deep walk reads on the order of a thousand pages; the default 600 would stop it halfway. */
const DEEP_MAX_REQUESTS = 2500;

/**
 * `--discover`: read the search, record what it shows in the catalog, and list the events in the catalog that the
 * databases being written lack, oldest first to ingest (`ingestOrder`). Reads Melee and the databases; writes the
 * catalog file and nothing else. `--ingest` then ingests what it found, through the ordinary run.
 *
 * Two walks. The **frontier** starts at the top and stops at the first page that shows only ground already covered:
 * events in the catalog, held, waiting or skipped. That is the normal run, a page or two. A **deep** walk (`--deep`)
 * then reads on to the last page, from where an earlier one stopped, which is how the catalog is first filled and
 * how a gap in it is found. What is still to do is not "what these pages showed" but "what the catalog holds that the
 * databases lack", so an event seen by one walk and not ingested stays on the list for every run after.
 */
async function discoverNew(
	client: MeleeClient,
	args: {
		search: string;
		names: string[];
		pages: number;
		deep: boolean;
		minPlayers: number;
		since: string | null;
	},
	targets: readonly Target[],
	waiting: Pending,
	skipped: Skipped,
	/** Remember open events in the pending list. Called as the walk goes, so a walk that dies keeps them. */
	track: (events: readonly Found[]) => Promise<void>
): Promise<{ candidates: Found[] }> {
	let catalog = await loadCatalog();
	const before = new Set(catalogIds(catalog));
	const sizeBefore = before.size;
	const wasComplete = catalog.walk.complete;
	const waitingIds = new Set(idsOf(waiting));
	const skippedSet = new Set(skippedIds(skipped));
	// What the databases hold, asked once: a question per page is a `wrangler` process each.
	const stored = heldEverywhere(targets);
	let unsaved = 0;
	// Open events this walk has seen that nothing tracks yet. Their pages may be deep in the list by the time they end,
	// so they are remembered now, in the pending list, as the catalog is saved.
	const fresh: Found[] = [];
	let tracked = 0;
	const collect = (page: readonly Found[]) => {
		for (const event of page) {
			if (isFinal(event) || waitingIds.has(event.id) || skippedSet.has(event.id)) continue;
			if (stored.has(event.id)) continue;
			fresh.push(event);
			waitingIds.add(event.id);
		}
	};
	const save = async (force = false) => {
		if (!force && unsaved < SAVE_EVERY) return;
		if (unsaved > 0) await writeFile(CATALOG_PATH, serializeCatalog(catalog));
		unsaved = 0;
		if (fresh.length > 0) {
			const batch = fresh.splice(0);
			tracked += batch.length;
			await track(batch);
		}
	};

	const read: Found[] = [];
	let stoppedAt: number | null = null;
	let deepFrom: number | null = null;
	let deepTo = 0;
	const search = await reconnecting(() => openSearch(client, { search: args.search }));
	try {
		// The frontier: from the top to the first page that is all ground covered.
		read.push(
			...(await walk(search, args.pages, async (number, page) => {
				say(paint.dim(`  page ${number}: ${page.found.length} events`));
				const stop = covered(page.found, {
					catalog: before,
					stored,
					waiting: waitingIds,
					skipped: skippedSet
				});
				// From the top, so what it has read is a prefix of the list: a later deep walk carries on after it.
				catalog = walked(record(catalog, page.found), number, page.last);
				collect(page.found);
				unsaved += 1;
				await save();
				if (stop) stoppedAt = number;
				return stop;
			}))
		);
		await save(true);

		// The deep walk: on to the last page, from where the last one stopped.
		if (args.deep && (wasComplete || !catalog.walk.complete)) {
			deepFrom = deepStart(wasComplete ? { ...catalog, walk: { complete: false } } : catalog);
			read.push(
				...(await walk(
					search,
					Infinity,
					async (number, page) => {
						say(paint.dim(`  page ${number}: ${page.found.length} events`));
						catalog = walked(record(catalog, page.found), number, page.last);
						collect(page.found);
						deepTo = number;
						unsaved += 1;
						await save();
					},
					deepFrom
				))
			);
		}
	} catch (error) {
		if (error instanceof RequestLimitError) {
			await save(true);
			say(
				paint.dim(
					`\nThe catalog keeps what was read (${catalogIds(catalog).length} events). Run again to carry on` +
						`${args.deep ? ' (--deep resumes where this stopped, with --max-requests higher)' : ''}.`
				)
			);
		}
		throw error;
	} finally {
		await save(true);
		search.close();
	}

	// Everything the catalog holds, plus the open events these pages showed (now in the pending list).
	const everything = [...read.filter((event) => !isFinal(event)), ...asFound(catalog)];
	const filters = {
		stored,
		waiting: waitingIds,
		skipped: skippedSet,
		...args
	};
	const {
		candidates,
		known,
		notEnded,
		canceled,
		waiting: waits,
		skipped: skips,
		older,
		small,
		unnamed
	} = sift(everything, filters);
	const into = targets.map(targetName).join(' and ');
	const total = catalogIds(catalog).length;
	say();
	say(
		paint.dim(
			stoppedAt === null
				? `The top walk read ${Math.ceil(read.length / PAGE_SIZE)} pages${Number.isFinite(args.pages) ? ` (--pages ${args.pages})` : ''} without reaching ground already covered.`
				: `Stopped at page ${stoppedAt}: events from there on are already in the catalog, held, waiting or skipped.`
		)
	);
	if (deepFrom !== null) {
		say(paint.dim(`The deep walk read pages ${deepFrom} to ${deepTo}.`));
	}
	say(
		paint.dim(
			`Catalog: ${total} events (${total - sizeBefore >= 0 ? '+' : ''}${total - sizeBefore} this run). ` +
				(catalog.walk.complete
					? 'The whole list has been read.'
					: `Not the whole list yet: read through page ${catalog.walk.seededThrough ?? 0}. Run with --deep to carry on.`)
		)
	);
	say(
		paint.dim(
			`${known} already in ${into} · ${notEnded.length} not ended · ${canceled} canceled · ${waits} waiting · ${skips} skipped · ${older} before --since · ${unnamed} named otherwise · ${small} under ${args.minPlayers} players`
		)
	);
	if (notEnded.length > 0) {
		say(
			paint.dim(
				`${notEnded.length} not ended (Melee refuses these until they are)` +
					(tracked > 0 ? `; ${tracked} newly remembered in the pending list` : '') +
					(notEnded.length <= 20 ? `: ${notEnded.map((event) => event.id).join(' ')}` : '.')
			)
		);
	}
	say(paint.dim(`${client.requests} requests to melee.gg so far`));
	say();
	if (candidates.length === 0) say(paint.ok(`Nothing new for the ${into} database.`));
	else {
		say(paint.bold(`${candidates.length} not in the ${into} database yet:`));
		for (const line of eventLines(candidates)) say(line);
	}
	return { candidates };
}

/**
 * Where a run writes. Local always; `--remote` adds production, so the two hold the same events. Local
 * comes first: it is the cheap one to get wrong.
 */
function targetsFor(args: { remote: boolean; persistTo: string | undefined }): Target[] {
	return args.remote
		? [{ remote: false }, { remote: true }]
		: [{ remote: false, persistTo: args.persistTo }];
}

/** Every id these databases all hold: one question per database, however many events the walk then looks at. */
function heldEverywhere(targets: readonly Target[]): Set<number> {
	const sets = targets.map(
		(target) =>
			new Set(
				v
					.parse(
						v.array(v.object({ id: v.number() })),
						select(target, 'SELECT id FROM tournaments')
					)
					.map((row) => row.id)
			)
	);
	return new Set([...sets[0]].filter((id) => sets.every((set) => set.has(id))));
}

/**
 * `--coverage`: the catalog against what the databases hold, what is waiting and what is skipped. Reads the catalog
 * and the databases; makes no request to Melee and writes nothing. "Held" means every database being read holds it.
 */
async function coverageReport(args: { remote: boolean; minPlayers: number }): Promise<number> {
	const catalog = await loadCatalog();
	const waiting = new Set(idsOf(await loadPending()));
	const skipped = new Set(skippedIds(await loadSkipped()));
	const targets = targetsFor({ remote: args.remote, persistTo: undefined });
	const stored = heldEverywhere(targets);
	const c = coverage(catalog, { stored, waiting, skipped }, args.minPlayers);
	const n = (count: number) => count.toLocaleString('en');
	say(
		`Catalog: ${n(c.total)} events` +
			(c.first ? `, starting ${c.first} to ${c.last}` : '') +
			(catalog.walk.complete
				? '. The whole list has been read.'
				: `. Not the whole list yet (read through page ${catalog.walk.seededThrough ?? 0}): \`pnpm melee --discover --deep\` carries on.`)
	);
	say(paint.dim(`In ${targets.map(targetName).join(' and ')}: ${n(stored.size)} events held.`));
	say();
	say(`  held       ${n(c.held).padStart(7)}`);
	say(
		`  waiting    ${n(c.waiting).padStart(7)}   (pending list: not ready yet, or kept for results)`
	);
	say(`  skipped    ${n(c.skipped).padStart(7)}   (never ingested: Sealed and the like)`);
	say(`  canceled   ${n(c.canceled).padStart(7)}`);
	say(
		(c.missing.total > 0 ? paint.change : paint.ok)(
			`  missing    ${n(c.missing.total).padStart(7)}   (${n(c.missing.small)} of them under ${args.minPlayers} players, which a default run leaves alone)`
		)
	);
	if (c.outside > 0)
		say(
			paint.dim(
				`  ${n(c.outside)} ids we hold or wait for are not in the catalog (older than it, or still open).`
			)
		);
	if (c.missing.byMonth.length > 0) {
		say(paint.dim('\nMissing, by month the event started:'));
		for (const [month, count] of c.missing.byMonth) say(`  ${month}  ${n(count).padStart(6)}`);
		say(
			paint.dim(
				'\n`pnpm melee --discover --ingest --remote --yes` ingests them, oldest first, up to its request budget.'
			)
		);
	}
	return 0;
}

async function main(): Promise<number> {
	const args = parseCli(process.argv.slice(2));
	if (args.promote) return promote(args);
	if (args.coverage) return coverageReport(args);
	if (args.list || args.forget) {
		const waiting = await loadPending();
		const skipped = await loadSkipped();
		if (args.list) {
			const lines = describePending(waiting, new Date());
			say(lines.length === 0 ? 'Nothing is waiting.' : lines.join('\n'));
			if (skippedIds(skipped).length > 0) {
				say(paint.dim(`\n${skippedIds(skipped).length} skipped for good (${SKIPPED_PATH}).`));
			}
			return 0;
		}
		const next = forget(waiting, args.ids);
		const unskipped = unskip(skipped, args.ids);
		await writeFile(PENDING_PATH, serializePending(next));
		await writeFile(SKIPPED_PATH, serializeSkipped(unskipped));
		const gone = idsOf(waiting).length - idsOf(next).length;
		const freed = skippedIds(skipped).length - skippedIds(unskipped).length;
		say(
			`Forgot ${gone} waiting and ${freed} skipped of ${args.ids.length}; ${idsOf(next).length} still waiting.`
		);
		return 0;
	}
	const targets = targetsFor(args);
	const cards = await loadCards();
	let waiting = await loadPending();
	let skipped = await loadSkipped();
	const client = new MeleeClient({
		delayMs: process.env.MELEE_DELAY_MS ? Number(process.env.MELEE_DELAY_MS) : undefined,
		cookie: process.env.MELEE_COOKIE,
		maxRequests:
			args.maxRequests ??
			(args.pending ? PENDING_MAX_REQUESTS : args.deep ? DEEP_MAX_REQUESTS : undefined)
	});
	const now = new Date();
	const rest = { ignoreWait: args.now };
	let ids = args.pending ? dueFirst(waiting, now, rest) : args.ids;
	if (args.pending && args.resultsOnly) {
		// The ones whose wait for lists has run out: otherwise never retried. Newest first, because a team's recent
		// results are the ones anyone reads, and a run stops at its request budget.
		ids = lapsed(waiting, now)
			.filter((id) => NO_LISTS.test(waiting[String(id)].reason))
			.sort(
				(a, b) =>
					(waiting[String(b)].startedAt ?? '').localeCompare(waiting[String(a)].startedAt ?? '') ||
					b - a
			);
		say(
			paint.dim(
				`${ids.length} events past their wait for lists, to keep for their results (newest first, up to the request budget)`
			)
		);
		if (ids.length === 0) return 0;
	} else if (args.pending && args.derive) {
		// Past their wait, so otherwise never retried, and not yet tried with the tiebreak rule. Newest first: a run
		// stops at its request budget, and a recent event is the one a player looks for.
		ids = lapsed(waiting, now)
			.filter((id) => NOT_YET_DERIVED.test(waiting[String(id)].reason))
			.sort(
				(a, b) =>
					(waiting[String(b)].startedAt ?? '').localeCompare(waiting[String(a)].startedAt ?? '') ||
					b - a
			);
		say(
			paint.dim(
				`${ids.length} events past their wait for standings, to rank from their matches (newest first, up to the request budget)`
			)
		);
		if (ids.length === 0) return 0;
	} else if (args.pending) {
		const { total, due, resting, upcoming, gaveUp } = tally(waiting, now, rest);
		say(
			paint.dim(
				`${total} total · ${due} due now · ${resting} tried within ${RECHECK_HOURS}h${args.now ? ' (--now: retried anyway)' : ''} · ${upcoming} not started · ${gaveUp} given up on`
			)
		);
		if (ids.length === 0) {
			say(
				total === 0
					? 'Nothing is waiting.'
					: 'Nothing is due (--list says when; `pnpm melee <id>` tries one now).'
			);
			return 0;
		}
	}
	if (args.discover) {
		// An event still open is remembered the moment it is seen, with or without `--ingest`: the search is newest
		// *created* first and an event is often made weeks before it is played, so once it ends nothing walks that far
		// back to find it. The pending list retries it once it has started.
		const track = async (events: readonly Found[]) => {
			for (const event of events) {
				waiting = remember(
					waiting,
					event.id,
					{
						name: event.name,
						reason: `${event.id} is "${event.status}", not Ended. Try again when it's over.`,
						startedAt: `${event.date}T00:00:00.000Z`
					},
					now
				);
			}
			await writeFile(PENDING_PATH, serializePending(waiting));
		};
		const { candidates } = await discoverNew(client, args, targets, waiting, skipped, track);
		if (!args.ingest) {
			if (candidates.length > 0) say(`\n${commandFor(candidates)}`);
			return 0;
		}
		// Besides what is new: events that were not over when last seen and may be now. Only those, not
		// every id waiting: most of the rest are events that will never have lists, a trip each to learn.
		const retry = dueFirst(waiting, now).filter((id) => NOT_ENDED.test(waiting[String(id)].reason));
		ids = [...new Set([...retry, ...ingestOrder(candidates).map((event) => event.id)])];
		if (ids.length === 0) return 0;
		say(paint.dim('\nIngesting them:'));
	}

	if (args.reparse) {
		let worst = 0;
		for (const target of targets) worst = Math.max(worst, await reparse(target, cards, args.yes));
		return worst;
	}

	// Events nobody named: `--pending` retries what was remembered, `--discover` finds what is new.
	const sweeping = args.pending || args.discover;
	let exit = 0;
	const raise = (code: number) => {
		exit = Math.max(exit, code);
	};

	// A real run leaves what a database already holds alone: re-fetching an event costs ~20 paced
	// requests to Melee. `--force` is how a repair or a late deck gets in; `--check` always fetches.
	// Each database answers for itself, so an event only one of them lacks is fetched once and written
	// to just that one.
	const stored = new Map<Target, Set<number>>(
		targets.map((target) => [
			target,
			args.check || args.force ? new Set<number>() : heldIn(target, ids)
		])
	);

	// An event local holds and production lacks is copied, not fetched (`copy.ts`). Rows are read from local a few
	// events at a time: a `wrangler` process per table is the cost, so one event at a time would be slower than Melee.
	const copyable = (id: number) =>
		copyPlan(targets, (target) => stored.get(target)?.has(id) ?? false);
	// A sweep copies a few at a time, after everything that needs Melee: copying thousands of backlog events takes
	// hours, and the run is one job among others (the schedule doesn't start another until it ends), so a backlog
	// must not keep today's results waiting.
	if (sweeping) {
		const copies = ids.filter((id) => copyable(id));
		const fetches = ids.filter((id) => !copyable(id));
		if (copies.length > MAX_COPIES_PER_SWEEP) {
			say(
				paint.dim(
					`${copies.length - MAX_COPIES_PER_SWEEP} events local holds and production lacks wait for later runs: ` +
						`a sweep copies ${MAX_COPIES_PER_SWEEP}, after what needs Melee.`
				)
			);
		}
		ids = [...fetches, ...copies.slice(0, MAX_COPIES_PER_SWEEP)];
	}
	const copying = ids.filter((id) => copyable(id));
	const copied = new Map<number, ReturnType<typeof readEvents>>();
	const rowsToCopy = (from: Target, id: number) => {
		if (!copied.has(id)) {
			const batch = copying.slice(copying.indexOf(id), copying.indexOf(id) + COPY_BATCH);
			const rows = readEvents(from, batch);
			for (const each of batch) copied.set(each, rows);
		}
		const rows = copied.get(id)!;
		copied.delete(id);
		return { mine: rows.events.get(id), players: rows.players };
	};

	// A copy carries every column local has. If production hasn't had a migration yet, each insert would fail one
	// `wrangler` call at a time, so the first event says so and the run stops.
	const columns = new Map<string, Set<string>>();
	const lackedBy = (target: Target, rows: EventRows) => {
		const lacking: string[] = [];
		for (const table of OWNED_TABLES) {
			if (rows[table].length === 0) continue;
			const key = `${target.remote}:${table}`;
			if (!columns.has(key)) {
				const info = select(target, `PRAGMA table_info(${table})`);
				columns.set(key, new Set(info.map((row) => String(row.name))));
			}
			for (const column of Object.keys(rows[table][0])) {
				if (!columns.get(key)!.has(column)) lacking.push(`${table}.${column}`);
			}
		}
		return lacking;
	};

	// What becomes of an event that isn't written; under `--check` nothing does, so it says so.
	const outcome = (action: string) =>
		args.check ? `${action} (--check: nothing recorded)` : action;

	// Saved after every id, so an interrupted run keeps what it learned.
	const settle = async (next: Pending) => {
		if (serializePending(next) === serializePending(waiting)) return;
		waiting = next;
		await writeFile(PENDING_PATH, serializePending(waiting));
	};

	for (const id of ids) {
		say(paint.bold(`\n${id}`));
		// Whether this id is finished with: written everywhere it was wanted (or already there).
		let done = !args.check;
		let refusal: Refusal | undefined;
		let skipping: SkipEvent | undefined;
		const wanting = targets.filter((target) => !stored.get(target)?.has(id));
		for (const target of targets) {
			if (!wanting.includes(target)) {
				say(
					paint.dim(`  ○ already in the ${targetName(target)} database (--force fetches it again)`)
				);
			}
		}
		if (wanting.length === 0) {
			await settle(forget(waiting, [id]));
			continue;
		}
		const copy = copyable(id);
		if (copy) {
			const { mine, players } = rowsToCopy(copy.from, id);
			// Nothing to copy from if local's rows are gone (it was deleted since the list was read): fetch instead.
			if (mine && mine.tournaments.length > 0) {
				const lacking = copy.into.flatMap((target) => lackedBy(target, mine));
				if (lacking.length > 0) {
					say(
						paint.remove(
							`  ✗ production lacks ${[...new Set(lacking)].join(', ')}: apply the pending migrations ` +
								'(`wrangler d1 migrations apply DB --remote`), then run again.'
						)
					);
					return 2;
				}
				const statements = promoteStatements(id, mine, players);
				const name = String(mine.tournaments[0].name ?? id);
				say(`  ${name}` + paint.dim('\n  copied from the local database; no request to melee.gg'));
				let written = true;
				for (const target of copy.into) {
					try {
						if (!(await approved(target, `${name}: ${statements.length} statements.`, args.yes))) {
							written = false;
							raise(2);
							continue;
						}
						await runFile(target, toFile(statements));
						say(
							paint.ok(`  ✓ written to the ${targetName(target)} database`) +
								paint.dim(` (${statements.length} statements)`)
						);
					} catch (error) {
						say(
							paint.remove(
								`  ✗ ${targetName(target)}: ${error instanceof Error ? error.message : String(error)}`
							)
						);
						written = false;
						raise(2);
					}
				}
				if (written) await settle(forget(waiting, [id]));
				else say(paint.dim('  → not recorded; a rerun tries it again'));
				continue;
			}
		}
		try {
			const { built, violations, findings } = await ingestTournament(client, id, {
				resultsOnly: args.resultsOnly,
				probe: args.probe,
				cards,
				log: (line) => say(paint.dim(`  ${line}`))
			});

			for (const finding of findings) say(paint.change(`  ! ${finding}`));
			if (violations.length > 0) {
				for (const violation of violations) say(paint.remove(`  ✗ ${violation}`));
				say(paint.remove(`  not written: ${violations.length} invariant(s) violated`));
				// Remembered like an event that isn't ready: retried while it might still be fixed, given up on
				// after the same days, and never offered again by `--discover`. A sweep hears about it once: a
				// repeat of what is already recorded is old news (the next run would only fail the same way); an
				// id you named is always worth hearing about.
				const reason = violationReason(violations);
				const repeat = waiting[String(id)]?.reason === reason;
				const at = new Date();
				const next = remember(
					waiting,
					id,
					{
						name: built.tournament.name,
						reason,
						startedAt: built.tournament.startsAt.toISOString()
					},
					at
				);
				say(
					paint.dim(
						`  → ${outcome(
							giveUpAt(next[String(id)]) <= at
								? `recorded, not retried: ${GIVE_UP_DAYS} days have passed since the event`
								: `recorded: ${describeSchedule(next[String(id)], at)}`
						)}`
					)
				);
				if (!args.check) await settle(next);
				if (!(repeat && sweeping)) raise(2);
				continue;
			}

			const { tournament, standings, matches, decks, notes } = built;
			say(
				`  ${tournament.name}` +
					paint.dim(
						`\n  ${standings.length} standings · ${matches.length} matches · ${decks.length} decks` +
							(tournament.resultsOnly ? ' · kept for its results (no lists)' : '') +
							(tournament.standingsDerived
								? ' · ranking derived from the matches (not published)'
								: '') +
							(notes.zeroRecordPlayers.length
								? ` · ${notes.zeroRecordPlayers.length} played nothing`
								: '')
					)
			);

			const statements = writeStatements(built);
			for (const target of wanting) {
				try {
					if (args.check) {
						const queries = storedQueries(id);
						const current = new Map(
							OWNED_TABLES.map((table) => [table, select(target, queries[table])] as const)
						);
						const differences = diffAgainstStored(built, current);
						if (differences.length === 0)
							say(paint.ok(`  ✓ the ${targetName(target)} database is current`));
						else {
							say(paint.change(`  ${targetName(target)}:`));
							for (const difference of differences) say(paint.change(`  ~ ${difference}`));
							raise(1);
						}
						continue;
					}

					if (
						!(await approved(
							target,
							`${tournament.name}: ${statements.length} statements.`,
							args.yes
						))
					) {
						done = false;
						raise(2);
						continue;
					}
					await runFile(target, toFile(statements));
					say(
						paint.ok(`  ✓ written to the ${targetName(target)} database`) +
							paint.dim(` (${statements.length} statements)`)
					);
				} catch (error) {
					// One database failing must not stop the other from getting the event.
					say(
						paint.remove(
							`  ✗ ${targetName(target)}: ${error instanceof Error ? error.message : String(error)}`
						)
					);
					done = false;
					raise(2);
				}
			}
		} catch (error) {
			if (error instanceof RequestLimitError) {
				say(paint.remove(`  ✗ ${error.message}`));
				say(
					paint.dim(
						args.discover
							? `\nRun again to carry on: discover ingests oldest first, so the next run finds the rest.`
							: `\nRun again to carry on: --pending tries the longest-waiting ids first.`
					)
				);
				return 2;
			}
			if (error instanceof SkipEvent) {
				// An answer, not a failure: the event is what it is, so no exit code is raised.
				say(paint.dim(`  ○ ${error.message}`));
				skipping = error;
			} else {
				if (error instanceof Refusal) {
					say(paint.change(`  ○ ${error.message}`));
					refusal = error;
				} else {
					say(paint.remove(`  ✗ ${error instanceof Error ? error.message : String(error)}`));
					done = false;
				}
				// Not ready is an answer when a sweep asks about events nobody picked (a scheduled run would
				// fail every time otherwise); for an id you named it is a failure worth hearing about.
				if (!(refusal && sweeping)) raise(2);
			}
		}

		// Not ready is remembered, so the id is only ever looked up once; written is forgotten.
		// `--check` writes nothing, and neither does it touch the list.
		const at = new Date();
		if (skipping) {
			say(paint.dim(`  → ${outcome('skipped for good; never looked at again')}`));
			if (args.check) continue;
			// Skipped for good: kept apart from the waiting list, which is only for "not yet".
			skipped = skip(skipped, id, { name: skipping.eventName, format: skipping.format }, at);
			await writeFile(SKIPPED_PATH, serializeSkipped(skipped));
			await settle(forget(waiting, [id]));
		} else if (refusal) {
			const next = remember(
				waiting,
				id,
				{ name: refusal.eventName, reason: refusal.message, startedAt: refusal.startedAt },
				at
			);
			const entry = next[String(id)];
			say(
				paint.dim(
					`  → ${outcome(
						giveUpAt(entry) <= at
							? `not retried: ${GIVE_UP_DAYS} days have passed since the event`
							: `waiting: ${describeSchedule(entry, at)}`
					)}`
				)
			);
			if (!args.check) await settle(next);
		} else if (!done && !args.check) {
			say(paint.dim(`  → ${outcome('not recorded; a rerun tries it again')}`));
		} else if (!args.check) {
			await settle(forget(waiting, [id]));
		}
	}

	say(paint.dim(`\n${client.requests} requests to melee.gg`));
	if (idsOf(waiting).length > 0) {
		say(
			paint.dim(
				`${idsOf(waiting).length} waiting to be ready: pnpm melee --pending to try again, --list to see why.`
			)
		);
	}
	return exit;
}

try {
	process.exitCode = await main();
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	// The usage is for a mistyped command; a run that hit its own request ceiling isn't one.
	if (!(error instanceof RequestLimitError)) console.error(USAGE);
	process.exitCode = 2;
}
