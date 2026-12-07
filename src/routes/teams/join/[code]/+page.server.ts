import { fail, redirect } from '@sveltejs/kit';
import { getTeamCode } from '#lib/server/db/team-roster.js';
import { previewInvite, redeemInvite } from '#lib/server/db/teams.js';
import { requireUser } from '#lib/server/require-user.js';
import type { Actions, PageServerLoad } from './$types';

/**
 * What an Invite shows before anyone accepts it: the Team's name, who runs it, and the Role on offer, to
 * anybody who holds the link, signed in or not, which is why this is not behind sign-in the way the rest
 * of `/teams` is. A dead Invite, whatever killed it, is `preview: null`: one answer, so the page cannot
 * be used to ask about a Team.
 */
export const load: PageServerLoad = async (event) => {
	return { preview: await previewInvite(event.locals.db, event.params.code) };
};

export const actions: Actions = {
	join: async (event) => {
		const user = requireUser(event, `/teams/join/${event.params.code}`);
		const joined = await redeemInvite(event.locals.db, user.id, event.params.code);
		if (!joined.ok) return fail(400, { message: joined.message });
		const code = await getTeamCode(event.locals.db, joined.teamId);
		return redirect(303, code ? `/teams/${code}/people` : '/teams');
	}
};
