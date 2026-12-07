import { error, fail, redirect } from '@sveltejs/kit';
import * as v from 'valibot';
import {
	deleteDeck,
	duplicateDeck,
	getDeck,
	listDecksForOwner,
	renameDeck,
	setDeckVisibility,
	TEAM_ONLY_MESSAGE
} from '#lib/server/db/decks.js';
import {
	createFolder,
	deleteFolder,
	getFolder,
	listFoldersForOwner,
	moveDeckToFolder,
	renameFolder,
	setFolderVisibility
} from '#lib/server/db/folders.js';
import { fileDeck, listMyTeamFolders } from '#lib/server/db/team-folders.js';
import { RESUME_COOKIE } from '#lib/decks/draft.js';
import { legendRefsFromJson } from '#lib/decks/schema.js';
import { readViewPref } from '#lib/server/view-pref.js';
import type { Actions, PageServerLoad } from './$types';

// Overrides the root layout's `prerender = true` — this reads request-scoped session/DB state.
export const prerender = false;

const VisibilitySchema = v.picklist(['public', 'unlisted', 'private']);
const FolderVisibilitySchema = v.picklist(['private', 'shared']);

/** Every row action targets a deck by id from form data — verified owned here so a crafted
 * request can't rename/delete/duplicate someone else's deck. */
async function requireOwnedDeck(event: {
	locals: App.Locals;
	request: Request;
}): Promise<{ deckId: string; userId: string; formData: FormData }> {
	if (!event.locals.user) return redirect(302, '/auth/login');
	const userId = event.locals.user.id;

	const formData = await event.request.formData();
	const deckId = formData.get('deckId');
	if (typeof deckId !== 'string') return error(400, 'Missing deckId');

	const deck = await getDeck(event.locals.db, deckId);
	if (!deck) return error(404, 'Deck not found');
	if (deck.ownerId !== userId) return error(403, 'Not your deck');

	return { deckId, userId, formData };
}

/** Mirrors `requireOwnedDeck` for folders — every folder action targets one by id from form
 * data, verified owned here so a crafted request can't rename/delete/reshare someone else's. */
async function requireOwnedFolder(event: {
	locals: App.Locals;
	request: Request;
}): Promise<{ folderId: string; userId: string; formData: FormData }> {
	if (!event.locals.user) return redirect(302, '/auth/login');
	const userId = event.locals.user.id;

	const formData = await event.request.formData();
	const folderId = formData.get('folderId');
	if (typeof folderId !== 'string') return error(400, 'Missing folderId');

	const folder = await getFolder(event.locals.db, folderId);
	if (!folder) return error(404, 'Folder not found');
	if (folder.ownerId !== userId) return error(403, 'Not your folder');

	return { folderId, userId, formData };
}

export const load: PageServerLoad = async (event) => {
	// Signed out, `/decks` has nothing of yours to show — but the builder works without an account
	// (`docs/spec/deckbuilder.md` §10.5), so that is where a visitor goes, not a login wall.
	if (!event.locals.user) return redirect(302, '/decks/new');

	// Back from signing in with a local draft waiting: every way of signing in ends here, so this is
	// where "come back and save it" is picked up (`RESUME_COOKIE`). Once — the cookie is spent.
	if (event.cookies.get(RESUME_COOKIE)) {
		event.cookies.delete(RESUME_COOKIE, { path: '/' });
		return redirect(303, '/decks/new?finish');
	}

	const owned = await listDecksForOwner(event.locals.db, event.locals.user.id);
	const folders = await listFoldersForOwner(event.locals.db, event.locals.user.id);
	const teamFolders = await listMyTeamFolders(event.locals.db, event.locals.user.id);

	return {
		decks: owned.map(({ deck, version }) => ({
			id: deck.id,
			shareCode: deck.shareCode,
			name: deck.name,
			visibility: deck.visibility,
			folderId: deck.folderId,
			/** In a Team Folder: Team-only whatever `visibility` says (ADR 0005). */
			teamFolderId: deck.teamFolderId,
			cardCount: version?.entries.reduce((sum, entry) => sum + entry.quantity, 0) ?? 0,
			// Kept out of `cardCount`: the 40–50 legal range is about the main deck alone, so
			// folding the 7 in would make every finished deck read as oversized.
			sideboardCards: version?.sideboard.reduce((sum, entry) => sum + entry.quantity, 0) ?? 0,
			legends: legendRefsFromJson(version?.legends),
			savedAt: version?.savedAt ?? null
		})),
		folders: folders.map((folder) => ({
			id: folder.id,
			shareCode: folder.shareCode,
			name: folder.name,
			visibility: folder.visibility
		})),
		/** Every Team Folder of your Teams: `canFile` ones are offered by the Folder picker; any one
		 * names where an already-filed deck is. Only the picker and the Team-only pill use them. */
		teamFolders,
		// Shared with /explore — "how I like browsing a list of decks" is one preference, not two.
		deckView: readViewPref(event.cookies, 'decks-list-view', ['list', 'grid'], 'grid')
	};
};

