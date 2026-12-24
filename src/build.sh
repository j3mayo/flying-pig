#!/usr/bin/env bash
# Build the app: src/coach/flying-pig.html + src/pwa/platform.js -> index.html (repo root). Then run the tests.
# Needs python3, Node 22, `npm ci` (Playwright) and `npx playwright install chromium` once.
#
#   bash src/build.sh            build, then run both suites on fresh synthetic fixtures (the gate: ALL TESTS PASS)
#   bash src/build.sh --suites   run the suites only, on the app.html already built (used by src/tools/datematrix.sh)
#   bash src/build.sh --real     build, then run the suites on src/export (real rows); prints the counts, never gates
#
# The number check (src/pwa/numcheck.js) also runs in the full build; see src/BUILD.md, "Number check".
# Clock: both suites pin the browser to FP_NOW (default 2026-12-15T10:00:00-05:00) in America/New_York.
# Pass any ISO time to test another day, for example FP_NOW=2026-12-20T10:00:00-05:00 bash src/build.sh
set -euo pipefail
MODE="${1:-}"
case "$MODE" in ""|--suites|--real) ;; *) echo "Unknown option: $MODE (use --suites or --real)"; exit 1;; esac
cd "$(dirname "$0")/pwa"
ROOT=../..
[ -d "$ROOT/node_modules/playwright" ] || { echo "Playwright is not installed: run npm ci && npx playwright install chromium"; exit 1; }
export FP_NOW="${FP_NOW:-2026-12-15T10:00:00-05:00}"
FP_NOW_DATE=$(node -e "const d=new Date(process.env.FP_NOW);if(isNaN(d))process.exit(1);console.log(new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format(d))") || { echo "FP_NOW is not an ISO time: $FP_NOW"; exit 1; }
if [ "$MODE" != "--suites" ]; then
  python3 port.py
  cp app.html "$ROOT/index.html"
  # JavaScript syntax check of every inline script
  node -e "const h=require('fs').readFileSync('app.html','utf8');const re=/<script>([\s\S]*?)<\/script>/g;let m,n=0;while((m=re.exec(h))){new Function(m[1]);n++;}console.log('syntax ok',n)"
fi
[ -f app.html ] || { echo "No src/pwa/app.html: run bash src/build.sh once first"; exit 1; }
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
count() { echo "$1: $(grep -c '^PASS' "$OUT/$1.out" || true) pass, $(grep -c '^FAIL' "$OUT/$1.out" || true) fail"; }
if [ "$MODE" = "--real" ]; then
  # Real rows exported from Supabase (never committed). The suites are written for the synthetic seed,
  # so some checks fail on real data: print the counts and the failures, never gate.
  [ -d ../export ] || { echo "No real fixtures in src/export (see CLAUDE.md, Commands)"; exit 1; }
  FP_EXPORT="$(cd ../export && pwd)"; export FP_EXPORT
  echo "Real fixtures from src/export, clock $FP_NOW"
  node vv2.js > "$OUT/vv2.out" 2>&1 || true
  node vv3.js > "$OUT/vv3.out" 2>&1 || true
  for s in vv2 vv3; do count "$s"; grep '^FAIL' "$OUT/$s.out" || true; done
  echo "REAL DATA RUN (not a gate)"
  exit 0
fi
# Edge function checks (supabase/functions: hae and push, Deno): type check, then unit tests. They gate like the
# suites. Uses deno, else npx deno; skipped with a message only when neither can run (CI installs deno, so CI never
# skips). Not repeated per date by --suites.
if [ "$MODE" = "" ]; then
  if command -v deno >/dev/null 2>&1; then DENO=(deno); elif npx -y deno --version >/dev/null 2>&1; then DENO=(npx -y deno); else DENO=(); fi
  if [ ${#DENO[@]} -gt 0 ]; then
    (cd "$ROOT" && "${DENO[@]}" check --no-lock --node-modules-dir=none supabase/functions/hae/index.ts supabase/functions/push/index.ts) > "$OUT/denocheck.out" 2>&1 || { cat "$OUT/denocheck.out"; echo "DENO TYPE CHECK FAILED"; exit 1; }
    (cd "$ROOT" && "${DENO[@]}" test --no-lock --quiet supabase/functions/) > "$OUT/deno.out" 2>&1 || { cat "$OUT/deno.out"; echo "DENO TESTS FAILED"; exit 1; }
    echo "deno: $(grep -o '[0-9]* passed' "$OUT/deno.out" | tail -1), $(grep -o '[0-9]* failed' "$OUT/deno.out" | tail -1)"
  else
    echo "SKIPPED deno tests for supabase/functions/hae: neither deno nor npx deno could run"
  fi
fi
# Fresh synthetic fixtures for FP_NOW's date on every run, in a temp folder. src/export is never read here.
python3 ../tools/make_fixtures.py --out "$OUT/export" --today "$FP_NOW_DATE"
FP_EXPORT="$OUT/export"; export FP_EXPORT
echo "Clock $FP_NOW ($FP_NOW_DATE in America/New_York)"
node vv2.js | tee "$OUT/vv2.out"
node vv3.js | tee "$OUT/vv3.out"
count vv2; count vv3
# Number check (src/pwa/numcheck.js): fourteen pinned dates from Dec 2026 to race week on one synthetic data set that has the
# real program's layout (make_fixtures.py --numcheck). It sets its own clocks, so it runs once, not per FP_NOW date.
# Two short extra passes (two dates each) run on second seeds for the level states the main one never reaches
# (--ladder taken: a yes and an answer sent; --ladder held: a wait and a level switched on).
NUMCHECK=0
if [ "$MODE" = "" ]; then
  python3 ../tools/make_fixtures.py --numcheck --today 2026-12-24 --out "$OUT/numexport" > /dev/null
  NUMCHECK_EXPORT="$OUT/numexport" node numcheck.js > "$OUT/numcheck.out" 2>&1 || true
  for v in taken held; do
    python3 ../tools/make_fixtures.py --numcheck --ladder "$v" --today 2026-12-24 --out "$OUT/numexport-$v" > /dev/null
    NUMCHECK_LADDER="$v" NUMCHECK_EXPORT="$OUT/numexport-$v" node numcheck.js >> "$OUT/numcheck.out" 2>&1 || true
  done
  grep -v '^PASS' "$OUT/numcheck.out" || true
  NUMCHECK=1
fi
if grep -q '^FAIL' "$OUT/vv2.out" "$OUT/vv3.out"; then echo "TESTS FAILED"; exit 1; fi
if [ "$NUMCHECK" = 1 ] && { grep -q '^FAIL' "$OUT/numcheck.out" || [ "$(grep -c '^numcheck[ :(]' "$OUT/numcheck.out" || true)" != 3 ]; }; then echo "NUMBER CHECK FAILED"; echo "TESTS FAILED"; exit 1; fi
# Check-count floor: a check that silently stops running (a guard that skips it, a crash part way) fails the gate.
# Raise the numbers in src/pwa/check-floor when checks are added; lower them only when a check is removed on purpose.
while read -r suite floor; do
  [ -n "$suite" ] || continue
  [ -f "$OUT/$suite.out" ] || continue   # numcheck runs only in the full build, not with --suites
  n=$(grep -c '^PASS' "$OUT/$suite.out" || true)
  if [ "$n" -lt "$floor" ]; then echo "$suite ran $n checks, fewer than the floor of $floor in src/pwa/check-floor"; echo "TESTS FAILED"; exit 1; fi
done < check-floor
echo "ALL TESTS PASS"
