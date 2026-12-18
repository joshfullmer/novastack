<script lang="ts">
	// Standings: the results table is the page. A player's row opens their deck, the way the decks list does:
	// on a wide screen in the pane beside the standings (`?deck=`, so a link keeps it), otherwise on the
	// deck's own page.
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { cn } from '#lib/cn.js';
	import DeckPane from '#lib/components/tournaments/DeckPane.svelte';
	import LegendTrio from '#lib/components/tournaments/LegendTrio.svelte';
	import RamCode from '#lib/components/tournaments/RamCode.svelte';
	import { encryptedAt } from '#lib/tournaments/encrypted.js';
	import { opensInPane } from '#lib/tournaments/pane.js';
	import { cardName, legendNames, legendShort } from '#lib/tournaments/present.js';
	import { withParams } from '#lib/tournaments/url.js';

	import Pager from '#lib/components/tournaments/Pager.svelte';

	let { data } = $props();
	const standings = $derived(data.standings.rows);
	const event = $derived(data.event);
	const filtered = $derived(data.ram !== null || data.line !== null);

	/** Where a two-day event's ranks change meaning: the cut's players, then Day 2's, then the rest of Day 1. */
	const boundary = (rank: number): string | null =>
		rank === event.cutSize
			? `Top ${event.cutSize} cut above`
			: rank === event.dayTwoPlayers
				? `Made Day 2${event.dayTwoPoints === null ? '' : ` (${event.dayTwoPoints}+ points)`} above`
				: null;

	function open(event: MouseEvent, guid: string) {
		if (!opensInPane(event)) return;
		event.preventDefault();
		void goto(withParams(page.url, { deck: guid }), { reset: false });
	}

	/** Four columns from `md`; on a phone the points fold under the record so the name gets the room. */
	const COLUMNS =
		'grid-cols-[1.75rem_minmax(0,1fr)_3.5rem] gap-x-2 md:grid-cols-[2.5rem_1fr_5.5rem_3rem] md:gap-x-3';
	/** The open deck's row; a deck nobody chose is only open on a wide screen, where its pane shows. */
	const OPEN = 'bg-surface ring-1 ring-neon/60 ring-inset';
	const OPEN_WIDE = '2xl:bg-surface 2xl:ring-1 2xl:ring-neon/60 2xl:ring-inset';
	const ROW = `grid ${COLUMNS} items-center rounded-lg px-2 py-2 max-2xl:px-3`;
</script>

