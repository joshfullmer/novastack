/**
 * `CollectionRaiseBar` in a real browser, with real clicks — the confirm step is the whole point of
 * the component, so what is on screen *before* anything is written is what is under test.
 */
import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import CollectionRaiseBar from './CollectionRaiseBar.svelte';

const counts: Record<string, number> = { b: 1, c: 3, d: 6 };
const ownedOf = (id: string) => counts[id] ?? 0;
const ids = ['a', 'b', 'c', 'd'];

function setup() {
	const onApply = vi.fn();
	render(CollectionRaiseBar, { printingIds: ids, ownedOf, onApply });
	return onApply;
}

describe('CollectionRaiseBar', () => {
	it('is one pill until asked, and writes nothing on opening', async () => {
		const onApply = setup();

		await expect.element(page.getByRole('button', { name: 'Raise shown to…' })).toBeVisible();
		await page.getByRole('button', { name: 'Raise shown to…' }).click();

		await expect
			.element(
				page.getByText('Raise every printing shown to 3 copies. Affects 2 printings', {
					exact: false
				})
			)
			.toBeVisible();
		expect(onApply).not.toHaveBeenCalled();
	});

	it('states the effect in words and updates it as the number changes', async () => {
		setup();
		await page.getByRole('button', { name: 'Raise shown to…' }).click();

		await expect
			.element(
				page.getByText(
					'Raise every printing shown to 3 copies. Affects 2 printings (2 already have 3 or more).'
				)
			)
			.toBeVisible();

		await page.getByRole('spinbutton').fill('7');
		await expect
			.element(page.getByText('Raise every printing shown to 7 copies. Affects 4 printings.'))
			.toBeVisible();
	});

	it('applies the raise-only plan on confirm, then collapses', async () => {
		const onApply = setup();
		await page.getByRole('button', { name: 'Raise shown to…' }).click();
		await page.getByRole('button', { name: 'Raise 2 printings' }).click();

		expect(onApply).toHaveBeenCalledTimes(1);
		expect([...onApply.mock.calls[0][0]]).toEqual([
			['a', 3],
			['b', 3]
		]);
		await expect.element(page.getByRole('button', { name: 'Raise shown to…' })).toBeVisible();
	});

	it('confirms with Enter', async () => {
		const onApply = setup();
		await page.getByRole('button', { name: 'Raise shown to…' }).click();
		await page.getByRole('spinbutton').click();
		await userEvent.keyboard('{Enter}');

		expect(onApply).toHaveBeenCalledTimes(1);
	});

	it('cannot be confirmed when there is nothing to raise', async () => {
		setup();
		await page.getByRole('button', { name: 'Raise shown to…' }).click();
		await page.getByRole('spinbutton').fill('1');
		await page.getByRole('spinbutton').fill('0');

		await expect.element(page.getByText('Pick a number of copies from 1 to 99.')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Raise', exact: true })).toBeDisabled();
	});

	it('says there is nothing to do when everything already has enough', async () => {
		const onApply = vi.fn();
		render(CollectionRaiseBar, { printingIds: ['c', 'd'], ownedOf, onApply, defaultTarget: 2 });
		await page.getByRole('button', { name: 'Raise shown to…' }).click();

		await expect
			.element(page.getByText('Every printing shown already has 2 or more.'))
			.toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Raise', exact: true })).toBeDisabled();
		expect(onApply).not.toHaveBeenCalled();
	});

	it('cancels, and closes on Escape, without applying', async () => {
		const onApply = setup();
		await page.getByRole('button', { name: 'Raise shown to…' }).click();
		await page.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(page.getByRole('button', { name: 'Raise shown to…' })).toBeVisible();

		await page.getByRole('button', { name: 'Raise shown to…' }).click();
		await userEvent.keyboard('{Escape}');
		await expect.element(page.getByRole('button', { name: 'Raise shown to…' })).toBeVisible();
		expect(onApply).not.toHaveBeenCalled();
	});
});
