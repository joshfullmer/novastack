/**
 * The meta page's numbers: what is being played and how it is doing (`docs/spec/tournaments.md` §6).
 *
 * Pure. The database does the counting, in grouped aggregates, and hands this the totals; this turns them
 * into shares, rates and a matchup matrix. Nothing here knows what a "deck" row is, only counts.
 *
 * A **Legend line** is a deck's three Legends, sorted and joined by `+` (`tournament_decks.legend_line`),
 * so its Legends are recoverable from the key and need no join.
 */

/** A group needs at least this many decks before a win rate is quoted: fewer is noise, not a rate. */
export const MIN_DECKS = 5;

/**
 * **Tiers** rank decks by how they perform, not by how many play them (that is the share column beside
 * them). A deck's *power* is the lower bound of a confidence interval on its match win rate (a draw counts
 * half): the rate we are `TIER_Z` standard errors sure it beats, so a deck earns a high tier by proving it
 * over many matches, never by a hot streak over a few. A group needs `MIN_DECKS` decks and `MIN_MATCHES`
 * matches to be ranked at all; below that it has no power and no tier. Tiers are fixed bands of power, not
 * a curve, so a thin meta honestly has empty tiers.
 */
export const TIERS = ['S', 'A', 'B', 'C', 'D'] as const;
export type Tier = (typeof TIERS)[number];
/** The matches a group needs before it is ranked. */
export const MIN_MATCHES = 100;
/** Standard errors below the observed rate: 1.28 is the bound we are 90% sure the true rate clears. */
export const TIER_Z = 1.28;
/** The least power each tier takes; D is everything below C. */
export const TIER_FLOORS: Record<Exclude<Tier, 'D'>, number> = {
	S: 0.54,
	A: 0.5,
	B: 0.46,
	C: 0.42
};

/** Wilson score interval of a win rate over `matches`, `z` standard errors either side. */
function wilson(winRate: number, matches: number, z: number): [number, number] {
	const z2 = z ** 2;
	const centre = winRate + z2 / (2 * matches);
	const spread = z * Math.sqrt((winRate * (1 - winRate)) / matches + z2 / (4 * matches ** 2));
	return [(centre - spread) / (1 + z2 / matches), (centre + spread) / (1 + z2 / matches)];
}

/** Wilson lower bound of the win rate over `matches`; null when nothing was played. */
export function power(winRate: number | null, matches: number): number | null {
	return winRate === null || matches === 0 ? null : wilson(winRate, matches, TIER_Z)[0];
}

/** Standard errors either side of a rate that a range is quoted at: 1.96 is 95%. */
const RANGE_Z = 1.96;

/** The 95% range a win rate over `matches` could really lie in; null when nothing was played. */
export function winRateRange(winRate: number | null, matches: number): [number, number] | null {
	return winRate === null || matches === 0 ? null : wilson(winRate, matches, RANGE_Z);
}

/** Whether a win rate is clear of 50%: its range lies wholly on one side. Anything else could be luck. */
export function decisive(winRate: number | null, matches: number): boolean {
	const range = winRateRange(winRate, matches);
	return range !== null && (range[0] > 0.5 || range[1] < 0.5);
}

/** Whether a group has enough decks and matches for a power, and so a tier. */
export const rankable = (decks: number, matches: number): boolean =>
	decks >= MIN_DECKS && matches >= MIN_MATCHES;

/** A group's tier, or null when it has too little to be ranked. */
export function tierOf(decks: number, winRate: number | null, matches: number): Tier | null {
	const p = rankable(decks, matches) ? power(winRate, matches) : null;
	if (p === null) return null;
	if (p >= TIER_FLOORS.S) return 'S';
	if (p >= TIER_FLOORS.A) return 'A';
	if (p >= TIER_FLOORS.B) return 'B';
	return p >= TIER_FLOORS.C ? 'C' : 'D';
}

/**
 * How many Legend lines a response lists. A line is three Legends of dozens, so the count of distinct
 * lines grows with the field and mostly in one-deck lines (half of them at 1,000 events); the page gets
 * the most-played hundred and a count of the rest, never the tail itself.
 */
export const LINE_LIMIT = 100;

/** How many Legend lines the matchup matrix is drawn for. */
export const MATRIX_SIZE = 10;
/** How many it is drawn for when asked for more: every RAM an event has, but not hundreds of sets of Legends. */
export const MATRIX_LARGE = 30;

/** Which matrix is drawn: the most-played `MATRIX_SIZE`, or `MATRIX_LARGE`. */
export type MatrixSize = 'top' | 'all';
export const MATRIX_SIZES: readonly MatrixSize[] = ['top', 'all'];
export const matrixCount = (size: MatrixSize): number =>
	size === 'all' ? MATRIX_LARGE : MATRIX_SIZE;

/** A finish players ask about between Day 2 and the cut: a deck's players who placed this high or better. */
export const TOP_64 = 64;

