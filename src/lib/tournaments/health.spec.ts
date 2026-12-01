import { describe, expect, it } from 'vitest';
import { STALE_HOURS, assess, finished, parseStatus, started, type Status } from './health.ts';

const at = (hours: number) => new Date(Date.UTC(2026, 11, 1, hours));
const good = (hour: number): Status =>
	finished(started(null, at(hour)), { ok: true, failed: [], committed: false }, at(hour));

describe('whether the scheduled ingest is alive', () => {
	it('is healthy after a recent good run', () => {
		expect(assess(good(8), at(14))).toEqual({ healthy: true, problems: [] });
	});

	it('says so when nothing was ever recorded', () => {
		const { healthy, problems } = assess(null, at(0));
		expect(healthy).toBe(false);
		expect(problems[0]).toMatch(/ever been recorded/);
	});

	it('reports the failure of the latest run, in its own words', () => {
		const failed = finished(
			started(good(2), at(8)),
			{ ok: false, failed: ['discover exited 2'], committed: false },
			at(8)
		);
		const { healthy, problems } = assess(failed, at(9));
		expect(healthy).toBe(false);
		expect(problems.join()).toContain('discover exited 2');
	});

	it('does not call the last good run stale until it is older than a day', () => {
		expect(assess(good(0), at(STALE_HOURS)).healthy).toBe(true);
		expect(assess(good(0), at(STALE_HOURS + 1)).healthy).toBe(false);
	});

	it('keeps the last good run across a failed one, so staleness is still measured from it', () => {
		const failed = finished(
			started(good(0), at(6)),
			{ ok: false, failed: ['pending exited 2'], committed: false },
			at(6)
		);
		expect(failed.lastSuccessAt).toBe(at(0).toISOString());
		const later = assess(failed, at(30));
		expect(later.problems.some((p) => /last good run was 30h ago/.test(p))).toBe(true);
	});

	it('lets a run that is still going be, but not one that was killed', () => {
		const running = started(good(2), at(8));
		expect(assess(running, at(9)).healthy).toBe(true);
		const killed = assess(running, at(11));
		expect(killed.healthy).toBe(false);
		expect(killed.problems[0]).toMatch(/never finished/);
	});

	it('notes a run that began after the last one ended as running, not failed', () => {
		const next = started(
			finished(started(null, at(2)), { ok: false, failed: ['x'], committed: false }, at(2)),
			at(8)
		);
		expect(next.ok).toBeNull();
		expect(assess(next, at(8)).problems.join()).not.toMatch(/failed/);
	});

	it('round-trips through its file, and reads a blank one as never run', () => {
		expect(parseStatus(JSON.stringify(good(2)))).toEqual(good(2));
		expect(parseStatus(null)).toBeNull();
		expect(parseStatus(' \n')).toBeNull();
		expect(() => parseStatus('{"startedAt": 1}')).toThrow();
	});
});
