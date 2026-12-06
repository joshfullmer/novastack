---
status: open
type: task
blocked_by: [01-domain-model-and-vocabulary]
---

## Question

Design and ship the schema, additive-only. Migration numbering continues after `0015_meta_version.sql`.

Expected shape, to be confirmed against ticket 01:

- `teams` (id, name, name_key for case-insensitive uniqueness, owner/creator, created_at).
- `team_members` (team_id, user_id, role, joined_at), PK on (team_id, user_id).
- `team_invites` (code, team_id, role granted, expires_at, max_uses/uses, created_by), codes from the
  existing short-id machinery (`src/lib/short-id.ts`, `share-codes.ts`).
- `deck_folders.team_id` nullable, FK to `teams`, on delete behaviour decided in 01. Existing rows
  stay null and mean "personal", so no backfill is needed.
- A per-team settings column (or table) for the "members may edit each other's decks" switch, default
  off.

Prove the prod path: run the migration against a copy of production-shaped data and confirm existing
decks and folders are untouched. Add a migration spec following `migration-tournaments.spec.ts`.
Check `drizzle/` journal conventions and update `docs/runbooks` if a deploy step is needed.

## Resolution

_(open)_
