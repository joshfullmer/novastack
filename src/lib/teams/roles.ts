/**
 * The closed sets the Teams tables store (`CONTEXT.md`, "Teams"; `docs/wayfinder/teams/tickets/01-*`).
 *
 * Plain constants in their own module, not inline in `schema.ts`, so the permission module (ticket
 * 04) and the UI can import them without pulling in the database layer. Same pattern as
 * `#lib/tournaments/kind.ts`.
 */

/**
 * A Member's Role on one Team. One per Member per Team.
 * - `owner` manages the Team; a Team always has at least one.
 * - `competitor` files their own decks and manages Team Folders.
 * - `viewer` reads.
 */
export const TEAM_ROLES = ['owner', 'competitor', 'viewer'] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

/**
 * Who can read the decks in a Team Folder.
 * - `everyone`: every Member, Viewers included.
 * - `competitors`: Owners and Competitors. A Viewer gets the same 404 as an outsider.
 */
export const FOLDER_AUDIENCES = ['everyone', 'competitors'] as const;
export type FolderAudience = (typeof FOLDER_AUDIENCES)[number];

/** How a Role is written to a person (`CONTEXT.md`), and what it lets them do, in one line. */
export const ROLE_LABEL: Record<TeamRole, string> = {
	owner: 'Owner',
	competitor: 'Competitor',
	viewer: 'Viewer'
};
export const ROLE_BLURB: Record<TeamRole, string> = {
	owner: 'Runs the team: invites and removes people, changes roles, manages every folder.',
	competitor: 'Files their own decks and manages team folders.',
	viewer: 'Reads what the team shares. Files nothing.'
};

/** Who a folder's decks are shown to, in the words a person picks it by. */
export const AUDIENCE_LABEL: Record<FolderAudience, string> = {
	everyone: 'Everyone on the team',
	competitors: 'Owners and Competitors'
};
