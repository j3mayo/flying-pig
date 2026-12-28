"""Write synthetic, non-personal test fixtures (git-ignored, never committed).

The data follows the shapes in CLAUDE.md (plan, loads, liftlog, runs, daily, updates,
settings) and contains the elements the Playwright suites look for: a Smith bench on
Day A, a Smith squat first on Day B, a Day B superset, Prep and Finish blocks written as
comma lists, PT-tagged items, past sessions for "Previous" values and personal bests,
and milestones around the test day. Every date is relative to --today, so a suite run
with the clock pinned to that day sees the same week shape on any calendar day.

Usage: python3 src/tools/make_fixtures.py [--out DIR] [--today YYYY-MM-DD] [rows.json]
  --out    folder to write <coll>/<id>.json into (default src/export)
  --today  the test day (default: FP_NOW's date in America/New_York, else 2026-12-15)
  rows.json  also save the rows as one JSON array

src/build.sh runs this on every build into a temp folder for FP_NOW's date.
Real data can replace these at any time: export rows from Supabase and run write_fixtures.py.
"""

import argparse
import datetime
import json
import os
import pathlib
import re
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")
DEFAULT_NOW = "2026-12-15T10:00:00-05:00"


def default_today():
    """FP_NOW's calendar date in America/New_York (the suites' pinned clock)."""
    now = os.environ.get("FP_NOW") or DEFAULT_NOW
    return datetime.datetime.fromisoformat(now.replace("Z", "+00:00")).astimezone(ET).date()


ap = argparse.ArgumentParser(description="Write synthetic test fixtures.")
ap.add_argument("--out", default=str(pathlib.Path(__file__).resolve().parent.parent / "export"))
ap.add_argument("--today", type=datetime.date.fromisoformat, default=None)
ap.add_argument("--numcheck", action="store_true",
                help="shape for src/pwa/numcheck.js: the program as the real one is laid out (rebuild starts this week, race 18 weeks on), "
                     "coach targets on most runs, 60 days of watch data, a race week written without its race row")
ap.add_argument("--ladder", choices=["taken", "held"], default="",
                help="with --numcheck, a second seed for the level states the main one never reaches: "
                     "taken = Level 2 answered yes (on) and a Level 3 answer sent; held = Level 2 on hold and Level 3 switched on")
ap.add_argument("rows_json", nargs="?")
ARGS = ap.parse_args()
NUMCHECK = ARGS.numcheck
OUT = pathlib.Path(ARGS.out)
T = ARGS.today or default_today()
iso = datetime.date.isoformat


def day(offset):
    return T + datetime.timedelta(days=offset)


rows = []


def row(coll, id, data):
    rows.append({"coll": coll, "id": id, "data": data})


# ---- plan: 10 weeks around today, Mon A / Tue B / Wed run + PT / Thu D / Fri C + run / Sat long / Sun soccer
START = -35
first_monday = day(START) - datetime.timedelta(days=day(START).weekday())
for i in range(START, 35):
    d = day(i)
    wd = d.weekday()
    week = (d - first_monday).days // 7 + 1
    long_mi = 4 + week // 2
    p = {"date": iso(d), "phase": "Phase 1", "week": week, "note": ""}
    if wd == 0:
        p["lift"] = "A"
    elif wd == 1:
        p["lift"] = "B"
    elif wd == 2:
        p["run"] = {
            "miles": 3,
            "label": "Easy 3 mi",
            "detail": "HR under 143",
            "long": False,
        }
        if NUMCHECK:
            p["run"]["target"] = {"kind": "easy", "label": "9:20 to 10:10/mi, HR under 143"}
        p["extra"] = "PT: T/Y, row, shrug"
        p["ptGroup"] = "MWF"
    elif wd == 3:
        p["lift"] = "D"
    elif wd == 4:
        p["lift"] = "C"
        p["run"] = {
            "miles": 3,
            "label": "Easy 3 mi",
            "detail": "After Day C",
            "long": False,
        }
    elif wd == 5:
        p["run"] = {
            "miles": long_mi,
            "label": f"Long run {long_mi} mi",
            # the long-run cap is the easy cap + 5 (143 + 5), as the app's paces() and the coach's target say
            "detail": "Easy, HR under 148",
            "long": True,
        }
        if NUMCHECK:
            p["run"]["target"] = {"kind": "long", "label": "9:10 to 10:00/mi, HR under 148"}
    else:
        p["soccer"] = True
    row("plan", iso(d), p)


