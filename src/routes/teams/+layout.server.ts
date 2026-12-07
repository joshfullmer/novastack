import type { LayoutServerLoad } from './$types';

// Everything under here is read per person. Overrides the root layout's `prerender = true`.
export const prerender = false;

/**
 * So Nav shows accurate sign-in state, and so no Team data is ever cached for anyone else: a Team page
 * lists people and what they filed, and an Invite page is a capability, and neither belongs in an edge
 * cache or a shared one (`docs/wayfinder/teams/tickets/04-*`).
 */
export const load: LayoutServerLoad = (event) => {
	event.setHeaders({ 'cache-control': 'private, no-store' });
	return { user: event.locals.user };
};
