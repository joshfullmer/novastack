import { describe, expect, it, vi } from 'vitest';

/** The sitemap is built at deploy time and lists static pages and cards. It must hold no user content. */
describe('/sitemap.xml', () => {
	it('lists no deck, folder or Team URL', async () => {
		vi.doMock('$app/env/private', () => ({ ORIGIN: 'https://example.test' }));
		const { GET } = await import('./+server.ts');
		const body = await GET().text();
		expect(body).toContain('<urlset');
		for (const path of ['/d/', '/decks', '/f/', '/l/', '/teams']) {
			expect(body).not.toContain(`https://example.test${path}`);
		}
	});
});
