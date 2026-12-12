import { describe, expect, it } from 'vitest';
import { copyPlan } from './copy.ts';

const local = { remote: false };
const production = { remote: true };
const holds =
	(...held: { remote: boolean }[]) =>
	(target: { remote: boolean }) =>
		held.includes(target);

describe('copyPlan', () => {
	it('copies local to production when only production lacks the event', () => {
		expect(copyPlan([local, production], holds(local))).toEqual({
			from: local,
			into: [production]
		});
	});

	it('needs a fetch when neither database holds it', () => {
		expect(copyPlan([local, production], holds())).toBeNull();
	});

	it('needs a fetch when only production holds it: production never feeds local', () => {
		expect(copyPlan([local, production], holds(production))).toBeNull();
	});

	it('has nothing to do when every database holds it', () => {
		expect(copyPlan([local, production], holds(local, production))).toBeNull();
	});

	it('has nothing to copy to on a local-only run', () => {
		expect(copyPlan([local], holds(local))).toBeNull();
		expect(copyPlan([local], holds())).toBeNull();
	});
});
