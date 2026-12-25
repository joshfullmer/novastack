/**
 * Ranking an event Melee never ranked, from its matches. The rule was fitted to 482141's round 4 (242 players:
 * every ranking, record and percentage reproduced from rounds 1–4 alone) and is pinned here against 485070, whose
 * final standings and four rounds were captured whole. What the rule gets wrong is declined, not guessed
 * (`derive.ts`).
 */
import { describe, expect, it } from 'vitest';
import { deriveSwissStandings, standingsAfter, type SwissRound } from './derive.ts';
import type { MeleeMatch, MeleeStanding } from './sources.ts';
import { matches, standings, view } from './testing.ts';

const ROUND_NAMES = view.rounds.map((round) => round.name);
const rounds485070: SwissRound[] = view.rounds.map((round) => ({
	name: round.name,
	matches: matches.filter((match) => match.RoundId === round.meleeRoundId)
}));
const idOf = (row: MeleeStanding) => row.Team.Players[0].ID;
const ranks = (rows: readonly MeleeStanding[]) => rows.map((row) => [idOf(row), row.Rank]);

describe('the rule, against an event Melee did rank (485070)', () => {
	it('is the captured Swiss: four rounds and standings that carry the tiebreaks', () => {
		expect(ROUND_NAMES).toEqual(['Round 1', 'Round 2', 'Round 3', 'Round 4']);
		expect(standings.every((row) => row.TeamId !== undefined)).toBe(true);
		expect(standings.every((row) => row.OpponentMatchWinPercentage !== undefined)).toBe(true);
	});

	it('reproduces every player’s ranking, record and tiebreak percentages from the matches alone', () => {
		const result = standingsAfter(standings, rounds485070, standings[0].RoundId);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		const mine = new Map(result.standings.map((row) => [idOf(row), row]));
		for (const row of standings) {
			const got = mine.get(idOf(row))!;
			expect(got, `player ${idOf(row)}`).toMatchObject({
				Rank: row.Rank,
				Points: row.Points,
				MatchWins: row.MatchWins,
				MatchLosses: row.MatchLosses,
				MatchDraws: row.MatchDraws,
				GameWins: row.GameWins,
				GameLosses: row.GameLosses,
				GameDraws: row.GameDraws
			});
			expect(got.OpponentMatchWinPercentage).toBeCloseTo(row.OpponentMatchWinPercentage!, 5);
			expect(got.TeamGameWinPercentage).toBeCloseTo(row.TeamGameWinPercentage!, 5);
			expect(got.OpponentGameWinPercentage).toBeCloseTo(row.OpponentGameWinPercentage!, 5);
		}
	});

	it('ranks the unpublished round when it is the last and the published standings are right', () => {
		// Publish "after round 3" by the rule itself, then derive round 4 and compare with what Melee did publish.
		const three = standingsAfter(standings, rounds485070.slice(0, 3), 1);
		if (!three.ok) throw new Error(three.reason);
		const derived = deriveSwissStandings(three.standings, rounds485070, 3, standings[0].RoundId);
		expect(derived.ok).toBe(true);
		if (!derived.ok) return;
		expect(ranks(derived.standings)).toEqual(ranks(standings));
		expect(derived.standings.map((row) => row.RoundId)).toEqual(
			standings.map((row) => row.RoundId)
		);
		expect(derived.summary).toMatch(/Round 4 was played but Melee never published/);
	});

	it('keeps what the published rows knew: the team, the lists', () => {
		const three = standingsAfter(standings, rounds485070.slice(0, 3), 1);
		if (!three.ok) throw new Error(three.reason);
		const derived = deriveSwissStandings(three.standings, rounds485070, 3, 9);
		if (!derived.ok) throw new Error(derived.reason);
		const before = new Map(standings.map((row) => [idOf(row), row]));
		for (const row of derived.standings) {
			expect(row.Decklists).toEqual(before.get(idOf(row))!.Decklists);
			expect(row.Team).toEqual(before.get(idOf(row))!.Team);
			expect(row.RoundId).toBe(9);
		}
	});
});

