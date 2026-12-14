<script lang="ts">
	// The matches behind one cell of the matchup matrix: the row's deck against the column's, who played, and who won.
	import { page } from '$app/state';
	import Pager from '#lib/components/tournaments/Pager.svelte';
	import RamCode from '#lib/components/tournaments/RamCode.svelte';
	import { PHASES } from '#lib/tournaments/meta.js';
	import { legendNames } from '#lib/tournaments/present.js';
	import { href, withParams } from '#lib/tournaments/url.js';

	let { data } = $props();
	const event = $derived(data.event);
	const matches = $derived(data.matches);
	const back = $derived(
		href(`/meta/tournaments/${event.id}/matchups`, {
			by: data.by === 'ram' ? null : data.by,
			rounds: data.phase === 'all' ? null : data.phase,
			size: data.size === 'top' ? null : data.size
		})
	);
	/** The row's wins and the column's, a draw as nothing to either. */
	const wins = $derived(matches.rows.filter((m) => !m.draw && m.gamesA > m.gamesB).length);
</script>

{#snippet deck(key: string)}
	{#if data.by === 'ram'}
		<RamCode ram={key} />
	{:else}
		<span class="text-bright">{legendNames(key.split('+'))}</span>
	{/if}
{/snippet}

<header class="flex flex-wrap items-end justify-between gap-3 border-b border-edge pb-4">
	<div>
		<h2 class="flex flex-wrap items-center gap-2 text-lg text-bright">
			{@render deck(data.a)} <span class="text-sm text-muted">vs</span>
			{@render deck(data.b)}
		</h2>
		<p class="mt-1 font-mono text-xs text-muted">
			{matches.total}
			{matches.total === 1 ? 'match' : 'matches'}
			{data.phase === 'all' ? '' : `· ${PHASES.find(([key]) => key === data.phase)?.[1]} `}· the
			first deck's player is on the left
		</p>
	</div>
	<a rel="nofollow" href={back} class="font-mono text-xs text-muted hover:text-bright"
		>← Back to the matrix</a
	>
</header>

{#if matches.rows.length === 0}
	<p class="mt-8 text-center text-sm text-muted">These decks never met.</p>
{:else}
	<table class="mt-4 w-full text-[13px] sm:text-sm">
		<caption class="sr-only">Matches between these decks, {wins} won by the first</caption>
		<thead>
			<tr class="border-b border-edge font-mono text-[11px] tracking-wide text-muted uppercase">
				<th scope="col" class="py-1.5 pr-2 text-left font-normal sm:pr-3">Round</th>
				<th scope="col" class="px-2 py-1.5 text-right font-normal sm:px-3">First deck</th>
				<th scope="col" class="px-2 py-1.5 text-center font-normal sm:px-3">Games</th>
				<th scope="col" class="px-2 py-1.5 text-left font-normal sm:px-3">Second deck</th>
			</tr>
		</thead>
		<tbody>
			{#each matches.rows as match, i (i)}
				{@const first = !match.draw && match.gamesA > match.gamesB}
				{@const second = !match.draw && match.gamesB > match.gamesA}
				<tr class="odd:bg-shell/60">
					<td class="py-2 pr-2 font-mono text-xs whitespace-nowrap text-muted sm:pr-3"
						>{match.roundName}</td
					>
					<td
						class="px-2 py-2 text-right [overflow-wrap:anywhere] sm:px-3 {first
							? 'font-semibold text-bright'
							: 'text-body'}">{match.a.name}</td
					>
					<td class="px-2 py-2 text-center font-mono tabular-nums sm:px-3"
						>{match.draw ? 'draw' : `${match.gamesA}–${match.gamesB}`}</td
					>
					<td
						class="px-2 py-2 [overflow-wrap:anywhere] sm:px-3 {second
							? 'font-semibold text-bright'
							: 'text-body'}">{match.b.name}</td
					>
				</tr>
			{/each}
		</tbody>
	</table>
	<Pager
		class="mt-4"
		page={matches.page}
		pages={matches.pages}
		href={(n) => withParams(page.url, { page: n === 1 ? null : n })}
	/>
{/if}
