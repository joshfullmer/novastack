---
status: open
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

_(open)_
