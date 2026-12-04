import { expect, test, type Page } from '@playwright/test';

/**
 * **The mock ban.** Every surface that reacts to Night City's Most Wanted, exercised against a
 * populated list — which does not exist in production until WeirdCo lists a card.
 *
 * Runs only in the `mock-ban` Playwright project, against a dev server started with
 * `--mode mock-ban` (`vite.config.ts` swaps `most-wanted-list.ts` for `most-wanted-list.mock.ts`;
 * `playwright.config.ts` starts it). The scenario, one card per situation:
 *
 * - `take-control`                          banned, 3 ★
 * - `the-heist`                             banned, 2 ★
 * - `johnny-silverhand-rocking-renegade`    a Legend, banned, 1 ★
 * - `sandevistan`                           banned at 2 ★, cooled to 1 ★
 * - `safety-override`                       banned, then lifted — legal again
 * - `kiroshi-optics`                        announced, takes effect in 14 days
 * - `detonate`                              not on the list at all (the control)
 *
 * The shipped, empty state is `banlist.spec.ts`'s job, against the real build.
 */

const live = async (page: Page, path: string) => {
	await page.goto(path);
	await page.waitForLoadState('networkidle');
};

test.describe('the Ban List page', () => {
	test.beforeEach(async ({ page }) => live(page, '/banlist'));

	test('groups banned cards by Heat, hottest first', async ({ page }) => {
		const heats = page.locator('[data-testid^="banlist-heat-"]');
		await expect(heats).toHaveCount(3);
		await expect(heats.nth(0)).toHaveAttribute('data-testid', 'banlist-heat-3');
		await expect(heats.nth(1)).toHaveAttribute('data-testid', 'banlist-heat-2');
		await expect(heats.nth(2)).toHaveAttribute('data-testid', 'banlist-heat-1');

		const slugs = (heat: number) =>
			page.locator(`[data-testid="banlist-heat-${heat}"] [data-testid="banlist-card"]`);
		await expect(slugs(3)).toHaveAttribute('data-slug', 'take-control');
		await expect(slugs(2)).toHaveAttribute('data-slug', 'the-heist');
		// The cooled card sits at its *current* Heat, not the one it was banned at.
		await expect(slugs(1)).toHaveCount(2);
		await expect(
			page.locator('[data-testid="banlist-heat-1"] [data-slug="sandevistan"]')
		).toBeVisible();
		await expect(
			page.locator('[data-testid="banlist-heat-2"] [data-slug="sandevistan"]')
		).toHaveCount(0);
	});

	test('lists an announced ban apart from the banned, and a lifted card nowhere', async ({
		page
	}) => {
		const incoming = page.getByTestId('banlist-incoming');
		await expect(incoming.locator('[data-slug="kiroshi-optics"]')).toBeVisible();
		await expect(incoming).toContainText('Banned from');

		// Neither an announced ban nor a lifted card is among the banned.
		for (const slug of ['kiroshi-optics', 'safety-override']) {
			await expect(
				page.locator(`[data-testid^="banlist-heat-"] [data-slug="${slug}"]`)
			).toHaveCount(0);
		}
		await expect(page.locator('[data-slug="safety-override"]')).toHaveCount(0);
		await expect(page.getByTestId('banlist-empty')).toHaveCount(0);
	});

	test('says what banned means, what each Heat means, and links to WeirdCo’s post', async ({
		page
	}) => {
		await expect(page.getByRole('heading', { name: 'Ban List', level: 1 })).toBeVisible();
		await expect(
			page.getByText('sanctioned Organized Play', { exact: false }).first()
		).toBeVisible();
		await expect(page.getByText('Very little confidence it will ever return')).toBeVisible();
		await expect(page.getByRole('link', { name: /how it works/i })).toHaveAttribute(
			'href',
			'https://cyberpunktcg.com/blog/legality-philosophy'
		);
	});

	test('shows the date and the reason on each card, and links through to its page', async ({
		page
	}) => {
		const tile = page.locator('[data-slug="take-control"]');
		await expect(tile).toContainText('Banned');
		await expect(tile).toContainText('Mock ban: warps every metagame');
		await expect(tile.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);

		await tile.getByRole('link').click();
		await expect(page).toHaveURL(/\/cards\/take-control$/);
	});

	test('is reachable from the Rules menu', async ({ page }) => {
		await page.getByRole('navigation').getByRole('link', { name: 'Rules' }).first().hover();
		await page.getByRole('link', { name: 'Ban List' }).first().click();
		await expect(page).toHaveURL(/\/banlist$/);
	});
});

