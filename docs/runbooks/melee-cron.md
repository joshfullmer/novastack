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
- **The clone can't fast-forward** (someone force-pushed `main`): delete the clone and reinstall.
