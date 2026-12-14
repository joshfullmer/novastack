<script lang="ts">
	// How far each deck got: of its decks, how many made Day 2, the top cut, the top 8 and won. A column is left out
	// when no deck here was at an event that had the stage (a one-day event has no Day 2), and a rate under
	// MIN_DECKS decks is faded: a count, not yet a rate. The most-played groups only; the tail is the board's job.
	import LegendTrio from '#lib/components/tournaments/LegendTrio.svelte';
	import RamCode from '#lib/components/tournaments/RamCode.svelte';
	import { MIN_DECKS, type GroupStat } from '#lib/tournaments/meta.js';
	import { legendNames } from '#lib/tournaments/present.js';

	let {
		groups,
		by,
		limit = 12,
		hrefFor = () => null
	}: {
		/** Most-played first, as `getMeta` returns them. */
		groups: readonly GroupStat[];
		by: 'ram' | 'line';
		limit?: number;
		/** Where a deck's row goes (its decklists), or null for no link. */
		hrefFor?: (group: GroupStat) => string | null;
	} = $props();

	const shown = $derived(groups.slice(0, limit));
	/** The stages worth a column, each with how many of a group's decks reached it and how many could have. */
	const stages = $derived(
		[
			{ label: '→ Day 2', reached: (g: GroupStat) => g.dayTwo, of: (g: GroupStat) => g.dayTwoOf },
			{ label: '→ Cut', reached: (g: GroupStat) => g.cut, of: (g: GroupStat) => g.cutOf },
			{ label: '→ Top 8', reached: (g: GroupStat) => g.top8, of: (g: GroupStat) => g.decks },
			{ label: '→ Won', reached: (g: GroupStat) => g.wins, of: (g: GroupStat) => g.decks }
		].filter((stage) => shown.some((g) => stage.of(g) > 0))
	);
	const percent = (n: number) => `${Math.round(n * 100)}%`;
</script>

<div class="overflow-x-auto">
	<table class="w-full text-sm">
		<caption class="sr-only">How far each deck got</caption>
		<thead>
			<tr class="border-b border-edge font-mono text-[11px] tracking-wide text-muted uppercase">
				<th scope="col" class="py-1.5 pr-3 text-left font-normal">Deck</th>
				<th scope="col" class="px-3 py-1.5 text-right font-normal">Decks</th>
				{#each stages as stage (stage.label)}
					<th scope="col" class="px-3 py-1.5 text-right font-normal">{stage.label}</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each shown as group (group.key)}
				<tr class="odd:bg-shell/60">
					<th scope="row" class="py-2 pr-3 text-left font-normal">
						<svelte:element
							this={hrefFor(group) ? 'a' : 'span'}
							href={hrefFor(group) ?? undefined}
							rel={hrefFor(group) ? 'nofollow' : undefined}
							title={hrefFor(group) ? 'See these decklists' : undefined}
							class="flex items-center gap-3 {hrefFor(group) ? 'hover:underline' : ''}"
						>
							{#if by === 'ram'}
								<RamCode ram={group.key} />
							{:else}
								<LegendTrio
									legends={group.legends}
									sizes="64px"
									artClass="w-8 ring-1 ring-void"
									class="shrink-0 -space-x-3"
								/>
								<span class="truncate text-bright">{legendNames(group.legends)}</span>
							{/if}
						</svelte:element>
					</th>
					<td class="px-3 py-2 text-right font-mono tabular-nums">{group.decks}</td>
					{#each stages as stage (stage.label)}
						{@const of = stage.of(group)}
						<td class="px-3 py-2 text-right font-mono tabular-nums">
							{#if of === 0}
								<span class="text-muted">—</span>
							{:else}
								{stage.reached(group)}<span
									class="ml-1 text-[10px] {of < MIN_DECKS ? 'text-muted/60' : 'text-muted'}"
									title={of < MIN_DECKS ? `Of only ${of} decks` : `Of ${of} decks`}
									>{percent(stage.reached(group) / of)}</span
								>
							{/if}
						</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>
