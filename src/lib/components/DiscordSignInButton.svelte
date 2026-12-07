<script lang="ts">
	import DiscordIcon from './DiscordIcon.svelte';

	let {
		action = '?/signInDiscord',
		label = 'Continue with Discord',
		next = null
	}: {
		action?: string;
		label?: string;
		/** Where to land after signing in (`#lib/return-to.ts`). */
		next?: string | null;
	} = $props();
</script>

<form method="post" {action}>
	{#if next}<input type="hidden" name="next" value={next} />{/if}
	<button
		type="submit"
		class="flex w-full items-center justify-center gap-2 rounded-md border border-edge bg-surface
			px-3 py-2 text-sm font-medium text-body transition-colors hover:text-bright"
	>
		<DiscordIcon class="size-4" />
		{label}
	</button>
</form>
