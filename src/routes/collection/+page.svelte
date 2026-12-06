<script lang="ts">
	/**
	 * `/collection` — the Collection view. The rail lives in `+layout.svelte`.
	 *
	 * **Every control here is a link.** The ownership pills and "Show all" change nothing but the
	 * URL, so they are `<a href>` rather than buttons: middle-click, open-in-new-tab, Back as
	 * filter-undo, and a copyable address all come free, and there is no second source of truth to
	 * drift. Only the query box stays programmatic, because typing has no single destination until
	 * you stop.
	 *
	 * The cost is a client-side navigation per click, which re-runs the layout's server load — a
	 * session check. That is a fair price here, unlike on `/cards`, where the page is prerendered
	 * and shallow routing keeps filter changes entirely client-side.
	 *
	 * Ownership arrives from `#lib/collection/state.svelte.ts` rather than from a `load`, so the
	 * store stays the single source of truth across every surface; a server-rendered count would
	 * disagree with the steppers the moment one was clicked.
	 */
	import { goto } from '$app/navigation';
	import { dataset } from '#lib/cards/index.js';
	import { collectorNumberSortKey } from '#lib/cards/derive.js';
	import { collection } from '#lib/collection/state.svelte.js';
	import { currentUrl } from '#lib/filters/shallow.js';
	import { test, type Predicate } from '#lib/filters/predicate.js';
	import { PARAM, parseQueryState } from '#lib/filters/state.js';
	import { withFacetEdit } from '#lib/filters/query-edit.js';
	import { inGoal, setProgress } from '#lib/collection/goal.js';
	import { SvelteSet } from 'svelte/reactivity';
	import CardImage from '#lib/components/CardImage.svelte';
	import CollectionRaiseBar from '#lib/components/CollectionRaiseBar.svelte';
	import CollectionWorth from '#lib/components/CollectionWorth.svelte';
	import Meta from '#lib/components/Meta.svelte';
	import QuantityStepper from '#lib/components/QuantityStepper.svelte';
	import QueryEditor from '#lib/components/filters/QueryEditor.svelte';
	import { costOfPrintings } from '#lib/prices/cost.js';
	import { prices } from '#lib/prices/state.svelte.js';
	import CardDetailOverlay from '#lib/components/CardDetailOverlay.svelte';

	let { data } = $props();

	/**
	 * Off Goal printings are hidden unless asked for. In the URL rather than local state, so the
	 * control can be a link and the view survives a reload — and phrased as "show all" so its
	 * default is the *absent* param, matching the printing chooser and the set page's tabs.
	 */
	const ALL_PARAM = 'all';

	/**
	 * The open card's Printing id, in the URL.
	 *
	 * In the URL because a card is a thing you link to and a thing Back should close, and **pushed
	 * shallowly** because opening one changes nothing the server knows: a real navigation here would
	 * re-run the layout's session check and this page's two wantlist queries to show a card the
	 * browser already has. `currentUrl()` is how you read a URL under shallow routing — see
	 * `#lib/filters/shallow.js` for the trap it exists to avoid.
	 */
	const CARD_PARAM = 'card';

	const goal = $derived(collection.goal);

	// What everything you hold is worth at market, every owned Printing counted whether or not it is
	// In Goal (Off Goal is uncounted for Completion, not for ownership). Each Printing is priced at
	// itself, so a retail copy waits for its listing and a French one has none at all — the "N of M"
	// is what keeps that from reading as a complete figure.
	$effect(() => void prices.load());
	const ownedEntries = $derived(
		Object.entries(collection.all).map(([printingId, quantity]) => ({ printingId, quantity }))
	);
	const value = $derived(costOfPrintings(ownedEntries, (id) => prices.quote(id)));
	const ownedOf = (printingId: string) => collection.quantityOf(printingId);

	const showAll = $derived(currentUrl().searchParams.has(ALL_PARAM));
	const openCard = $derived(currentUrl().searchParams.get(CARD_PARAM));

	/**
	 * Opens a card, or swaps which one is open.
	 *
	 * **Opening pushes; swapping replaces.** One history entry per *visit* to the overlay, so Back
	 * always closes it — an entry per printing meant Back walked backwards through the printings you
	 * had looked at before it would let you out.
	 */
	function openDetail(printingId: string) {
		const url = new URL(currentUrl().href);
		const swapping = url.searchParams.has(CARD_PARAM);
		url.searchParams.set(CARD_PARAM, printingId);
		void goto(`${url.pathname}${url.search}`, { shallow: true, replace: swapping });
	}

	/**
	 * Closes by **replacing** the URL rather than going back.
	 *
	 * `history.back()` looked tidier and was wrong: Esc and the backdrop can fire when the entry we
	 * pushed is no longer the current one, and then Back steps somewhere else entirely — it left
	 * `?card=` in the address bar pointing at a card that was no longer open. Replacing states the
	 * outcome we want instead of navigating towards it, and Back still closes an open card, because
	 * the entry behind is the one without the param.
	 */
	function closeDetail() {
		const url = new URL(currentUrl().href);
		if (!url.searchParams.has(CARD_PARAM)) return;

		url.searchParams.delete(CARD_PARAM);
		void goto(`${url.pathname}${url.search}`, { shallow: true, replace: true });
	}

	/**
	 * The same query pipeline `/cards` uses — `QueryEditor` for highlighting and autocomplete,
	 * `parseQueryState` for the parse. Reusing it rather than keeping a plain substring box means
	 * `copies:0`, `rarity>=epic` and `set:` all work here.
	 *
	 * No `browser` guard, unlike `/cards`: that page is prerendered and so cannot touch
	 * `searchParams` at build time, whereas this subtree is `prerender = false`.
	 */
	const queryState = $derived(parseQueryState(currentUrl().searchParams, dataset));

	/** A URL with some params changed and everything else — including `?q=` — left alone. */
	function urlWith(changes: { q?: string; all?: boolean }): string {
		const url = new URL(currentUrl().href);
		// Never carried along: the open card belongs to the moment, not to the filter you just set.
		url.searchParams.delete(CARD_PARAM);

		if (changes.q !== undefined) {
			// An absent param, never an empty one: one canonical URL for "no query".
			if (changes.q.trim() === '') url.searchParams.delete(PARAM.query);
			else url.searchParams.set(PARAM.query, changes.q.trim());
		}
		if (changes.all !== undefined) {
			if (changes.all) url.searchParams.set(ALL_PARAM, '1');
			else url.searchParams.delete(ALL_PARAM);
		}

		return `${url.pathname}${url.search}`;
	}

	/**
	 * The All/Owned/Missing control **is** the query — the same contract chips have on `/cards`
	 * (query-language spec §9). Each pill's href is the query it would produce, and the current
	 * state is read back out of the compiled predicate, so typing `copies:0` by hand lights
	 * "Missing".
	 *
	 * **`copies:`, not `owned:`, because this grid lists Printings.** `owned:` rolls up to the
	 * Card (`#lib/filters/predicate.ts`), so on a row per printing it answers a question nobody
	 * asked: with every Card in the dataset having several printings, owning any one of them made
	 * "Missing" hide the other rows — the set header would offer "Add 11 missing" and the filter
	 * would then show none of them. `copies:0` is per row, and agrees with the veil, the stepper
	 * and both "missing" counts on the page.
	 *
	 * `null` is a real fourth state: `copies<4` is a genuine ownership filter none of the three
	 * represents, and so is a hand-typed `owned:` clause at the other scope. Lighting "All" for
	 * either would be a lie.
	 */
	const ownedFilter = $derived.by((): 'all' | 'owned' | 'missing' | null => {
		const leaves = countLeaves(queryState.predicate, 'copies');
		if (leaves.length > 1) return null;
		if (leaves.length === 0) {
			return countLeaves(queryState.predicate, 'owned').length === 0 ? 'all' : null;
		}

		const [leaf] = leaves;
		if (leaf.min === 1 && leaf.max === null) return 'owned';
		if (leaf.min === 0 && leaf.max === 0) return 'missing';
		return null;
	});

	function countLeaves(
		predicate: Predicate,
		field: 'copies' | 'owned'
	): Extract<Predicate, { kind: 'numeric' }>[] {
		switch (predicate.kind) {
			case 'and':
			case 'or':
				return predicate.children.flatMap((child) => countLeaves(child, field));
			case 'not':
				return countLeaves(predicate.child, field);
			case 'numeric':
				return predicate.field === field ? [predicate] : [];
			default:
				return [];
		}
	}

	function ownedFilterHref(state: 'all' | 'owned' | 'missing'): string {
		// Span-based, so it rewrites only ownership's own clause and leaves the rest of the query.
		return urlWith({ q: withFacetEdit(queryState.source, dataset, { facet: 'copies', state }) });
	}

	let queryTimer: ReturnType<typeof setTimeout> | undefined;

	function onSource(next: string) {
		// Debounced and history-replacing, matching `/cards`: one entry per pause in typing rather
		// than one per keystroke. The pills push instead, so Back undoes a filter.
		//
		// **`shallow: true` is load-bearing, not an optimisation.** SvelteKit resets focus to
		// `<body>` after every real navigation (its own a11y behaviour), so with a plain `goto` this
		// box lost focus 200ms after each pause in typing — mid-query, with the autocomplete popup
		// torn down under the caret. Shallow routing doesn't touch focus, and nothing here wants a
		// real navigation anyway: `?q=` is read back out of `currentUrl()` and applied client-side,
		// and this route's load never looks at `searchParams` — the same reasoning `openDetail` and
		// `closeDetail` above are already written up with.
		clearTimeout(queryTimer);
		queryTimer = setTimeout(
			() => void goto(urlWith({ q: next }), { shallow: true, replace: true }),
			200
		);
	}

	/**
	 * Every Printing, grouped by Set and ordered by printed Collector Number — the order the
	 * physical set is in, so it matches the cards in your hand and keeps a Card's printings
	 * adjacent. Off Goal printings stay listed unless hidden: uncounted is not untracked.
	 */
	const groups = $derived(
		dataset.sets
			.map((set) => ({
				set,
				rows: dataset.cards
					.flatMap((card) => card.printings.map((printing) => ({ card, printing })))
					.filter((row) => row.printing.setId === set.id)
					.filter((row) => showAll || inGoal(row.printing, goal))
					// `test` per (card, printing) rather than `evaluate`, which returns one match per
					// Card with a witness printing. This grid lists Printings, so a printing-level
					// clause like `set:` or `rarity:` has to filter the rows themselves.
					.filter((row) => test(queryState.predicate, dataset, row.card, row.printing, ownedOf))
					.sort((a, b) => {
						const [aNumber, aText] = collectorNumberSortKey(a.printing.collectorNumber);
						const [bNumber, bText] = collectorNumberSortKey(b.printing.collectorNumber);
						return aNumber - bNumber || aText.localeCompare(bText);
					})
			}))
			.filter((group) => group.rows.length > 0)
	);

	const shown = $derived(groups.reduce((sum, group) => sum + group.rows.length, 0));

	/**
	 * "Add all missing" per Set, over **what is currently shown** rather than the whole Set — so it
	 * composes with the query and the goal instead of quietly ignoring them. A button rather than a
	 * link, unlike the filters: this one changes data, and a link that mutates on GET is the thing
	 * you are not supposed to build.
	 */
	function addAllMissing(printingIds: readonly string[]) {
		const missing = printingIds.filter((id) => collection.quantityOf(id) === 0);
		if (missing.length === 0) return;
		void collection.setMany(new Map(missing.map((id) => [id, 1])));
	}

	// ---------------------------------------------------------------------------------------------
	// Wanting

	/**
	 * What's already on the Wantlist: the server's list, plus anything added since.
	 *
	 * The two are kept separate and merged rather than seeding one set from `data`, so a later
	 * invalidation can't drop this session's additions — and the derived union means no stale
	 * snapshot of `data` either. Local rather than re-invalidating per click: a want is a small,
	 * certain write, and re-running the load would re-render a 332-tile grid to learn one thing it
	 * was just told.
	 */
	const addedToWantlist = new SvelteSet<string>();
	const wanted = $derived(new SvelteSet([...data.wanted, ...addedToWantlist]));
	let wantFailed = $state(false);

	/**
	 * Adds copies to the default Wantlist, or fails visibly.
	 *
	 * Optimistic, and **not** rolled back on failure: an error here means the list may or may not
	 * have the card, and quietly un-marking it would claim more than we know. The message says to
	 * reload, which is the one action that can tell the truth.
	 */
	async function want(printingIds: readonly string[]) {
		const wantlist = data.wantlist;
		if (!wantlist) return;

		const items = printingIds
			.filter((id) => !wanted.has(id))
			.map((printingId) => ({ printingId, quantity: 1 }));
		if (items.length === 0) return;

		for (const item of items) addedToWantlist.add(item.printingId);
		wantFailed = false;

		try {
			const response = await fetch('/api/collection/wantlists', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ wantlistId: wantlist.id, items })
			});
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
		} catch {
			wantFailed = true;
		}
	}

	/**
	 * Every Printing the current query shows — what "Raise shown to N" acts on. Always under the
	 * endpoint's 1000-item bulk ceiling: the whole dataset is 864 Printings.
	 */
	const shownIds = $derived(groups.flatMap((group) => group.rows.map((row) => row.printing.id)));

	/** Missing *and* not already wanted, among what the current query shows. */
	const wantableShown = $derived(
		groups.flatMap((group) =>
			group.rows
				.map((row) => row.printing.id)
				.filter((id) => collection.quantityOf(id) === 0 && !wanted.has(id))
		)
	);
