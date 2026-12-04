/**
 * The Night City's Most Wanted log — **the one file to edit when a ban is announced.**
 *
 * Append a change per card per announcement; never edit or delete an old one (the history is how a
 * lifted or re-heated card stays explainable). Then `pnpm test:unit` — `most-wanted.spec.ts`
 * validates this log against the dataset (typo'd slug, impossible dates, repeated Heat) — and
 * commit. The runbook is `docs/runbooks/most-wanted.md`; the model is `most-wanted.ts`.
 *
 * ```ts
 * {
 *   slug: 'detonate',
 *   heat: 2,                      // 1–3; `null` takes the card off the list
 *   announcedOn: '2027-01-08',    // the blog post's date
 *   effectiveOn: '2027-01-22',    // the first day it is banned
 *   rationale: 'Ends too many games before the opponent can act.'
 * }
 * ```
 *
 * Empty until WeirdCo lists a card (their first post is 2026-12-04; nothing is listed yet). The
 * e2e suite swaps this module for `most-wanted-list.mock.ts` at build time (`vite.config.ts`,
 * mode `mock-ban`) to exercise every surface against a populated list.
 */
import type { MostWantedChange } from './most-wanted.ts';

export const MOST_WANTED: readonly MostWantedChange[] = [];
