<script lang="ts">
	// Matchup matrix: one heat-map, for the whole meta (`/meta/matchups`) or for one event's own matches. A row's win rate against a column is cyan above 50% and
	// red below; fainter means fewer matches behind it. Only the most-played decks are drawn (by RAM, as
	// players name them, or by their Legends), and only matches between two decks of different groups count
	// (no mirrors, byes, forfeits or deck-less players), in every round or only the Swiss rounds or the top cut. On a phone the same grid is compressed to fit the
	// width (a short row header, a win rate per cell), and tapping a cell says how many matches are behind it.
	import { page } from '$app/state';
	import { MediaQuery } from 'svelte/reactivity';
	import LegendTrio from '#lib/components/tournaments/LegendTrio.svelte';
	import Pills from '#lib/components/tournaments/Pills.svelte';
	import RamCode from '#lib/components/tournaments/RamCode.svelte';
	import {
		decisive,
		MATRIX_LARGE,
		MATRIX_SIZE,
		phasesFor,
		winRateRange,
		type MatrixSize
	} from '#lib/tournaments/meta.js';
	import { ramLabel, ramShorthand } from '#lib/tournaments/ram.js';
	import { legendNames, RAM_PER_LEGEND } from '#lib/tournaments/present.js';
	import { withParams } from '#lib/tournaments/url.js';
	import type { MatrixCell, MetaView, Phase } from '#lib/tournaments/meta.js';

	let {
		meta,
		by,
		phase,
		size = 'top',
		decksHref = () => null,
		cellHref = () => null,
		heading = 'h2'
	}: {
		meta: MetaView;
		/** What the matrix groups by; the page's `?by=`. */
		by: 'ram' | 'line';
		/** Which rounds it counts; the page's `?rounds=`. */
		phase: Phase;
		/** How many it draws; the page's `?size=`. */
		size?: MatrixSize;
		/** Where a row or column links to: its decks, or null for no link (an event's own matrix has none). */
		decksHref?: (group: { key: string }) => string | null;
		/** Where a cell opens its matches, or null for no link. */
		cellHref?: (a: string, b: string) => string | null;
		/** The heading level of the screen-reader title, so a page with its own `<h1>` isn't given a second. */
		heading?: 'h1' | 'h2';
	} = $props();

	const groups = $derived(
		meta.matrixLines.flatMap((key) => {
			const group = (meta.matrixBy === 'ram' ? meta.byRam : meta.byLine).find((g) => g.key === key);
			return group ? [group] : [];
		})
	);
	/** A group named in words, for tooltips: its Legends, or its RAM as players say it. */
	const label = (group: { key: string; legends: string[] }) =>
		meta.matrixBy === 'ram'
			? (ramShorthand(group.key, RAM_PER_LEGEND) ?? ramLabel(group.key))
			: legendNames(group.legends);
	const cellAt = (a: string, b: string) => meta.matrix.find((c) => c.a === a && c.b === b);

	/** What a phase's matches are called in the caption. */
	const PHASE_NOUN: Record<Phase, string> = {
		all: '',
		swiss: 'Swiss ',
		day1: 'Day 1 ',
		day2: 'Day 2 ',
		cut: 'top cut ',
		top64: 'top 64 '
	};
	/** How many groups there are to draw, and so whether there is any more to ask for. */
	const available = $derived(
		meta.matrixBy === 'ram' ? meta.byRam.length : meta.byLine.length + meta.unlisted.lines
	);
	const SIZES = $derived([
		['top', `Top ${MATRIX_SIZE}`],
		['all', available <= MATRIX_LARGE ? `All ${available}` : `Top ${MATRIX_LARGE}`]
	] as const);
	/** Past ten groups the grid is wider than a screen, so its labels stay put and it scrolls under them. */
	const dense = $derived(groups.length > MATRIX_SIZE);
	const BY = [
		['ram', 'RAM'],
		['line', 'Legends']
	] as const;
	/** A phone gets the grid squeezed to fit; there the match counts move behind a tap. */
	const phone = new MediaQuery('max-width: 767px');
	let tapped = $state<{ a: string; b: string } | null>(null);
	const detail = $derived(tapped ? cellAt(tapped.a, tapped.b) : undefined);
	const named = (key: string) => {
		const group = groups.find((g) => g.key === key);
		return group ? label(group) : key;
	};
	/** What hovering a cell says: who against whom, how many matches, and how sure the rate is. */
	function cellTitle(row: { key: string; legends: string[] }, col: typeof row, cell?: MatrixCell) {
		const who = `${label(row)} vs ${label(col)}: ${cell?.matches ?? 0} matches`;
		const range = cell ? winRateRange(cell.winRate, cell.matches) : null;
		if (!cell || !range) return who;
		return `${who}, ${percent(range[0])} to ${percent(range[1])} at 95%${
			decisive(cell.winRate, cell.matches) ? '' : ': could be luck'
		}`;
	}
	const percent = (n: number | null) => (n === null ? '—' : `${Math.round(n * 100)}%`);

	/** Win rate → colour: cyan above 50%, red below, chroma by distance, faded by sample size. */
	function background(winRate: number | null, matches: number) {
		if (winRate === null) return 'transparent';
		const away = Math.abs(winRate - 0.5) * 2;
		const alpha = Math.min(1, 0.25 + matches / 6);
		return `oklch(${34 + away * 22}% ${0.04 + away * 0.15} ${winRate >= 0.5 ? 195 : 27} / ${alpha})`;
	}
