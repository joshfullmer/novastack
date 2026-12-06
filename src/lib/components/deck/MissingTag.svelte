<script lang="ts">
	// "Missing 2": a deck row's own mark that the viewer owns fewer copies than the deck asks for. The
	// same Card-level shortfall as the Collection tab and the editor's total (`#lib/collection/missing.ts`),
	// so a Printing never matters: a retail copy covers a beta ask. Information, not a gate: it sits
	// beside the card and never dims, hides or disables it (`docs/spec/deckbuilder.md` §10.1).
	import type { MissingCard } from '#lib/collection/missing.js';

	let { card, class: className = '' }: { card: MissingCard; class?: string } = $props();
</script>

<span
	class="inline-flex shrink-0 items-center rounded-sm bg-card-red px-1.5 py-px text-[0.65rem]
	leading-tight font-bold tracking-wide whitespace-nowrap text-void uppercase tabular-nums {className}"
	title="You own {card.owned} of {card.needed}"
>
	Missing {card.missing}
</span>
