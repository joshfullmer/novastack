<script lang="ts">
	// An event's meta share as a donut, with the same numbers beside it as a list: the chart is a glance, the list
	// is what a screen reader, a colour-blind reader and anyone wanting the count get. Decks are grouped by RAM (as
	// players name them) or by their Legends; the biggest groups get a slice each and the rest are one "Other".
	import LegendTrio from '#lib/components/tournaments/LegendTrio.svelte';
	import RamCode from '#lib/components/tournaments/RamCode.svelte';
	import type { GroupStat } from '#lib/tournaments/meta.js';
	import { cssPaint, NEUTRAL, stopsFor } from '#lib/tournaments/colours.js';
	import { pieSlices, sliceChord } from '#lib/tournaments/pie.js';
	import { ramLabel, ramShorthand } from '#lib/tournaments/ram.js';
	import { legendNames, RAM_PER_LEGEND } from '#lib/tournaments/present.js';

	let {
		groups,
		by,
		decks,
		limit = 8,
		hrefFor = () => null
	}: {
		/** Most-played first, as `getMeta` returns them. */
		groups: readonly GroupStat[];
		by: 'ram' | 'line';
		/** Decks the shares are of: the ones whose group could be read. */
		decks: number;
		limit?: number;
		/** Where a group's slice and row go (its decks), or null for no link. */
		hrefFor?: (group: GroupStat) => string | null;
	} = $props();

	const byKey = $derived(new Map(groups.map((group) => [group.key, group])));
	const slices = $derived(
		pieSlices(
			groups.map((group) => ({ key: group.key, decks: group.decks })),
			limit
		).map((slice, i) => ({
			...slice,
			group: slice.key === null ? undefined : byKey.get(slice.key),
			// A RAM wears its own colours as a gradient along the slice, the way a Trends line does; a set of
			// Legends, and the grey "Other", are one plain colour.
			stops: slice.key === null ? [{ color: NEUTRAL, at: 0 }] : stopsFor(by, slice.key, i),
			chord: sliceChord(slice.start, slice.end)
		}))
	);

	const name = (group: GroupStat) =>
		by === 'ram'
			? (ramShorthand(group.key, RAM_PER_LEGEND) ?? ramLabel(group.key))
			: legendNames(group.legends);
	// The slice (by index) under the pointer, in the chart or in the list: the other is lit to match, and the
	// middle of the ring says which deck it is. Pointer-only polish; the list is the accessible form.
	let active = $state<number | null>(null);
	const current = $derived(active === null ? undefined : slices[active]);
	const dim = (i: number) => active !== null && active !== i;

	// "Other" opens onto the groups inside it, as rows under it; the chart keeps its one grey slice.
	let open = $state(false);
	const otherAt = $derived(slices.findIndex((s) => s.key === null));
	const rest = $derived.by(() => {
		const named = new Set(slices.flatMap((s) => (s.key === null ? [] : [s.key])));
		return groups.filter((group) => group.decks > 0 && !named.has(group.key));
	});
	const total = $derived(groups.reduce((n, group) => n + group.decks, 0));

	const percent = (share: number) => `${Math.round(share * 1000) / 10}%`;
	const summary = $derived(
		`Meta share of ${decks} decks: ` +
			slices
				.map((s) => `${s.group ? name(s.group) : `Other (${s.groups})`} ${percent(s.share)}`)
				.join(', ')
	);
</script>

