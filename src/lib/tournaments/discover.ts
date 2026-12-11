/**
 * Finding Melee tournament ids to ingest: the same search melee.gg's Find Events page runs.
 *
 * That page talks to an ASP.NET Core SignalR hub (`searchHub`, method `Search`) over a websocket and is
 * pushed its results, eight tournaments a page, newest first. It needs no login. A request carries the
 * page's anti-forgery token (a form field) with its matching cookie, and answers arrive as
 * `receiveResponse` pushes: `searchStarted`, `tournamentSearchResults` (`Code` 200, or 404 when the pages
 * run out), then `searchCompleted`. The hub was ASP.NET SignalR 2.1 (`/signalr/negotiate`) until it
 * moved on or before 2026-11-30, when that endpoint began to 404; `docs/research/melee-ingest.md`.
 *
 * This reads and lists. It never ingests, and an id is a candidate, not a promise: whether an event has
 * published decklists is only known when `pnpm melee <id>` fetches it.
 *
 * The protocol is split from the socket: parsing and formatting are pure, `openSearch` takes the socket
 * as an argument, and tests drive it with a fake one. Every page costs one paced request on the
 * `MeleeClient`, as every other request to Melee does.
 */
import * as v from 'valibot';
import { isCanceled } from './ingest.ts';
import { MELEE_ORIGIN, RequestLimitError, USER_AGENT, type MeleeClient } from './client.ts';

/** The tournaments Melee lists under this name. */
export const GAME = 'CyberpunkTCG';

/** Tournaments Melee shows per page. */
export const PAGE_SIZE = 8;

const TOURNAMENTS = 'tournamentSearchResults';

/** What a search result carries that we use; Melee sends about forty more fields. */
const ResultSchema = v.object({
	ID: v.number(),
	Name: v.string(),
	StartDate: v.string(),
	/** "Registration", "In Progress", "Ended", "Canceled". */
	StatusDescription: v.string(),
	/** Null on some events Melee lists (none registered, or cancelled): read as none. */
	Players: v.nullish(v.number()),
	OrganizationName: v.nullish(v.string())
});
export type Found = {
	id: number;
	name: string;
	/** `YYYY-MM-DD`. */
	date: string;
	status: string;
	players: number;
	organizer: string | null;
};

/** A SignalR JSON-protocol message ends with this byte; one websocket frame may carry several. */
const RS = '\x1e';
/** The first thing a client says on the socket, and its reply (`{}`) is the hub saying it is ready. */
const HANDSHAKE = `{"protocol":"json","version":1}${RS}`;
const PING = `{"type":6}${RS}`;

/**
 * Keys lowercased, one level: ASP.NET Core camel-cases what it sends unless told otherwise and the
 * hub we read from was written against Pascal-cased fields, so which one Melee sends is not assumed.
 */
const lowerKeys = (value: unknown): unknown =>
	typeof value === 'object' && value !== null && !Array.isArray(value)
		? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key.toLowerCase(), entry]))
		: value;

const HubMessageSchema = v.looseObject({
	/** Absent on the handshake reply. 1 invocation, 3 completion, 6 ping, 7 close. */
	type: v.optional(v.number()),
	target: v.optional(v.string()),
	arguments: v.optional(v.array(v.unknown())),
	error: v.optional(v.nullable(v.string()))
});
const PushSchema = v.object({
	requestid: v.string(),
	type: v.number(),
	messagetype: v.nullish(v.string()),
	data: v.nullish(v.unknown())
});
/** `Code` is null on success and 404 when the pages run out (measured 2026-11-21). */
const TournamentsDataSchema = v.object({
	code: v.nullish(v.number()),
	json: v.nullish(v.string())
});

export type Page = { found: Found[]; last: boolean };

/** One hub message, as far as a search cares: ready, a result, completion, a failure, or a ping to answer. */
export type Message =
	| { kind: 'ready' }
	| { kind: 'ping' }
	| { kind: 'results'; requestId: string; page: Page }
	| { kind: 'completed'; requestId: string }
	| { kind: 'error'; requestId: string; detail: string };

