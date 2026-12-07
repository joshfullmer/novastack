import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** The team's front door is its people, until Team Folders give it a Decks section to open on. */
export const load: PageServerLoad = (event) => redirect(302, `/teams/${event.params.code}/people`);
