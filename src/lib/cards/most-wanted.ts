/**
 * Night City's Most Wanted — the Cyberpunk TCG ban list (CONTEXT.md, "Night City's Most Wanted").
 *
 * The list is **curated**, not derived. The source API's `legality` carries no ban data and no
 * reason code (`docs/netdeck-api-notes.md`), and WeirdCo announces changes in a blog post weeks
 * before they take effect. So the data is a flat, append-only log of *changes* in
 * `most-wanted-list.ts`, and everything here is a pure function of `(log, today)` — nothing is
 * baked into `cards.json`, so a ban is one edit to one file and never an ingest.
 *
 * A **change** says "from `effectiveOn`, this card's Heat is `heat`" (`null` = off the list).
 * One log covers all four things the official post describes: a card joining, a Heat changing, a
 * card leaving, and a card coming back. Announced-but-not-yet-effective changes are what make the
 * 2-week primer visible (`upcoming`).
 *
 * Dates are `YYYY-MM-DD` and compared as UTC. WeirdCo has not said what time of day a change takes
 * effect or in which timezone; this is the conservative-to-implement reading, recorded in
 * `docs/spec/deckbuilder.md` ("Most Wanted"). `today` is always a parameter so a mock ban can be
 * tested without faking the clock.
 */
import * as v from 'valibot';

/** The blog post that defines the list; linked from the Ban List page. */
export const MOST_WANTED_POST_URL = 'https://cyberpunktcg.com/blog/legality-philosophy';

/** 1 ★ is expected to be temporary, 3 ★ is "very little confidence it will ever return". */
export const HEATS = [1, 2, 3] as const;
export type Heat = (typeof HEATS)[number];

export const HEAT_MEANING: Readonly<Record<Heat, string>> = {
	1: 'Expected to be temporary. Actively reviewed for a return to play.',
	2: 'May return to play, but reviewed less often.',
	3: 'Very little confidence it will ever return to constructed play.'
};

const IsoDate = v.pipe(v.string(), v.isoDate('not a YYYY-MM-DD date'));

export const MostWantedChangeSchema = v.strictObject({
	/** The Card slug (ADR 0001) — a Legend is one Card, not its base name. */
	slug: v.pipe(v.string(), v.nonEmpty()),
	/** The Heat from `effectiveOn` onward; `null` removes the card from the list. */
	heat: v.nullable(v.picklist(HEATS, 'heat is 1, 2 or 3')),
	announcedOn: IsoDate,
	effectiveOn: IsoDate,
	/** WeirdCo's stated reason, in one sentence of our words. Shown on the card page. */
	rationale: v.pipe(v.string(), v.nonEmpty())
});
export type MostWantedChange = v.InferOutput<typeof MostWantedChangeSchema>;

/** Today as the `YYYY-MM-DD` the log is written in, in UTC. */
export function todayIso(now: Date = new Date()): string {
	return now.toISOString().slice(0, 10);
}

/** A card's place on the list on one day. `null` from `standingOf` means it was never listed. */
export type Standing = {
	/** The Heat in effect today, or `null` when not on the list (never listed, or since lifted). */
	heat: Heat | null;
	/** The change that put `heat` in effect — `null` when `heat` is `null` and never was listed. */
	current: MostWantedChange | null;
	/** The next change that is announced but not yet in effect, if any. */
	upcoming: MostWantedChange | null;
};

/** Changes for one card, in the order they take effect (the log's own order breaks ties). */
function changesFor(log: readonly MostWantedChange[], slug: string): MostWantedChange[] {
	return log
		.filter((change) => change.slug === slug)
		.sort((a, b) => a.effectiveOn.localeCompare(b.effectiveOn));
}

function standingFrom(changes: readonly MostWantedChange[], today: string): Standing | null {
	if (changes.length === 0) return null;
	const inEffect = changes.filter((change) => change.effectiveOn <= today);
	const current = inEffect.at(-1) ?? null;
	return {
		heat: current?.heat ?? null,
		current,
		upcoming: changes.find((change) => change.effectiveOn > today) ?? null
	};
}

export function standingOf(
	log: readonly MostWantedChange[],
	slug: string,
	today: string = todayIso()
): Standing | null {
	return standingFrom(changesFor(log, slug), today);
}

/** The Heat a card is banned at today, or `null` when it is legal as far as the list goes. */
export function heatOf(
	log: readonly MostWantedChange[],
	slug: string,
	today: string = todayIso()
): Heat | null {
	return standingOf(log, slug, today)?.heat ?? null;
}

