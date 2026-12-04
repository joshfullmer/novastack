<script lang="ts">
	/**
	 * The Ban List — Night City's Most Wanted, the cards illegal in sanctioned Organized Play.
	 *
	 * Rich on purpose: every card links to its own page, which carries the dated ban notice, and the
	 * page itself says what the list is, how Heat works and where WeirdCo's own explanation lives
	 * (`MOST_WANTED_POST_URL`). The model is `#lib/cards/most-wanted.ts`; this only lays it out.
	 */
	import {
		formatEffective,
		HEAT_MEANING,
		HEATS,
		MOST_WANTED_POST_URL
	} from '#lib/cards/most-wanted.js';
	import CardImage from '#lib/components/CardImage.svelte';
	import HeatStars from '#lib/components/HeatStars.svelte';
	import Meta from '#lib/components/Meta.svelte';
	import type { BanListCard } from './+page.server';

	let { data } = $props();

	const total = $derived(data.groups.reduce((sum, group) => sum + group.cards.length, 0));
</script>

<Meta
	title="Ban List — novastack"
	description="Night City's Most Wanted: the Cyberpunk TCG cards banned from sanctioned play, by Heat, with when and why."
	origin={data.origin}
	path="/banlist"
/>

{#snippet tile(entry: BanListCard, verb: string)}
	<li data-testid="banlist-card" data-slug={entry.slug}>
		<a
			href="/cards/{entry.slug}"
			class="group flex gap-4 rounded-md border border-edge bg-surface p-3 transition-colors
				hover:border-neon-dim hover:bg-raised"
		>
			<CardImage
				printingId={entry.printingId}
				thumbhash={entry.thumbhash}
				color={entry.color}
				alt=""
				sizes="6rem"
				class="w-24 shrink-0 rounded-md"
			/>
			<div class="min-w-0">
				<p class="font-medium text-bright group-hover:text-neon">{entry.name}</p>
				<p class="text-xs tracking-wide text-muted uppercase">{entry.color} · {entry.cardType}</p>
				<p class="mt-2 text-sm text-body">
					{verb}
					<time datetime={entry.change.effectiveOn}
						>{formatEffective(entry.change.effectiveOn)}</time
					>
				</p>
				<p class="mt-1 text-sm text-muted">{entry.change.rationale}</p>
			</div>
		</a>
	</li>
{/snippet}

<div class="mx-auto max-w-4xl p-6 sm:p-10">
	<h1 class="mb-2 text-3xl font-semibold text-bright">Ban List</h1>
	<p class="mb-1 text-sm tracking-wide text-muted uppercase">Night City's Most Wanted</p>

	<p class="mt-4 text-body">
		A card on Night City's Most Wanted is <strong class="text-bright">banned</strong>: it can't be
		played in sanctioned Organized Play events — Night City Brawls, Showdowns and Edgerunner Open
		Regionals. Decks that contain one still build and save here; they're flagged as not legal.
	</p>
	<p class="mt-3 text-body">
		The list is reviewed halfway between set releases and alongside each new set, and now and then
		with two weeks' notice. Read
		<a
			href={MOST_WANTED_POST_URL}
			target="_blank"
			rel="noopener noreferrer"
			class="text-neon hover:underline">WeirdCo's post on how it works</a
		>.
	</p>

	<section class="mt-8" aria-labelledby="heat-heading">
		<h2 id="heat-heading" class="text-lg font-semibold text-bright">Heat</h2>
		<p class="mt-1 text-sm text-muted">
			Each card gets a Heat, the stars it sits at on the list, showing how likely it is to come
			back. It can change.
		</p>
		<dl class="mt-3 space-y-2">
			{#each [...HEATS].reverse() as heat (heat)}
				<div class="flex gap-3 text-sm">
					<dt class="w-16 shrink-0"><HeatStars {heat} /></dt>
					<dd class="text-body">{HEAT_MEANING[heat]}</dd>
				</div>
			{/each}
		</dl>
	</section>

	{#if total === 0}
		<p
			class="mt-10 rounded-md border border-edge bg-surface px-4 py-6 text-center text-muted"
			data-testid="banlist-empty"
		>
			No cards are banned right now.
		</p>
	{/if}

	{#each data.groups as group (group.heat)}
		{#if group.cards.length > 0}
			<section
				class="mt-10"
				aria-labelledby="heat-{group.heat}"
				data-testid="banlist-heat-{group.heat}"
			>
				<h2
					id="heat-{group.heat}"
					class="flex items-center gap-3 text-lg font-semibold text-bright"
				>
					<HeatStars heat={group.heat} />
					<span class="text-sm font-normal text-muted tabular-nums">{group.cards.length}</span>
				</h2>
				<ul class="mt-3 grid gap-3 sm:grid-cols-2">
					{#each group.cards as entry (entry.slug)}
						{@render tile(entry, 'Banned')}
					{/each}
				</ul>
			</section>
		{/if}
	{/each}

	{#if data.incoming.length > 0}
		<section class="mt-12" aria-labelledby="incoming-heading" data-testid="banlist-incoming">
			<h2 id="incoming-heading" class="text-lg font-semibold text-bright">Banned soon</h2>
			<p class="mt-1 text-sm text-muted">Announced, and legal until the date shown.</p>
			<ul class="mt-3 grid gap-3 sm:grid-cols-2">
				{#each data.incoming as entry (entry.slug)}
					{@render tile(
						entry,
						`${entry.change.heat === null ? '' : '★'.repeat(entry.change.heat) + ' · '}Banned from`
					)}
				{/each}
			</ul>
		</section>
	{/if}
</div>
