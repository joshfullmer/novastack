<script lang="ts">
	import { enhance } from '$app/forms';
	import { deckPath } from '#lib/decks/links.js';
	import SettingsPanel from '#lib/components/settings/SettingsPanel.svelte';
	import TeamFolderPanel from '#lib/components/teams/TeamFolderPanel.svelte';
	import { FOLDER_NAME_MAX } from '#lib/teams/limits.js';
	import { can } from '#lib/teams/permissions.js';
	import { AUDIENCE_LABEL, FOLDER_AUDIENCES } from '#lib/teams/roles.js';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const team = $derived(data.team);
	const manages = $derived(can(team.role, 'create-folder'));
	const decksIn = $derived((folderId: string) =>
		data.decks.filter((deck) => deck.folderId === folderId)
	);
	const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
	/** "+6 cards, −6 cards, new Legend": what the save did, in the order a person scans for it. */
	function summary(change: { plus: number; minus: number; legendsChanged: boolean }) {
		const cards = (n: number) => `${n} ${n === 1 ? 'card' : 'cards'}`;
		return [
			change.plus && `+${cards(change.plus)}`,
			change.minus && `−${cards(change.minus)}`,
			change.legendsChanged && 'new Legend'
		]
			.filter(Boolean)
			.join(', ');
	}
</script>

{#if form?.message}
	<p class="text-sm text-card-red" role="alert">{form.message}</p>
{/if}
{#if form?.success}
	<p class="text-sm text-neon" role="status">{form.success}</p>
{/if}

{#if data.changes.length > 0}
	<SettingsPanel
		id="changes"
		title="Recent changes"
		description="Latest edits to the team’s decks."
	>
		<ul class="divide-y divide-edge/60">
			{#each data.changes as change (change.versionId)}
				<li class="flex flex-wrap items-baseline gap-x-2 py-3 text-sm">
					<span class="text-bright">{change.ownerName}</span>
					<span class="text-muted">changed</span>
					<a
						href="{deckPath({ id: change.deckId, shareCode: change.shareCode })}?tab=history"
						class="text-neon hover:underline">{change.deckName}</a
					>
					<span class="text-muted tabular-nums">{summary(change)}</span>
					<span class="ml-auto text-xs text-muted">{date.format(change.savedAt)}</span>
				</li>
			{/each}
		</ul>
	</SettingsPanel>
{/if}

{#if data.folders.length === 0}
	<div class="rounded-xl border border-dashed border-edge p-8 text-center">
		<p class="text-body">No folders yet.</p>
		<p class="mt-1 text-sm text-muted">
			{manages
				? 'Make a folder, then file your decks in it. Only the team sees them.'
				: 'When the team shares decks with you, they’ll show up here.'}
		</p>
	</div>
{:else}
	{#each data.folders as folder (folder.id)}
		<TeamFolderPanel
			{folder}
			decks={decksIn(folder.id)}
			role={team.role}
			userId={data.user?.id ?? ''}
			unfiled={data.unfiled}
		/>
	{/each}
{/if}

{#if manages}
	<section aria-labelledby="new-folder" class="rounded-xl border border-edge bg-shell p-5 sm:p-6">
		<h2 id="new-folder" class="text-base font-semibold text-bright">New folder</h2>
		<p class="mt-0.5 text-sm text-muted">
			Decks you file stay yours: you can take one back out at any time.
		</p>
		<form
			method="post"
			action="?/createFolder"
			use:enhance
			class="mt-4 flex flex-wrap items-end gap-3"
		>
			<label class="flex min-w-48 flex-1 flex-col gap-1 text-sm text-body">
				Name
				<input
					name="name"
					required
					maxlength={FOLDER_NAME_MAX}
					autocomplete="off"
					class="rounded-md border border-edge bg-surface px-3 py-2 text-sm text-body focus:border-neon focus:outline-none"
				/>
			</label>
			<label class="flex flex-col gap-1 text-sm text-body">
				Shown to
				<select
					name="audience"
					class="rounded-md border border-edge bg-surface px-3 py-2 text-sm text-body focus:border-neon focus:outline-none"
				>
					{#each FOLDER_AUDIENCES as audience (audience)}
						<option value={audience} selected={audience === 'competitors'}
							>{AUDIENCE_LABEL[audience]}</option
						>
					{/each}
				</select>
			</label>
			<button
				type="submit"
				class="rounded-md bg-neon px-3 py-2 text-sm font-medium text-void hover:bg-neon-dim"
				>Create folder</button
			>
		</form>
	</section>
{/if}
