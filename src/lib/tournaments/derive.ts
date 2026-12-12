/**
 * The final standings of a Swiss event whose organizer played every round but never published the last
 * ones — read from the matches, by Melee's own tiebreaks.
 *
 * Melee ranks Swiss players by points, then three percentages it publishes with every round's standings
 * (opponents' match win %, own game win %, opponents' game win %), then the team id, lowest first. The
 * rule is the familiar one: a win is 3 points and a draw 1; a match win % is `max(1/3, points / 3n)`; a
 * game win % is the same with a drawn game worth a third of a won one; an opponent's % is the mean over
 * everyone played (a bye is no opponent); a player with no opponent has 0.3333. Melee keeps the percentages
 * as float32 and compares them as such.
 *
 * Reverse-engineered on 2026-12-12 from 482141, round 4 (242 players): rounds 1–4 matches alone reproduce
 * every player's points, records and all three percentages, and all 242 ranks. Nothing here is trusted on
 * that, though: **the rule must first reproduce the last round Melee did publish**, rank for rank and
 * record for record, or the event is declined. An event whose organizer dropped players oddly, adjusted
 * points by hand or paired in a way this doesn't model fails that check instead of producing a wrong
 * ranking. Declining is the point; an unknown ranking is refused, not estimated.
 *
 * Only Swiss rounds. A top cut is `infer.ts`'s, and an event with both is declined.
 */
import { matchKind } from './build.ts';
import type { MeleeMatch, MeleeStanding } from './sources.ts';

export type SwissRound = { name: string; matches: readonly MeleeMatch[] };

export type Derived =
	{ ok: true; standings: MeleeStanding[]; summary: string } | { ok: false; reason: string };

/** What Melee gives a player with no opponent, as a tiebreak: 0.3333, not a third. */
const NO_OPPONENT = Math.fround(0.3333);
const FLOOR = 1 / 3;

type Tally = {
	w: number;
	l: number;
	d: number;
	gw: number;
	gl: number;
	gd: number;
	opponents: number[];
};

const idOf = (standing: Pick<MeleeStanding, 'Team'>) => standing.Team.Players[0].ID;

/**
 * Every player's record over `rounds`, or why it can't be read. From round index `strictFrom` on, a match with no
 * result (or "Not reported") refuses: those are the rounds being ranked. Before it, Melee has already ranked the round,
 * so whatever it counted is taken as it counted it.
 */
function tabulate(
	players: ReadonlySet<number>,
	rounds: readonly SwissRound[],
	strictFrom: number
): { ok: true; tallies: Map<number, Tally> } | { ok: false; reason: string } {
	const tallies = new Map<number, Tally>(
		[...players].map((id) => [id, { w: 0, l: 0, d: 0, gw: 0, gl: 0, gd: 0, opponents: [] }])
	);
	for (const [index, round] of rounds.entries()) {
		const strict = index >= strictFrom;
		for (const match of round.matches) {
			const kind = matchKind(match);
			if (kind === null) {
				if (strict && match.Competitors.length > 0) {
					return { ok: false, reason: `${round.name} has a match with no result` };
				}
				continue;
			}
			const [a, b] = match.Competitors;
			const mine = tallies.get(idOf(a));
			if (!mine || (b && !tallies.has(idOf(b)))) {
				return { ok: false, reason: `${round.name} names a player the standings don't` };
			}
			if (!b) {
				// Alone. A forfeit is a loss. "Not reported" is a draw in Melee's records (466870), which a round we are
				// ranking can't rest on: that match is unfinished. Anything else is a win with no opponent to show for it:
				// a bye (credited two games as `GameByes`) or a win over someone since removed ("X won 2-0", the games
				// as `GameWins`).
				const result = match.ResultString ?? '';
				if (kind === 'forfeit') mine.l += 1;
				else if (/not reported/i.test(result)) {
					if (strict)
						return { ok: false, reason: `${round.name} has a match that was not reported` };
					mine.d += 1;
				} else {
					mine.w += 1;
					mine.gw += a.GameByes + a.GameWins;
				}
				continue;
			}
			const theirs = tallies.get(idOf(b))!;
			mine.opponents.push(idOf(b));
			theirs.opponents.push(idOf(a));
			const draws = match.GameDraws;
			for (const [x, won, lost] of [
				[mine, a.GameWins, b.GameWins],
				[theirs, b.GameWins, a.GameWins]
			] as const) {
				x.gw += won;
				x.gl += lost;
				x.gd += draws;
			}
			if (kind === 'forfeit') {
				// Nobody played: "X forfeited the match", and, when both did, "X forfeited the match, Y forfeited
				// the match", which Melee counts a loss for each (482415), not the draw that no games would suggest.
				const result = match.ResultString ?? '';
				const forfeited = (side: typeof a) =>
					result.includes(`${side.Team.Players[0].DisplayName} forfeited the match`);
				const [fa, fb] = [forfeited(a), forfeited(b)];
				if (!fa && !fb)
					return { ok: false, reason: `${round.name} has a forfeit it can't attribute` };
				if (fa) mine.l += 1;
				else mine.w += 1;
				if (fb) theirs.l += 1;
				else theirs.w += 1;
			} else if (kind === 'draw' || a.GameWins === b.GameWins) {
				mine.d += 1;
				theirs.d += 1;
			} else if (a.GameWins > b.GameWins) {
				mine.w += 1;
				theirs.l += 1;
			} else {
				theirs.w += 1;
				mine.l += 1;
			}
		}
	}
	return { ok: true, tallies };
}

