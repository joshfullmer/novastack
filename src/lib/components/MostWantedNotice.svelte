<script lang="ts">
	/**
	 * What Night City's Most Wanted says about one Card, on its detail page: banned (and since when,
	 * and why), announced-but-not-yet-effective, or lifted. Renders nothing for a card the list has
	 * never held — the shipped state.
	 *
	 * Takes the `Standing` from the page's `load`, not the log: the date it was judged against is the
	 * server's, so the server render and hydration can't disagree about a ban that took effect
	 * between them.
	 */
	import {
		formatEffective,
		HEAT_MEANING,
		MOST_WANTED_POST_URL,
		type Standing
	} from '#lib/cards/most-wanted.js';
	import HeatStars from './HeatStars.svelte';

	let { standing, class: className = '' }: { standing: Standing | null; class?: string } = $props();

	const banned = $derived(standing?.heat != null ? standing : null);
	const upcoming = $derived(standing?.upcoming ?? null);
	const lifted = $derived(
		standing !== null && standing.heat === null && standing.current !== null
			? standing.current
			: null
	);
</script>

{#if banned?.current && banned.heat !== null}
	<section
		aria-label="Ban status"
		data-testid="most-wanted-banned"
		class="rounded-md border border-card-red/60 bg-card-red/10 px-4 py-3 {className}"
	>
		<p class="flex flex-wrap items-center gap-x-2 font-semibold text-card-red uppercase">
			Banned
			<HeatStars heat={banned.heat} />
		</p>
		<p class="mt-1 text-sm text-bright">
			On Night City's Most Wanted since
			<time datetime={banned.current.effectiveOn}
				>{formatEffective(banned.current.effectiveOn)}</time
			>. Not legal in sanctioned play.
		</p>
		<p class="mt-1 text-sm text-body">{banned.current.rationale}</p>
		<p class="mt-1 text-xs text-muted">{HEAT_MEANING[banned.heat]}</p>
		{#if upcoming}
			<p class="mt-2 text-sm text-body" data-testid="most-wanted-upcoming">
				From
				<time datetime={upcoming.effectiveOn}>{formatEffective(upcoming.effectiveOn)}</time>:
				{#if upcoming.heat === null}
					removed from the list.
				{:else}
					<HeatStars heat={upcoming.heat} />.
				{/if}
			</p>
		{/if}
		<p class="mt-2 text-xs text-muted">
			<a href="/banlist" class="text-neon hover:underline">The Ban List</a> ·
			<a
				href={MOST_WANTED_POST_URL}
				target="_blank"
				rel="noopener noreferrer"
				class="text-neon hover:underline">How bans work</a
			>
		</p>
	</section>
{:else if upcoming && upcoming.heat !== null}
	<section
		aria-label="Ban status"
		data-testid="most-wanted-incoming"
		class="rounded-md border border-card-yellow/60 bg-card-yellow/10 px-4 py-3 {className}"
	>
		<p class="flex flex-wrap items-center gap-x-2 font-semibold text-card-yellow uppercase">
			Banned soon
			<HeatStars heat={upcoming.heat} />
		</p>
		<p class="mt-1 text-sm text-bright">
			Joins Night City's Most Wanted on
			<time datetime={upcoming.effectiveOn}>{formatEffective(upcoming.effectiveOn)}</time>. Legal
			until then.
		</p>
		<p class="mt-1 text-sm text-body">{upcoming.rationale}</p>
		<p class="mt-2 text-xs text-muted">
			<a href="/banlist" class="text-neon hover:underline">The Ban List</a>
		</p>
	</section>
{:else if lifted}
	<section
		aria-label="Ban status"
		data-testid="most-wanted-lifted"
		class="rounded-md border border-edge bg-surface px-4 py-3 {className}"
	>
		<p class="text-sm text-body">
			Was on Night City's Most Wanted; removed
			<time datetime={lifted.effectiveOn}>{formatEffective(lifted.effectiveOn)}</time>. Legal again.
			<a href="/banlist" class="text-neon hover:underline">The Ban List</a>
		</p>
	</section>
{/if}
