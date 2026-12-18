import { error } from '@sveltejs/kit';
import {
	getCardConversion,
	getCardSwiss,
	getLines,
	ramRows
} from '#lib/server/db/tournament-stats.js';
import {
	buildConversion,
	buildSwiss,
	day2Tiles,
	swissRate,
	swissTiles
} from '#lib/tournaments/cards.js';
import { ALL_TIME } from '#lib/tournaments/period.js';
import { isPossibleLine, LINE, RAM_PER_LEGEND } from '#lib/tournaments/present.js';
import { parseRam } from '#lib/tournaments/ram.js';
import { choose } from '#lib/tournaments/url.js';
import type { PageServerLoad } from './$types';

/**
 * Which Cards the decks that made this event's Day 2 ran, against the ones that didn't: for one Legend line or
 * RAM (or every deck), the main-deck or sideboard Cards ranked by how many of their decks went through.
 * Only an event that had a Day 2 has an answer.
 */
export const load: PageServerLoad = async ({ locals, parent, url }) => {
	const { event } = await parent();
	if (event.deckCount === 0) error(404, 'No decks to read');

	// What the Cards are rated on: whether the deck made Day 2, if the event had one, or how it did in Swiss.
	const metrics =
		event.dayTwoPlayers === null ? (['swiss'] as const) : (['day2', 'swiss'] as const);
	const by = choose<'day2' | 'swiss'>(url.searchParams.get('by'), metrics, metrics[0]);

	const scope = { ...ALL_TIME, eventId: event.id };
	const asked = url.searchParams.get('line');
	const line = asked !== null && LINE.test(asked) ? asked : null;
	const ram = parseRam(url.searchParams.get('ram'), RAM_PER_LEGEND);
	const board = choose(url.searchParams.get('board'), ['main', 'side'], 'main');

	// A line nobody can have played has no decks; saying so costs no query.
	const impossible = line !== null && !isPossibleLine(line);
	const rated = async () => {
		if (by === 'swiss') {
			const swiss = impossible
				? { baseline: { decks: 0, won: 0, lost: 0, drawn: 0 }, cards: [] }
				: await locals.cached('getCardSwiss', [scope, line, ram, board], () =>
						getCardSwiss(locals.db, scope, { line, ram }, board)
					);
			return {
				tiles: swissTiles(buildSwiss(swiss.cards)),
				field: swissRate(swiss.baseline) ?? 0,
				decks: swiss.baseline.decks
			};
		}
		const conversion = impossible
			? { baseline: { decks: 0, dayTwo: 0 }, cards: [] }
			: await locals.cached('getCardConversion', [scope, line, ram, board], () =>
					getCardConversion(locals.db, scope, { line, ram }, board)
				);
		const { decks, dayTwo } = conversion.baseline;
		return {
			tiles: day2Tiles(buildConversion(conversion.cards)),
			field: decks ? dayTwo / decks : 0,
			decks
		};
	};

	const [lines, rams, view] = await Promise.all([
		locals.cached('getLines', scope, () => getLines(locals.db, scope)),
		locals.cached('ramRows', scope, () => ramRows(locals.db, scope)),
		rated()
	]);
	return {
		line,
		ram,
		board,
		by,
		metrics,
		lines: lines.slice(0, 8),
		rams: rams
			.flatMap((row) => (row.line ? [{ ram: row.line, decks: row.decks }] : []))
			.sort((a, b) => b.decks - a.decks || a.ram.localeCompare(b.ram))
			.slice(0, 8),
		...view
	};
};
