/**
 * The Missing tag on a deck's rows, in a real browser across all three views. What matters: it marks
 * only the cards in the `missing` map, says how many, is absent without one, and never removes the row.
 */
import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { dataset } from '#lib/cards/index.js';
import type { MissingCard } from '#lib/collection/missing.js';
import { groupDeckEntries } from '#lib/decks/grouping.js';
import type { DeckView } from '#lib/decks/view.js';
import DeckCardList from './DeckCardList.svelte';

const cards = [...dataset.bySlug.values()].filter((card) => card.cardType !== 'Legend').slice(0, 3);
const [short, , other] = cards;
const groups = groupDeckEntries(
	dataset,
	cards.map((card, index) => ({ card, quantity: index + 1 }))
);
const missing = new Map<string, MissingCard>([
	[short.slug, { card: short, needed: 1, owned: 0, missing: 1 }],
	[other.slug, { card: other, needed: 3, owned: 1, missing: 2 }]
]);

const views: DeckView[] = ['list', 'stacks', 'gallery'];

describe.each(views)('DeckCardList Missing tags, %s view', (view) => {
	it('marks the short cards with how many copies, and not the held one', async () => {
		render(DeckCardList, { groups, view, onfocus: () => {}, missing });

		await expect.element(page.getByText('Missing 1', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Missing 2', { exact: true })).toBeVisible();
		expect(page.getByText(/^Missing/).elements()).toHaveLength(2);
		// Every card is still there: a tag never hides or dims anything.
		expect(page.getByRole('link').elements().length).toBeGreaterThanOrEqual(cards.length);
	});

	it('marks nothing without a Collection', async () => {
		render(DeckCardList, { groups, view, onfocus: () => {} });
		expect(page.getByText(/^Missing/).elements()).toHaveLength(0);
	});
});
