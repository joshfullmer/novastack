import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** The bracket and podium are the event's own page now; a link made before that still lands there. */
export const load: PageServerLoad = ({ params }) => {
	redirect(301, `/meta/tournaments/${params.id}`);
};
