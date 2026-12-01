/**
 * `pnpm melee:status` — is the scheduled Melee ingest alive? `docs/runbooks/melee-cron.md`.
 *
 * ```
 * pnpm melee:status            report: the last run, the agent, a verdict
 * pnpm melee:status --notify   say nothing when healthy; a macOS notification when not (the watchdog)
 * node scripts/melee-status.ts start | finish --code N [--committed] [-- failure …]   (the wrapper's)
 * ```
 *
 * Exit `0` healthy, `1` not, `2` the status file or `launchctl` could not be read.
 */
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import {
	STALE_HOURS,
	ago,
	assess,
	finished,
	parseStatus,
	started,
	type Status
} from '../src/lib/tournaments/health.ts';

const STATUS_PATH =
	process.env.MELEE_STATUS ??
	path.join(homedir(), '.local', 'state', 'novastack-melee', 'status.json');
const LABEL = 'gg.novastack.melee';
const LOG = path.join(homedir(), 'Library', 'Logs', 'novastack-melee.log');

async function load(): Promise<Status | null> {
	const text = await readFile(STATUS_PATH, 'utf8').catch((error: NodeJS.ErrnoException) => {
		if (error.code === 'ENOENT') return null;
		throw error;
	});
	return parseStatus(text);
}

const save = async (status: Status) => {
	await mkdir(path.dirname(STATUS_PATH), { recursive: true });
	await writeFile(STATUS_PATH, `${JSON.stringify(status, null, '\t')}\n`);
};

/** What launchd says about the agent: loaded or not, how many times it has run, how the last run exited. */
function agent(): { loaded: boolean; detail: string } {
	const result = spawnSync('launchctl', ['print', `gui/${process.getuid?.()}/${LABEL}`], {
		encoding: 'utf8'
	});
	if (result.status !== 0) return { loaded: false, detail: 'not loaded' };
	const pick = (key: string) => new RegExp(`^\\s*${key} = (.+)$`, 'm').exec(result.stdout)?.[1];
	return {
		loaded: true,
		detail: `${pick('state') === 'not running' ? 'idle' : (pick('state') ?? '?')} · ${pick('runs') ?? '?'} runs · last exit ${pick('last exit code') ?? 'none yet'}`
	};
}

function notify(message: string) {
	spawnSync('osascript', [
		'-e',
		`display notification ${JSON.stringify(message)} with title "novastack melee"`
	]);
}

async function main(): Promise<number> {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			notify: { type: 'boolean', default: false },
			code: { type: 'string' },
			committed: { type: 'boolean', default: false }
		}
	});
	const [command, ...failures] = positionals;
	const now = new Date();

	if (command === 'start') {
		await save(started(await load(), now));
		return 0;
	}
	if (command === 'finish') {
		const failed =
			values.code === '0' ? [] : failures.length > 0 ? failures : [`exited ${values.code}`];
		await save(
			finished(await load(), { ok: failed.length === 0, failed, committed: values.committed }, now)
		);
		return 0;
	}
	if (command !== undefined) throw new Error(`Unknown command "${command}".`);

	const status = await load();
	const { healthy, problems } = assess(status, now);
	const launchd = agent();
	if (!launchd.loaded) {
		problems.push(`The agent isn't loaded: scripts/launchd/install.sh.`);
	}
	if (values.notify) {
		if (problems.length > 0) notify(problems.join(' '));
		return problems.length > 0 ? 1 : 0;
	}

	const line = (label: string, value: string) => console.log(`${label.padEnd(14)}${value}`);
	if (status === null) line('last run', 'never recorded');
	else {
		line(
			'last run',
			`${ago(status.startedAt, now)} ago · ${status.finishedAt === null ? 'running or killed' : status.ok ? 'ok' : `FAILED: ${status.failed.join('; ')}`}${status.committed ? ' · committed state' : ''}`
		);
		line('last good run', status.lastSuccessAt ? `${ago(status.lastSuccessAt, now)} ago` : 'never');
	}
	line('agent', launchd.detail);
	line('log', LOG);
	console.log();
	if (healthy && launchd.loaded) {
		console.log(`healthy: a good run within ${STALE_HOURS}h`);
		return 0;
	}
	for (const problem of problems) console.log(`✗ ${problem}`);
	return 1;
}

try {
	process.exitCode = await main();
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 2;
}
