#!/usr/bin/env bash
#
# Sets up the scheduled Melee ingest on this Mac: a dedicated clone, its `.wrangler` linked to this
# checkout's, the ingest agent, and the watchdog that notices when it isn't running. Safe to run again
# (it reloads both agents). Run from your working checkout. See `docs/runbooks/melee-cron.md`.
set -euo pipefail

MAIN="$(git rev-parse --show-toplevel)"
CLONE="${MELEE_CRON_CLONE:-$HOME/.local/share/novastack-melee}"
NODE_BIN="$(dirname "$(command -v node)")"
DOMAIN="gui/$(id -u)"
LABELS=(gg.novastack.melee gg.novastack.melee-watch)

[ -d "$MAIN/.wrangler" ] || { echo "No $MAIN/.wrangler: run pnpm melee once so there is a local database."; exit 1; }

if [ ! -d "$CLONE/.git" ]; then
	git clone --quiet "$(git -C "$MAIN" remote get-url origin)" "$CLONE"
fi
(cd "$CLONE" && git pull --quiet --ff-only && pnpm install --frozen-lockfile --silent)
[ -L "$CLONE/.wrangler" ] || { rm -rf "$CLONE/.wrangler"; ln -s "$MAIN/.wrangler" "$CLONE/.wrangler"; }

mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
for label in "${LABELS[@]}"; do
	plist="$HOME/Library/LaunchAgents/$label.plist"
	# The templates come from the clone, which is what the agents run, not from this checkout.
	sed -e "s|@CLONE@|$CLONE|g" -e "s|@NODE_BIN@|$NODE_BIN|g" -e "s|@HOME@|$HOME|g" \
		"$CLONE/scripts/launchd/$label.plist" > "$plist"
	launchctl bootout "$DOMAIN/$label" 2>/dev/null || true
	launchctl bootstrap "$DOMAIN" "$plist"
done

echo "Installed ${LABELS[*]} (clone: $CLONE, node: $NODE_BIN)."
echo "Run now:  launchctl kickstart -k $DOMAIN/${LABELS[0]}"
echo "Check:    pnpm melee:status"
echo "Log:      tail -n 40 ~/Library/Logs/novastack-melee.log"
