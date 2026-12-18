<script lang="ts">
	import { page } from '$app/state';
	import Meta from '#lib/components/Meta.svelte';
	import { metaNoindex } from '#lib/meta/launch.js';
	import { hasEncryptedLegends } from '#lib/tournaments/encrypted.js';
	import { hasEventMatrix } from '#lib/tournaments/meta.js';
	import { formatDate } from '#lib/tournaments/present.js';

	let { data, children } = $props();
	const event = $derived(data.event);
	// The standings fit the screen on a wide one, so every box above them hands its height down.
	const full = $derived(page.data.fullHeight === true);

	const base = $derived(`/meta/tournaments/${event.id}`);
	const views = $derived([
		{ href: base, label: 'Overview' },
		// What was played, and who beat whom: both need decks, and the matrix a field big enough to fill it.
		...(event.deckCount > 0 ? [{ href: `${base}/meta`, label: 'Meta' }] : []),
		{ href: `${base}/decklists`, label: 'Decklists' },
		// Which Cards the decks that did well ran: needs decks, and says Day 2 or Swiss as the event had them.
		...(event.deckCount > 0 ? [{ href: `${base}/cards`, label: 'Cards' }] : []),
		...(event.deckCount > 0 && hasEventMatrix(event.playerCount)
			? [{ href: `${base}/matchups`, label: 'Matchups' }]
			: []),
		{ href: `${base}/rounds`, label: 'Rounds' },
		// Only where WeirdCo has said who took them home (`encrypted.ts`).
		...(hasEncryptedLegends(event.id) ? [{ href: `${base}/encrypted`, label: 'Encrypted' }] : [])
	]);

	/** The overview is its own address only; any other view owns the pages beneath it (a matchup's matches are Matchups). */
	const current = (href: string) =>
		href === base ? page.url.pathname === base : page.url.pathname.startsWith(href);

	const description = $derived(
		`${event.name}: ${event.playerCount} players, ${event.rounds.length} rounds` +
			(event.deckCount > 0 ? `, ${event.deckCount} decklists.` : '.')
	);
</script>

<!-- `noindex` until Meta is public, and on any filtered view (`metaNoindex`). -->
<Meta
	title="{event.name} — novastack"
	{description}
	origin={data.origin}
	path={page.url.pathname}
	noindex={metaNoindex(page.url)}
/>

<!-- The extra plain wrapper matters: `<main>` (root layout) is a column flex container, and a
     `mx-auto max-w-…` box that is a *direct* flex child has its stretch behaviour disabled. -->
<div class={full ? '2xl:flex 2xl:min-h-0 2xl:flex-1 2xl:flex-col' : ''}>
	<div class="py-6 {full ? '2xl:flex 2xl:min-h-0 2xl:flex-1 2xl:flex-col 2xl:pb-4' : ''}">
		<header class="shrink-0 border-b border-edge pb-4">
			<h1 class="text-2xl font-semibold text-bright">{event.name}</h1>
			<p class="mt-1 font-mono text-xs text-muted">
				{event.kind === 'Other' ? '' : `${event.kind} · `}{formatDate(event.startsAt)} · {event.organizer}
				· {event.playerCount} players · {event.rounds.length} rounds · {event.deckCount} decks ·
				<a
					href={event.meleeUrl}
					class="text-neon underline-offset-2 hover:underline"
					rel="noopener noreferrer"
					target="_blank">on Melee</a
				>
			</p>

			<nav class="mt-4 flex flex-wrap gap-1 sm:gap-1.5" aria-label="Views">
				{#each views as view (view.href)}
					<a
						href={view.href}
						aria-current={current(view.href) ? 'page' : undefined}
						class="rounded-full border px-1.5 py-1.5 font-mono text-[11px] sm:px-3 sm:py-1 sm:text-xs {current(
							view.href
						)
							? 'border-neon bg-neon/10 text-bright'
							: 'border-edge text-muted hover:text-body'}"
					>
						{view.label}
					</a>
				{/each}
			</nav>
		</header>

		<div class="mt-6 {full ? '2xl:flex 2xl:min-h-0 2xl:flex-1 2xl:flex-col' : ''}">
			{@render children()}
		</div>
	</div>
</div>
