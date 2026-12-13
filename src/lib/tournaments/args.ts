/**
 * `pnpm melee`'s command line — `docs/spec/tournaments.md` §4.
 *
 * Strict: an unknown flag, a non-numeric id, or a flag that makes no sense with another is an error
 * before anything touches Melee or a database. The default target is the LOCAL database; production
 * is written only when `--remote` is typed, and then the local one too so the two hold the same events.
 */
import { parseArgs } from 'node:util';

export type Args = {
	/** Melee tournament ids, in the order given. Empty only for `--reparse` and `--promote` (all of them). */
	ids: number[];
	remote: boolean;
	/** Skip the "write PRODUCTION?" question; for a run nobody is at the keyboard for. */
	yes: boolean;
	check: boolean;
	/** Fetch and rewrite ids that are already stored, instead of skipping them. */
	force: boolean;
	reparse: boolean;
	/** Copy what the local database holds to production, with no trip to Melee. */
	promote: boolean;
	/** Retry every id remembered as not ready yet (`scripts/melee-pending.json`). */
	pending: boolean;
	/** `--pending`: retry ids tried within the last few hours too, not only the ones that have rested. */
	now: boolean;
	/**
	 * Keep an event with no published lists for its results (`docs/wayfinder/teams/tickets/13-*`). With `--pending`:
	 * the ids whose 3-day window has **lapsed**, which are otherwise never retried. With ids: those ids, however
	 * old, as results-only if no list is found.
	 */
	resultsOnly: boolean;
	/**
	 * When no standing shows a list, how many players are asked about before the event is turned away, `Infinity` for
	 * all of them (`--probe all`). Null leaves it to the event's kind (`ingest.ts`: every player for a Regional and its
	 * side events, a sample of 7 otherwise).
	 */
	probe: number | null;
	/**
	 * With `--pending`: the ids whose 3-day window has **lapsed** while they waited on standings the organizer never
	 * published and which no run has yet tried to rank from the matches (`derive.ts`). Newest first. A run that
	 * finds the rule doesn't hold for one records why, and it is not selected again.
	 */
	derive: boolean;
	/** Show the remembered ids and why each is waiting; touches no database and no network. */
	list: boolean;
	/** Stop remembering the ids given. */
	forget: boolean;
	/** List tournaments Melee has that the local database doesn't: read-only, ingests nothing. */
	discover: boolean;
	/** What the event catalog says is done and missing, against the databases: no request to Melee, nothing written. */
	coverage: boolean;
	/** `--discover`: words to search tournament names for; empty lists every Cyberpunk TCG event. */
	search: string;
	/** `--discover`: the most pages of eight to read; by default as many as it takes to reach events already held. */
	pages: number;
	/** `--discover`: read every page rather than stopping where new events seem to end. */
	deep: boolean;
	/** `--discover`: only events whose name holds one of these (any case, spaces ignored); empty for all. */
	names: string[];
	/** `--discover`: skip events with fewer players. */
	minPlayers: number;
	/** `--discover`: skip events that started before this date (`YYYY-MM-DD`). */
	since: string | null;
	/** `--discover`: ingest what it finds, as `pnpm melee <ids>` would, instead of listing it. */
	ingest: boolean;
	/** A throwaway local database directory (`wrangler --persist-to`), for trying a run out. */
	persistTo: string | undefined;
	maxRequests: number | undefined;
};

/** Events smaller than this are left alone by `--discover`: few players, and seldom a decklist. */
export const MIN_PLAYERS = 8;

