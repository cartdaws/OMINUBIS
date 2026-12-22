#!/usr/bin/env bash
# Copy the repository into the working copy. Installs packages the first time or when the lockfile changes.
. "$(dirname "$0")/env.sh"
mkdir -p "$W/visual" "$W/shots" "$W/logs"
rm -rf "$W/src" "$W/tests"
cp -r "$P"/{src,tests,scripts,public,index.html,package.json,package-lock.json,tsconfig.json,vite.config.ts,.prettierrc.json} "$W/"
cp "$(dirname "$0")"/visual/*.mjs "$W/visual/"
# The first lines hold the game's own version, which changes without the packages changing.
tail -n +13 "$P/package-lock.json" | tr -d '\r' > "$W/logs/lock.new"
if ! cmp -s "$W/logs/lock.new" "$W/logs/lock" || [ ! -d "$W/node_modules" ]; then
  if curl -s -o /dev/null "$GAME_URL"; then echo "error: packages changed. Stop the test server, then sync again"; exit 1; fi
  (cd "$W" && npm ci --no-audit --no-fund) && cp "$W/logs/lock.new" "$W/logs/lock"
fi
echo "synced to $W"
