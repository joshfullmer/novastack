/**
 * The Deck Image dialog's two choices — layout and the Stats toggle — remembered per device in
 * `localStorage`, so the next deck's image opens the way the last one was left.
 *
 * Client-side rather than a cookie: the dialog is closed (and its contents hidden) in every
 * server-rendered response, and the choice only matters once it opens, so it is read at that moment
 * and there is nothing to flash or mismatch. Across devices would need an account-side
 * preferences table, which the schema doesn't have.
 */
import type { DeckImageLayout } from './deck-image-canvas.js';

export const DECK_IMAGE_PREF_KEY = 'deck-image';

export type DeckImagePref = { layout: DeckImageLayout; showStats: boolean };

export const DEFAULT_DECK_IMAGE_PREF: DeckImagePref = { layout: 'spread', showStats: true };

const LAYOUTS: readonly DeckImageLayout[] = ['spread', 'list'];

/** Anything unreadable — absent, malformed, an unknown layout from an older build — keeps the default. */
export function parseDeckImagePref(raw: string | null): DeckImagePref {
	if (raw === null) return DEFAULT_DECK_IMAGE_PREF;
	let stored: unknown;
	try {
		stored = JSON.parse(raw);
	} catch {
		return DEFAULT_DECK_IMAGE_PREF;
	}
	if (typeof stored !== 'object' || stored === null) return DEFAULT_DECK_IMAGE_PREF;
	const { layout, showStats } = stored as Record<string, unknown>;
	return {
		layout: LAYOUTS.find((id) => id === layout) ?? DEFAULT_DECK_IMAGE_PREF.layout,
		showStats: typeof showStats === 'boolean' ? showStats : DEFAULT_DECK_IMAGE_PREF.showStats
	};
}

export function readDeckImagePref(): DeckImagePref {
	try {
		return parseDeckImagePref(localStorage.getItem(DECK_IMAGE_PREF_KEY));
	} catch {
		return DEFAULT_DECK_IMAGE_PREF;
	}
}

export function writeDeckImagePref(pref: DeckImagePref): void {
	try {
		localStorage.setItem(DECK_IMAGE_PREF_KEY, JSON.stringify(pref));
	} catch {
		// A blocked localStorage costs persistence, not the dialog.
	}
}
