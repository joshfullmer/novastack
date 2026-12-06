/**
 * Diffs two consecutive `deck_versions` rows for the deck view page's Change History section.
 *
 * Compares `entries` by `cardSlug` + `quantity` only — `printingId` is ignored, since printing
 * choice is cosmetic everywhere else in the app (RAM/legality never depend on it). Legend swaps
 * do count: they materially change what the deck can run.
 *
 * The sideboard is diffed as its own section rather than folded into `entries`. Moving a card
 * between the two piles is the single most common edit a tuned list gets, and a merged diff would
 * render it as nothing at all — the combined quantity doesn't change.
 */
import type { DeckEntryPayload, LegendEntryPayload } from './schema.js';

export type EntryDiff =
	| { kind: 'added'; cardSlug: string; quantity: number }
	| { kind: 'removed'; cardSlug: string; quantity: number }
	| { kind: 'changed'; cardSlug: string; from: number; to: number };

export type VersionDiff = {
	entries: EntryDiff[];
	sideboard: EntryDiff[];
	legendsAdded: string[];
	legendsRemoved: string[];
};

type Version = {
	entries: DeckEntryPayload[];
	legends: LegendEntryPayload[];
	sideboard: DeckEntryPayload[];
};

function diffEntries(
	before: readonly DeckEntryPayload[],
	after: readonly DeckEntryPayload[]
): EntryDiff[] {
	const prevQty = new Map(before.map((e) => [e.cardSlug, e.quantity]));
	const currQty = new Map(after.map((e) => [e.cardSlug, e.quantity]));

	const diffs: EntryDiff[] = [];
	for (const slug of new Set([...prevQty.keys(), ...currQty.keys()])) {
		const from = prevQty.get(slug);
		const to = currQty.get(slug);
		if (from === undefined && to !== undefined) {
			diffs.push({ kind: 'added', cardSlug: slug, quantity: to });
		} else if (from !== undefined && to === undefined) {
			diffs.push({ kind: 'removed', cardSlug: slug, quantity: from });
		} else if (from !== undefined && to !== undefined && from !== to) {
			diffs.push({ kind: 'changed', cardSlug: slug, from, to });
		}
	}
	return diffs;
}

/** `prev` is `null` for a deck's first version — diffs against an empty deck. */
export function diffVersions(prev: Version | null, curr: Version): VersionDiff {
	// By slug, ignoring `printingId` — the same rule `diffEntries` follows, and for the same reason
	// given at the top of this file: swapping a card's art is not a change to the decklist.
	const prevLegends = new Set((prev?.legends ?? []).map((legend) => legend.cardSlug));
	const currLegends = new Set(curr.legends.map((legend) => legend.cardSlug));

	return {
		entries: diffEntries(prev?.entries ?? [], curr.entries),
		sideboard: diffEntries(prev?.sideboard ?? [], curr.sideboard),
		legendsAdded: curr.legends
			.map((legend) => legend.cardSlug)
			.filter((slug) => !prevLegends.has(slug)),
		legendsRemoved: [...prevLegends].filter((slug) => !currLegends.has(slug))
	};
}

/** Nothing a reader of the history would call a change: no entry, sideboard or Legend differs. */
export function isEmptyDiff(diff: VersionDiff): boolean {
	return (
		diff.entries.length === 0 &&
		diff.sideboard.length === 0 &&
		diff.legendsAdded.length === 0 &&
		diff.legendsRemoved.length === 0
	);
}

/**
 * Whether saving `next` on top of `prev` would record anything at all.
 *
 * **Stricter than `diffVersions`, on purpose.** The diff ignores printings because swapping art isn't
 * a change to the decklist, but a printing *is* saved state: the deck page renders the latest
 * version's printings. Deduping on the diff would drop a printing-only save and leave the page
 * showing the old art. So this compares everything a version stores, printings included.
 *
 * Order counts too. A save that only reorders is kept, which costs an extra row at worst; treating
 * order as noise would risk losing an ordering the page uses.
 */
export function isSamePayload(prev: Version, next: Version): boolean {
	const canonical = (version: Version) =>
		JSON.stringify([
			version.entries.map((e) => [e.cardSlug, e.quantity, e.printingId ?? null]),
			version.legends.map((l) => [l.cardSlug, l.printingId ?? null]),
			version.sideboard.map((e) => [e.cardSlug, e.quantity, e.printingId ?? null])
		]);
	return canonical(prev) === canonical(next);
}
