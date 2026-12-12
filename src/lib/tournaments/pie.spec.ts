import { describe, expect, it } from 'vitest';
import { HOLE, pieSlices, ringSegment, sliceChord } from './pie.ts';

const g = (key: string, decks: number) => ({ key, decks });

describe('which groups get a slice', () => {
	it('gives each group one, most-played first, with its share of every deck', () => {
		const slices = pieSlices([g('b', 1), g('a', 3), g('c', 1)]);
		expect(slices.map((s) => [s.key, s.decks, s.share])).toEqual([
			['a', 3, 3 / 5],
			['b', 1, 1 / 5],
			['c', 1, 1 / 5]
		]);
	});

	it('breaks a tie on decks by name, so the order is stable', () => {
		expect(pieSlices([g('z', 2), g('m', 2)]).map((s) => s.key)).toEqual(['m', 'z']);
	});

	it('leaves out a group with no decks, and an empty pie has no slices', () => {
		expect(pieSlices([g('a', 0), g('b', 2)]).map((s) => s.key)).toEqual(['b']);
		expect(pieSlices([])).toEqual([]);
		expect(pieSlices([g('a', 0)])).toEqual([]);
	});

	it('folds the groups past the limit into one Other slice, the limit counting it', () => {
		const groups = Array.from({ length: 12 }, (_, i) =>
			g(`k${String(i).padStart(2, '0')}`, 20 - i)
		);
		const slices = pieSlices(groups, 5);
		expect(slices).toHaveLength(5);
		expect(slices.slice(0, 4).map((s) => s.key)).toEqual(['k00', 'k01', 'k02', 'k03']);
		const other = slices[4];
		expect(other.key).toBeNull();
		expect(other.groups).toBe(8);
		expect(other.decks).toBe(groups.slice(4).reduce((n, group) => n + group.decks, 0));
		expect(slices.reduce((n, s) => n + s.share, 0)).toBeCloseTo(1, 12);
	});

	it('does not make an Other of nothing: a field exactly at the limit keeps every slice', () => {
		const slices = pieSlices([g('a', 3), g('b', 2), g('c', 1)], 3);
		expect(slices.map((s) => s.key)).toEqual(['a', 'b', 'c']);
	});
});

describe('the ring', () => {
	it('starts at twelve o’clock and runs clockwise: a quarter ends at three', () => {
		// Origin-centred, y down: twelve is (0, -1), three is (1, 0).
		expect(ringSegment(0, 0.25)).toBe(
			`M 0 -1 A 1 1 0 0 1 1 0 L ${HOLE} 0 A ${HOLE} ${HOLE} 0 0 0 0 ${-HOLE} Z`
		);
	});

	it('takes the long way round past half a turn', () => {
		expect(ringSegment(0, 0.75)).toMatch(/A 1 1 0 1 1 /);
		expect(ringSegment(0, 0.5)).toMatch(/A 1 1 0 0 1 /);
	});

	it('draws one group as a whole ring of two halves, since a single arc cannot close on itself', () => {
		const [only] = pieSlices([g('a', 9)]);
		expect(only.share).toBe(1);
		expect(only.path.match(/M /g)).toHaveLength(2);
	});

	it('gives every slice a path that ends where the next begins', () => {
		const slices = pieSlices([g('a', 1), g('b', 1)]);
		// Two halves: the first ends at six o'clock, which is where the second starts.
		expect(slices[0].path).toContain('A 1 1 0 0 1 0 1');
		expect(slices[1].path.startsWith('M 0 1 ')).toBe(true);
	});
});

describe('where a slice’s colours run', () => {
	it('records where each slice starts and ends, in turns', () => {
		const slices = pieSlices([g('a', 1), g('b', 3)]);
		expect(slices.map((s) => [s.key, s.start, s.end])).toEqual([
			['b', 0, 0.75],
			['a', 0.75, 1]
		]);
	});

	it('runs along the ring from where the slice starts to where it ends', () => {
		const middle = (1 + HOLE) / 2;
		// A quarter from twelve to three: from the top of the ring's middle to its right-hand middle.
		const { x1, y1, x2, y2 } = sliceChord(0, 0.25);
		expect(x1).toBeCloseTo(0, 3);
		expect(y1).toBeCloseTo(-middle, 3);
		expect(x2).toBeCloseTo(middle, 3);
		expect(y2).toBeCloseTo(0, 3);
	});

	it('runs left to right for a slice that is the whole ring, which has no chord', () => {
		const chord = sliceChord(0, 1);
		expect(chord.y1).toBe(0);
		expect(chord.y2).toBe(0);
		expect(chord.x1).toBeLessThan(chord.x2);
	});
});
