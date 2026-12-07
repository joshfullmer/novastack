---
status: closed
type: task
blocked_by: [01-domain-model-and-vocabulary]
---

## Question

Design and ship the schema, additive-only. Migration numbering continues after `0015_meta_version.sql`.

Expected shape, confirmed against ticket 01:

- `teams` (id, name, short code, created_at). Name is a non-unique display label, 1-40 characters:
  no `name_key`, no unique index on it.
- `team_members` (team_id, user_id, role `owner | competitor | viewer`, joined_at), PK on
  (team_id, user_id). The "at least one Owner" invariant lives in the write path, not the schema.
- `team_invites` (code from the short-id machinery in `src/lib/short-id.ts`/`share-codes.ts`, team_id,
  role granted, expires_at at creation + 7 days, created_by, redeemed_at, redeemed_by). Single-use, so no
  `max_uses`/`uses`. Redemption must be one atomic conditional update.
- **Team Folders: a separate `team_folders` table** (decided from the prototype, recommendation of
  2026-12-07): `id`, `team_id` (cascade), `name`, `created_by` **nullable, `ON DELETE SET NULL`**,
  `audience` (`everyone | competitors`, default per ticket 01), `created_at`; plus a nullable
  `decks.team_folder_id` (`SET NULL`). Reasons: `deck_folders.owner_id` is `NOT NULL` with `ON DELETE
CASCADE`, so reusing it would delete a Team's folders when their creator deletes an account, and
  relaxing it is a table rebuild of a table `decks.folder_id` points at, on live data. A separate table
  has no dead `visibility`/`share_code`. Cost: a deck is in "one folder" by an app invariant across
  `folder_id` and `team_folder_id`: filing and taking out clear the other column in the same write,
  tested; consider a `CHECK (folder_id IS NULL OR team_folder_id IS NULL)` if D1 accepts adding it. A
  deck's Team lookup is `decks.team_folder_id -> team_folders -> team_id`; index `decks(team_folder_id)`.
  Existing rows stay null, so no backfill.
- Indexes the prototype showed are needed: `team_members(team_id, role, joined_at)` for the roster
  split and Viewer paging, `team_members(user_id)` for "my teams", and
  `team_invites(team_id, expires_at)` with a `revoked_at` column for the 200-unredeemed count.
- No per-team settings column: there is no co-edit switch in Phase A.

Prove the prod path: run the migration against a copy of production-shaped data and confirm existing
decks and folders are untouched. Add a migration spec following `migration-tournaments.spec.ts`.
Check `drizzle/` journal conventions and update `docs/runbooks` if a deploy step is needed.

## Resolution

Shipped in `drizzle/0016_teams.sql` (journal and snapshot `0016`), `src/lib/server/db/schema.ts` and
`src/lib/teams/roles.ts` (`TEAM_ROLES`, `FOLDER_AUDIENCES`). **Applied to production 2026-12-07** (the user ran
`docs/runbooks/teams-rollout.md` and reported it successful).

**What it is.** Four new tables and one nullable column; no table is rebuilt, renamed or backfilled.

- `teams` (`id`, `code` unique and not null, `name` not unique, `created_at`).
- `team_members` (PK `(team_id, user_id)`, `role`, `joined_at`; indexes `(team_id, role, joined_at)` and
  `(user_id)`). Cascades from both the team and the user.
- `team_invites` (`code` PK, `team_id`, `role`, `created_by`, `created_at`, `expires_at`, `revoked_at`,
  `redeemed_at`, `redeemed_by`; index `(team_id, expires_at)`). `created_by` and `redeemed_by` are `SET NULL`.
- `team_folders` (`id`, `team_id` cascade, `name`, `created_by` nullable `SET NULL`, `audience` default
  `competitors`, `created_at`; index `(team_id)`).
- `decks.team_folder_id` nullable, `ON DELETE SET NULL`, indexed.

**Decisions made and why**

- **No `CHECK` that a deck is in one folder at a time**, and no `CHECK` on the role or audience sets:
  adding either makes Drizzle rebuild the table. The write path holds the rule (ticket 03/04): filing in a
  Team Folder clears `folder_id` in the same write, and taking out clears `team_folder_id`.
- **"A Team always has an Owner" is not a constraint either**, for the same reason, plus no SQL can say it.
- **Invite state is derived**, not stored: open is `redeemed_at IS NULL AND revoked_at IS NULL AND
expires_at > now`.
- **Hand edit to the generated SQL.** `drizzle-kit` writes `ALTER TABLE ... ADD COLUMN ... REFERENCES`
  without the `ON DELETE` clause (the cause of `deleteFolder` unfiling decks by hand since 0004). The
  migration adds `ON DELETE set null` itself; the spec fails without it (deleting a Team Folder or a Team
  raised a foreign-key error). The existing `decks.folder_id` still has no action, unchanged.
- **`teams.code` is `NOT NULL` from the start**, unlike `decks.share_code`: the table is new, so there is
  nothing to backfill and no mid-deploy window to tolerate.

**Proof.** `src/lib/server/db/migration-teams.spec.ts` (13 tests, foreign keys on): existing tables and
rows untouched, `decks` gains exactly one nullable column, nothing dropped or renamed, indexes present,
two Teams may share a name but not a code, a Team Folder survives its creator's deletion, a deck is never
deleted by deleting a folder or a Team. Also rehearsed by hand on a copy of the local database (12 users,
20 decks): no other table's rows changed, every deck kept its row with the column null, `foreign_key_check`
empty. Full unit suite: 96 files, 1601 passed. That is `node:sqlite`, not D1; e2e was not run.

**Not done here, by design.** No data-layer functions and no account-deletion hook (ticket 03), no
permission module or read-path guards (ticket 04). Nothing reads these tables yet, so the live app is
unchanged.
