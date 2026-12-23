#!/usr/bin/env bash
# Run both suites at several pinned clocks (FP_NOW), each on fresh synthetic fixtures for that day,
# and print one line per date. Uses the app.html from the last bash src/build.sh. Exit 1 if any date has a failure or if
# the check counts differ between dates (a check that silently skipped).
#   bash src/tools/datematrix.sh                     the default dates below
#   bash src/tools/datematrix.sh 2027-01-05T10:00:00-05:00 ...   your own list
set -uo pipefail
cd "$(dirname "$0")/../.."
DATES=("$@")
if [ ${#DATES[@]} -eq 0 ]; then
  DATES=(
    2026-12-15T10:00:00-05:00 # Tuesday: the default clock, for the count comparison
    2026-12-20T10:00:00-05:00 # Sunday: soccer only
    2026-12-21T10:00:00-05:00 # Monday
    2027-01-05T10:00:00-05:00
    2027-03-15T10:00:00-04:00 # Monday after the switch to daylight time
    2027-03-22T10:00:00-04:00
    2027-05-01T10:00:00-04:00 # day before the race
    2027-05-02T10:00:00-04:00 # race day
    2027-05-10T10:00:00-04:00 # after the race
  )
fi
[ -f src/pwa/app.html ] || { echo "No src/pwa/app.html: run bash src/build.sh first"; exit 1; }
LOG=$(mktemp -d)
bad=0; counts=""
for t in "${DATES[@]}"; do
  f="$LOG/$(echo "$t" | tr ':' '-').out"
  FP_NOW="$t" bash src/build.sh --suites > "$f" 2>&1
  day=$(node -e "console.log(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short'}).format(new Date(process.argv[1])))" "$t")
  v2=$(grep -m1 '^vv2:' "$f" || echo "vv2: crashed"); v3=$(grep -m1 '^vv3:' "$f" || echo "vv3: crashed")
  verdict=$(tail -1 "$f")
  echo "$t $day | $v2 | $v3 | $verdict"
  grep '^FAIL' "$f" | sed 's/^/    /'
  [ "$verdict" = "ALL TESTS PASS" ] || bad=1
  counts="$counts $(grep '^vv[23]:' "$f" | awk '{s=s $2+$4 "/"} END{print s}')"
done
uniq=$(echo "$counts" | tr ' ' '\n' | grep -v '^$' | sort -u | wc -l | tr -d ' ')
if [ "$uniq" != "1" ]; then echo "check counts (vv2/vv3/) differ between dates:$counts"; bad=1; fi
rm -rf "$LOG"
[ $bad = 0 ] && echo "DATE MATRIX PASS" || { echo "DATE MATRIX FAILED"; exit 1; }