describe('what it declines', () => {
	const threeThen = () => {
		const three = standingsAfter(standings, rounds485070.slice(0, 3), 1);
		if (!three.ok) throw new Error(three.reason);
		return three.standings;
	};

	it('a published ranking the rule does not reproduce', () => {
		const published = threeThen().map((row) => ({ ...row }));
		// Swap two players' ranks, as a hand-adjusted result or an unmodelled tiebreak would.
		[published[0].Rank, published[1].Rank] = [published[1].Rank, published[0].Rank];
		const derived = deriveSwissStandings(published, rounds485070, 3, 9);
		expect(derived).toMatchObject({ ok: false });
		expect(derived.ok === false && derived.reason).toMatch(/doesn't reproduce Round 3/);
	});

	it('a published record the matches do not give', () => {
		const published = threeThen().map((row, i) =>
			i === 2 ? { ...row, MatchWins: row.MatchWins + 1 } : row
		);
		const derived = deriveSwissStandings(published, rounds485070, 3, 9);
		expect(derived.ok === false && derived.reason).toMatch(/record/);
	});

	it('tiebreak percentages that differ from Melee’s', () => {
		const published = threeThen().map((row, i) =>
			i === 0 ? { ...row, OpponentMatchWinPercentage: 0.999 } : row
		);
		const derived = deriveSwissStandings(published, rounds485070, 3, 9);
		expect(derived.ok === false && derived.reason).toMatch(/tiebreak percentages/);
	});

	it('a round with a match nobody reported', () => {
		const unfinished = structuredClone(rounds485070);
		const match = unfinished[3].matches[0] as { HasResult: boolean; ResultString: string | null };
		match.HasResult = false;
		match.ResultString = null;
		const derived = deriveSwissStandings(threeThen(), unfinished, 3, 9);
		expect(derived.ok === false && derived.reason).toMatch(/Round 4 has a match with no result/);
	});

	it('standings with no team ids, which break its last ties', () => {
		const published = threeThen().map((row) => {
			const copy: Partial<MeleeStanding> = { ...row };
			delete copy.TeamId;
			return copy as MeleeStanding;
		});
		const derived = deriveSwissStandings(published, rounds485070, 3, 9);
		expect(derived.ok === false && derived.reason).toMatch(/no team ids/);
	});

	it('a player in a match the standings do not list', () => {
		const published = threeThen().slice(1);
		const derived = deriveSwissStandings(published, rounds485070, 3, 9);
		expect(derived.ok).toBe(false);
	});

	it('nothing unpublished to read', () => {
		expect(deriveSwissStandings(standings, rounds485070, 4, 9).ok).toBe(false);
	});
});

describe('the tiebreaks, by hand', () => {
	const player = (id: number) => ({ ID: id, DisplayName: `P${id}`, Username: `p${id}` });
	// Team ids run opposite to the letters, so a tie that falls through to them ranks D first: the cases below
	// must be decided before that.
	const A = 1,
		B = 2,
		C = 3,
		D = 4;
	const team = (id: number) => 100 - id;
	const template = [A, B, C, D].map(
		(id) =>
			({
				Rank: id,
				Points: 0,
				MatchWins: 0,
				MatchLosses: 0,
				MatchDraws: 0,
				GameWins: 0,
				GameLosses: 0,
				GameDraws: 0,
				GameCount: 0,
				Team: { Players: [player(id)] },
				TeamId: team(id),
				Decklists: [],
				FormatId: 'f',
				RoundId: 1,
				TournamentId: 1
			}) as MeleeStanding
	);
	const match = (a: number, b: number, ga: number, gb: number, draws = 0): MeleeMatch => ({
		Competitors: [
			{ Team: { Players: [player(a)] }, GameWins: ga, GameByes: 0 },
			{ Team: { Players: [player(b)] }, GameWins: gb, GameByes: 0 }
		],
		ResultString:
			ga === gb
				? `${ga}-${gb}-${draws} Draw`
				: `P${ga > gb ? a : b} won ${Math.max(ga, gb)}-${Math.min(ga, gb)}-${draws}`,
		GameDraws: draws,
		HasResult: true,
		RoundId: 1,
		TableNumber: 1
	});
	const round1: SwissRound = { name: 'Round 1', matches: [match(A, B, 2, 0), match(C, D, 2, 1)] };
	const round2: SwissRound = { name: 'Round 2', matches: [match(A, C, 2, 0), match(B, D, 2, 0)] };

	const derive = (...rounds: SwissRound[]) => {
		const published = standingsAfter(template, [rounds[0]], 1);
		if (!published.ok) throw new Error(published.reason);
		return deriveSwissStandings(published.standings, rounds, 1, 2);
	};

	it('breaks B and C — level on points and opponents — by game win %, not by team id', () => {
		// B and C are both 1-1; each played the champion and D, so their opponents' match win % is level (2/3).
		// B won 2 games and lost 2 (50%); C won 2 and lost 3 (40%).
		const derived = derive(round1, round2);
		if (!derived.ok) throw new Error(derived.reason);
		expect(derived.standings.map(idOf)).toEqual([A, B, C, D]);
		expect(derived.standings.map((row) => row.Points)).toEqual([6, 3, 3, 0]);
		const [, b, c] = derived.standings;
		expect(b.OpponentMatchWinPercentage).toBeCloseTo(2 / 3, 6);
		expect(c.OpponentMatchWinPercentage).toBeCloseTo(2 / 3, 6);
		expect(b.TeamGameWinPercentage).toBeCloseTo(0.5, 6);
		expect(c.TeamGameWinPercentage).toBeCloseTo(0.4, 6);
	});

	it('floors a match win % at a third, and counts a drawn game as a third of a won one', () => {
		const drawnGame: SwissRound = {
			name: 'Round 2',
			matches: [match(A, C, 1, 1, 1), match(B, D, 2, 0)]
		};
		const derived = derive(round1, drawnGame);
		if (!derived.ok) throw new Error(derived.reason);
		const a = derived.standings.find((row) => idOf(row) === A)!;
		// A: 2-0, then 1-1 with one drawn game: 3 won, 1 lost, 1 drawn → (9 + 1) / 15.
		expect(a.TeamGameWinPercentage).toBeCloseTo(10 / 15, 6);
		expect(a).toMatchObject({ MatchWins: 1, MatchDraws: 1, Points: 4, GameDraws: 1 });
		const d = derived.standings.find((row) => idOf(row) === D)!;
		expect(d.MatchLosses).toBe(2);
		// D lost twice: its own 0 is floored at a third wherever it counts as an opponent.
		const b = derived.standings.find((row) => idOf(row) === B)!;
		// B's opponents: A (1-0-1, 2/3) and D (floored from 0 to 1/3).
		expect(b.OpponentMatchWinPercentage).toBeCloseTo((2 / 3 + 1 / 3) / 2, 6);
	});

	it('counts a double forfeit as a loss for each, not a draw, and a single one as a win for the other', () => {
		const forfeit = (a: number, b: number, who: number[]): MeleeMatch => ({
			Competitors: [
				{ Team: { Players: [player(a)] }, GameWins: 0, GameByes: 0 },
				{ Team: { Players: [player(b)] }, GameWins: 0, GameByes: 0 }
			],
			ResultString: who.map((id) => `P${id} forfeited the match`).join(', '),
			GameDraws: 0,
			HasResult: true,
			RoundId: 1,
			TableNumber: 1
		});
		const both = standingsAfter(
			template,
			[{ name: 'Round 1', matches: [forfeit(A, B, [A, B]), forfeit(C, D, [D])] }],
			1
		);
		if (!both.ok) throw new Error(both.reason);
		const of = (id: number) => both.standings.find((row) => idOf(row) === id)!;
		expect(of(A)).toMatchObject({ MatchLosses: 1, MatchDraws: 0, Points: 0 });
		expect(of(B)).toMatchObject({ MatchLosses: 1, MatchDraws: 0, Points: 0 });
		expect(of(C)).toMatchObject({ MatchWins: 1, Points: 3 });
		expect(of(D)).toMatchObject({ MatchLosses: 1, Points: 0 });
	});

	it('counts a lone "X won 2-0" as a win with its two games, a lone "Not reported" as a draw, but not in a round being ranked', () => {
		const alone = (id: number, result: string, games: number): MeleeMatch => ({
			Competitors: [{ Team: { Players: [player(id)] }, GameWins: games, GameByes: 0 }],
			ResultString: result,
			GameDraws: 0,
			HasResult: true,
			RoundId: 1,
			TableNumber: null
		});
		const round: SwissRound = {
			name: 'Round 1',
			matches: [alone(A, 'P1 won 2-0', 2), alone(B, 'Not reported', 0), match(C, D, 2, 0)]
		};
		const published = standingsAfter(template, [round], 1, Infinity);
		if (!published.ok) throw new Error(published.reason);
		const of = (id: number) => published.standings.find((row) => idOf(row) === id)!;
		expect(of(A)).toMatchObject({ MatchWins: 1, GameWins: 2, Points: 3 });
		expect(of(B)).toMatchObject({ MatchDraws: 1, MatchLosses: 0, Points: 1 });
		// Ranking a round, an unreported match is unfinished: no ranking rests on it.
		const ranking = standingsAfter(template, [round], 1, 0);
		expect(ranking.ok === false && ranking.reason).toMatch(/not reported/);
	});

	it('declines a forfeit that names nobody it can attribute it to', () => {
		const unclear: MeleeMatch = { ...match(A, B, 0, 0), ResultString: 'the match was forfeited' };
		const result = standingsAfter(template, [{ name: 'Round 1', matches: [unclear] }], 1);
		expect(result.ok).toBe(false);
	});

	it('counts a bye as a win worth two games, with no opponent, so it adds nothing to anyone’s opponents’ win %', () => {
		const three = template.slice(0, 3);
		const bye = (id: number): MeleeMatch => ({
			Competitors: [{ Team: { Players: [player(id)] }, GameWins: 0, GameByes: 2 }],
			ResultString: `P${id} was assigned a bye`,
			GameDraws: 0,
			HasResult: true,
			RoundId: 1,
			TableNumber: null
		});
		const first: SwissRound = { name: 'Round 1', matches: [match(A, B, 2, 0), bye(C)] };
		const second: SwissRound = { name: 'Round 2', matches: [match(B, C, 2, 0), bye(A)] };
		const published = standingsAfter(three, [first], 1);
		if (!published.ok) throw new Error(published.reason);
		const derived = deriveSwissStandings(published.standings, [first, second], 1, 2);
		if (!derived.ok) throw new Error(derived.reason);
		expect(derived.standings.map(idOf)).toEqual([A, B, C]);
		expect(derived.standings.map((row) => row.Points)).toEqual([6, 3, 3]);
		// A beat B and had a bye; C had a bye and lost to B: each has exactly one opponent, who is 1-1 (50%).
		expect(derived.standings.map((row) => row.OpponentMatchWinPercentage)).toEqual([
			Math.fround(0.5),
			Math.fround(0.75),
			Math.fround(0.5)
		]);
		// A: a 2-0 win, and the two games a bye is credited.
		expect(derived.standings[0]).toMatchObject({ MatchWins: 2, GameWins: 4 });
	});
});
