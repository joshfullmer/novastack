import { getEventPodium } from '#lib/server/db/tournaments.js';
import type { PageServerLoad } from './$types';

/** The end of the event: its best finishers and its playoff, not its whole field (`getEventPodium`). */
export const load: PageServerLoad = async ({ locals, parent }) => {
	const { event } = await parent();
	return {
		podium: await locals.cached('getEventPodium', event.id, () => getEventPodium(locals.db, event))
	};
};
