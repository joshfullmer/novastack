# Runbook: the scheduled Melee ingest (launchd)

Every six hours (02:17, 08:17, 14:17, 20:17 local) a LaunchAgent on your Mac runs `scripts/melee-cron.sh`:
`pnpm melee:discover`, then `pnpm melee:pending`, then commits the two state files if they moved in a way
that matters. **It writes production**, unattended, with `--yes`. Nothing here has been run yet.

Why launchd and not a GitHub cron: a workflow would need a Cloudflare API token as a secret, and Melee's
WAF has never been tried against runner IPs. This uses your `wrangler` login and your own IP, exactly as
the manual runs do. A run missed while the Mac sleeps happens once on wake; the next run catches up, since
discover walks back to events already held and pending retries on its own. The one real loss is an event
whose lists appear after its 3-day give-up window: `pnpm melee <id>` repairs it by hand.

## How it fits together

- **A dedicated clone**, `~/.local/share/novastack-melee`, so the job never touches your working tree.
- **Its `.wrangler` is a symlink to your checkout's**, so the local D1 it writes is the one you develop
  against. Local is written first, then production (`--remote`); an event production missed is refetched by
  the next discover, which counts an event known only when every database holds it.
- **The two JSON files belong to the job** (`scripts/melee-pending.json`, `melee-skipped.json`). It keeps
  their retry bookkeeping (`lastTried`, `attempts`) in the clone between runs and commits only when an id
  comes or goes or an entry's reason moves (`scripts/melee-state-changed.ts`). State pushed from elsewhere
  wins over the clone's bookkeeping. Don't hand-edit these files in your checkout without pushing them.
- **A failure notifies.** Any step exiting 2 (an invariant violated, wrangler or Melee unreachable) raises a
  macOS notification with the log path, and the wrapper exits 2. "Not ready yet" is not a failure for a
  sweep. A push to `main` deploys, like any other, so each commit of state is a deploy.

## A backlog bigger than one run

A run has a request budget (600 for `melee:discover`: pages walked and events ingested share it, about 20 requests an
event with lists, so roughly 25 events). A catch-up bigger than that takes several runs, and it works because discover
ingests **oldest first**: the next run's walk stops at the first page with nothing new on it, so what a cut-off run
leaves must lie above what it wrote. Newest first would have stranded the older events, with discover reporting
"nothing new" (`src/lib/tournaments/discover.spec.ts` pins both). A cut-off run exits 2, so the cron job notifies; it
is not a failure, only "run again". To drain a big backlog at once: `pnpm melee:discover --max-requests 3000` repeated
until it says nothing is new.

## Install

From your working checkout, with a local database already there (`pnpm melee` once creates it):

```sh
scripts/launchd/install.sh
```

