import { describe, expect, it } from 'vitest';
import { diffVersions, isEmptyDiff, isSamePayload } from './version-diff.js';

const base = {
	entries: [
		{ cardSlug: 'a', quantity: 2 },
		{ cardSlug: 'b', quantity: 1, printingId: 'p-b' }
	],
	legends: [{ cardSlug: 'l1' }],
	sideboard: [{ cardSlug: 's', quantity: 1 }]
};

describe('isEmptyDiff', () => {
	it('is true for identical versions', () => {
		expect(isEmptyDiff(diffVersions(base, base))).toBe(true);
	});

	it('is false for a quantity change, a sideboard-only change and a Legend swap', () => {
		const quantity = { ...base, entries: [{ cardSlug: 'a', quantity: 3 }, base.entries[1]] };
		const sideboard = { ...base, sideboard: [] };
		const legend = { ...base, legends: [{ cardSlug: 'l2' }] };
		for (const next of [quantity, sideboard, legend]) {
			expect(isEmptyDiff(diffVersions(base, next))).toBe(false);
		}
	});

	it('is true when only a Printing changed: the diff ignores art', () => {
		const repainted = { ...base, entries: [base.entries[0], { cardSlug: 'b', quantity: 1 }] };
		expect(isEmptyDiff(diffVersions(base, repainted))).toBe(true);
	});
});

describe('isSamePayload', () => {
	it('treats a copy as the same', () => {
		expect(isSamePayload(base, structuredClone(base))).toBe(true);
	});

	it('is not fooled by an absent printingId versus an undefined one', () => {
		const explicit = {
			...base,
			entries: [{ cardSlug: 'a', quantity: 2, printingId: undefined }, base.entries[1]]
		};
		expect(isSamePayload(base, explicit)).toBe(true);
	});

	it('sees a Printing-only change, which the diff does not', () => {
		const repainted = { ...base, entries: [base.entries[0], { cardSlug: 'b', quantity: 1 }] };
		expect(isSamePayload(base, repainted)).toBe(false);
	});

	it('sees a quantity, sideboard or Legend change', () => {
		expect(isSamePayload(base, { ...base, sideboard: [] })).toBe(false);
		expect(isSamePayload(base, { ...base, legends: [{ cardSlug: 'l2' }] })).toBe(false);
		expect(
			isSamePayload(base, { ...base, entries: [{ cardSlug: 'a', quantity: 3 }, base.entries[1]] })
		).toBe(false);
	});

	it('keeps a reorder, because order may be one the page uses', () => {
		expect(isSamePayload(base, { ...base, entries: [...base.entries].reverse() })).toBe(false);
	});
});
