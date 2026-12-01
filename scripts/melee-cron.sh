#!/usr/bin/env bash
#
# One scheduled pass of the Melee ingest, run by launchd (`scripts/launchd/`, `docs/runbooks/melee-cron.md`).
#
#   1. bring this clone up to date with origin/main
#   2. pnpm melee:discover   new events, written to local D1 and then to PRODUCTION
#   3. pnpm melee:pending    retry the events that weren't ready
#   4. commit and push the two state files, if they moved in a way that matters
#
# Runs in a dedicated clone whose `.wrangler` is a symlink to your working checkout's, so the local
# database it writes is the one you develop against. The two JSON files are owned by this job: it
# keeps their retry bookkeeping (`lastTried`, `attempts`) between runs without committing it.
#
# A failure is the interface, as for the daily workflows: any step exiting 2 (a violated invariant, an
# unreachable wrangler or Melee) raises a macOS notification with the log's tail. Routine "not ready
# yet" answers don't (`scripts/melee.ts`, exit codes).
set -uo pipefail

STATE=(scripts/melee-pending.json scripts/melee-skipped.json)
LOG="$(mktemp -t melee-cron)"
failed=()

notify() {
	local message="$1"
	echo "!! $message" >&2
	# Best-effort: a headless run has no one to show one to.
	osascript -e "display notification \"${message//\"/\'}\" with title \"novastack melee\"" 2>/dev/null || true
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

if [ ! -d .wrangler ]; then
	notify ".wrangler is missing here: it should link to your checkout's (scripts/launchd/install.sh)"
	exit 2
fi

echo "== sync ($(date -u +%FT%TZ))"
git fetch --quiet origin main || { notify "git fetch failed"; exit 2; }
# State pushed from elsewhere (a hand-run `--forget`, say) wins over this clone's bookkeeping.
if ! git diff --quiet HEAD origin/main -- "${STATE[@]}"; then git checkout --quiet -- "${STATE[@]}"; fi
git merge --ff-only --quiet origin/main || { notify "clone can't fast-forward to origin/main"; exit 2; }
pnpm install --frozen-lockfile --silent || { notify "pnpm install failed"; exit 2; }

step discover pnpm melee:discover
step pending pnpm melee:pending

# Committed even after a failure: what the state files say is what happened.
node scripts/melee-state-changed.ts
case $? in
	0)
		git add -- "${STATE[@]}"
		git commit --quiet -m 'chore(tournaments): update pending tournaments' -- "${STATE[@]}"
		if ! git push --quiet origin HEAD:main; then
			# The remote moved since the fetch; the commit touches only the state files, so re-apply it.
			git fetch --quiet origin main
			if ! { git rebase --quiet origin/main && git push --quiet origin HEAD:main; }; then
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
