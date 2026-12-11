import { isRedirect } from '@sveltejs/kit';
import { describe, expect, it } from 'vitest';
import { RENAMED_SET_IDS, findSetIdentifier } from '#lib/cards/sets.js';
import { load } from './+page.server.ts';

const run = (id: string) =>
	(load as (event: unknown) => unknown)({ params: { id }, setHeaders: () => {} });

describe('a set page under an id that was corrected', () => {
	it('redirects permanently to the current id', () => {
		try {
			run('MS02-BBR');
			expect.unreachable('should have redirected');
		} catch (thrown) {
			expect(isRedirect(thrown)).toBe(true);
			expect(thrown).toMatchObject({ status: 301, location: '/sets/MS02-BUR' });
		}
	});

	it('only ever points at a set that exists, and an ordinary id is not redirected', () => {
		for (const current of Object.values(RENAMED_SET_IDS)) {
			expect(findSetIdentifier(current)).toBeDefined();
		}
		expect(() => run('MS01-WNC')).not.toThrow();
	});
});
