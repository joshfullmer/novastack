<script lang="ts">
	import { enhance } from '$app/forms';
	import ConfirmAction from '#lib/components/teams/ConfirmAction.svelte';
	import SettingRow from '#lib/components/settings/SettingRow.svelte';
	import SettingsPanel from '#lib/components/settings/SettingsPanel.svelte';
	import TextField from '#lib/components/settings/TextField.svelte';
	import { can } from '#lib/teams/permissions.js';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const team = $derived(data.team);
	const decks = (n: number) => `${n} ${n === 1 ? 'deck' : 'decks'}`;
</script>

{#if can(team.role, 'rename-team')}
	<SettingsPanel id="team" title="Team">
		<SettingRow
			id="rename"
			title="Name"
			description="Shown to everyone on the team. It need not be unique."
		>
			<form method="post" action="?/rename" use:enhance class="flex flex-col gap-3">
				<TextField label="Team name" name="name" autocomplete="off" value={team.name} hideLabel />
				{#if form?.section === 'rename' && form?.message}
					<p class="text-sm text-card-red" role="alert">{form.message}</p>
				{/if}
				{#if form?.section === 'rename' && form?.success}
					<p class="text-sm text-neon" role="status">{form.success}</p>
				{/if}
				<button
					type="submit"
					class="w-fit rounded-md bg-neon px-3 py-2 text-sm font-medium text-void hover:bg-neon-dim"
					>Save</button
				>
			</form>
		</SettingRow>
	</SettingsPanel>
{/if}

<SettingsPanel id="membership" title="Your membership">
	<SettingRow
		id="leave"
		title="Leave team"
		description="You stop seeing this team. Your decks stay yours."
	>
		{#if data.onlyOwner}
			<p class="text-sm text-muted">
				You’re the only Owner. Make someone else an Owner on the
				<a href="/teams/{team.code}/people" class="text-neon hover:underline">People</a> page, or delete
				the team.
			</p>
		{:else}
			<div class="flex flex-col gap-3">
				{#if form?.section === 'leave' && form?.message}
					<p class="text-sm text-card-red" role="alert">{form.message}</p>
				{/if}
				<ConfirmAction
					align="start"
					label="Leave team"
					confirmLabel="Leave {team.name}"
					action="?/leave"
				>
					Leave {team.name}?
					{#if data.myFiledDecks > 0}
						Your {decks(data.myFiledDecks)} filed here go back to you, unfiled.
					{/if}
				</ConfirmAction>
			</div>
		{/if}
	</SettingRow>
</SettingsPanel>

{#if can(team.role, 'delete-team')}
	<SettingsPanel id="danger" title="Danger zone" tone="danger">
		<SettingRow
			id="delete-team"
			title="Delete team"
			description="Removes the team, its folders and its invites for everyone. No deck is deleted."
		>
			<div class="flex flex-col gap-3">
				{#if form?.section === 'delete' && form?.message}
					<p class="text-sm text-card-red" role="alert">{form.message}</p>
				{/if}
				<ConfirmAction
					align="start"
					label="Delete team"
					confirmLabel="Delete {team.name}"
					action="?/deleteTeam"
				>
					Delete {team.name} for everyone on it?
					{#if data.allFiledDecks > 0}
						The {decks(data.allFiledDecks)} filed in it go back to their creators, unfiled.
					{/if}
					This can’t be undone.
				</ConfirmAction>
			</div>
		</SettingRow>
	</SettingsPanel>
{/if}
