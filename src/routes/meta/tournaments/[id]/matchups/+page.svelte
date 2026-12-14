<script lang="ts">
	import MatchupMatrix from '#lib/components/tournaments/MatchupMatrix.svelte';
	import { href } from '#lib/tournaments/url.js';

	let { data } = $props();
</script>

<MatchupMatrix
	meta={data.meta}
	by={data.by}
	phase={data.phase}
	cellHref={(a, b) =>
		href(`/meta/tournaments/${data.event.id}/matchups/matches`, {
			by: data.by === 'ram' ? null : data.by,
			rounds: data.phase === 'all' ? null : data.phase,
			a,
			b
		})}
/>
