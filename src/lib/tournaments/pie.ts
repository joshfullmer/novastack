/**
 * The geometry of a meta-share donut: which groups get a slice, how wide, and the SVG path that draws it.
 * Pure, so the chart component only paints what this says and the arithmetic is tested.
 *
 * The biggest groups get a slice each, up to `limit`; the rest are one "Other" slice (`key: null`) rather than a
 * crowd of slivers nobody can read. Shares are of the decks given, so they sum to 1.
 */
export type PieGroup = { key: string; decks: number };

export type PieSlice = {
	/** The group's key; null for the slice that holds all the groups past `limit`. */
	key: string | null;
	decks: number;
	/** Of every deck given. */
	share: number;
	/** How many groups are inside: 1, or more for "Other". */
	groups: number;
	/** An SVG path (a ring segment) in a `-1..1` square, centred on the origin, starting at twelve o'clock. */
	path: string;
	/** Where the slice starts and ends, in turns clockwise from twelve o'clock. */
	start: number;
	end: number;
};

/** Where the ring sits in the unit circle: its inner radius is `HOLE` of the outer one. */
export const HOLE = 0.58;

const point = (turns: number, radius: number) => {
	// 0 turns is twelve o'clock, and a turn is clockwise.
	const angle = turns * 2 * Math.PI;
	return [radius * Math.sin(angle), -radius * Math.cos(angle)] as const;
};
const fixed = (n: number) => Number(n.toFixed(4));
const at = ([x, y]: readonly [number, number]) => `${fixed(x)} ${fixed(y)}`;

/** One ring segment from `from` to `to` (in turns, `to` > `from`). A whole ring is two halves: one arc can't close. */
export function ringSegment(from: number, to: number): string {
	if (to - from >= 1 - 1e-9) {
		const half = (a: number, b: number) =>
			`M ${at(point(a, 1))} A 1 1 0 0 1 ${at(point(b, 1))} L ${at(point(b, HOLE))} A ${HOLE} ${HOLE} 0 0 0 ${at(point(a, HOLE))} Z`;
		return `${half(0, 0.5)} ${half(0.5, 1)}`;
	}
	const large = to - from > 0.5 ? 1 : 0;
	return (
		`M ${at(point(from, 1))} A 1 1 0 ${large} 1 ${at(point(to, 1))} ` +
		`L ${at(point(to, HOLE))} A ${HOLE} ${HOLE} 0 ${large} 0 ${at(point(from, HOLE))} Z`
	);
}

/**
 * The line a slice's gradient runs along, in the same square as its path: from the middle of the ring where the
 * slice starts to the middle of the ring where it ends, so a colour change follows the sweep of the slice. A slice
 * that is the whole ring (or nearly) has no chord, so it runs left to right.
 */
export function sliceChord(start: number, end: number) {
	const middle = (1 + HOLE) / 2;
	const [x1, y1] = point(start, middle);
	const [x2, y2] = point(end, middle);
	if (end - start >= 0.99) return { x1: -middle, y1: 0, x2: middle, y2: 0 };
	return { x1: fixed(x1), y1: fixed(y1), x2: fixed(x2), y2: fixed(y2) };
}

export function pieSlices(groups: readonly PieGroup[], limit = 8): PieSlice[] {
	const counted = groups
		.filter((group) => group.decks > 0)
		.toSorted((a, b) => b.decks - a.decks || a.key.localeCompare(b.key));
	const total = counted.reduce((sum, group) => sum + group.decks, 0);
	if (total === 0) return [];

	// A group of one past the limit would be "Other" holding one group, so it keeps its own slice.
	const named = counted.length > limit ? counted.slice(0, limit - 1) : counted;
	const rest = counted.slice(named.length);
	const parts = [
		...named.map((group) => ({ key: group.key as string | null, decks: group.decks, groups: 1 })),
		...(rest.length > 0
			? [
					{
						key: null,
						decks: rest.reduce((sum, group) => sum + group.decks, 0),
						groups: rest.length
					}
				]
			: [])
	];

	let from = 0;
	return parts.map((part) => {
		const share = part.decks / total;
		const to = Math.min(1, from + share);
		const slice = { ...part, share, path: ringSegment(from, to), start: from, end: to };
		from = to;
		return slice;
	});
}
