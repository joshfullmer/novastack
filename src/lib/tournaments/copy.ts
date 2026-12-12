/**
 * An event a database lacks that the LOCAL one already holds needs no trip to Melee: its rows are copied, as
 * `pnpm melee --promote` does. `--remote` writes local and production together, and local runs ahead of production
 * whenever an event is ingested locally only (a backfill, a derived ranking, a `--results-only` keep), so without this
 * `--discover --remote` and `--pending --remote` fetch again, at ~20 requests each, what is on disk. For an event kept
 * for its results the fetch is also wrong: it finds no lists and refuses.
 *
 * Production never feeds local: a missing local copy is fetched.
 */

export type CopyPlan<T> = {
	/** The database that holds the event. */
	from: T;
	/** The ones that lack it: every database still wanting it. */
	into: T[];
};

/**
 * How to bring `targets` up to date with `held` without asking Melee, or `null` when it takes a fetch: nothing
 * holds the event yet, only production does, or nothing wants it.
 */
export function copyPlan<T extends { remote: boolean }>(
	targets: readonly T[],
	held: (target: T) => boolean
): CopyPlan<T> | null {
	const from = targets.find((target) => !target.remote && held(target));
	const into = targets.filter((target) => !held(target));
	return from && into.length > 0 && into.every((target) => target.remote) ? { from, into } : null;
}
