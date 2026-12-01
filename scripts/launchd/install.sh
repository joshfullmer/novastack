#!/usr/bin/env bash
#
# Sets up the scheduled Melee ingest on this Mac: a dedicated clone, its `.wrangler` linked to this
# checkout's, and a LaunchAgent. Safe to run again (it reloads the agent). Run from your working
# checkout. See `docs/runbooks/melee-cron.md`.
set -euo pipefail

LABEL=gg.novastack.melee
MAIN="$(git rev-parse --show-toplevel)"
CLONE="${MELEE_CRON_CLONE:-$HOME/.local/share/novastack-melee}"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
NODE_BIN="$(dirname "$(command -v node)")"

[ -d "$MAIN/.wrangler" ] || { echo "No $MAIN/.wrangler: run pnpm melee once so there is a local database."; exit 1; }

if [ ! -d "$CLONE/.git" ]; then
	git clone --quiet "$(git -C "$MAIN" remote get-url origin)" "$CLONE"
fi
(cd "$CLONE" && pnpm install --frozen-lockfile --silent)
[ -L "$CLONE/.wrangler" ] || { rm -rf "$CLONE/.wrangler"; ln -s "$MAIN/.wrangler" "$CLONE/.wrangler"; }

mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
sed -e "s|@CLONE@|$CLONE|g" -e "s|@NODE_BIN@|$NODE_BIN|g" -e "s|@HOME@|$HOME|g" \
	"$MAIN/scripts/launchd/$LABEL.plist" > "$PLIST"

DOMAIN="gui/$(id -u)"
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
launchctl bootstrap "$DOMAIN" "$PLIST"
echo "Installed $LABEL (clone: $CLONE, node: $NODE_BIN)."
echo "Run now:  launchctl kickstart -k $DOMAIN/$LABEL"
echo "Log:      tail -f ~/Library/Logs/novastack-melee.log"
