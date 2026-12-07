<script lang="ts">
	/**
	 * One member's result at one event: who, where they finished, their record, and the deck they registered (linked to
	 * its page in the public meta, since a Tournament Deck is public data) or the plain fact that they registered none.
	 */
	import LegendTrio from '#lib/components/tournaments/LegendTrio.svelte';
	import { ordinal, recordText, type ResultRow } from '#lib/teams/tournaments.js';

	let { result }: { result: ResultRow & { legends: string[] } } = $props();
</script>

<li class="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
	<div class="w-28 min-w-0 shrink-0">
		<p class="truncate text-sm font-medium text-bright">{result.member}</p>
		{#if result.meleeName.toLowerCase() !== result.member.toLowerCase()}
			<p class="truncate text-xs text-muted" title="Their Melee username">{result.meleeName}</p>
		{/if}
	</div>
	<p class="w-24 text-sm text-body tabular-nums">
		<span class="text-bright">{ordinal(result.rank)}</span>
		<span class="text-muted"> · {recordText(result)}</span>
	</p>
	{#if result.deckGuid}
		<a href="/meta/decks/{result.deckGuid}" class="group flex min-w-0 flex-1 items-center gap-3">
			{#if result.legends.length > 0}
				<LegendTrio legends={result.legends} class="shrink-0" />
			{/if}
			<span class="truncate text-sm text-body group-hover:text-neon"
				>{result.deckName ?? 'Deck'}</span
			>
		</a>
	{:else}
		<p class="min-w-0 flex-1 text-sm text-muted">No list registered</p>
	{/if}
</li>
