import { requireMember } from './member.server.js';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async (event) => {
	const { team } = await requireMember(event);
	return { team };
};
