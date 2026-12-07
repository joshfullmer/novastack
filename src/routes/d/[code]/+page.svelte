<script lang="ts">
	/**
	 * The read-only deck view — `docs/spec/deckbuilder.md` §7. What a non-owner sees for a
	 * public/unlisted deck, and what an owner sees before dropping into the editor
	 * (`/decks/[id]/edit`). Shares `#lib/decks/deck-state.svelte.js` with the editor purely for its
	 * derived getters (budget, size, RAM violations) — nothing here mutates it.
	 *
	 * Layout is "art-first, split focus" — chosen after a full research pass and 3 competing
	 * prototype variants, reviewed live (`.scratch/decks-view-layout/`, issues 01–04). Its
	 * distinguishing idea: a persistent, always-populated art-preview panel replaces the floating
	 * hover popup the two other variants kept — real layout width, not an overlay, and it never
	 * sits empty (falls back to the first Legend, or the first Main Deck entry, before anything's
	 * been hovered).
	 */
	import { AUDIENCE_LABEL } from '#lib/teams/roles.js';
	import { resolve } from '$app/paths';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { menuPosition } from '#lib/menu-position.js';
	import { SvelteSet, SvelteURLSearchParams } from 'svelte/reactivity';
	import CardImage from '#lib/components/CardImage.svelte';
	import DeckCardList from '#lib/components/deck/DeckCardList.svelte';
	import DeckPreview from '#lib/components/deck/DeckPreview.svelte';
	import DeckSideboard from '#lib/components/deck/DeckSideboard.svelte';
	import DeckStats from '#lib/components/deck/DeckStats.svelte';
	import ViewToggle from '#lib/components/deck/ViewToggle.svelte';
	import { DECK_VIEWS } from '#lib/decks/view.js';
	import { atCost, type CostPick } from '#lib/decks/stats.js';
	import { COLOR_BADGE_IMAGE, COLOR_TEXT } from '#lib/components/color.js';
	import { dataset } from '#lib/cards/index.js';
	import Meta from '#lib/components/Meta.svelte';
	import DeckExportDialog from '#lib/components/DeckExportDialog.svelte';
	import DeckImageDialog from '#lib/components/DeckImageDialog.svelte';
	import DeckCollectionPanel from '#lib/components/DeckCollectionPanel.svelte';
	import GuideBody from '#lib/components/GuideBody.svelte';
	import { collection } from '#lib/collection/state.svelte.js';
	import { missingForDeck } from '#lib/collection/missing.js';
	import DeckPrice from '#lib/components/DeckPrice.svelte';
	import type { Card } from '#lib/cards/schema.js';
	import { COLORS } from '#lib/cards/vocabulary.js';
	import {
		LEGEND_SLOTS,
		MAX_DECK_SIZE,
		MIN_DECK_SIZE,
		SIDEBOARD_SIZE
	} from '#lib/decks/legality.js';
	import { createDeckState } from '#lib/decks/deck-state.svelte.js';
	import { deckToJson, deckToMeleeFormat, deckToOfficialFormat } from '#lib/decks/export.js';
	import { groupDeckEntries } from '#lib/decks/grouping.js';
	import { deckPrinting } from '#lib/decks/printing.js';
	import { SIZE_STATUS_TONE } from '#lib/decks/status-tone.js';
	import { cookieState } from '#lib/cookie-state.svelte.js';

	const legendSlots = Array.from({ length: LEGEND_SLOTS }, (_, index) => index);

	let { data } = $props();

	// svelte-ignore state_referenced_locally
	const deck = createDeckState(data.payload);

	// Shared with the editor (`/decks/[id]/edit`) — "how I like browsing a deck's cards" is one
	// preference, not two. Server-rendered from a cookie (`data.deckView`, read in
	// `+page.server.ts`) rather than `localStorage`: this page isn't prerendered, so the server
	// can pick the right branch on the very first render — no flash, and no need to render the
	// other one just in case.
	// svelte-ignore state_referenced_locally
	const deckView = cookieState('deck-cards-view', data.deckView);

	// Main Deck / Collection / History — a tab, not a stacked section, so Change History (below)
	// never competes with the deck's own card list for vertical space. It lives in `?tab=`, so a
	// reload, Back and a shared link all land on the same tab; the Main Deck is the absence of the
	// param. `page.url`, not `currentUrl()`: these are ordinary navigations, not shallow ones, and
	// the only param `load` reads is `versions`, so switching tabs refetches nothing.
	const TABS = [
		{ id: 'deck', label: 'Main Deck' },
		{ id: 'collection', label: 'Collection' },
		{ id: 'history', label: 'History' }
	] as const;
	type MainTab = (typeof TABS)[number]['id'];

	const mainTab = $derived<MainTab>(
		TABS.find((tab) => tab.id === page.url.searchParams.get('tab'))?.id ?? 'deck'
	);

	/**
	 * A form action's URL, with the current query string carried along. An action URL *replaces* the
	 * page's query, so a bare `?/toggleLike` sent you back to the Main Deck from any other tab. Only
	 * for actions that stay on the page — `duplicate`, `copy` and `delete` redirect away.
	 */
	function actionHref(name: string) {
		const query = page.url.search.slice(1);
		return query ? `?/${name}&${query}` : `?/${name}`;
	}

	/** Keeps whatever else is in the query string; only `tab` changes. */
	function tabHref(tab: MainTab) {
		const params = new SvelteURLSearchParams(page.url.search);
		if (tab === 'deck') params.delete('tab');
		else params.set('tab', tab);
		const query = params.toString();
		return query ? `?${query}` : page.url.pathname;
	}

	/** The History tab with a page more versions, everything else in the query kept. */
	function moreVersionsHref() {
		const params = new SvelteURLSearchParams(page.url.search);
		params.set('versions', String(data.history.length + data.historyPageSize));
		return `?${params}`;
	}

	function cardLabel(slug: string) {
		return dataset.bySlug.get(slug)?.name ?? slug;
	}
	function formatSavedAt(iso: string) {
		return new Date(iso).toLocaleString(undefined, {
			dateStyle: 'medium',
			timeStyle: 'short'
		});
	}

	type HistoryVersion = (typeof data.history)[number];

	/**
	 * The Printing a saved version chose for a card, in whichever pile it sits — a card keeps one
	 * Printing across both. `undefined` means that version followed the Default.
	 */
	function printingIdIn(
		version: Pick<HistoryVersion, 'entries' | 'legends' | 'sideboard'> | undefined,
		slug: string
	): string | undefined {
		if (version === undefined) return undefined;
		return (
			version.entries.find((entry) => entry.cardSlug === slug)?.printingId ??
			version.sideboard.find((entry) => entry.cardSlug === slug)?.printingId ??
			version.legends.find((legend) => legend.cardSlug === slug)?.printingId
		);
	}

	// The newest visible entry starts open — most users land here wanting to see the latest
	// change, not to go hunting for it. `svelte-ignore`: read once for the initial value only,
	// same pattern as `deck` above.
	// svelte-ignore state_referenced_locally
	const expandedVersions = new SvelteSet<string>(
		data.history.length > 0 ? [data.history[0].savedAt] : []
	);
	function toggleExpanded(savedAt: string) {
		if (expandedVersions.has(savedAt)) expandedVersions.delete(savedAt);
		else expandedVersions.add(savedAt);
	}

	type DiffCell = { slug: string; quantity: number };
	type EntryDiffColumns = {
		changed: { left: DiffCell; right: DiffCell; tone: 'red' | 'green' }[];
		removed: DiffCell[];
		added: DiffCell[];
	};
	/**
	 * Left/right are packed independently, not zipped into shared grid rows — an unrelated removed
	 * card and an unrelated added card have no meaningful correspondence, so pairing them by row
	 * (e.g. by alphabetical position) left visible gaps wherever the two sides' counts diverged.
	 * Only `changed` (the same card, before/after) has a real pairing worth aligning.
	 */
	function entryDiffColumns(
		entries: import('#lib/decks/version-diff.js').EntryDiff[]
	): EntryDiffColumns {
		const byName = (a: { slug: string }, b: { slug: string }) =>
			cardLabel(a.slug).localeCompare(cardLabel(b.slug));
		const changed = entries
			.filter((e) => e.kind === 'changed')
			.map((e) => ({
				left: { slug: e.cardSlug, quantity: e.from },
				right: { slug: e.cardSlug, quantity: e.to },
				tone: e.to > e.from ? ('green' as const) : ('red' as const)
			}))
			.sort((a, b) => byName(a.left, b.left));
		const removed = entries
			.filter((e) => e.kind === 'removed')
			.map((e) => ({ slug: e.cardSlug, quantity: e.quantity }))
			.sort(byName);
		const added = entries
			.filter((e) => e.kind === 'added')
			.map((e) => ({ slug: e.cardSlug, quantity: e.quantity }))
			.sort(byName);
		return { changed, removed, added };
	}
	/** Legends have no "changed" case (a slug either is or isn't a Legend) — just two short,
	 * usually equal-length lists, so a naive zip doesn't produce the same gaps `entryDiffColumns`
	 * had to avoid. */
	function legendDiffRows(removed: string[], added: string[]) {
		const rows: { left: string | null; right: string | null }[] = [];
		const max = Math.max(removed.length, added.length);
		for (let i = 0; i < max; i++) rows.push({ left: removed[i] ?? null, right: added[i] ?? null });
		return rows;
	}

	// The preview panel always shows *something* — defaults to the first Legend, or the first
	// Main Deck entry if there's no Legend yet, rather than sitting empty until a hover happens.
	const fallback = $derived(deck.legends[0] ?? deck.entries[0]?.card ?? null);
	let focused = $state<Card | null>(null);
	const shown = $derived(focused ?? fallback);

	const mainGroups = $derived(groupDeckEntries(dataset, deck.entries));
	// A bar on the cost curve narrows the list to that cost; export and the image keep every card.
	let pick = $state<CostPick>(null);
	const shownGroups = $derived(groupDeckEntries(dataset, atCost(deck.entries, pick)));

	// Everything needed to field this list, as the Collection tab and the price panel both read it:
	// the Legends count like any other card, and so does the sideboard (tournament rules §D.1 wants
	// all 7 in hand, so a list short of them isn't one you can play). Concatenated rather than merged;
	// both consumers sum entries naming the same card.
	const listEntries = $derived([
		...deck.legends.map((legend) => ({
			card: legend,
			quantity: 1,
			printingId: deck.printingIdOf(legend)
		})),
		...deck.entries,
		...deck.sideboard
	]);
	const sizeTone = $derived(SIZE_STATUS_TONE[deck.sizeStatus]);
	// Which rows to mark Missing. Only for a viewer who has a Collection: the signed-in hint (set before
	// first paint, `app.html`) keeps a signed-out visitor from firing a request that can only 401. If the
	// hint is stale the load settles on `signed-out` and nothing is marked. Same entries and same Card
	// level rule as the Collection tab, so the tags and the tab never disagree.
	$effect(() => {
		if ('signedIn' in document.documentElement.dataset) void collection.load();
	});
	const missingBySlug = $derived(
		collection.status === 'ready'
			? new Map(
					missingForDeck(listEntries, (id) => collection.quantityOf(id)).cards.map((entry) => [
						entry.card.slug,
						entry
					])
				)
			: undefined
	);

	// Text and image export (`docs/spec/deckbuilder.md` §6) are `DeckExportDialog` and
	// `DeckImageDialog` — both built from what's already on the page; no server route.

	// Width matches the row menu's own `w-40` — `menuPosition` needs it to clamp against,
	// since the panel is positioned via inline `style`, not `absolute right-0`/`left-0`
	// (which broke down once the trigger wasn't guaranteed to be the row's rightmost item, or the
	// row wasn't guaranteed wider than the panel — see `#lib/menu-position.js`).
	const ROW_MENU_WIDTH = 160;

	// Row operations (`docs/spec/deckbuilder.md` §8) reachable from the deck's own view, not
	// just the `/decks` list — owner-only. Rename and visibility are inline, matching the
	// title/badge they replace; duplicate and delete live behind a small "⋯" menu.
	let renaming = $state(false);
	// svelte-ignore state_referenced_locally
	let renameValue = $state(data.deckName);

	let rowMenuOpen = $state(false);
	let rowMenuPos = $state<{ top: number; left: number } | null>(null);
	let deleteDialogEl: HTMLDialogElement;

	function startRename() {
		renameValue = data.deckName;
		renaming = true;
	}
