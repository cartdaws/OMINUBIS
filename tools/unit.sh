#!/usr/bin/env bash
# Typecheck, all unit tests and the power catalog, in parallel. About a minute.
bash "$(dirname "$0")/sync.sh" | grep -i error; . "$(dirname "$0")/env.sh"; cd "$W"; L="$W/logs"; rm -f "$L"/pow-*.log
(npx tsc --noEmit > "$L/tsc.log" 2>&1) &
(ls tests/*.test.ts | grep -v powers.test | xargs timeout 300 node --import tsx --test > "$L/unit.log" 2>&1) &
for d in "Creation" "Presence|Beyond" "Architect" "Nature|People" "Politics|Markets" "Culture|Migration|Biology" "Society|Territory|Faith"; do
  (timeout 300 node --import tsx --test --test-isolation=none --test-name-pattern="^($d) powers" tests/powers.test.ts > "$L/pow-$(echo $d | tr -d '|').log" 2>&1) &
done
(timeout 300 node --import tsx --test --test-isolation=none --test-name-pattern="aliases|previews|catalog|every town" tests/powers.test.ts > "$L/pow-rest.log" 2>&1) &
wait
echo "types: $(grep -c 'error TS' "$L/tsc.log") errors"; grep "error TS" "$L/tsc.log" | head
grep -E "^ℹ (pass|fail)|✖|AssertionError|TypeError" "$L/unit.log" | head -20
echo "power checks: $(cat "$L"/pow-*.log | grep -c '^✔') passed"; grep -hE "^✖|AssertionError|^\s+\+ " "$L"/pow-*.log | head -20
echo "full logs in $L"
