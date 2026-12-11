/**
 * `scripts/launchd/sync-clone.sh`: how the scheduled ingest's own clone gets level with origin/main. A clone that
 * diverged (it committed the state files, the push never landed, origin moved on) used to fail every run for ever on
 * `git merge --ff-only`; this pins that it is put back, and that it is never put back where it could lose real work.
 * Real git repositories in a temporary directory; no network.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import {
	appendFileSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	unlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = path.resolve('scripts/launchd/sync-clone.sh');
// The third is the event catalog, which does not exist anywhere until the first discover writes it.
const STATE = ['pending.json', 'skipped.json', 'events.json'];
const env = {
	...process.env,
	GIT_AUTHOR_NAME: 'test',
	GIT_AUTHOR_EMAIL: 'test@example.com',
	GIT_COMMITTER_NAME: 'test',
	GIT_COMMITTER_EMAIL: 'test@example.com',
	GIT_CONFIG_GLOBAL: '/dev/null',
	GIT_CONFIG_SYSTEM: '/dev/null'
};

let root: string;
let origin: string;
let clone: string;
let other: string;

const git = (cwd: string, ...args: string[]) =>
	execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
const read = (cwd: string, file: string) => readFileSync(path.join(cwd, file), 'utf8');

/** Commit `files` in `cwd` and push to origin. */
function commit(cwd: string, files: Record<string, string>, message: string, push = true) {
	for (const [name, text] of Object.entries(files)) writeFileSync(path.join(cwd, name), text);
	git(cwd, 'add', '-A');
	git(cwd, 'commit', '-q', '-m', message);
	if (push) git(cwd, 'push', '-q', 'origin', 'HEAD:main');
}

/** `sync_clone` run the way `melee-cron.sh` runs it: from the clone, after a fetch. */
function sync() {
	git(clone, 'fetch', '-q', 'origin', 'main');
	const run = spawnSync('bash', ['-c', `. "${SCRIPT}"; sync_clone ${STATE.join(' ')}`], {
		cwd: clone,
		env,
		encoding: 'utf8'
	});
	return { code: run.status, out: run.stdout.trim(), err: run.stderr.trim() };
}

beforeEach(() => {
	root = mkdtempSync(path.join(tmpdir(), 'clone-sync-'));
	origin = path.join(root, 'origin.git');
	other = path.join(root, 'other');
	clone = path.join(root, 'clone');
	git(root, 'init', '-q', '--bare', '-b', 'main', origin);
	git(root, 'clone', '-q', origin, other);
	git(other, 'checkout', '-q', '-b', 'main');
	commit(other, { 'pending.json': '{}', 'skipped.json': '{}', 'app.ts': 'v1' }, 'start');
	git(root, 'clone', '-q', origin, clone);
	// What `scripts/launchd/install.sh` makes the job's own clone: a `.wrangler` that links to the checkout's.
	mkdirSync(path.join(root, 'checkout-wrangler'));
	symlinkSync(path.join(root, 'checkout-wrangler'), path.join(clone, '.wrangler'));
	// The repository ignores it (`.gitignore`), so a commit never carries it.
	appendFileSync(path.join(clone, '.git', 'info', 'exclude'), '.wrangler\n');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('sync_clone', () => {
	it('handles a state file that origin has gained and the clone has not got yet', () => {
		commit(
			other,
			{ 'events.json': '{"walk":{"complete":false},"events":{}}' },
			'the first catalog'
		);
		expect(sync()).toMatchObject({ code: 0 });
		expect(read(clone, 'events.json')).toMatch(/"events"/);
	});

	it('handles a state file that exists nowhere (the catalog before its first run)', () => {
		commit(other, { 'app.ts': 'v2' }, 'code moved');
		expect(sync()).toMatchObject({ code: 0 });
	});

	it('fast-forwards a clone that is only behind, and keeps its retry bookkeeping', () => {
		writeFileSync(path.join(clone, 'pending.json'), '{"lastTried":1}');
		commit(other, { 'app.ts': 'v2' }, 'code moved');
		expect(sync()).toMatchObject({ code: 0 });
		expect(read(clone, 'app.ts')).toBe('v2');
		expect(read(clone, 'pending.json')).toBe('{"lastTried":1}');
	});

	it('takes the state origin has when it changed it elsewhere', () => {
		writeFileSync(path.join(clone, 'pending.json'), '{"lastTried":1}');
		commit(other, { 'pending.json': '{"forgot":1}' }, 'a --forget from the checkout');
		expect(sync()).toMatchObject({ code: 0 });
		expect(read(clone, 'pending.json')).toBe('{"forgot":1}');
	});

	it('puts a diverged clone back on origin/main when it only holds state-file commits that never landed', () => {
		commit(clone, { 'pending.json': '{"mine":1}' }, 'state from the job', false);
		commit(
			other,
			{ 'pending.json': '{"theirs":1}', 'app.ts': 'v2' },
			'state and code from elsewhere'
		);
		git(clone, 'fetch', '-q', 'origin', 'main');
		expect(() => git(clone, 'merge', '--ff-only', '-q', 'origin/main')).toThrow();

		const { code, out } = sync();
		expect(code).toBe(0);
		expect(out).toMatch(/dropped 1 state-file commit/);
		expect(git(clone, 'rev-parse', 'HEAD')).toBe(git(other, 'rev-parse', 'HEAD'));
		expect(read(clone, 'pending.json')).toBe('{"theirs":1}');
		expect(read(clone, 'app.ts')).toBe('v2');
	});

	it('is level again the next time: a second sync changes nothing', () => {
		commit(clone, { 'skipped.json': '{"mine":1}' }, 'state from the job', false);
		commit(other, { 'app.ts': 'v2' }, 'code moved');
		expect(sync().code).toBe(0);
		const head = git(clone, 'rev-parse', 'HEAD');
		expect(sync()).toMatchObject({ code: 0, out: '' });
		expect(git(clone, 'rev-parse', 'HEAD')).toBe(head);
	});

	it('leaves a diverged clone alone when it holds a commit that touched anything but the state files', () => {
		commit(clone, { 'pending.json': '{"mine":1}', 'app.ts': 'local work' }, 'work', false);
		commit(other, { 'app.ts': 'v2' }, 'code moved');
		const head = git(clone, 'rev-parse', 'HEAD');

		const { code, err } = sync();
		expect(code).toBe(1);
		expect(err).toMatch(/beyond the state files.*app\.ts/);
		expect(git(clone, 'rev-parse', 'HEAD')).toBe(head);
		expect(read(clone, 'app.ts')).toBe('local work');
	});

	it('leaves a diverged repository alone when it is not the job’s clone (no linked .wrangler)', () => {
		unlinkSync(path.join(clone, '.wrangler'));
		commit(clone, { 'pending.json': '{"mine":1}' }, 'state', false);
		commit(other, { 'app.ts': 'v2' }, 'code moved');
		const head = git(clone, 'rev-parse', 'HEAD');

		const { code, err } = sync();
		expect(code).toBe(1);
		expect(err).toMatch(/not the job's clone/);
		expect(git(clone, 'rev-parse', 'HEAD')).toBe(head);
	});
});
