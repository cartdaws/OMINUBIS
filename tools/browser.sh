#!/usr/bin/env bash
# Every browser suite, one at a time. About eight minutes, so run it in the background.
# Needs serve.sh running, and no sync while it runs. Pass names to run only some of them.
. "$(dirname "$0")/env.sh"; cd "$W"; L="$W/logs"
curl -s -o /dev/null "$GAME_URL" || { echo "start tools/serve.sh first"; exit 1; }
# The offline suite opens the one-file build, so make a fresh one.
node scripts/standalone.mjs > "$L/standalone-build.log" 2>&1 || { echo "the one-file build failed, see $L/standalone-build.log"; exit 1; }
for f in ${@:-lab-browser eternity-browser phrasing-browser divinity-browser life-browser society-browser disasters-browser browser standalone render storage}; do
  if [ "$f" = storage ]; then timeout 300 node --import tsx tests/storage.ts > "$L/b-$f.log" 2>&1; else timeout 300 node "tests/$f.mjs" > "$L/b-$f.log" 2>&1; fi
  c=$?; [ $c = 0 ] && r=ok || r="FAILED ($c)"; echo "$f $r · $(tail -n 1 "$L/b-$f.log")"
done
