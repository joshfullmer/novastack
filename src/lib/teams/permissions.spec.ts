import { describe, expect, it } from 'vitest';
import { FOLDER_AUDIENCES, TEAM_ROLES, type TeamRole } from './roles.js';
import {
	can,
	canDeleteFolder,
	canFileDeck,
	canReadFolder,
	canSetAudience,
	deckReadAccess,
	effectiveVisibility,
	PERMISSIONS,
	type TeamAction
} from './permissions.js';

/** The table in ticket 01, written out so a change to `PERMISSIONS` has to change a test too. */
const TABLE: Record<TeamAction, [owner: boolean, competitor: boolean, viewer: boolean]> = {
	view: [true, true, true],
	'file-deck': [true, true, false],
	'unfile-deck': [true, true, true],
	'create-folder': [true, true, false],
	'rename-folder': [true, true, false],
	'delete-empty-folder': [true, true, false],
	'set-audience-empty-folder': [true, true, false],
	'delete-folder-with-decks': [true, false, false],
	'set-audience-folder-with-decks': [true, false, false],
	'see-full-roster': [true, true, false],
	'manage-invites': [true, false, false],
	'change-role': [true, false, false],
	'remove-member': [true, false, false],
	'rename-team': [true, false, false],
	'delete-team': [true, false, false],
	leave: [true, true, true]
};

describe('can', () => {
	for (const [action, [owner, competitor, viewer]] of Object.entries(TABLE) as [
		TeamAction,
		[boolean, boolean, boolean]
	][]) {
		it(`${action}: owner ${owner}, competitor ${competitor}, viewer ${viewer}`, () => {
			expect(can('owner', action)).toBe(owner);
			expect(can('competitor', action)).toBe(competitor);
			expect(can('viewer', action)).toBe(viewer);
		});
	}

	it('covers every action the module defines, and none that the table does not', () => {
		expect(Object.keys(PERMISSIONS).sort()).toEqual(Object.keys(TABLE).sort());
	});

	it('refuses everything to a non-member, `view` included', () => {
		for (const action of Object.keys(TABLE) as TeamAction[]) {
			expect(can(null, action)).toBe(false);
			expect(can(undefined, action)).toBe(false);
		}
	});

	it('refuses everything to a Role it does not know', () => {
		for (const action of Object.keys(TABLE) as TeamAction[]) {
			expect(can('admin' as TeamRole, action)).toBe(false);
		}
	});
});

describe('canFileDeck', () => {
	it('lets a creator who is an Owner or Competitor file in, and anyone they are take out', () => {
		expect(canFileDeck('owner', { isCreator: true, into: 'team-folder' })).toBe(true);
		expect(canFileDeck('competitor', { isCreator: true, into: 'team-folder' })).toBe(true);
		expect(canFileDeck('viewer', { isCreator: true, into: 'team-folder' })).toBe(false);
	});

	it('lets a creator take their own deck out whatever Role they have been given since', () => {
		for (const role of TEAM_ROLES) {
			expect(canFileDeck(role, { isCreator: true, into: 'out' })).toBe(true);
		}
	});

	it('lets nobody file or unfile a deck they did not create, an Owner included', () => {
		for (const role of TEAM_ROLES) {
			expect(canFileDeck(role, { isCreator: false, into: 'team-folder' })).toBe(false);
			expect(canFileDeck(role, { isCreator: false, into: 'out' })).toBe(false);
		}
	});

	it('lets a non-member take their own deck out, so a removed Member is never stranded', () => {
		expect(canFileDeck(null, { isCreator: true, into: 'out' })).toBe(true);
		expect(canFileDeck(null, { isCreator: true, into: 'team-folder' })).toBe(false);
	});
});

describe('folder rules that depend on whether it has decks', () => {
	it('lets a Competitor delete an empty folder but not one with decks; an Owner either', () => {
		expect(canDeleteFolder('competitor', 0)).toBe(true);
		expect(canDeleteFolder('competitor', 1)).toBe(false);
		expect(canDeleteFolder('owner', 0)).toBe(true);
		expect(canDeleteFolder('owner', 7)).toBe(true);
		expect(canDeleteFolder('viewer', 0)).toBe(false);
		expect(canDeleteFolder(null, 0)).toBe(false);
	});

	it('puts changing the audience on the same footing', () => {
		expect(canSetAudience('competitor', 0)).toBe(true);
		expect(canSetAudience('competitor', 2)).toBe(false);
		expect(canSetAudience('owner', 2)).toBe(true);
		expect(canSetAudience('viewer', 0)).toBe(false);
	});
});

