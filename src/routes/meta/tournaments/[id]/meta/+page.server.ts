import { getMeta } from '#lib/server/db/tournament-stats.js';
import { ALL_TIME } from '#lib/tournaments/period.js';
import { choose } from '#lib/tournaments/url.js';
import type { PageServerLoad } from './$types';

/**
 * This event's meta share: its decks grouped by RAM (as players name them) or by their Legends. The same
 * aggregates the meta pages use, narrowed to the one event (`Period.eventId`).
 */
export const load: PageServerLoad = async ({ locals, parent, url }) => {
	const { event } = await parent();
	const by = choose(url.searchParams.get('by'), ['ram', 'line'], 'ram');
	const scope = { ...ALL_TIME, eventId: event.id };
	const parts = { legends: false, rams: by === 'ram', matchups: false } as const;
	return {
		by,
		meta: await locals.cached('getMeta', [scope, parts], () => getMeta(locals.db, scope, parts))
	};
};
