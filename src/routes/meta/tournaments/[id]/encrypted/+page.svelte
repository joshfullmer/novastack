<script lang="ts">
	// The event's Encrypted Legends: serialized promos of the Legends, each to the best-placed player who ran
	// it and hadn't already taken one. Shown in the order they were handed out, so the first is the champion's.
	import { cn } from '#lib/cn.js';
	import CardImage from '#lib/components/CardImage.svelte';
	import { printingByKey } from '#lib/tournaments/encrypted.js';
	import { ordinal } from '#lib/tournaments/present.js';

	let { data } = $props();

	const awards = $derived(
		data.awards.flatMap((award) => {
			const found = printingByKey(award.printing);
			return found ? [{ ...award, ...found }] : [];
		})
	);
</script>

<p class="mb-6 max-w-prose text-sm text-muted">
	Each Encrypted Legend goes to the best-placed player who registered that Legend and hadn’t taken
	one already, so the champion’s other two Legends passed down the standings. In the order they were
	handed out.
</p>

{#snippet tile(award: (typeof awards)[number])}
	{@const { order, rank, player, card, printing } = award}
	<div
		class="card-frame overflow-hidden rounded-lg ring-1 ring-edge transition group-hover:ring-neon/60 group-focus-visible:ring-neon"
	>
		<CardImage
			printingId={printing.id}
			thumbhash={printing.thumbhash}
			color={card.color}
			alt="{card.name}, Encrypted"
			sizes="(min-width: 1280px) 15vw, (min-width: 768px) 22vw, (min-width: 640px) 30vw, 46vw"
		/>
	</div>
	<div class="mt-2 flex items-baseline justify-between gap-2">
		<span class="font-mono text-[11px] text-muted">#{order}</span>
		<span class={cn('font-mono text-[11px]', rank <= 3 ? 'text-neon' : 'text-muted')}
			>{ordinal(rank)}</span
		>
	</div>
	<span class="block truncate text-sm text-bright group-hover:underline">
		{player ?? 'Unknown'}
	</span>
	<!-- The full name: `Jackie Welles` alone is two of these, and `V` three. -->
	<span class="line-clamp-2 text-[11px] text-muted">{card.name}</span>
{/snippet}

<ol class="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
	{#each awards as award (award.printing.id)}
		<li class="min-w-0">
			{#if award.deck}
				<!-- The whole tile opens the list that took the card home. -->
				<a href="/meta/decks/{award.deck}" class="group block outline-none">
					{@render tile(award)}
				</a>
			{:else}
				<div>{@render tile(award)}</div>
			{/if}
		</li>
	{/each}
</ol>
