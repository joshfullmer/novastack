import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Melee Links on the Account page, through the real forms (`docs/wayfinder/teams/tickets/14-*`). Names are unique
 * per run so the test is safe against a database that already holds links.
 */

const unique = () => `e2e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const PASSWORD = 'correct horse battery staple';

async function person(browser: Browser) {
	const context = await browser.newContext();
	const page = await context.newPage();
	const username = unique();
	await page.goto('/auth/register');
	await page.getByLabel('Username').fill(username);
	await page.getByLabel('Password').fill(PASSWORD);
	await page.getByLabel('Email').fill(`${username}@example.test`);
	await page.getByRole('button', { name: 'Register', exact: true }).click();
	await expect(page).toHaveURL(/\/decks/);
	return { page, username };
}

/** The Melee panel, once the page is interactive: a test types faster than the page hydrates. */
async function openAccount(page: Page) {
	await page.goto('/account');
	await page.waitForLoadState('networkidle');
	return page.locator('#melee');
}

test.describe('melee links', () => {
	test('links names, keeps a renamed one beside the old, and lets go', async ({ browser }) => {
		const ana = await person(browser);
		const panel = await openAccount(ana.page);
		const old = `Old${unique()}`;
		const renamed = `New${unique()}`;

		await panel.getByPlaceholder('Your Melee username').fill(old);
		await panel.getByRole('button', { name: 'Link username' }).click();
		await expect(panel.getByRole('status')).toContainText(`Linked “${old}”`);
		await expect(panel.getByRole('status')).toContainText('check the spelling');

		await panel.getByPlaceholder('Your Melee username').fill(renamed);
		await panel.getByRole('button', { name: 'Link username' }).click();
		await expect(panel.getByRole('listitem')).toHaveCount(2);

		await panel.getByRole('button', { name: `Unlink ${old}` }).click();
		await expect(panel.getByRole('listitem')).toHaveCount(1);
		await expect(panel.getByText(renamed)).toBeVisible();
	});

	test('a name someone holds is refused, can be disputed, and is free again once let go', async ({
		browser
	}) => {
		const ana = await person(browser);
		const bo = await person(browser);
		const name = `Held${unique()}`;

		const anaPanel = await openAccount(ana.page);
		await anaPanel.getByPlaceholder('Your Melee username').fill(name);
		await anaPanel.getByRole('button', { name: 'Link username' }).click();
		await expect(anaPanel.getByRole('listitem')).toHaveCount(1);

		// Same name, different case: first claim wins, and the page offers a dispute.
		const boPanel = await openAccount(bo.page);
		await boPanel.getByPlaceholder('Your Melee username').fill(name.toUpperCase());
		await boPanel.getByRole('button', { name: 'Link username' }).click();
		await expect(boPanel.getByRole('alert')).toContainText('Someone has already linked');
		await boPanel.getByPlaceholder(/I renamed from this/).fill('That is my old name');
		await boPanel.getByRole('button', { name: 'Dispute this' }).click();
		await expect(boPanel.getByRole('status')).toContainText('We’ll look at');
		await expect(boPanel.getByRole('listitem')).toHaveCount(0);

		// The holder sees it marked, and still holds it.
		await ana.page.reload();
		await expect(ana.page.locator('#melee').getByText('disputed')).toBeVisible();

		// Letting go frees it.
		await ana.page
			.locator('#melee')
			.getByRole('button', { name: `Unlink ${name}` })
			.click();
		await expect(ana.page.locator('#melee').getByRole('listitem')).toHaveCount(0);
		await bo.page.reload();
		await bo.page.waitForLoadState('networkidle');
		await bo.page.locator('#melee').getByPlaceholder('Your Melee username').fill(name);
		await bo.page.locator('#melee').getByRole('button', { name: 'Link username' }).click();
		await expect(bo.page.locator('#melee').getByRole('listitem')).toHaveCount(1);
	});
});
