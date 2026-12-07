import { redirect } from '@sveltejs/kit';
import { signInHref } from '#lib/return-to.js';

/**
 * The signed-in user, or a redirect to sign in that **comes back here afterwards** (`#lib/return-to.ts`).
 *
 * `back` is for a form action: its own URL is `…?/action`, which is not somewhere to return to, so the
 * action says which page it belongs to.
 */
export function requireUser(event: { locals: App.Locals; url: URL }, back?: string) {
	const { user } = event.locals;
	if (!user) redirect(302, signInHref(back ?? `${event.url.pathname}${event.url.search}`));
	return user;
}