describe('canReadFolder', () => {
	it('shows an `everyone` folder to every Member and no outsider', () => {
		for (const role of TEAM_ROLES) expect(canReadFolder(role, 'everyone')).toBe(true);
		expect(canReadFolder(null, 'everyone')).toBe(false);
	});

	it('hides a `competitors` folder from a Viewer as it does from an outsider', () => {
		expect(canReadFolder('owner', 'competitors')).toBe(true);
		expect(canReadFolder('competitor', 'competitors')).toBe(true);
		expect(canReadFolder('viewer', 'competitors')).toBe(false);
		expect(canReadFolder(null, 'competitors')).toBe(false);
	});

	it('knows both audiences', () => {
		expect([...FOLDER_AUDIENCES]).toEqual(['everyone', 'competitors']);
	});
});

describe('effectiveVisibility', () => {
	it('is `team` for a filed deck whatever its own setting, and its own setting otherwise', () => {
		expect(effectiveVisibility({ visibility: 'public', teamFolderId: 'tf1' })).toBe('team');
		expect(effectiveVisibility({ visibility: 'private', teamFolderId: 'tf1' })).toBe('team');
		expect(effectiveVisibility({ visibility: 'public', teamFolderId: null })).toBe('public');
		expect(effectiveVisibility({ visibility: 'unlisted' })).toBe('unlisted');
	});
});

describe('deckReadAccess', () => {
	const deck = (visibility: 'public' | 'unlisted' | 'private') => ({ ownerId: 'ana', visibility });
	const filed = (audience: 'everyone' | 'competitors', role: TeamRole | null) => ({
		audience,
		role
	});

	describe('a deck that is not in a Team Folder: the rule that was there before', () => {
		it('shows a public or unlisted deck to anyone, signed in or not', () => {
			for (const visibility of ['public', 'unlisted'] as const) {
				expect(deckReadAccess(deck(visibility), null, null)).toEqual({ ok: true });
				expect(deckReadAccess(deck(visibility), 'bo', null)).toEqual({ ok: true });
			}
		});

		it('keeps a private deck to its creator, and says 403 to anyone else', () => {
			expect(deckReadAccess(deck('private'), 'ana', null)).toEqual({ ok: true });
			expect(deckReadAccess(deck('private'), 'bo', null)).toEqual({ ok: false, status: 403 });
			expect(deckReadAccess(deck('private'), null, null)).toEqual({ ok: false, status: 403 });
		});
	});

	describe('a deck in a Team Folder', () => {
		it('is open to its creator, and to a Member the audience admits', () => {
			expect(deckReadAccess(deck('public'), 'ana', filed('competitors', null))).toEqual({
				ok: true
			});
			expect(deckReadAccess(deck('private'), 'bo', filed('everyone', 'viewer'))).toEqual({
				ok: true
			});
			expect(deckReadAccess(deck('private'), 'bo', filed('competitors', 'competitor'))).toEqual({
				ok: true
			});
			expect(deckReadAccess(deck('private'), 'bo', filed('competitors', 'owner'))).toEqual({
				ok: true
			});
		});

		it('is a 404 to a Viewer of an Owners-and-Competitors folder', () => {
			expect(deckReadAccess(deck('public'), 'bo', filed('competitors', 'viewer'))).toEqual({
				ok: false,
				status: 404
			});
		});

		it('is a 404, never a 403, to an outsider and to a signed-out visitor', () => {
			for (const audience of FOLDER_AUDIENCES) {
				expect(deckReadAccess(deck('public'), 'cy', filed(audience, null))).toEqual({
					ok: false,
					status: 404
				});
				expect(deckReadAccess(deck('public'), null, filed(audience, null))).toEqual({
					ok: false,
					status: 404
				});
			}
		});

		it('ignores the deck’s own visibility, so a public deck in a Team Folder is not public', () => {
			for (const visibility of ['public', 'unlisted', 'private'] as const) {
				expect(deckReadAccess(deck(visibility), 'cy', filed('everyone', null))).toEqual({
					ok: false,
					status: 404
				});
			}
		});
	});
});
