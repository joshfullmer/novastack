/**
 * Where to send someone once they have signed in: a path on this site, or nothing.
 *
 * A link that needs an account (a Team Invite) sends the visitor to sign in with `?next=<that link>`, and
 * every way of finishing sign-in (password, registering, Discord, picking a username) goes back to it. The
 * value comes from a query string or a form field, so anyone can put anything there: this accepts only
 * what resolves to the same origin, which is what stops `?next=//evil.example` from being a redirect off
 * the site. Parsing with `URL` rather than checking a prefix is what catches `/\evil.example`, which
 * browsers read as `//evil.example`.
 */
const HOME = 'https://return-to.invalid';

export function safeReturnTo(raw: unknown): string | null {
	if (typeof raw !== 'string' || !raw.startsWith('/')) return null;
	let url: URL;
	try {
		url = new URL(raw, HOME);
	} catch {
		return null;
	}
	if (url.origin !== HOME) return null;
	return `${url.pathname}${url.search}`;
}

/** `/auth/login`, carrying where to go afterwards. `next` is checked, so a bad one is simply dropped. */
export function signInHref(
	next: string | null,
	page: '/auth/login' | '/auth/register' = '/auth/login'
) {
	const safe = safeReturnTo(next);
	return safe ? `${page}?next=${encodeURIComponent(safe)}` : page;
}
