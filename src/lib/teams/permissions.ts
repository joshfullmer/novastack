/**
 * **Team permissions**: the one question every Teams surface asks, "may this person do this?",
 * answered by pure functions with no database in them. The Role by action matrix is
 * `docs/wayfinder/teams/tickets/01-domain-model-and-vocabulary.md`; this file is that table as code.
 *
 * Shared rather than server-only, in the spirit of `#lib/entitlements.ts`: a page `load` sends a Role
 * down so the UI can decide what to render. The **decision** is still made on the server for anything
 * that writes, by re-deriving the Role from the database, never from what the client posts.
 *
 * Deliberately not here, because each needs a count or a row this module is not given:
 * - "a Team always has an Owner" (ticket 03's write path: it counts Owners),
 * - the 5-team and 200-Invite caps (ticket 03),
 * - whether the actor *created* a deck. That is passed in as `isCreator`.
 */
import type { FolderAudience, TeamRole } from './roles.js';

/**
 * Every action a Team gates by Role.
 *
 * - `view`: open the Team page, its folders it may read, the roster it may see, and a deck's own page
 *   (History and Guide are tabs of the deck page, so they follow it).
 * - `file-deck`: put **your own** deck into a Team Folder. Taking it out is `unfile-deck`, separate,
 *   because the creator can always take their own deck back out whatever Role they have since been
 *   given: a demoted Viewer must not be stuck with a deck in a folder they can no longer touch.
 * - `create-folder`, `rename-folder`, `delete-empty-folder`, `set-audience-empty-folder`: anyone who
 *   manages folders. The audience is chosen at creation by whoever creates it.
 * - `delete-folder-with-decks`, `set-audience-folder-with-decks`: **Owner only**. Deleting one unfiles
 *   colleagues' decks without asking them; widening an audience shows them to people the creator did
 *   not choose, and narrowing it hides them.
 * - `see-full-roster`: Owners and Competitors see everyone; a Viewer sees the people running the Team,
 *   a count of Viewers, and themselves (the roster query applies this; the permission only says which).
 * - `manage-invites`, `change-role`, `remove-member`, `rename-team`, `delete-team`: Owner.
 * - `leave`: every Role. The last Owner is refused by the write path, which counts Owners.
 */
export type TeamAction =
	| 'view'
	| 'file-deck'
	| 'unfile-deck'
	| 'create-folder'
	| 'rename-folder'
	| 'delete-empty-folder'
	| 'set-audience-empty-folder'
	| 'delete-folder-with-decks'
	| 'set-audience-folder-with-decks'
	| 'see-full-roster'
	| 'manage-invites'
	| 'change-role'
	| 'remove-member'
	| 'rename-team'
	| 'delete-team'
	| 'leave';

const ALL: readonly TeamRole[] = ['owner', 'competitor', 'viewer'];
const RUNNERS: readonly TeamRole[] = ['owner', 'competitor'];
const OWNER: readonly TeamRole[] = ['owner'];

/** The matrix. Exported so a test can assert it against the ticket's table, row by row. */
export const PERMISSIONS: Readonly<Record<TeamAction, readonly TeamRole[]>> = {
	view: ALL,
	'file-deck': RUNNERS,
	'unfile-deck': ALL,
	'create-folder': RUNNERS,
	'rename-folder': RUNNERS,
	'delete-empty-folder': RUNNERS,
	'set-audience-empty-folder': RUNNERS,
	'delete-folder-with-decks': OWNER,
	'set-audience-folder-with-decks': OWNER,
	'see-full-roster': RUNNERS,
	'manage-invites': OWNER,
	'change-role': OWNER,
	'remove-member': OWNER,
	'rename-team': OWNER,
	'delete-team': OWNER,
	leave: ALL
};

/**
 * Whether a Role may take an action.
 *
 * `null` and `undefined` mean **not a Member**, and answer `false` for everything, including `view`:
 * an outsider and a signed-out visitor are in the same position. An unrecognised Role string, from a
 * corrupt row or a hand-written one, also answers `false`: a typo unlocks nothing (the same stance as
 * `parseFeatures`).
 */
export function can(role: TeamRole | null | undefined, action: TeamAction): boolean {
	return role != null && PERMISSIONS[action].includes(role);
}

/**
 * Whether the person may act on a deck's filing: the creator for `file-deck` and `unfile-deck`, plus the
 * Role requirement for filing in. Nobody files or unfiles someone else's deck, an Owner included
 * (ADR 0005: the Team owns the folder, never the deck).
 */
export function canFileDeck(
	role: TeamRole | null | undefined,
	options: { isCreator: boolean; into: 'team-folder' | 'out' }
): boolean {
	if (!options.isCreator) return false;
	return options.into === 'out' ? true : can(role, 'file-deck');
}

/** Delete a Team Folder: anyone who manages folders may delete an empty one; only an Owner, one with decks. */
export function canDeleteFolder(role: TeamRole | null | undefined, deckCount: number): boolean {
	return can(role, deckCount === 0 ? 'delete-empty-folder' : 'delete-folder-with-decks');
}

/** Change a Team Folder's audience, on the same rule as deleting it. */
export function canSetAudience(role: TeamRole | null | undefined, deckCount: number): boolean {
	return can(
		role,
		deckCount === 0 ? 'set-audience-empty-folder' : 'set-audience-folder-with-decks'
	);
}

/**
 * Whether a Role may read the decks in a folder with this audience. `everyone` is every Member;
 * `competitors` is Owners and Competitors, so a Viewer gets exactly what an outsider gets.
 */
export function canReadFolder(
	role: TeamRole | null | undefined,
	audience: FolderAudience
): boolean {
	if (role == null) return false;
	return audience === 'everyone' ? can(role, 'view') : can(role, 'see-full-roster');
}

/**
 * Where a deck is filed, as the read path needs it: the folder's audience, and the reader's Role on the
 * Team that owns it. `null` for a deck that is not in a Team Folder.
 */
export type DeckFiling = { audience: FolderAudience; role: TeamRole | null } | null;

/**
 * **The effective visibility** of a deck (ADR 0005): `team` while it is in a Team Folder, whatever its
 * own `visibility` says, and that column otherwise. Computed, never written, so taking the deck out
 * restores what it was.
 */
export function effectiveVisibility<V extends string>(deck: {
	visibility: V;
	teamFolderId?: string | null;
}): V | 'team' {
	return deck.teamFolderId ? 'team' : deck.visibility;
}

export type DeckReadResult = { ok: true } | { ok: false; status: 403 | 404 };

/**
 * May this reader see this deck's page, its History, its Guide, and copy or like it?
 *
 * - **In a Team Folder:** only its creator, or a Member whose Role the folder's audience admits. Anyone
 *   else, a Viewer of an Owners-and-Competitors folder included, gets **404, not 403**, so a guessed or
 *   leaked code does not confirm that the deck exists. The deck's own `visibility` is ignored: a
 *   `public` deck in a Team Folder is not public.
 * - **Otherwise:** the existing rule. `private` is the creator's alone (403, as it always was);
 *   `public` and `unlisted` are anyone's.
 */
export function deckReadAccess(
	deck: { ownerId: string; visibility: 'public' | 'unlisted' | 'private' },
	readerId: string | null,
	filing: DeckFiling
): DeckReadResult {
	const isCreator = readerId !== null && readerId === deck.ownerId;
	if (filing) {
		return isCreator || canReadFolder(filing.role, filing.audience)
			? { ok: true }
			: { ok: false, status: 404 };
	}
	return deck.visibility === 'private' && !isCreator ? { ok: false, status: 403 } : { ok: true };
}
