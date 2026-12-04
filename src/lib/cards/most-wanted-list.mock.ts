/**
 * A **mock ban** — a populated Most Wanted log over real cards, for the e2e suite and for looking
 * at the screens before WeirdCo lists anything.
 *
 * Never imported by the app. The `mock-ban` Vite mode swaps it in for `most-wanted-list.ts`
 * (`vite.config.ts`), so production code has no knowledge of it and no runtime switch to leave on.
 * Dates are offsets from today, so the scenario never goes stale: nothing here needs editing on a
 * calendar.
 *
 * One card per situation the real list will meet:
 *
 * | slug                                  | situation                                      |
 * | ------------------------------------- | ---------------------------------------------- |
 * | `take-control`                        | banned at 3 ★                                  |
 * | `the-heist`                           | banned at 2 ★                                  |
 * | `johnny-silverhand-rocking-renegade`  | a **Legend** banned at 1 ★                     |
 * | `sandevistan`                         | banned at 2 ★, then cooled to 1 ★ (Heat moves) |
 * | `safety-override`                     | banned, then **lifted** — legal again          |
 * | `kiroshi-optics`                      | **announced**, takes effect in 14 days         |
 */
import { todayIso, type MostWantedChange } from './most-wanted.ts';

const DAY = 86_400_000;

/** `today` shifted by whole days, as the log's `YYYY-MM-DD`. */
const daysFromToday = (days: number): string => todayIso(new Date(Date.now() + days * DAY));

export const MOCK_MOST_WANTED: readonly MostWantedChange[] = [
	{
		slug: 'take-control',
		heat: 3,
		announcedOn: daysFromToday(-60),
		effectiveOn: daysFromToday(-46),
		rationale: 'Mock ban: warps every metagame it is legal in.'
	},
	{
		slug: 'the-heist',
		heat: 2,
		announcedOn: daysFromToday(-30),
		effectiveOn: daysFromToday(-16),
		rationale: 'Mock ban: leaves too few answers for the decks that cannot race it.'
	},
	{
		slug: 'johnny-silverhand-rocking-renegade',
		heat: 1,
		announcedOn: daysFromToday(-20),
		effectiveOn: daysFromToday(-6),
		rationale: 'Mock ban: a Legend that decides too many Night City Brawls.'
	},
	{
		slug: 'sandevistan',
		heat: 2,
		announcedOn: daysFromToday(-60),
		effectiveOn: daysFromToday(-46),
		rationale: 'Mock ban: speed without a real cost.'
	},
	{
		slug: 'sandevistan',
		heat: 1,
		announcedOn: daysFromToday(-12),
		effectiveOn: daysFromToday(-3),
		rationale: 'Mock review: the surrounding cards moved on, so we expect this to return.'
	},
	{
		slug: 'safety-override',
		heat: 1,
		announcedOn: daysFromToday(-120),
		effectiveOn: daysFromToday(-106),
		rationale: 'Mock ban: a combo piece that went unanswered.'
	},
	{
		slug: 'safety-override',
		heat: null,
		announcedOn: daysFromToday(-34),
		effectiveOn: daysFromToday(-20),
		rationale: 'Mock review: the new set gave decks an answer.'
	},
	{
		slug: 'kiroshi-optics',
		heat: 2,
		announcedOn: daysFromToday(0),
		effectiveOn: daysFromToday(14),
		rationale: 'Mock ban, announced today: the 2-week primer is running.'
	}
];

/** The name `most-wanted-list.ts` exports, so the `mock-ban` Vite mode can swap this in whole. */
export { MOCK_MOST_WANTED as MOST_WANTED };