</script>

<Meta
	title="Collection — novastack"
	description="What you own, counted by printing."
	origin={data.origin}
	path="/collection"
/>

<!-- The title on the left and, on the right, what the Collection is worth — beside the header rather
     than under it, so it is the first thing the eye lands on after the title. It wraps below on a
     narrow screen. -->
<div class="mb-6 flex flex-wrap items-start justify-between gap-x-8 gap-y-5">
	<div class="min-w-0">
		<p class="text-xs font-medium tracking-widest text-neon-dim uppercase">Collection</p>
		<h1 class="mt-1 text-4xl font-bold tracking-tight text-bright">What you own</h1>
		<p class="mt-2 text-sm text-muted tabular-nums">
			{shown} printings shown · always private
		</p>
		{#if collection.status === 'ready' && collection.distinctPrintings === 0}
			<!-- Only someone with nothing recorded sees this: it is the one moment an import is the answer,
			     and it keeps the link out of everyone else's way. -->
			<p class="mt-1 text-sm text-muted">
				Have a spreadsheet or an export?
				<a href="/collection/import" class="text-neon hover:underline">Import it</a>.
			</p>
		{/if}
	</div>

	{#if collection.status === 'ready'}
		<CollectionWorth
			totals={value}
			of={collection.distinctPrintings}
			printingIds={ownedEntries.map((entry) => entry.printingId)}
		/>
	{/if}
</div>

<div
	class="sticky top-nav z-10 -mx-2 mb-8 flex flex-wrap items-center gap-3 bg-void/95 px-2 py-3
		backdrop-blur"
>
	<div class="min-w-56 flex-1">
		<QueryEditor
			id="collection-query"
			value={queryState.source}
			placeholder="Search, or write a query — try copies:0 rarity>=epic"
			warnings={queryState.warnings}
			{onSource}
		/>
	</div>

	<div class="flex overflow-hidden rounded-lg border border-edge">
		{#each ['all', 'owned', 'missing'] as const as option (option)}
			<a
				href={ownedFilterHref(option)}
				aria-current={ownedFilter === option ? 'true' : undefined}
				class="px-4 py-2.5 text-sm capitalize transition-colors {ownedFilter === option
					? 'bg-raised text-bright'
					: 'text-muted hover:text-body'}">{option}</a
			>
		{/each}
	</div>

	<a
		href={urlWith({ all: !showAll })}
		aria-current={showAll ? 'true' : undefined}
		title={showAll ? 'Hide printings outside your collecting goal' : 'Include off-goal printings'}
		class="rounded-lg border px-4 py-2.5 text-sm transition-colors {showAll
			? 'border-neon bg-neon/10 text-neon'
			: 'border-edge text-muted hover:border-neon-dim hover:text-body'}">Show all</a
	>
</div>

<!--
	Where "want" goes, said once at the top rather than implied by every tile's button. A collector
	filtering to `copies:0 rarity>=epic` and then wanting the lot needs to know which list they're
	filling, and the bulk action is right next to the query that defines "the lot".
-->
{#if collection.editable}
	<div class="-mt-4 mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted">
		<!-- Beside the per-Set "Add N missing (1×)" rather than replacing it: that one is a shortcut
		     scoped to a single Set's header; this works across every Set the query shows. -->
		<CollectionRaiseBar
			printingIds={shownIds}
			{ownedOf}
			onApply={(plan) => void collection.setMany(plan)}
		/>

		{#if data.wantlist}
			<span>
				Wants go to
				<a href="/collection/wantlists/{data.wantlist.id}" class="text-body hover:text-neon"
					>{data.wantlist.name}</a
				>
			</span>

			{#if wantableShown.length > 0}
				<button
					type="button"
					onclick={() => void want(wantableShown)}
					class="rounded-full border border-edge px-2.5 py-0.5 transition-colors
						hover:border-neon-dim hover:text-neon">Want {wantableShown.length} missing shown</button
				>
			{/if}

			<a href="/collection/wantlists" class="text-muted/70 hover:text-neon">Change</a>
		{:else}
			<span>
				<a href="/collection/wantlists" class="text-body hover:text-neon">Start a wantlist</a>
				to mark cards you're hunting for from here.
			</span>
		{/if}

		{#if wantFailed}
			<!-- Deliberately not self-clearing, and not rolled back: after a failed write the list may
			     or may not have the card, and only a reload can say. -->
			<span class="text-card-red">Couldn't reach the wantlist — reload to see where it got to.</span
			>
		{/if}
	</div>
{/if}

{#if groups.length === 0}
	<p class="mt-16 text-center text-muted">Nothing matches those filters.</p>
{/if}

{#each groups as group (group.set.id)}
	{@const setStats = setProgress(dataset.cards, group.set.id, goal, ownedOf)}
	<section class="mb-10">
		<div class="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
			<h2 class="font-mono text-sm text-neon-dim">{group.set.printed}</h2>
			<span class="text-sm text-muted">{group.set.name}</span>
			{#if setStats.total === 0}
				<span class="ml-auto font-mono text-xs text-muted/60">off goal</span>
			{:else}
				<span class="ml-auto font-mono text-xs text-muted tabular-nums"
					>{setStats.owned}/{setStats.total}</span
				>
			{/if}

			{#if collection.editable}
				{@const missing = group.rows.filter((row) => collection.quantityOf(row.printing.id) === 0)}
				{#if missing.length > 0}
					<button
						type="button"
						onclick={() => addAllMissing(group.rows.map((row) => row.printing.id))}
						class="rounded-full border border-edge px-2.5 py-0.5 text-xs text-muted
							transition-colors hover:border-neon-dim hover:text-neon">Add {missing.length} missing (1×)</button
					>
				{/if}
			{/if}
		</div>

		<ul class="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-7 xl:grid-cols-9">
			{#each group.rows as row (row.printing.id)}
				{@const count = collection.quantityOf(row.printing.id)}
				<li class="group/tile relative" data-printing-tile={row.printing.id}>
					<!--
						A real `<button>` around the art, so the card opens on click, on Enter, and shows up
						in the tab order — the grid's 332 tiles were previously inert, which `TODO.md` had
						recorded as the gap this closes. The stepper and the want button sit above it as
						siblings, so their clicks never reach this.

						Veiled rather than dimmed when you own none: see `card-veil` in `layout.css`.
					-->
					<button
						type="button"
						onclick={() => openDetail(row.printing.id)}
						aria-label="{row.card.name} — {row.printing.collectorNumber} details"
						class="block w-full overflow-hidden rounded-lg"
						class:card-veil={count === 0}
					>
						<CardImage
							printingId={row.printing.id}
							thumbhash={row.printing.thumbhash}
							color={row.card.color}
							alt={row.card.name}
							sizes="170px"
							class="rounded-lg"
						/>
					</button>
					<span
						class="pointer-events-none absolute top-1.5 right-1.5 rounded bg-void/90 px-1.5 py-0.5
							font-mono text-[0.6rem] text-muted tabular-nums">{row.printing.collectorNumber}</span
					>
					{#if !inGoal(row.printing, goal)}
						<span
							class="pointer-events-none absolute inset-x-1.5 top-8 rounded bg-void/80 px-1 py-0.5
								text-center font-mono text-[0.55rem] tracking-wide text-muted uppercase">off goal</span
						>
					{/if}
					<div class="pointer-events-none absolute bottom-1 left-1">
						<QuantityStepper printingId={row.printing.id} label={row.card.name} />
					</div>

					{#if collection.editable && data.wantlist}
						{@const onList = wanted.has(row.printing.id)}
						<!--
							Bottom-right, opposite the stepper, and hidden until hover unless it's already
							wanted — the same restraint the stepper learned: a control on every one of 332
							tiles has to earn its ink. Once on the list the marker stays visible, because
							that's a fact about the card rather than an action you might take.

							Built as the stepper's badge is — same border, fill, radius and padding around a
							`size-5` glyph — so the two read as one family sitting in opposite corners rather
							than two unrelated controls. An **SVG star, not `★`/`☆`**: a glyph's ink sits
							inside a line box that isn't centred on it, which is the exact thing that made
							the stepper's `+`/`−` look off-centre until they became strokes. Filled versus
							outlined says which state it's in without relying on colour alone.
						-->
						<button
							type="button"
							onclick={() => void want([row.printing.id])}
							disabled={onList}
							aria-label={onList
								? `${row.card.name} is on your wantlist`
								: `Add ${row.card.name} to your wantlist`}
							title={onList ? 'On your wantlist' : 'Add to wantlist'}
							class="absolute right-1 bottom-1 grid place-items-center rounded-md border
								bg-void/95 px-1.5 py-1 shadow-sm backdrop-blur-sm transition-opacity {onList
								? 'border-neon/60 text-neon opacity-100'
								: 'border-edge text-muted opacity-0 group-hover/tile:opacity-100 hover:border-neon-dim hover:text-neon focus-visible:opacity-100'}"
						>
							<svg
								viewBox="0 0 20 20"
								class="size-5"
								aria-hidden="true"
								fill={onList ? 'currentColor' : 'none'}
								stroke="currentColor"
								stroke-width="1.4"
								stroke-linejoin="round"
							>
								<path
									d="M10 2.75 12.35 7.6l5.15.72-3.75 3.6.9 5.08L10 14.6l-4.65 2.4.9-5.08-3.75-3.6 5.15-.72z"
								/>
							</svg>
						</button>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/each}

<!--
	One overlay for the whole grid, driven by the URL rather than by per-tile state: 332 tiles
	should not each carry a dialog, and the card that's open is a property of the page's address.
-->
<CardDetailOverlay
	printingId={openCard}
	{ownedOf}
	wanted={openCard ? wanted.has(openCard) : false}
	wantlistName={data.wantlist?.name ?? null}
	onWant={(printingId) => void want([printingId])}
	onClose={closeDetail}
	onShowPrinting={openDetail}
/>
