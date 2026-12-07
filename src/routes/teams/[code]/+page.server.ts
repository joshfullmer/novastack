import { fail } from '@sveltejs/kit';
import {
	createTeamFolder,
	deleteTeamFolder,
	fileDeck,
	listRecentChanges,
	listTeamDecks,
	listTeamFolders,
	listUnfiledDecks,
	renameTeamFolder,
	setFolderAudience,
	unfileDeck
} from '#lib/server/db/team-folders.js';
import { requireUser } from '#lib/server/require-user.js';
import { can } from '#lib/teams/permissions.js';
import { requireMember } from './member.server.js';
import type { Actions, PageServerLoad } from './$types';

/**
 * The team's Decks section: the folders this Role may read, the decks in them, and the latest edits.
 * Everything here is filtered **in the query** by the reader's Role (`team-folders.ts`), so a Viewer's
 * response holds no deck from a folder that is not theirs to read.
 */
export const load: PageServerLoad = async (event) => {
	const { team } = await event.parent();
	const user = requireUser(event);
	const db = event.locals.db;
	const [folders, decks, changes, unfiled] = await Promise.all([
		listTeamFolders(db, team.id, team.role),
		listTeamDecks(db, team.id, team.role),
		listRecentChanges(db, team.id, team.role),
		can(team.role, 'file-deck') ? listUnfiledDecks(db, user.id) : Promise.resolve([])
	]);
	return { folders, decks, changes, unfiled };
};

/**
 * Each action re-derives who is asking and their Role (`requireMember`), then `team-folders.ts` asks
 * `can()` again. A form says only *which* folder or deck it means.
 */
export const actions: Actions = {
	createFolder: async (event) => {
		const { user, team } = await requireMember(event);
		const formData = await event.request.formData();
		const made = await createTeamFolder(
			event.locals.db,
			user.id,
			team.id,
			formData.get('name'),
			formData.get('audience')
		);
		if (!made.ok) return fail(400, { section: 'new-folder', message: made.message });
		return { section: 'new-folder', success: `Created “${made.folder.name}”.` };
	},

	renameFolder: async (event) => {
		const { user, team } = await requireMember(event);
		const formData = await event.request.formData();
		const done = await renameTeamFolder(
			event.locals.db,
			user.id,
			team.id,
			formData.get('folderId'),
			formData.get('name')
		);
		if (!done.ok) return fail(400, { section: 'folder', message: done.message });
		return { section: 'folder', success: 'Renamed.' };
	},

	setAudience: async (event) => {
		const { user, team } = await requireMember(event);
		const formData = await event.request.formData();
		const done = await setFolderAudience(
			event.locals.db,
			user.id,
			team.id,
			formData.get('folderId'),
			formData.get('audience')
		);
		if (!done.ok) return fail(400, { section: 'folder', message: done.message });
		return { section: 'folder', success: 'Updated who sees that folder.' };
	},

	deleteFolder: async (event) => {
		const { user, team } = await requireMember(event);
		const formData = await event.request.formData();
		const done = await deleteTeamFolder(
			event.locals.db,
			user.id,
			team.id,
			formData.get('folderId')
		);
		if (!done.ok) return fail(400, { section: 'folder', message: done.message });
		return {
			section: 'folder',
			success:
				done.unfiledDecks > 0
					? `Deleted. ${done.unfiledDecks} ${done.unfiledDecks === 1 ? 'deck' : 'decks'} went back to their creators.`
					: 'Deleted.'
		};
	},

	fileDeck: async (event) => {
		const { user } = await requireMember(event);
		const formData = await event.request.formData();
		const done = await fileDeck(
			event.locals.db,
			user.id,
			formData.get('deckId'),
			formData.get('folderId')
		);
		if (!done.ok) return fail(400, { section: 'folder', message: done.message });
		return { section: 'folder', success: 'Filed. It is now visible to the team only.' };
	},

	unfileDeck: async (event) => {
		const { user } = await requireMember(event);
		const formData = await event.request.formData();
		const done = await unfileDeck(event.locals.db, user.id, formData.get('deckId'));
		if (!done.ok) return fail(400, { section: 'folder', message: done.message });
		return { section: 'folder', success: 'Taken out. It is yours again, as it was before.' };
	}
};
