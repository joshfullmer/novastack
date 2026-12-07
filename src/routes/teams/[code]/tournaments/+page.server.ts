import { requireUser } from '#lib/server/require-user.js';
import { createQueryCache } from '#lib/server/query-cache.js';
import {
	getTeamCoverage,
	getTeamLineRows,
	getTeamMemberSummary,
	getTeamResults
} from '#lib/server/db/team-tournaments.js';
import { getEventKinds, getMetas, lineRows } from '#lib/server/db/tournament-stats.js';
import { groupByEvent, teamLines } from '#lib/teams/tournaments.js';
import { parseNarrowing, periodChoices, resolvePeriod } from '#lib/tournaments/period.js';
import type { PageServerLoad } from './$types';

/**
 * The Team's tournament views: its Owners' and Competitors' results (linked Melee usernames, ticket 07), cut by
 * the same period the public meta pages use. **Members only**: the parent layout has already 404ed anyone who is not
 * on the Team.
 *
 * Everything about the *Team* is read here uncached. The **field** it is compared with (every deck in the period) is
 * public data identical for everyone, so it goes through the same result cache as the meta pages.
 */
export const load: PageServerLoad = async (event) => {
	const { team } = await event.parent();
	requireUser(event);
	const db = event.locals.db;
	const publicData = createQueryCache({
		cache: event.platform?.caches?.default,
		db,
		waitUntil: (promise) => event.platform?.ctx?.waitUntil(promise)
	});

	const [metas, kinds] = await Promise.all([
		publicData('getMetas', null, () => getMetas(db)),
		publicData('getEventKinds', null, () => getEventKinds(db))
	]);
	const period = resolvePeriod(
		metas,
		event.url.searchParams.get('period'),
		parseNarrowing(event.url.searchParams)
	);
	const asked = Number(event.url.searchParams.get('page') ?? 1);

	const [coverage, members, results, ownLines, fieldLines] = await Promise.all([
		getTeamCoverage(db, team.id),
		getTeamMemberSummary(db, team.id, period),
		getTeamResults(db, team.id, period, asked),
		getTeamLineRows(db, team.id, period),
		publicData('lineRows', period, () => lineRows(db, period))
	]);

	return {
		period,
		periods: periodChoices(metas),
		kinds,
		coverage,
		members,
		events: groupByEvent(results.rows),
		paging: { page: results.page, pages: results.pages, total: results.total },
		lines: teamLines(ownLines, fieldLines)
	};
};
