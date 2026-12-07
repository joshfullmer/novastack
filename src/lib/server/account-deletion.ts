import { APIError } from 'better-auth/api';
import { prepareAccountDeletion } from '#lib/server/db/teams.js';
import type { getDb } from '#lib/server/db/index.js';

/**
 * better-auth's `deleteUser.beforeDelete`: runs after the password has checked out and before anything is
 * deleted. Teams: the last Owner of a Team that has other people on it is stopped, with a message that
 * reaches the "Delete account" form (`attemptAuth` turns an `APIError` into its `message`); a Team the user
 * is alone on is deleted; anyone else just leaves. See `prepareAccountDeletion`.
 */
export const beforeAccountDelete =
	(db: ReturnType<typeof getDb>) =>
	async (deleting: { id: string }): Promise<void> => {
		const result = await prepareAccountDeletion(db, deleting.id);
		if (!result.ok) throw new APIError('BAD_REQUEST', { message: result.message });
	};