# ---- loads: (id, block, name, load, scheme, pt, pattern)
def ex(day_letter, items):
    for order, (id, block, name, load, scheme, pt, pattern) in enumerate(items):
        simple = block in ("Prep", "Finish")
        hist = []
        if not simple and load not in ("BW", "Band"):
            n = float(str(load).rstrip("s").split("/")[0])
            m = re.search(r"x\s*(\d+)", scheme)
            reps = int(m.group(1)) if m else 8
            for k in (3, 2, 1):
                hist.append(
                    {
                        "date": iso(day(-7 * k - 1)),
                        "load": n - 5 * k,
                        "reps": reps,
                        "scheme": scheme,
                    }
                )
        row(
            "loads",
            id,
            {
                "day": day_letter,
                "order": order,
                "block": block,
                "name": name,
                "load": load,
                "scheme": scheme,
                "cue": "",
                "track": not simple,
                "pt": pt,
                "pattern": pattern,
                "tempo": "",
                "hold": "",
                "rest": 90,
                "how": [],
                "why": "",
                "history": hist,
            },
        )


ex(
    "A",
    [
        (
            "a0",
            "Prep",
            "Chin tuck + head tilt 1x5, Band pull-apart 2x15",
            "BW",
            "",
            True,
            "",
        ),
        ("a1", "A1", "Smith bench", "135", "4 x 6", False, "hpress"),
        ("a2", "A2", "Lat pulldown", "120", "3 x 8", False, "vpull"),
        ("a3", "B1", "Smith bent-over row", "95", "3 x 10", False, "hrow"),
        ("a4", "B2", "Dead bug", "BW", "3 x 8/side", False, "antiext"),
        ("a5", "C1", "Incline T/Y", "2.5s", "3 x 12", True, "lowtrap"),
        ("a6", "C2", "Cable face pull", "30", "3 x 15", False, "facepull"),
        ("a9", "C3", "Shrug", "35s", "3 x 10", True, "shrug"),
        (
            "a10",
            "Finish",
            "Dead hang 2x30s, doorway stretch 5x30s, thoracic extension 2x8",
            "BW",
            "",
            False,
            "",
        ),
    ],
)
ex(
    "B",
    [
        (
            "b0",
            "Prep",
            "Chin tuck + head tilt 1x5, Band pull-apart 2x15",
            "BW",
            "",
            True,
            "",
        ),
        ("b1", "A1", "Smith squat", "135", "3 x 8", False, "squat"),
        ("b2", "B1", "Smith calf raise", "90", "3 x 12", False, "calf"),
        ("b3", "B2", "Smith RDL", "155", "3 x 8", False, "hinge"),
        ("b4", "C1", "Cable hip adduction", "25", "3 x 12/side", False, "adductor"),
        ("b6", "C2", "Standing cable leg curl", "20", "3 x 12/side", False, "hamcurl"),
        (
            "b9",
            "Finish",
            "Couch stretch 2x45s/side, Thoracic extension 2x8",
            "BW",
            "",
            False,
            "",
        ),
    ],
)
ex(
    "C",
    [
        (
            "c0",
            "Prep",
            "Chin tuck + head tilt 1x5, Band pull-apart 2x15",
            "BW",
            "",
            True,
            "",
        ),
        ("c1", "A1", "Speed Smith squat", "95", "5 x 3", False, "pwrsquat"),
        ("c2", "A2", "DB reverse lunge", "30s", "3 x 6/side", False, "pwrlunge"),
        ("c3", "B1", "Explosive cable row", "60", "4 x 5", False, "pwrrow"),
        ("c5", "B2", "Cable pull-through", "70", "3 x 10", False, "hipext"),
        ("c7", "C1", "Suitcase carry", "35", "3 x 40 yd/side", True, "carry"),
        (
            "c9",
            "Finish",
            "Couch stretch 2x45s/side, Calf stretch 2x30s/side",
            "BW",
            "",
            False,
            "",
        ),
    ],
)
ex(
    "D",
    [
        ("d1", "A1", "Incline DB press", "50s", "3 x 10", False, "hpress"),
        ("d2", "A2", "Seated cable row", "100", "3 x 12", False, "hrow"),
        ("d3", "B1", "Pull-up", "BW", "3 x 6", False, "vpull"),
        ("d5", "B2", "Reverse fly", "15s", "3 x 15", False, "reardelt"),
        ("d8", "C1", "DB curl", "25s", "3 x 12", False, "biceps"),
        ("d9", "C2", "Cable pushdown", "40", "3 x 12", False, "triceps"),
    ],
)
ex(
    "P",
    [
        ("p3", "A1", "Incline T/Y", "2.5s", "3 x 12", True, "lowtrap"),
        ("p5", "B1", "DB row", "25s", "3 x 12", True, "hrow"),
        ("p1", "C1", "Shrug", "35s", "3 x 10", True, "shrug"),
        ("p2", "D1", "Banded wall slide", "Band", "3 x 12", True, "lowtrap"),
        ("p6", "E1", "Banded neck retraction at wall", "Band", "3 x 10", True, "neck"),
        ("p4", "F1", "Hi/low carry", "35/15", "5 x 20 yd/side", True, "carry"),
    ],
)
# The PT split: each Day P move belongs to a group of days; plan rows name the day's group (plan.ptGroup).
PT_GROUPS = {"MWF": ["Mon", "Wed", "Fri"], "TTS": ["Tue", "Thu", "Sat"]}
for r in rows:
    if r["coll"] == "loads" and r["data"]["day"] == "P":
        g = "MWF" if r["id"] in ("p1", "p3", "p5") else "TTS"
        r["data"]["ptGroup"] = g
        r["data"]["ptDays"] = PT_GROUPS[g]

