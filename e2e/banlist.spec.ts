import { expect, test } from '@playwright/test';

/**
 * The Ban List as it ships: **no card is listed**, so nothing on the site may behave as if one is.
 * The populated case is `most-wanted.spec.ts`, against the mock ban.
 */
test.describe('with an empty list (as shipped)', () => {
	test('the page says so, and still explains the list', async ({ page }) => {
		await page.goto('/banlist');
		await expect(page.getByRole('heading', { name: 'Ban List', level: 1 })).toBeVisible();
		await expect(page.getByTestId('banlist-empty')).toBeVisible();
		await expect(page.getByTestId('banlist-card')).toHaveCount(0);
		await expect(page.getByText('Very little confidence it will ever return')).toBeVisible();
		await expect(page.getByRole('link', { name: /how it works/i })).toHaveAttribute(
			'href',
			'https://cyberpunktcg.com/blog/legality-philosophy'
		);
	});

	test('a card page carries no ban notice', async ({ page }) => {
		await page.goto('/cards/take-control');
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(page.getByRole('region', { name: 'Ban status' })).toHaveCount(0);
	});

	test('is in the sitemap and the Rules menu', async ({ page, request }) => {
		const sitemap = await (await request.get('/sitemap.xml')).text();
		expect(sitemap).toContain('/banlist</loc>');

		await page.goto('/faq');
		// The menu opens on hover; until then its links are `visibility: hidden`, and so is its role.
		await page.getByRole('navigation').getByRole('link', { name: 'Rules' }).first().hover();
		await expect(page.getByRole('link', { name: 'Ban List' })).toHaveAttribute('href', '/banlist');
	});
});
