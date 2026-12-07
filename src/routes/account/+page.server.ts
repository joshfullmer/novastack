import { fail, redirect } from '@sveltejs/kit';
import { OPERATOR_EMAIL } from '$app/env/private';
import { attemptAuth } from '#lib/server/attempt.js';
import { notifyDispute } from '#lib/server/dispute-mail.js';
import {
	claimMeleeLink,
	disputeMeleeLink,
	holderOf,
	listMeleeLinks,
	removeMeleeLink
} from '#lib/server/db/melee-links.js';
import { sendEmail } from '#lib/server/mail.js';
import { linkDiscord } from '#lib/server/social-sign-in.js';
import { cleanMeleeUsername } from '#lib/melee/links.js';
import type { Actions, PageServerLoad } from './$types';

// Overrides the root layout's `prerender = true` — this route reads request-scoped session
// state and can't be rendered at build time.
export const prerender = false;

export const load: PageServerLoad = async (event) => {
	if (!event.locals.user) return redirect(302, '/auth/login');

	const accounts = await event.locals.auth.api.listUserAccounts({
		headers: event.request.headers
	});

	return {
		user: event.locals.user,
		hasPassword: accounts.some((account) => account.providerId === 'credential'),
		discordAccountId: accounts.find((account) => account.providerId === 'discord')?.id ?? null,
		meleeLinks: await listMeleeLinks(event.locals.db, event.locals.user.id)
	};
};

export const actions: Actions = {
	updateUsername: async (event) => {
		const { auth } = event.locals;
		const formData = await event.request.formData();
		const username = formData.get('username')?.toString() ?? '';

		const failure = await attemptAuth(
			() =>
				auth.api.updateUser({
					headers: event.request.headers,
					body: { username, name: username }
				}),
			'username'
		);
		if (failure) return failure;

		return { success: true, section: 'username' };
	},
	changeEmail: async (event) => {
		const { auth } = event.locals;
		const formData = await event.request.formData();
		const password = formData.get('password')?.toString() ?? '';
		const newEmail = formData.get('newEmail')?.toString() ?? '';

		const passwordFailure = await attemptAuth(
			() => auth.api.verifyPassword({ headers: event.request.headers, body: { password } }),
			'email'
		);
		if (passwordFailure) return passwordFailure;

		const failure = await attemptAuth(
			() =>
				auth.api.changeEmail({
					headers: event.request.headers,
					body: { newEmail, callbackURL: '/account' }
				}),
			'email'
		);
		if (failure) return failure;

		return { success: true, section: 'email' };
	},
	deleteAccount: async (event) => {
		const { auth } = event.locals;
		const formData = await event.request.formData();
		const password = formData.get('password')?.toString() ?? '';

		// `deleteUser` verifies the password itself when one's supplied in the body — no
		// separate `verifyPassword` call needed, unlike `changeEmail`.
		const failure = await attemptAuth(
			() => auth.api.deleteUser({ headers: event.request.headers, body: { password } }),
			'delete'
		);
		if (failure) return failure;

		return redirect(303, '/');
	},
	setPassword: async (event) => {
		const { auth } = event.locals;
		const formData = await event.request.formData();
		const newPassword = formData.get('newPassword')?.toString() ?? '';

		const failure = await attemptAuth(
			() => auth.api.setPassword({ headers: event.request.headers, body: { newPassword } }),
			'password'
		);
		if (failure) return failure;

		return { success: true, section: 'password' };
	},
	/**
	 * Melee Links (`CONTEXT.md`, ticket 07): self-declared, so nothing here checks a name is the person's. A name
	 * someone else holds comes back with `taken`, which is what makes the page offer to dispute it.
	 */
	linkMelee: async (event) => {
		const user = event.locals.user;
		if (!user) return redirect(302, '/auth/login');
		const raw = (await event.request.formData()).get('username');
		const claimed = await claimMeleeLink(event.locals.db, user.id, raw);
		if (!claimed.ok) {
			return fail(400, {
				section: 'melee',
				message: claimed.message,
				taken: claimed.reason === 'taken' ? String(raw).trim() : null
			});
		}
		return {
			section: 'melee',
			success:
				claimed.events > 0
					? `Linked “${claimed.name}”. We hold ${claimed.events} ${claimed.events === 1 ? 'event' : 'events'} under that name.`
					: `Linked “${claimed.name}”. We don’t hold any events under that name yet, so check the spelling if you expected some.`
		};
	},
	unlinkMelee: async (event) => {
		const user = event.locals.user;
		if (!user) return redirect(302, '/auth/login');
		const raw = (await event.request.formData()).get('username');
		const removed = await removeMeleeLink(event.locals.db, user.id, raw);
		if (!removed.ok) return fail(400, { section: 'melee', message: removed.message, taken: null });
		return { section: 'melee', success: 'Unlinked. Anyone can link that name now.' };
	},
	disputeMelee: async (event) => {
		const user = event.locals.user;
		if (!user) return redirect(302, '/auth/login');
		const formData = await event.request.formData();
		const raw = formData.get('username');
		const note = formData.get('note');
		const disputed = await disputeMeleeLink(event.locals.db, user.id, raw, note);
		if (!disputed.ok)
			return fail(400, { section: 'melee', message: disputed.message, taken: null });

		if (!disputed.duplicate) {
			const name = cleanMeleeUsername(raw);
			const holder = name.ok ? await holderOf(event.locals.db, name.key) : null;
			// After the response, and never able to fail it: the report is already saved.
			event.platform?.ctx?.waitUntil(
				notifyDispute(
					OPERATOR_EMAIL,
					{
						username: disputed.name,
						reporter: user.username ?? user.name,
						holder,
						note: typeof note === 'string' && note.trim() ? note.trim() : null
					},
					sendEmail
				)
			);
		}
		return {
			section: 'melee',
			success: `Thanks. We’ll look at “${disputed.name}”. It stays with its current holder until then.`
		};
	},
	linkDiscord: (event) => linkDiscord(event.locals.auth, event.request.headers),
	unlinkDiscord: async (event) => {
		const { auth } = event.locals;
		const formData = await event.request.formData();
		const accountId = formData.get('accountId')?.toString() ?? '';

		// better-auth's own `unlinkAccount` already refuses to remove a user's last remaining
		// account ("You can't unlink your last account") — no separate guard needed here.
		const failure = await attemptAuth(
			() => auth.api.unlinkAccount({ headers: event.request.headers, body: { accountId } }),
			'linked'
		);
		if (failure) return failure;

		return { success: true, section: 'linked' };
	}
};
