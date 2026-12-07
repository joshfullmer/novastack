---
status: open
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

_(open)_
