import { error } from '@sveltejs/kit';
import { getStandingsAtRanks } from '#lib/server/db/tournaments.js';
import { ENCRYPTED_LEGENDS } from '#lib/tournaments/encrypted.js';
import type { PageServerLoad } from './$types';

/**
 * Each Encrypted Legend of the event, in the order it was handed out, with the player who took it. Only an event
 * whose awards we hold (`ENCRYPTED_LEGENDS`) has this view; the rest are a 404, as is a tab that was never there.
 */
export const load: PageServerLoad = async ({ locals, parent }) => {
	const { event } = await parent();
	const awards = ENCRYPTED_LEGENDS[event.id];
	if (!awards) error(404, 'No Encrypted Legends for this tournament');

	const ranks = awards.map((award) => award.rank);
	const finishers = await locals.cached('getStandingsAtRanks', { id: event.id, ranks }, () =>
		getStandingsAtRanks(locals.db, event.id, ranks)
	);
	const byRank = new Map(finishers.map((finisher) => [finisher.rank, finisher]));
	return {
		awards: awards.map(({ rank, printing }, index) => ({
			order: index + 1,
			rank,
			printing,
			player: byRank.get(rank)?.name ?? null,
			deck: byRank.get(rank)?.deck?.guid ?? null
		}))
	};
};
