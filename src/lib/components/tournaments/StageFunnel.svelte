<script lang="ts">
	// How far each deck got, against how many played it. A deck's share of the field is the first column; each stage
	// after it (Day 2, the cut) is its share of the players who reached it, with a tick on the bar
	// where its share of the field was: a bar past its tick means the deck did better than its numbers, short of it worse.
	// The counts and the rate (44 of 406 made Day 2) are on hover. A stage nobody reached has no column. The most-played
	// groups only (as many as the pie gives a slice); the tail is the board's job.
	import LegendTrio from '#lib/components/tournaments/LegendTrio.svelte';
	import RamCode from '#lib/components/tournaments/RamCode.svelte';
	import { MIN_DECKS, TOP_64, type GroupStat } from '#lib/tournaments/meta.js';
	import { legendNames } from '#lib/tournaments/present.js';

	let {
		groups,
		by,
		limit = 8,
		cutSize = null,
		players = null,
		hrefFor = () => null
	}: {
		/** Most-played first, as `getMeta` returns them: all of them, so a stage's total is the whole event's. */
		groups: readonly GroupStat[];
		by: 'ram' | 'line';
		limit?: number;
		/** How many an event cut to (`Top 16`); null for one that didn't, whose last stage is its top 8. */
		cutSize?: number | null;
		/** How many played; a field of more than 64 has a top 64 to reach, between Day 2 and the cut. */
		players?: number | null;
		/** Where a deck's row goes (its decklists), or null for no link. */
		hrefFor?: (group: GroupStat) => string | null;
	} = $props();

	const shown = $derived(groups.slice(0, limit));
	const sum = (pick: (group: GroupStat) => number) => groups.reduce((n, g) => n + pick(g), 0);
	const field = $derived(sum((g) => g.decks));

	/** The cut is the last stage: the event's own top N, or, for one that never cut, its top 8. */
	const STAGES = $derived([
		{ label: 'Day 2', title: 'made Day 2', reached: (g: GroupStat) => g.dayTwo },
		...(players !== null && players > TOP_64 && (cutSize ?? 8) < TOP_64
			? [
					{
						label: `Top ${TOP_64}`,
						title: `finished in the top ${TOP_64}`,
						reached: (g: GroupStat) => g.top64
					}
				]
			: []),
		cutSize === null
			? { label: 'Top 8', title: 'finished in the top 8', reached: (g: GroupStat) => g.top8 }
			: {
					label: `Top ${cutSize}`,
					title: `made the top ${cutSize}`,
					reached: (g: GroupStat) => g.cut
				}
	]);
	/** The stages somebody reached, each with how many did. */
	const stages = $derived(
		STAGES.map((stage) => ({ ...stage, total: sum(stage.reached) })).filter(
			(stage) => stage.total > 0
		)
	);

	/** A bar is a share of the field; the widest field share here fills half of it, so a deck that doubles its share fills it. */
	const scale = $derived(2 * Math.max(...shown.map((g) => g.decks / (field || 1)), 0.01));
	const width = (share: number) => `${Math.min(1, share / scale) * 100}%`;
	const percent = (share: number) => `${Math.round(share * 100)}%`;
	/** How far past (or short of) its field share a deck's share of a stage is, in points. */
	const points = (delta: number) => {
		const whole = Math.round(delta * 100);
		return `${whole > 0 ? '+' : whole < 0 ? '−' : '±'}${Math.abs(whole)}`;
	};
	/** Under half a point either way is no news; and a deck of a handful says little either way. */
	const tone = (delta: number, decks: number) =>
		Math.abs(delta) < 0.005 || decks < MIN_DECKS
			? 'text-muted'
			: delta > 0
				? 'text-card-green'
				: 'text-card-red';
</script>

<!-- A phone has no room for the columns side by side under a deck's name, so each deck becomes a block:
     its name, then its bars in a row, each labelled. -->
<div class="overflow-x-auto">
	<table class="block w-full text-sm md:table md:min-w-[40rem]">
		<caption class="block pb-2 text-left text-xs text-muted md:table-caption">
			Each bar is the deck's share of the players who got that far; the tick is its share of the
			field. Past the tick, it did better than its numbers.
		</caption>
		<thead class="max-md:hidden">
			<tr class="border-b border-edge font-mono text-[11px] tracking-wide text-muted uppercase">
				<th scope="col" class="py-1.5 pr-3 text-left font-normal">Deck</th>
				<th scope="col" class="px-3 py-1.5 text-left font-normal">Field</th>
				{#each stages as stage (stage.label)}
					<th scope="col" class="px-3 py-1.5 text-left font-normal">→ {stage.label}</th>
				{/each}
			</tr>
		</thead>
		<tbody class="max-md:block">
			{#each shown as group (group.key)}
				{@const fieldShare = group.decks / (field || 1)}
				<tr
					class="grid grid-cols-[repeat(var(--n),minmax(0,1fr))] gap-x-3 gap-y-2 px-2 py-2 odd:bg-shell/60 md:table-row md:p-0"
					style:--n={stages.length > 2 ? 2 : 1 + stages.length}
				>
					<th
						scope="row"
						class="col-span-full pb-1.5 text-left font-normal md:table-cell md:py-2 md:pr-3 md:pb-2"
					>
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
					<td class="md:px-3 md:py-2" title="{group.decks} of {field} decks">
						<span
							class="mb-1 block font-mono text-[10px] tracking-wide text-muted uppercase md:hidden"
							>Field</span
						>
						<div class="h-1.5 rounded-full bg-edge/50">
							<div class="h-full rounded-full bg-muted" style:width={width(fieldShare)}></div>
						</div>
						<p class="mt-1 font-mono text-xs text-bright tabular-nums">
							{percent(fieldShare)} <span class="text-muted">· {group.decks}</span>
						</p>
					</td>
					{#each stages as stage (stage.label)}
						{@const reached = stage.reached(group)}
						{@const share = reached / stage.total}
						<td
							class="md:px-3 md:py-2"
							title="{reached} of {group.decks} {stage.title} ({percent(
								group.decks ? reached / group.decks : 0
							)}); {reached} of the {stage.total} who did"
						>
							<span
								class="mb-1 block font-mono text-[10px] tracking-wide text-muted uppercase md:hidden"
								>→ {stage.label}</span
							>
							<div class="relative h-1.5 rounded-full bg-edge/50">
								<div class="h-full rounded-full bg-neon" style:width={width(share)}></div>
								<!-- Where its share of the field falls on the same scale. -->
								<div
									class="absolute -top-0.5 h-2.5 w-px bg-bright"
									style:left={width(fieldShare)}
									aria-hidden="true"
								></div>
							</div>
							<p class="mt-1 font-mono text-xs tabular-nums">
								<span class="text-bright">{percent(share)}</span>
								<span class={tone(share - fieldShare, group.decks)}
									>{points(share - fieldShare)}</span
								>
								<span class="text-muted">· {reached}</span>
							</p>
						</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>
