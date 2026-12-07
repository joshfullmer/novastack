<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import CopyButton from '#lib/components/teams/CopyButton.svelte';
	import ConfirmAction from '#lib/components/teams/ConfirmAction.svelte';
	import RoleBadge from '#lib/components/teams/RoleBadge.svelte';
	import SettingsPanel from '#lib/components/settings/SettingsPanel.svelte';
	import { can } from '#lib/teams/permissions.js';
	import { INVITE_TTL_DAYS } from '#lib/teams/limits.js';
	import { ROLE_BLURB, ROLE_LABEL, TEAM_ROLES } from '#lib/teams/roles.js';
	import type { RosterMember } from '#lib/server/db/team-roster.js';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const team = $derived(data.team);
	const viewers = $derived(data.roster.viewers);
	const isOwner = $derived(can(team.role, 'manage-invites'));
	/**
	 * A form action that keeps the page's own query. A bare `?/name` replaces the whole query string, so
	 * removing someone from page 2 of a search would drop you back on page 1 of everyone.
	 */
	const act = (name: string) => `?/${name}${page.url.search ? `&${page.url.search.slice(1)}` : ''}`;
	const joinUrl = (code: string) => `${page.url.origin}/teams/join/${code}`;

	/** A link to another page of the Viewer list, keeping the search. */
	function viewerPage(n: number) {
		const query = [data.q && `q=${encodeURIComponent(data.q)}`, n > 1 && `page=${n}`]
			.filter(Boolean)
			.join('&');
		return `${page.url.pathname}${query ? `?${query}` : ''}`;
	}

	const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
	const decks = (n: number) => `${n} ${n === 1 ? 'deck' : 'decks'}`;
</script>

