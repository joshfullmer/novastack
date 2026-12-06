import { describe, expect, it } from 'vitest';
import { buildHistory, type SavedVersion } from './history.js';

const at = (n: number) => new Date(Date.UTC(2026, 0, n));
const version = (n: number, entries: SavedVersion['entries']): SavedVersion => ({
	savedAt: at(n),
	entries,
	legends: [],
	sideboard: []
});

describe('buildHistory', () => {
	it('is empty for a deck that was only ever created', () => {
		expect(buildHistory([version(1, [])], 10)).toEqual({ items: [], total: 0 });
	});

	it('lists real changes newest first and drops the creation version', () => {
		const { items, total } = buildHistory(
			[
				version(1, []),
				version(2, [{ cardSlug: 'a', quantity: 1 }]),
				version(3, [{ cardSlug: 'a', quantity: 2 }])
			],
			10
		);
		expect(total).toBe(2);
		expect(items.map((item) => item.savedAt)).toEqual([at(3).toISOString(), at(2).toISOString()]);
		expect(items[0].diff.entries).toEqual([{ kind: 'changed', cardSlug: 'a', from: 1, to: 2 }]);
	});

	it('drops saves that changed nothing, but still diffs the next one against them', () => {
		const printed = [{ cardSlug: 'a', quantity: 1, printingId: 'p1' }];
		const { items, total } = buildHistory(
			[
				version(1, []),
				version(2, [{ cardSlug: 'a', quantity: 1 }]),
				version(3, printed), // art only: not a visible change
				version(4, [{ cardSlug: 'a', quantity: 2, printingId: 'p1' }])
			],
			10
		);
		expect(total).toBe(2);
		// The newest change's "before" is the printing-only save, so the page reads p1 off it.
		expect(items[0].previous.entries).toEqual(printed);
	});

	it('cuts to the limit but reports every page in total', () => {
		const saves = Array.from({ length: 6 }, (_, i) =>
			version(i + 1, [{ cardSlug: 'a', quantity: i + 1 }])
		);
		const { items, total } = buildHistory([version(0, []), ...saves], 2);
		expect(items).toHaveLength(2);
		expect(total).toBe(6);
		expect(items[0].savedAt).toBe(at(6).toISOString());
	});
});