export type LineRow = {
	line: string | null;
	decks: number;
	matchWins: number;
	matchLosses: number;
	matchDraws: number;
	/** Decks that finished in the top eight. */
	top8: number;
	/** Decks that finished in the top 64. */
	top64: number;
	/** Decks that won their event. */
	wins: number;
	/** Decks that made Day 2 of a two-day event, and the decks of events that had one (the denominator). */
	dayTwo: number;
	dayTwoOf: number;
	/** Decks that made the top cut of an event that had one, and the decks of events that had one. */
	cut: number;
	cutOf: number;
	/** The best finish any of its decks had (1 is a win). */
	best: number;
};
/** Whose results are counted: every deck, only those that made the top 8, or only event winners. */
export type Part = 'decks' | 'top8' | 'wins';
export const PARTS: readonly (readonly [Part, string])[] = [
	['decks', 'All decks'],
	['top8', 'Top 8'],
	['wins', 'Winners']
];

/**
 * Which matches the matchup matrix counts: all, the Swiss rounds, or only the playoff (the top cut). A two-day
 * event's Swiss rounds split in two: `day1` is those before the field was cut down, `day2` those after.
 * `top64` is by who played rather than when: matches between two players who finished in the top 64.
 */
export type Phase = 'all' | 'swiss' | 'day1' | 'day2' | 'cut' | 'top64';
export const PHASES: readonly (readonly [Phase, string])[] = [
	['all', 'All rounds'],
	['swiss', 'Swiss'],
	['day1', 'Day 1'],
	['day2', 'Day 2'],
	['top64', 'Top 64'],
	['cut', 'Top cut']
];
export const PHASE_KEYS = PHASES.map(([phase]) => phase);
/** The phases worth offering: Day 1 and Day 2 only mean something where a two-day event is in scope. */
export const phasesFor = (hasDayTwo: boolean) =>
	PHASES.filter(([phase]) => hasDayTwo || (phase !== 'day1' && phase !== 'day2'));

export type MatchupRow = { a: string | null; b: string | null; matches: number; score: number };

export type GroupStat = {
	key: string;
	/** The Legend slugs in the group: three for a line, one for a single Legend. */
	legends: string[];
	decks: number;
	/** Of the decks with a readable set of Legends. */
	share: number;
	/** Match win rate with a draw as half; null when nothing was played. */
	winRate: number | null;
	matches: number;
	top8: number;
	/** Of its decks, those that finished in the top 64 (`TOP_64`). */
	top64: number;
	wins: number;
	/** Of its decks, those that made Day 2 and the cut; `...Of` is how many were in an event that had the stage. */
	dayTwo: number;
	dayTwoOf: number;
	cut: number;
	cutOf: number;
	/** Lower confidence bound of the win rate (`TIER_Z`); null when the group is too small to rank. */
	power: number | null;
	/** From `power`; null when the group has too few decks or matches to rank. */
	tier: Tier | null;
};

export type MatrixCell = { a: string; b: string; matches: number; winRate: number | null };

export type MetaView = {
	/** Decks whose Legends could be read; the denominator of every share. */
	decks: number;
	/** The `LINE_LIMIT` most-played lines. */
	byLine: GroupStat[];
	/** The lines left out of `byLine`, so the page can say so rather than pass the list off as whole. */
	unlisted: { lines: number; decks: number; top8: number; wins: number };
	byLegend: GroupStat[];
	/** Every RAM in play (`tournament_decks.ram`, so `legends` is empty), most-played first. */
	byRam: GroupStat[];
	/** What the matrix is drawn over: Legend lines, or RAMs. */
	matrixBy: 'line' | 'ram';
	/** The matrix's rows and columns: the most-played groups, in order. */
	matrixLines: string[];
	/** Every ordered pair of `matrixLines`, including those nobody played (matches 0). */
	matrix: MatrixCell[];
	/** Matches counted in the matrix: between two of the `matrixLines`, each once. */
	crossMatches: number;
	/** Matches between decks of any two different lines, of which the matrix draws only `crossMatches`. */
	crossMatchesTotal: number;
	/** Each of `matrixLines` against the whole field, not only the other lines drawn: its row's overall win rate. */
	matrixTotals: { key: string; matches: number; winRate: number | null }[];
	/** Two-day events in scope: whether Day 1 and Day 2 are worth offering as a choice of rounds. */
	dayTwoEvents: number;
};

const toStat = (row: LineRow, key: string, legends: string[], total: number): GroupStat => {
	const played = row.matchWins + row.matchLosses + row.matchDraws;
	const winRate = played ? (row.matchWins + row.matchDraws / 2) / played : null;
	return {
		key,
		legends,
		decks: row.decks,
		share: total ? row.decks / total : 0,
		winRate,
		matches: played,
		top8: row.top8,
		top64: row.top64,
		wins: row.wins,
		dayTwo: row.dayTwo,
		dayTwoOf: row.dayTwoOf,
		cut: row.cut,
		cutOf: row.cutOf,
		power: rankable(row.decks, played) ? power(winRate, played) : null,
		tier: tierOf(row.decks, winRate, played)
	};
};

