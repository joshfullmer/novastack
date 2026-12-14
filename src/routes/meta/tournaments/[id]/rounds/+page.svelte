<script lang="ts">
	// Rounds: the event as it happened. Pick a round (`?round=`, so a link names one) to see its tables,
	// each side's Legends and the game score; the final standings sit beside it, not on top.
	import { page } from '$app/state';
	import LegendTrio from '#lib/components/tournaments/LegendTrio.svelte';
	import type { MatchView, RoundView } from '#lib/tournaments/event-view.js';
	import { legendNames } from '#lib/tournaments/present.js';

	import Pager from '#lib/components/tournaments/Pager.svelte';
	import { sectionDetail, sectionOf, type Section } from '#lib/tournaments/event-plan.js';
	import { withParams } from '#lib/tournaments/url.js';

	let { data } = $props();
	const event = $derived(data.event);
	const round = $derived(data.round);
	const matches = $derived(data.matches.rows);
	/** The rounds in the order played, split where a two-day event changes part; one part, unnamed, for any other. */
	const parts = $derived(
		event.rounds.reduce<{ section: Section | null; rounds: RoundView[] }[]>((parts, r) => {
			const section = sectionOf(r, event);
			const last = parts.at(-1);
			if (last && last.section === section) last.rounds.push(r);
			else parts.push({ section, rounds: [r] });
			return parts;
		}, [])
	);

	/** Alone in a match, a player was given a bye, or forfeited it: the one says BYE, the other FORFEIT. */
	const alone = (match: MatchView) =>
		match.kind === 'bye' ? 'BYE' : match.kind === 'forfeit' && !match.b ? 'FORFEIT' : null;
	const won = (match: MatchView, side: 'a' | 'b') =>
		match.kind === 'played' &&
		(side === 'a' ? match.gamesA > match.gamesB : match.gamesB > match.gamesA);
</script>

{#snippet player(match: MatchView, who: 'a' | 'b')}
	{@const side = who === 'a' ? match.a : match.b}
	{#if side}
		{@const legends = side.legends}
		<div
			class="flex min-w-0 items-center gap-2 {who === 'b'
				? 'md:flex-row-reverse md:text-right'
				: ''}"
		>
			<LegendTrio {legends} artClass="w-6 ring-1 ring-void" class="shrink-0 -space-x-2" />
			<span class="min-w-0">
				<span
					class="block truncate text-sm {won(match, who)
						? 'font-semibold text-bright'
						: 'text-body'}"
				>
					{side.name}
				</span>
				<span class="block truncate text-[11px] text-muted">{legendNames(legends) || '—'}</span>
			</span>
		</div>
	{:else}
		<span class="text-sm text-muted">{match.kind === 'forfeit' ? '' : 'bye'}</span>
	{/if}
{/snippet}

<!-- A two-day event's rounds run straight through in Melee; each part (a day, the cut) gets a row of its own, named at
     its left, so a long run of rounds wraps under its name instead of into the next part. -->
<div class="space-y-2" role="group" aria-label="Rounds">
	{#each parts as part (part.section ?? 'rounds')}
		<div class="flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:gap-4">
			{#if part.section}
				<p class="shrink-0 font-mono text-[10px] tracking-wide text-muted uppercase sm:w-44">
					{part.section}
					{#if sectionDetail(part.section, event)}
						<span class="block tracking-normal normal-case"
							>{sectionDetail(part.section, event)}</span
						>
					{/if}
				</p>
			{/if}
			<div class="flex flex-wrap items-center gap-1.5">
				{#each part.rounds as r (r.number)}
					<a
						rel="nofollow"
						href="?round={r.number}"
						aria-current={r.number === round ? 'true' : undefined}
						class="rounded-full border px-3 py-1 font-mono text-xs {r.number === round
							? 'border-neon bg-neon/10 text-bright'
							: 'border-edge text-muted hover:text-body'}"
					>
						{r.name}
					</a>
				{/each}
			</div>
		</div>
	{/each}
</div>

<div class="mt-5 grid gap-6 lg:grid-cols-[1fr_20rem]">
	<div class="min-w-0">
		<ul class="space-y-2">
			{#each matches as match, i (i)}
				<!-- A phone stacks the two players with their own game score beside each; from `md` they sit either side of
			     the score. -->
				<li
					class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-lg border border-edge bg-shell px-3 py-3 md:grid-cols-[1fr_5rem_1fr] md:px-4"
				>
					{@render player(match, 'a')}
					<span class="font-mono text-lg text-bright md:hidden">{alone(match) ?? match.gamesA}</span
					>
					<span class="hidden text-center font-mono md:block">
						{#if alone(match)}
							<span class="text-xs text-muted">{alone(match)}</span>
						{:else}
							<span class="text-bright">{match.gamesA}–{match.gamesB}</span>
							{#if match.kind === 'draw'}
								<span class="block text-[10px] text-muted">draw</span>
							{:else if match.draws > 0}
								<span class="block text-[10px] text-muted">{match.draws} drawn</span>
							{/if}
						{/if}
						{#if match.table}<span class="block text-[10px] text-muted">T{match.table}</span>{/if}
					</span>
					{@render player(match, 'b')}
					<span class="font-mono text-lg text-bright md:hidden"
						>{alone(match) ? '' : match.gamesB}</span
					>
					{#if match.table || match.kind === 'draw' || match.draws > 0}
						<span class="col-span-2 font-mono text-[10px] text-muted md:hidden">
							{[
								match.table ? `Table ${match.table}` : '',
								match.kind === 'draw' ? 'draw' : match.draws > 0 ? `${match.draws} drawn` : ''
							]
								.filter(Boolean)
								.join(' · ')}
						</span>
					{/if}
				</li>
			{:else}
				<li class="p-6 text-center text-sm text-muted">No matches recorded for this round.</li>
			{/each}
		</ul>
		<Pager
			class="mt-4"
			page={data.matches.page}
			pages={data.matches.pages}
			href={(n) => withParams(page.url, { page: n === 1 ? null : n })}
		/>
	</div>

	<aside class="lg:sticky lg:top-20 lg:self-start">
		<h2 class="mb-2 font-mono text-[11px] tracking-wide text-muted uppercase">Final standings</h2>
		<ol class="divide-y divide-edge/60 rounded-lg border border-edge bg-shell text-sm">
			{#each data.finishers as s (s.playerId)}
				<li class="flex items-center gap-2 px-3 py-1.5">
					<span class="w-5 font-mono text-xs text-muted">{s.rank}</span>
					<span class="min-w-0 flex-1 truncate">{s.name}</span>
					<span class="font-mono text-xs text-muted">{s.wins}-{s.losses}-{s.draws}</span>
				</li>
			{/each}
		</ol>
		<a
			href="/meta/tournaments/{event.id}/decklists"
			class="mt-2 block font-mono text-xs text-neon underline-offset-2 hover:underline"
			>All {event.playerCount.toLocaleString('en-US')} standings →</a
		>
	</aside>
</div>
