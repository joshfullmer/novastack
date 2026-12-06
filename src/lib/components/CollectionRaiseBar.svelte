<script lang="ts">
	/**
	 * "Raise shown to N" on `/collection` — a bulk top-up over **what the current query shows**, with
	 * its effect spelled out before anything is written.
	 *
	 * Collapsed it is one pill in the page's action row, like "Want N missing shown"; opened it is a
	 * confirm bar that wraps onto its own line. A form rather than loose controls so Enter confirms
	 * and the number input behaves like one. The sentence updates as the number does, so what you are
	 * about to do is on screen at the moment you can do it, not discovered afterwards in a grid that
	 * has already changed.
	 *
	 * The arithmetic and the sentence live in `#lib/collection/raise-plan.ts`; this only asks the
	 * questions and reports the answer. It writes nothing itself — `onApply` receives the plan, so the
	 * page decides how it is saved and this stays testable without a Collection behind it.
	 *
	 * Raise-only and idempotent by construction, so a confirm step guards a misjudged *scope* ("did I
	 * mean every printing, or just the epics?"), not a destructive write.
	 */
	import { describeRaise, MAX_RAISE_TARGET, raisePlan } from '#lib/collection/raise-plan.js';

	let {
		printingIds,
		ownedOf,
		onApply,
		defaultTarget = 3
	}: {
		/** What is shown. Duplicates are counted once. */
		printingIds: readonly string[];
		ownedOf: (printingId: string) => number;
		onApply: (plan: Map<string, number>) => void;
		/** A playset — the number most people reach for. */
		defaultTarget?: number;
	} = $props();

	let open = $state(false);
	// `null` is what a number input binds to when it is empty or unparseable.
	// svelte-ignore state_referenced_locally
	let target = $state<number | null>(defaultTarget);

	const valid = $derived(
		target !== null && Number.isInteger(target) && target >= 1 && target <= MAX_RAISE_TARGET
	);
	const result = $derived(raisePlan(printingIds, valid ? (target as number) : 0, ownedOf));
	const sentence = $derived(
		valid
			? describeRaise(result, target as number)
			: `Pick a number of copies from 1 to ${MAX_RAISE_TARGET}.`
	);

	function close() {
		open = false;
	}

	function apply() {
		if (!valid || result.raised === 0) return;
		onApply(result.plan);
		close();
	}
</script>

{#if !open}
	<button
		type="button"
		onclick={() => (open = true)}
		class="rounded-full border border-edge px-2.5 py-0.5 transition-colors
			hover:border-neon-dim hover:text-neon">Raise shown to…</button
	>
{:else}
	<form
		onsubmit={(event) => {
			event.preventDefault();
			apply();
		}}
		class="flex basis-full flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-edge
			bg-raised/40 px-3 py-2"
	>
		<label class="flex items-center gap-2 whitespace-nowrap">
			Raise to
			<!-- svelte-ignore a11y_autofocus -->
			<input
				type="number"
				min="1"
				max={MAX_RAISE_TARGET}
				step="1"
				bind:value={target}
				onkeydown={(event) => event.key === 'Escape' && close()}
				autofocus
				class="w-16 rounded-md border border-edge bg-void px-2 py-1 text-body tabular-nums
					focus-visible:border-neon-dim focus-visible:outline-none"
			/>
			copies
		</label>

		<p aria-live="polite" class="min-w-0 flex-1 text-body">{sentence}</p>

		<div class="flex items-center gap-2">
			<button
				type="submit"
				disabled={!valid || result.raised === 0}
				class="rounded-full border border-neon bg-neon/10 px-3 py-0.5 text-neon transition-colors
					hover:bg-neon/20 disabled:cursor-not-allowed disabled:border-edge disabled:bg-transparent
					disabled:text-muted/60"
				>{valid && result.raised > 0
					? `Raise ${result.raised} ${result.raised === 1 ? 'printing' : 'printings'}`
					: 'Raise'}</button
			>
			<button
				type="button"
				onclick={close}
				class="rounded-full border border-edge px-3 py-0.5 transition-colors
					hover:border-neon-dim hover:text-body">Cancel</button
			>
		</div>
	</form>
{/if}
