<script lang="ts">
	/**
	 * A Most Wanted Heat as stars (`most-wanted.ts`). The glyphs are decoration; the label is what a
	 * screen reader gets, since "★★" reads as nothing or as "black star black star".
	 */
	import { heatLabel, heatStars, type Heat } from '#lib/cards/most-wanted.js';

	let { heat, class: className = '' }: { heat: Heat; class?: string } = $props();
</script>

<span class="tracking-wider text-card-yellow {className}" role="img" aria-label={heatLabel(heat)}>
	{heatStars(heat)}
</span>
