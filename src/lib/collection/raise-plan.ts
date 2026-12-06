/**
 * "Raise every Printing shown to N copies" on `/collection`, as a plan and the sentence that
 * describes it.
 *
 * Kept pure for the usual reason (`deck-collection.ts`): the arithmetic is where the bugs are, and
 * none of it needs a browser.
 *
 * ## The three properties that make it safe to press
 *
 * - **Raise-only.** A Printing already at or above the target is left exactly as it is. "Set"
 *   would lower the count you hold of a card you own six of, which nobody asking for a playset
 *   means; the importer is where an absolute set that can decrease lives, and it previews that.
 * - **Idempotent.** The plan is computed from the shortfall, which is zero after it has been
 *   applied, so pressing twice changes nothing the second time.
 * - **Absolute quantities**, not deltas — what `collection_items` stores, and what makes a retried
 *   request safe (`setMany`, `setQuantity`).
 *
 * The scope is **Printings**, not Cards, because that is what the grid lists and what `setMany`
 * writes: three printings of one Card are three rows here, and each is raised on its own.
 */

/** Matches the endpoint's ceiling (`routes/api/collection/+server.ts`); the stepper stops here. */
export const MAX_RAISE_TARGET = 99;

export type RaisePlan = {
	/** Absolute quantities to write — only the Printings that are below the target. */
	plan: Map<string, number>;
	/** Distinct Printings considered. */
	total: number;
	/** Printings that would change. */
	raised: number;
	/** Printings already at or above the target, left alone. */
	alreadyThere: number;
};

/**
 * What raising every one of `printingIds` to `target` copies would write.
 *
 * Duplicate ids are counted once. A `target` below 1 or that isn't an integer plans nothing: there
 * is no raise to describe, and a caller bound to a number input should not have to guard it.
 */
export function raisePlan(
	printingIds: readonly string[],
	target: number,
	ownedOf: (printingId: string) => number
): RaisePlan {
	const ids = new Set(printingIds);
	const plan = new Map<string, number>();
	const valid = Number.isInteger(target) && target >= 1 && target <= MAX_RAISE_TARGET;

	if (valid) {
		for (const id of ids) {
			if (ownedOf(id) < target) plan.set(id, target);
		}
	}

	return {
		plan,
		total: ids.size,
		raised: plan.size,
		alreadyThere: valid ? ids.size - plan.size : 0
	};
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/**
 * The effect, in words, shown before anything is written:
 *
 * > Raise every printing shown to 3 copies. Affects 59 printings (12 already have 3 or more).
 *
 * The parenthetical is dropped when there is nothing to say, and the whole thing becomes a plain
 * statement of fact when there is nothing to do — so a disabled button never sits next to a
 * sentence promising a change.
 */
export function describeRaise(result: RaisePlan, target: number): string {
	if (result.total === 0) return 'Nothing is shown to raise.';

	const copies = `${target} ${plural(target, 'copy', 'copies')}`;
	if (result.raised === 0) {
		return `Every printing shown already has ${target} or more.`;
	}

	const scope = result.total === 1 ? 'the printing shown' : 'every printing shown';
	const affects = `Affects ${result.raised} ${plural(result.raised, 'printing', 'printings')}`;
	const left =
		result.alreadyThere > 0
			? ` (${result.alreadyThere} already ${plural(result.alreadyThere, 'has', 'have')} ${target} or more)`
			: '';

	return `Raise ${scope} to ${copies}. ${affects}${left}.`;
}
