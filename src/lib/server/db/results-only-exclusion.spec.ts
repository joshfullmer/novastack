/**
 * An event kept for its results alone (`tournaments.results_only`, ticket 13/15) must change **nothing** that is about
 * decks. There are ten of them to every ordinary event, so a statistic or a list that quietly counted them would be
 * wrong by a factor of ten and look plausible.
 *
 * The proof is a comparison, not a list of cases: the same ordinary events, once alone and once with results-only
 * events beside them, run through **every exported read function** of the three tournament query modules. Each must
 * answer identically. The exceptions (an event's own page, a Team's views) are asserted separately below.
 */
import { describe, expect, it } from 'vitest';
import type { DeckFilters } from '#lib/tournaments/deck-views.js';
import { ALL_TIME, ANY_EVENTS, type Period } from '#lib/tournaments/period.js';
import { createTestDb } from './test-db.js';
import { seedCorpus } from './test-corpus.js';
import { getDeckDetail, getDeckList, getDecksByLine } from './tournament-decks.js';
import {
	getCardStats,
	getCardUsage,
	getDailyRows,
	getEventKinds,
	getLines,
	getMeta,
	getMirrorGroups,
	getMirrors,
	lineRows,
	ramRows
} from './tournament-stats.js';
import { getEventList, getEventRound, getEventStandings, getEventSummary } from './tournaments.js';

const EVENTS = 24;
const BASE = { events: EVENTS };
const WITH_RESULTS_ONLY = { events: EVENTS, resultsOnlyPerEvent: 3 };

const world = (size: typeof BASE | typeof WITH_RESULTS_ONLY) => {
	const { db, sqlite } = createTestDb();
	seedCorpus(sqlite, size);
	return { db, sqlite };
};

/** Wide, so a results-only event (placed in the same stretch of time) is inside it. */
const span = (sqlite: ReturnType<typeof world>['sqlite']): Period => {
	const row = sqlite
		.prepare('SELECT min(starts_at) a, max(starts_at) b FROM tournaments')
		.get() as {
		a: number;
		b: number;
	};
	return { id: 1, name: 'span', from: row.a, to: row.b + 1, param: null, ...ANY_EVENTS };
};

const deckFilters: DeckFilters = {
	legend: null,
	line: null,
	ram: null,
	cards: [],
	player: null,
	sort: 'finish',
	page: 1
};

async function everything(w: ReturnType<typeof world>) {
	const { db, sqlite } = w;
	const period = span(sqlite);
	const [topLine] = await getLines(db, ALL_TIME);
	const guid = (
		sqlite.prepare('SELECT guid FROM tournament_decks ORDER BY guid LIMIT 1').get() as {
			guid: string;
		}
	).guid;
	const scope = { line: topLine.key, ram: null };
	return {
		kinds: await getEventKinds(db),
		linesAll: await getLines(db, ALL_TIME),
		linesSpan: await getLines(db, period),
		lineRows: await lineRows(db, ALL_TIME),
		ramRows: await ramRows(db, period),
		meta: await getMeta(db, ALL_TIME, { legends: true, rams: true, matchups: 'line' }),
		metaSpan: await getMeta(db, period, { legends: true, rams: true, matchups: false }),
		cards: await getCardStats(db, ALL_TIME),
		cardsByLine: await getCardStats(db, period, scope),
		card: await getCardUsage(db, ALL_TIME, 'card-0'),
		mirrorGroups: await getMirrorGroups(db, ALL_TIME, 'line'),
		mirrors: await getMirrors(db, ALL_TIME, scope),
		daily: await getDailyRows(db, ALL_TIME, 'line'),
		decks: await getDeckList(db, ALL_TIME, deckFilters),
		decksRecent: await getDeckList(db, period, { ...deckFilters, sort: 'recent' }),
		decksByPlayer: await getDeckList(db, ALL_TIME, { ...deckFilters, player: 'Player 12' }),
		shelves: await getDecksByLine(db, ALL_TIME),
		deck: await getDeckDetail(db, guid)
	};
}

