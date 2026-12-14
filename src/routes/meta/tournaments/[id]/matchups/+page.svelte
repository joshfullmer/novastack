<script lang="ts">
	import MatchupMatrix from '#lib/components/tournaments/MatchupMatrix.svelte';
	import { href } from '#lib/tournaments/url.js';

	let { data } = $props();

	/** The decklists behind a row or a column: this event's, narrowed to that RAM, or that exact set of Legends. */
	const decksOf = (group: { key: string }) =>
		href(`/meta/tournaments/${data.event.id}/decklists`, {
			[data.meta.matrixBy === 'ram' ? 'ram' : 'line']: group.key
		});
</script>

<MatchupMatrix
	meta={data.meta}
	by={data.by}
	phase={data.phase}
	size={data.size}
	decksHref={decksOf}
	cellHref={(a, b) =>
		href(`/meta/tournaments/${data.event.id}/matchups/matches`, {
			by: data.by === 'ram' ? null : data.by,
			rounds: data.phase === 'all' ? null : data.phase,
			size: data.size === 'top' ? null : data.size,
			a,
			b
		})}
/>