</script>

<!--
	No `image`: a single card is a misleading preview for a deck, and a real per-deck composite
	(deck name + Legends + card grid) needs server-side rendering — satori + a WASM PNG renderer —
	which plausibly exceeds Cloudflare Workers' Free plan 10ms/request CPU cap. Revisit once on
	Paid ($5/mo, 30s-5min cap).
-->
<Meta
	title="{data.deckName} — novastack"
	description="A {deck.totalCards}-card Cyberpunk TCG deck by {data.ownerName}."
	origin={data.origin}
	path="/d/{data.shareCode}"
/>

<!--
	The extra plain wrapper matters: `<main>` (root layout) is a column flex container, and a
	`mx-auto max-w-[…]` box that is a *direct* flex child has its stretch behavior disabled by its
	own auto margins — the box shrink-wraps to content width instead of filling up to `max-w`,
	and that content-dependent width is exactly what made the List/Gallery toggle visibly resize
	the page. `/cards` sidesteps this the same way, with its own plain wrapper div.
-->
<div>
	<div class="mx-auto max-w-[1800px] px-4 py-6 sm:px-6">
		<div class="grid gap-6 lg:grid-cols-[240px_1fr_280px]">
			<!-- Preview panel — `lg:` and up only. Below that, tapping a card already navigates to
			     its own `/cards/[slug]` page (a real `<a>`, not a hover-only preview trigger), so
			     this panel has no mobile equivalent to serve as a substitute for — it was just dead
			     weight pushing the real content down a screen's worth of scroll. -->
			<div class="hidden lg:sticky lg:top-6 lg:block lg:self-start">
				<DeckPreview card={shown} printingId={shown ? deck.printingIdOf(shown) : undefined} />
			</div>

			<!-- Main column -->
			<div class="min-w-0">
				{#if data.teamInfo}
					<p
						class="mb-4 rounded-md border border-neon-dim/60 bg-surface px-3 py-2 text-sm text-body"
						role="note"
					>
						<span class="font-medium text-neon">Team deck.</span>
						Shown to {AUDIENCE_LABEL[data.teamInfo.audience].toLowerCase()} of
						{#if data.teamInfo.teamCode}
							<a href="/teams/{data.teamInfo.teamCode}" class="text-bright hover:underline"
								>{data.teamInfo.teamName}</a
							>{:else}{data.teamInfo.teamName}{/if}, in “{data.teamInfo.folderName}”. It isn’t
						public.
					</p>
				{/if}
				<div class="mb-4 flex flex-wrap items-center justify-between gap-4">
					<div class="min-w-0">
						{#if renaming}
							<form
								method="POST"
								action={actionHref('rename')}
								use:enhance={() => {
									renaming = false;
								}}
							>
								<!-- svelte-ignore a11y_autofocus -->
								<input
									type="text"
									name="name"
									bind:value={renameValue}
									onkeydown={(event) => {
										if (event.key === 'Escape') renaming = false;
									}}
									onblur={(event) => event.currentTarget.form?.requestSubmit()}
									class="w-full rounded border border-edge bg-void px-2 py-1 text-xl font-semibold
										text-bright"
									autofocus
								/>
							</form>
						{:else if data.isOwner}
							<button
								type="button"
								onclick={startRename}
								class="truncate text-left text-xl font-semibold text-bright hover:text-neon"
								>{data.deckName}</button
							>
						{:else}
							<h1 class="truncate text-xl font-semibold text-bright">{data.deckName}</h1>
						{/if}
						<div class="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
							<span>by {data.ownerName}</span>
							<span>·</span>
							{#if data.teamInfo}
								<!-- In a Team Folder: Team-only, whatever the deck's own visibility says (ADR 0005). Not
								     a choice while it is filed, so not a control: taking it out brings the choice back. -->
								<span class="text-neon" title="Take it out of the team folder to choose"
									>Team-only</span
								>
							{:else if data.isOwner}
								<form method="POST" action={actionHref('visibility')} use:enhance>
									<select
										name="visibility"
										value={data.visibility}
										onchange={(event) => event.currentTarget.form?.requestSubmit()}
										class="rounded border border-edge bg-void px-1 py-0.5 text-xs capitalize"
									>
										<option value="private">Private</option>
										<option value="unlisted">Unlisted</option>
										<option value="public">Public</option>
									</select>
								</form>
							{:else}
								<span class="capitalize">{data.visibility}</span>
							{/if}
							<span>·</span>
							{#if data.isOwner}
								<span class="flex items-center gap-1">
									<svg
										viewBox="0 0 20 20"
										class="size-3.5"
										fill="none"
										stroke="currentColor"
										stroke-width="1.5"
									>
										<path
											d="M10 17s-6.5-4.03-6.5-8.5A3.5 3.5 0 0 1 10 6.5a3.5 3.5 0 0 1 6.5 2c0 4.47-6.5 8.5-6.5 8.5Z"
										/>
									</svg>
									{data.likeCount}
								</span>
							{:else}
								<form method="POST" action={actionHref('toggleLike')} use:enhance>
									<input type="hidden" name="liked" value={data.viewerHasLiked} />
									<button
										type="submit"
										class="flex items-center gap-1 rounded-full border border-edge px-2 py-0.5
											hover:border-neon hover:text-neon"
										class:text-neon={data.viewerHasLiked}
										class:text-muted={!data.viewerHasLiked}
									>
										<svg
											viewBox="0 0 20 20"
											class="size-3.5"
											fill={data.viewerHasLiked ? 'currentColor' : 'none'}
											stroke="currentColor"
											stroke-width="1.5"
										>
											<path
												d="M10 17s-6.5-4.03-6.5-8.5A3.5 3.5 0 0 1 10 6.5a3.5 3.5 0 0 1 6.5 2c0 4.47-6.5 8.5-6.5 8.5Z"
											/>
										</svg>
										{data.likeCount}
									</button>
								</form>
							{/if}
						</div>
					</div>
					<div class="flex w-full shrink-0 items-center gap-2 sm:w-auto">
						<DeckExportDialog
							deckName={data.deckName}
							textFor={(id) =>
								id === 'default'
									? deckToOfficialFormat(data.deckName, deck.legends, mainGroups, deck.sideboard)
									: id === 'melee'
										? deckToMeleeFormat(deck.legends, mainGroups, deck.sideboard)
										: deckToJson(data.deckName, deck.legends, mainGroups, deck.sideboard)}
						/>
						<DeckImageDialog
							deckName={data.deckName}
							ownerName={data.ownerName}
							legends={deck.legends.map((legend) => ({
								card: legend,
								printingId: deck.printingIdOf(legend)
							}))}
							{mainGroups}
							sideboard={deck.sideboard}
							shareUrl={`${page.url.origin}${page.url.pathname}`}
						/>
						{#if data.isOwner}
							<a
								href="/decks/{data.deckId}/edit"
								class="rounded-md bg-neon px-3 py-1.5 text-sm font-medium text-void
								hover:bg-neon-dim">Edit deck</a
							>
							<div class="relative">
								<button
									type="button"
									aria-label="Deck actions"
									onclick={(event) => {
										if (rowMenuOpen) {
											rowMenuOpen = false;
										} else {
											rowMenuPos = menuPosition(event.currentTarget, ROW_MENU_WIDTH);
											rowMenuOpen = true;
										}
									}}
									class="rounded-md border border-edge px-2 py-1.5 text-sm text-body
										hover:border-neon hover:text-neon"
								>
									⋯
								</button>
								{#if rowMenuOpen && rowMenuPos}
									<button
										type="button"
										aria-label="Close deck actions"
										onclick={() => (rowMenuOpen = false)}
										class="fixed inset-0 z-10 cursor-default"
									></button>
									<div
										class="fixed z-20 rounded-md border border-edge bg-shell p-1 text-sm shadow-lg"
										style="top: {rowMenuPos.top}px; left: {rowMenuPos.left}px;
											width: {ROW_MENU_WIDTH}px;"
									>
										<form
											method="POST"
											action="?/duplicate"
											use:enhance={() => {
												rowMenuOpen = false;
											}}
										>
											<button
												type="submit"
												class="block w-full rounded px-2 py-1.5 text-left text-body hover:bg-raised"
												>Duplicate</button
											>
										</form>
										<button
											type="button"
											onclick={() => {
												rowMenuOpen = false;
												deleteDialogEl.showModal();
											}}
											class="block w-full rounded px-2 py-1.5 text-left text-card-red
												hover:bg-raised">Delete</button
										>
									</div>
								{/if}
							</div>
						{:else}
							<!-- Non-owner counterpart to "Edit deck" — copying someone else's public/unlisted
							     deck is a legitimate way to start a build, and the whole point is skipping
							     re-entering every card by hand. Always rendered regardless of sign-in state,
							     same as the like button above — `?/copy` sends a signed-out viewer to log in
							     rather than hiding the affordance. -->
							<form method="POST" action="?/copy" use:enhance>
								<button
									type="submit"
									class="rounded-md bg-neon px-3 py-1.5 text-sm font-medium text-void
										hover:bg-neon-dim">Copy to my decks</button
								>
							</form>
						{/if}
					</div>
				</div>

				{#if deck.issues.length > 0}
					<div
						class="mb-4 rounded-md border border-card-red/40 bg-card-red/10 p-3 text-sm text-card-red"
					>
						<p class="font-medium">This deck isn't legal.</p>
						<ul class="mt-1 list-disc space-y-0.5 pl-4">
							{#each deck.issues as issue (issue.kind + issue.message)}
								<li>{issue.message}</li>
							{/each}
						</ul>
					</div>
				{/if}

				<div class="mb-4 flex flex-wrap items-center gap-4">
					<div class="flex items-center gap-3">
						{#each legendSlots as slot (slot)}
							{@const legend = deck.legends[slot]}
							{#if legend}
								{@const legendPrinting = deckPrinting(legend, deck.printingIdOf(legend))}
								<a
									href={resolve('/cards/[slug]', { slug: legend.slug })}
									class="card-frame w-16 shrink-0 overflow-hidden rounded-md border border-edge
										sm:w-24"
									onmouseenter={() => (focused = legend)}
								>
									<CardImage
										printingId={legendPrinting.id}
										thumbhash={legendPrinting.thumbhash}
										color={legend.color}
										alt={legend.name}
										sizes="96px"
									/>
								</a>
							{:else}
								<div
									class="flex card-frame w-16 shrink-0 items-center justify-center rounded-md
									border border-edge bg-surface text-muted sm:w-24"
								>
									—
								</div>
							{/if}
						{/each}
					</div>
					<!-- RAM budget in each Color's own official cost-badge art, number overlaid — instead
					     of a generic pill. -->
					<div class="flex flex-wrap gap-3">
						{#each COLORS as color (color)}
							{@const ram = deck.budget[color]}
							{#if ram > 0}
								<div class="flex flex-col items-center gap-1">
									<div class="relative h-10">
										<img src={COLOR_BADGE_IMAGE[color]} alt="" class="h-full w-auto" />
										<span
											class="absolute inset-0 flex items-center justify-center text-sm
											font-bold {COLOR_TEXT[color]}">{ram}</span
										>
									</div>
									<span class="text-[0.6rem] tracking-wide text-muted uppercase">{color}</span>
								</div>
							{/if}
						{/each}
					</div>
				</div>

				<!-- The author's Guide (`CONTEXT.md`), under the Legends it is about. Collapsible, because a
				     long one would otherwise push the cards a screen down; open by default, because
				     it is the one part of this page the author wrote for you to read. -->
				{#if data.guide.trim() !== ''}
					<details open class="mb-4 rounded-md border border-edge bg-surface p-3">
						<summary class="cursor-pointer text-sm font-medium text-bright select-none"
							>Guide</summary
						>
						<div class="mt-3"><GuideBody source={data.guide} /></div>
					</details>
				{/if}

				<!-- Wraps below `sm`: the tabs and the counts-plus-view-toggle do not both fit a phone, and
				     unwrapped this row pushed the whole page 24px past the screen. Each group is
				     `whitespace-nowrap` so it is the *group* that moves, not the words inside it. -->
				<div class="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
					<div class="flex items-center gap-4 whitespace-nowrap">
						{#each TABS as tab (tab.id)}
							<a
								href={tabHref(tab.id)}
								data-sveltekit-reset="false"
								aria-current={mainTab === tab.id ? 'page' : undefined}
								class="text-sm font-medium transition-colors hover:text-bright"
								class:text-bright={mainTab === tab.id}
								class:text-muted={mainTab !== tab.id}>{tab.label}</a
							>
						{/each}
					</div>
					<div class="flex items-center gap-3 whitespace-nowrap">
						<span
							class="text-sm text-muted tabular-nums"
							title="{MIN_DECK_SIZE}–{MAX_DECK_SIZE} cards"
						>
							<span class="font-medium {sizeTone}">{deck.totalCards}</span> cards
						</span>
						{#if deck.sideboardCards > 0}
							<span
								class="text-sm text-muted tabular-nums"
								title="A constructed sideboard is exactly {SIDEBOARD_SIZE} cards"
							>
								<span class="font-medium">{deck.sideboardCards}/{SIDEBOARD_SIZE}</span> sideboard
							</span>
						{/if}
						<ViewToggle
							value={deckView.value}
							options={DECK_VIEWS}
							onchange={(next) => (deckView.value = next)}
						/>
					</div>
				</div>

				{#if mainTab === 'collection'}
					<DeckCollectionPanel onFocusCard={(card) => (focused = card)} entries={listEntries} />
				{:else if mainTab === 'history'}
					<!-- Change History — replaces the Main Deck list on its own tab, not stacked below
					     it. Newest-first, one page at a time; no-op saves and the deck-creation version
					     are filtered out on the server (`buildHistory`). Newest entry starts open; the rest are
					     collapsed to their timestamp until clicked, then show a GitHub-style
					     side-by-side diff (Legends, then Main Deck) rather than a full decklist. -->
					{#snippet historyThumb(
						slug: string,
						quantity: number | null,
						tone: 'red' | 'green' | 'neutral',
						printingId: string | undefined
					)}
						{@const card = dataset.bySlug.get(slug)}
						{@const printing = card && deckPrinting(card, printingId)}
						<div
							class="relative w-24 shrink-0"
							onmouseenter={() => card && (focused = card)}
							role="presentation"
						>
							<div
								class="card-frame overflow-hidden rounded-md {tone === 'red'
									? 'ring-2 ring-card-red'
									: tone === 'green'
										? 'ring-2 ring-card-green'
										: 'ring-1 ring-edge'}"
							>
								{#if printing && card}
									<CardImage
										printingId={printing.id}
										thumbhash={printing.thumbhash}
										color={card.color}
										alt={card.name}
										sizes="96px"
									/>
								{/if}
							</div>
							{#if quantity !== null}
								<span
									class="absolute -top-2 -right-2 flex size-6 items-center justify-center
										rounded-full text-xs font-bold tabular-nums {tone === 'red'
										? 'bg-card-red text-void'
										: tone === 'green'
											? 'bg-card-green text-void'
											: 'bg-raised text-body'}">{quantity}</span
								>
							{/if}
						</div>
					{/snippet}
					<!-- One labelled before/after pair, used by both the Main Deck and the Sideboard
					     sections — the two diffs are the same shape, and the sideboard's exists
					     because moving a card between the piles is invisible in a merged diff (the
					     combined quantity doesn't change). Renders nothing when that section didn't
					     change, so an unchanged sideboard costs no vertical space. -->
					{#snippet entryDiffSection(
						label: string,
						cols: EntryDiffColumns,
						version: HistoryVersion
					)}
						{@const before = version.previous}
						{#if cols.changed.length > 0 || cols.removed.length > 0 || cols.added.length > 0}
							<p class="mb-1 text-xs font-medium tracking-wide text-muted uppercase">{label}</p>
							<div
								class="mb-3 grid grid-cols-2 overflow-hidden rounded-md border border-edge/50
									last:mb-0"
							>
								<div class="flex flex-wrap gap-2 border-r border-edge/50 p-2">
									{#each cols.changed as row (row.left.slug)}
										{@render historyThumb(
											row.left.slug,
											row.left.quantity,
											'neutral',
											printingIdIn(before, row.left.slug)
										)}
									{/each}
									{#each cols.removed as item (item.slug)}
										{@render historyThumb(
											item.slug,
											item.quantity,
											'red',
											printingIdIn(before, item.slug)
										)}
									{/each}
								</div>
								<div class="flex flex-wrap gap-2 p-2">
									{#each cols.changed as row (row.right.slug)}
										{@render historyThumb(
											row.right.slug,
											row.right.quantity,
											row.tone,
											printingIdIn(version, row.right.slug)
										)}
									{/each}
									{#each cols.added as item (item.slug)}
										{@render historyThumb(
											item.slug,
											item.quantity,
											'green',
											printingIdIn(version, item.slug)
										)}
									{/each}
								</div>
							</div>
						{/if}
					{/snippet}
					<ul class="flex flex-col gap-2">
						{#each data.history as version (version.savedAt)}
							{@const legendRows = legendDiffRows(
								version.diff.legendsRemoved,
								version.diff.legendsAdded
							)}
							{@const cols = entryDiffColumns(version.diff.entries)}
							{@const sideCols = entryDiffColumns(version.diff.sideboard)}
							<li class="rounded-md border border-edge">
								<button
									type="button"
									onclick={() => toggleExpanded(version.savedAt)}
									class="flex w-full items-center justify-between px-3 py-2 text-left
										hover:bg-raised/40"
								>
									<span class="text-xs text-muted">{formatSavedAt(version.savedAt)}</span>
									<span class="text-xs text-muted"
										>{expandedVersions.has(version.savedAt) ? '▾' : '▸'}</span
									>
								</button>
								{#if expandedVersions.has(version.savedAt)}
									<div class="border-t border-edge p-3 text-sm">
										{#if legendRows.length > 0}
											<p class="mb-1 text-xs font-medium tracking-wide text-muted uppercase">
												Legends
											</p>
											<div
												class="mb-3 grid grid-cols-2 overflow-hidden rounded-md border
													border-edge/50"
											>
												<div class="flex flex-wrap gap-2 border-r border-edge/50 p-2">
													{#each legendRows as row, i (i)}
														{#if row.left}
															{@render historyThumb(
																row.left,
																null,
																'red',
																printingIdIn(version.previous, row.left)
															)}
														{/if}
													{/each}
												</div>
												<div class="flex flex-wrap gap-2 p-2">
													{#each legendRows as row, i (i)}
														{#if row.right}
															{@render historyThumb(
																row.right,
																null,
																'green',
																printingIdIn(version, row.right)
															)}
														{/if}
													{/each}
												</div>
											</div>
										{/if}
										{@render entryDiffSection('Main Deck', cols, version)}
										{@render entryDiffSection('Sideboard', sideCols, version)}
									</div>
								{/if}
							</li>
						{/each}
					</ul>
					{#if data.history.length < data.historyTotal}
						<!-- A link, not a button: the next page is a load, and a link works before hydration
						     and keeps the count in the URL for Back and sharing. `reset="false"` leaves the
						     reader where they were instead of jumping to the top of the page. -->
						<a
							href={moreVersionsHref()}
							data-sveltekit-reset="false"
							class="mt-2 block rounded-md border border-edge px-3 py-2 text-center text-xs
								text-muted hover:bg-raised/40"
						>
							Show {Math.min(data.historyPageSize, data.historyTotal - data.history.length)} older ({data.historyTotal -
								data.history.length} not shown)
						</a>
					{/if}
				{:else}
					<DeckCardList
						groups={shownGroups}
						view={deckView.value}
						onfocus={(card) => (focused = card)}
						missing={missingBySlug}
					/>
				{/if}

				<!-- Hidden entirely when empty, because an empty sideboard is a legal deck (tournament
				     rules §C.2.2) — an empty section here would invent a hole to point at. Deck tab
				     only; the History tab diffs the sideboard separately. -->
				{#if mainTab === 'deck' && deck.sideboard.length > 0}
					<!-- Follows the List/Gallery toggle, same as the main deck — the 7 are part of the
					     decklist, so a reader who asked for a list gets a list of the whole thing.
					     What distinguishes it from the main deck is the frame, the tint and the accent,
					     not a different rendering: a plain labelled strip of same-size art directly
					     below the deck read as the deck's last row. In Gallery the grid is also
					     tighter than the main deck's own (7 across vs 5), which makes a complete
					     sideboard exactly one row wide — "is this the 7" without reading the count. -->
					<DeckSideboard
						entries={deck.sideboard}
						view={deckView.value}
						onfocus={(card) => (focused = card)}
						cards={deck.sideboardCards}
						legal={deck.sideboardStatus === 'legal'}
						missing={missingBySlug}
					/>
				{/if}
			</div>

			<!-- Stats sidebar -->
			<div class="flex flex-col gap-4">
				<DeckPrice entries={listEntries} ownerCanChoosePrinting={data.ownerCanChoosePrinting} />

				<DeckStats
					entries={deck.entries}
					total={deck.totalCards}
					{pick}
					onpick={(next) => (pick = next)}
				/>
			</div>
		</div>
	</div>
</div>

<dialog
	bind:this={deleteDialogEl}
	class="w-full max-w-sm rounded-lg border border-edge bg-shell p-4"
>
	<p class="text-sm text-body">
		Delete <span class="font-medium text-bright">{data.deckName}</span>? This can't be undone.
	</p>
	<form
		method="POST"
		action="?/delete"
		use:enhance={() => {
			deleteDialogEl.close();
		}}
		class="mt-4 flex justify-end gap-2"
	>
		<button
			type="button"
			onclick={() => deleteDialogEl.close()}
			class="rounded-md border border-edge px-3 py-1.5 text-sm text-body hover:border-neon
				hover:text-neon">Cancel</button
		>
		<button
			type="submit"
			class="rounded-md bg-card-red px-3 py-1.5 text-sm font-medium text-void hover:opacity-90"
			>Delete</button
		>
	</form>
</dialog>
