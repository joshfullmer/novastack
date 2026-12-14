import { getMeta } from '#lib/server/db/tournament-stats.js';
import { MATRIX_SIZES, PHASE_KEYS } from '#lib/tournaments/meta.js';
import { choose } from '#lib/tournaments/url.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, parent, url }) => {
	const { period } = await parent();
	// Decks are talked about by what their Legends provide, so that is the matrix unless asked otherwise.
	const by = choose(url.searchParams.get('by'), ['ram', 'line'], 'ram');
	// Which rounds count: all of them, the Swiss rounds (or one day of them), or only the playoff (the top cut).
	const phase = choose(url.searchParams.get('rounds'), PHASE_KEYS, 'all');
	const size = choose(url.searchParams.get('size'), MATRIX_SIZES, 'top');
	const scope = { legends: false, rams: by === 'ram', matchups: by, phase, size } as const;
	return {
		by,
		phase,
		size,
		meta: await locals.cached('getMeta', [period, scope], () => getMeta(locals.db, period, scope))
	};
};
