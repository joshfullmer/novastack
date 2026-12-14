import { error } from '@sveltejs/kit';
import { fetchPage } from '#lib/server/paging.js';
import { getMatchupMatches } from '#lib/server/db/tournament-stats.js';
import { hasEventMatrix, MATRIX_SIZES, PHASE_KEYS } from '#lib/tournaments/meta.js';
import { ALL_TIME } from '#lib/tournaments/period.js';
import { choose } from '#lib/tournaments/url.js';
import type { PageServerLoad } from './$types';

/**
 * The matches behind one cell of this event's matchup matrix: `?a=` against `?b=` (both RAMs or both sets of Legends,
 * `?by=`), in the rounds `?rounds=` counts. An event with no matrix has no cell to open.
 */
export const load: PageServerLoad = async ({ locals, parent, url }) => {
	const { event } = await parent();
	const [a, b] = [url.searchParams.get('a'), url.searchParams.get('b')];
	if (!hasEventMatrix(event.playerCount) || event.deckCount === 0 || !a || !b || a === b) {
		error(404, 'No such matchup');
	}
	const by = choose(url.searchParams.get('by'), ['ram', 'line'], 'ram');
	const phase = choose(url.searchParams.get('rounds'), PHASE_KEYS, 'all');
	// Only to find the way back to the matrix as it was drawn.
	const size = choose(url.searchParams.get('size'), MATRIX_SIZES, 'top');
	const scope = { ...ALL_TIME, eventId: event.id };
	const asked = Math.floor(Number(url.searchParams.get('page'))) || 1;
	return {
		by,
		phase,
		size,
		a,
		b,
		matches: await fetchPage(asked, (page) =>
			locals.cached('getMatchupMatches', [scope, by, a, b, phase, page], () =>
				getMatchupMatches(locals.db, scope, by, { a, b }, phase, page)
			)
		)
	};
};