{#snippet row(standing: (typeof standings)[number])}
	{@const won = encryptedAt(event.id, standing.rank)}
	<!-- The line below truncates, so the Legend that won an Encrypted card leads it. -->
	{@const lineup = won
		? [won.slug, ...(standing.deck?.legends ?? []).filter((slug) => slug !== won.slug)]
		: (standing.deck?.legends ?? [])}
	<span class="font-mono text-sm {standing.rank <= 3 ? 'text-neon' : 'text-muted'}">
		{standing.rank}
	</span>
	<span class="flex min-w-0 items-center gap-2 md:gap-3">
		{#if standing.deck}
			<LegendTrio
				legends={standing.deck.legends}
				printings={won ? { [won.slug]: won.printing } : undefined}
				sizes="48px"
				artClass="w-6 ring-1 ring-void md:w-7"
				class="shrink-0 -space-x-2"
			/>
		{:else}
			<span class="card-frame w-7 shrink-0 rounded border border-dashed border-edge"></span>
		{/if}
		<span class="min-w-0">
			<span class="block truncate text-bright">{standing.name}</span>
			<span class="block truncate text-[11px] text-muted">
				{#if standing.deck}
					{#if standing.deck.ram}<RamCode
							ram={standing.deck.ram}
							class="mr-1.5"
						/>{/if}{#each lineup as slug, i (slug)}{#if i > 0}<span class="mx-1" aria-hidden="true"
								>·</span
							>{/if}{#if slug === won?.slug}<span
								class="text-neon"
								title="Took home the Encrypted {cardName(slug)}">◆ {legendShort(slug)}</span
							>{:else}{legendShort(slug)}{/if}{/each}
				{:else}
					no deck registered
				{/if}
			</span>
		</span>
	</span>
	<span class="text-right font-mono text-sm">
		{standing.wins}-{standing.losses}-{standing.draws}
		<span class="block text-[11px] text-muted md:hidden">{standing.points} pts</span>
	</span>
	<span class="hidden text-right font-mono text-sm text-muted md:block">{standing.points}</span>
{/snippet}

<!-- On a wide screen the page is the height of the screen and the standings and the deck each scroll on
     their own, as on the decks list. Narrower, it is an ordinary page. -->
<div
	class="grid min-h-0 flex-1 gap-6 2xl:grid-cols-[28rem_minmax(0,1fr)] 2xl:grid-rows-[minmax(0,1fr)]"
>
	<div class="min-w-0 2xl:flex 2xl:min-h-0 2xl:flex-col">
		{#if filtered}
			<!-- Narrowed from the Meta tab: one RAM or one set of Legends, with the way back to everyone. -->
			<p class="mb-3 flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
				{#if data.ram}<RamCode ram={data.ram} class="text-base" />{:else if data.line}<span
						class="text-bright">{legendNames(data.line.split('+'))}</span
					>{/if}
				<span class="font-mono text-xs">
					{data.standings.total}
					{data.standings.total === 1 ? 'deck' : 'decks'}
				</span>
				<a
					rel="nofollow"
					href={withParams(page.url, { ram: null, line: null, page: null, deck: null })}
					class="font-mono text-xs text-neon underline-offset-2 hover:underline">✕ All decklists</a
				>
			</p>
		{/if}
		<div
			class="grid shrink-0 {COLUMNS} px-2 font-mono text-[11px] tracking-wide text-muted uppercase max-2xl:px-3"
			aria-hidden="true"
		>
			<span>#</span><span>Player / Legends</span><span class="text-right">W-L-D</span><span
				class="hidden text-right md:block">Pts</span
			>
		</div>

		<div class="mt-1 2xl:min-h-0 2xl:flex-1 2xl:overflow-y-auto">
			{#if standings.length === 0}
				<p class="py-6 text-center text-sm text-muted">No decks like that at this event.</p>
			{/if}
			<ol class="space-y-0.5">
				{#each standings as standing (standing.playerId)}
					<li>
						{#if standing.deck}
							{@const guid = standing.deck.guid}
							<a
								href="/meta/decks/{guid}"
								onclick={(event) => open(event, guid)}
								aria-current={guid === data.deck?.guid && data.deckChosen ? 'true' : undefined}
								class={cn(
									ROW,
									'hover:bg-surface',
									guid === data.deck?.guid && (data.deckChosen ? OPEN : OPEN_WIDE)
								)}
							>
								{@render row(standing)}
							</a>
						{:else}
							<div class={cn(ROW, 'opacity-70')}>{@render row(standing)}</div>
						{/if}
					</li>
					{#if !filtered && event.dayTwoRound !== null && boundary(standing.rank)}
						<li
							class="my-1 flex items-center gap-2 px-2 font-mono text-[10px] tracking-wide text-muted uppercase"
							aria-hidden="true"
						>
							<span class="h-px flex-1 bg-edge"></span>{boundary(standing.rank)}<span
								class="h-px flex-1 bg-edge"
							></span>
						</li>
					{/if}
				{/each}
			</ol>
		</div>
		<Pager
			class="mt-3 shrink-0"
			page={data.standings.page}
			pages={data.standings.pages}
			href={(n) => withParams(page.url, { page: n === 1 ? null : n })}
		/>
	</div>

	<DeckPane
		deck={data.deck}
		wideOnly={data.deckChosen}
		view={data.deckView}
		ownPage={data.deck ? `/meta/decks/${data.deck.guid}` : ''}
		close={withParams(page.url, { deck: null })}
		hrefFor={(guid) => `/meta/decks/${guid}`}
		onopen={open}
	/>
</div>