export const USAGE = `usage: pnpm melee <id> [id …] [--force] [--check] [--remote [--yes]] [--max-requests N]
       pnpm melee --reparse [--remote]
       pnpm melee --promote [id …] [--check] [--yes]
       pnpm melee --pending [--now] [--remote [--yes]]
                                                   try again every id that wasn't ready; --now skips the rest period
       pnpm melee <id> [id …] --probe <N|all>      ask N players (or every one) about a list before giving up on an event
                                                   with none showing; the default is every player for a Regional and
                                                   its side events, 7 for the rest
       pnpm melee --pending --results-only [--remote [--yes]]
                                                   keep the events whose wait for lists has run out, for their
                                                   results (standings, rounds, matches; no decks)
       pnpm melee --pending --derive [--max-requests N] [--remote [--yes]]
                                                   rank, from their matches, the lapsed events whose organizer never
                                                   published final standings (each one only if the rule first
                                                   reproduces the last round Melee did publish)
       pnpm melee <id> --results-only              the same for one event, if it still shows no list
       pnpm melee --discover [--search words] [--name word …] [--pages N | --deep] [--min-players N] [--since YYYY-MM-DD]
                  [--ingest [--check] [--remote [--yes]]]
                                                   list tournaments Melee has that we don't, or ingest them
       pnpm melee --coverage [--remote] [--min-players N]
                                                   the event catalog against what is held, waiting and skipped
       pnpm melee --list                           which ids are waiting, and why
       pnpm melee --forget <id> [id …]             stop waiting for those, or skipping them
  Writes the LOCAL database; --remote writes PRODUCTION as well. A database that already has an id
  skips it unless --force.`;

