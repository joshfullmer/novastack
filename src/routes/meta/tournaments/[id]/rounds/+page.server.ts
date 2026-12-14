import { getEventRound, getEventStandings } from '#lib/server/db/tournaments.js';
import { fetchPage } from '#lib/server/paging.js';
import type { PageServerLoad } from './$types';

/**
 * One round (`?round=`, the last by default), a page of its matches at a time (`?page=`), with the event's top finishers
 * beside it. A first round of a big event is 850 matches; no screen shows them at once.
 */
export const load: PageServerLoad = async ({ locals, parent, url }) => {
	const { event } = await parent();
	const asked = Number(url.searchParams.get('round'));
	const round = event.rounds.some((r) => r.number === asked)
		? asked
		: (event.rounds.at(-1)?.number ?? 1);
	const wanted = Math.max(1, Math.floor(Number(url.searchParams.get('page'))) || 1);
	const [matches, top] = await Promise.all([
		round === 0
			? { rows: [], total: 0, page: 1, pages: 1 }
			: fetchPage(wanted, (page) =>
					locals.cached('getEventRound', { id: event.id, round, page }, () =>
						getEventRound(locals.db, event.id, round, page)
					)
				),
		// The same read the standings page makes, so one is the other's cache.
		locals.cached('getEventStandings', { id: event.id, page: 1 }, () =>
			getEventStandings(locals.db, event.id, 1)
		)
	]);
	return { round, matches, finishers: top.rows.slice(0, 10) };
};
