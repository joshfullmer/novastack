/**
 * How an event was laid out: whether it had a second day, and how big its top cut was.
 *
 * Melee marks neither. A two-day event is just "Round 1 … Round 11, Top 16, Quarterfinals …", and nothing in the
 * rounds says that Round 9 is a different day. What the matches do say, plainly, is that **a Swiss round with a
 * fraction of the previous round's matches, played by players who were all in that previous round, is a cut to Day 2**
 * (465376, the EOR Chicago main event: 533 matches in Round 8, 106 in Round 9, and everyone with 18 points or more,
 * 6-2 or better, went through). Ordinary attrition is a few percent a round, so the line is far from where it is
 * drawn; across the events held when this was written, only that one crossed it.
 *
 * Pure: rounds and matches in, three numbers out. The ingest stores them on the event (`tournaments.day_two_round`,
 * `day_two_players`, `cut_size`, migration 0021) and `--reparse` recomputes them from stored rows, so the statistics
 * can ask about Day 2 in SQL.
 */
import { recordsFromMatches } from './assertions.ts';
import { isPlayoffRound } from './rounds.ts';

/** A Swiss round with fewer than this share of the previous round's matches starts a second day. */
const DAY_TWO_DROP = 0.6;
/** Rounds smaller than this are not judged: a handful of matches can halve by one drop. */
const LEAST_MATCHES = 20;
/** Of a candidate Day 2 round's players, the share that must have played the round before. */
const CONTINUING = 0.95;

export type Structure = {
	/** The first round of Day 2; null when the event had one day. */
	dayTwoRound: number | null;
	/** Players who played it: the ones who made Day 2. They hold the best final ranks, so `rank <= dayTwoPlayers`. */
	dayTwoPlayers: number | null;
	/** The fewest points a player had entering Day 2 (18 at 465376: 6-2); null when no record can be told. */
	dayTwoPoints: number | null;
	/** Players in the first playoff round (16 for a Top 16); null without a top cut. */
	cutSize: number | null;
};

/** What a match row holds that the structure reads: `recordsFromMatches`'s input. */
export type StructureMatch = Parameters<typeof recordsFromMatches>[0][number];

const players = (matches: readonly StructureMatch[]): Set<number> => {
	const seen = new Set<number>();
	for (const match of matches) {
		seen.add(match.playerA);
		if (match.playerB != null) seen.add(match.playerB);
	}
	return seen;
};

export function structureOf(
	rounds: readonly { number: number; name: string }[],
	matches: readonly StructureMatch[]
): Structure {
	const byRound = new Map<number, StructureMatch[]>();
	for (const match of matches)
		byRound.set(match.round, [...(byRound.get(match.round) ?? []), match]);
	const ordered = [...rounds].sort((x, y) => x.number - y.number);
	const swiss = ordered.filter((round) => !isPlayoffRound(round.name));

	let dayTwoRound: number | null = null;
	let dayTwoPlayers: number | null = null;
	for (let index = 1; index < swiss.length; index += 1) {
		const before = byRound.get(swiss[index - 1].number) ?? [];
		const here = byRound.get(swiss[index].number) ?? [];
		if (before.length < LEAST_MATCHES || here.length >= before.length * DAY_TWO_DROP) continue;
		const playing = players(here);
		const earlier = players(before);
		const continuing = [...playing].filter((id) => earlier.has(id)).length;
		if (playing.size > 0 && continuing >= playing.size * CONTINUING) {
			dayTwoRound = swiss[index].number;
			dayTwoPlayers = playing.size;
			break;
		}
	}

	const firstPlayoff = ordered.find((round) => isPlayoffRound(round.name));
	const cut = firstPlayoff ? players(byRound.get(firstPlayoff.number) ?? []).size : 0;
	return {
		dayTwoRound,
		dayTwoPlayers,
		dayTwoPoints: dayTwoRound === null ? null : pointsEntering(dayTwoRound, matches),
		cutSize: cut > 0 ? cut : null
	};
}

/**
 * The fewest points among the players who played `round`, after the rounds before it. A player in a forfeit against
 * someone has no record to tell (`recordsFromMatches`), so is left out; null if that is everyone.
 */
function pointsEntering(round: number, matches: readonly StructureMatch[]): number | null {
	const through = recordsFromMatches(matches.filter((match) => match.round < round));
	const points = [...players(matches.filter((match) => match.round === round))]
		.map((id) => through.get(id))
		.filter((record) => record !== undefined)
		.map((record) => 3 * record.wins + record.draws);
	return points.length === 0 ? null : Math.min(...points);
}

/**
 * Which events might have had a second day, from the match count of each round alone: the ones `--reparse` then
 * reads every match of, to be sure. A superset of what `structureOf` finds, cheap enough to ask of every event.
 */
export function twoDayCandidates(
	rounds: readonly { tournamentId: number; number: number; name: string; matches: number }[]
): Set<number> {
	const candidates = new Set<number>();
	const swiss = new Map<number, { number: number; matches: number }[]>();
	for (const round of rounds) {
		if (isPlayoffRound(round.name)) continue;
		swiss.set(round.tournamentId, [
			...(swiss.get(round.tournamentId) ?? []),
			{ number: round.number, matches: round.matches }
		]);
	}
	for (const [id, list] of swiss) {
		list.sort((x, y) => x.number - y.number);
		if (
			list.some(
				(r, i) =>
					i > 0 &&
					list[i - 1].matches >= LEAST_MATCHES &&
					r.matches < list[i - 1].matches * DAY_TWO_DROP
			)
		)
			candidates.add(id);
	}
	return candidates;
}