/** Most played first; a tie goes to the one that won more, then to the name, so the order is stable. */
const ranked = (a: GroupStat, b: GroupStat) =>
	b.decks - a.decks || b.wins - a.wins || a.key.localeCompare(b.key);

/** Every Legend line, most-played first. Shares are of all lines, whatever a caller then lists. */
function allLines(rows: readonly LineRow[]): GroupStat[] {
	const total = rows.reduce((n, row) => n + row.decks, 0);
	return rows
		.flatMap((row) => (row.line ? [toStat(row, row.line, row.line.split('+'), total)] : []))
		.sort(ranked);
}

/** The `LINE_LIMIT` most-played Legend lines: what a sidebar or a filter needs. */
export function buildLines(rows: readonly LineRow[]): GroupStat[] {
	return allLines(rows).slice(0, LINE_LIMIT);
}

export function buildMeta(input: {
	lines: readonly LineRow[];
	/** One row per RAM (the `line` field holds it), counted the same way. */
	rams: readonly LineRow[];
	/** One row per Legend slug (the `line` field holds the slug), counted the same way. */
	legends: readonly LineRow[];
	matchups: readonly MatchupRow[];
	/** What `matchups` is over; the matrix's rows and columns are its most-played groups. */
	matrixBy?: 'line' | 'ram';
	/** How many of the most-played groups the matrix is drawn for; `MATRIX_SIZE` unless said. */
	matrixSize?: number;
	/** All matches between decks of different groups; defaults to the matrix's own count. */
	crossMatchesTotal?: number;
	/** Each matrix line's matches and score (a draw half) against every other group; see `MetaView.matrixTotals`. */
	totals?: readonly { key: string; matches: number; score: number }[];
	/** Two-day events in scope. */
	dayTwoEvents?: number;
}): MetaView {
	const total = input.lines.reduce((n, row) => n + row.decks, 0);

	const everyLine = allLines(input.lines);
	const byLine = everyLine.slice(0, LINE_LIMIT);
	const unlisted = everyLine.slice(LINE_LIMIT);
	const byLegend = input.legends
		.flatMap((row) => (row.line ? [toStat(row, row.line, [row.line], total)] : []))
		.sort(ranked);

	const ramTotal = input.rams.reduce((n, row) => n + row.decks, 0);
	const byRam = input.rams
		.flatMap((row) => (row.line ? [toStat(row, row.line, [], ramTotal)] : []))
		.sort(ranked)
		.slice(0, LINE_LIMIT);

	const matrixBy = input.matrixBy ?? 'line';
	const matrixLines = (matrixBy === 'ram' ? byRam : byLine)
		.slice(0, input.matrixSize ?? MATRIX_SIZE)
		.map((g) => g.key);

	// Each stored row is one direction (a's Legends played b's); the matrix wants both, so credit
	// the other side with what is left of each match.
	const cells = new Map<string, { n: number; won: number }>();
	const add = (a: string, b: string, n: number, won: number) => {
		const cell = cells.get(`${a}|${b}`) ?? { n: 0, won: 0 };
		cell.n += n;
		cell.won += won;
		cells.set(`${a}|${b}`, cell);
	};
	let crossMatches = 0;
	for (const row of input.matchups) {
		if (!row.a || !row.b) continue;
		add(row.a, row.b, row.matches, row.score);
		add(row.b, row.a, row.matches, row.matches - row.score);
		crossMatches += row.matches;
	}

	const matrix: MatrixCell[] = matrixLines.flatMap((a) =>
		matrixLines.map((b) => {
			const cell = cells.get(`${a}|${b}`);
			return { a, b, matches: cell?.n ?? 0, winRate: cell?.n ? cell.won / cell.n : null };
		})
	);

	return {
		decks: total,
		byLine,
		unlisted: {
			lines: unlisted.length,
			decks: unlisted.reduce((n, g) => n + g.decks, 0),
			top8: unlisted.reduce((n, g) => n + g.top8, 0),
			wins: unlisted.reduce((n, g) => n + g.wins, 0)
		},
		byLegend,
		byRam,
		matrixBy,
		matrixLines,
		matrix,
		crossMatches,
		crossMatchesTotal: input.crossMatchesTotal ?? crossMatches,
		matrixTotals: matrixLines.map((key) => {
			const row = input.totals?.find((total) => total.key === key);
			return {
				key,
				matches: row?.matches ?? 0,
				winRate: row?.matches ? row.score / row.matches : null
			};
		}),
		dayTwoEvents: input.dayTwoEvents ?? 0
	};
}

/**
 * An event's own matchup matrix is drawn only for a field bigger than this: with 32 players or fewer a deck
 * meets too few of the others for a cell to mean anything, and the pairings are the whole story anyway.
 */
export const EVENT_MATRIX_OVER = 32;
export const hasEventMatrix = (players: number): boolean => players > EVENT_MATRIX_OVER;
