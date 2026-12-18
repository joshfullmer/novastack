<script lang="ts">
	// The Cards that took decks to Day 2: pick a RAM or a set of Legends (or every deck), and a board, and see the
	// main-deck or sideboard Cards of that scope ranked by how many of the decks that ran them went through.
	import { page } from '$app/state';
	import CardScope from '#lib/components/tournaments/CardScope.svelte';
	import ConversionTiles from '#lib/components/tournaments/ConversionTiles.svelte';
	import Pills from '#lib/components/tournaments/Pills.svelte';
	import { href, withParams } from '#lib/tournaments/url.js';

	let { data } = $props();

	const SHOWN = 60;
	const BOARDS = [
		['main', 'Main deck'],
		['side', 'Sideboard']
	] as const;
	const base = $derived(`/meta/tournaments/${page.params.id}/cards`);
	const MEASURES = [
		['day2', 'Day 2'],
		['swiss', 'Swiss']
	] as const;
	// What each choice leaves out of the address is the default, so a shared link stays as short as it can.
	const kept = $derived({
		board: data.board === 'main' ? null : data.board,
		by: data.by === data.metrics[0] ? null : data.by
	});
	const scoped = (line: string | null, ram: string | null) => href(base, { line, ram, ...kept });
	const tiles = $derived(data.tiles.slice(0, SHOWN));
	const percent = (n: number) => `${Math.round(n * 100)}%`;
</script>

<div class="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
	<aside class="lg:sticky lg:top-20 lg:self-start">
		<CardScope lines={data.lines} rams={data.rams} line={data.line} ram={data.ram} href={scoped} />
	</aside>

	<section>
		<div class="mb-4 flex items-center justify-between gap-3">
			<p class="font-mono text-xs text-muted">
				{data.decks} decks · {percent(data.field)}
				{data.by === 'day2' ? 'made Day 2' : 'of Swiss matches won'} · {tiles.length} cards
			</p>
			<div class="flex flex-wrap items-center justify-end gap-2">
				{#if data.metrics.length > 1}
					<Pills
						label="Measure"
						options={MEASURES}
						value={data.by}
						href={(key) => withParams(page.url, { by: key === data.metrics[0] ? null : key })}
					/>
				{/if}
				<Pills
					label="Board"
					options={BOARDS}
					value={data.board}
					href={(key) => withParams(page.url, { board: key === 'main' ? null : key })}
				/>
			</div>
		</div>
		<ConversionTiles
			cards={tiles}
			field={data.field}
			decks={data.decks}
			board={data.board}
			metric={data.by}
			cardHref={(slug) => `/meta/cards/${slug}`}
		/>
	</section>
</div>
