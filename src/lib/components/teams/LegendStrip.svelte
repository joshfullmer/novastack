<script lang="ts">
	/** A deck's Legends as three small thumbnails, the way the deck lists show them, at a size for a row. */
	import CardImage from '#lib/components/CardImage.svelte';
	import { cardBySlug } from '#lib/decks/deck-state.svelte.js';
	import { LEGEND_SLOTS } from '#lib/decks/legality.js';
	import { deckPrinting } from '#lib/decks/printing.js';
	import type { LegendRef } from '#lib/decks/schema.js';

	let { legends }: { legends: readonly LegendRef[] } = $props();
	const slots = Array.from({ length: LEGEND_SLOTS }, (_, index) => index);
</script>

<div class="flex shrink-0 gap-1">
	{#each slots as slot (slot)}
		{@const ref = legends[slot]}
		{@const legend = ref ? cardBySlug(ref.cardSlug) : null}
		{#if ref && legend}
			{@const printing = deckPrinting(legend, ref.printingId)}
			<div class="size-10 overflow-hidden rounded border border-edge">
				<CardImage
					printingId={printing.id}
					thumbhash={printing.thumbhash}
					color={legend.color}
					alt={legend.name}
					sizes="40px"
				/>
			</div>
		{:else}
			<div
				class="flex size-10 items-center justify-center rounded border border-edge bg-surface text-xs text-muted"
			>
				—
			</div>
		{/if}
	{/each}
</div>
