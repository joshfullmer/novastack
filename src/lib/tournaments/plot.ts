/**
 * The win-rate-against-share plot's numbers: where each deck sits, how big it is, and how far its win rate could
 * be off. Pure; the component only draws them. A deck needs `MIN_DECKS` decks and a played match to be plotted:
 * under that its win rate is a few matches' luck, and the chart would shout it.
 */
import { MIN_DECKS, winRateRange, type GroupStat } from './meta.ts';

export type PlotPoint = {
	group: GroupStat;
	/** Share of the field, as the log10 the x axis is drawn in. */
	x: number;
	/** Match win rate. */
	y: number;
	/** The 95% range of `y`. */
	lo: number;
	hi: number;
	/** Radius as a fraction of the biggest deck's, by area: twice the decks, twice the area. */
	radius: number;
};

export type Plot = {
	points: PlotPoint[];
	/** The axes' ends, in the units of `x` (log10 share) and `y` (a rate); `y` always takes in 50%. */
	domain: { x: [number, number]; y: [number, number] };
	/** Groups left off for having too few decks or matches. */
	hidden: number;
};

const FLOOR = 0.05;

/** Plot `groups`, biggest first, so the small ones are drawn on top of the large. */
export function winShare(groups: readonly GroupStat[]): Plot {
	const plottable = groups.filter(
		(g) => g.decks >= MIN_DECKS && g.winRate !== null && g.matches > 0 && g.share > 0
	);
	const biggest = Math.max(...plottable.map((g) => g.decks), 1);
	const points = plottable
		.map((group): PlotPoint => {
			const [lo, hi] = winRateRange(group.winRate, group.matches) ?? [0, 1];
			return {
				group,
				x: Math.log10(group.share),
				y: group.winRate ?? 0.5,
				lo,
				hi,
				radius: Math.sqrt(group.decks / biggest)
			};
		})
		.sort((a, b) => b.group.decks - a.group.decks);

	const xs = points.map((p) => p.x);
	const [xLow, xHigh] = [Math.min(...xs), Math.max(...xs)];
	return {
		points,
		domain: {
			// A point alone still gets an axis to sit on, a decade wide.
			x: points.length > 1 ? [Math.floor(xLow * 2) / 2, Math.ceil(xHigh * 2) / 2] : [-2, -1],
			y: [
				Math.floor(Math.min(0.5, ...points.map((p) => p.lo)) / FLOOR) * FLOOR,
				Math.ceil(Math.max(0.5, ...points.map((p) => p.hi)) / FLOOR) * FLOOR
			]
		},
		hidden: groups.length - points.length
	};
}
