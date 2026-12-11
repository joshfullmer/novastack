/**
 * The event catalog: every Melee event whose result is final (Ended or Canceled) that the search has ever shown us,
 * kept whether or not it was ever ingested. Getting the ids to ask about is the hard part of the whole ingest, so it is
 * recorded rather than recomputed: `docs/spec/tournaments.md` §4.5.
 *
 * Only facts that cannot change are stored (an event that has ended stays ended; its name, date and size are settled),
 * so a row is written once and never rewritten. The file only grows, a line per event, which keeps its commits small.
 * Events still open are not in it: the first pages of the search show them on every run anyway, and `--pending` holds
 * the ones we have started waiting for.
 *
 * What the catalog is *not*: what was ingested (the databases say that), what is waiting (`pending.ts`) or what was
 * skipped (`skipped.ts`). The ids still to do are the catalog minus those three, a query (`missing`), so changing a
 * filter (`--since`, the player floor, the names) never means reading Melee again.
 *
 * Pure; the CLI owns the file. Plain JSON, one event per line, ids in numeric order, so it diffs well in git.
 */
import * as v from 'valibot';
import { isCanceled } from './ingest.ts';
import type { Found } from './discover.ts';

const EntrySchema = v.object({
	name: v.string(),
	/** `YYYY-MM-DD`, Melee's start date. */
	date: v.pipe(v.string(), v.regex(/^\d{4}-\d{2}-\d{2}$/)),
	players: v.number(),
	organizer: v.nullable(v.string()),
	/** Absent unless the event was called off. */
	canceled: v.optional(v.boolean())
});
export type CatalogEntry = v.InferOutput<typeof EntrySchema>;

const WalkSchema = v.object({
	/** A walk has reached the last page of the search: every event Melee lists has been seen at least once. */
	complete: v.boolean(),
	/**
	 * While not complete: the furthest page a `--deep` walk has read, so the next one carries on from there instead
	 * of starting over. Absent once complete.
	 */
	seededThrough: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0)))
});
export type Walk = v.InferOutput<typeof WalkSchema>;

const CatalogSchema = v.object({
	walk: WalkSchema,
	events: v.record(v.pipe(v.string(), v.regex(/^\d+$/)), EntrySchema)
});
export type Catalog = {
	readonly walk: Walk;
	readonly events: Readonly<Record<string, CatalogEntry>>;
};

export const emptyCatalog = (): Catalog => ({ walk: { complete: false }, events: {} });

export const catalogIds = (catalog: Catalog): number[] =>
	Object.keys(catalog.events)
		.map(Number)
		.sort((a, b) => a - b);

/** The file's text → what it holds. Empty or absent text is an empty catalog; anything else must be valid. */
export function parseCatalog(text: string | null): Catalog {
	if (text === null || text.trim() === '') return emptyCatalog();
	return v.parse(CatalogSchema, JSON.parse(text));
}

/** One event to a line and ids in order, so a re-save changes only what changed. */
export function serializeCatalog(catalog: Catalog): string {
	const lines = catalogIds(catalog).map(
		(id) => `\t\t"${id}": ${JSON.stringify(catalog.events[String(id)])}`
	);
	return (
		`{\n\t"walk": ${JSON.stringify(catalog.walk)},\n\t"events": {\n` +
		`${lines.join(',\n')}${lines.length > 0 ? '\n' : ''}\t}\n}\n`
	);
}

/** An event whose result can no longer change, so it may be recorded. */
export const isFinal = (event: Pick<Found, 'status'>): boolean =>
	event.status === 'Ended' || isCanceled(event.status);

/**
 * The catalog with the final events of `found` added. One already recorded is left exactly as it was; open events are
 * not recorded. Returns the same catalog when nothing is new.
 */
export function record(catalog: Catalog, found: readonly Found[]): Catalog {
	let events: Record<string, CatalogEntry> | null = null;
	for (const event of found) {
		const key = String(event.id);
		if (!isFinal(event) || key in catalog.events || (events !== null && key in events)) continue;
		events ??= { ...catalog.events };
		events[key] = {
			name: event.name,
			date: event.date,
			players: event.players,
			organizer: event.organizer,
			...(isCanceled(event.status) ? { canceled: true } : {})
		};
	}
	return events === null ? catalog : { ...catalog, events };
}

