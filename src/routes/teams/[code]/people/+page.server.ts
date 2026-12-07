import { fail } from '@sveltejs/kit';
import * as v from 'valibot';
import { getRoster, listOpenInvites } from '#lib/server/db/team-roster.js';
import { changeRole, createInvite, removeMember, revokeInvite } from '#lib/server/db/teams.js';
import { TEAM_ROLES } from '#lib/teams/roles.js';
import { requireUser } from '#lib/server/require-user.js';
import { requireMember } from '../member.server.js';
import type { Actions, PageServerLoad } from './$types';

const RoleSchema = v.picklist(TEAM_ROLES);

export const load: PageServerLoad = async (event) => {
	const { team } = await event.parent();
	const user = requireUser(event);
	const q = event.url.searchParams.get('q') ?? '';
	const page = Number(event.url.searchParams.get('page') ?? 1);

	const [roster, invites] = await Promise.all([
		getRoster(event.locals.db, team.id, { id: user.id, role: team.role }, { q, page }),
		listOpenInvites(event.locals.db, user.id, team.id)
	]);
	return { roster, invites, q };
};

/**
 * Every action here re-derives who is asking and their Role (`requireMember`), then hands the write to
 * `teams.ts`, which asks `can()` again. What a form posts is only *which* Member or Invite it is about.
 */
export const actions: Actions = {
	createInvite: async (event) => {
		const { user, team } = await requireMember(event);
		const formData = await event.request.formData();
		const role = v.safeParse(RoleSchema, formData.get('role'));
		if (!role.success)
			return fail(400, { section: 'invite', message: 'Pick a role for the invite' });
		const made = await createInvite(event.locals.db, user.id, team.id, role.output);
		if (!made.ok) return fail(400, { section: 'invite', message: made.message });
		return { section: 'invite', success: 'Invite created. It works once, for 7 days.' };
	},

	revokeInvite: async (event) => {
		const { user, team } = await requireMember(event);
		const formData = await event.request.formData();
		const revoked = await revokeInvite(
			event.locals.db,
			user.id,
			team.id,
			String(formData.get('code') ?? '')
		);
		if (!revoked.ok) return fail(400, { section: 'invite', message: revoked.message });
		return { section: 'invite', success: 'Invite revoked.' };
	},

	changeRole: async (event) => {
		const { user, team } = await requireMember(event);
		const formData = await event.request.formData();
		const role = v.safeParse(RoleSchema, formData.get('role'));
		if (!role.success) return fail(400, { section: 'members', message: 'Pick a role' });
		const changed = await changeRole(
			event.locals.db,
			user.id,
			team.id,
			String(formData.get('userId') ?? ''),
			role.output
		);
		if (!changed.ok) return fail(400, { section: 'members', message: changed.message });
		return { section: 'members', success: 'Role changed.' };
	},

	removeMember: async (event) => {
		const { user, team } = await requireMember(event);
		const formData = await event.request.formData();
		const removed = await removeMember(
			event.locals.db,
			user.id,
			team.id,
			String(formData.get('userId') ?? '')
		);
		if (!removed.ok) return fail(400, { section: 'members', message: removed.message });
		return {
			section: 'members',
			success:
				removed.unfiledDecks > 0
					? `Removed. ${removed.unfiledDecks} of their ${removed.unfiledDecks === 1 ? 'deck' : 'decks'} went back to them.`
					: 'Removed.'
		};
	}
};
