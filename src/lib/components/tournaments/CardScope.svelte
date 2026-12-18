<script lang="ts">
	// What a card view is about: every deck, one RAM, or one set of Legends. Each choice is a link to the page
	// with that scope made (`href`), so it lives in the address like the rest of a view.
	import { legendNames } from '#lib/tournaments/present.js';
	import LegendTrio from './LegendTrio.svelte';
	import RamCode from './RamCode.svelte';

	let {
		lines,
		rams,
		line,
		ram,
		href
	}: {
		/** The most-played Legend lines, with the Legends of each. */
		lines: readonly { key: string; legends: readonly string[]; decks: number }[];
		rams: readonly { ram: string; decks: number }[];
		/** The chosen line or RAM; both null is every deck. */
		line: string | null;
		ram: string | null;
		/** Where a scope goes: the current view with it made. */
		href: (line: string | null, ram: string | null) => string;
	} = $props();

	const all = $derived(line === null && ram === null);
</script>

<a
	rel="nofollow"
	href={href(null, null)}
	aria-current={all ? 'true' : undefined}
	class="block rounded-lg border px-3 py-1.5 text-sm {all
		? 'border-neon bg-neon/10 text-bright'
		: 'border-edge text-muted hover:text-body'}"
>
	All decks
</a>

<h2 class="mt-4 mb-1.5 font-mono text-[11px] tracking-wide text-muted uppercase">RAM</h2>
<div class="flex flex-wrap gap-1.5">
	{#each rams as choice (choice.ram)}
		<a
			rel="nofollow"
			href={href(null, choice.ram)}
			aria-current={ram === choice.ram ? 'true' : undefined}
			title="{choice.decks} decks"
			class="flex items-baseline gap-1.5 rounded-lg border px-2.5 py-1 {ram === choice.ram
				? 'border-neon bg-neon/10'
				: 'border-edge hover:bg-surface'}"
		>
			<RamCode ram={choice.ram} class="text-sm" />
			<span class="font-mono text-[10px] text-muted">{choice.decks}</span>
		</a>
	{/each}
</div>

<h2 class="mt-4 mb-1.5 font-mono text-[11px] tracking-wide text-muted uppercase">Legends</h2>
<ul class="space-y-1">
	{#each lines as choice (choice.key)}
		<li>
			<a
				rel="nofollow"
				href={href(choice.key, null)}
				aria-current={line === choice.key ? 'true' : undefined}
				title={legendNames(choice.legends)}
				class="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 {line === choice.key
					? 'border-neon bg-neon/10'
					: 'border-edge hover:bg-surface'}"
			>
				<LegendTrio
					legends={choice.legends}
					artClass="w-5 ring-1 ring-void"
					class="shrink-0 -space-x-2"
				/>
				<span
					class="min-w-0 flex-1 truncate text-xs {line === choice.key
						? 'text-bright'
						: 'text-body'}"
				>
					{legendNames(choice.legends)}
				</span>
				<span class="font-mono text-[10px] text-muted">{choice.decks}</span>
			</a>
		</li>
	{/each}
</ul>