/** The messages in one websocket frame; a keep-alive or an echo we don't use yields none. */
export function parseFrame(text: string): Message[] {
	const messages: Message[] = [];
	for (const part of text.split(RS)) {
		if (part.trim() === '') continue;
		const message = v.parse(HubMessageSchema, JSON.parse(part));
		if (message.type === undefined) {
			messages.push(
				message.error
					? { kind: 'error', requestId: '', detail: `the handshake failed: ${message.error}` }
					: { kind: 'ready' }
			);
		} else if (message.type === 6) {
			messages.push({ kind: 'ping' });
		} else if (message.type === 7) {
			const detail = message.error
				? `the server closed the connection: ${message.error}`
				: 'closed';
			messages.push({ kind: 'error', requestId: '', detail });
		} else if (message.type === 3 && message.error) {
			messages.push({
				kind: 'error',
				requestId: '',
				detail: `the search failed: ${message.error}`
			});
		} else if (message.type === 1 && message.target?.toLowerCase() === 'receiveresponse') {
			const push = v.safeParse(PushSchema, lowerKeys(message.arguments?.[0]));
			if (!push.success) continue;
			const { requestid: requestId, type, messagetype, data } = push.output;
			if (type === 1) {
				messages.push({ kind: 'error', requestId, detail: JSON.stringify(data ?? null) });
			} else if (messagetype === 'searchCompleted') {
				messages.push({ kind: 'completed', requestId });
			} else if (messagetype === TOURNAMENTS) {
				messages.push({ kind: 'results', requestId, page: parseResults(data) });
			}
		}
	}
	return messages;
}

function parseResults(data: unknown): Page {
	const { code, json } = v.parse(TournamentsDataSchema, lowerKeys(data));
	// The page's own reading of "no more": a 404 and no rows.
	if (code === 404 || !json) return { found: [], last: true };
	const parsed = v.safeParse(v.array(ResultSchema), JSON.parse(json));
	if (!parsed.success) throw new Error(v.summarize(parsed.issues));
	const rows = parsed.output;
	return {
		found: rows.map((row) => ({
			id: row.ID,
			name: row.Name.trim(),
			date: row.StartDate.slice(0, 10),
			status: row.StatusDescription,
			players: row.Players ?? 0,
			organizer: row.OrganizationName?.trim() || null
		})),
		last: rows.length < PAGE_SIZE
	};
}

/** The hub call the page makes: `Search(token, searchId, context, page, game, search, location, filters, timeZone, followed)`. */
export const searchFrame = (token: string, id: string, page: number, search: string, index = 0) =>
	JSON.stringify({
		type: 1,
		invocationId: String(index),
		target: 'Search',
		// Context 2 is tournaments; "Past" is the Find Events filter that lists events that have started.
		arguments: [token, id, 2, page, GAME, search, null, ['Past'], 'UTC', false]
	}) + RS;

/** The page's `__RequestVerificationToken` field. */
export function antiForgeryToken(html: string): string {
	const token = html.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/)?.[1];
	if (!token)
		throw new Error('The search page had no anti-forgery token; Melee may have changed it.');
	return token;
}

/** `name=value` of each cookie a response sets, as a `Cookie` header. */
export const cookiesOf = (response: Response): string =>
	response.headers
		.getSetCookie()
		.map((line) => line.split(';')[0])
		.join('; ');

/** What `openSearch` needs of a websocket; `WebSocket` is wrapped to fit, and tests supply their own. */
export type Socket = {
	send(text: string): void;
	close(): void;
	/** The connection is ready to be written to; sending sooner throws. */
	onOpen(listener: () => void): void;
	onText(listener: (text: string) => void): void;
	onClose(listener: () => void): void;
};
export type OpenSocket = (url: string, headers: Record<string, string>) => Socket;

/** Node's `WebSocket` (undici), which takes handshake headers as an option the DOM types lack. */
export const nodeSocket: OpenSocket = (url, headers) => {
	const Ctor = WebSocket as unknown as new (url: string, options: { headers: object }) => WebSocket;
	const socket = new Ctor(url, { headers });
	return {
		send: (text) => socket.send(text),
		close: () => socket.close(),
		onOpen: (listener) => {
			socket.onopen = listener;
		},
		onText: (listener) => {
			socket.onmessage = (event) => listener(String(event.data));
		},
		onClose: (listener) => {
			socket.onclose = listener;
			socket.onerror = listener;
		}
	};
};

export type Search = {
	/** The tournaments on one page of results (1-based). */
	page(number: number): Promise<Page>;
	close(): void;
};

/**
 * Opens the search: the page for its token and cookie, a SignalR negotiate, a websocket and its handshake.
 * `timeoutMs` bounds each wait on Melee, so a hub that goes quiet fails instead of hanging.
 */