It clones, installs, links `.wrangler`, writes `~/Library/LaunchAgents/gg.novastack.melee.plist` with the
current `node` on its `PATH` (launchd has none of your shell's), and loads it. Safe to run again.

Before trusting the schedule, run it once and watch:

```sh
launchctl kickstart -k gui/$(id -u)/gg.novastack.melee
tail -f ~/Library/Logs/novastack-melee.log
```

## Is it working?

Three layers, from "look now" to "tell me if it stops":

1. **`pnpm melee:status`** (any directory in your checkout): when the last run was and how it ended, the
   last good run, whether launchd has the agent loaded and how its last run exited. Exit 0 healthy, 1 not.
   Healthy means a good run within 24h (four slots; a Mac asleep overnight runs its missed slot on wake,
   so anything tighter would cry wolf).
2. **The run's own notification.** A step exiting 2 raises a macOS notification with the log path.
3. **The watchdog**, `gg.novastack.melee-watch`, runs `melee-status.ts --notify` daily at 10:03 and says
   nothing unless the check fails. It exists for what the wrapper can't report: an agent that was
   unloaded, a script that wasn't there (the first install, before the files were pushed), a run killed
   half-way (shown as "never finished" after 2h). Its log is `~/Library/Logs/novastack-melee-watch.log`.

Every run writes `~/.local/state/novastack-melee/status.json` (start, finish, good or failed and why,
whether it committed). It's what the check reads; delete it to reset to "never run".

Not covered by any of those, so check by hand now and then, say weekly:

- `pnpm melee:promote --check` exits 1 if production differs from local. It reads every event from both
  databases, so it's a spot check, not a schedule. Its cost against D1's `rows_read` is unmeasured.
- `git -C ~/.local/share/novastack-melee log --oneline -5` shows what the job has committed.
- `pnpm melee --list` shows what is waiting and why.

## Day to day

- Log: `~/Library/Logs/novastack-melee.log` (`tail -n 40` it; `tail -f` never exits). The notification
  names a per-run log under `$TMPDIR`.
- Pause: `launchctl bootout gui/$(id -u)/gg.novastack.melee`. Resume: `scripts/launchd/install.sh`.
- Remove: `bootout`, then delete the plist and the clone.
- Reconcile production with local by hand, as before: `pnpm melee:promote`.

## What can break it

- **node moved.** The plist pins the `node` that was on your `PATH` at install. After an nvm upgrade that
  removes it, runs fail; rerun `scripts/launchd/install.sh`.
- **wrangler login lapsed.** `pnpm exec wrangler login` again. Runs fail with a notification until then.
- **The local database is busy** (dev server or tests holding it). Writes aren't retried; a rerun repairs.
- **Not logged in, or the Mac is off.** A LaunchAgent only runs in your login session.
- **The clone can't fast-forward.** The job now puts a diverged clone back on `origin/main` by itself (`scripts/launchd/sync-clone.sh`,
  pinned by `clone-sync.spec.ts`), but only when everything it holds that origin lacks is a commit of the two state files, and
  only in its own clone (the one whose `.wrangler` is a link). Otherwise it still stops with "clone can't fast-forward"; then
  look at `git log origin/main..HEAD` in the clone, and delete it and reinstall if nothing there matters. **A clone already
  stuck runs its own old copy of the script, so it needs one hand reset to pick this fix up:**
  `git -C ~/.local/share/novastack-melee reset --hard origin/main` (after the fix is pushed).

## Keeping events that no one published lists for (results-only)

Added 2026-12-07 (`docs/wayfinder/teams/tickets/13-*`, `15-*`). An event with no decklists is still refused and retried
for 3 days, as before. **After that** it used to be given up on for good; now `--results-only` keeps it for its results
(standings, rounds and matches, no decks), marked `tournaments.results_only`, so a Team can show a member's results at a
local. It is in no deck statistic and not in the event list.

```sh
pnpm melee --pending --results-only                  # LOCAL, newest first, up to the request budget (2,000)
pnpm melee:pending --results-only                    # production, as the job runs it (--remote --yes)
pnpm melee <id> --results-only                       # one event, if it still shows no list
```

- **Migration first.** `drizzle/0019_results_only.sql` adds the column and an index. Apply it to production before the
  first `--remote` run (`wrangler d1 migrations apply DB --remote`, with 0017 and 0018 if they are not on yet).
- **What it costs.** Measured on a real event: **6 requests** for a 3-round event (details, the page, standings, a request
  per round of matches; it does not ask Melee about each player again, because the refusal that put it here already did).
  The 3,041 events waiting are therefore **about 20,000 requests**, at the client's 500 ms pace, and about ten times the rows
  in `players`, `standings` and `tournament_matches`. The scale audit with ten results-only events beside each ordinary one
  (`TOURNAMENT_RESULTS_ONLY=10 TOURNAMENT_SCALE=300`) shows every public query within a few percent of what it was and **no
  query scanning the tables that grew**, thanks to `tournaments_results_only_idx`. Real `rows_read` on D1 is the number to
  check after the first production batch.
- **Run it in batches.** A run stops at its request budget and says so; the next run carries on with what is left. The
  scheduled job does **not** do this unless you set `MELEE_RESULTS_ONLY=1` where it runs (the plist), because a backfill of
  this size writing to production unattended is something to opt into. Once the backlog is gone, leaving it on keeps new
  events flowing as their wait lapses.
- **Stopping it.** Interrupt, or unset the variable. Nothing is half-written: each event is written whole (`DELETE`, then
  every row) and forgotten from the waiting list only after it succeeds.
- **Undoing one.** `pnpm melee --forget <id>` does not remove a stored event; delete it with
  `DELETE FROM tournaments WHERE id = <id>` (everything it owns cascades), or re-ingest it with `--force` once lists exist.
- **Not for events that were never played.** The ones refused for "no rounds", "no standings" or "not Ended" stay as they
  are: there is nothing to keep.
