import { readViewPref } from '#lib/server/view-pref.js';
import { getEventList, getFeaturedEvents } from '#lib/server/db/tournaments.js';
import { fetchPage } from '#lib/server/paging.js';
import { parseEventQuery } from '#lib/tournaments/event-list.js';
import { FEATURED_EVENTS } from '#lib/tournaments/featured.js';
import type { PageServerLoad } from './$types';

// Overrides the root layout's `prerender = true` — the list is whatever has been ingested so far.
export const prerender = false;

export const load: PageServerLoad = async ({ locals, url, cookies }) => {
	const query = parseEventQuery(url.searchParams);
	// The hand-picked events head the unfiltered list, and nothing else: a search or a page two is not asking for them.
	const plain =
		query.kinds.length === 0 && query.year === null && query.q === null && query.page === 1;
	return {
		featured: plain
			? await locals.cached('getFeaturedEvents', FEATURED_EVENTS, () =>
					getFeaturedEvents(locals.db, FEATURED_EVENTS)
				)
			: [],
		...(await fetchPage(query.page, (page) =>
			locals.cached('getEventList', { ...query, page }, () =>
				getEventList(locals.db, { ...query, page })
			)
		)),
		// List or Gallery, remembered in a cookie like the app's other toggles of this kind.
		view: readViewPref(cookies, 'tournaments-list-view', ['list', 'gallery'], 'list')
	};
};