# ---- liftlog: one done session per past lift day in the last 4 weeks
loads_by_day = {}
for r in rows:
    if r["coll"] == "loads":
        loads_by_day.setdefault(r["data"]["day"], []).append(r)
for i in range(-28, 0):
    d = day(i)
    letter = {0: "A", 1: "B", 3: "D", 4: "C"}.get(d.weekday())
    if not letter:
        continue
    exercises = []
    for lr in loads_by_day[letter]:
        L = lr["data"]
        if L["block"] in ("Prep", "Finish"):
            continue
        sets_n = int(L["scheme"].split("x")[0]) if "x" in L["scheme"] else 3
        reps = (
            L["scheme"].split("x")[1].split("/")[0].strip()
            if "x" in L["scheme"]
            else "8"
        )
        exercises.append(
            {
                "id": lr["id"],
                "name": L["name"],
                "block": L["block"],
                "target": L["scheme"],
                "pt": L["pt"],
                "sets": [
                    {"load": L["load"], "reps": reps, "done": True}
                    for _ in range(sets_n)
                ],
            }
        )
    row(
        "liftlog",
        iso(d),
        {
            "date": iso(d),
            "day": letter,
            "status": "done",
            "startedAt": f"{iso(d)}T17:30:00.000Z",
            "notes": "",
            "exercises": exercises,
        },
    )

# ---- runs: every planned run before today, as watch imports
for r in [
    x
    for x in rows
    if x["coll"] == "plan" and "run" in x["data"] and x["data"]["date"] < iso(T)
]:
    d, mi, long = r["data"]["date"], r["data"]["run"]["miles"], r["data"]["run"]["long"]
    row(
        "runs",
        f"hae-{d}-0700",
        {
            "date": d,
            "miles": mi,
            "timeSec": int(mi * 600),
            "avgHR": 138,
            "maxHR": 152,
            "elevFt": 45,
            "long": long,
            "notes": "",
            "source": "watch",
        },
    )

# ---- daily: two weeks of check-ins
for i in range(-14, 0):
    d = iso(day(i))
    row(
        "daily",
        d,
        {
            "date": d,
            "energy": 4,
            "soreness": 2,
            "motivation": 4,
            "sleep": 7.3,
            "hrv": 48,
            "rhr": 58,
            "steps": 9200,
            "weight": 182.4,
        },
    )

