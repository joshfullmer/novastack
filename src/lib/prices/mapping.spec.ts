import { describe, expect, it } from 'vitest';
import { makeCard, makePrinting } from '../cards/fixtures.ts';
import type { Card } from '../cards/schema.ts';
import {
	buildPrices,
	collectorNumberKey,
	mapCardmarket,
	mapTcgplayer,
	nameKey,
	normalizeSourceTime
} from './mapping.ts';
import { PricesSchema, stringifyPrices } from './schema.ts';
import type {
	CardmarketPriceRow,
	CardmarketProduct,
	TcgcsvPrice,
	TcgcsvProduct
} from './sources.ts';
import * as v from 'valibot';

// Real ids from `marketplaces.ts`: WNC beta is TCGplayer group 24845 / Cardmarket expansion 6714,
// WNC retail is group 24855 (no Cardmarket expansion), and French has neither.
const WNC_BETA_GROUP = 24845;
const WNC_RETAIL_GROUP = 24855;
const WNC_BETA_EXPANSION = 6714;

function tcgProduct(
	productId: number,
	name: string,
	number: string,
	groupId = WNC_BETA_GROUP,
	presale = false
): TcgcsvProduct {
	return {
		productId,
		name,
		groupId,
		presaleInfo: { isPresale: presale },
		extendedData: [{ name: 'Number', value: number }]
	};
}

const tcgPrice = (productId: number, marketPrice: number | null): TcgcsvPrice => ({
	productId,
	marketPrice,
	subTypeName: 'Normal'
});

const cmProduct = (
	idProduct: number,
	name: string,
	idExpansion = WNC_BETA_EXPANSION
): CardmarketProduct => ({
	idProduct,
	name,
	idExpansion
});

const cmRow = (
	idProduct: number,
	trend: number | null,
	trendFoil: number | null = null
): CardmarketPriceRow => ({ idProduct, trend, 'trend-foil': trendFoil });

function cardWith(name: string, ...printings: Parameters<typeof makePrinting>[0][]): Card {
	const [first, ...rest] = printings.map((overrides) => makePrinting(overrides));
	return makeCard({ name, printings: [first, ...rest] });
}

describe('collectorNumberKey', () => {
	it("spells our β as TCGplayer's B", () => {
		expect(collectorNumberKey('β005a')).toBe('B005a');
		expect(collectorNumberKey('B037')).toBe('B037');
	});

	it('pads to three digits — one of our own numbers (`10`) is not', () => {
		expect(collectorNumberKey('10')).toBe('010');
		expect(collectorNumberKey('001')).toBe('001');
		expect(collectorNumberKey('β7')).toBe('B007');
	});

	it('leaves a number it does not understand alone', () => {
		expect(collectorNumberKey('PROMO-X')).toBe('PROMO-X');
	});
});

describe('nameKey', () => {
	it('makes the three marketplaces’ Legend separators equal', () => {
		const keys = ['V: Streetkid', 'V - Streetkid', 'V — Streetkid'].map(nameKey);
		expect(new Set(keys).size).toBe(1);
	});

	it('drops a trailing rarity or art marker, and folds accents', () => {
		expect(nameKey('Kerry Eurodyne - Axe (Rare)')).toBe(nameKey('Kerry Eurodyne: Axe'));
		expect(nameKey('V - Streetkid (b)')).toBe(nameKey('V: Streetkid'));
		expect(nameKey('Judy Álvarez')).toBe(nameKey('Judy Alvarez'));
	});

	it('does not strip a leading parenthetical', () => {
		expect(nameKey("(Don't Fear) The Reaper")).toBe('dontfearthereaper');
	});
});

describe('normalizeSourceTime', () => {
	it('reads both sources’ colon-less offsets', () => {
		expect(normalizeSourceTime('2026-10-06T20:04:45+0000')).toBe('2026-10-06T20:04:45.000Z');
		expect(normalizeSourceTime('2026-10-07T02:50:07+0200')).toBe('2026-10-07T00:50:07.000Z');
	});

	it('throws on something that is not a time', () => {
		expect(() => normalizeSourceTime('yesterday')).toThrow(/unreadable/);
	});
});