test.describe('a card page', () => {
	const notice = (page: Page) => page.getByRole('region', { name: 'Ban status' });

	test('says banned, at what Heat, since when, and why', async ({ page }) => {
		await live(page, '/cards/take-control');
		const banned = notice(page);
		await expect(banned).toHaveAttribute('data-testid', 'most-wanted-banned');
		await expect(banned).toContainText('Banned');
		await expect(banned.getByRole('img', { name: '3 stars' })).toBeVisible();
		await expect(banned).toContainText('On Night City’s Most Wanted since'.replace('’', "'"));
		await expect(banned.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);
		await expect(banned).toContainText('Mock ban: warps every metagame');
		await expect(banned).toContainText('Very little confidence');
		await expect(banned.getByRole('link', { name: 'The Ban List' })).toHaveAttribute(
			'href',
			'/banlist'
		);
		await expect(banned.getByRole('link', { name: 'How bans work' })).toHaveAttribute(
			'href',
			'https://cyberpunktcg.com/blog/legality-philosophy'
		);
	});

	test('shows a banned Legend the same way', async ({ page }) => {
		await live(page, '/cards/johnny-silverhand-rocking-renegade');
		await expect(notice(page).getByRole('img', { name: '1 star' })).toBeVisible();
	});

	test('shows the current Heat of a card that has cooled, not the one it was banned at', async ({
		page
	}) => {
		await live(page, '/cards/sandevistan');
		await expect(notice(page).getByRole('img', { name: '1 star' })).toBeVisible();
		await expect(notice(page).getByRole('img', { name: '2 stars' })).toHaveCount(0);
	});

	test('warns, with the date, about a ban that has been announced but not taken effect', async ({
		page
	}) => {
		await live(page, '/cards/kiroshi-optics');
		const soon = notice(page);
		await expect(soon).toHaveAttribute('data-testid', 'most-wanted-incoming');
		await expect(soon).toContainText('Banned soon');
		await expect(soon).toContainText('Legal until then');
		await expect(soon.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);
	});

	test('says a lifted card is legal again', async ({ page }) => {
		await live(page, '/cards/safety-override');
		await expect(notice(page)).toHaveAttribute('data-testid', 'most-wanted-lifted');
		await expect(notice(page)).toContainText('Legal again');
	});

	test('shows nothing on a card the list has never held', async ({ page }) => {
		await live(page, '/cards/detonate');
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(notice(page)).toHaveCount(0);
	});
});