if NUMCHECK:
    # Sixty days of watch data with a trend, ending yesterday (the older days are the check-ins above, which the update below keeps).
    for i in range(-60, -14):
        d = iso(day(i))
        row("daily", d, {"date": d, "sleep": round(7.4 - (i % 3) * 0.2, 1), "hrv": 68 + i // 8, "rhr": 52 - i // 10, "steps": 9000 + i * 10,
                         "weight": round(182 + i * 0.03, 1), "vo2": round(46 + i * 0.03, 1)})
    # The watch numbers are irregular on purpose, so a wrong window, a wrong minimum or a part day counted as a full one
    # changes what a screen prints (numcheck.js GOLD, "WK1", holds each value worked out by hand; flat data hid all three):
    # - the 28 baseline days before yesterday's week (days -35 to -8) vary day to day, and the 7 days before them
    #   (days -42 to -36) sit far off (HRV 90, resting HR 44), so a baseline one week too long gives another number;
    # - days -4, -3 and -2 have no heart readings and days -4 and -3 no sleep, so two days from now the week holds one
    #   heart reading and three nights (under the minimum: the latest reading shows, with no baseline sentence);
    # - day -4 has no steps (a missing day inside the window) and yesterday's steps are a part day far below the rest.
    for i in range(-42, -14):
        r = next(x for x in rows if x["coll"] == "daily" and x["id"] == iso(day(i)))["data"]
        r["hrv"], r["rhr"] = (90, 44) if i <= -36 else ([57, 61, 63, 59, 65, 60, 62][(i + 35) % 7], [55, 57, 54, 56, 58, 55, 57][(i + 35) % 7])
    WATCH = {  # day: (hrv, resting HR, sleep, steps); None is a reading the watch did not send
        -14: (54, 58, 7.3, 10000), -13: (64, 56, 7.3, 8600), -12: (60, 53, 7.3, 9400), -11: (66, 55, 7.3, 9000),
        -10: (58, 57, 7.3, 9600), -9: (62, 54, 7.3, 8800), -8: (56, 56, 7.3, 9200),
        -7: (50, 59, 7.7, 9900), -6: (44, 60, 6.9, 8100), -5: (52, 56, 8.0, 10300),
        -4: (None, None, None, None), -3: (None, None, None, 7000), -2: (None, None, 6.1, 12400), -1: (48, 58, 7.3, 1500),
    }
    for i, vals in WATCH.items():
        r = next(x for x in rows if x["coll"] == "daily" and x["id"] == iso(day(i)))["data"]
        for k, v in zip(("hrv", "rhr", "sleep", "steps"), vals):
            if v is None:
                r.pop(k, None)
            else:
                r[k] = v
    # VO2 max: three readings in the week ending yesterday (so the 7-day figure and its change against the 28 days
    # before show yesterday), two of them in the week ending two days from now (under the minimum of 3: the latest shows).
    for i, v in ((-6, 46.6), (-4, 47.0), (-1, 47.2)):
        next(x for x in rows if x["coll"] == "daily" and x["id"] == iso(day(i)))["data"]["vo2"] = v