describe('mapTcgplayer', () => {
	it('joins a beta Printing on run and number, β spelled as B', () => {
		const card = cardWith('Chrome Fang', { collectorNumber: 'β012' });
		const { quotes, report } = mapTcgplayer([card], {
			products: [tcgProduct(900, 'Chrome Fang (b)', 'B012')],
			prices: [tcgPrice(900, 1.5)]
		});
		expect(quotes.get(card.printings[0].id)).toEqual({ productId: 900, market: 150 });
		expect(report.mapped).toBe(1);
	});

	it('never joins across runs: a retail number does not find the beta product', () => {
		const card = cardWith('Chrome Fang', { collectorNumber: '012' });
		const { quotes, report } = mapTcgplayer([card], {
			products: [tcgProduct(900, 'Chrome Fang', 'B012')],
			prices: [tcgPrice(900, 1.5)]
		});
		expect(quotes.size).toBe(0);
		expect(report.noProduct).toHaveLength(1);
	});

	it('links a presale product but gives it no price', () => {
		const card = cardWith('Chrome Fang', { collectorNumber: '012' });
		const { quotes } = mapTcgplayer([card], {
			products: [tcgProduct(901, 'Chrome Fang', '012', WNC_RETAIL_GROUP, true)],
			prices: [tcgPrice(901, 0.99)]
		});
		expect(quotes.get(card.printings[0].id)).toEqual({ productId: 901, market: null });
	});

	it('treats 0, null and a missing row alike as no price', () => {
		const cards = [
			cardWith('A', { collectorNumber: 'β001' }),
			cardWith('B', { collectorNumber: 'β002' }),
			cardWith('C', { collectorNumber: 'β003' })
		];
		const { quotes } = mapTcgplayer(cards, {
			products: [
				tcgProduct(1, 'A', 'B001'),
				tcgProduct(2, 'B', 'B002'),
				tcgProduct(3, 'C', 'B003')
			],
			prices: [tcgPrice(1, 0), tcgPrice(2, null)]
		});
		expect([...quotes.values()].map((quote) => quote.market)).toEqual([null, null, null]);
	});

	it('pads our unpadded number so `10` finds TCGplayer’s `010`', () => {
		const card = cardWith('Over the Edge', { collectorNumber: '10', setId: 'SD02-EBP' });
		const { quotes } = mapTcgplayer([card], {
			products: [tcgProduct(55, 'Over the Edge', '010', 24858)],
			prices: [tcgPrice(55, 0.1)]
		});
		expect(quotes.get(card.printings[0].id)?.productId).toBe(55);
	});

	it('reports a Printing in a run with no group — the French run — and does not price it', () => {
		const card = cardWith('Chrome Fang', { collectorNumber: '012', locale: 'fr' });
		const { quotes, report } = mapTcgplayer([card], {
			products: [tcgProduct(900, 'Chrome Fang', '012', WNC_RETAIL_GROUP)],
			prices: [tcgPrice(900, 1)]
		});
		expect(quotes.size).toBe(0);
		expect(report.noGroup).toEqual([card.printings[0].key]);
	});

	it('still joins on number when the name differs, and reports it', () => {
		const card = cardWith('Tetratronic Rippler', { collectorNumber: 'β020' });
		const { quotes, report } = mapTcgplayer([card], {
			products: [tcgProduct(7, 'Tetratonic Rippler', 'B020')],
			prices: [tcgPrice(7, 2)]
		});
		expect(quotes.size).toBe(1);
		expect(report.nameMismatches).toEqual([
			{ key: card.printings[0].key, ours: 'Tetratronic Rippler', theirs: 'Tetratonic Rippler' }
		]);
	});

	it('flags two Printings landing on one product', () => {
		const a = cardWith('A', { collectorNumber: '10', setId: 'SD02-EBP' });
		const b = cardWith('A', { collectorNumber: '010', setId: 'SD02-EBP' });
		const { report } = mapTcgplayer([a, b], {
			products: [tcgProduct(55, 'A', '010', 24858)],
			prices: []
		});
		expect(report.duplicateProducts).toHaveLength(1);
		expect(report.duplicateProducts[0].productId).toBe(55);
	});

	it('reads no price from a product with two rows, and says so', () => {
		const card = cardWith('A', { collectorNumber: 'β001' });
		const { quotes, report } = mapTcgplayer([card], {
			products: [tcgProduct(1, 'A', 'B001')],
			prices: [tcgPrice(1, 1), { ...tcgPrice(1, 2), subTypeName: 'Foil' }]
		});
		expect(quotes.get(card.printings[0].id)?.market).toBeNull();
		expect(report.ambiguous).toEqual([1]);
	});
});

