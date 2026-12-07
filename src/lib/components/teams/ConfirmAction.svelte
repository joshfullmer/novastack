<script lang="ts">
	/**
	 * A destructive button that asks first, in place: the trigger opens a small panel saying what will
	 * happen, and only the button inside it submits. A `<details>`, so it works with no JavaScript and
	 * needs no focus-trap or dialog plumbing for a one-line question. The panel floats under the trigger, so
	 * opening one does not move the rows around it.
	 *
	 * The message is the point of it: it says *how many decks go back to whom* (ticket 03), so it is a
	 * snippet the caller fills, not a fixed "Are you sure?".
	 */
	import { enhance } from '$app/forms';
	import { cn } from '#lib/cn.js';
	import type { Snippet } from 'svelte';

	let {
		label,
		confirmLabel = label,
		action,
		tone = 'danger',
		fields = {},
		align = 'end',
		children
	}: {
		/** The trigger's text, and the default for the confirming button. */
		label: string;
		confirmLabel?: string;
		/** The form action, e.g. `?/removeMember`. */
		action: string;
		tone?: 'danger' | 'default';
		/** Hidden inputs the action needs: which Member, which Invite. */
		fields?: Record<string, string>;
		/** Which edge of the trigger the panel lines up with: `end` for a button at the right of a row. */
		align?: 'start' | 'end';
		/** What will happen, in a sentence. */
		children: Snippet;
	} = $props();

	let open = $state(false);
	const danger = $derived(tone === 'danger');
</script>

<details bind:open class="relative">
	<summary
		class={cn(
			'inline-block cursor-pointer list-none rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
			'[&::-webkit-details-marker]:hidden',
			danger
				? 'border-edge text-muted hover:border-card-red hover:text-card-red'
				: 'border-edge text-muted hover:border-neon-dim hover:text-bright'
		)}>{label}</summary
	>
	<form
		method="post"
		{action}
		use:enhance={() =>
			async ({ update }) => {
				await update();
				open = false;
			}}
		class={cn(
			'absolute top-full z-10 mt-2 flex w-64 flex-col gap-2 rounded-md border border-edge bg-surface p-3 text-sm text-body shadow-lg',
			align === 'end' ? 'right-0' : 'left-0'
		)}
	>
		{#each Object.entries(fields) as [name, value] (name)}
			<input type="hidden" {name} {value} />
		{/each}
		<p>{@render children()}</p>
		<button
			type="submit"
			class={cn(
				'w-fit rounded-md px-3 py-1.5 text-sm font-medium',
				danger ? 'bg-card-red text-void hover:opacity-90' : 'bg-neon text-void hover:bg-neon-dim'
			)}>{confirmLabel}</button
		>
	</form>
</details>
