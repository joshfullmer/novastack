/**
 * The Ban List — Night City's Most Wanted, today. Server-rendered per request (like the card page)
 * so "today" is the real one rather than the day of the last build; the edge cache bounds how stale
 * it can be.
 */
import { dataset } from '#lib/cards/index.js';
import {
	HEATS,
	incoming,
	listings,
	todayIso,
	type Heat,
	type MostWantedChange
} from '#lib/cards/most-wanted.js';
import type { CardType, Color } from '#lib/cards/vocabulary.js';
import type { PageServerLoad } from './$types';

export const prerender = false;

/** The slice of a Card the list needs — not the whole thing, which carries every printing and every
 * FAQ and would be serialized into the page for it. */
export type BanListCard = {
	slug: string;
	name: string;
	color: Color;
	cardType: CardType;
	printingId: string;
	thumbhash: string;
	change: MostWantedChange;
};

function summarize(slug: string, change: MostWantedChange): BanListCard | null {
	const card = dataset.bySlug.get(slug);
	if (card === undefined) return null;
	const printing = card.printings[0];
	return {
		slug,
		name: card.name,
		color: card.color,
		cardType: card.cardType,
		printingId: printing.id,
		thumbhash: printing.thumbhash,
		change
	};
}

const present = (entries: (BanListCard | null)[]): BanListCard[] =>
	entries.filter((entry): entry is BanListCard => entry !== null);

export const load: PageServerLoad = ({ setHeaders }) => {
	setHeaders({
		'cache-control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400'
	});

	const today = todayIso();
	const banned = listings(dataset.mostWanted, today);

	return {
		today,
		/** Hottest first; empty Heats are kept so the page can say what each level means regardless. */
		groups: [...HEATS].reverse().map((heat: Heat) => ({
			heat,
			cards: present(
				banned
					.filter((entry) => entry.standing.heat === heat)
					.map((entry) => summarize(entry.slug, entry.standing.current))
			)
		})),
		incoming: present(
			incoming(dataset.mostWanted, today).map((entry) => summarize(entry.slug, entry.change))
		)
	};
};
