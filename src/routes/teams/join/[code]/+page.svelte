<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import RoleBadge from '#lib/components/teams/RoleBadge.svelte';
	import { signInHref } from '#lib/return-to.js';
	import { ROLE_BLURB } from '#lib/teams/roles.js';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	/** Back here once they have an account: the same link, as a path (`#lib/return-to.ts`). */
	const here = $derived(page.url.pathname);
</script>

<svelte:head>
	<title>Join a team — novastack</title>
	<!-- A capability link: nothing about it belongs in a search index. -->
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="mx-auto flex w-full max-w-md flex-1 flex-col justify-center p-6">
	{#if data.preview}
		<p class="text-sm text-muted">You’re invited to join</p>
		<h1 class="mt-1 text-2xl font-semibold text-bright">{data.preview.teamName}</h1>
		{#if data.preview.runBy}<p class="mt-1 text-sm text-muted">run by {data.preview.runBy}</p>{/if}

		<div class="mt-5 flex items-center gap-3">
			<RoleBadge role={data.preview.role} />
			<p class="text-sm text-muted">{ROLE_BLURB[data.preview.role]}</p>
		</div>

		{#if form?.message}
			<p class="mt-4 text-sm text-card-red" role="alert">{form.message}</p>
		{/if}

		{#if data.user}
			<form method="post" action="?/join" use:enhance class="mt-6">
				<button
					type="submit"
					class="w-full rounded-md bg-neon px-3 py-2 text-sm font-medium text-void hover:bg-neon-dim"
					>Join {data.preview.teamName}</button
				>
			</form>
			<p class="mt-3 text-xs text-muted">Joining as {data.user.username}.</p>
		{:else}
			<p class="mt-6 text-sm text-body">Sign in or create an account to join.</p>
			<div class="mt-3 flex gap-3">
				<a
					href={signInHref(here)}
					class="flex-1 rounded-md bg-neon px-3 py-2 text-center text-sm font-medium text-void hover:bg-neon-dim"
					>Sign in</a
				>
				<a
					href={signInHref(here, '/auth/register')}
					class="flex-1 rounded-md border border-edge px-3 py-2 text-center text-sm font-medium text-body hover:border-neon-dim hover:text-bright"
					>Create account</a
				>
			</div>
		{/if}
	{:else}
		<h1 class="text-xl font-semibold text-bright">This invite isn’t valid</h1>
		<p class="mt-2 text-sm text-muted">
			It may have been used, revoked or expired. Ask whoever sent it for a new one.
		</p>
		<a href="/teams" class="mt-5 text-sm text-neon hover:underline">Go to your teams</a>
	{/if}
</div>
