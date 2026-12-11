#!/usr/bin/env bash
#
# One scheduled pass of the Melee ingest, run by launchd (`scripts/launchd/`, `docs/runbooks/melee-cron.md`).
#
#   1. bring this clone up to date with origin/main
#   2. pnpm melee:discover   new events, written to local D1 and then to PRODUCTION
#   3. pnpm melee:pending    retry the events that weren't ready
#   4. commit and push the state files (pending, skipped, the event catalog), if they moved in a way that matters
#
# Runs in a dedicated clone whose `.wrangler` is a symlink to your working checkout's, so the local
# database it writes is the one you develop against. The two JSON files are owned by this job: it
# keeps their retry bookkeeping (`lastTried`, `attempts`) between runs without committing it.
#
# A failure is the interface, as for the daily workflows: any step exiting 2 (a violated invariant, an
# unreachable wrangler or Melee) raises a macOS notification with the log's path. Routine "not ready
# yet" answers don't (`scripts/melee.ts`, exit codes). Every run also records how it went
# (`scripts/melee-status.ts`), so a run that never happens is noticed too, by the watchdog agent.
#
# launchd runs this under /bin/bash 3.2, where an empty array expanded under `set -u` is an error.
set -uo pipefail

STATE=(scripts/melee-pending.json scripts/melee-skipped.json scripts/melee-events.json)
LOG="$(mktemp -t melee-cron)"
failed=()
committed=

notify() {
	local message="$1"
	echo "!! $message" >&2
	# Best-effort: a headless run has no one to show one to.
	osascript -e "display notification \"${message//\"/\'}\" with title \"novastack melee\"" 2>/dev/null || true
}

# Record the failure, tell a person, stop. The EXIT trap files the outcome either way.
die() {
	failed+=("$1")
	notify "$1"
	exit 2
}

finish() {
	local code=$?
	# The status file is bookkeeping: failing to write it must not change how the run ended.
	node scripts/melee-status.ts finish --code "$code" ${committed:+--committed} -- ${failed[@]+"${failed[@]}"} || true
}

step() {
	local name="$1"
	shift
	echo "== $name ($(date -u +%FT%TZ))"
	"$@" 2>&1 | tee -a "$LOG"
	local code="${PIPESTATUS[0]}"
	if [ "$code" -ge 2 ]; then failed+=("$name exited $code"); fi
}

cd "$(dirname "$0")/.." || exit 2

node scripts/melee-status.ts start || true
trap finish EXIT

[ -d .wrangler ] || die ".wrangler is missing here: it should link to your checkout's (scripts/launchd/install.sh)"

echo "== sync ($(date -u +%FT%TZ))"
git fetch --quiet origin main || die "git fetch failed"
# State pushed from elsewhere (a hand-run `--forget`, say) wins over this clone's bookkeeping, and a clone that has
# diverged from origin/main is put back on it (`scripts/launchd/sync-clone.sh` says when).
. scripts/launchd/sync-clone.sh
sync_clone "${STATE[@]}" || die "clone can't fast-forward to origin/main"
pnpm install --frozen-lockfile --silent || die "pnpm install failed"

step discover pnpm melee:discover
step pending pnpm melee:pending
# Opt-in: keeps the events whose wait for lists has run out, for their results (`docs/runbooks/melee-cron.md`). Each
# run is capped by the request budget, so a large backlog is worked off over several runs. Set in the plist or by hand.
if [ "${MELEE_RESULTS_ONLY:-}" = 1 ]; then step results-only pnpm melee:pending --results-only; fi

# Committed even after a failure: what the state files say is what happened.
node scripts/melee-state-changed.ts
case $? in
	0)
		# The catalog does not exist until the first discover has written it.
		present=()
		for file in "${STATE[@]}"; do [ -e "$file" ] && present+=("$file"); done
		git add -- "${present[@]}"
		if ! git commit --quiet -m 'chore(tournaments): update pending tournaments' -- "${present[@]}"; then
			failed+=("couldn't commit the state files")
		elif git push --quiet origin HEAD:main; then
			committed=1
		else
			# The remote moved since the fetch; the commit touches only the state files, so re-apply it.
			git fetch --quiet origin main
			if git rebase --quiet origin/main && git push --quiet origin HEAD:main; then
				committed=1
			else
				git rebase --abort 2>/dev/null || true
				failed+=("couldn't push the state files")
			fi
		fi
		;;
	1) echo "state files: only retry bookkeeping moved, not committed" ;;
	*) failed+=("couldn't compare the state files") ;;
esac

if [ "${#failed[@]}" -gt 0 ]; then
	notify "${failed[*]}. Log: $LOG"
	exit 2
fi
echo "== done ($(date -u +%FT%TZ))"