export const isBanned = (
	log: readonly MostWantedChange[],
	slug: string,
	today: string = todayIso()
): boolean => heatOf(log, slug, today) !== null;

/**
 * Whether a change is a **new ban** for a card the list doesn't hold today — the only upcoming
 * change a deck builder needs warning about. A Heat change on a banned card or a lift isn't news
 * to a deck that already carries the "banned" issue or that becomes legal.
 */
export const isIncomingBan = (
	standing: Standing | null
): standing is Standing & {
	upcoming: MostWantedChange & { heat: Heat };
} => standing !== null && standing.heat === null && standing.upcoming?.heat != null;

export type Listing = {
	slug: string;
	standing: Standing & { heat: Heat; current: MostWantedChange };
};

/** Every card banned today, ordered by Heat (hottest first) then slug — the Ban List page's order. */
export function listings(log: readonly MostWantedChange[], today: string = todayIso()): Listing[] {
	const slugs = [...new Set(log.map((change) => change.slug))];
	return slugs
		.flatMap((slug): Listing[] => {
			const standing = standingOf(log, slug, today);
			return standing?.heat != null && standing.current !== null
				? [{ slug, standing: standing as Listing['standing'] }]
				: [];
		})
		.sort((a, b) => b.standing.heat - a.standing.heat || a.slug.localeCompare(b.slug));
}

/** Cards that are not banned today but will be — the 2-week primer, as a list. */
export function incoming(
	log: readonly MostWantedChange[],
	today: string = todayIso()
): { slug: string; change: MostWantedChange & { heat: Heat } }[] {
	return [...new Set(log.map((change) => change.slug))]
		.flatMap((slug) => {
			const standing = standingOf(log, slug, today);
			return isIncomingBan(standing) ? [{ slug, change: standing.upcoming }] : [];
		})
		.sort(
			(a, b) =>
				a.change.effectiveOn.localeCompare(b.change.effectiveOn) || a.slug.localeCompare(b.slug)
		);
}

/**
 * Everything wrong with a log, as messages — empty when it is sound. A pure function so the same
 * rules run in the unit suite against the real list (a typo'd slug fails CI, not a visitor) and
 * against any mock.
 *
 * Deliberately **not** enforced: WeirdCo's promise of 2 weeks' notice. It is their promise, not
 * our invariant; a build that refused to ship because they once gave 10 days would be a worse
 * failure than the early ban it was guarding against.
 */
export function problemsIn(log: readonly unknown[], knownSlugs: ReadonlySet<string>): string[] {
	const problems: string[] = [];
	const parsed: MostWantedChange[] = [];

	log.forEach((raw, index) => {
		const result = v.safeParse(MostWantedChangeSchema, raw);
		if (!result.success) {
			for (const issue of result.issues) {
				problems.push(`entry ${index}: ${issue.message}`);
			}
			return;
		}
		parsed.push(result.output);
	});

	for (const change of parsed) {
		if (!knownSlugs.has(change.slug)) {
			problems.push(`${change.slug}: no card with that slug in the dataset`);
		}
		if (change.effectiveOn < change.announcedOn) {
			problems.push(
				`${change.slug}: effective ${change.effectiveOn} before announced ${change.announcedOn}`
			);
		}
	}

	for (const slug of new Set(parsed.map((change) => change.slug))) {
		const changes = changesFor(parsed, slug);
		changes.forEach((change, index) => {
			const previous = changes[index - 1];
			if (previous?.effectiveOn === change.effectiveOn) {
				problems.push(`${slug}: two changes take effect on ${change.effectiveOn}`);
			}
			if ((previous?.heat ?? null) === change.heat) {
				problems.push(
					previous === undefined
						? `${slug}: first change on ${change.effectiveOn} removes a card that was never listed`
						: `${slug}: change on ${change.effectiveOn} repeats the previous heat`
				);
			}
		});
	}

	return problems;
}

/** `★★` — the Heat as the post writes it. Pair with `heatLabel` wherever a screen reader sees it. */
export const heatStars = (heat: Heat): string => '★'.repeat(heat);

export const heatLabel = (heat: Heat): string => `${heat} ${heat === 1 ? 'star' : 'stars'}`;

/** `2027-01-15` → `January 15, 2027`. Fixed locale and UTC so server and client agree. */
export function formatEffective(date: string): string {
	return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
		year: 'numeric',
		month: 'long',
		day: 'numeric',
		timeZone: 'UTC'
	});
}