describe('mapCardmarket', () => {
	it('joins a name that is unique in the expansion, on trend', () => {
		const card = cardWith('Chrome Fang', { collectorNumber: 'β012' });
		const { quotes, report } = mapCardmarket([card], {
			products: [cmProduct(10, 'Chrome Fang')],
			prices: [cmRow(10, 0.25)]
		});
		expect(quotes.get(card.printings[0].id)).toEqual({ productId: 10, trend: 25 });
		expect(report.mapped).toBe(1);
	});

	it('reads trend-foil for a foil rarity, where trend is 0', () => {
		const card = cardWith('Adam Smasher', { collectorNumber: 'β141' });
		const { quotes } = mapCardmarket([card], {
			products: [cmProduct(11, 'Adam Smasher')],
			prices: [cmRow(11, 0, 114.6)]
		});
		expect(quotes.get(card.printings[0].id)?.trend).toBe(11460);
	});

	it('links a product with no usable price, as null', () => {
		const card = cardWith('Chrome Fang', { collectorNumber: 'β012' });
		const { quotes } = mapCardmarket([card], {
			products: [cmProduct(10, 'Chrome Fang')],
			prices: [cmRow(10, 0, null)]
		});
		expect(quotes.get(card.printings[0].id)).toEqual({ productId: 10, trend: null });
	});

	it('does not guess between arts: two Printings of a card in one run join neither', () => {
		const card = cardWith('Adam Smasher', { collectorNumber: 'β141' }, { collectorNumber: 'β142' });
		const { quotes, report } = mapCardmarket([card], {
			products: [cmProduct(1, 'Adam Smasher'), cmProduct(2, 'Adam Smasher')],
			prices: [cmRow(1, 1), cmRow(2, 100)]
		});
		expect(quotes.size).toBe(0);
		expect(report.tied).toHaveLength(2);
	});

	it('does not guess when Cardmarket has two products but we have one Printing', () => {
		const card = cardWith('Adam Smasher', { collectorNumber: 'β141' });
		const { quotes, report } = mapCardmarket([card], {
			products: [cmProduct(1, 'Adam Smasher'), cmProduct(2, 'Adam Smasher')],
			prices: []
		});
		expect(quotes.size).toBe(0);
		expect(report.tied).toHaveLength(1);
	});

	it('joins only inside the curated expansion', () => {
		const card = cardWith('Chrome Fang', { collectorNumber: 'β012' });
		const { quotes, report } = mapCardmarket([card], {
			products: [cmProduct(10, 'Chrome Fang', 9999)],
			prices: []
		});
		expect(quotes.size).toBe(0);
		expect(report.nameNotFound).toHaveLength(1);
		expect(report.expansions.get(WNC_BETA_EXPANSION)).toEqual({ ours: 1, found: 0 });
	});

	it('skips a run with no expansion at all — French, and EOR01', () => {
		const eor = cardWith('Chrome Fang', { setId: 'EOR01-WNC', collectorNumber: '012' });
		const french = cardWith('Chrome Fang', { collectorNumber: '012', locale: 'fr' });
		const { quotes, report } = mapCardmarket([eor, french], {
			products: [cmProduct(10, 'Chrome Fang')],
			prices: [cmRow(10, 1)]
		});
		expect(quotes.size).toBe(0);
		expect(report.expansions.size).toBe(0);
	});
});