const matchWinPct = (t: Tally) => {
	const played = t.w + t.l + t.d;
	return played === 0 ? FLOOR : Math.max(FLOOR, (3 * t.w + t.d) / (3 * played));
};
const gameWinPct = (t: Tally) => {
	const played = t.gw + t.gl + t.gd;
	return played === 0 ? FLOOR : Math.max(FLOOR, (3 * t.gw + t.gd) / (3 * played));
};

type Ranked = {
	id: number;
	points: number;
	omw: number;
	gw: number;
	ogw: number;
	teamId: number;
	rank: number;
	tally: Tally;
};

function rank(tallies: ReadonlyMap<number, Tally>, teamIds: ReadonlyMap<number, number>): Ranked[] {
	const mean = (ids: readonly number[], of: (t: Tally) => number) =>
		ids.length === 0
			? NO_OPPONENT
			: Math.fround(ids.reduce((sum, id) => sum + of(tallies.get(id)!), 0) / ids.length);
	return [...tallies]
		.map(([id, tally]) => ({
			id,
			points: 3 * tally.w + tally.d,
			omw: mean(tally.opponents, matchWinPct),
			gw: Math.fround(gameWinPct(tally)),
			ogw: mean(tally.opponents, gameWinPct),
			teamId: teamIds.get(id)!,
			rank: 0,
			tally
		}))
		.toSorted(
			(p, q) =>
				q.points - p.points || q.omw - p.omw || q.gw - p.gw || q.ogw - p.ogw || p.teamId - q.teamId
		)
		.map((row, i) => ({ ...row, rank: i + 1 }));
}

/**
 * Everyone in `template`, ranked by the matches of `rounds`, as standings after the last of them. Each row keeps
 * what the template knew about the player (team, decklists); only the results are recomputed. Rounds from index
 * `strictFrom` on refuse a match with no result; by default every round does.
 */