/** What a statement scans in full, by SQLite's own plan. A SCAN here is rows read that grow with the corpus. */
function scansOf(
	sqlite: ReturnType<typeof world>['sqlite'],
	captured: { sql: string; params: unknown[] }[]
) {
	const found = new Set<string>();
	for (const { sql, params } of captured) {
		const bound = params.map((v) => (typeof v === 'boolean' ? Number(v) : v));
		for (const row of sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(bound as never[]))) {
			const detail = String(row.detail);
			if (detail.startsWith('SCAN')) found.add(detail.replace(/^SCAN /, '').split(' ')[0]);
		}
	}
	return [...found];
}

describe('what keeping them costs the queries that ignore them', () => {
	it('does not make the matchup matrix, deck lists or card pages read every match or standing', async () => {
		const captured: { sql: string; params: unknown[] }[] = [];
		const { db, sqlite } = createTestDb({
			onQuery: (sql, params) => captured.push({ sql, params })
		});
		// At the real ratio and big enough that the planner's choice matters; a small corpus can plan either way.
		seedCorpus(sqlite, { events: 300, resultsOnlyPerEvent: 10 });
		captured.length = 0;
		await getMeta(db, ALL_TIME, { legends: false, rams: false, matchups: 'line' });
		await getDeckList(db, ALL_TIME, deckFilters);
		await getCardUsage(db, ALL_TIME, 'card-0');
		const scanned = scansOf(sqlite, captured);
		// The tables that grow ten-fold with results-only events. The decks and the events themselves are small.
		expect(scanned).not.toContain('tournament_matches');
		expect(scanned).not.toContain('standings');
		expect(scanned).not.toContain('players');
	});
});

describe('events kept for their results alone', () => {
	it('leave every statistic and deck list exactly as it was', async () => {
		const [alone, beside] = [world(BASE), world(WITH_RESULTS_ONLY)];
		const marked = (
			beside.sqlite.prepare('SELECT count(*) n FROM tournaments WHERE results_only = 1').get() as {
				n: number;
			}
		).n;
		expect(marked).toBe(EVENTS * 3);
		const decksIn = (w: typeof alone) =>
			(w.sqlite.prepare('SELECT count(*) n FROM tournament_decks').get() as { n: number }).n;
		expect(decksIn(beside)).toBe(decksIn(alone));

		const [a, b] = [await everything(alone), await everything(beside)];
		for (const key of Object.keys(a) as (keyof typeof a)[]) {
			expect(b[key], `${key} changed when results-only events were added`).toEqual(a[key]);
		}
	});

	it('are not in the event list, its counts, its kinds or its years', async () => {
		const [alone, beside] = [world(BASE), world(WITH_RESULTS_ONLY)];
		for (const query of [{}, { kinds: ['Brawl' as const] }, { page: 2 }, { q: 'Night' }]) {
			const [a, b] = [await getEventList(alone.db, query), await getEventList(beside.db, query)];
			expect(b, JSON.stringify(query)).toEqual(a);
		}
		expect((await getEventList(beside.db)).total).toBe(EVENTS);
	});

	it('still open on their own page, with their standings and matches and no decks', async () => {
		const { db, sqlite } = world(WITH_RESULTS_ONLY);
		const { id } = sqlite
			.prepare('SELECT id FROM tournaments WHERE results_only = 1 ORDER BY id LIMIT 1')
			.get() as { id: number };
		const event = await getEventSummary(db, id);
		expect(event).not.toBeNull();
		expect(event?.resultsOnly).toBe(true);
		expect((await getEventStandings(db, id, 1)).total).toBeGreaterThan(0);
		expect((await getEventRound(db, id, 1, 1)).total).toBeGreaterThan(0);
		expect(event?.deckCount).toBe(0);
	});
});