describe('mapCardmarket tie-break', () => {
	// Two arts of one card in WNC beta, which Cardmarket lists as two products with one name. The
	// standard art is the lower collector number and the lower `idProduct`.
	const card = cardWith('Adam Smasher', { collectorNumber: 'β001' }, { collectorNumber: 'β141' });
	const [standard, iconic] = card.printings;
	const products = [cmProduct(2, 'Adam Smasher'), cmProduct(1, 'Adam Smasher')]; // unsorted on purpose

	const tcg = (standardCents: number | null, iconicCents: number | null) => (id: string) =>
		id === standard.id ? standardCents : id === iconic.id ? iconicCents : null;

	it('pairs the arts when both marketplaces rank them the same way', () => {
		const { quotes, report } = mapCardmarket(
			[card],
			{ products, prices: [cmRow(1, 0.5), cmRow(2, 100)] },
			tcg(91, 10963)
		);
		expect(quotes.get(standard.id)).toEqual({ productId: 1, trend: 50 });
		expect(quotes.get(iconic.id)).toEqual({ productId: 2, trend: 10000 });
		expect(report.paired).toBe(2);
		expect(report.tied).toEqual([]);
	});

	it('drops a pairing the prices contradict', () => {
		const { quotes, report } = mapCardmarket(
			[card],
			{ products, prices: [cmRow(1, 0.5), cmRow(2, 100)] },
			tcg(10963, 91) // TCGplayer says the *lower* number is the expensive one
		);
		expect(quotes.size).toBe(0);
		expect(report.tied).toHaveLength(2);
	});

	it('does not pair what it cannot check: a missing price on either side', () => {
		expect(
			mapCardmarket([card], { products, prices: [cmRow(1, 0.5), cmRow(2, 100)] }, tcg(91, null))
				.quotes.size
		).toBe(0);
		expect(
			mapCardmarket([card], { products, prices: [cmRow(1, 0.5), cmRow(2, 0)] }, tcg(91, 10963))
				.quotes.size
		).toBe(0);
	});

	it('does not pair what the prices cannot tell apart: two equal prices', () => {
		expect(
			mapCardmarket([card], { products, prices: [cmRow(1, 1), cmRow(2, 1)] }, tcg(91, 10963)).quotes
				.size
		).toBe(0);
		expect(
			mapCardmarket([card], { products, prices: [cmRow(1, 0.5), cmRow(2, 100)] }, tcg(500, 500))
				.quotes.size
		).toBe(0);
	});

	it('never pairs when the counts differ — a third product is one we cannot place', () => {
		const three = [...products, cmProduct(3, 'Adam Smasher')];
		const { quotes } = mapCardmarket(
			[card],
			{ products: three, prices: [cmRow(1, 0.5), cmRow(2, 100), cmRow(3, 300)] },
			tcg(91, 10963)
		);
		expect(quotes.size).toBe(0);
	});

	it('pairs three arts only if all three rank the same', () => {
		const trio = cardWith(
			'V Streetkid',
			{ collectorNumber: 'β005a' },
			{ collectorNumber: 'β005b' },
			{ collectorNumber: 'β144' }
		);
		const trioProducts = [1, 2, 3].map((id) => cmProduct(id, 'V Streetkid'));
		const market = new Map(
			trio.printings.map((printing, i) => [printing.id, [290, 310, 12365][i]])
		);
		const prices = [cmRow(1, 2), cmRow(2, 3), cmRow(3, 120)];

		const ok = mapCardmarket(
			[trio],
			{ products: trioProducts, prices },
			(id) => market.get(id) ?? null
		);
		expect(ok.quotes.size).toBe(3);

		market.set(trio.printings[1].id, 50); // 005b now cheaper than 005a on TCGplayer only
		const bad = mapCardmarket(
			[trio],
			{ products: trioProducts, prices },
			(id) => market.get(id) ?? null
		);
		expect(bad.quotes.size).toBe(0);
	});
});

