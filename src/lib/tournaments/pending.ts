/**
 * Events that were asked for before they were ready — `docs/spec/tournaments.md` §4.5.
 *
 * Finding a Melee id is the slow, manual part of adding an event, and an event still in progress (or
 * one whose results or lists aren't up yet) refuses to ingest. So a refusal is remembered here, and
 * `pnpm melee --pending` tries them all again later: the id is only ever looked up once. Pure; the
 * CLI owns the file. Plain JSON keyed by id so it reads and diffs well in git.
 */
import * as v from 'valibot';

const EntrySchema = v.object({
	/** Melee's name for the event, so the list is readable; null when Melee hadn't answered. */
	name: v.nullable(v.string()),
	/** Why it wasn't ingested, as the refusal said it. */
	reason: v.string(),
	/** When the event took place, from Melee. Absent from entries written before it was kept. */
	startedAt: v.nullish(v.string()),
	firstTried: v.string(),
	lastTried: v.string(),
	attempts: v.pipe(v.number(), v.integer(), v.minValue(1))
});

export type PendingEntry = v.InferOutput<typeof EntrySchema>;
export type Pending = Readonly<Record<string, PendingEntry>>;

const PendingSchema = v.record(v.pipe(v.string(), v.regex(/^\d+$/)), EntrySchema);

export const idsOf = (pending: Pending): number[] =>
	Object.keys(pending)
		.map(Number)
		.sort((a, b) => a - b);

const HOUR = 3_600_000;
/** No id is looked at again sooner than this: most refusals are events that will never have lists. */
export const RECHECK_HOURS = 6;
/**
 * An id still not ready this long after its event took place is assumed never to be: it is no longer
 * retried. It stays in the file, or `--discover` would offer the event again and start the wait over.
 * Every entry has been tried once, so an event already this old gets that one check and no more.
 */
export const GIVE_UP_DAYS = 3;
/** `--pending` retries many ids, most of them several requests each, so it gets a bigger budget. */
export const PENDING_MAX_REQUESTS = 2000;

export const nextTry = (entry: PendingEntry): Date =>
	new Date(new Date(entry.lastTried).getTime() + RECHECK_HOURS * HOUR);

/** From the event's date; for an entry that never kept one, from when it was first tried. */
export const giveUpAt = (entry: PendingEntry): Date =>
	new Date(new Date(entry.startedAt ?? entry.firstTried).getTime() + GIVE_UP_DAYS * 24 * HOUR);

/**
 * Ids whose event has not started: Melee refuses them for months when an organizer opens an event early
 * (results run newest-created first, so a listing finds them long before they matter), and asking sooner
 * cannot help. An entry that never kept a date is not held back.
 */
export const upcoming = (pending: Pending, now: Date): number[] =>
	idsOf(pending).filter((id) => startsAfter(pending[String(id)], now));

const startsAfter = (entry: PendingEntry, now: Date): boolean =>
	entry.startedAt != null && new Date(entry.startedAt) > now;

/** Ids whose event is `GIVE_UP_DAYS` behind them: kept, not retried. */
export const lapsed = (pending: Pending, now: Date): number[] =>
	idsOf(pending).filter((id) => giveUpAt(pending[String(id)]) <= now);

/**
 * The ids to try at `now`, least recently tried first: not looked at in the last `RECHECK_HOURS`, not
 * `lapsed`, and not `upcoming`. A run is capped in requests, so a long list never finishes in one; numeric order would
 * retry the same low ids every time and never reach the rest.
 *
 * `ignoreWait` drops the `RECHECK_HOURS` rest and nothing else: a lapsed id is still left alone, since
 * asking again sooner is a different request from asking again after the event has stopped mattering.
 */
export const dueFirst = (pending: Pending, now: Date, { ignoreWait = false } = {}): number[] => {
	const future = new Set(upcoming(pending, now));
	return idsOf(pending)
		.filter(
			(id) =>
				(ignoreWait || nextTry(pending[String(id)]) <= now) &&
				giveUpAt(pending[String(id)]) > now &&
				!future.has(id)
		)
		.sort(
			(a, b) => pending[String(a)].lastTried.localeCompare(pending[String(b)].lastTried) || a - b
		);
};

/** Where the list stands at `now`: how many are worth a try, are resting, have not started, or have been given up on. */
export function tally(pending: Pending, now: Date, options: { ignoreWait?: boolean } = {}) {
	const total = idsOf(pending).length;
	const due = dueFirst(pending, now, options).length;
	const gaveUp = lapsed(pending, now).length;
	const notYet = upcoming(pending, now).length;
	return { total, due, gaveUp, upcoming: notYet, resting: total - due - gaveUp - notYet };
}

