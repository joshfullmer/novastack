import { fail, redirect } from '@sveltejs/kit';
import { listTeamsFor } from '#lib/server/db/team-roster.js';
import { createTeam } from '#lib/server/db/teams.js';
import { requireUser } from '#lib/server/require-user.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const user = requireUser(event);
	return { teams: await listTeamsFor(event.locals.db, user.id) };
};

export const actions: Actions = {
	create: async (event) => {
		const user = requireUser(event, '/teams');
		const formData = await event.request.formData();
		const made = await createTeam(event.locals.db, user.id, formData.get('name'));
		if (!made.ok)
			return fail(400, { message: made.message, name: String(formData.get('name') ?? '') });
		return redirect(303, `/teams/${made.team.code}/people`);
	}
};