describe('mapCardmarket tie-break: noise between near-equal arts', () => {
	// V: Streetkid on 2026-10-07: two standard arts a few cents apart and an Iconic Legend at ~$125.
	const trio = cardWith(
		'V Streetkid',
		{ collectorNumber: 'β005a' },
		{ collectorNumber: 'β005b' },
		{ collectorNumber: 'β144' }
	);
	const [a, b, iconic] = trio.printings;
	const products = [905092, 905093, 905232].map((id) => cmProduct(id, 'V Streetkid'));
	const market = (cents: [number, number, number]) => (id: string) =>
		new Map([a, b, iconic].map((p, i) => [p.id, cents[i]])).get(id) ?? null;

	it('still joins the Iconic Legend when the two cheap arts disagree with each other', () => {
		// TCGplayer: 005a $0.31 < 005b $0.35. Cardmarket: 905092 €0.15 > 905093 €0.08. A coin flip
		// between two near-equal arts — which used to throw the whole group out, Iconic included.
		const { quotes, report } = mapCardmarket(
			[trio],
			{
				products,
				prices: [cmRow(905092, 0, 0.15), cmRow(905093, 0, 0.08), cmRow(905232, 0, 120.26)]
			},
			market([31, 35, 12505])
		);
		expect(quotes.get(iconic.id)).toEqual({ productId: 905232, trend: 12026 });
		expect(quotes.size).toBe(3);
		expect(report.paired).toBe(3);
	});

	it('ignores a decisive-looking gap between two arts that both trade under a euro', () => {
		// 2026-10-21: Cardmarket's trend for the cheap arts collapsed to 0 (foil €0.48) and €0.10, a
		// 4.8x gap with TCGplayer at $0.30 vs $0.37. Noise, which threw the Iconic Legend out too.
		const { quotes, report } = mapCardmarket(
			[trio],
			{
				products,
				prices: [cmRow(905092, 0, 0.48), cmRow(905093, 0.1, 0.44), cmRow(905232, 0, 124.17)]
			},
			market([30, 37, 11674])
		);
		expect(quotes.get(iconic.id)).toEqual({ productId: 905232, trend: 12417 });
		expect(report.paired).toBe(3);
	});

	it('still rejects a pairing that puts the Iconic Legend on the wrong art', () => {
		// Same products, but TCGplayer says the *cheap* art is the expensive one.
		const { quotes } = mapCardmarket(
			[trio],
			{
				products,
				prices: [cmRow(905092, 0, 0.15), cmRow(905093, 0, 0.08), cmRow(905232, 0, 120.26)]
			},
			market([12505, 35, 31])
		);
		expect(quotes.size).toBe(0);
	});

	it('rejects a gap one marketplace sees and the other cannot confirm', () => {
		// Cardmarket separates the arts by 100x; TCGplayer has them a cent apart. Swapped, that would
		// cost the whole gap, and nothing on TCGplayer can say which way round they go.
		const two = cardWith('Adam', { collectorNumber: 'β001' }, { collectorNumber: 'β002' });
		const [x, y] = two.printings;
		const { quotes } = mapCardmarket(
			[two],
			{
				products: [cmProduct(1, 'Adam'), cmProduct(2, 'Adam')],
				prices: [cmRow(1, 0.1), cmRow(2, 10)]
			},
			(id) => (id === x.id ? 31 : id === y.id ? 32 : null)
		);
		expect(quotes.size).toBe(0);
	});

	it('accepts a gap one side calls decisive when the other confirms it just under the line', () => {
		// Towerfall, WNC beta, 2026-10-17: TCGplayer $9.50 / $32.50 (3.4x), Cardmarket €9.99 / €28.99
		// (2.9x). Same order, both well apart; only the 3x cut-off told them apart.
		const two = cardWith('Towerfall', { collectorNumber: 'β138' }, { collectorNumber: 'β167' });
		const [x, y] = two.printings;
		const { quotes, report } = mapCardmarket(
			[two],
			{
				products: [cmProduct(905226, 'Towerfall'), cmProduct(905256, 'Towerfall')],
				prices: [cmRow(905226, 9.99), cmRow(905256, 28.99)]
			},
			(id) => (id === x.id ? 950 : id === y.id ? 3250 : null)
		);
		expect(quotes.get(x.id)).toEqual({ productId: 905226, trend: 999 });
		expect(quotes.get(y.id)).toEqual({ productId: 905256, trend: 2899 });
		expect(report.paired).toBe(2);
	});

	it('still rejects a one-sided gap the other side confirms, but in the opposite order', () => {
		const two = cardWith('Towerfall', { collectorNumber: 'β138' }, { collectorNumber: 'β167' });
		const [x, y] = two.printings;
		const { quotes } = mapCardmarket(
			[two],
			{
				products: [cmProduct(905226, 'Towerfall'), cmProduct(905256, 'Towerfall')],
				prices: [cmRow(905226, 28.99), cmRow(905256, 9.99)]
			},
			(id) => (id === x.id ? 950 : id === y.id ? 3250 : null)
		);
		expect(quotes.size).toBe(0);
	});

	it('accepts arts that are close on both, since a mix-up there costs only the gap', () => {
		const two = cardWith('Adam', { collectorNumber: 'β001' }, { collectorNumber: 'β002' });
		const [x, y] = two.printings;
		const { quotes } = mapCardmarket(
			[two],
			{
				products: [cmProduct(1, 'Adam'), cmProduct(2, 'Adam')],
				prices: [cmRow(1, 0.15), cmRow(2, 0.08)]
			},
			(id) => (id === x.id ? 31 : id === y.id ? 35 : null)
		);
		expect(quotes.size).toBe(2);
	});

	it('still cannot judge a pair with a missing price', () => {
		const { quotes } = mapCardmarket(
			[trio],
			{ products, prices: [cmRow(905092, 0, 0.15), cmRow(905093, 0, 0), cmRow(905232, 0, 120.26)] },
			market([31, 35, 12505])
		);
		expect(quotes.size).toBe(0);
	});
});

