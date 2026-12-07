# Runbook: putting the Teams tables on production

Written 2026-12-07. **Every step that touches production is yours to run.** Applied to production
2026-12-07; the user reported it successful. Local is the default for every command below unless it says `--remote`.

What ships: one migration, `drizzle/0016_teams.sql`: four new tables (`teams`, `team_members`,
`team_invites`, `team_folders`) and **one nullable column on `decks`** (`team_folder_id`, null for every
existing row). Nothing is rebuilt, renamed, dropped or backfilled. No page or route uses them yet (the
Teams UI is tickets 03 to 06), so this is the schema alone, and the code already live ignores it.

## Rehearsal already done

On a copy of the local database (12 users, 20 decks, 1 folder, 51 versions): the migration applied, no
other table's rows changed, every deck kept its row with the new column null, `PRAGMA foreign_key_check`
was empty and `integrity_check` was `ok`. `src/lib/server/db/migration-teams.spec.ts` repeats this on
every test run, with foreign keys on, and also pins what deleting a user, a Team Folder or a Team does
(a deck is never deleted by any of them).

That is `node:sqlite`, not D1. D1 enforces foreign keys and runs the same engine, but it has its own
limits; the steps below are how you find out.

## Order, and why

1. **Migrate**, then deploy whenever the Teams code is ready. Either order is safe today, because nothing
   reads the tables, but from ticket 03 on the code queries them, so the migration must come first.
2. There is no data step: no seed row, no backfill.

## Before you start

- [ ] `pnpm lint && pnpm check && pnpm test` pass.
- [ ] Read-only: which migrations production has. Expect it to stop at `0015_meta_version`, with
      `0016_teams` the only one pending: `pnpm exec wrangler d1 migrations list novastack-decks --remote`
- [ ] A restore point. D1 Time Travel is on by default; note the time now:
      `pnpm exec wrangler d1 time-travel info novastack-decks`

## Steps

```sh
# 1. The tables and the column. Lists what is pending and asks first.
pnpm exec wrangler d1 migrations apply novastack-decks --remote
```

Then check, read-only. Every existing deck must still be there, and none is filed in a Team Folder:

```sh
pnpm exec wrangler d1 execute novastack-decks --remote --command \
  "select (select count(*) from decks) decks, (select count(*) from decks where team_folder_id is not null) filed, (select count(*) from teams) teams"
# decks = what it was before; filed = 0; teams = 0
pnpm exec wrangler d1 execute novastack-decks --remote --command "pragma foreign_key_check"
# no rows
```

## If something goes wrong

- **The apply fails part-way:** D1 applies a migration as a batch, so expect none of it to have landed;
  `migrations list` shows. Fix and rerun.
- **Back it out:** it is additive and nothing uses it yet, so drop it rather than restoring (a Time Travel
  restore also rewinds every other table, including anything written since). The index and column first,
  then the tables child to parent:

  ```sh
  pnpm exec wrangler d1 execute novastack-decks --remote --command \
    "DROP INDEX decks_team_folder_idx; ALTER TABLE decks DROP COLUMN team_folder_id; DROP TABLE team_invites; DROP TABLE team_members; DROP TABLE team_folders; DROP TABLE teams; DELETE FROM d1_migrations WHERE name = '0016_teams.sql'"
  ```

  Once Teams have real data, this deletes it; at that point restore from Time Travel instead, or leave the
  tables in place and revert the code, which is also safe.

- `DROP COLUMN` was tried on `node:sqlite`, not on D1. If D1 refuses it, leave the column: it is nullable,
  unindexed once the index is dropped, and ignored by every query that does not name it.