test.describe('searching', () => {
	const tile = (page: Page, slug: string) => page.locator(`ul li a[href="/cards/${slug}"]`);

	test('`legal:true` leaves out a banned card and `legal:false` finds it', async ({ page }) => {
		await live(page, '/cards?q=legal:true type:program');
		// The positive control first: an empty result would also "not contain" the banned card.
		await expect(tile(page, 'detonate')).toBeVisible();
		await expect(tile(page, 'take-control')).toHaveCount(0);

		await live(page, '/cards?q=legal:false type:program');
		await expect(tile(page, 'take-control')).toBeVisible();
		await expect(tile(page, 'detonate')).toHaveCount(0);
	});

	test('`banned:t` finds the banned cards and nothing else, in any spelling', async ({ page }) => {
		for (const spelling of ['banned:true', 'banned:t', 'banned:1']) {
			await live(page, `/cards?q=${spelling}`);
			await expect(tile(page, 'take-control')).toBeVisible();
			await expect(tile(page, 'johnny-silverhand-rocking-renegade')).toBeVisible();
			// Announced, lifted and never-listed cards are not banned.
			for (const slug of ['kiroshi-optics', 'safety-override', 'detonate'])
				await expect(tile(page, slug)).toHaveCount(0);
		}

		await live(page, '/cards?q=banned:f type:program');
		await expect(tile(page, 'detonate')).toBeVisible();
		await expect(tile(page, 'take-control')).toHaveCount(0);
	});

	test('a lifted card is `legal:true` again, and an announced one still is', async ({ page }) => {
		await live(page, '/cards?q=legal:true');
		await expect(tile(page, 'safety-override')).toBeVisible();
		await expect(tile(page, 'kiroshi-optics')).toBeVisible();
	});
});

test.describe('the deck editor', () => {
	/** One Legend per color, so the pool isn't narrowed by RAM and a banned card is only hidden by
	 * its ban. A draft holding a banned Legend, a banned Program, a banned sideboard card, a card whose ban is
	 * announced, and a clean control — seeded straight into the signed-out draft's storage. */
	const draft = {
		name: 'Mock ban',
		payload: {
			legends: [
				{ cardSlug: 'hanako-arasaka-daughter-of-the-emperor' },
				{ cardSlug: 'johnny-silverhand-rocking-renegade' },
				{ cardSlug: 'dum-dum-maelstrom-triggerman' }
			],
			entries: [
				{ cardSlug: 'take-control', quantity: 3 },
				{ cardSlug: 'kiroshi-optics', quantity: 2 },
				{ cardSlug: 'detonate', quantity: 3 }
			],
			sideboard: [{ cardSlug: 'the-heist', quantity: 1 }]
		},
		bookmarks: [],
		guide: ''
	};

	test.beforeEach(async ({ page }) => {
		await page.addInitScript((value) => {
			if (localStorage.getItem('novastack:deck-draft:v1') === null)
				localStorage.setItem('novastack:deck-draft:v1', JSON.stringify(value));
		}, draft);
		await live(page, '/decks/new');
	});

	test('flags every banned card in the deck, sideboard and Legends included, without blocking', async ({
		page
	}) => {
		const banner = page.getByText("on Night City's Most Wanted list", { exact: false });
		await expect(banner).toBeVisible();
		for (const name of [
			'Take Control (★★★)',
			'The Heist (★★)',
			'Johnny Silverhand: Rocking Renegade (★)'
		]) {
			await expect(banner).toContainText(name);
		}
		// The clean card and the announced-only card are not "banned" yet.
		await expect(banner).not.toContainText('Detonate');
		await expect(banner).not.toContainText('Kiroshi Optics');
	});

	test('warns, dated, about the ban that has been announced', async ({ page }) => {
		await expect(
			page.getByText(
				/Kiroshi Optics joins Night City's Most Wanted \(★★\) on [A-Z][a-z]+ \d+, \d{4}\./
			)
		).toBeVisible();
	});

	test('hides banned cards from the pool under "Legal", and shows them again without it', async ({
		page
	}) => {
		// `searchbox`, not the placeholder: the header's own search box shares its opening words, and
		// role queries skip the editor's hidden second layout.
		const search = page.getByRole('searchbox', { name: /^Search cards/ });

		// The control first: a legal card renders, so an empty pool isn't why the banned one is absent.
		await search.fill('detonate');
		await expect(page.getByRole('button', { name: 'Bookmark Detonate' })).toBeVisible();

		await search.fill('take control');
		await expect(page.getByRole('button', { name: 'Bookmark Take Control' })).toHaveCount(0);

		await page.getByRole('button', { name: 'Legal', exact: true }).click();
		await expect(page.getByRole('button', { name: 'Bookmark Take Control' })).toBeVisible();
	});
});