{#snippet message(section: string)}
	{#if form?.section === section && form?.message}
		<p class="py-3 text-sm text-card-red" role="alert">{form.message}</p>
	{/if}
	{#if form?.section === section && form?.success}
		<p class="py-3 text-sm text-neon" role="status">{form.success}</p>
	{/if}
{/snippet}

{#snippet person(member: RosterMember)}
	{@const you = member.userId === data.user?.id}
	<li class="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
		<span class="min-w-0 flex-1 truncate text-sm text-bright">
			{member.username}
			{#if you}<span class="text-muted"> (you)</span>{/if}
		</span>

		{#if isOwner}
			<form method="post" action={act('changeRole')} use:enhance class="flex items-center gap-2">
				<input type="hidden" name="userId" value={member.userId} />
				<label class="sr-only" for="role-{member.userId}">Role of {member.username}</label>
				<select
					id="role-{member.userId}"
					name="role"
					value={member.role}
					onchange={(event) => event.currentTarget.form?.requestSubmit()}
					class="rounded-md border border-edge bg-surface px-2 py-1 text-xs text-body focus:border-neon focus:outline-none"
				>
					{#each TEAM_ROLES as role (role)}
						<option value={role}>{ROLE_LABEL[role]}</option>
					{/each}
				</select>
				<noscript><button type="submit" class="text-xs text-neon">Change</button></noscript>
			</form>
			{#if !you}
				<ConfirmAction
					label="Remove"
					confirmLabel="Remove {member.username}"
					action={act('removeMember')}
					fields={{ userId: member.userId }}
				>
					Remove {member.username} from {team.name}?
					{#if member.filedDecks}
						Their {decks(member.filedDecks)} filed here go back to them, unfiled.
					{/if}
				</ConfirmAction>
			{/if}
		{:else}
			<RoleBadge role={member.role} />
		{/if}
	</li>
{/snippet}

<!-- Above every panel: a role changed in Viewers and a Member removed from Competitors both answer here. -->
{#if form?.section === 'members'}
	<div class="-mb-2">{@render message('members')}</div>
{/if}

<SettingsPanel id="owners" title="Owners" description={ROLE_BLURB.owner}>
	<ul class="divide-y divide-edge/60">
		{#each data.roster.owners as member (member.userId)}
			{@render person(member)}
		{/each}
	</ul>
</SettingsPanel>

<SettingsPanel id="competitors" title="Competitors" description={ROLE_BLURB.competitor}>
	{#if data.roster.competitors.length === 0}
		<p class="py-4 text-sm text-muted">No competitors yet.</p>
	{:else}
		<ul class="divide-y divide-edge/60">
			{#each data.roster.competitors as member (member.userId)}
				{@render person(member)}
			{/each}
		</ul>
	{/if}
</SettingsPanel>

<SettingsPanel
	id="viewers"
	title="Viewers ({viewers.total})"
	description={viewers.listed
		? ROLE_BLURB.viewer
		: 'You see who runs the team and who competes on it, and how many viewers there are, but not each other.'}
>
	{#if viewers.listed}
		<!-- A GET form on purpose: a search is a link you can share and go back to, not an action. -->
		<form method="get" class="flex gap-2 py-4" role="search">
			<label class="sr-only" for="viewer-search">Search viewers</label>
			<input
				id="viewer-search"
				name="q"
				value={data.q}
				placeholder="Search viewers"
				autocomplete="off"
				class="min-w-0 flex-1 rounded-md border border-edge bg-surface px-3 py-1.5 text-sm text-body focus:border-neon focus:outline-none"
			/>
			<button
				type="submit"
				class="rounded-md border border-edge px-3 py-1.5 text-sm text-body hover:border-neon-dim hover:text-bright"
				>Search</button
			>
		</form>

		{#if viewers.items.length === 0}
			<p class="py-4 text-sm text-muted">
				{data.q ? 'No viewers match that.' : 'No viewers yet.'}
			</p>
		{:else}
			<ul class="divide-y divide-edge/60">
				{#each viewers.items as member (member.userId)}
					{@render person(member)}
				{/each}
			</ul>
		{/if}

		{#if viewers.pages > 1}
			<nav aria-label="Viewer pages" class="flex items-center justify-between py-4 text-sm">
				{#if viewers.page > 1}
					<a href={viewerPage(viewers.page - 1)} class="text-neon hover:underline">← Previous</a>
				{:else}
					<span></span>
				{/if}
				<span class="text-muted">Page {viewers.page} of {viewers.pages}</span>
				{#if viewers.page < viewers.pages}
					<a href={viewerPage(viewers.page + 1)} class="text-neon hover:underline">Next →</a>
				{:else}
					<span></span>
				{/if}
			</nav>
		{/if}
	{:else if viewers.items.length > 0}
		<ul class="divide-y divide-edge/60">
			{#each viewers.items as member (member.userId)}
				{@render person(member)}
			{/each}
		</ul>
		<p class="py-4 text-sm text-muted">
			and {viewers.total - 1} other {viewers.total - 1 === 1 ? 'viewer' : 'viewers'}.
		</p>
	{/if}
</SettingsPanel>

{#if isOwner && data.invites}
	<SettingsPanel
		id="invites"
		title="Invite people"
		description="One link per person: it works once and expires in {INVITE_TTL_DAYS} days. Send it yourself."
	>
		<form
			method="post"
			action={act('createInvite')}
			use:enhance
			class="flex flex-wrap items-end gap-3 py-4"
		>
			<label class="flex flex-col gap-1 text-sm text-body">
				Join as
				<select
					name="role"
					class="rounded-md border border-edge bg-surface px-3 py-2 text-sm text-body focus:border-neon focus:outline-none"
				>
					{#each TEAM_ROLES as role (role)}
						<option value={role} selected={role === 'viewer'}>{ROLE_LABEL[role]}</option>
					{/each}
				</select>
			</label>
			<button
				type="submit"
				class="rounded-md bg-neon px-3 py-2 text-sm font-medium text-void hover:bg-neon-dim"
				>Create invite link</button
			>
		</form>
		{@render message('invite')}

		{#if data.invites.length > 0}
			<ul class="divide-y divide-edge/60">
				{#each data.invites as invite (invite.code)}
					<li class="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
						<RoleBadge role={invite.role} />
						<input
							readonly
							aria-label="Invite link"
							value={joinUrl(invite.code)}
							onfocus={(event) => event.currentTarget.select()}
							class="min-w-0 flex-1 rounded-md border border-edge bg-surface px-2 py-1 font-mono text-xs text-body"
						/>
						<span class="text-xs text-muted">expires {date.format(invite.expiresAt)}</span>
						<CopyButton text={joinUrl(invite.code)} />
						<ConfirmAction
							label="Revoke"
							action={act('revokeInvite')}
							fields={{ code: invite.code }}
							confirmLabel="Revoke link"
						>
							This link will stop working for whoever has it.
						</ConfirmAction>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="py-4 text-sm text-muted">No open invites.</p>
		{/if}
	</SettingsPanel>
{/if}
