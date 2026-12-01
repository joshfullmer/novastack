/**
 * Is the scheduled ingest alive? — `docs/runbooks/melee-cron.md`.
 *
 * The wrapper records each run here (`scripts/melee-cron.sh` → `scripts/melee-status.ts`), and the check
 * reads it back. The wrapper can only report the failures it gets to see; this is what notices the ones
 * it doesn't: an agent that never fired, a script that wasn't there, a run that died without finishing.
 * Pure; the CLI owns the file and the clock.
 */
import * as v from 'valibot';

export const StatusSchema = v.object({
	/** When the latest run began. */
	startedAt: v.string(),
	/** When it ended; null while it runs, or when it died before it could say. */
	finishedAt: v.nullable(v.string()),
	/** The latest run that ended well, kept across the runs that didn't. */
	lastSuccessAt: v.nullable(v.string()),
	/** How the latest finished run ended; null while it runs. */
	ok: v.nullable(v.boolean()),
	/** What went wrong, in the words the notification used. */
	failed: v.array(v.string()),
	/** Whether the run committed the state files. */
	committed: v.boolean()
});

export type Status = v.InferOutput<typeof StatusSchema>;

/**
 * A day without a good run is four missed slots. Shorter would cry wolf: a Mac asleep overnight runs
 * its missed slot only on wake, and a check made just before that would find the last good run ~12h old.
 */
export const STALE_HOURS = 24;
/** A run takes minutes; one that has been "running" this long was killed. */
export const HUNG_HOURS = 2;

const HOUR = 3_600_000;
const hoursSince = (iso: string, now: Date) => (now.getTime() - new Date(iso).getTime()) / HOUR;

/** `3h`, `25m`: how long ago, for a sentence. */
export function ago(iso: string, now: Date): string {
	const hours = hoursSince(iso, now);
	return hours < 1 ? `${Math.max(0, Math.round(hours * 60))}m` : `${Math.round(hours)}h`;
}

export type Health = { healthy: boolean; problems: string[] };

/** What is wrong with the schedule, if anything. `null` is a run that has never been recorded. */
export function assess(status: Status | null, now: Date): Health {
	if (status === null) {
		return { healthy: false, problems: ['No run has ever been recorded: has the agent fired?'] };
	}
	const problems: string[] = [];
	const running = status.finishedAt === null || status.finishedAt < status.startedAt;
	if (running && hoursSince(status.startedAt, now) > HUNG_HOURS) {
		problems.push(`The run that began ${ago(status.startedAt, now)} ago never finished.`);
	}
	if (!running && status.ok === false) {
		problems.push(
			`The last run (${ago(status.startedAt, now)} ago) failed: ${status.failed.join('; ')}`
		);
	}
	if (status.lastSuccessAt === null) {
		problems.push('No run has ever succeeded.');
	} else if (hoursSince(status.lastSuccessAt, now) > STALE_HOURS) {
		problems.push(
			`The last good run was ${ago(status.lastSuccessAt, now)} ago (more than ${STALE_HOURS}h).`
		);
	}
	return { healthy: problems.length === 0, problems };
}

/** A run begins. The previous run's outcome is kept until it ends, so a run that dies leaves it showing. */
export function started(previous: Status | null, now: Date): Status {
	return {
		startedAt: now.toISOString(),
		finishedAt: null,
		lastSuccessAt: previous?.lastSuccessAt ?? null,
		ok: null,
		failed: [],
		committed: false
	};
}

/** A run ends, well or not. */
export function finished(
	current: Status | null,
	outcome: { ok: boolean; failed: readonly string[]; committed: boolean },
	now: Date
): Status {
	const base = current ?? started(null, now);
	return {
		...base,
		finishedAt: now.toISOString(),
		lastSuccessAt: outcome.ok ? now.toISOString() : base.lastSuccessAt,
		ok: outcome.ok,
		failed: [...outcome.failed],
		committed: outcome.committed
	};
}

/** The file's text → what it holds. Absent or blank text is "never run"; anything else must be valid. */
export function parseStatus(text: string | null): Status | null {
	if (text === null || text.trim() === '') return null;
	return v.parse(StatusSchema, JSON.parse(text));
}
