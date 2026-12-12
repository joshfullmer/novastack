<script lang="ts">
	import MatchupMatrix from '#lib/components/tournaments/MatchupMatrix.svelte';

	let { data } = $props();
</script>

<MatchupMatrix meta={data.meta} by={data.by} phase={data.phase} />
