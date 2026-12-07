<script lang="ts">
	import SettingsPanel from '#lib/components/settings/SettingsPanel.svelte';
	import TeamResultRow from '#lib/components/teams/TeamResultRow.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const date = new Intl.DateTimeFormat('en', { month: 'long', day: 'numeric', year: 'numeric' });
</script>

<svelte:head>
	<title>{data.event.name} — {data.team.name} — novastack</title>
</svelte:head>

<div>
	<a href="/teams/{data.team.code}/tournaments" class="text-sm text-muted hover:text-bright"
		>← Tournaments</a
	>
	<h2 class="mt-2 text-xl font-semibold text-bright">{data.event.name}</h2>
	<p class="mt-1 text-sm text-muted">
		{date.format(data.event.startsAt)} · {data.event.playerCount} players ·
		<a href="/meta/tournaments/{data.event.id}" class="text-neon hover:underline">The whole event</a
		>
	</p>
</div>

<SettingsPanel
	id="played"
	title="What the team played"
	description={data.results.length === 0
		? undefined
		: `${data.results.length} ${data.results.length === 1 ? 'member' : 'members'} at this event.`}
>
	{#if data.results.length === 0}
		<p class="py-4 text-sm text-muted">
			None of the team’s linked Owners or Competitors played this event, or none has linked the name
			they played under.
		</p>
	{:else}
		<ul class="divide-y divide-edge/40">
			{#each data.results as result (result.memberId + result.deckGuid + result.rank)}
				<TeamResultRow {result} />
			{/each}
		</ul>
	{/if}
</SettingsPanel>
