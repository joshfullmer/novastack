/**
 * How an event was laid out, in words and by round: "Day 1 · 8 rounds · 1,716 players → 18+ points → Day 2 · 3 rounds ·
 * 211 players → Top 16". Melee shows 15 rounds in a row and no day; the layout (`structure.ts`) is what tells them apart.
 * Only a two-day event has a plan worth saying: a one-day event with a cut is its rounds and a Bracket tab.
 */
import type { EventSummary } from './event-view.ts';
import { isPlayoffRound } from './rounds.ts';

type Layout = Pick<
	EventSummary,
	'rounds' | 'playerCount' | 'dayTwoRound' | 'dayTwoPlayers' | 'dayTwoPoints' | 'cutSize'
>;

export type PlanStep = { label: string; detail: string };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const count = (n: number) => n.toLocaleString('en-US');

/** The steps from the first round to the cut, or null for an event with one day. */
export function eventPlan(event: Layout): PlanStep[] | null {
	const { dayTwoRound, dayTwoPlayers, dayTwoPoints, cutSize } = event;
	if (dayTwoRound === null || dayTwoPlayers === null) return null;
	const swiss = event.rounds.filter((round) => !isPlayoffRound(round.name));
	const dayOne = swiss.filter((round) => round.number < dayTwoRound).length;
	return [
		{ label: 'Day 1', detail: `${plural(dayOne, 'round')} · ${count(event.playerCount)} players` },
		...(dayTwoPoints === null
			? []
			: [{ label: `${dayTwoPoints}+ points`, detail: 'to play Day 2' }]),
		{
			label: 'Day 2',
			detail: `${plural(swiss.length - dayOne, 'round')} · ${count(dayTwoPlayers)} players`
		},
		...(cutSize === null ? [] : [{ label: `Top ${cutSize}`, detail: 'single elimination' }])
	];
}

export type Section = 'Day 1' | 'Day 2' | 'Top cut';

/** Which part of a two-day event a round belongs to; null for any round of an event with one day. */
export function sectionOf(
	round: { number: number; name: string },
	event: Pick<EventSummary, 'dayTwoRound'>
): Section | null {
	if (event.dayTwoRound === null) return null;
	if (isPlayoffRound(round.name)) return 'Top cut';
	return round.number < event.dayTwoRound ? 'Day 1' : 'Day 2';
}
