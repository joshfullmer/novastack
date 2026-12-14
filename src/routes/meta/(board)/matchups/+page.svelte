<script lang="ts">
	import MatchupMatrix from '#lib/components/tournaments/MatchupMatrix.svelte';
	import { periodParams } from '#lib/tournaments/period.js';
	import { href } from '#lib/tournaments/url.js';

	let { data } = $props();

	/** The decks behind a row or a column: the list filtered to that RAM, or that exact set of Legends. */
	const decksOf = (group: { key: string }) =>
		href('/meta/decks', {
			...periodParams(data.period),
			[data.meta.matrixBy === 'ram' ? 'ram' : 'line']: group.key
		});
</script>

<MatchupMatrix
	meta={data.meta}
	by={data.by}
	phase={data.phase}
	size={data.size}
	decksHref={decksOf}
	heading="h1"
/>
