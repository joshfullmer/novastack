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
- **Open:** how a Team Folder is stored. `deck_folders.owner_id` is `NOT NULL`, and SQLite cannot relax
  that without rebuilding the table under live data (the same constraint that made `decks.share_code` an
  `ALTER TABLE ADD COLUMN`). Weigh a nullable `team_id` on `deck_folders` plus a non-null creator against
  a separate `team_folders` table plus a nullable `decks.team_folder_id`; either way a deck is in at most
  one folder, and existing rows stay personal with no backfill. Delete behaviour: deleting a Team deletes
  its folders and unfiles their decks; deleting a user must not delete a Team's folders.
- No per-team settings column: there is no co-edit switch in Phase A.

Prove the prod path: run the migration against a copy of production-shaped data and confirm existing
decks and folders are untouched. Add a migration spec following `migration-tournaments.spec.ts`.
Check `drizzle/` journal conventions and update `docs/runbooks` if a deploy step is needed.

## Resolution

_(open)_
