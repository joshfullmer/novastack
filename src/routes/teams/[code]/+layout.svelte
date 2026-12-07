<script lang="ts">
	import { page } from '$app/state';
	import { cn } from '#lib/cn.js';
	import RoleBadge from '#lib/components/teams/RoleBadge.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const base = $derived(`/teams/${data.team.code}`);
	const sections = $derived([
		{ href: base, label: 'Decks' },
		{ href: `${base}/tournaments`, label: 'Tournaments' },
		{ href: `${base}/people`, label: 'People' },
		{ href: `${base}/settings`, label: 'Settings' }
	]);
</script>

<svelte:head>
	<title>{data.team.name} — novastack</title>
</svelte:head>

<!-- Wider than the Account page's `max-w-5xl`, same shape: a section nav beside the panels on a wide screen,
     a strip on a phone (ticket 05's verdict). -->
<div class="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:py-12">
	<a href="/teams" class="text-sm text-muted hover:text-bright">← Teams</a>
	<div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
		<h1 class="text-2xl font-semibold text-bright">{data.team.name}</h1>
		<RoleBadge role={data.team.role} />
	</div>
	<p class="mt-1 text-sm text-muted">
		{#if data.team.runBy}run by {data.team.runBy} ·{/if}
		{data.team.members}
		{data.team.members === 1 ? 'member' : 'members'}
	</p>

	<div class="mt-8 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:items-start lg:gap-12">
		<nav
			aria-label="Team sections"
			class="-mx-4 mb-6 flex gap-1 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:sticky
				lg:top-[calc(var(--spacing-nav)+1.5rem)] lg:m-0 lg:flex-col lg:overflow-visible lg:p-0"
		>
			{#each sections as section (section.href)}
				{@const current =
					page.url.pathname === section.href ||
					(section.href !== base && page.url.pathname.startsWith(`${section.href}/`))}
				<a
					href={section.href}
					aria-current={current ? 'page' : undefined}
					class={cn(
						'shrink-0 rounded-md px-3 py-1.5 text-sm whitespace-nowrap transition-colors hover:bg-surface',
						current ? 'bg-surface text-bright' : 'text-muted hover:text-bright'
					)}>{section.label}</a
				>
			{/each}
		</nav>

		<div class="flex min-w-0 flex-col gap-6">
			{@render children()}
		</div>
	</div>
</div>
