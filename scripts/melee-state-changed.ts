/**
 * Whether the pending list, the skipped list and the event catalog moved in a way worth a commit — the cron wrapper's question
 * (`scripts/melee-cron.sh`). Compares the working files with what `HEAD` holds.
 *
 * Exit `0`: yes, commit. Exit `1`: no, only retry bookkeeping (`lastTried`, `attempts`) moved. Exit `2`:
 * a file could not be read, which the wrapper treats as a failure, not as "nothing changed".
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { changedMeaningfully, parsePending } from '../src/lib/tournaments/pending.ts';
import { catalogIds, parseCatalog } from '../src/lib/tournaments/catalog.ts';
import { parseSkipped, skippedIds } from '../src/lib/tournaments/skipped.ts';

const PENDING = 'scripts/melee-pending.json';
const SKIPPED = 'scripts/melee-skipped.json';
const CATALOG = 'scripts/melee-events.json';

/** What `HEAD` holds, or null when the file is new. */
const committed = (file: string): string | null => {
	try {
		// The pending list is over the 1 MiB default, and an overrun is an error, not "empty".
		return execFileSync('git', ['show', `HEAD:${file}`], {
			encoding: 'utf8',
			stdio: 'pipe',
			maxBuffer: 256 * 1024 * 1024
		});
	} catch (error) {
		// Only "HEAD has no such path" means new; a buffer, a missing git or a bad repo must fail the run.
		const stderr = String((error as { stderr?: unknown }).stderr ?? '');
		if (/exists on disk, but not in|does not exist in/.test(stderr)) return null;
		throw error;
	}
};

try {
	const pending = changedMeaningfully(
		parsePending(committed(PENDING)),
		parsePending(readFileSync(PENDING, 'utf8'))
	);
	// Skipped only ever grows and its entries never change, so the ids are the whole story.
	const skipped =
		skippedIds(parseSkipped(committed(SKIPPED))).join() !==
		skippedIds(parseSkipped(readFileSync(SKIPPED, 'utf8'))).join();
	// The catalog only ever grows, its rows never change, and it is absent until the first discover.
	const working = (() => {
		try {
			return readFileSync(CATALOG, 'utf8');
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
			throw error;
		}
	})();
	const before = parseCatalog(committed(CATALOG));
	const after = parseCatalog(working);
	const catalog =
		catalogIds(before).join() !== catalogIds(after).join() ||
		JSON.stringify(before.walk) !== JSON.stringify(after.walk);
	process.exitCode = pending || skipped || catalog ? 0 : 1;
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 2;
}
