/**
 * The deck view page's Change History: every saved version diffed against the one before it, then
 * cut down to one page.
 *
 * The diff is taken across the *whole* history before anything is dropped. A no-op save or a
 * printing-only save isn't shown, but the next real change still diffs against it, and each shown
 * version carries that predecessor so the page can look up which Printing the "before" side used.
 */
import { diffVersions, isEmptyDiff, type VersionDiff } from './version-diff.js';
import type { DeckVersionPayload } from './schema.js';

/** Versions shown before "Show more". */
export const HISTORY_PAGE_SIZE = 10;

export type SavedVersion = DeckVersionPayload & { savedAt: Date };

export type HistoryItem = {
	savedAt: string;
	entries: DeckVersionPayload['entries'];
	legends: DeckVersionPayload['legends'];
	sideboard: DeckVersionPayload['sideboard'];
	/** The version it was diffed against: the row saved just before it, shown or not. */
	previous: DeckVersionPayload;
	diff: VersionDiff;
};

function pick({ entries, legends, sideboard }: DeckVersionPayload): DeckVersionPayload {
	return { entries, legends, sideboard };
}

/**
 * `versions` oldest first, as `listVersions` returns them. Newest first out. The first version is
 * the deck's creation, an empty list, and is never shown; neither is a save that changed nothing a
 * reader would see. `total` counts what is shown across *all* pages, so the page can say how many
 * are left.
 */
export function buildHistory(
	versions: readonly SavedVersion[],
	limit: number
): { items: HistoryItem[]; total: number } {
	const changes: HistoryItem[] = [];
	for (let index = 1; index < versions.length; index++) {
		const diff = diffVersions(versions[index - 1], versions[index]);
		if (isEmptyDiff(diff)) continue;
		changes.push({
			savedAt: versions[index].savedAt.toISOString(),
			...pick(versions[index]),
			previous: pick(versions[index - 1]),
			diff
		});
	}
	changes.reverse();
	return { items: changes.slice(0, limit), total: changes.length };
}
