import { error } from '@sveltejs/kit';
import { getEventSummary } from '#lib/server/db/tournaments.js';
import type { LayoutServerLoad } from './$types';

// Overrides the root layout's `prerender = true` — events are ingested by hand at any time, so the
// set of ids isn't known at build, and the data lives in D1.
export const prerender = false;

/**
 * One ingested Melee tournament — `docs/spec/tournaments.md`. In a layout, so the header and its views share one
 * small load: the header, the rounds and the counts. The lists (standings, a round's matches, the bracket) are each
 * view's own, a page at a time, because a big event has thousands of rows and no view shows more than a screenful.
 */
export const load: LayoutServerLoad = async ({ params, locals }) => {
	// Melee ids are plain integers; anything else can't name an event, and shouldn't reach the database.
	if (!/^\d{1,12}$/.test(params.id)) error(404, 'Tournament not found');

	const id = Number(params.id);
	const event = await locals.cached('getEventSummary', id, () => getEventSummary(locals.db, id));
	if (!event) error(404, 'Tournament not found');
	return { event };
};