/** The file's text → what it holds. Empty or absent text is an empty list; anything else must be valid. */
export function parsePending(text: string | null): Pending {
	if (text === null || text.trim() === '') return {};
	const raw: unknown = JSON.parse(text);
	if (Array.isArray(raw))
		throw new Error('The pending list is an object keyed by id, not an array.');
	return v.parse(PendingSchema, raw);
}

/** Ids in numeric order, so a re-save changes only what changed. */
export function serializePending(pending: Pending): string {
	const sorted = Object.fromEntries(idsOf(pending).map((id) => [String(id), pending[String(id)]]));
	return `${JSON.stringify(sorted, null, '\t')}\n`;
}

const SHOWN_VIOLATIONS = 3;

/**
 * Why an event that read cleanly was still refused: the invariants it broke (`assertions.ts`), the first few
 * in full and the rest counted, so one very broken event can't bloat a file that is read on every run. The same
 * violations give the same reason, which is how a run tells a repeat from news.
 */
export function violationReason(violations: readonly string[]): string {
	const rest = violations.length - SHOWN_VIOLATIONS;
	return (
		`Invariant violated: ${violations.slice(0, SHOWN_VIOLATIONS).join(' ')}` +
		(rest > 0 ? ` (and ${rest} more)` : '')
	);
}

/** The event wasn't ready this time: remember it, or bump what is already remembered. */
export function remember(
	pending: Pending,
	id: number,
	refusal: { name: string | null; reason: string; startedAt?: string | null },
	now: Date
): Pending {
	const before = pending[String(id)];
	return {
		...pending,
		[String(id)]: {
			name: refusal.name ?? before?.name ?? null,
			reason: refusal.reason,
			startedAt: refusal.startedAt ?? before?.startedAt ?? null,
			firstTried: before?.firstTried ?? now.toISOString(),
			lastTried: now.toISOString(),
			attempts: (before?.attempts ?? 0) + 1
		}
	};
}

/**
 * Whether `after` differs from `before` in a way worth a commit: an id came or went, or an entry's
 * name, reason, date or first try moved. `lastTried` and `attempts` change on every run that asks again,
 * so counting them would make a commit of every scheduled run.
 */
export function changedMeaningfully(before: Pending, after: Pending): boolean {
	const ids = idsOf(before);
	if (ids.length !== idsOf(after).length) return true;
	return ids.some((id) => {
		const was = before[String(id)];
		const now = after[String(id)];
		return (
			!now ||
			was.name !== now.name ||
			was.reason !== now.reason ||
			was.firstTried !== now.firstTried ||
			(was.startedAt ?? null) !== (now.startedAt ?? null)
		);
	});
}

/** It got ingested (or was already), or you gave up on it. */
export function forget(pending: Pending, ids: readonly number[]): Pending {
	const drop = new Set(ids.map(String));
	return Object.fromEntries(Object.entries(pending).filter(([id]) => !drop.has(id)));
}

const days = (from: string, now: Date) =>
	Math.max(0, Math.floor((now.getTime() - new Date(from).getTime()) / 86_400_000));

/** When it is next tried and when it gives up, or that it already has. */
export const describeSchedule = (entry: PendingEntry, now: Date): string =>
	giveUpAt(entry) <= now
		? `gave up ${giveUpAt(entry).toISOString().slice(0, 10)}`
		: `${startsAfter(entry, now) ? `starts ${entry.startedAt!.slice(0, 10)}` : nextTry(entry) <= now ? 'due now' : `next ${nextTry(entry).toISOString().slice(0, 16)}Z`}, ` +
			`gives up ${giveUpAt(entry).toISOString().slice(0, 10)}`;

/** One readable line per id, oldest id first. */
export function describePending(pending: Pending, now: Date): string[] {
	return idsOf(pending).map((id) => {
		const entry = pending[String(id)];
		const waiting = days(entry.firstTried, now);
		return (
			`${id}  ${entry.name ?? '(name unknown)'}\n` +
			`      ${entry.reason}\n` +
			`      ${entry.attempts} ${entry.attempts === 1 ? 'try' : 'tries'}, ` +
			`first ${waiting === 0 ? 'today' : `${waiting}d ago`}, ${describeSchedule(entry, now)}`
		);
	});
}
