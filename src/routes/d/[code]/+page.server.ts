import { error, fail, redirect } from '@sveltejs/kit';
import * as v from 'valibot';
import { DeckVersionPayloadSchema } from '#lib/decks/schema.js';
import { buildHistory, HISTORY_PAGE_SIZE } from '#lib/decks/history.js';
import { deckPath } from '#lib/decks/links.js';
import { can } from '#lib/entitlements.js';
import {
	deleteDeck,
	duplicateDeck,
	getDeckByRef,
	getDeckLikeInfo,
	getLatestVersion,
	likeDeck,
	listVersions,
	renameDeck,
	setDeckVisibility,
	TEAM_ONLY_MESSAGE,
	unlikeDeck
} from '#lib/server/db/decks.js';
import { featuresFor } from '#lib/server/db/entitlements.js';
import { ensureDeckShareCode } from '#lib/server/db/share-codes.js';
import { deckReadAccessFor, getDeckTeamInfo } from '#lib/server/db/team-access.js';
import { DECK_VIEWS } from '#lib/decks/view.js';
import { readViewPref } from '#lib/server/view-pref.js';
import type { Actions, PageServerLoad } from './$types';

// Overrides the root layout's `prerender = true` — a specific deck's visibility/content is
// request-scoped and can't be known at build time.
export const prerender = false;

const VisibilitySchema = v.picklist(['public', 'unlisted', 'private']);

/**
 * Row-operation actions (§8) also reachable from this deck's own view, not just the `/decks`
 * list — owner-only regardless of the deck's own visibility.
 *
 * Resolves `params.code` through `getDeckByRef`, so an action posted from a page someone reached
 * by its old UUID URL still works. Returns the **UUID**: every write below is keyed on `decks.id`,
 * and the share code is a URL concern that has no business reaching the data layer.
 */
async function requireOwner(event: {
	locals: App.Locals;
	params: { code: string };
}): Promise<{ deckId: string; userId: string }> {
	if (!event.locals.user) return redirect(302, '/auth/login');
	const userId = event.locals.user.id;

	const deck = await getDeckByRef(event.locals.db, event.params.code);
	if (!deck) return error(404, 'Deck not found');
	if (deck.ownerId !== userId) return error(403, 'Not your deck');

	return { deckId: deck.id, userId };
}

/**
 * The read-only view — `docs/spec/deckbuilder.md` §7: "owner sees an editor, others a viewer,
 * gated by visibility." Anyone may load a public/unlisted deck's view, signed in or not; a
 * private deck is owner-only. The editor at `/decks/[id]/edit` is the separate, stricter,
 * always-owner-only route.
 *
 * **The canonical URL for a deck**, reached by its share code. `/decks/[id]` (the UUID path every
 * pre-2026-09 link points at) permanently redirects here.
 */
export const load: PageServerLoad = async (event) => {
	const deck = await getDeckByRef(event.locals.db, event.params.code);
	if (!deck) return error(404, 'Deck not found');

	// One rule for the page, Copy and Like (`#lib/teams/permissions.ts`): a deck in a Team Folder is a
	// 404 to anyone its folder's audience does not admit, so a code does not confirm the deck exists.
	// **Before** the redirect below, so that a UUID is answered the same as a code: a 301 here would
	// tell a stranger holding a Team deck's UUID that it exists, and hand them its share code.
	const access = await deckReadAccessFor(event.locals.db, deck, event.locals.user?.id ?? null);
	if (!access.ok) {
		return error(access.status, access.status === 404 ? 'Deck not found' : 'This deck is private');
	}

	// Someone hand-edited a UUID into `/d/...`, or a code-less row has just been healed. Send them
	// to the one URL that is this deck's own, so what they copy out of the address bar is short and
	// so the page has exactly one address for caching and `rel=canonical`.
	const shareCode = await ensureDeckShareCode(event.locals.db, deck);
	if (event.params.code !== shareCode) return redirect(301, `/d/${shareCode}`);

	const isOwner = event.locals.user?.id === deck.ownerId;
	const teamInfo = await getDeckTeamInfo(event.locals.db, deck, event.locals.user?.id ?? null);
	// A Team deck's page differs by who asks, so it is never stored or shared by a cache.
	if (teamInfo) event.setHeaders({ 'cache-control': 'private, no-store' });

	const version = await getLatestVersion(event.locals.db, deck.id);
	const payload = v.parse(DeckVersionPayloadSchema, {
		entries: version?.entries ?? [],
		legends: version?.legends ?? [],
		sideboard: version?.sideboard ?? []
	});

	// Liking is a non-owner action (§9) — the toggle only ever renders for someone else's deck,
	// but the count itself is shown regardless of who's looking.
	const { likeCount, viewerHasLiked } = await getDeckLikeInfo(
		event.locals.db,
		deck.id,
		event.locals.user?.id ?? null
	);

	// Change History (deck view page) — each version diffed against the one before it, newest first,
	// one page at a time. `?versions=` is how many to show; reading just that param means a tab
	// switch (`?tab=`) doesn't rerun this load.
	const requested = Number(event.url.searchParams.get('versions'));
	const shown = Number.isInteger(requested) && requested > 0 ? requested : HISTORY_PAGE_SIZE;
	const versionRows = await listVersions(event.locals.db, deck.id);
	const { items: history, total: historyTotal } = buildHistory(
		versionRows.map((row) => ({
			...v.parse(DeckVersionPayloadSchema, {
				entries: row.entries,
				legends: row.legends,
				sideboard: row.sideboard
			}),
			savedAt: row.savedAt
		})),
		shown
	);

	return {
		deckId: deck.id,
		/** The URL-facing id — share links, the canonical tag, and the editor link all use this. */
		shareCode,
		deckName: deck.name,
		/** Markdown, rendered by `GuideBody`. A deck the reader may not see (private, or in a Team Folder
		 * its audience excludes) never reaches here (the access check above), so whoever receives this
		 * may read it: a Team deck's Guide and History go to everyone who can open the deck. */
		guide: deck.guide ?? '',
		ownerName: deck.ownerName,
		visibility: deck.visibility,
		/** Set when the deck is in a Team Folder: it is Team-only whatever `visibility` says (ADR 0005). */
		teamInfo,
		isOwner,
		payload,
		/**
		 * Whether the deck's **owner** may choose Printings (`#lib/entitlements.ts`) — not the viewer,
		 * so it is the same for everyone and safe in a shared response. A lapsed grant leaves the deck
		 * its Printings, still rendered, but the owner can no longer be said to have chosen art, so
		 * the deck price shows one figure rather than a split that implies they did.
		 */
		ownerCanChoosePrinting: can(
			await featuresFor(event.locals.db, deck.ownerId),
			'choose-printing'
		),
		likeCount,
		viewerHasLiked,
		history,
		/** Versions worth showing across every page; `history` holds only the first `shown` of them. */
		historyTotal,
		historyPageSize: HISTORY_PAGE_SIZE,
		// Shared with the editor (`/decks/[id]/edit`) — "how I like browsing a deck's cards" is
		// one preference, not two.
		deckView: readViewPref(event.cookies, 'deck-cards-view', DECK_VIEWS, 'gallery')
	};
};

