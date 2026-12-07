import { fail, redirect } from '@sveltejs/kit';
import { can } from '#lib/teams/permissions.js';
import { countOwners } from '#lib/server/db/team-roster.js';
import { countFiledDecks, deleteTeam, removeMember, renameTeam } from '#lib/server/db/teams.js';
import { requireUser } from '#lib/server/require-user.js';
import { requireMember } from '../member.server.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const { team } = await event.parent();
	const user = requireUser(event);
	const db = event.locals.db;
	const [mine, all, owners] = await Promise.all([
		countFiledDecks(db, team.id, user.id),
		can(team.role, 'delete-team') ? countFiledDecks(db, team.id) : Promise.resolve(0),
		countOwners(db, team.id)
	]);
	return {
		/** Decks of yours that go back to you if you leave. */
		myFiledDecks: mine,
		/** Every filed deck, which deleting the team hands back to its creators. Owners only. */
		allFiledDecks: all,
		/** You are the one Owner left: you cannot leave until someone else is one. */
		onlyOwner: team.role === 'owner' && owners === 1
	};
};

export const actions: Actions = {
	rename: async (event) => {
		const { user, team } = await requireMember(event);
		const formData = await event.request.formData();
		const done = await renameTeam(event.locals.db, user.id, team.id, formData.get('name'));
		if (!done.ok) return fail(400, { section: 'rename', message: done.message });
		return { section: 'rename', success: 'Renamed.' };
	},

	leave: async (event) => {
		const { user, team } = await requireMember(event);
		const left = await removeMember(event.locals.db, user.id, team.id, user.id);
		if (!left.ok) return fail(400, { section: 'leave', message: left.message });
		return redirect(303, '/teams');
	},

	deleteTeam: async (event) => {
		const { user, team } = await requireMember(event);
		const done = await deleteTeam(event.locals.db, user.id, team.id);
		if (!done.ok) return fail(400, { section: 'delete', message: done.message });
		return redirect(303, '/teams');
	}
};
