<script lang="ts">
	import { page } from '$app/state';
	import MetaPie from '#lib/components/tournaments/MetaPie.svelte';
	import Pills from '#lib/components/tournaments/Pills.svelte';
	import StageFunnel from '#lib/components/tournaments/StageFunnel.svelte';
	import { href, withParams } from '#lib/tournaments/url.js';

	let { data } = $props();
	const meta = $derived(data.meta);
	const groups = $derived(data.by === 'ram' ? meta.byRam : meta.byLine);
	const unread = $derived(data.event.deckCount - meta.decks);

	/** A deck's decklists at this event: those of its RAM or of its Legends, whichever the page is grouped by. */
	const decklists = (group: { key: string }) =>
		href(`/meta/tournaments/${data.event.id}/decklists`, {
			[data.by === 'ram' ? 'ram' : 'line']: group.key
		});

	const BY = [
		['ram', 'RAM'],
		['line', 'Legends']
	] as const;
</script>

<header class="flex flex-wrap items-end justify-between gap-3 border-b border-edge pb-4">
	<div>
		<h2 class="sr-only">Meta share</h2>
		<p class="font-mono text-xs text-muted">
			What {meta.decks} of this event's {data.event.deckCount} decks played{unread > 0
				? `; ${unread} with Legends we could not read are left out`
				: ''}
		</p>
	</div>
	<Pills
		label="Group by"
		options={BY}
		value={data.by}
		href={(key) => withParams(page.url, { by: key === 'ram' ? null : key })}
	/>
</header>

{#if groups.length === 0}
	<p class="mt-8 text-center text-sm text-muted">No decks with readable Legends to chart.</p>
{:else}
	<div class="mt-6">
		<MetaPie {groups} by={data.by} decks={meta.decks} hrefFor={decklists} />
	</div>
	<h3 class="mt-10 mb-2 font-mono text-xs tracking-wide text-muted uppercase">
		How far each deck got
	</h3>
	<StageFunnel
		{groups}
		by={data.by}
		cutSize={data.event.cutSize}
		players={data.event.playerCount}
		hrefFor={decklists}
	/>
{/if}
