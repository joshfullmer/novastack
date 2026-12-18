<script lang="ts">
	// A deck's Legends by short name on one line. The one that took home an Encrypted Legend leads it, marked,
	// because the line is usually truncated and the marker would otherwise go with the tail. The separators are
	// generated, so the spacing doesn't depend on the whitespace between these tags.
	import { cn } from '#lib/cn.js';
	import { cardName, legendShort } from '#lib/tournaments/present.js';

	let { legends, won }: { legends: readonly string[]; won?: string } = $props();

	const lineup = $derived(won ? [won, ...legends.filter((slug) => slug !== won)] : legends);
</script>

<!-- Its own element, so `first:` means this line's first Legend and not the first thing beside it (a RAM code). -->
<span>
	{#each lineup as slug (slug)}<span
			class={cn(
				"before:mx-1.5 before:content-['·'] first:before:content-none",
				slug === won && 'text-neon'
			)}
			title={slug === won ? `Took home the Encrypted ${cardName(slug)}` : undefined}
			>{#if slug === won}◆&nbsp;{/if}{legendShort(slug)}</span
		>{/each}
</span>