export async function openSearch(
	client: MeleeClient,
	options: { search: string; open?: OpenSocket; timeoutMs?: number }
): Promise<Search> {
	const open = options.open ?? nodeSocket;
	const timeoutMs = options.timeoutMs ?? 20_000;

	const home = await client.response('/Search');
	const cookie = cookiesOf(home);
	const token = antiForgeryToken(await home.text());

	// Negotiate is a POST; with `negotiateVersion=1` the socket connects by `connectionToken`.
	const negotiated = await client.post('/searchHub/negotiate?negotiateVersion=1', { cookie });
	const { connectionId, connectionToken } = v.parse(
		v.looseObject({ connectionId: v.string(), connectionToken: v.optional(v.string()) }),
		await negotiated.json()
	);

	const socket = open(
		`${MELEE_ORIGIN.replace('https', 'wss')}/searchHub?id=${encodeURIComponent(connectionToken ?? connectionId)}`,
		{ 'user-agent': USER_AGENT, cookie }
	);
	socket.onOpen(() => socket.send(HANDSHAKE));

	/** Whoever is waiting on the next frame: the handshake, or a page. */
	let waiting: ((message: Message) => void) | null = null;
	let closed = false;
	socket.onText((text) => {
		let messages: Message[];
		try {
			messages = parseFrame(text);
		} catch (error) {
			// A keep-alive or echo we can't read is not one we are waiting for; a results frame we can't read is.
			if (text.includes(TOURNAMENTS)) {
				const detail = error instanceof Error ? error.message : String(error);
				waiting?.({
					kind: 'error',
					requestId: '',
					detail: `could not read the results: ${detail}`
				});
			}
			return;
		}
		for (const message of messages) {
			// The hub drops a client it hears nothing from, and a search can wait on the pacing for longer.
			if (message.kind === 'ping') socket.send(PING);
			else waiting?.(message);
		}
	});
	socket.onClose(() => {
		closed = true;
		waiting?.({ kind: 'error', requestId: '', detail: 'the connection closed' });
	});

	/** The first message `pick` accepts, or a rejection when Melee errors, closes, or goes quiet. */
	const next = <T>(label: string, pick: (message: Message) => T | undefined) =>
		new Promise<T>((resolve, reject) => {
			if (closed) return reject(new Error(`${label}: the connection is closed.`));
			const timer = setTimeout(() => {
				waiting = null;
				reject(new Error(`${label}: Melee said nothing for ${timeoutMs / 1000}s.`));
			}, timeoutMs);
			waiting = (message) => {
				if (message.kind === 'error') {
					clearTimeout(timer);
					waiting = null;
					return reject(new Error(`${label}: ${message.detail}`));
				}
				const picked = pick(message);
				if (picked === undefined) return;
				clearTimeout(timer);
				waiting = null;
				resolve(picked);
			};
		});

	await next('connecting', (message) => (message.kind === 'ready' ? true : undefined));
	let sent = 0;
	return {
		async page(number) {
			await client.pace(`SEARCH ${options.search || '(all)'} page ${number}`);
			// The page's own scheme: the time in ms is the search's id, and answers echo it back.
			const id = String(Date.now());
			const results = next(`page ${number}`, (message) =>
				message.kind === 'results' && message.requestId === id ? message.page : undefined
			);
			socket.send(searchFrame(token, id, number, options.search, sent++));
			return results;
		},
		close: () => socket.close()
	};
}

/**
 * A search that reopens itself when Melee goes quiet or drops the connection, then asks for the same
 * page again. A long walk (`--deep` is ~1,700 pages) will meet a stall sooner or later, and losing the
 * pages already read to one is the expensive way to find out. The request ceiling is not a stall: it
 * ends the walk.
 */
export async function reconnecting(open: () => Promise<Search>, attempts = 3): Promise<Search> {
	let current = await open();
	return {
		async page(number) {
			for (let attempt = 1; ; attempt += 1) {
				try {
					return await current.page(number);
				} catch (error) {
					if (error instanceof RequestLimitError || attempt >= attempts) throw error;
					current.close();
					current = await open();
				}
			}
		},
		close: () => current.close()
	};
}

/** What decides whether an event found is worth ingesting. */
export type Filters = {
	/** Ids every database being written already holds, which are not candidates. */
	stored: ReadonlySet<number>;
	/** Ids remembered as not ready (`--pending` retries those), which are not candidates either. */
	waiting: ReadonlySet<number>;
	/** Ids skipped for good (`skipped.ts`), which are not candidates and count as ground covered. */
	skipped: ReadonlySet<number>;
	/** Fewest players an event may have. */
	minPlayers: number;
	/** `YYYY-MM-DD`: events that started earlier are left alone; null for no limit. */
	since: string | null;
	/** Words an event's name must contain, any one of them (spaces and case ignored); empty for any name. */
	names: readonly string[];
};

const squash = (text: string) => text.toLowerCase().replace(/\s+/g, '');