export const actions: Actions = {
	rename: async (event) => {
		const { deckId } = await requireOwner(event);
		const formData = await event.request.formData();
		const name = formData.get('name');
		if (typeof name !== 'string' || name.trim().length === 0) {
			return fail(400, { message: 'Deck name cannot be empty' });
		}
		await renameDeck(event.locals.db, deckId, name.trim());
	},

	visibility: async (event) => {
		const { deckId } = await requireOwner(event);
		const formData = await event.request.formData();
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
		const { deckId, userId } = await requireOwner(event);
		const copy = await duplicateDeck(event.locals.db, deckId, userId);
		if (!copy) return error(404, 'Deck not found');
		return redirect(303, deckPath(copy));
	},

	/**
	 * `duplicate`'s non-owner counterpart — a public/unlisted deck is a legitimate starting point
	 * for someone else's build, and re-entering every card by hand to use it as one is exactly
	 * the busywork this exists to skip. Same `duplicateDeck` as owner-duplicate — it already takes
	 * `ownerId` as its own parameter, decoupled from the original deck's owner, so the copy lands
	 * in the *viewer's* decks, private, with no history or likes carried over — a fresh deck, not
	 * a share of the original. Same login-redirect pattern as `toggleLike`: the button always
	 * renders for a non-owner, signed in or not, and the action itself sends a signed-out viewer
	 * to log in rather than hiding the affordance.
	 */
	copy: async (event) => {
		if (!event.locals.user) return redirect(302, '/auth/login');
		const deck = await getDeckByRef(event.locals.db, event.params.code);
		if (!deck) return error(404, 'Deck not found');
		const access = await deckReadAccessFor(event.locals.db, deck, event.locals.user.id);
		if (!access.ok) {
			return error(
				access.status,
				access.status === 404 ? 'Deck not found' : 'This deck is private'
			);
		}
		const copy = await duplicateDeck(event.locals.db, deck.id, event.locals.user.id);
		if (!copy) return error(404, 'Deck not found');
		return redirect(303, deckPath(copy));
	},

	delete: async (event) => {
		const { deckId } = await requireOwner(event);
		await deleteDeck(event.locals.db, deckId);
		return redirect(303, '/decks');
	},

	toggleLike: async (event) => {
		if (!event.locals.user) return redirect(302, '/auth/login');

		const deck = await getDeckByRef(event.locals.db, event.params.code);
		if (!deck) return error(404, 'Deck not found');
		if (deck.ownerId === event.locals.user.id) return error(403, "Can't like your own deck");
		// Liking is not a way to learn a deck exists, nor to put a Team deck in a count anyone can see.
		const access = await deckReadAccessFor(event.locals.db, deck, event.locals.user.id);
		if (!access.ok) return error(404, 'Deck not found');

		const formData = await event.request.formData();
		if (formData.get('liked') === 'true') {
			await unlikeDeck(event.locals.db, deck.id, event.locals.user.id);
		} else {
			await likeDeck(event.locals.db, deck.id, event.locals.user.id);
		}
	}
};
