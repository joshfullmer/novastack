import { describe, expect, it } from 'vitest';
import { ENCRYPTED_LEGENDS, encryptedAt, hasEncryptedLegends, printingByKey } from './encrypted.ts';

describe('ENCRYPTED_LEGENDS', () => {
	for (const [event, awards] of Object.entries(ENCRYPTED_LEGENDS)) {
		describe(`event ${event}`, () => {
			const found = awards.map((award) => printingByKey(award.printing));

			it('names Printings the dataset has, and each is a Legend', () => {
				expect(found.every((one) => one?.card.cardType === 'Legend')).toBe(true);
			});

			it('names each Legend once, and each Printing once', () => {
				expect(new Set(found.map((one) => one?.card.slug)).size).toBe(awards.length);
				expect(new Set(awards.map((award) => award.printing)).size).toBe(awards.length);
			});

			it('hands out in rank order, one Standing apiece', () => {
				const ranks = awards.map((award) => award.rank);
				expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
				expect(new Set(ranks).size).toBe(ranks.length);
			});
		});
	}

	it('is for events that have it, and no others', () => {
		expect(hasEncryptedLegends(465376)).toBe(true);
		expect(hasEncryptedLegends(1)).toBe(false);
	});

	it('holds Edgerunner Open Season 1’s serialized Legends: 26 of them, collector numbers 029 to 054', () => {
		const numbers = ENCRYPTED_LEGENDS[465376].map(
			(award) => printingByKey(award.printing)?.printing.collectorNumber
		);
		expect([...numbers].sort()).toEqual(
			Array.from({ length: 26 }, (_, i) => String(29 + i).padStart(3, '0'))
		);
	});

	it('names the Legend a Standing took home, and nothing for one that took none', () => {
		expect(encryptedAt(465376, 1)).toEqual({
			slug: 'alt-cunningham-soulkiller-architect',
			printing: 'EOR01-WNC-048'
		});
		expect(encryptedAt(465376, 10)).toBeUndefined();
		expect(encryptedAt(1, 1)).toBeUndefined();
	});
});
