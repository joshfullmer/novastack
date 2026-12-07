import { error } from '@sveltejs/kit';
import { getTeamForMember } from '#lib/server/db/team-roster.js';
import { requireUser } from '#lib/server/require-user.js';

/**
 * Who is acting and which Team, for a page load and for every form action under `/teams/[code]`.
 *
 * Re-read from the database on **every** request, load or action: a form carries a user's claim about
 * their own Role, never a fact about it. A stranger and a Team that does not exist are the same 404.
 */
export async function requireMember(event: {
	locals: App.Locals;
	params: { code: string };
	url: URL;
}) {
	const user = requireUser(event, `/teams/${event.params.code}`);
	const team = await getTeamForMember(event.locals.db, event.params.code, user.id);
	if (!team) error(404, 'Team not found');
	return { user, team };
}
