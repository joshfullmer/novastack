import { getEventStandings } from '#lib/server/db/tournaments.js';
import { getDeckDetail } from '#lib/server/db/tournament-decks.js';
import { fetchPage } from '#lib/server/paging.js';
import { DECK_VIEWS } from '#lib/decks/view.js';
import { readViewPref } from '#lib/server/view-pref.js';
import { LINE, RAM_PER_LEGEND } from '#lib/tournaments/present.js';
import { parseRam } from '#lib/tournaments/ram.js';
import { DECK_GUID } from '#lib/tournaments/deck-views.js';
import type { PageServerLoad } from './$types';

/**
 * The standings, a page at a time (`?page=`), with the deck asked for (`?deck=`) ready to open beside them. Only a
 * deck of this event opens here: any other guid is somebody else's page, and a link to it would put a stranger's
 * list under this event's header.
 */
export const load: PageServerLoad = async ({ locals, parent, url, cookies }) => {
	const { event } = await parent();
	const asked = url.searchParams.get('deck');
	// Narrowed to one RAM or one set of Legends (`?ram=`, `?line=`), as the Meta tab links to them; anything else is no filter.
	const ram = parseRam(url.searchParams.get('ram'), RAM_PER_LEGEND);
	const asLine = url.searchParams.get('line');
	const line = asLine !== null && LINE.test(asLine) ? asLine : null;
	const wanted = Math.max(1, Math.floor(Number(url.searchParams.get('page'))) || 1);
	const [standings, found] = await Promise.all([
		fetchPage(wanted, (page) =>
			locals.cached('getEventStandings', { id: event.id, page, ram, line }, () =>
				getEventStandings(locals.db, event.id, page, { ram, line })
			)
		),
		asked !== null && DECK_GUID.test(asked)
			? locals.cached('getDeckDetail', asked, () => getDeckDetail(locals.db, asked))
			: null
	]);
	return {
		standings,
		ram,
		line,
		deck: found && found.eventId === event.id ? found : null,
		// Fits the screen on a wide one: the standings and the deck each scroll, the window does not.
		fullHeight: true,
		deckView: readViewPref(cookies, 'deck-cards-view', DECK_VIEWS, 'gallery')
	};
};
