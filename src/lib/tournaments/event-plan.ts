/**
 * Where a two-day event's rounds divide. Melee shows 15 rounds in a row and no day; the layout (`structure.ts`) is what
 * tells them apart. Only a two-day event has sections worth naming: a one-day event with a cut is its rounds and a bracket.
 */
import type { EventSummary } from './event-view.ts';
import { isPlayoffRound } from './rounds.ts';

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

const count = (n: number) => n.toLocaleString('en-US');

/** What a section of a two-day event was, for beside its name: who played it, and what it took to get there. */
export function sectionDetail(
	section: Section,
	event: Pick<EventSummary, 'playerCount' | 'dayTwoPlayers' | 'dayTwoPoints' | 'cutSize'>
): string | null {
	switch (section) {
		case 'Day 1':
			return `${count(event.playerCount)} players`;
		case 'Day 2':
			return event.dayTwoPlayers === null
				? null
				: `${count(event.dayTwoPlayers)} players${event.dayTwoPoints === null ? '' : ` with ${event.dayTwoPoints}+ points`}`;
		case 'Top cut':
			return event.cutSize === null ? null : `Top ${event.cutSize}`;
	}
}
