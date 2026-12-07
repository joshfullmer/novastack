/**
 * A small Teams world for tests (`test-db.ts`): one Team, one reader of each kind, a folder of each
 * audience, and a deck in every state the read rule has to tell apart. Direct INSERTs, not the write
 * path, so a read test does not depend on code it is not testing. Only for tests.
 */
import type { DatabaseSync } from 'node:sqlite';

export const WORLD = {
	/** Creates the decks. A Competitor on the Team. */
	ana: 'ana',
	/** A Competitor. */
	bo: 'bo',
	/** A Viewer. */
	vi: 'vi',
	/** An Owner. */
	ow: 'ow',
	/** Not on the Team at all. */
	cy: 'cy',
	team: 't1',
	/** `audience = everyone`. */
	openFolder: 'tf-open',
	/** `audience = competitors`. */
	closedFolder: 'tf-closed',
	/** Stored `public`, filed in the `everyone` folder. */
	filedPublic: { id: 'd-filed-public', code: 'a000000001' },
	/** Stored `private`, filed in the `competitors` folder. */
	filedClosed: { id: 'd-filed-closed', code: 'a000000002' },
	/** Stored `public`, not filed. */
	plainPublic: { id: 'd-plain-public', code: 'a000000003' },
	/** Stored `private`, not filed. */
	plainPrivate: { id: 'd-plain-private', code: 'a000000004' }
} as const;

export function seedTeamWorld(sqlite: DatabaseSync) {
	sqlite.exec(`
		INSERT INTO user (id, name, email) VALUES
			('ana', 'Ana', 'ana@example.test'), ('bo', 'Bo', 'bo@example.test'),
			('vi', 'Vi', 'vi@example.test'), ('ow', 'Ow', 'ow@example.test'), ('cy', 'Cy', 'cy@example.test');
		INSERT INTO teams (id, code, name) VALUES ('t1', 'k7m2qx9v4t', 'Night Shift');
		INSERT INTO team_members (team_id, user_id, role) VALUES
			('t1', 'ow', 'owner'), ('t1', 'ana', 'competitor'), ('t1', 'bo', 'competitor'), ('t1', 'vi', 'viewer');
		INSERT INTO team_folders (id, team_id, name, created_by, audience) VALUES
			('tf-open', 't1', 'Open', 'ow', 'everyone'), ('tf-closed', 't1', 'Closed', 'ow', 'competitors');
		INSERT INTO decks (id, owner_id, name, visibility, share_code, team_folder_id) VALUES
			('d-filed-public', 'ana', 'Filed public', 'public', 'a000000001', 'tf-open'),
			('d-filed-closed', 'ana', 'Filed closed', 'private', 'a000000002', 'tf-closed'),
			('d-plain-public', 'ana', 'Plain public', 'public', 'a000000003', NULL),
			('d-plain-private', 'ana', 'Plain private', 'private', 'a000000004', NULL);
		INSERT INTO deck_versions (id, deck_id, entries, legends) VALUES
			('v1', 'd-filed-public', '[]', '[]'), ('v2', 'd-filed-closed', '[]', '[]'),
			('v3', 'd-plain-public', '[]', '[]'), ('v4', 'd-plain-private', '[]', '[]');
	`);
}