/** Whether `name` holds one of `names`, ignoring case and spaces, so "Show Down" is "showdown". */
export const named = (name: string, names: readonly string[]): boolean =>
	names.length === 0 || names.some((word) => squash(name).includes(squash(word)));

export type Discovery = {
	/** Ended, big enough, recent enough, and not stored yet, in the order found (newest first); `ingestOrder` reverses it. */
	candidates: Found[];
	/** Ended but already stored. */
	known: number;
	/** Not Ended yet: Melee refuses these, and `--pending` tries them later. */
	notEnded: Found[];
	/** Called off: no lists, ever, so neither a candidate nor worth waiting for. */
	canceled: number;
	/** Ended, not stored, but already remembered as waiting. */
	waiting: number;
	/** Ended, not stored, but already skipped for good. */
	skipped: number;
	/** Ended but started before `since`. */
	older: number;
	/** Ended but under the player floor. */
	small: number;
	/** Ended but its name holds none of the `names` asked for. */
	unnamed: number;
};

export function sift(found: readonly Found[], filters: Filters): Discovery {
	const result: Discovery = {
		candidates: [],
		known: 0,
		notEnded: [],
		canceled: 0,
		waiting: 0,
		skipped: 0,
		older: 0,
		small: 0,
		unnamed: 0
	};
	const seen = new Set<number>();
	for (const event of found) {
		if (seen.has(event.id)) continue; // the pages shift as events are added; one id can appear twice
		seen.add(event.id);
		if (isCanceled(event.status)) result.canceled += 1;
		else if (event.status !== 'Ended') result.notEnded.push(event);
		else if (filters.stored.has(event.id)) result.known += 1;
		else if (filters.waiting.has(event.id)) result.waiting += 1;
		else if (filters.skipped.has(event.id)) result.skipped += 1;
		else if (filters.since !== null && event.date < filters.since) result.older += 1;
		else if (!named(event.name, filters.names)) result.unnamed += 1;
		else if (event.players < filters.minPlayers) result.small += 1;
		else result.candidates.push(event);
	}
	return result;
}

/**
 * Whether a page of results is where new events end. Results run newest *created* first, so the first
 * page with nothing to ingest that shows ground already covered (an event we hold, one already waiting
 * in the pending list or skipped for good) means every later page was created earlier still. A page of
 * in-progress or tiny events is not such a sign: it has no candidates but proves nothing, so the walk
 * goes on past it. Nor is a page of events that *start* before `since`: an event made earlier can start
 * up to a couple of months later, so start dates say nothing about what lies deeper.
 */
export function settled(page: readonly Found[], filters: Filters): boolean {
	const { candidates, known, waiting, skipped } = sift(page, filters);
	return candidates.length === 0 && (known > 0 || waiting > 0 || skipped > 0);
}

/**
 * The order to ingest candidates in: **oldest first**, which is the reverse of how the search lists them.
 *
 * A run has a request budget and a big backlog can outlast it. The walk of the next run stops at the first page with
 * nothing new on it (`settled`), so what a cut-off run leaves behind must lie *above* what it wrote, where that walk
 * still goes. Newest first would write the top of the list and leave the older events below a page that now reads as
 * covered ground: never reached again, and discover would say "nothing new" while they were missing. Oldest first
 * leaves the newest ones for the next run, which carries on from page 1.
 */
export const ingestOrder = (candidates: readonly Found[]): Found[] => [...candidates].reverse();

/**
 * Walks pages until `pages` are read, Melee has no more, or `onPage` answers `true` (the walk is over).
 * `onPage` runs as each page arrives and may be asynchronous.
 */
export async function walk(
	search: Pick<Search, 'page'>,
	pages: number,
	onPage: (number: number, page: Page) => boolean | void | Promise<boolean | void> = () => {}
): Promise<Found[]> {
	const found: Found[] = [];
	for (let number = 1; number <= pages; number += 1) {
		const page = await search.page(number);
		found.push(...page.found);
		if ((await onPage(number, page)) === true || page.last) break;
	}
	return found;
}

/** One line per event, to read before they are ingested. */
export const eventLines = (candidates: readonly Found[]): string[] =>
	candidates.map(
		(event) =>
			`${String(event.id).padEnd(7)} ${event.date}  ${String(event.players).padStart(3)} players  ${event.name}${event.organizer ? `  (${event.organizer})` : ''}`
	);

/** The command that ingests them. */
export const commandFor = (candidates: readonly Found[]): string =>
	`pnpm melee ${candidates.map((event) => event.id).join(' ')}`;

export const listing = (candidates: readonly Found[]): string[] => [
	...eventLines(candidates),
	'',
	commandFor(candidates)
];
