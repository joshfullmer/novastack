import { error } from '@sveltejs/kit';
import { getTeamEvent } from '#lib/server/db/team-tournaments.js';
import { requireUser } from '#lib/server/require-user.js';
import { groupByEvent } from '#lib/teams/tournaments.js';
import type { PageServerLoad } from './$types';

/** What the Team's members played at one event. The parent layout has already 404ed anyone not on the Team. */
export const load: PageServerLoad = async (event) => {
	const { team } = await event.parent();
	requireUser(event);
	const id = Number(event.params.id);
	if (!Number.isSafeInteger(id) || id <= 0) error(404, 'Event not found');

	const found = await getTeamEvent(event.locals.db, team.id, id);
	if (!found) error(404, 'Event not found');
	const [grouped] = groupByEvent(found.rows);
	return {
		event: {
			id: found.event.id,
			name: found.event.name,
			startsAt: found.event.startsAt,
			playerCount: found.event.playerCount,
			kind: found.event.kind
		},
		results: grouped?.results ?? []
	};
};
