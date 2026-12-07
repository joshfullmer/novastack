import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Teams, through the real pages and real form submissions. Every mutating action is clicked, not
 * posted: a query-only form action drops the page's query string, which `page.request.post` with a
 * hand-written URL cannot see (the project's own notes on SvelteKit forms).
 *
 * Each test registers its own accounts through the register form, so nothing depends on seeded data and
 * the same run is safe against a database that has `pnpm seed:teams` in it.
 */

const unique = () => `e2e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const PASSWORD = 'correct horse battery staple';

async function register(page: Page, username: string, from = '/auth/register') {
	await page.goto(from);
	await page.getByLabel('Username').fill(username);
	await page.getByLabel('Password').fill(PASSWORD);
	await page.getByLabel('Email').fill(`${username}@example.test`);
	await page.getByRole('button', { name: 'Register', exact: true }).click();
	// Registering signs in and lands on My Decks. Moving on before it does would abandon the request.
	await expect(page).toHaveURL(/\/decks/);
}

/**
 * Opens `/teams` and starts a team. Waits for the page to be quiet first: the name field is a controlled
 * input, so text typed before the page hydrates is reset by it, and a test is faster than a person.
 */
async function startTeam(page: Page, name: string) {
	await page.goto('/teams');
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Team name').fill(name);
	await page.getByRole('button', { name: 'Create team' }).click();
}

async function newPerson(browser: Browser) {
	const context = await browser.newContext();
	return { page: await context.newPage(), username: unique() };
}

test.describe('teams', () => {
	test('an Owner invites someone, who registers from the link, joins, and is then managed', async ({
		browser
	}) => {
		const owner = await newPerson(browser);
		await register(owner.page, owner.username);

		// Create a team.
		const teamName = `Crew ${owner.username}`;
		await startTeam(owner.page, teamName);
		await expect(owner.page).toHaveURL(/\/teams\/[a-z0-9]{10}$/);
		await expect(owner.page.getByRole('heading', { name: teamName, level: 1 })).toBeVisible();
		await owner.page.getByRole('link', { name: 'People' }).click();

		// Make a Viewer invite and read its link.
		await owner.page.getByLabel('Join as').selectOption('viewer');
		await owner.page.getByRole('button', { name: 'Create invite link' }).click();
		await expect(owner.page.getByText('Invite created')).toBeVisible();
		const link = await owner.page.getByLabel('Invite link').first().inputValue();
		expect(link).toMatch(/\/teams\/join\/[a-z0-9]{10}$/);

		// A stranger opens it signed out: sees the Team and the Role, then registers and lands back on it.
		const joiner = await newPerson(browser);
		await joiner.page.goto(link);
		await expect(joiner.page.getByRole('heading', { name: teamName })).toBeVisible();
		await expect(joiner.page.getByText(`run by ${owner.username}`)).toBeVisible();
		await joiner.page.getByRole('link', { name: 'Create account' }).click();
		await expect(joiner.page).toHaveURL(/\/auth\/register\?next=/);
		await joiner.page.getByLabel('Username').fill(joiner.username);
		await joiner.page.getByLabel('Password').fill(PASSWORD);
		await joiner.page.getByLabel('Email').fill(`${joiner.username}@example.test`);
		await joiner.page.getByRole('button', { name: 'Register', exact: true }).click();
		const joinPath = new URL(link).pathname;
		await expect(joiner.page).toHaveURL(new RegExp(`${joinPath}$`));
		await joiner.page.getByRole('button', { name: `Join ${teamName}` }).click();
		await expect(joiner.page).toHaveURL(/\/teams\/[a-z0-9]{10}$/);
		await joiner.page.getByRole('link', { name: 'People' }).click();

		// A Viewer sees the people running the team and themselves, with no controls.
		await expect(
			joiner.page.locator('#owners').getByText(owner.username, { exact: true })
		).toBeVisible();
		await expect(
			joiner.page.locator('#viewers').getByText(`${joiner.username} (you)`)
		).toBeVisible();
		await expect(joiner.page.getByRole('button', { name: 'Create invite link' })).toHaveCount(0);

		// The invite is spent: opening it again is a dead end.
		await owner.page.goto(joinPath);
		await expect(
			owner.page.getByRole('heading', { name: 'This invite isn’t valid' })
		).toBeVisible();

		// The Owner finds the new Viewer by search, makes them a Competitor, then removes them.
		const people = `${new URL(joiner.page.url()).pathname}`;
		await owner.page.goto(`${people}?q=${joiner.username}`);
		const viewers = owner.page.locator('#viewers');
		await expect(viewers.getByText(joiner.username, { exact: true })).toBeVisible();

		await owner.page.getByLabel(`Role of ${joiner.username}`).selectOption('competitor');
		await expect(owner.page.getByText('Role changed.')).toBeVisible();
		// The search survived the form: the same URL, and the Member is now under Competitors.
		await expect(owner.page).toHaveURL(new RegExp(`q=${joiner.username}`));
		await expect(
			owner.page.locator('#competitors').getByText(joiner.username, { exact: true })
		).toBeVisible();

		const row = owner.page.locator('#competitors li', { hasText: joiner.username });
		await row.locator('summary').click();
		await row.getByRole('button', { name: `Remove ${joiner.username}` }).click();
		await expect(owner.page.getByText('Removed.')).toBeVisible();
		await expect(
			owner.page.locator('#competitors').getByText(joiner.username, { exact: true })
		).toHaveCount(0);

		// They are out: the Team is a 404 to them now, the same as to anyone who was never on it.
		const response = await joiner.page.goto(people);
		expect(response?.status()).toBe(404);
	});

	test('the only Owner cannot leave, and deleting the team returns to the list', async ({
		browser
	}) => {
		const owner = await newPerson(browser);
		await register(owner.page, owner.username);
		await startTeam(owner.page, 'Doomed');
		await owner.page.getByRole('link', { name: 'Settings' }).click();

		await expect(owner.page.getByText('You’re the only Owner')).toBeVisible();
		await expect(owner.page.getByRole('button', { name: /^Leave/ })).toHaveCount(0);

		await owner.page.locator('#delete-team summary').click();
		await owner.page.getByRole('button', { name: 'Delete Doomed' }).click();
		await expect(owner.page).toHaveURL(/\/teams$/);
		await expect(owner.page.getByText('You aren’t on a team yet.')).toBeVisible();
	});

	test('a stranger gets a 404 for a team, and a dead invite says so', async ({ browser }) => {
		const owner = await newPerson(browser);
		await register(owner.page, owner.username);
		await startTeam(owner.page, 'Private');
		await expect(owner.page).toHaveURL(/\/teams\/[a-z0-9]{10}$/);
		const path = new URL(owner.page.url()).pathname;

		const stranger = await newPerson(browser);
		await register(stranger.page, stranger.username);
		expect((await stranger.page.goto(path))?.status()).toBe(404);
		expect((await stranger.page.goto('/teams/no-such-team/people'))?.status()).toBe(404);

		await stranger.page.goto('/teams/join/zzzzzzzzzz');
		await expect(stranger.page.getByText('This invite isn’t valid')).toBeVisible();
	});

	test('signed out, /teams sends you to sign in and brings you back', async ({ browser }) => {
		const person = await newPerson(browser);
		await register(person.page, person.username);
		await person.page.getByRole('button', { name: 'Sign out' }).first().click();

		await person.page.goto('/teams');
		await expect(person.page).toHaveURL(/\/auth\/login\?next=%2Fteams$/);
		await person.page.getByLabel('Email/username').fill(person.username);
		await person.page.getByLabel('Password').fill(PASSWORD);
		await person.page.getByRole('button', { name: 'Sign in', exact: true }).click();
		await expect(person.page).toHaveURL(/\/teams$/);
	});

	test('a Competitor files a deck, it turns Team-only, and an Owner decides who sees it', async ({
		browser
	}) => {
		const owner = await newPerson(browser);
		await register(owner.page, owner.username);

		// A deck to file: "+ New deck" makes an empty one and opens its editor.
		await owner.page.getByRole('button', { name: '+ New deck' }).click();
		await expect(owner.page).toHaveURL(/\/decks\/[0-9a-f-]+\/edit/);

		await startTeam(owner.page, 'Lists team');
		await expect(owner.page).toHaveURL(/\/teams\/[a-z0-9]{10}$/);
		const teamPath = new URL(owner.page.url()).pathname;
		await expect(owner.page.getByText('No folders yet.')).toBeVisible();

		// A folder only Owners and Competitors can see (the default).
		await owner.page.getByLabel('Name').fill('Tournament lists');
		await owner.page.getByRole('button', { name: 'Create folder' }).click();
		await expect(owner.page.getByText('Created “Tournament lists”.')).toBeVisible();
		const folder = owner.page.locator('section[data-folder]', { hasText: 'Tournament lists' });
		await expect(
			folder.getByText('Shown to owners and competitors', { exact: true })
		).toBeVisible();

		// File the deck: it is listed, and it is Team-only on My Decks and on its own page.
		await folder.getByLabel('Deck to file').selectOption({ label: 'New deck' });
		await folder.getByRole('button', { name: 'File deck' }).click();
		await expect(folder.getByRole('link', { name: 'New deck' })).toBeVisible();
		await expect(folder.getByRole('button', { name: 'Take out' })).toBeVisible();

		await owner.page.goto('/decks');
		await expect(owner.page.getByText('Team-only', { exact: true }).first()).toBeVisible();
		await owner.page.goto(teamPath);
		await folder.getByRole('link', { name: 'New deck' }).click();
		await expect(owner.page.getByRole('note')).toContainText('Team deck.');
		await expect(owner.page.getByRole('note')).toContainText('It isn’t public.');
		await expect(owner.page.locator('select[name=visibility]')).toHaveCount(0);
		const deckPath = new URL(owner.page.url()).pathname;

		// A Viewer joins: the folder is not theirs to read, and nor is the deck.
		await owner.page.goto(`${teamPath}/people`);
		await owner.page.getByLabel('Join as').selectOption('viewer');
		await owner.page.getByRole('button', { name: 'Create invite link' }).click();
		const link = await owner.page.getByLabel('Invite link').first().inputValue();
		const viewer = await newPerson(browser);
		await viewer.page.goto(link);
		await viewer.page.getByRole('link', { name: 'Create account' }).click();
		await viewer.page.getByLabel('Username').fill(viewer.username);
		await viewer.page.getByLabel('Password').fill(PASSWORD);
		await viewer.page.getByLabel('Email').fill(`${viewer.username}@example.test`);
		await viewer.page.getByRole('button', { name: 'Register', exact: true }).click();
		await viewer.page.getByRole('button', { name: /^Join/ }).click();
		await expect(viewer.page).toHaveURL(teamPath);
		await expect(viewer.page.getByText('No folders yet.')).toBeVisible();
		await expect(viewer.page.getByText('Tournament lists')).toHaveCount(0);
		expect((await viewer.page.goto(deckPath))?.status()).toBe(404);

		// The Owner widens the folder to everyone. It has a deck in it, which an Owner may do.
		await owner.page.goto(teamPath);
		await folder.getByText('Edit', { exact: true }).click();
		await folder.getByLabel('Shown to').selectOption('everyone');
		await expect(owner.page.getByText('Updated who sees that folder.')).toBeVisible();
		await expect(folder.getByText('Shown to everyone on the team', { exact: true })).toBeVisible();

		await viewer.page.goto(teamPath);
		await expect(viewer.page.getByRole('link', { name: 'New deck' })).toBeVisible();
		expect((await viewer.page.goto(deckPath))?.status()).toBe(200);
		await expect(viewer.page.getByRole('note')).toContainText('Team deck.');

		// The creator takes it back out: unfiled, and the visibility choice is theirs again.
		await owner.page.goto(teamPath);
		await folder.getByRole('button', { name: 'Take out' }).click();
		await expect(folder.getByText('Nothing filed here yet.')).toBeVisible();
		expect((await viewer.page.goto(deckPath))?.status()).toBe(403);
		await owner.page.goto(deckPath);
		await expect(owner.page.locator('select[name=visibility]')).toHaveCount(1);

		// An empty folder can be deleted, after asking.
		await owner.page.goto(teamPath);
		await folder.getByText('Edit', { exact: true }).click();
		await folder.locator('summary', { hasText: 'Delete folder' }).click();
		await folder.getByRole('button', { name: 'Delete Tournament lists' }).click();
		await expect(owner.page.getByText('No folders yet.')).toBeVisible();
	});

	test('the Tournaments tab says nobody has linked, then counts someone who has', async ({
		browser
	}) => {
		const owner = await newPerson(browser);
		await register(owner.page, owner.username);
		await startTeam(owner.page, 'Results crew');
		await expect(owner.page).toHaveURL(/\/teams\/[a-z0-9]{10}$/);
		const teamPath = new URL(owner.page.url()).pathname;

		await owner.page.getByRole('link', { name: 'Tournaments' }).click();
		await expect(owner.page).toHaveURL(`${teamPath}/tournaments`);
		await expect(
			owner.page.getByText('Nobody on this team has linked a Melee username')
		).toBeVisible();
		await expect(owner.page.getByText('0 of 1 have')).toBeVisible();
		await expect(owner.page.getByText('Viewers never appear')).toBeVisible();

		// Linking is on the Account page; coming back, the team counts them.
		await owner.page.goto('/account');
		await owner.page.waitForLoadState('networkidle');
		await owner.page
			.locator('#melee')
			.getByPlaceholder('Your Melee username')
			.fill(`Crew${unique()}`);
		await owner.page.locator('#melee').getByRole('button', { name: 'Link username' }).click();
		await expect(owner.page.locator('#melee').getByRole('listitem')).toHaveCount(1);

		await owner.page.goto(`${teamPath}/tournaments`);
		await expect(owner.page.getByText('1 of 1 have')).toBeVisible();
		await expect(owner.page.getByText('No results for')).toBeVisible();

		// An event nobody played is a page, not an error; one that does not exist is a 404.
		expect((await owner.page.goto(`${teamPath}/tournaments/not-a-number`))?.status()).toBe(404);
		expect((await owner.page.goto(`${teamPath}/tournaments/999999999`))?.status()).toBe(404);
	});
});
