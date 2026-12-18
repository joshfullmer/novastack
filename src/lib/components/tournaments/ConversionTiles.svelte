<script lang="ts">
	// Cards by how the decks that ran them did: the art, the sample bottom left, the rate bottom right, and a bar
	// with a tick at what every deck in scope managed, so a card reads as above or below the field. The rate is
	// either the share that made Day 2 or the share of Swiss matches won.
	import { MIN_CONVERSION_DECKS, type Tile } from '#lib/tournaments/cards.js';
	import { cardName } from '#lib/tournaments/present.js';
	import LegendArt from './LegendArt.svelte';

	let {
		cards,
		field,
		decks,
		board,
		metric,
		cardHref
	}: {
		/** Best first, already cut to the decks worth quoting. */
		cards: readonly Tile[];
		/** What every deck in scope managed: the tick. */
		field: number;
		/** Decks in scope; none means there was nothing to read at all. */
		decks: number;
		board: 'main' | 'side';
		metric: 'day2' | 'swiss';
		cardHref: (slug: string) => string;
	} = $props();

	const percent = (n: number) => `${Math.round(n * 100)}%`;
	const where = $derived(board === 'side' ? 'sideboard' : 'main deck');
</script>

<p class="mb-3 text-xs text-muted">
	{#if metric === 'day2'}
		Of the decks that ran each card in their {where}, the share that made Day 2.
	{:else}
		Of the Swiss matches the decks that ran each card in their {where} played, the share won; a draw counts
		half.
	{/if}
	The tick on each bar is the {percent(field)} every deck here managed. Cards in fewer than {MIN_CONVERSION_DECKS}
	decks are left out: too few to tell a card from luck.
</p>

<ul
	class="grid grid-cols-3 gap-3 min-[1800px]:grid-cols-10 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8"
>
	{#each cards as card (card.slug)}
		<li>
			<a
				href={cardHref(card.slug)}
				title="{cardName(card.slug)} in the {where}: {card.note}, against {percent(
					field
				)} for all {decks} decks"
				class="block"
			>
				<span class="relative block">
					<LegendArt slug={card.slug} sizes="180px" />
					<span
						class="absolute bottom-1 left-1 rounded bg-void/85 px-1.5 py-0.5 font-mono text-xs text-bright"
						title={metric === 'day2'
							? 'Decks that made Day 2, of the decks that ran it'
							: 'Won-lost-drawn, over Swiss'}
					>
						{card.label}
					</span>
					<span
						class="absolute right-1 bottom-1 rounded bg-void/85 px-1.5 py-0.5 font-mono text-xs text-bright"
						title={metric === 'day2'
							? 'Share of those decks that made Day 2'
							: 'Share of those Swiss matches won'}
					>
						{percent(card.rate)}
					</span>
				</span>
				<span class="relative mt-1.5 block h-1 rounded-full bg-edge/60">
					<span class="block h-1 rounded-full bg-neon" style:width="{card.rate * 100}%"></span>
					<span
						class="absolute -top-0.5 h-2 w-px bg-bright"
						style:left="{field * 100}%"
						aria-hidden="true"
					></span>
				</span>
				<span class="mt-1 block truncate text-[11px] text-body">{cardName(card.slug)}</span>
			</a>
		</li>
	{:else}
		<li class="col-span-full p-6 text-center text-sm text-muted">
			{decks
				? `No ${board === 'side' ? 'sideboard' : 'main-deck'} card in ${MIN_CONVERSION_DECKS} or more of these decks.`
				: metric === 'day2'
					? 'No event in this period had a Day 2 with decks to read.'
					: 'No Swiss matches with decks to read.'}
		</li>
	{/each}
</ul>