# ---- settings and updates
row("settings", "main", {"maxHR": 188, "easyCap": 143, "ref5k": "24:30"})
row(
    "settings",
    "goals",
    {
        "items": [
            {
                "title": "Finish the marathon strong",
                "detail": "May 2027",
                "status": "on track",
            },
            {
                "title": "Run every planned run this month",
                "detail": "",
                "status": "watch",
            },
        ],
        "updated": iso(day(-3)),
    },
)
row(
    "settings",
    "ptDaily",
    {
        "items": [
            {
                "id": "doorway-am",
                "slot": "am",
                "name": "Doorway stretch",
                "dose": "5 x 30 s",
                "target": 1,
                "freq": "Round 1 of 2",
            },
            {
                "id": "pullapart-am",
                "slot": "am",
                "name": "Band pull-apart",
                "dose": "2 x 15",
                "target": 1,
                "freq": "Morning",
            },
            {
                "id": "chintuck-day",
                "slot": "day",
                "name": "Chin tuck and head tilt",
                "dose": "5 reps",
                "target": 5,
                "freq": "Through the day",
            },
            {
                "id": "doorway-pm",
                "slot": "pm",
                "name": "Doorway stretch",
                "dose": "5 x 30 s",
                "target": 1,
                "freq": "Round 2 of 2",
            },
        ],
        "updated": iso(day(-10)),
    },
)
row(
    "settings",
    "coach",
    {
        "reviewedAt": iso(day(-1)),
        "lastRunAt": datetime.datetime.combine(T, datetime.time(9, 5), ET).astimezone(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
        "lastRunOk": True,
        "goalsSeen": iso(day(-3)),
        "milestonesSeen": iso(day(-20)),
    },
)
for n, (off, title, detail) in enumerate(
    [
        (
            -1,
            "Long run kept at plan",
            "Last week came in on target and nothing hurts, so the plan stands.",
        ),
        (-3, "Smith squat up 10 lb", "All sets met for two sessions."),
        (
            -8,
            "Watch runs imported",
            "Four runs from the watch export were added with heart rate and climb.",
        ),
    ],
    1,
):
    d = iso(day(off))
    row("updates", f"{d}-{n}", {"date": d, "title": title, "detail": detail})

# ---- milestones around the test day: one just past, five ahead (more than the two Coach shows)
row(
    "settings",
    "milestones",
    {
        "items": [
            {"date": iso(day(-3)), "title": "Long run checkpoint"},
            {"date": iso(day(12)), "title": "Mileage checkpoint"},
            {"date": iso(day(20)), "title": "5K time trial"},
            {"date": iso(day(40)), "title": "Mileage checkpoint 2"},
            {"date": iso(day(80)), "title": "Tune-up race 1"},
            {"date": iso(day(95)), "title": "Tune-up race 2"},
            {"date": iso(day(125 - T.weekday())), "title": "Marathon race day"},  # the program race date
        ],
        "updated": iso(day(-3)),
    },
)

# ---- program (canonical shape, the one the coach writes): a 7-week rebuild that started the Monday before this week,
# a 12-week book build after it, the gentler plan, and the weeks before the rebuild (one of them sick).
WEEK_MI = {}
for x in rows:
    if x["coll"] == "plan" and "run" in x["data"]:
        d = datetime.date.fromisoformat(x["data"]["date"])
        m = d - datetime.timedelta(days=d.weekday())
        w = WEEK_MI.setdefault(m, [0, 0])
        w[0] += x["data"]["run"]["miles"]
        if x["data"]["run"].get("long"):
            w[1] = max(w[1], x["data"]["run"]["miles"])
MON0 = T - datetime.timedelta(days=T.weekday())
RB = MON0 - datetime.timedelta(days=0 if NUMCHECK else 7)
RB_END = RB + datetime.timedelta(days=48)
B_START = RB_END + datetime.timedelta(days=1)
race = B_START + datetime.timedelta(days=83)


def wk(n, start, miles, long, **extra):
    return {"n": n, "start": iso(start), "miles": miles, "long": long, **extra}


rb_weeks = []
for n in range(1, 8):
    m = RB + datetime.timedelta(days=7 * (n - 1))
    mi, lg = WEEK_MI.get(m, [8 + 2 * n, 4 + n])
    if m == MON0:  # the stored target differs from the live rows this week
        mi, lg = mi + 4, lg + 1
    rb_weeks.append(wk(n, m, mi, lg, note="Restart: easy runs" if n == 1 else f"{n + 2} easy runs", sessions=[
        {"day": "Wed", "type": "Easy run", "miles": 3, "detail": "Easy"},
        {"day": "Fri", "type": "Easy run", "miles": 3, "detail": "Easy; yesterday was the time trial"},
        {"day": "Sat", "type": "Long run", "miles": lg, "detail": "Easy"}]))
before = []
for k, note in [(3, None), (2, "Sick: virus"), (1, None)]:
    m = RB - datetime.timedelta(days=7 * k)
    mi, lg = WEEK_MI.get(m, [10, 5])
    before.append({"start": iso(m), "miles": mi, "long": lg, **({"note": note} if note else {})})


def book(n, start):
    if n == 12:
        return wk(n, start, 22, 26.2, sessions=[{"day": "Tue", "type": "Recovery", "miles": 6, "detail": ""},
                                                {"day": "Thu", "type": "Dress rehearsal", "miles": 5, "detail": "2 mi at marathon pace"},
                                                {"day": "Sun", "type": "Goal marathon", "miles": 26.2, "detail": "Marathon race day"}])
    lg = 12 + min(n, 8)
    if NUMCHECK and n == 3:
        # One build week with a hill session short enough (6 mi, 64 min) that only its type makes it a hard day
        # (numcheck.js GOLD, FW_HILL): read as an easy run it would be a moderate day.
        return wk(n, start, 30 + 2 * n, lg, sessions=[{"day": "Tue", "type": "Lactate threshold", "miles": 8, "detail": "4 mi at threshold pace"},
                                                      {"day": "Wed", "type": "Hill repeats", "miles": 6, "detail": "8 x 60 s uphill"},
                                                      {"day": "Thu", "type": "Medium-long run", "miles": 11, "detail": "Steady"},
                                                      {"day": "Sat", "type": "Long run", "miles": lg, "detail": "Easy"}])
    return wk(n, start, 30 + 2 * n, lg, sessions=[{"day": "Tue", "type": "Lactate threshold", "miles": 8, "detail": "4 mi at threshold pace"},
                                                  {"day": "Thu", "type": "Medium-long run", "miles": 11, "detail": "Steady"},
                                                  {"day": "Sat", "type": "Long run", "miles": lg, "detail": "Easy"}])


p2 = [book(n, B_START + datetime.timedelta(days=7 * (n - 1))) for n in range(1, 13)]
fb = [wk(n, B_START + datetime.timedelta(days=7 * (n - 1)), 15 + n, 6 + n // 2, sessions=[{"day": "Sat", "type": "Long run", "miles": 6 + n // 2, "detail": "Easy"}]) for n in range(1, 12)]
fb.append(wk(12, B_START + datetime.timedelta(days=77), 34.2, 26.2, sessions=[{"day": "Wed", "type": "Easy run", "miles": 8, "detail": "Easy"},
                                                                          {"day": "Sun", "type": "Marathon", "miles": 26.2, "detail": "Marathon race day"}]))
row("settings", "program", {
    "updated": iso(day(-1)),
    "phases": [
        {"id": "ramp", "name": "Ramp-up", "start": iso(RB - datetime.timedelta(days=21)), "end": iso(RB - datetime.timedelta(days=15))},
        {"id": "sick", "name": "Sick", "start": iso(RB - datetime.timedelta(days=14)), "end": iso(RB - datetime.timedelta(days=8)), "reason": "Virus"},
        {"id": "ramp", "name": "Ramp-up", "start": iso(RB - datetime.timedelta(days=7)), "end": iso(RB - datetime.timedelta(days=1))},
        {"id": "rebuild", "name": "Rebuild", "start": iso(RB), "end": iso(RB_END)},
        {"id": "build", "name": "Build", "start": iso(B_START), "end": iso(race - datetime.timedelta(days=14))},
        {"id": "taper", "name": "Taper", "start": iso(race - datetime.timedelta(days=13)), "end": iso(race)},
    ],
    "before": before,
    "rebuild": {"start": iso(RB), "end": iso(RB_END), "weeks": rb_weeks, "hold": {"miles": 15, "long": 7}},
    "clearance": {"cleared": True, "date": iso(day(-7)), "unlock": {"unlocked": False, "from": iso(RB), "around": iso(RB + datetime.timedelta(days=14))}},
    "checks": [
        {"date": iso(day(3)), "title": "Doctor visit", "pass": "Dropped by the app"},
        {"date": iso(RB + datetime.timedelta(days=27)), "title": "Checkpoint", "pass": "Most of the planned miles, long run comfortable", "ifNot": "Repeat the week once"},
        {"date": iso(RB_END - datetime.timedelta(days=4)), "title": "5K time trial", "pass": "Sets ref5k and his paces", "ifNot": "An easy run instead",
         "you": {"pass": "Run it hard once faster running unlocks; it sets your paces"}},
        {"date": iso(RB_END), "title": "Safety check", "pass": "See gonogo", "ifNot": "The fallback or a recheck",
         "you": {"pass": "All clear: the book build starts as planned", "ifNot": "The gentle backup or a recheck a week later"}},
    ],
    "gonogo": {"date": iso(RB_END), "kind": "level2", "answerBy": iso(RB_END + datetime.timedelta(days=14)), "criteria": [{"n": 1, "kind": "medical", "text": "No illness in the last 14 days"},
                                                                    {"n": 2, "kind": "medical", "text": "No pain that changes how he runs"},
                                                                    {"n": 3, "kind": "missed", "text": "Not more than one week lost"}],
               "pass": "The book build starts as planned. Ask nothing; say so in that run's notify.",
               "you": {"criteria": ["No illness in the last 14 days", "No pain that changes how you run", "Not more than one week lost"],
                       "pass": "All met and you want it: Level 2 adds a Thursday medium-long run.", "fail": "You stay on Level 1. Nothing else changes."},
               "fail": {"missed": "More than a week lost: the gentler plan or a recheck.", "medical": "Illness or pain: easy running and a recheck."},
               "result": None, "decision": "", "answers": {"no": "Stay on Level 1.", "yes": "Yes, move me up to Level 2."}},
    "phase2": {"name": "Book plan 12/55", "plan": "12/55", "source": "Synthetic book plan, 12 weeks", "start": iso(B_START), "race": iso(race), "confirmed": NUMCHECK, "weeks": p2},
    "fallback": {"name": "Gentle backup", "plan": "Gentle build", "start": iso(B_START), "race": iso(race), "confirmed": False, "use": "Only if the safety check fails and he says yes (see gonogo).", "you": "Used only if you are not ready at the safety check and say yes.", "weeks": fb},
    "replan": {"date": iso(day(-1)), "title": "Plan changed", "sub": "A rebuild leads into the book plan", "changes": [{"what": "Main plan", "was": "Old plan", "now": "Book plan"},
                                                                                                          {"what": "This week", "was": "6 mi", "now": "9 mi"}],
               "why": ["Legs feel fine", "Lifting stays gentle"]},
    "ladder": {"level": 1, "rule": "Earned, never automatic: each level needs its check met and your yes.",
               "goal": {"time": "", "from": "", "setOn": "", "results": []},
               "level2": {"adds": "Thursday medium-long run of 8 to 10 mi; peak about 47 mi", "from": iso(B_START + datetime.timedelta(days=14)), "decide": iso(RB_END), "answerBy": iso(RB_END + datetime.timedelta(days=14))},
               "level3": {"on": False, "adds": "Long runs up to 20 mi before the taper", "decide": iso(race - datetime.timedelta(days=49)), "answerBy": iso(race - datetime.timedelta(days=42)),
                          "answers": {"no": "Keep the longest run as planned.", "yes": "Yes, build to 20 mi."}, "tradeoff": "For: a longer longest run. Against: bigger weekly steps."}},
    "tailoring": ["Long runs on Saturday", "Sunday soccer counts as a hard day", "Lifting on Days A, B (trimmed) and D", "Key runs before lifting"],
})
if NUMCHECK:
    # Level 3 has no "from": the first week it would add (the Monday 34 days before the race) is its start day, so an
    # unanswered Level 3 reads "waiting" after its answer window and "not taken" from that Monday on.
    l3 = next(r for r in rows if r["coll"] == "settings" and r["id"] == "program")["data"]["ladder"]["level3"]
    l3["weeksL1"] = [{"start": iso(race - datetime.timedelta(days=34 - 7 * k)), "miles": 48 + 2 * k, "long": 19 + k} for k in range(2)]
    # Race week written Monday to Saturday with no row for the race itself, and no later week written at all.
    rw = race - datetime.timedelta(days=6)
    for k, (lift, mi, kind, label) in enumerate([("A", 0, "", ""), ("", 6, "easy", "Easy 6 mi"), ("B", 0, "", ""), ("", 4, "tempo", "Dress rehearsal 4 mi"), ("", 0, "", ""), ("", 3, "easy", "Shakeout 3 mi")]):
        d = rw + datetime.timedelta(days=k)
        p = {"date": iso(d), "phase": "Taper", "week": 18, "note": ""}
        if lift:
            p["lift"] = lift
        if mi:
            p["run"] = {"miles": mi, "label": label, "detail": "", "long": False, "target": {"kind": kind, "label": f"{label}, coach target"}}
        row("plan", iso(d), p)
    # A build week the coach has written only part of (Monday to Wednesday, 48 days before the race): its planned miles
    # stay the program table's until every day with a program session has a row.
    pw = race - datetime.timedelta(days=48)
    for k, (lift, mi) in enumerate([("A", 0), ("", 8), ("B", 0)]):
        d = pw + datetime.timedelta(days=k)
        p = {"date": iso(d), "phase": "Build", "week": 12, "note": ""}
        if lift:
            p["lift"] = lift
        if mi:
            p["run"] = {"miles": mi, "label": f"Easy {mi} mi", "detail": "", "long": False, "target": {"kind": "easy", "label": f"Easy {mi} mi, coach target"}}
        row("plan", iso(d), p)
    # A second hand-worked week inside the build (numcheck.js GOLD, "WK2"), around the partly written week's Monday (pw):
    # watch rows from 20 days before it to 5 days after, flat (HRV 60, resting HR 55, sleep 7.5 h, 8,000 steps) except the
    # seven days ending that Monday (HRV 60 62 64 66 68 70 90, resting HR 54 then 51 on the Monday, 8.2 h of sleep on the
    # Monday, 9,400 steps the day before); a 17 mi long run two days before, an unplanned 4 mi run on the Monday and a
    # 5 mi run the Sunday after; a check-in with soreness 8 on the Saturday. No weight or VO2 max, so those stay as they were.
    for k in range(-20, 6):
        d = iso(pw + datetime.timedelta(days=k))
        w = {"date": d, "hrv": 60, "rhr": 55, "sleep": 7.5, "steps": 8000}
        if -6 <= k <= 0:
            w["hrv"] = [60, 62, 64, 66, 68, 70, 90][k + 6]
            w["rhr"] = 51 if k == 0 else 54
        if k == 0:
            w["sleep"] = 8.2
        if k == -1:
            w["steps"] = 9400
        if k == 5:
            w.update({"energy": 3, "soreness": 8, "motivation": 3})
        row("daily", d, w)
    for k, mi, sec, hr, lg in [(-2, 17, 10370, 140, True), (0, 4, 2400, 136, False), (6, 5, 3050, 137, False)]:
        d = iso(pw + datetime.timedelta(days=k))
        row("runs", f"hae-{d}-0700", {"date": d, "miles": mi, "timeSec": sec, "avgHR": hr, "maxHR": hr + 14, "elevFt": 60, "long": lg, "notes": "", "source": "watch"})
    # The level states the main seed never reaches (numcheck.js runs each as its own short pass).
    PGM = next(r for r in rows if r["coll"] == "settings" and r["id"] == "program")["data"]
    if ARGS.ladder == "taken":
        # Level 2 answered yes at its gate and switched on; a Level 3 answer sent two days after its check, still pending.
        PGM["gonogo"]["decision"] = "yes"
        PGM["ladder"]["level"] = 2
        row("requests", "r2", {"created": f"{iso(race - datetime.timedelta(days=47))}T16:00:00.000Z", "text": l3["answers"]["yes"], "kind": "answer", "status": "pending", "attachments": []})
    elif ARGS.ladder == "held":
        # Level 2 held at its gate (wait); Level 3 switched on by the coach on its own fields.
        PGM["gonogo"]["decision"] = "wait"
        l3["on"] = True
row("requests", "r1", {"created": f"{iso(day(-2))}T18:10:00.000Z", "text": "Swap Smith bench for barbell bench going forward. Equipment: full gym.", "kind": "change",
                       "status": "applied", "reply": "Done. Day A now has barbell bench at 135 for 4 x 6; Smith bench history kept.", "resolvedAt": iso(day(-1)), "attachments": []})

LAST_IMPORT = datetime.datetime.combine(T, datetime.time(8, 0), ET).astimezone(datetime.timezone.utc)
row("settings", "import", {"lastAt": LAST_IMPORT.isoformat().replace("+00:00", "Z"), "source": "hae", "runsAdded": 1, "runsUpdated": 0, "days": 1})

# ---- write
for r in rows:
    folder = OUT / r["coll"]
    folder.mkdir(parents=True, exist_ok=True)
    (folder / (r["id"] + ".json")).write_text(json.dumps(r["data"]))
if ARGS.rows_json:
    pathlib.Path(ARGS.rows_json).write_text(json.dumps(rows))
print(f"wrote {len(rows)} synthetic fixtures to {OUT}")