export function standingsAfter(
	template: readonly MeleeStanding[],
	rounds: readonly SwissRound[],
	roundId: number,
	strictFrom = 0
): { ok: true; standings: MeleeStanding[] } | { ok: false; reason: string } {
	const teamIds = new Map<number, number>();
	for (const row of template) {
		if (row.TeamId === undefined)
			return { ok: false, reason: 'Melee sent no team ids, which break its last ties' };
		teamIds.set(idOf(row), row.TeamId);
	}
	const counted = tabulate(new Set(teamIds.keys()), rounds, strictFrom);
	if (!counted.ok) return counted;
	const byId = new Map(template.map((row) => [idOf(row), row]));
	return {
		ok: true,
		standings: rank(counted.tallies, teamIds).map(
			({ id, rank: place, points, omw, gw, ogw, tally }) => ({
				...byId.get(id)!,
				Rank: place,
				Points: points,
				MatchWins: tally.w,
				MatchLosses: tally.l,
				MatchDraws: tally.d,
				GameWins: tally.gw,
				GameLosses: tally.gl,
				GameDraws: tally.gd,
				GameCount: tally.gw + tally.gl + tally.gd,
				OpponentMatchWinPercentage: omw,
				TeamGameWinPercentage: gw,
				OpponentGameWinPercentage: ogw,
				RoundId: roundId
			})
		)
	};
}

/** Melee prints these to seven digits, 0.3333 for "nobody played"; four decimals is the finest it is held to. */
const close = (mine: number, theirs: number) => Math.abs(mine - theirs) < 1e-4;

export function deriveSwissStandings(
	/** The last standings Melee published, every player. */
	published: readonly MeleeStanding[],
	/** Every Swiss round in order, up to and including the last one to be ranked. */
	rounds: readonly SwissRound[],
	/** How many of `rounds` the `published` standings are after. */
	publishedThrough: number,
	/** Melee's id for the last of `rounds`, which the derived rows are standings after. */
	finalRoundId: number
): Derived {
	const no = (reason: string): Derived => ({ ok: false, reason });
	if (publishedThrough < 1 || publishedThrough >= rounds.length) {
		return no('there is no unpublished Swiss round to read a ranking from');
	}
	const players = new Set(published.map(idOf));
	const teamIds = new Map<number, number>();
	for (const row of published) {
		if (row.TeamId === undefined) return no('Melee sent no team ids, which break its last ties');
		teamIds.set(idOf(row), row.TeamId);
	}

	// Proof first: the rule must reproduce what Melee did publish.
	const before = tabulate(players, rounds.slice(0, publishedThrough), Infinity);
	if (!before.ok) return no(before.reason);
	const check = new Map(rank(before.tallies, teamIds).map((row) => [row.id, row]));
	for (const row of published) {
		const mine = check.get(idOf(row))!;
		const name = row.Team.Players[0].DisplayName;
		const wrong = (what: string) =>
			no(
				`the tiebreak rule doesn't reproduce ${rounds[publishedThrough - 1].name}: ${name}'s ${what}`
			);
		if (mine.rank !== row.Rank) return wrong(`rank is ${row.Rank}, not ${mine.rank}`);
		const t = mine.tally;
		if (
			mine.points !== row.Points ||
			t.w !== row.MatchWins ||
			t.l !== row.MatchLosses ||
			t.d !== row.MatchDraws ||
			t.gw !== row.GameWins ||
			t.gl !== row.GameLosses ||
			t.gd !== row.GameDraws
		) {
			return wrong('record');
		}
		const percentages = [
			[row.OpponentMatchWinPercentage, mine.omw],
			[row.TeamGameWinPercentage, mine.gw],
			[row.OpponentGameWinPercentage, mine.ogw]
		] as const;
		if (percentages.some(([theirs, ours]) => theirs !== undefined && !close(ours, theirs))) {
			return wrong('tiebreak percentages');
		}
	}

	const after = standingsAfter(published, rounds, finalRoundId, publishedThrough);
	if (!after.ok) return no(after.reason);
	const standings = after.standings;
	const unpublished = rounds.slice(publishedThrough).map((round) => round.name);
	return {
		ok: true,
		standings,
		summary:
			`${unpublished.join(', ')} ${unpublished.length === 1 ? 'was' : 'were'} played but Melee never published ` +
			`standings for ${unpublished.length === 1 ? 'it' : 'them'}, so the final ranking is derived from the matches by ` +
			`Melee's tiebreaks (the same rule reproduced ${rounds[publishedThrough - 1].name}, ${published.length} players, exactly).`
	};
}
