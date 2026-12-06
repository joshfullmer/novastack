/**
 * "Raise to N" (`raise-plan.ts`) — over a handful of printings, checked by hand.
 *
 * The properties worth pinning are the ones a later "simplification" could quietly break: it never
 * lowers a count, it is idempotent, and the sentence agrees with the plan it describes.
 */
import { describe, expect, it } from 'vitest';
import { describeRaise, MAX_RAISE_TARGET, raisePlan } from './raise-plan.ts';

const owned = (counts: Record<string, number>) => (id: string) => counts[id] ?? 0;

describe('raisePlan', () => {
	it('raises what is below the target and leaves the rest alone', () => {
		const result = raisePlan(['a', 'b', 'c', 'd'], 3, owned({ a: 0, b: 1, c: 3, d: 6 }));

		expect([...result.plan]).toEqual([
			['a', 3],
			['b', 3]
		]);
		expect(result).toMatchObject({ total: 4, raised: 2, alreadyThere: 2 });
	});

	it('never lowers a count — a Printing above the target is absent from the plan', () => {
		const result = raisePlan(['a'], 2, owned({ a: 9 }));

		expect(result.plan.has('a')).toBe(false);
		expect(result.alreadyThere).toBe(1);
	});

	it('is idempotent: applying the plan and planning again plans nothing', () => {
		const counts: Record<string, number> = { a: 0, b: 2, c: 5 };
		const first = raisePlan(['a', 'b', 'c'], 3, owned(counts));
		for (const [id, quantity] of first.plan) counts[id] = quantity;

		const second = raisePlan(['a', 'b', 'c'], 3, owned(counts));

		expect(second.plan.size).toBe(0);
		expect(second).toMatchObject({ total: 3, raised: 0, alreadyThere: 3 });
	});

	it('counts a duplicated id once', () => {
		const result = raisePlan(['a', 'a', 'b'], 1, owned({}));

		expect(result).toMatchObject({ total: 2, raised: 2 });
	});

	it('plans nothing for a target it cannot honour', () => {
		for (const target of [0, -1, 1.5, Number.NaN, MAX_RAISE_TARGET + 1]) {
			const result = raisePlan(['a', 'b'], target, owned({}));

			expect(result.plan.size).toBe(0);
			expect(result.alreadyThere).toBe(0);
		}
	});

	it('handles an empty selection', () => {
		expect(raisePlan([], 3, owned({}))).toMatchObject({ total: 0, raised: 0, alreadyThere: 0 });
	});
});

describe('describeRaise', () => {
	const describing = (ids: string[], target: number, counts: Record<string, number>) =>
		describeRaise(raisePlan(ids, target, owned(counts)), target);

	it('states the effect, with what is already there in brackets', () => {
		expect(describing(['a', 'b', 'c'], 3, { c: 4 })).toBe(
			'Raise every printing shown to 3 copies. Affects 2 printings (1 already has 3 or more).'
		);
		expect(describing(['a', 'b', 'c', 'd'], 3, { c: 4, d: 3 })).toBe(
			'Raise every printing shown to 3 copies. Affects 2 printings (2 already have 3 or more).'
		);
	});

	it('drops the brackets when nothing is already there', () => {
		expect(describing(['a', 'b'], 1, {})).toBe(
			'Raise every printing shown to 1 copy. Affects 2 printings.'
		);
	});

	it('is singular for a single printing', () => {
		expect(describing(['a'], 2, {})).toBe(
			'Raise the printing shown to 2 copies. Affects 1 printing.'
		);
	});

	it('says there is nothing to do, rather than promising a change', () => {
		expect(describing(['a', 'b'], 2, { a: 2, b: 5 })).toBe(
			'Every printing shown already has 2 or more.'
		);
		expect(describing([], 2, {})).toBe('Nothing is shown to raise.');
	});
});