</script>

<header class="flex flex-wrap items-end justify-between gap-3 border-b border-edge pb-4">
	<div>
		<svelte:element this={heading} class="sr-only">Matchups</svelte:element>
		<p class="font-mono text-xs text-muted">
			The row's win rate against the column · {meta.crossMatches}
			{PHASE_NOUN[phase]}matches between these {meta.matrixBy === 'ram'
				? 'RAMs'
				: 'sets of Legends'}{meta.crossMatchesTotal > meta.crossMatches
				? ` (of ${meta.crossMatchesTotal} between decks of different ${meta.matrixBy === 'ram' ? 'RAMs' : 'sets of Legends'})`
				: ''} · a draw counts half
		</p>
	</div>
	<div class="flex flex-wrap gap-2">
		<Pills
			label="Rounds"
			options={phasesFor(meta.dayTwoEvents > 0)}
			value={phase}
			href={(key) => withParams(page.url, { rounds: key === 'all' ? null : key })}
		/>
		<Pills
			label="Group by"
			options={BY}
			value={by}
			href={(key) => withParams(page.url, { by: key === 'ram' ? null : key })}
		/>
		{#if available > MATRIX_SIZE}
			<Pills
				label="How many"
				options={SIZES}
				value={size}
				href={(key) => withParams(page.url, { size: key === 'top' ? null : key })}
			/>
		{/if}
	</div>
</header>

{#if groups.length < 2}
	<p class="mt-8 text-center text-sm text-muted">
		A matrix needs at least two {meta.matrixBy === 'ram' ? 'RAMs' : 'sets of Legends'} with decks; this
		period has {groups.length}.
	</p>
{:else}
	<!-- A dense matrix is wider and taller than the screen, so it scrolls both ways in its own box, and its column
	     headers and row labels stay in view on the sides they scroll away from. -->
	<div
		class="mt-4 overflow-x-auto md:mt-6 {dense
			? 'max-h-[75dvh] overflow-y-auto md:max-h-[85dvh]'
			: ''}"
	>
		<table
			class="mx-auto w-full table-fixed border-separate border-spacing-0.5 text-center md:w-auto md:table-auto md:border-spacing-1.5"
			style:min-width={dense ? `${5.25 + groups.length * 2.25}rem` : undefined}
		>
			<thead>
				<tr>
					<th
						class="w-9 min-w-9 text-center font-mono text-[10px] font-normal text-muted uppercase md:w-16 md:min-w-16 md:text-[11px] {dense
							? 'sticky top-0 left-0 z-30 bg-void'
							: ''}"
						title="Win rate against every other deck, not only those drawn here">Win</th
					>
					<th
						class="w-12 text-left font-mono text-[10px] font-normal text-muted uppercase md:text-[11px] {dense
							? 'sticky top-0 left-[2.5rem] z-30 bg-void md:left-[4.75rem]'
							: ''} {dense
							? meta.matrixBy === 'ram'
								? 'md:w-28 md:min-w-28'
								: 'md:w-56 md:min-w-56'
							: 'md:w-64'}"
						><span class="md:hidden">Share</span><span class="hidden md:inline">Deck · share</span
						></th
					>
					{#each groups as group (group.key)}
						<th
							class="align-bottom font-normal {dense
								? 'sticky top-0 z-20 bg-void md:w-[4.5rem] md:min-w-[4.5rem]'
								: 'md:w-24 md:min-w-24'}"
						>
							<svelte:element
								this={decksHref(group) ? 'a' : 'div'}
								rel={decksHref(group) ? 'nofollow' : undefined}
								href={decksHref(group) ?? undefined}
								title={decksHref(group) ? `${label(group)}: its decks` : label(group)}
								class="block rounded-lg px-0 py-1.5 hover:bg-shell md:px-1"
							>
								{#if meta.matrixBy === 'ram'}
									<RamCode ram={group.key} class="text-[11px] md:text-base" />
								{:else}
									<LegendTrio
										legends={group.legends}
										sizes="64px"
										artClass="w-full ring-1 ring-void"
										class="mx-auto w-full flex-col -space-y-[85%] {dense ? 'max-w-12' : 'max-w-16'}"
									/>
								{/if}
							</svelte:element>
						</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each groups as row (row.key)}
					{@const overall = meta.matrixTotals.find((t) => t.key === row.key)}
					<tr>
						<td
							class="rounded-lg bg-shell text-center font-mono {dense ? 'sticky left-0 z-10' : ''}"
							title="{label(row)}: {overall?.matches ?? 0} matches against every other deck"
						>
							<span class="text-xs text-bright md:text-base"
								>{percent(overall?.winRate ?? null)}</span
							>
							<span class="hidden text-[11px] text-muted md:block">n={overall?.matches ?? 0}</span>
						</td>
						<th
							class="rounded-lg bg-shell text-left font-normal hover:bg-surface {dense
								? 'sticky left-[2.5rem] z-10 md:left-[4.75rem]'
								: ''}"
						>
							<svelte:element
								this={decksHref(row) ? 'a' : 'div'}
								rel={decksHref(row) ? 'nofollow' : undefined}
								href={decksHref(row) ?? undefined}
								title={decksHref(row) ? `${label(row)}: its decks` : label(row)}
								class="flex flex-col items-start gap-0.5 p-1.5 md:gap-2 md:p-2.5 {dense &&
								meta.matrixBy === 'ram'
									? ''
									: 'md:flex-row md:items-center'}"
							>
								{#if meta.matrixBy !== 'ram'}
									<LegendTrio
										legends={row.legends}
										artClass="w-4 ring-1 ring-void md:w-7"
										class="-space-x-1.5 md:-space-x-2"
									/>
								{/if}
								<span class="min-w-0">
									{#if meta.matrixBy === 'ram'}
										<RamCode ram={row.key} class="block text-[13px] md:text-base" />
									{:else}
										<span
											class="hidden truncate text-sm text-bright md:block {dense ? 'md:w-44' : ''}"
											>{legendNames(row.legends)}</span
										>
									{/if}
									<span class="font-mono text-[10px] text-muted md:text-[11px]"
										>{percent(row.share)}<span class="hidden md:inline"
											>{` · ${row.decks}${dense ? '' : ' decks'}`}</span
										></span
									>
								</span>
							</svelte:element>
						</th>
						{#each groups as col (col.key)}
							{@const cell = cellAt(row.key, col.key)}
							{@const on = tapped?.a === row.key && tapped?.b === col.key}
							<td
								class="h-12 rounded-md font-mono md:h-[4.5rem] md:rounded-lg {on
									? 'outline-2 outline-bright'
									: ''}"
								style:background={row.key === col.key
									? 'transparent'
									: background(cell?.winRate ?? null, cell?.matches ?? 0)}
								title={cellTitle(row, col, cell)}
							>
								{#if row.key === col.key}
									<span class="text-edge">—</span>
								{:else if cell && cell.matches > 0}
									{#if phone.current}
										<button
											class="size-full text-[11px] text-bright"
											aria-label="{label(row)} vs {label(col)}: {percent(
												cell.winRate
											)} over {cell.matches} matches"
											onclick={() => (tapped = { a: row.key, b: col.key })}
											>{percent(cell.winRate)}</button
										>
									{:else}
										<svelte:element
											this={cellHref(row.key, col.key) ? 'a' : 'div'}
											rel={cellHref(row.key, col.key) ? 'nofollow' : undefined}
											href={cellHref(row.key, col.key) ?? undefined}
											class="block [text-shadow:0_1px_2px_rgb(0_0_0/0.45)] {cellHref(
												row.key,
												col.key
											)
												? 'hover:underline'
												: ''}"
										>
											<span class="text-base text-bright">{percent(cell.winRate)}</span>
											<span class="block text-[11px] text-bright/85">n={cell.matches}</span>
										</svelte:element>
									{/if}
								{:else}
									<span class="text-xs text-edge">·</span>
								{/if}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>

	<!-- Phones only: the match count the cells have no room for, for the cell last tapped. -->
	<p class="mt-3 min-h-10 font-mono text-xs text-muted md:hidden" aria-live="polite">
		{#if tapped && detail}
			<span class="text-bright">{named(tapped.a)}</span> vs
			<span class="text-bright">{named(tapped.b)}</span>:
			<span class="text-bright">{percent(detail.winRate)}</span> over {detail.matches}
			{detail.matches === 1 ? 'match' : 'matches'}
			{#if cellHref(tapped.a, tapped.b)}
				·
				<a
					href={cellHref(tapped.a, tapped.b)}
					rel="nofollow"
					class="text-neon underline-offset-2 hover:underline">see them →</a
				>
			{/if}
		{:else}
			Tap a cell for the match count behind it.
		{/if}
	</p>
{/if}