describe('mapCardmarket tie-break: an art TCGplayer does not list', () => {
	// Maman Brigitte in Night City Brawl (numbers kept as in the beta fixtures): three arts and three products, and
	// TCGplayer's group stops one short.
	const trio = cardWith(
		'Maman Brigitte',
		{ collectorNumber: 'β015' },
		{ collectorNumber: 'β033' },
		{ collectorNumber: 'β037' }
	);
	const [first, brawlChamp, third] = trio.printings;
	const products = [922577, 922599, 922603].map((id) => cmProduct(id, 'Maman Brigitte'));
	const prices = [cmRow(922577, 0, 1.77), cmRow(922599, 0, 16.63), cmRow(922603, 0, 1.61)];
	const market = (listed: Record<string, number>) => (id: string) => listed[id] ?? null;

	it('checks the arts it can and gives the unlisted one what is left', () => {
		const { quotes, report } = mapCardmarket(
			[trio],
			{ products, prices },
			market({ [first.id]: 589, [brawlChamp.id]: 4250 })
		);
		expect(quotes.get(first.id)?.productId).toBe(922577);
		expect(quotes.get(brawlChamp.id)?.productId).toBe(922599);
		expect(quotes.get(third.id)).toEqual({ productId: 922603, trend: 161 });
		expect(report.paired).toBe(3);
		expect(report.tied).toEqual([]);
	});

	it('still rejects when the arts it can check contradict the order', () => {
		const { quotes } = mapCardmarket(
			[trio],
			{ products, prices },
			market({ [first.id]: 4250, [brawlChamp.id]: 589 })
		);
		expect(quotes.size).toBe(0);
	});

	it('does not stretch to two unlisted arts, or to a group of two', () => {
		expect(
			mapCardmarket([trio], { products, prices }, market({ [first.id]: 589 })).quotes.size
		).toBe(0);
		const pair = cardWith('Adam Smasher', { collectorNumber: 'β001' }, { collectorNumber: 'β002' });
		const pairProducts = [1, 2].map((id) => cmProduct(id, 'Adam Smasher'));
		expect(
			mapCardmarket(
				[pair],
				{ products: pairProducts, prices: [cmRow(1, 0.5), cmRow(2, 100)] },
				market({ [pair.printings[0].id]: 91 })
			).quotes.size
		).toBe(0);
	});
});

describe('buildPrices', () => {
	const card = cardWith('Chrome Fang', { collectorNumber: 'β012' });
	const built = buildPrices(
		[card],
		{
			products: [tcgProduct(900, 'Chrome Fang', 'B012')],
			prices: [tcgPrice(900, 1.5)],
			updatedAt: '2026-10-06T20:04:45+0000'
		},
		{
			products: [cmProduct(10, 'Chrome Fang')],
			prices: [cmRow(10, 1.2)],
			updatedAt: '2026-10-07T02:50:07+0200'
		}
	);

	it('merges both marketplaces onto one Printing, with the sources’ own times', () => {
		expect(built.prices).toEqual({
			version: 1,
			tcgplayer: { updatedAt: '2026-10-06T20:04:45.000Z' },
			cardmarket: { updatedAt: '2026-10-07T00:50:07.000Z' },
			quotes: {
				[card.printings[0].id]: {
					tcgplayer: { productId: 900, market: 150 },
					cardmarket: { productId: 10, trend: 120 }
				}
			}
		});
	});

	it('produces a snapshot the schema accepts, and a stable one-line-per-quote file', () => {
		expect(() => v.parse(PricesSchema, built.prices)).not.toThrow();

		const text = stringifyPrices(built.prices);
		expect(JSON.parse(text)).toEqual(built.prices);
		expect(text.split('\n').filter((line) => line.includes(card.printings[0].id))).toHaveLength(1);
		expect(stringifyPrices(built.prices)).toBe(text);
	});
});
