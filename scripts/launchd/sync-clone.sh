#!/usr/bin/env bash
#
# Sourced by `scripts/melee-cron.sh`: brings the job's own clone level with origin/main.
#
#   sync_clone <state-file>...      run from the clone's root, after `git fetch origin main`
#
# Returns 0 when the clone is at origin/main, 1 when it could not be put there (and says why on stderr).
#
# A plain fast-forward is the normal case. The clone can also *diverge*: it committed the state files, the push
# never landed, and origin/main has moved on since (the checkout you run `pnpm melee` from commits them too). A
# fast-forward can then never succeed, and every later run used to die here. The state files are the job's own and
# "state pushed from elsewhere wins", so origin/main wins here too, and the stranded commit is dropped.
#
# That is only ever done to a commit that touched nothing but the state files, and only in the job's own clone,
# which is the one whose `.wrangler` is a link to your checkout's (`scripts/launchd/install.sh`). In a real
# checkout, or with anything else at stake, it refuses and leaves the repository alone.

sync_clone() {
	# State pushed from elsewhere wins over this clone's retry bookkeeping. (A state file that is not committed yet,
	# like the event catalog before its first run, has nothing to restore.)
	local file tracked=()
	for file in "$@"; do
		if git cat-file -e "HEAD:$file" 2>/dev/null; then tracked+=("$file"); fi
	done
	if ! git diff --quiet HEAD origin/main -- "$@"; then
		if [ "${#tracked[@]}" -gt 0 ]; then git checkout --quiet -- "${tracked[@]}"; fi
	fi
	git merge --ff-only --quiet origin/main 2>/dev/null && return 0

	if [ ! -L .wrangler ]; then
		echo "can't fast-forward to origin/main, and this is not the job's clone (.wrangler is not a link): left alone" >&2
		return 1
	fi
	local others
	others=$(git diff --name-only 'origin/main...HEAD' | grep -vxF -f <(printf '%s\n' "$@"))
	if [ -n "$others" ]; then
		echo "can't fast-forward to origin/main, and the clone holds commits beyond the state files: left alone ($(echo "$others" | tr '\n' ' '))" >&2
		return 1
	fi

	local dropped
	dropped=$(git rev-list --count 'origin/main..HEAD')
	git reset --hard --quiet origin/main || return 1
	echo "resynced: dropped $dropped state-file commit(s) that never reached origin/main; origin's state wins"
}