{#snippet label(group: GroupStat)}
	<svelte:element
		this={hrefFor(group) ? 'a' : 'span'}
		href={hrefFor(group) ?? undefined}
		rel={hrefFor(group) ? 'nofollow' : undefined}
		title={hrefFor(group) ? 'See these decklists' : undefined}
		class="flex min-w-0 items-center gap-2 {hrefFor(group) ? 'hover:underline' : ''}"
	>
		{#if by === 'ram'}
			<RamCode ram={group.key} class="text-base" />
		{:else}
			<LegendTrio
				legends={group.legends}
				artClass="w-6 ring-1 ring-void"
				class="shrink-0 -space-x-1.5"
			/>
			<span class="truncate text-bright">{name(group)}</span>
		{/if}
	</svelte:element>
{/snippet}

<div class="flex flex-col items-center gap-6 md:flex-row md:items-start md:gap-10">
	<div class="relative w-full max-w-64 shrink-0 md:max-w-72">
		<svg viewBox="-1.02 -1.02 2.04 2.04" role="img" aria-label={summary} class="w-full">
			<defs>
				{#each slices as slice, i (slice.key)}
					{#if slice.stops.length > 1}
						<linearGradient id="pie-{i}" gradientUnits="userSpaceOnUse" {...slice.chord}>
							{#each slice.stops as stop (stop.color)}
								<stop offset="{stop.at * 100}%" stop-color={stop.color} />
							{/each}
						</linearGradient>
					{/if}
				{/each}
			</defs>
			{#each slices as slice, i (slice.key)}
				{@const link = slice.group ? hrefFor(slice.group) : null}
				<!-- A slice is a link to its decks where there is one; the row beside it is the keyboard's way in. -->
				<svelte:element
					this={link ? 'a' : 'g'}
					href={link ?? undefined}
					rel={link ? 'nofollow' : undefined}
					tabindex={link ? -1 : undefined}
				>
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<path
						d={slice.path}
						fill={slice.stops.length > 1 ? `url(#pie-${i})` : slice.stops[0].color}
						stroke="var(--color-void)"
						stroke-width="0.012"
						opacity={dim(i) ? 0.3 : 1}
						class="transition-opacity"
						onpointerenter={() => (active = i)}
						onpointerleave={() => (active = null)}
					>
						<title
							>{slice.group ? name(slice.group) : `Other (${slice.groups} more)`}: {slice.decks}
							{slice.decks === 1 ? 'deck' : 'decks'}, {percent(slice.share)}</title
						>
					</path>
				</svelte:element>
			{/each}
			{#if current}
				<!-- Drawn last so the outline is whole, and out of the pointer's way so the slice keeps the hover. -->
				<path
					d={current.path}
					fill="none"
					stroke="var(--color-bright)"
					stroke-width="0.03"
					stroke-linejoin="round"
					pointer-events="none"
				/>
			{/if}
		</svg>
		<p
			class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-[22%] text-center font-mono"
			aria-hidden="true"
		>
			{#if current}
				{#if current.group && by === 'ram'}
					<RamCode ram={current.group.key} class="text-2xl" />
				{:else}
					<span class="line-clamp-2 text-xs leading-tight text-bright">
						{current.group ? name(current.group) : `Other · ${current.groups}`}
					</span>
				{/if}
				<span class="text-xl text-bright">{percent(current.share)}</span>
				<span class="text-[11px] text-muted uppercase"
					>{current.decks} {current.decks === 1 ? 'deck' : 'decks'}</span
				>
			{:else}
				<span class="text-3xl text-bright">{decks}</span>
				<span class="text-[11px] text-muted uppercase">decks</span>
			{/if}
		</p>
	</div>

	<table class="w-full min-w-0 text-sm md:flex-1">
		<caption class="sr-only">Meta share by {by === 'ram' ? 'RAM' : 'Legends'}</caption>
		<thead>
			<tr class="border-b border-edge text-left font-mono text-[11px] text-muted uppercase">
				<!-- A RAM's slice wears the RAM's own colours, which its letters already show; a set of Legends has
				     no such colours, so its slice is a palette colour the list has to name. -->
				{#if by === 'line'}
					<th class="py-1.5 font-normal"><span class="sr-only">Colour</span></th>
				{/if}
				<th class="py-1.5 font-normal">{by === 'ram' ? 'RAM' : 'Legends'}</th>
				<th class="py-1.5 pl-3 text-right font-normal">Decks</th>
				<th class="py-1.5 pl-8 text-right font-normal">Share</th>
			</tr>
		</thead>
		<tbody>
			{#each slices as slice, i (slice.key)}
				<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
				<tr
					class="border-b border-edge/60 transition-opacity {active === i ? 'bg-shell' : ''} {dim(i)
						? 'opacity-50'
						: ''}"
					onpointerenter={() => (active = i)}
					onpointerleave={() => (active = null)}
				>
					{#if by === 'line'}
						<td class="w-8 py-2 pr-2">
							<span
								class="block h-3 w-6 rounded-sm"
								style:background={cssPaint(slice.stops)}
								aria-hidden="true"
							></span>
						</td>
					{/if}
					<td class="w-full max-w-0 py-2 {by === 'ram' ? 'pl-2' : ''}">
						{#if slice.group}
							{@render label(slice.group)}
						{:else}
							<button
								type="button"
								class="flex items-center gap-1.5 text-muted hover:text-body"
								aria-expanded={open}
								onclick={() => (open = !open)}
							>
								<span
									class="inline-block w-3 text-[10px] transition-transform {open
										? 'rotate-90'
										: ''}"
									aria-hidden="true">▶</span
								>
								Other · {slice.groups}
								{by === 'ram' ? 'RAMs' : 'sets of Legends'}
							</button>
						{/if}
					</td>
					<td class="py-2 pl-3 text-right font-mono text-muted">{slice.decks}</td>
					<td class="py-2 pl-8 text-right font-mono text-bright">{percent(slice.share)}</td>
				</tr>
				{#if slice.key === null && open}
					{#each rest as group (group.key)}
						<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
						<tr
							class="border-b border-edge/60 bg-shell/40 transition-opacity {dim(i)
								? 'opacity-50'
								: ''}"
							onpointerenter={() => (active = otherAt)}
							onpointerleave={() => (active = null)}
						>
							{#if by === 'line'}<td></td>{/if}
							<td class="w-full max-w-0 py-1.5 pl-6">{@render label(group)}</td>
							<td class="py-1.5 pl-3 text-right font-mono text-muted">{group.decks}</td>
							<td class="py-1.5 pl-8 text-right font-mono text-bright"
								>{percent(group.decks / total)}</td
							>
						</tr>
					{/each}
				{/if}
			{/each}
		</tbody>
	</table>
</div>
