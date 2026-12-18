<script lang="ts">
	// Card breakdown: the Cards, not the archetypes. Pick a RAM or a set of Legends (or all decks) and see
	// the Cards people ran, as art: the share of decks that ran each, bottom right, and the copies in a
	// deck that does, bottom left. Each tile opens that Card's usage.
	import { page } from '$app/state';
	import CardScope from '#lib/components/tournaments/CardScope.svelte';
	import LegendArt from '#lib/components/tournaments/LegendArt.svelte';
	import Pills from '#lib/components/tournaments/Pills.svelte';
	import { periodParams } from '#lib/tournaments/period.js';
	import { cardName } from '#lib/tournaments/present.js';
	import { href, withParams } from '#lib/tournaments/url.js';

	let { data } = $props();

	/** What the grid is ordered by (`?sort=`): the share of decks that ran a card, or how many copies it gets. */
	const sort = $derived(data.sort);
	const SHOWN = 60;

	const cards = $derived(
		[...data.cards]
			.filter((card) => card.decks > 0)
			.sort((a, b) =>
				sort === 'percentage'
					? b.inclusion - a.inclusion || a.slug.localeCompare(b.slug)
					: b.avgCopies - a.avgCopies || b.inclusion - a.inclusion || a.slug.localeCompare(b.slug)
			)
			.slice(0, SHOWN)
	);
	const percent = (n: number) => `${Math.round(n * 100)}%`;
	const mine = (line: string | null, ram: string | null = null) =>
		href('/meta/cards', {
			...periodParams(data.period),
			line,
			ram,
			sort: sort === 'count' ? sort : null
		});

	const OPTIONS = [
		['percentage', 'Percentage'],
		['count', 'Count']
	] as const;
</script>

<!-- `minmax(0, 1fr)`: a bare `grid` on a phone is one auto-sized column, which grows to its widest child (the
     Legends list) and takes the whole page past the screen with it. -->
<div class="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
	<aside class="lg:sticky lg:top-20 lg:self-start">
		<h1 class="sr-only">Card breakdown</h1>

		<CardScope lines={data.lines} rams={data.rams} line={data.line} ram={data.ram} href={mine} />
	</aside>

	<section>
		<div class="mb-4 flex items-center justify-between">
			<p class="font-mono text-xs text-muted">{data.decks} decks · top {cards.length} cards</p>
			<Pills
				label="Order by"
				options={OPTIONS}
				value={sort}
				href={(key) => withParams(page.url, { sort: key === 'percentage' ? null : key })}
			/>
		</div>

		<ul
			class="grid grid-cols-3 gap-3 min-[1800px]:grid-cols-10 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8"
		>
			{#each cards as card (card.slug)}
				<li>
					<a
						href={href(`/meta/cards/${card.slug}`, periodParams(data.period))}
						title="{cardName(
							card.slug
						)}: in {card.decks} of {data.decks} decks, {card.avgCopies.toFixed(
							1
						)} copies on average, in {card.sideDecks} sideboards"
						class="block"
					>
						<span class="relative block">
							<LegendArt slug={card.slug} sizes="180px" />
							<span
								class="absolute bottom-1 left-1 rounded bg-void/85 px-1.5 py-0.5 font-mono text-xs text-bright"
								title="Copies, in a deck that runs it"
							>
								×{card.avgCopies.toFixed(1)}
							</span>
							<span
								class="absolute right-1 bottom-1 rounded bg-void/85 px-1.5 py-0.5 font-mono text-xs text-bright"
								title="Of decks, how many ran it"
							>
								{percent(card.inclusion)}
							</span>
						</span>
						<span class="mt-1.5 block h-1 rounded-full bg-edge/60">
							<span class="block h-1 rounded-full bg-neon" style:width="{card.inclusion * 100}%"
							></span>
						</span>
						<span class="mt-1 block truncate text-[11px] text-body">{cardName(card.slug)}</span>
					</a>
				</li>
			{:else}
				<li class="col-span-full p-6 text-center text-sm text-muted">
					No main-deck cards in this period.
				</li>
			{/each}
		</ul>
	</section>
</div>