export function parseCli(argv: readonly string[]): Args {
	const { values, positionals } = parseArgs({
		args: [...argv],
		allowPositionals: true,
		strict: true,
		options: {
			remote: { type: 'boolean', default: false },
			yes: { type: 'boolean', default: false },
			check: { type: 'boolean', default: false },
			force: { type: 'boolean', default: false },
			reparse: { type: 'boolean', default: false },
			promote: { type: 'boolean', default: false },
			pending: { type: 'boolean', default: false },
			now: { type: 'boolean', default: false },
			'results-only': { type: 'boolean', default: false },
			probe: { type: 'string' },
			derive: { type: 'boolean', default: false },
			list: { type: 'boolean', default: false },
			forget: { type: 'boolean', default: false },
			discover: { type: 'boolean', default: false },
			coverage: { type: 'boolean', default: false },
			search: { type: 'string' },
			name: { type: 'string', multiple: true },
			pages: { type: 'string' },
			deep: { type: 'boolean', default: false },
			'min-players': { type: 'string' },
			since: { type: 'string' },
			ingest: { type: 'boolean', default: false },
			'persist-to': { type: 'string' },
			'max-requests': { type: 'string' }
		}
	});

	const ids = positionals.map((text) => {
		const id = Number(text);
		if (!/^\d+$/.test(text) || !Number.isSafeInteger(id) || id <= 0) {
			throw new Error(`"${text}" is not a Melee tournament id (a positive whole number).`);
		}
		return id;
	});
	if (new Set(ids).size !== ids.length) throw new Error('A tournament id was given twice.');

	let maxRequests: number | undefined;
	if (values['max-requests'] !== undefined) {
		maxRequests = Number(values['max-requests']);
		if (!Number.isInteger(maxRequests) || maxRequests <= 0) {
			throw new Error('--max-requests wants a positive whole number.');
		}
	}

	let probe: number | null = null;
	if (values.probe !== undefined) {
		probe = values.probe === 'all' ? Infinity : Number(values.probe);
		if (
			probe !== Infinity &&
			(!/^\d+$/.test(values.probe) || !Number.isSafeInteger(probe) || probe < 1)
		) {
			throw new Error('--probe wants a whole number, 1 or more, or "all".');
		}
	}

	const whole = (flag: string, text: string | undefined, fallback: number, least: number) => {
		if (text === undefined) return fallback;
		const number = Number(text);
		if (!/^\d+$/.test(text) || !Number.isSafeInteger(number) || number < least) {
			throw new Error(`--${flag} wants a whole number, ${least} or more.`);
		}
		return number;
	};
	if (values.deep && values.pages !== undefined) {
		throw new Error('--deep reads every page; it takes no --pages.');
	}
	// A plain `--discover` reads until it reaches ground already covered, however far that is: a cap would leave
	// a gap behind it that the next run, stopping at its first page, never reads.
	const pages = values.deep ? Infinity : whole('pages', values.pages, Infinity, 1);
	const minPlayers = whole('min-players', values['min-players'], MIN_PLAYERS, 0);
	const discover = values.discover;
	const coverage = values.coverage;
	if (
		!discover &&
		(values.search !== undefined ||
			values.name !== undefined ||
			values.pages ||
			values.deep ||
			(values['min-players'] && !coverage) ||
			values.since ||
			values.ingest)
	) {
		throw new Error(
			'--search, --name, --pages, --deep, --min-players, --since and --ingest only go with --discover.'
		);
	}
	const since = values.since ?? null;
	if (since !== null && !/^\d{4}-\d{2}-\d{2}$/.test(since)) {
		throw new Error('--since wants a date like 2026-11-01.');
	}

	const reparse = values.reparse;
	if (reparse && (ids.length > 0 || values.check)) {
		throw new Error('--reparse takes no ids and no --check.');
	}
	if (values.force && (reparse || values.check)) {
		throw new Error('--force only applies to a real run; --check and --reparse never skip.');
	}
	const promote = values.promote;
	if (promote && (reparse || values.remote || values.force || values['persist-to'] !== undefined)) {
		throw new Error(
			'--promote copies local to production by itself; it takes no --remote, --force, --reparse or --persist-to.'
		);
	}
	if (promote && values['max-requests'] !== undefined) {
		throw new Error('--promote makes no requests to Melee, so --max-requests means nothing.');
	}
	const { pending, list, forget } = values;
	if ([reparse, promote, pending, list, forget, discover, coverage].filter(Boolean).length > 1) {
		throw new Error(
			'--reparse, --promote, --pending, --list, --forget, --discover and --coverage are each their own run.'
		);
	}
	if (coverage && (ids.length > 0 || values.check || values.force || values.yes)) {
		throw new Error('--coverage takes no ids, and only --remote and --min-players with it.');
	}
	// Listing is read-only; ingesting takes the flags a normal run does, except --force (what is stored
	// is what tells it to stop).
	const writes = discover && values.ingest;
	if (
		discover &&
		(ids.length > 0 ||
			values.force ||
			(!writes &&
				(values.check || values.remote || values.yes || values['persist-to'] !== undefined)))
	) {
		throw new Error(
			writes
				? '--discover --ingest takes no ids and no --force.'
				: '--discover takes no ids, and --check, --remote, --yes and --persist-to only with --ingest.'
		);
	}
	if ((list || forget) && (values.check || values.force || values.remote || values.yes)) {
		throw new Error('--list and --forget take no other flags.');
	}
	if (values.now && !pending) throw new Error('--now only goes with --pending.');
	if (values.derive && !pending) throw new Error('--derive only goes with --pending.');
	if (values.derive && (values.now || values['results-only'])) {
		throw new Error(
			'--derive is for events past their wait, which --now (inside it) and --results-only (a different rescue) are not.'
		);
	}
	if (values['results-only'] && (reparse || promote || list || forget || discover)) {
		throw new Error('--results-only goes with event ids or --pending.');
	}
	if (values['results-only'] && values.now) {
		throw new Error(
			'--now retries ids still inside their wait; --results-only is for those past it.'
		);
	}
	if ((pending || list) && ids.length > 0) {
		throw new Error(`--${pending ? 'pending' : 'list'} takes no ids; it uses the ones remembered.`);
	}
	if (forget && ids.length === 0) throw new Error('--forget wants the ids to forget.');
	if (
		!reparse &&
		!promote &&
		!pending &&
		!list &&
		!forget &&
		!discover &&
		!coverage &&
		ids.length === 0
	)
		throw new Error('Give at least one Melee tournament id.');
	if (values.remote && values['persist-to'] !== undefined) {
		throw new Error(
			"--persist-to is for a local scratch database; it can't be used with --remote."
		);
	}

	return {
		ids,
		remote: values.remote,
		yes: values.yes,
		check: values.check,
		force: values.force,
		reparse,
		promote,
		pending,
		now: values.now,
		resultsOnly: values['results-only'],
		probe,
		derive: values.derive,
		list,
		forget,
		discover,
		coverage,
		search: values.search?.trim() ?? '',
		pages,
		names: (values.name ?? []).map((word) => word.trim()).filter(Boolean),
		deep: values.deep,
		minPlayers,
		since,
		ingest: values.ingest,
		persistTo: values['persist-to'],
		maxRequests
	};
}
