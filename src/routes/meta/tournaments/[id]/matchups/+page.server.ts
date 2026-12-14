import { error } from '@sveltejs/kit';
import { getMeta } from '#lib/server/db/tournament-stats.js';
import { hasEventMatrix, MATRIX_SIZES, PHASE_KEYS } from '#lib/tournaments/meta.js';
import { ALL_TIME } from '#lib/tournaments/period.js';
import { choose } from '#lib/tournaments/url.js';
import type { PageServerLoad } from './$types';

/**
 * Who beat whom at this event, deck against deck. Only for a field big enough to say something
 * (`EVENT_MATRIX_OVER`): below that the page is not offered, and asking for it by hand is a 404.
 */
export const load: PageServerLoad = async ({ locals, parent, url }) => {
	const { event } = await parent();
	if (!hasEventMatrix(event.playerCount) || event.deckCount === 0) {
		error(404, 'This event has no matchup matrix');
	}
	const by = choose(url.searchParams.get('by'), ['ram', 'line'], 'ram');
	const phase = choose(url.searchParams.get('rounds'), PHASE_KEYS, 'all');
	const size = choose(url.searchParams.get('size'), MATRIX_SIZES, 'top');
	const scope = { ...ALL_TIME, eventId: event.id };
	const parts = { legends: false, rams: by === 'ram', matchups: by, phase, size } as const;
	return {
		by,
		phase,
		size,
		meta: await locals.cached('getMeta', [scope, parts], () => getMeta(locals.db, scope, parts))
	};
};
