<script lang="ts">
	import { enhance } from '$app/forms';
	import RoleBadge from '#lib/components/teams/RoleBadge.svelte';
	import TextField from '#lib/components/settings/TextField.svelte';
	import { TEAM_CAP, TEAM_NAME_MAX } from '#lib/teams/limits.js';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	/** Owner and Competitor count toward the cap; a Viewer does not (ticket 01). */
	const running = $derived(data.teams.filter((team) => team.role !== 'viewer').length);
</script>

<svelte:head>
	<title>Teams — novastack</title>
</svelte:head>

<div class="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:py-12">
	<h1 class="text-2xl font-semibold text-bright">Teams</h1>
	<p class="mt-1 text-sm text-muted">
		Share decklists with the people you play with. Nothing a team holds is public.
	</p>

	<div class="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
		<section aria-labelledby="your-teams">
			<h2 id="your-teams" class="sr-only">Your teams</h2>
			{#if data.teams.length === 0}
				<div class="rounded-xl border border-dashed border-edge p-8 text-center">
					<p class="text-body">You aren’t on a team yet.</p>
					<p class="mt-1 text-sm text-muted">Start one, or open an invite link someone sent you.</p>
				</div>
			{:else}
				<ul class="flex flex-col gap-3">
					{#each data.teams as team (team.code)}
						<li>
							<a
								href="/teams/{team.code}"
								class="flex items-center gap-4 rounded-xl border border-edge bg-shell p-4 transition-colors hover:border-neon-dim"
							>
								<div class="min-w-0 flex-1">
									<h3 class="truncate font-medium text-bright">{team.name}</h3>
									<!-- Two teams can share a name; who runs it is what tells them apart. -->
									<p class="truncate text-sm text-muted">
										{#if team.runBy}run by {team.runBy} ·{/if}
										{team.members}
										{team.members === 1 ? 'member' : 'members'}
									</p>
								</div>
								<RoleBadge role={team.role} />
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>

		<section aria-labelledby="new-team" class="rounded-xl border border-edge bg-shell p-5">
			<h2 id="new-team" class="text-base font-semibold text-bright">Start a team</h2>
			<p class="mt-0.5 text-sm text-muted">
				You can be an Owner or Competitor on {TEAM_CAP} teams ({running} used). Viewing is unlimited.
			</p>
			<form method="post" action="?/create" use:enhance class="mt-4 flex flex-col gap-3">
				<TextField label="Team name" name="name" autocomplete="off" value={form?.name} />
				<p class="-mt-1 text-xs text-muted">Up to {TEAM_NAME_MAX} characters. Not unique.</p>
				{#if form?.message}
					<p class="text-sm text-card-red">{form.message}</p>
				{/if}
				<button
					type="submit"
					class="w-fit rounded-md bg-neon px-3 py-2 text-sm font-medium text-void hover:bg-neon-dim"
					>Create team</button
				>
			</form>
		</section>
	</div>
</div>