/** A walk read up to `page`; `last` says it was the last page of the search. */
export function walked(catalog: Catalog, page: number, last: boolean): Catalog {
	if (last) return { ...catalog, walk: { complete: true } };
	if (catalog.walk.complete) return catalog;
	return {
		...catalog,
		walk: { complete: false, seededThrough: Math.max(page, catalog.walk.seededThrough ?? 0) }
	};
}

/** The catalog's events as the search lists them, newest first (ids rise with creation). */
export const asFound = (catalog: Catalog): Found[] =>
	catalogIds(catalog)
		.reverse()
		.map((id) => {
			const entry = catalog.events[String(id)];
			return {
				id,
				name: entry.name,
				date: entry.date,
				status: entry.canceled ? 'Canceled' : 'Ended',
				players: entry.players,
				organizer: entry.organizer
			};
		});

/**
 * Whether a page of search results is ground already covered, so the walk may stop: it shows at least one final event,
 * every final event on it is one we already know (from the catalog, read before this page was recorded, or because it is
 * held, waiting or skipped), and every event still open is one we are already waiting for. An open event nobody is
 * tracking yet is exactly what a walk must not stop in front of: a result is only found again if it was remembered while
 * it was open. A page of only open events proves nothing, so the walk goes on past it.
 */
export function covered(
	page: readonly Pick<Found, 'id' | 'status'>[],
	known: {
		catalog: ReadonlySet<number>;
		stored: ReadonlySet<number>;
		waiting: ReadonlySet<number>;
		skipped: ReadonlySet<number>;
	}
): boolean {
	const finals = page.filter(isFinal);
	const open = page.filter((event) => !isFinal(event));
	return (
		finals.length > 0 &&
		finals.every(
			({ id }) =>
				known.catalog.has(id) ||
				known.stored.has(id) ||
				known.waiting.has(id) ||
				known.skipped.has(id)
		) &&
		open.every(({ id }) => known.waiting.has(id) || known.skipped.has(id) || known.stored.has(id))
	);
}

/** Where a `--deep` walk starts: back a couple of pages from where the last one stopped, since the pages shift as events are made. */
export const DEEP_OVERLAP = 3;
export function deepStart(catalog: Catalog): number {
	return catalog.walk.complete
		? 1
		: Math.max(1, (catalog.walk.seededThrough ?? 0) - DEEP_OVERLAP + 1);
}

/** What became of each event in the catalog. */
export type Coverage = {
	total: number;
	held: number;
	waiting: number;
	skipped: number;
	canceled: number;
	/** Neither held, waiting, skipped nor canceled: the ids still to do, by start month (`YYYY-MM`), then by size. */
	missing: { total: number; byMonth: [string, number][]; small: number };
	/** Ids we hold, wait for or have skipped that the catalog has never seen (before it existed, or still open). */
	outside: number;
	first: string | null;
	last: string | null;
};

/**
 * The catalog against what the databases hold, what is waiting and what is skipped. `small` counts the missing events
 * under `minPlayers`, which a default run leaves alone.
 */
export function coverage(
	catalog: Catalog,
	state: {
		stored: ReadonlySet<number>;
		waiting: ReadonlySet<number>;
		skipped: ReadonlySet<number>;
	},
	minPlayers: number
): Coverage {
	const result: Coverage = {
		total: 0,
		held: 0,
		waiting: 0,
		skipped: 0,
		canceled: 0,
		missing: { total: 0, byMonth: [], small: 0 },
		outside: 0,
		first: null,
		last: null
	};
	const months = new Map<string, number>();
	for (const id of catalogIds(catalog)) {
		const entry = catalog.events[String(id)];
		result.total += 1;
		if (result.first === null || entry.date < result.first) result.first = entry.date;
		if (result.last === null || entry.date > result.last) result.last = entry.date;
		if (state.stored.has(id)) result.held += 1;
		else if (state.waiting.has(id)) result.waiting += 1;
		else if (state.skipped.has(id)) result.skipped += 1;
		else if (entry.canceled) result.canceled += 1;
		else {
			result.missing.total += 1;
			if (entry.players < minPlayers) result.missing.small += 1;
			const month = entry.date.slice(0, 7);
			months.set(month, (months.get(month) ?? 0) + 1);
		}
	}
	result.missing.byMonth = [...months].sort(([a], [b]) => a.localeCompare(b));
	const inCatalog = new Set(catalogIds(catalog));
	for (const set of [state.stored, state.waiting, state.skipped]) {
		for (const id of set) if (!inCatalog.has(id)) result.outside += 1;
	}
	return result;
}
