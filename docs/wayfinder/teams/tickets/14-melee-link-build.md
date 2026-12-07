---
status: closed
type: task
blocked_by: [07-link-account-to-melee-player]
---

## Question

Build what ticket 07 settled: an account's **Melee Links** (CONTEXT.md), and matching them to stored results.

- **Schema, additive** (a new migration; never edit an applied one): `melee_links` with a primary key on the lowercased
  username (so a name has one holder, enforced by the database), `user_id` (cascade: deleting an account releases its
  names), the username as typed (for display), `claimed_at`, and `disputed_at` (nullable). A report table for disputes
  (who reported, which link, note, created, resolved). An **expression index on `lower(players.username)`** (none exists) so
  matching does not scan; check with `scale.spec.ts` and the D1 row-read budget.
- **Account page panel** "Melee usernames": add, list, remove. Adding says how many events we hold under that name (a typo
  check and the reward), and what happens next. Says plainly that a rename means **adding the new name and keeping the old**.
  Refuses `__placeholder__`, empty, and over-long input; at most 5 per account; a name already held says so and offers
  **Dispute**, which records a report and emails the operator. A disputed link is marked, not removed.
- **Rules held in the statement**, not a count: the primary key makes "first claim wins" atomic; the 5-name cap is the
  insert-then-recount-then-undo pattern from `teams.ts`.
- **Reads**: a function from account ids to their linked usernames, and the match to `standings` / `tournament_decks`
  (`lower(players.username) = link`), for ticket 08 to call. Not a view of its own.
- **Tests**: claim, case-insensitive uniqueness, the cap, two simultaneous claims of one name (one wins), unlink frees the
  name, account deletion releases names, the match finds history under a name regardless of case, a dispute is recorded
  and flagged. A mutation check on the uniqueness. e2e for the real form (add, duplicate refused, dispute, remove).
- Update `docs/spec/tournaments.md` where it describes `players.username` as the future claim key.

## Resolution

Built, 2026-12-07. **Migration `0017_melee_links` is written and applied locally; it is not applied to production.**
Additive (two tables and one `CREATE INDEX`, nothing rebuilt; `migration-melee-links.spec.ts` pins that), so the app that
is live ignores it. Apply it the way 0016 was (`docs/runbooks/teams-rollout.md`: `wrangler d1 migrations apply DB
--remote`) before deploying this code, because the Account page now reads `melee_links`.

- **Tables.** `melee_links` (primary key the lowercased username, with a `CHECK` that it _is_ lowercase, so the database
  refuses a key that would let two accounts hold one name; `user_id` cascades so deleting an account frees its names),
  `melee_link_disputes` (username not a foreign key, so a ruling can remove the link and the report stays; `reported_by`
  `SET NULL`), and an expression index `players_username_lower_idx` on `lower(username)`. **Superseded by migration 0018 (ticket 08): SQLite uses an index on an expression only against a constant, not in a join, so the match scanned the whole index once per link. 0018 replaces it with a generated `players.username_key` column and an ordinary index, which a join does use.**
- **Data layer** `src/lib/server/db/melee-links.ts` (22 tests, five mutation checks): `claimMeleeLink` (one holder per
  name by `onConflictDoNothing ... returning`; the 5-name cap by insert, recount, undo, tested by interleaving a write),
  `removeMeleeLink`, `disputeMeleeLink` (records, marks `disputed_at`, never moves the link; one open report per name per
  reporter, 5 open per account), `listMeleeLinks` (each with events held), `holderOf`, and **`linkedUsernamesForTeam`**,
  which is the read ticket 08 calls and **applies "Owners and Competitors only" in the query**, so a Viewer's link is never
  selected whatever a view does.
- **Folding.** Keys fold **ASCII only** (`foldUsername`), because that is what SQLite's `lower()` does and the match uses
  it: `toLowerCase()` would make `É` into a key the database can never match.
- **Account page**: a "Melee usernames" panel (link, unlink, events held per name, the "renamed? add the new one, keep the
  old" line, a typo hint when we hold no events under a name, and the dispute form when a name is taken). A disputed link
  shows as disputed to its holder.
- **Operator side** (the process, evidence and rollout are in `docs/runbooks/melee-link-disputes.md`): `pnpm melee:links disputes | dismiss | release | give` (`--remote`, asks first), with the SQL in
  `melee-link-ruling.ts` (6 tests). Each ruling closes the open reports on the name. **Email is optional**: set
  `OPERATOR_EMAIL` and a dispute sends one (`dispute-mail.ts`, escaped and best-effort, never failing the dispute); unset,
  nothing is sent and `disputes` is where to look. Setting that variable is the user's to do.
- **Tests**: 22 data layer, 14 (`links.spec.ts`), 6 ruling, 6 mail, 6 migration, and `e2e/melee-links.spec.ts` (2: link, rename-keeps-old, unlink;
  refused, disputed, marked, released, claimed by the other).
- `docs/spec/tournaments.md` now points at Melee Links where it called the username a future claim key.

**Not done**: a link's `claimed_at` is recorded but nothing reads it (it is there for the operator when ruling).
