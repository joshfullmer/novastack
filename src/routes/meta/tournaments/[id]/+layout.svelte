<script lang="ts">
	import { page } from '$app/state';
	import Meta from '#lib/components/Meta.svelte';
	import { metaNoindex } from '#lib/meta/launch.js';
	import { eventPlan } from '#lib/tournaments/event-plan.js';
	import { hasEventMatrix } from '#lib/tournaments/meta.js';
	import { formatDate } from '#lib/tournaments/present.js';

	let { data, children } = $props();
	const event = $derived(data.event);
	// The standings fit the screen on a wide one, so every box above them hands its height down.
	const full = $derived(page.data.fullHeight === true);

	const base = $derived(`/meta/tournaments/${event.id}`);
	const views = $derived([
		{ href: base, label: 'Standings' },
		{ href: `${base}/podium`, label: event.hasCut ? 'Bracket' : 'Podium' },
		// What was played, and who beat whom: both need decks, and the matrix a field big enough to fill it.
		...(event.deckCount > 0 ? [{ href: `${base}/meta`, label: 'Meta' }] : []),
		...(event.deckCount > 0 && hasEventMatrix(event.playerCount)
			? [{ href: `${base}/matchups`, label: 'Matchups' }]
			: []),
		{ href: `${base}/rounds`, label: 'Rounds' }
	]);

	const plan = $derived(eventPlan(event));

	/** Melee's own header fields, whichever it gave us, in reading order. */
	const details = $derived(
		[
			event.venue,
			event.tournamentType,
			event.registration,
			event.entryFee,
			event.capacity === null ? null : `${event.playerCount} of ${event.capacity} enrolled`
		].filter((detail): detail is string => detail !== null)
	);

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
				{formatDate(event.startsAt)} · {event.organizer} · {event.playerCount} players · {event
					.rounds.length} rounds · {event.deckCount} decks ·
				<a
					href={event.meleeUrl}
					class="text-neon underline-offset-2 hover:underline"
					rel="noopener noreferrer"
					target="_blank">on Melee</a
				>
			</p>

			{#if event.resultsOnly}
				<!-- Kept for its results alone (`tournaments.results_only`): nobody published a list, so it is in no
				     deck statistic and not in the event list. This page is how a team's results link to it. -->
				<p
					class="mt-3 rounded-md border border-edge bg-surface px-3 py-2 text-sm text-muted"
					role="note"
				>
					No lists were published for this event, so it has standings and matches but no decks, and
					it isn’t counted in the meta.
				</p>
			{/if}

			{#if event.standingsDerived}
				<!-- `tournaments.standings_derived`: the organizer never published the last round's standings, so the ranking
				     was worked out from the matches by Melee's own tiebreaks (`derive.ts`). -->
				<p
					class="mt-3 rounded-md border border-edge bg-surface px-3 py-2 text-sm text-muted"
					role="note"
				>
					The organizer never published the final standings on Melee, so this ranking is worked out
					from the match results using Melee’s own tiebreaks.
				</p>
			{/if}

			{#if plan}
				<!-- A two-day event (`structure.ts`): Melee numbers the rounds straight through and marks no day. -->
				<ol
					class="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs"
					aria-label="How the event was played"
				>
					{#each plan as step, i (step.label)}
						{#if i > 0}<li class="text-muted" aria-hidden="true">→</li>{/if}
						<li class="rounded-md border border-edge bg-surface px-2.5 py-1">
							<span class="font-semibold text-bright">{step.label}</span>
							<span class="text-muted">{step.detail}</span>
						</li>
					{/each}
				</ol>
			{/if}

			{#if details.length > 0 || event.kind !== 'Other'}
				<ul class="mt-3 flex flex-wrap gap-1.5 text-[11px]" aria-label="Event details">
					{#if event.kind !== 'Other'}
						<li class="rounded-full border border-neon-dim bg-neon/10 px-2.5 py-0.5 text-neon">
							{event.kind}
						</li>
					{/if}
					{#each details as detail (detail)}
						<li class="rounded-full border border-edge px-2.5 py-0.5 text-muted">{detail}</li>
					{/each}
				</ul>
			{/if}

			<nav class="mt-4 flex gap-1.5" aria-label="Views">
				{#each views as view (view.href)}
					<a
						href={view.href}
						aria-current={page.url.pathname === view.href ? 'page' : undefined}
						class="rounded-full border px-3 py-1 font-mono text-xs {page.url.pathname === view.href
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