export const actions: Actions = {
	rename: async (event) => {
		const { deckId, formData } = await requireOwnedDeck(event);
		const name = formData.get('name');
		if (typeof name !== 'string' || name.trim().length === 0) {
			return fail(400, { message: 'Deck name cannot be empty' });
		}
		await renameDeck(event.locals.db, deckId, name.trim());
	},

	visibility: async (event) => {
		const { deckId, formData } = await requireOwnedDeck(event);
		let visibility;
		try {
			visibility = v.parse(VisibilitySchema, formData.get('visibility'));
		} catch {
			return fail(400, { message: 'Invalid visibility' });
		}
		if (!(await setDeckVisibility(event.locals.db, deckId, visibility))) {
			return fail(400, { message: TEAM_ONLY_MESSAGE });
		}
	},

	duplicate: async (event) => {
		const { deckId, userId } = await requireOwnedDeck(event);
		await duplicateDeck(event.locals.db, deckId, userId);
	},

	delete: async (event) => {
		const { deckId } = await requireOwnedDeck(event);
		await deleteDeck(event.locals.db, deckId);
	},

	move: async (event) => {
		const { deckId, userId, formData } = await requireOwnedDeck(event);
		const rawFolderId = formData.get('folderId');
		// `team:<id>` is a Team Folder, in the same picker as the personal ones. Filing clears the personal
		// folder in the same write, and `moveDeckToFolder` below clears the Team Folder, so it is never both.
		if (typeof rawFolderId === 'string' && rawFolderId.startsWith('team:')) {
			const filed = await fileDeck(
				event.locals.db,
				userId,
				deckId,
				rawFolderId.slice('team:'.length)
			);
			if (!filed.ok) return fail(400, { message: filed.message });
			return;
		}
		const folderId = typeof rawFolderId === 'string' && rawFolderId !== '' ? rawFolderId : null;
		if (folderId) {
			const folder = await getFolder(event.locals.db, folderId);
			if (!folder || folder.ownerId !== userId) return error(403, 'Not your folder');
		}
		await moveDeckToFolder(event.locals.db, deckId, folderId);
	},

	createFolder: async (event) => {
		if (!event.locals.user) return redirect(302, '/auth/login');
		const formData = await event.request.formData();
		const name = formData.get('name');
		if (typeof name !== 'string' || name.trim().length === 0) {
			return fail(400, { message: 'Folder name cannot be empty' });
		}
		await createFolder(event.locals.db, event.locals.user.id, name.trim());
	},

	renameFolder: async (event) => {
		const { folderId, formData } = await requireOwnedFolder(event);
		const name = formData.get('name');
		if (typeof name !== 'string' || name.trim().length === 0) {
			return fail(400, { message: 'Folder name cannot be empty' });
		}
		await renameFolder(event.locals.db, folderId, name.trim());
	},

	folderVisibility: async (event) => {
		const { folderId, formData } = await requireOwnedFolder(event);
		let visibility;
		try {
			visibility = v.parse(FolderVisibilitySchema, formData.get('visibility'));
		} catch {
			return fail(400, { message: 'Invalid visibility' });
		}
		await setFolderVisibility(event.locals.db, folderId, visibility);
	},

	deleteFolder: async (event) => {
		const { folderId } = await requireOwnedFolder(event);
		await deleteFolder(event.locals.db, folderId);
	}
};
