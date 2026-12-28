// Number check: with the clock set to each date below, open every screen and sheet that shows a shared number
// (src/BUILD.md, "Shared numbers") and assert, per number, that
//   (1) every screen that shows it reads the same text as FPX.numbers(), and
//   (2) that text matches what the loaded data says (plan rows, settings/program, ladder, daily and run rows), worked out
//       here in a second, separate implementation, never by calling the app,
//   (3) the number shows on every screen the data says must show it that day (screensExp), and
//   (4) the places that print a shared value with no data-num (Your plan's race line and last week, the level rows and
//       level sheets, a day with no plan row) read the same, straight from the screen text.
// On the build's synthetic data the main values are also compared with literals worked out by hand from the fixture
// (GOLD): the second implementation mirrors the app's rules, so a rule both got wrong would otherwise pass.
// Every date runs the same list of assertions (a number that does not apply that day passes as "n/a"), so the PASS count is
// the same on every date. Output: one PASS or FAIL line per assertion; exit 1 on any FAIL unless NUMCHECK_REAL is set.
//
//   node src/pwa/numcheck.js                      synthetic fixtures in NUMCHECK_EXPORT (src/build.sh writes them with make_fixtures.py --numcheck)
//   NUMCHECK_REAL=/path/to/copy node ...          local only: the same check on a private copy of the real rows (its src/export); never gates.
//                                                 NUMCHECK_REPORT=file.md writes the mismatches as a list.
//   NUMCHECK_DATES=2026-12-26,2027-05-02 node ... only these dates (default: the fourteen below)
const { chromium, devices } = require("playwright");
const fs = require("fs"),
  path = require("path");
// Shell navigation (tabs today, run, lift, pt; Plan and Coach pushed from Today's header) and the tap-guard wait: shell-nav.js.
const { go, patchTaps } = require("./shell-nav.js");
const DIR = __dirname,
  REAL = process.env.NUMCHECK_REAL || "";
const EXP = REAL
  ? path.join(REAL, "src/export")
  : process.env.NUMCHECK_EXPORT || path.join(DIR, "../export");
const TZ = "America/New_York";
// NUMCHECK_LADDER names a second seed (make_fixtures.py --numcheck --ladder taken|held) for the level states the main
// one never reaches (on, on hold, answer sent, a level above 1). Each runs two dates with its own hand-worked values.
const LADDER = process.env.NUMCHECK_LADDER || "";
const LADDER_DATES = {
  taken: "2027-03-20,2027-04-17",
  held: "2027-02-22,2027-03-20",
};
const DATES = (
  process.env.NUMCHECK_DATES ||
  LADDER_DATES[LADDER] ||
  "2026-12-23,2026-12-26,2027-01-04,2027-02-07,2027-02-08,2027-02-21,2027-02-22,2027-03-15,2027-03-20,2027-03-22,2027-04-17,2027-05-01,2027-05-02,2027-05-03"
).split(",");
const seed = {};
for (const c of fs.readdirSync(EXP))
  for (const f of fs.readdirSync(path.join(EXP, c)))
    seed[c + "/" + f.replace(/\.json$/, "")] = JSON.parse(
      fs.readFileSync(path.join(EXP, c, f)),
    );
const html = fs.readFileSync(path.join(DIR, "app.html"), "utf8");
const mockSb = require("./mock-sb.js").replace("__SEED__", () =>
  JSON.stringify(seed),
);
const W = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- the data, read straight from the rows ----------
const coll = (c) =>
  Object.keys(seed)
    .filter((k) => k.startsWith(c + "/"))
    .map((k) => seed[k]);
const PG = seed["settings/program"] || {},
  ST = seed["settings/main"] || {};
const RUNS = coll("runs"),
  DAILY = coll("daily").filter((d) => d && d.date),
  LOADS = coll("loads"),
  LOGS = coll("liftlog"),
  REQS = coll("requests");
const plan = (d) => seed["plan/" + d];
const MON = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ],
  DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const U = (s) => new Date(s + "T12:00:00Z");
const addD = (s, n) => {
  const d = U(s);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const dBetween = (a, b) => Math.round((U(b) - U(a)) / 864e5);
const monOf = (s) => addD(s, -((U(s).getUTCDay() + 6) % 7));
const sd = (s) => MON[U(s).getUTCMonth()] + " " + U(s).getUTCDate();
const r1 = (n) => Math.round(n * 10) / 10,
  wkMi = (v) => {
    const n = +v || 0;
    return n >= 10 ? Math.round(n) : r1(n);
  };
const sum = (a) => a.reduce((x, y) => x + (+y || 0), 0),
  mean = (a) => (a.length ? sum(a) / a.length : null);
const median = (a) => {
  if (!a.length) return null;
  const b = [...a].sort((x, y) => x - y),
    m = b.length >> 1;
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
};
const localISO = (ts) => {
  const x = new Date(ts);
  return isNaN(x)
    ? String(ts || "").slice(0, 10)
    : new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(x);
};
const byDate = (a, b) => String(a.date).localeCompare(String(b.date)),
  byStart = (a, b) => String(a.start).localeCompare(String(b.start));
const s_ = (x) => (typeof x === "string" && x ? x : "");

// settings/program, the canonical shape
const SHAPE_OK = !!(PG.rebuild || PG.gonogo || PG.goNoGo);
const P2 = PG.phase2 || {},
  FB = PG.fallback || null,
  RACE = P2.race || (FB && FB.race) || PG.race || PG.raceDate || "";
const FBON = !!(FB && (FB.confirmed === true || FB.chosen === true));
const BUILD = Object.assign({}, FBON ? FB : P2);
BUILD.confirmed = P2.confirmed === true || FBON;
const RB0 = PG.rebuild || {},
  RBW = (RB0.weeks || []).slice().sort(byStart),
  RB_START = RB0.start || (RBW[0] && RBW[0].start) || "";
const RB_END =
  RB0.end || (RBW.length ? addD(RBW[RBW.length - 1].start, 6) : "");
BUILD.start = BUILD.start || (RB_END ? addD(RB_END, 1) : "");
BUILD.weeks = (BUILD.weeks || []).slice().sort(byStart);
const BEFORE = (PG.before || []).filter((w) => w.start < RB_START);
const ALLW = [...BEFORE, ...RBW, ...BUILD.weeks];
const progWeek = (m) => ALLW.find((x) => x.start === m) || null;
const weekMilesT = (w) => {
  const ss = w.sessions || [],
    m = +w.miles || 0;
  return ss.some((s) => +s.miles >= 26)
    ? Math.max(m, r1(sum(ss.map((s) => +s.miles || 0))))
    : m;
};
const PHASES = (
  PG.phases && PG.phases.length
    ? PG.phases.filter((p) => p && p.start && p.end)
    : []
)
  .slice()
  .sort(byStart);
const phaseAt = (d) => {
  let hit = null;
  PHASES.forEach((p) => {
    if (p.start <= d && d <= p.end) hit = p;
  });
  return hit;
};
// gate and ladder
const ALLCH = (PG.checks || PG.checkpoints || []).filter(
    (c) => c && c.date && c.title,
  ),
  G0 = PG.gonogo || PG.goNoGo || null,
  LAD = PG.ladder && typeof PG.ladder === "object" ? PG.ladder : null;
let GATE = null;
if (G0 && G0.date) {
  const same = ALLCH.find(
    (c) => c.date === G0.date && !/doctor|clearance/i.test(c.title),
  );
  GATE = Object.assign({}, G0, {
    decision: G0.decision || "",
    answers: G0.answers || {},
    title: same && !/go \/ no-go/i.test(same.title) ? same.title : "Go / no-go",
  });
  const lad = LAD || {},
    kn = /^level(\d+)$/i.exec(String(G0.kind || "")),
    dk = Object.keys(lad).find(
      (k) => /^level\d+$/.test(k) && lad[k] && lad[k].decide === G0.date,
    );
  GATE.level = kn && lad["level" + kn[1]] ? +kn[1] : dk ? +dk.slice(5) : 0;
}
const CHECKS = ALLCH.filter(
  (c) =>
    !/doctor|clearance|go \/ no-go/i.test(c.title) &&
    !(GATE && c.date === GATE.date),
).sort(byDate);
const UPS = LAD
  ? Object.keys(LAD)
      .filter(
        (k) => /^level\d+$/.test(k) && LAD[k] && typeof LAD[k] === "object",
      )
      .map((k) => Object.assign({}, LAD[k], { n: +k.slice(5) }))
      .sort((a, b) => a.n - b.n)
  : [];
const DEC_YES = /^(yes|go)$/i,
  DEC_NO = /^no$/i,
  DEC_WAIT = /^wait$/i;
const decOf = (u, g) =>
  (typeof u.decision === "string" && u.decision) ||
  (g && typeof g.decision === "string" ? g.decision : "");
const lvOn = (u, set, g) => {
  const d = decOf(u, g);
  return u.on === true || DEC_YES.test(d) || (set === u.n && !DEC_NO.test(d));
};
const answersOf = (a) => {
  const e = Object.entries(a && typeof a === "object" ? a : {}).filter(
    ([, v]) => typeof v === "string" && v.trim(),
  );
  return [
    ...e.filter(([k]) => k === "yes"),
    ...e.filter(([k]) => k !== "yes"),
  ].map(([, v]) => v.trim());
};
const ansKey = (x) =>
  String(x || "")
    .trim()
    .replace(/[.!\s]+$/, "")
    .toLowerCase();
const sentAnswer = (answers, since) => {
  const w = (answers || []).map(ansKey);
  if (!w.length) return null;
  return (
    REQS.filter(
      (r) =>
        (!r.status || r.status === "pending") &&
        (!since || localISO(r.created) >= since) &&
        w.includes(ansKey(r.text)),
    ).sort((a, b) => String(b.created).localeCompare(String(a.created)))[0] ||
    null
  );
};
const SET = LAD ? Math.max(1, Math.round(+LAD.level || 1)) : 1;
const gateOf = (u) => (GATE && GATE.level === u.n ? GATE : null);
const LEVEL =
  LAD && UPS.length
    ? Math.max(1, ...UPS.filter((u) => lvOn(u, SET, gateOf(u))).map((u) => u.n))
    : null;
function levelPhase(u, t) {
  const g = gateOf(u),
    dec = decOf(u, g),
    check = s_(u.decide),
    by0 = s_(u.answerBy) || (g && s_(g.answerBy)) || check,
    late = s_(u.answerByLate),
    end = late > by0 ? late : by0,
    by = end; // one deadline: the last day the coach takes the answer
  const upd = (s_(LAD.updated) || s_(PG.updated)).slice(0, 10),
    // the level's start day: its own "from", else the first week it would add
    from =
      s_(u.from) ||
      Object.values(u)
        .filter((v) => Array.isArray(v))
        .flat()
        .map((w) => s_(w && w.start))
        .filter(Boolean)
        .sort()[0] ||
      "",
    on = lvOn(u, SET, g),
    hold = !on && DEC_WAIT.test(dec);
  const answers = answersOf(
    g && answersOf(g.answers).length ? g.answers : u.answers,
  );
  const refused =
    !on &&
    !hold &&
    (DEC_NO.test(dec) ||
      u.decided === true ||
      !!(g && g.result && g.result.pass === false));
  const sent = !on && !hold && !refused ? sentAnswer(answers, check) : null;
  const lapsed =
      !sent &&
      !!end &&
      t > end &&
      ((!!upd && upd > end) || (!!from && t >= from)),
    no = refused || (!on && !hold && lapsed);
  const phase = on
    ? "on"
    : no
      ? "no"
      : hold
        ? "hold"
        : sent
          ? "sent"
          : !check || t < check || (t === check && !(g && g.result))
            ? "check"
            : end >= t
              ? "answer"
              : "waiting";
  return { n: u.n, check, by, gate: g, on, no, sent, decided: on || no, phase };
}
function nextTitle(t) {
  const out = [],
    lv = LAD ? UPS.map((u) => levelPhase(u, t)).filter((s) => !s.decided) : [],
    own = (d) => lv.some((s) => s.check === d);
  CHECKS.forEach((c) => {
    if (c.date >= t && !own(c.date)) out.push({ date: c.date, title: c.title });
  });
  if (GATE && !GATE.level && !GATE.decision) {
    const by = GATE.answerBy || GATE.date,
      pa = answersOf(GATE.answers);
    if (GATE.date >= t && !GATE.result)
      out.push({ date: GATE.date, title: GATE.title });
    else if (by >= t && pa.length && !sentAnswer(pa, GATE.date))
      out.push({ date: by, title: GATE.title + " answer", ans: true });
  }
  lv.forEach((s) => {
    if (s.phase === "check" && s.check >= t)
      out.push({ date: s.check, title: `Level ${s.n} check` });
    if (s.phase === "answer")
      out.push({ date: s.by, title: `Level ${s.n} answer`, ans: true });
  });
  const ans = out.filter((x) => x.ans);
  const l = (ans.length ? ans : out).sort(byDate)[0];
  return l ? l.title : "";
}
function stageLabel(t) {
  if (!SHAPE_OK) return undefined;
  if (RACE && t === RACE) return "Race day";
  if (RACE && t > RACE) return "Raced " + sd(RACE);
  const wk = (s) => Math.floor(dBetween(monOf(s), monOf(t)) / 7) + 1;
  if (RB_START && t < RB_START) {
    const ph = phaseAt(t);
    return ph ? ph.name : "Before the rebuild";
  }
  if (GATE && !GATE.level && GATE.result && !GATE.decision) return GATE.title;
  if (!RB_END || t <= RB_END) {
    const n =
      RBW.length ||
      Math.max(1, Math.ceil((dBetween(RB_START, RB_END) + 1) / 7));
    return `Rebuild · week ${Math.min(wk(RB_START), n)} of ${n}`;
  }
  if (BUILD.confirmed && BUILD.start && t >= BUILD.start) {
    // the week inside the phase the day is in, from the phase row's own dates
    const ph = phaseAt(t),
      own =
        ph && ph.start >= BUILD.start
          ? ph
          : { name: "Build", start: BUILD.start, end: RACE },
      n = Math.max(1, Math.ceil((dBetween(own.start, own.end) + 1) / 7));
    return `${own.name || "Build"} · week ${Math.min(wk(own.start), n)} of ${n}`;
  }
  const p = plan(t);
  if ((GATE && !GATE.level && GATE.decision === "wait") || (p && p.provisional))
    return "Rebuild · holding";
  return GATE ? GATE.title : "Go / no-go";
}

// ---------- the week ----------
const runOf = (d) => {
  const p = plan(d) || {};
  if (p.run && +p.run.miles > 0) return p.run;
  if (d !== RACE) return null;
  const s = ((progWeek(monOf(d)) || {}).sessions || [])
    .filter((x) => x.day === DOW[U(d).getUTCDay()])
    .find((x) => +x.miles >= 26);
  return {
    miles: s ? +s.miles : 26.2,
    label: `Marathon ${r1(s ? +s.miles : 26.2)} mi`,
    detail: String((s && s.detail) || "").trim(),
    long: true,
  };
};
// A day with no plan row takes the program's session for that day (the first with miles) as its run. Only the session's
// type names it: the free-text detail never decides the kind (round 3: a time trial named in an easy day's
// detail made it a race day for fuel). The fuel week strip and its hand-worked GOLD rows are the independent judge.
const progRun = (d) => {
  const s = ((progWeek(monOf(d)) || {}).sessions || [])
    .filter((x) => x.day === DOW[U(d).getUTCDay()])
    .find((x) => +x.miles > 0);
  return s ? { miles: +s.miles, label: String(s.type || "") } : null;
};
const liftDone = (d) =>
  LOGS.some((l) => l.date === d && l.day !== "P" && l.status !== "in_progress");
function weekExp(m) {
  const days = Array.from({ length: 7 }, (_, i) => addD(m, i)),
    rows = days.map(plan).filter((p) => p && Object.keys(p).length),
    w = progWeek(m);
  // A partly written week keeps the program table's miles: the rows count only when every day that has a program
  // session has a row (the race needs none), or when the program has no such week.
  const whole = days.every(
    (d) =>
      plan(d) ||
      d === RACE ||
      !((w && w.sessions) || []).some((x) => x.day === DOW[U(d).getUTCDay()]),
  );
  const live = rows.length && (whole || !w)
    ? r1(
        sum(
          days.map((d) => {
            const r = runOf(d);
            return r ? +r.miles : 0;
          }),
        ),
      )
    : null;
  const planMi = live != null ? live : w ? weekMilesT(w) : 0,
    ran = r1(
      sum(
        RUNS.filter((r) => r.date >= m && r.date <= addD(m, 6)).map(
          (r) => +r.miles || 0,
        ),
      ),
    );
  const lifts = rows.filter((p) => p.lift).length,
    lifted = days.filter(liftDone).length;
  // done of planned; with nothing planned the miles run; with neither, no miles line at all
  return {
    weekMiles:
      planMi > 0
        ? `${wkMi(ran)} of ${wkMi(planMi)} mi`
        : ran > 0
          ? `${wkMi(ran)} mi`
          : "",
    weekPlan: `${wkMi(planMi)} mi`,
    weekLifts: `${lifted} of ${lifts} lift${lifts === 1 ? "" : "s"}`,
    planMi,
    ran,
    lifts,
    lifted,
  };
}

// ---------- health ----------
const NA = "No data",
  DP = { vo2: 1, rhr: 0, hrv: 0, sleep: 1, weight: 1 };
const dvals = (k, from, to) =>
  DAILY.filter(
    (d) =>
      d.date >= from &&
      d.date <= to &&
      d[k] != null &&
      d[k] !== "" &&
      !isNaN(+d[k]),
  ).map((d) => +d[k]);
const RECENT = {
  hrv: { f: median, min: 3 },
  rhr: { f: mean, min: 3 },
  sleep: { f: mean, min: 4 },
};
function recent(k, t) {
  const R = RECENT[k],
    pos = (a) => a.filter((v) => v > 0),
    td = seed["daily/" + t] || {},
    shift = k === "sleep" && !(+td.sleep > 0) ? 1 : 0;
  const a = pos(dvals(k, addD(t, -6 - shift), addD(t, -shift))),
    b = pos(dvals(k, addD(t, -34), addD(t, -7)));
  const v = a.length >= R.min ? R.f(a) : null,
    base = b.length >= 7 ? R.f(b) : null;
  return { v, base, diff: v != null && base != null ? v - base : null };
}
const vsBase = (k, x) =>
  x.base == null
    ? "No baseline yet"
    : x.v == null
      ? "No readings this week"
      : k === "hrv"
      ? `${Math.round((x.diff / x.base) * 100) > 0 ? "+" : ""}${Math.round((x.diff / x.base) * 100)}% vs baseline`
      : `${Math.round(x.diff) > 0 ? "+" : ""}${Math.round(x.diff)} bpm vs baseline`;
const fmtPace = (p) => {
  if (!p) return NA;
  p = Math.round(p);
  return Math.floor(p / 60) + ":" + String(p % 60).padStart(2, "0");
};
function metricExp(k, t) {
  let v = null;
  const ser = (key, end) =>
    DAILY.filter(
      (d) =>
        d.date <= end && d[key] != null && d[key] !== "" && !isNaN(+d[key]),
    )
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({ x: d.date, y: +d[key] }));
  if (k === "pace") {
    const cap = +ST.easyCap || 143,
      e = RUNS.filter(
        (r) =>
          r.avgHR && r.avgHR <= cap + 2 && r.miles && r.timeSec && r.date <= t,
      ).sort((a, b) => a.date.localeCompare(b.date));
    v = e.length ? e[e.length - 1].timeSec / e[e.length - 1].miles : null;
  } else if (k === "long") {
    const l = RUNS.filter((r) => r.long && r.date <= t).sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    v = l.length ? +l[l.length - 1].miles : null;
  } else if (RECENT[k]) {
    const x = recent(k, t);
    if (x.v != null) v = x.v;
    else {
      const q = ser(k, t)
        .filter((q) => q.y > 0)
        .pop();
      v = q ? q.y : null;
    }
  } else {
    const partial = k === "steps",
      end = partial ? addD(t, -1) : t,
      first = partial
        ? DAILY.filter((d) => d[k] != null && d[k] !== "" && !isNaN(+d[k]))
            .map((d) => d.date)
            .sort()[0]
        : null;
    const pts = ser(k, end).filter(
        (q) => !partial || (q.x < t && q.x !== first),
      ),
      wk = pts.filter((q) => q.x > addD(end, -7) && q.x <= end);
    if (wk.length >= (k === "vo2" ? 3 : 1)) v = mean(wk.map((q) => q.y));
    else {
      const q = pts.filter((q) => q.y > 0 && q.x <= end).pop();
      v = q ? q.y : null;
    }
  }
  if (v == null) return NA;
  return k === "pace"
    ? fmtPace(v)
    : k === "steps"
      ? Math.round(v).toLocaleString("en-US")
      : k === "long"
        ? String(r1(v))
        : v.toFixed(DP[k]);
}
// Readiness, the whole rule, giving exactly one verdict for the day (CLAUDE.md "Charts and states", and the sources the
// readiness sheet cites): HRV counts as low when the 7-day median sits under the 4-week baseline by more than half the
// baseline's spread (never less than 10 percent, in logs), resting HR as high when the week's mean is up by the
// baseline's spread (never less than 3 bpm); last night's sleep is short under 5 h, or under 6 h when that is an hour
// under the usual; then soreness, low energy, a short sleep week, a falling sleep or HRV trend, and 5 or more days off.
// With nothing off, heart readings 2 or more days old give no green verdict.
const trendWatch = (k, t) => {
  const rec = dvals(k, addD(t, -13), t),
    base = dvals(k, addD(t, -60), addD(t, -14));
  if (rec.length < 4 || base.length < 4) return false;
  const r = mean(rec),
    b = mean(base),
    ch = (r - b) / (b || 1);
  return !(Math.abs(ch) < 0.02 || Math.abs(r - b) < (k === "sleep" ? 0.5 : 0)) && ch < 0;
};
function trainSinceExp(t) {
  let last = RB_START && RB_START <= t ? addD(RB_START, -1) : "";
  RUNS.forEach((r) => {
    if (r.date <= t && r.date > last) last = r.date;
  });
  LOGS.forEach((l) => {
    if (l.date <= t && l.date > last && l.day !== "P" && l.status !== "in_progress")
      last = l.date;
  });
  return last ? dBetween(last, t) : null;
}
function readyExp(t) {
  const pos = (a) => a.filter((v) => v > 0),
    H = recent("hrv", t),
    RH = recent("rhr", t),
    hB = pos(dvals("hrv", addD(t, -34), addD(t, -7))),
    rB = pos(dvals("rhr", addD(t, -34), addD(t, -7))),
    td = seed["daily/" + t] || {},
    y = seed["daily/" + addD(t, -1)] || {};
  const has = (v) => v != null && v !== "" && !isNaN(+v) && +v > 0,
    sleep = has(td.sleep) ? +td.sleep : has(y.sleep) ? +y.sleep : null;
  const sore = Math.max(
      td.soreness != null ? +td.soreness : -1,
      y.soreness != null ? +y.soreness : -1,
    ),
    lowE = [td, y].filter(
      (x) => x.energy != null && x.energy !== "" && +x.energy <= 2,
    ).length;
  if (H.v == null && RH.v == null && sleep == null && !lowE && sore < 0)
    return "Readiness unknown";
  if (sore >= 7) return "Rest or very easy";
  // the spreads: HRV in logs (half of 1.4826 x the median absolute deviation), resting HR the sample standard deviation
  const ln = hB.map(Math.log),
    lnMed = median(ln),
    hBand = H.base
      ? Math.max(0.1, 0.5 * 1.4826 * median(ln.map((x) => Math.abs(x - lnMed))))
      : null,
    rBand =
      RH.base != null
        ? Math.max(
            3,
            Math.sqrt(sum(rB.map((x) => (x - RH.base) ** 2)) / Math.max(1, rB.length - 1)),
          )
        : null;
  const drop = H.v != null && H.base ? Math.log(H.v / H.base) : null,
    up = RH.v != null && RH.base != null ? RH.v - RH.base : null,
    hrvLow = drop != null && drop < -hBand,
    hrvVeryLow = drop != null && drop < -2 * hBand,
    rhrHigh = up != null && up >= rBand;
  if (hrvVeryLow && rhrHigh && (lowE || sore >= 5)) return "Rest or very easy";
  const usual14 = pos(dvals("sleep", addD(t, -14), addD(t, -1))),
    usual = usual14.length >= 5 ? median(usual14) : null,
    sleepShort =
      sleep != null && (sleep < 5 || (sleep < 6 && (usual == null || usual - sleep >= 1))),
    sleep7 = recent("sleep", t).v,
    since = trainSinceExp(t),
    gap = since == null ? 0 : Math.max(0, since - 1);
  const off =
    lowE >= 2 ||
    hrvLow ||
    rhrHigh ||
    sleepShort ||
    sore >= 5 ||
    (sleep7 != null && sleep7 < 6.5) ||
    trendWatch("sleep", t) ||
    trendWatch("hrv", t) ||
    gap >= 5;
  if (off) return "Take it easy today";
  const heart = DAILY.filter((d) => d.date <= t && (+d.hrv > 0 || +d.rhr > 0))
    .map((d) => d.date)
    .sort()
    .pop();
  if (heart && dBetween(heart, t) >= 2) return "Readiness unknown";
  return "Go as planned";
}

// ---------- PT: the session's moves (loads of day P, the plan row's group), what the log ticked, the home list ----------
const PTMOVES = Object.keys(seed)
  .filter((k) => k.startsWith("loads/") && seed[k] && seed[k].day === "P")
  .map((k) => Object.assign({ id: k.slice(6) }, seed[k]));
const PTDAILY = ((seed["settings/ptDaily"] || {}).items || []).filter((x) =>
  ["am", "day", "pm"].includes(x.slot || "pm"),
);
function ptExp(t) {
  const g = (plan(t) || {}).ptGroup,
    moves = g ? PTMOVES.filter((e) => !e.ptGroup || e.ptGroup === g) : PTMOVES;
  const log = LOGS.find((l) => l.date === t && l.day === "P"),
    ticked = new Set(
      !log
        ? []
        : Array.isArray(log.done)
          ? log.done.map((x) => x.id)
          : (log.exercises || [])
              .filter((e) => (e.sets || []).some((x) => x.done))
              .map((e) => String(e.id).split("~")[0]),
    );
  const got = (seed["daily/" + t] || {}).pt || {},
    home = PTDAILY.filter((x) => (got[x.id] || 0) >= (x.target || 1)).length;
  const e = { moves: moves.length };
  if (moves.length) {
    e.ptTitle = `PT session · ${moves.length} ${moves.length === 1 ? "move" : "moves"}`;
    e.ptDone = `${moves.filter((m) => ticked.has(m.id)).length} of ${moves.length} done`;
  }
  e.homePT = `${home} of ${PTDAILY.length} done`;
  return e;
}

// ---------- fuel ----------
const TKIND = {
  easy: "easy",
  long: "long",
  recovery: "rec",
  tempo: "lt",
  hill: "vo2",
  mp: "mp",
  tt: "race",
  race: "race",
  controlledRace: "lt",
};
function kindOf(run) {
  const g =
    run &&
    run.target &&
    typeof run.target === "object" &&
    TKIND[run.target.kind]
      ? run.target
      : null;
  if (g) return TKIND[g.kind];
  const t =
    `${(run && run.label) || ""} ${(run && run.detail) || ""}`.toLowerCase();
  if (/marathon.pace|\bmp\b|dress rehearsal/.test(t)) return "mp";
  if (
    /time trial|5k race|tune-up|goal marathon|flying pig|\brace\b(?![\s-]*(pace|fuel))/.test(
      t,
    ) ||
    +(run && run.miles) >= 26
  )
    return "race";
  if (/threshold|\blt\b|tempo/.test(t)) return "lt";
  if (/vo2|interval|\bhill (repeat|rep|sprint)s?\b|\d+\s*[x×]\s*\d+\s*m\b/.test(t)) return "vo2";
  if (/recovery/.test(t)) return "rec";
  if ((run && run.long) || /long/.test(t)) return "long";
  return "easy";
}
const CHO = {
  "Light day": [3, 5],
  "Moderate day": [5, 7],
  "Hard day": [6, 8],
  "Race day": [6, 8],
  "Carb load": [10, 12],
};
// The slow end of the pace range a run of that kind is planned at, in seconds a mile (settings/main: the 5K reference
// through Riegel's formula, exponent 1.06, or the goal marathon time; with no 5K, the latest easy run's pace).
const toSec = (x) => {
  if (x == null || x === "") return null;
  const p = String(x).trim().split(/\s*[:.\s]\s*/).map(Number);
  if (p.some(isNaN)) return null;
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : p[0] * 60;
};
function slowPace(k) {
  const g0 = toSec(ST.goalMarathon),
    goal = g0 && g0 >= 7200 && g0 <= 25200 ? g0 : null,
    ref = ST.ref5k ? toSec(ST.ref5k) : null;
  if (ref) {
    const pm = goal ? goal / 26.219 : (ref * Math.pow(26.219 / 3.107, 1.06)) / 26.219;
    return pm + (k === "rec" ? 150 : 105);
  }
  const cap = +ST.easyCap || 143,
    e = RUNS.filter((r) => r.avgHR && r.avgHR <= cap + 2 && r.miles && r.timeSec).sort(byDate).pop(),
    easy = e ? e.timeSec / e.miles : 570;
  return easy * (k === "rec" ? 1.2 : k === "long" ? 1.1 : 1.08);
}
const UNLOCK = (PG.clearance && PG.clearance.unlock) || null,
  LOCKED = !!(UNLOCK && UNLOCK.unlocked !== true && (UNLOCK.around || UNLOCK.date));
// One fuel day per date: a hard day is a run of 75 minutes or more at the slow end of its pace range, a marathon-pace,
// threshold, interval or race run, or soccer (light when the coach's note says so, or while faster running is locked).
function fuelExp(t) {
  const p = plan(t) || {},
    r = runOf(t) || (plan(t) ? null : progRun(t)),
    run = r && +r.miles > 0 ? r : null,
    k = run ? kindOf(run) : null,
    mi = run ? +run.miles : 0;
  const note = String(p.note || "").trim(),
    soc = !!p.soccer && !/^no game/i.test(note),
    socHard = soc && (/^(light|full|no game)/i.test(note) ? !/^light/i.test(note) : !LOCKED),
    load = !!RACE && t < RACE && dBetween(t, RACE) <= 2;
  const has = !!plan(t) || !!run;
  if (load) return { names: ["Carb load"] };
  if (run && RACE && t === RACE) return { names: ["Race day"] }; // the race is its own fuel day
  if (!has) return { names: ["Not written yet"] };
  const minutes = run ? Math.round((mi * slowPace(k)) / 60) : 0,
    hard = (run && (minutes >= 75 || ["mp", "lt", "vo2", "race"].includes(k))) || socHard;
  return { names: [hard ? "Hard day" : run || p.lift || soc ? "Moderate day" : "Light day"] };
}
// The Fuel sheet's week strip: one short word per day, Monday to Sunday.
const FSHORT = {
  "Light day": "Light",
  "Moderate day": "Mod",
  "Hard day": "Hard",
  "Race day": "Race",
  "Carb load": "Load",
  "Not written yet": "None",
};
const fuelWeekExp = (t) =>
  Array.from({ length: 7 }, (_, i) => FSHORT[fuelExp(addD(monOf(t), i)).names[0]]).join(" ");
// The change of a 7-day headline (steps, VO2 max, weight) against the 28 days before it. Steps: the 7 full days before
// today (the first day ever synced is a part day and never counts). VO2 max and weight: the 7 days ending today; VO2
// max needs 3 readings in them, weight 1. At least 7 baseline days, under 2% of the baseline reads Steady. No line when
// the headline is a dated latest reading.
function baseExp(k, t) {
  const partial = k === "steps",
    end = partial ? addD(t, -1) : t,
    has = (d) => d[k] != null && d[k] !== "" && !isNaN(+d[k]),
    first = partial
      ? DAILY.filter(has)
          .map((d) => d.date)
          .sort()[0]
      : null,
    days = DAILY.filter((d) => has(d) && d.date <= end && d.date !== first),
    wk = days.filter((d) => d.date > addD(end, -7)).map((d) => +d[k]),
    base = days
      .filter((d) => d.date >= addD(end, -34) && d.date <= addD(end, -7) && +d[k] > 0)
      .map((d) => +d[k]);
  if (wk.length < (k === "vo2" ? 3 : 1)) return undefined;
  if (base.length < 7) return "No baseline yet";
  const diff = mean(wk) - mean(base),
    v = +Math.abs(diff).toFixed(k === "steps" ? 0 : 1);
  return v === 0 || Math.abs(diff) < mean(base) * 0.02
    ? "Steady"
    : `${diff > 0 ? "Up" : "Down"} ${v.toLocaleString("en-US")}${k === "weight" ? " lb" : ""} vs baseline`;
}
// The marathon with no coach target: the goal pace (the goal time, else the 5K reference through Riegel), or not set.
function goalPaceExp() {
  const g0 = toSec(ST.goalMarathon),
    goal = g0 && g0 >= 7200 && g0 <= 25200 ? g0 : null,
    ref = ST.ref5k ? toSec(ST.ref5k) : null,
    pm = goal ? goal / 26.219 : ref ? (ref * Math.pow(26.219 / 3.107, 1.06)) / 26.219 : null;
  return pm ? `Goal pace ${fmtPace(pm)}/mi` : "Goal pace not set";
}
function carbsExp(name) {
  if (name === "Not written yet") return ""; // no level, so no amount
  const w = DAILY.filter((d) => isFinite(+d.weight) && +d.weight > 60).sort(
    (a, b) => String(b.date).localeCompare(String(a.date)),
  )[0];
  const lb = w
      ? +w.weight
      : isFinite(+ST.weightLb) && +ST.weightLb > 60
        ? +ST.weightLb
        : null,
    cho = CHO[name];
  return lb
    ? String(Math.round(((lb / 2.2046) * (cho[0] + cho[1])) / 2 / 10) * 10)
    : `${cho[0]} to ${cho[1]}`;
}

// ---------- what the data says, per key, for one day ----------
function expected(t) {
  const e = {};
  if (RACE) {
    const n = dBetween(t, RACE);
    e.raceDays = n === 0 ? "Race day" : String(n);
  }
  const st = stageLabel(t);
  if (st !== undefined) e.stage = st;
  if (LAD && UPS.length) e.level = `Level ${LEVEL} of ${1 + UPS.length}`;
  Object.assign(e, weekExp(monOf(t)));
  ["hrv", "rhr", "sleep", "vo2", "weight", "steps", "pace", "long"].forEach(
    (k) => {
      e["metric." + k] = metricExp(k, t);
    },
  );
  e.hrvBase = vsBase("hrv", recent("hrv", t));
  e.rhrBase = vsBase("rhr", recent("rhr", t));
  ["vo2", "weight", "steps"].forEach((k) => {
    const s = baseExp(k, t);
    if (s !== undefined) e[k + "Base"] = s;
  });
  e.fuelWeek = fuelWeekExp(t);
  // days since the last run or lift, counted from the day before the rebuild at the earliest
  {
    const n = trainSinceExp(t);
    if (n != null) e.trainSince = String(n);
  }
  e.readiness = readyExp(t);
  // today with no plan row takes the program's run (the app's Up next card, run sheet and Mark done read it)
  const run = runOf(t) || (plan(t) ? null : progRun(t));
  if (run) {
    e.runMiles = `${run.miles} mi`;
    const lab =
      run.target &&
      typeof run.target === "object" &&
      TKIND[run.target.kind] &&
      String(run.target.label || "").trim();
    if (lab) e.runTarget = String(run.target.label).trim();
    else if (kindOf(run) === "race")
      e.runTarget =
        +run.miles >= 26
          ? goalPaceExp()
          : "All out, even pacing, no HR cap";
  }
  ["A", "B", "C", "D"].forEach((x) => {
    const of = (b) =>
        LOADS.filter((l) => l.day === x && l.block === b).reduce(
          (n, l) => n + String(l.name).split(",").filter((s) => s.trim()).length,
          0,
        ),
      n = LOADS.filter((l) => l.day === x && l.block !== "Prep" && l.block !== "Finish").length,
      w = of("Prep"),
      c = of("Finish");
    if (LOADS.some((l) => l.day === x))
      e["exCount." + x] = `${n} exercises${w ? ` + ${w} warm-up` : ""}${c ? ` + ${c} cool-down` : ""}`;
  });
  const pt = ptExp(t);
  ["ptTitle", "ptDone", "homePT"].forEach((k) => {
    if (pt[k] !== undefined) e[k] = pt[k];
  });
  e.next = nextTitle(t);
  if (LAD)
    UPS.forEach((u) => {
      e["level." + u.n] = levelPhase(u, t).phase;
    });
  Object.assign(e, runPeriodsExp(t));
  return e;
}
// The Run tab's week, month and year (rebuild slice 4), worked out here from the stored run rows: miles and the count over
// every row dated inside the period (week Monday to Sunday, calendar month, calendar year); time and pace only over rows
// that carry a time. Whole miles from 10 up, one decimal under; a time under 10 hours as h:mm:ss, else hours and minutes.
function runPeriodsExp(t) {
  const out = {},
    yr = t.slice(0, 4),
    mo = t.slice(0, 7);
  const span = { w: [monOf(t), addD(monOf(t), 6)], m: [mo + "-01", mo + "-31"], y: [yr + "-01-01", yr + "-12-31"] };
  for (const k of ["w", "m", "y"]) {
    let tenths = 0,
      n = 0,
      sec = 0,
      timedMi = 0;
    for (const r of RUNS) {
      if (!r || !r.date || r.date < span[k][0] || r.date > span[k][1]) continue;
      n++;
      tenths += (+r.miles || 0) * 10;
      if (+r.timeSec > 0 && +r.miles > 0) {
        sec += +r.timeSec;
        timedMi += +r.miles;
      }
    }
    const mi = Math.round(tenths) / 10,
      h = Math.floor(sec / 3600),
      m = Math.floor((sec % 3600) / 60),
      p2 = (x) => String(x).padStart(2, "0");
    out[`run.${k}.miles`] = String(mi >= 10 ? Math.round(mi) : mi);
    out[`run.${k}.n`] = String(n);
    out[`run.${k}.pace`] = timedMi > 0 ? fmtPace(sec / timedMi) : NA;
    const s0 = Math.round(sec);
    out[`run.${k}.time`] = !sec
      ? NA
      : sec < 36000
        ? h
          ? `${h}:${p2(m)}:${p2(s0 % 60)}`
          : `${m}:${p2(s0 % 60)}`
        : `${h} h ${p2(Math.round((sec % 3600) / 60) % 60)} min`;
  }
  return out;
}

// ---------- the browser walk ----------
const KEYS = [
  "raceDays",
  "stage",
  "level",
  "weekMiles",
  "weekPlan",
  "weekLifts",
  "readiness",
  "metric.hrv",
  "metric.rhr",
  "metric.sleep",
  "metric.vo2",
  "metric.weight",
  "metric.steps",
  "metric.pace",
  "metric.long",
  "hrvBase",
  "rhrBase",
  "stepsBase",
  "vo2Base",
  "weightBase",
  "trainSince",
  "fuelLevel",
  "fuelCarbs",
  "fuelWeek",
  "runTarget",
  "runMiles",
  "ptTitle",
  "ptDone",
  "homePT",
  "exCount.A",
  "exCount.B",
  "exCount.C",
  "exCount.D",
  "next",
  ...UPS.map((u) => "level." + u.n),
  ...["w", "m", "y"].flatMap((k) => ["miles", "n", "pace", "time"].map((x) => `run.${k}.${x}`)),
];
// Where each number must show on a date, from the data alone (the inventory's "Shown on" column, as far as the walked
// screens go). A number that is missing from one of these screens fails, as does one that shows there with another text.
function screensExp(t, E) {
  const need = {},
    add = (k, ...sc) => (need[k] = (need[k] || []).concat(sc));
  const p = plan(t) || {},
    inProg = SHAPE_OK && !!RACE && !!RB_START && t >= RB_START && t <= RACE;
  if (inProg) add("raceDays", "today", "program");
  if (SHAPE_OK) add("stage", "program", "myplan");
  // Today no longer prints the stage or the level (rebuild slice 3: the race hero left Today); Program still does.
  if (LAD && UPS.length) add("level", "program");
  if (inProg && E.planMi > 0) {
    add(
      "weekMiles",
      "today",
      "program",
      "progress",
      RB_END && t <= RB_END ? "phase-rebuild" : "phase-build",
    );
    // The Week view's Distance is the week's miles line (done of planned), the same shared number as Today's.
    add("weekMiles", "week");
  }
  if (inProg && (E.lifts > 0 || E.lifted > 0)) add("weekLifts", "today");
  add("readiness", "ready");
  ["hrv", "rhr", "sleep", "vo2", "weight", "steps", "pace", "long"].forEach(
    (k) => {
      if (E["metric." + k] !== NA) add("metric." + k, "progress", "metric-" + k);
      // the readiness sheet shows the reading whenever one exists: the week's, or the latest with its date when the week is empty
      if (RECENT[k] && E["metric." + k] !== NA) add("metric." + k, "ready");
    },
  );
  ["hrv", "rhr"].forEach((k) => {
    add(k + "Base", "ready");
    if (recent(k, t).diff != null) add(k + "Base", "progress");
  });
  if (E.trainSince !== undefined) add("trainSince", "ready");
  // Fuel's row moved from Today to Health and trends (the "progress" screen here).
  add("fuelLevel", "progress", "fuel");
  add("fuelWeek", "fuel");
  ["vo2", "weight", "steps"].forEach((k) => {
    if (E[k + "Base"] !== undefined) add(k + "Base", "progress", "metric-" + k);
  });
  if (fuelExp(t).names[0] !== "Not written yet") add("fuelCarbs", "progress", "fuel");
  if (E.runMiles) {
    add("runMiles", "runsheet", "daysheet");
    add("runTarget", "runsheet", "daysheet");
  }
  // Today's Also card says "PT session" with the done count; the title with its move count is on the day sheet. The PT tab
  // (rebuild slice 5) shows the session's done count and the PT at home count on its cards (no PT at home on race day).
  if (E.ptTitle && p.extra) add("ptTitle", "daysheet");
  if (E.ptDone && p.extra) add("ptDone", "today", "pt", "ptsess");
  if (PTDAILY.length && t !== RACE) add("homePT", "pt", "pthome");
  if (PTDAILY.length && t !== RACE) add("homePT", "today");
  // Today's scores row: sleep, HRV and resting heart rate (a reading or "No data").
  ["sleep", "hrv", "rhr"].forEach((k) => add("metric." + k, "today"));
  // The Run tab's three periods: each shows its four numbers.
  ["w", "m", "y"].forEach((k) => ["miles", "n", "pace", "time"].forEach((x) => add(`run.${k}.${x}`, "run-" + k)));
  const ahead = Object.keys(seed)
    .filter((k) => k.startsWith("plan/") && k.slice(5) >= t && seed[k].lift)
    .map((k) => seed[k].lift);
  ["A", "B", "C", "D"].forEach((x) => {
    if (E["exCount." + x] && (ahead.length ? ahead.includes(x) : true))
      add("exCount." + x, "liftdays");
  });
  if (p.lift && E["exCount." + p.lift]) add("exCount." + p.lift, "today");
  return need;
}
// The race line of Your plan ("Race 83 d"), and the word a level's row and sheet print for its phase.
const raceLine = (t) => {
  const n = dBetween(t, RACE);
  return n > 1
    ? `Race ${n} d`
    : n === 1
      ? "Race tomorrow"
      : n === 0
        ? "Race day"
        : "Raced " + sd(RACE);
};
const ROW_WORD = {
    answer: "Answer due",
    on: "On",
    no: "Not taken",
    hold: "On hold",
    sent: "Answer sent",
    waiting: "Waiting",
  },
  // The level sheet's Status row, as its text reads: "Status", the line under it (only while his answer is with the
  // coach), then the state word. The top level that is on says Now, as its Program row does.
  SHEET_WORD = {
    check: "StatusNot decided yet",
    answer: "StatusAnswer due",
    on: "StatusOn",
    no: "StatusNot taken",
    hold: "StatusOn hold",
    waiting: "StatusYour coach confirms it at the next reviewWaiting",
  };
// Hand-worked values for the build's synthetic data (make_fixtures.py --numcheck --today 2026-12-24): rebuild Dec 21 to
// Feb 7 (7 weeks), build from Feb 8 (12 weeks, confirmed), taper from Apr 19, race May 2; checkpoint Jan 17, time trial
// Feb 3; Level 2 check Feb 7, answer by Feb 21, starts Feb 22 (so unanswered it lapses that day); Level 3 check Mar 14,
// answer by Mar 21, no later window and no "from": its first added week starts Mar 29, so unanswered it reads waiting
// until then and not taken from Mar 29. Unwritten build weeks take the table's 30 + 2n mi; the written race week is
// 6 + 4 + 3 mi plus the 26.2 mi race; the watch rows end Dec 23 with HRV a fifth under its baseline.
const GOLD_ON =
  !REAL &&
  RB_START === "2026-12-21" &&
  RACE === "2027-05-02" &&
  UPS.length === 2 &&
  String((G0 && G0.decision) || "") === ({ taken: "yes", held: "wait" }[LADDER] || "");
// The private real-data run can carry its own hand-worked values (never committed): NUMCHECK_GOLD=<file.json>, shaped
// {"2026-12-23": {"metric.hrv": "65", ...}}, worked out from SELECTs, so that run also has a side that is not the mirror.
// A gold file belongs to one copy of the rows: its "_copy" entry is that copy's fingerprint (newest daily date and the
// daily, runs and plan row counts). The run stops when it is missing or differs, so values worked out for one copy
// can never fail (or pass) against another.
const REAL_GOLD = REAL && process.env.NUMCHECK_GOLD ? JSON.parse(fs.readFileSync(process.env.NUMCHECK_GOLD, "utf8")) : {};
const COPY_PRINT = {
  newestDaily: DAILY.map((d) => d.date).sort().pop() || "",
  daily: DAILY.length,
  runs: RUNS.length,
  plan: Object.keys(seed).filter((k) => k.startsWith("plan/")).length,
};
if (process.env.NUMCHECK_PRINT) {
  console.log(JSON.stringify({ _copy: COPY_PRINT }));
  process.exit(0);
}
if (REAL && process.env.NUMCHECK_GOLD) {
  const want = JSON.stringify(REAL_GOLD._copy || null),
    have = JSON.stringify(COPY_PRINT);
  if (want !== have) {
    console.log(`FAIL gold is for another copy: the gold file says ${want}, this copy is ${have}`);
    console.log("numcheck: stopped before any date ran (work the gold values out again for this copy, or point NUMCHECK_REAL at the copy they were made for)");
    process.exit(1);
  }
  delete REAL_GOLD._copy;
}
const gold = (raceDays, stage, weekPlan, next, l2, l3, readiness, fuelLevel, more) => {
  const g = {
    raceDays,
    stage,
    weekPlan,
    next,
    "level.2": l2,
    "level.3": l3,
    readiness,
    level: "Level 1 of 3",
  };
  if (fuelLevel) g.fuelLevel = fuelLevel;
  return Object.assign(g, more || {});
};
const UNK = "Readiness unknown",
  EASY = "Take it easy today",
  GO = "Go as planned",
  REST = "Rest or very easy",
  NOPLAN = "Not written yet";
// The first rebuild week, worked out by hand from the fixture rows: 3 + 3 + 7 mi planned with one 3 mi run logged (Dec 23);
// lifts A, B, D, C planned with two done (Dec 21, 22); four home PT items, none ticked; the last session is Dec 23, so
// 0 days on the 23rd and 3 on the 26th. The watch rows are irregular on purpose (make_fixtures.py, WATCH), so a wrong
// window, a wrong minimum or a part day counted as full prints another number:
// Dec 23: HRV readings in Dec 17 to 23 are 50, 44, 52 and 48 (Dec 20 to 22 have none): median 49. The baseline is the 28
//   days Nov 19 to Dec 16: sorted, the 14th and 15th values are both 61, so 49 is 19.7% under: -20%. (A week too long
//   takes in seven days of 90 and the median becomes 62: -21%.) Resting HR 59, 60, 56, 58: mean 58.25, prints 58; the
//   baseline's 28 days add to 1,565, mean 55.9, so +2.4: +2 bpm (a week too long: 53.5, +5). Sleep, nights of Dec 17
//   to 23 (two missing): 7.7, 6.9, 8.0, 6.1, 7.3, mean 7.2. Steps are full days only, Dec 16 to 22 with Dec 20
//   missing: 9,200 9,900 8,100 10,300 7,000 12,400, 56,900 over 6 days: 9,483 (with the part day of 1,500: 8,200).
//   HRV a fifth under the baseline, past its band: take it easy.
// Dec 26: the week of Dec 20 to 26 holds one heart reading (Dec 23), under the minimum of 3: the latest reading shows
//   (HRV 48, resting HR 58) and the baseline sentence is "No readings this week". Sleep counts Dec 19 to 25 (no row
//   today): three nights, under the minimum of 4, so the latest night shows, 7.3. Steps, Dec 19 to 25: 10,300 7,000
//   12,400 1,500, mean 7,800. No heart value, no sleep for last night or the night before, no check-in: readiness unknown. The week of Mar 15 is written Monday to
// Wednesday only, so its planned miles stay the table's 42 while Monday's fuel reads its lift (a moderate day).
const WK1 = {
  weekMiles: "3 of 13 mi",
  weekLifts: "2 of 4 lifts",
  homePT: "0 of 4 done",
};
const NOWK = "No readings this week";
const WK1_23 = { "metric.hrv": "49", "metric.rhr": "58", "metric.sleep": "7.2", "metric.steps": "9,483", hrvBase: "-20% vs baseline", rhrBase: "+2 bpm vs baseline" },
  WK1_26 = { "metric.hrv": "48", "metric.rhr": "58", "metric.sleep": "7.3", "metric.steps": "7,800", hrvBase: NOWK, rhrBase: NOWK };
// Fuel in the first week, by hand. The latest weight is 182.4 lb (82.7 kg). Dec 23 is a 3 mi easy run: a moderate day,
// 6 g a kg, 496 g, printed to the nearest 10 as 500. Dec 26 is a 7 mi long run: the 5K reference of 24:30 predicts a
// marathon pace of 537.7 s a mile (1470 s x (26.219 / 3.107)^1.06 / 26.219), the slow end of the long-run range is 105 s
// slower, 642.7 s a mile, so 7 mi take 74.98 minutes, which the app rounds to 75: a hard day, 7 g a kg, 579 g, printed 580.
//
// The second hand-worked week (WK2, the fixture's block around Mar 15), all readings positive:
// Mar 15 (Mon): HRV of the last 7 days 60 62 64 66 68 70 90, median 66, against 14 baseline days of 60: +10%. Resting
//   HR six days of 54 and one of 51, mean 53.6, prints 54; baseline 55, 1.4 lower, prints -1 bpm. Sleep six nights of
//   7.5 and one of 8.2, mean 7.6. Steps (the 7 days before today) six of 8,000 and one of 9,400, mean 8,200. Runs that
//   week: 4 mi that Monday and 5 mi on Sunday the 21st (the seed is one fixed set of rows, so the Sunday run is already
//   there), 9 of the table's 42 mi. Lift rows Monday and Wednesday, none logged. The long run two days before was
//   17 mi; the latest easy run is the Monday's 4 mi in 40:00, 10:00 a mile. Trained today (0 days), nothing off, watch
//   fresh: go as planned.
// Mar 20 (Sat): HRV of Mar 14 to 20 is 70 90 60 60 60 60 60, median 60, baseline median 60: 0%. Resting HR 54 51 and
//   five of 55, mean 54.3, prints 54; baseline (14 days of 55, 5 of 54) 54.7, 0.4 lower, prints 0 bpm. Sleep 7.5, 8.2 and
//   five of 7.5, mean 7.6. Steps of Mar 13 to 19: one day of 9,400, mean 8,200. Last trained Mar 15, 5 days. Soreness 8
//   in that day's check-in: rest or very easy.
// Mar 22 (Mon): the watch rows end Mar 20, 2 days old. HRV five days of 60; resting HR five days of 55, prints 55.
//   Ran 5 mi yesterday in 50:50, 10:10 a mile (1 day). Nothing is off, but the heart readings are 2 days old: readiness
//   unknown by the stale rule (fresh, the same numbers would read go as planned). A new week: 0 of the table's 44 mi.
const WK2 = {
  "2027-03-15": {
    weekMiles: "9 of 42 mi",
    weekLifts: "0 of 2 lifts",
    "metric.hrv": "66",
    hrvBase: "+10% vs baseline",
    "metric.rhr": "54",
    rhrBase: "-1 bpm vs baseline",
    "metric.sleep": "7.6",
    "metric.steps": "8,200",
    "metric.long": "17",
    "metric.pace": "10:00",
    trainSince: "0",
  },
  "2027-03-20": {
    weekMiles: "9 of 42 mi",
    "metric.hrv": "60",
    hrvBase: "0% vs baseline",
    "metric.rhr": "54",
    rhrBase: "0 bpm vs baseline",
    "metric.sleep": "7.6",
    "metric.steps": "8,200",
    trainSince: "5",
  },
  "2027-03-22": {
    weekMiles: "0 of 44 mi",
    "metric.hrv": "60",
    "metric.rhr": "55",
    "metric.pace": "10:10",
    trainSince: "1",
  },
};
// The Fuel sheet's week strip, by hand (one word a day, Monday to Sunday). A run is a hard day from 75 minutes at the slow
// end of its range (642.7 s a mile for easy and long runs: 7 mi and up) or when it is a threshold, marathon-pace or race
// run; a lift, a shorter run or light soccer (faster running is still locked in this seed) is a moderate day; a day
// with no row and nothing in the program has no level (a dash).
// FW_FIRST, the weeks of Dec 21 and Jan 4 (written): lifts Mon, Tue, Thu; a 3 mi run Wed; a lift and 3 mi Fri; the long
//   run Sat (7 mi is 74.98 min, rounded to 75; 8 mi more); soccer Sun, light while locked.
// FW_RB7, the week of Feb 1 (no rows; the program has 3 mi Wed, 3 mi Fri, 11 mi Sat): the Friday session's detail names
//   a time trial, and it is still a 3 mi easy run: Mod. (Read from the detail it was a race: Hard.)
// FW_BUILD, an unwritten build week (threshold 8 mi Tue, medium-long 11 mi Thu at 118 min, long run Sat).
// FW_HILL, the build week of Feb 22: the same, plus "Hill repeats" 6 mi on Wednesday. At 642.7 s a mile that is 64 min,
//   under the 75, so only its type makes it Hard (read as an easy run it was Mod, and turned Hard once the coach wrote
//   the row with a hill target).
// FW_MAR15: Mon and Wed are lift rows, Tue a written 8 mi easy run (85.7 min: Hard), Thu to Sun from the program.
// FW_RACE, race week: lift, 6 mi easy (64 min), lift, a 4 mi run with a tempo target (Hard), then the two carb-load days
//   and the race.
const FW_FIRST = "Mod Mod Mod Mod Mod Hard Mod",
  FW_RB7 = "None None Mod None Mod Hard None",
  FW_BUILD = "None Hard None Hard None Hard None",
  FW_HILL = "None Hard Hard Hard None Hard None",
  FW_MAR15 = "Mod Hard Mod Hard None Hard None",
  FW_RACE = "Mod Mod Mod Hard Load Load Race",
  FW_NONE = "None None None None None None None";
// The steps change, by hand. Dec 23: the 7-day figure is 9,483.3 (above). The 28 days before, Nov 18 to Dec 15: Nov 18
// to Dec 9 rise by 10 a day from 8,640 to 8,850 (22 days, 192,390), then 10,000 8,600 9,400 9,000 9,600 8,800 (55,400):
// 247,790 over 28 days, 8,849.6. Up 633.7: 634. Dec 26: the week's four days average 7,800; the baseline is Nov 21 to
// Dec 18: 8,670 to 8,850 (19 days, 166,440), the six days above and 9,200 9,900 8,100 (82,600): 249,040 over 28, 8,894.3.
// Down 1,094.3: 1,094.
// VO2 max and weight, by hand. Dec 23: VO2 max readings in Dec 17 to 23 are 46.6, 47.0 and 47.2 (Dec 18, 20, 23): three,
// mean 46.93, prints 46.9. The 28 days before (Nov 19 to Dec 16) hold 21 readings, Nov 19 to Dec 9, from 45.0 to 45.5:
// they add to 950.2, mean 45.25. Up 1.69: 1.7 (2% of the baseline is 0.9). Weight: seven days of 182.4; the baseline is
// 21 days from 180.9 to 181.6 (3,806.2) and seven of 182.4 (1,276.8): 5,083.0 over 28, 181.54. Up 0.86 lb, under 2% of
// the baseline (3.63 lb): Steady. Dec 26: the week of Dec 20 to 26 holds two VO2 max readings, under the minimum of 3,
// so the latest shows (47.2, Dec 23) with no change line; weight 182.4 on four days against 181.69: Steady.
// Race day has no coach target in this seed: the goal pace is the 5K reference's marathon pace, 537.7 s a mile, 8:58.
const GOLD_MAIN = {
  "2026-12-23": gold("130", "Rebuild · week 1 of 7", "13 mi", "Checkpoint", "check", "check", EASY, "Moderate day", { ...WK1, ...WK1_23, trainSince: "0", fuelCarbs: "500", fuelWeek: FW_FIRST, stepsBase: "Up 634 vs baseline", "metric.vo2": "46.9", vo2Base: "Up 1.7 vs baseline", "metric.weight": "182.4", weightBase: "Steady" }),
  "2026-12-26": gold("127", "Rebuild · week 1 of 7", "13 mi", "Checkpoint", "check", "check", UNK, "Hard day", { ...WK1, ...WK1_26, trainSince: "3", fuelCarbs: "580", fuelWeek: FW_FIRST, stepsBase: "Down 1,094 vs baseline", "metric.vo2": "47.2", "metric.weight": "182.4", weightBase: "Steady" }),
  "2027-01-04": gold("118", "Rebuild · week 3 of 7", "14 mi", "Checkpoint", "check", "check", UNK, "Moderate day", { fuelWeek: FW_FIRST }),
  "2027-02-07": gold("84", "Rebuild · week 7 of 7", "22 mi", "Level 2 check", "check", "check", UNK, NOPLAN, { fuelWeek: FW_RB7 }),
  "2027-02-08": gold("83", "Build · week 1 of 10", "32 mi", "Level 2 answer", "answer", "check", UNK, NOPLAN, { fuelWeek: FW_BUILD }),
  "2027-02-21": gold("70", "Build · week 2 of 10", "34 mi", "Level 2 answer", "answer", "check", UNK, NOPLAN, { fuelWeek: FW_BUILD }),
  "2027-02-22": gold("69", "Build · week 3 of 10", "36 mi", "Level 3 check", "no", "check", UNK, NOPLAN, { fuelWeek: FW_HILL }),
  "2027-03-15": gold("48", "Build · week 6 of 10", "42 mi", "Level 3 answer", "no", "answer", GO, "Moderate day", { ...WK2["2027-03-15"], fuelWeek: FW_MAR15 }),
  "2027-03-20": gold("43", "Build · week 6 of 10", "42 mi", "Level 3 answer", "no", "answer", REST, "Hard day", { ...WK2["2027-03-20"], fuelCarbs: "580", fuelWeek: FW_MAR15 }),
  "2027-03-22": gold("41", "Build · week 7 of 10", "44 mi", "", "no", "waiting", UNK, NOPLAN, { ...WK2["2027-03-22"], fuelCarbs: "", fuelWeek: FW_BUILD }),
  "2027-04-17": gold("15", "Build · week 10 of 10", "50 mi", "", "no", "no", UNK, "Hard day", { fuelCarbs: "580", fuelWeek: FW_BUILD }),
  "2027-05-01": gold("1", "Taper · week 2 of 2", "39 mi", "", "no", "no", UNK, "Carb load", { fuelWeek: FW_RACE }),
  "2027-05-02": gold("Race day", "Race day", "39 mi", "", "no", "no", UNK, "Race day", { fuelWeek: FW_RACE, runTarget: "Goal pace 8:58/mi" }),
  "2027-05-03": gold("-1", "Raced May 2", "0 mi", "", "no", "no", UNK, NOPLAN, { fuelCarbs: "", fuelWeek: FW_NONE }),
};
// The two ladder seeds, by hand. "taken": the go / no-go was answered yes, so Level 2 is on and is the level the plan
// is at; a Level 3 answer in the coach's yes words was sent Mar 16 (after its Mar 14 check) and is still pending, so
// Level 3 reads sent on Mar 20 and still on Apr 17, long after its window, never not taken; nothing is left to decide.
// "held": the go / no-go was answered wait, so Level 2 is on hold (the stage runs on: Level 1 needs no answer), and the
// coach switched Level 3 on by its own field, so the plan is at Level 3 of 3. Neither seed adds week rows, so the stage,
// days and week plans are the main seed's.
const L2OF3 = { level: "Level 2 of 3" },
  L3OF3 = { level: "Level 3 of 3" };
const GOLD = {
  "": GOLD_MAIN,
  taken: {
    "2027-03-20": gold("43", "Build · week 6 of 10", "42 mi", "", "on", "sent", REST, "Hard day", L2OF3),
    "2027-04-17": gold("15", "Build · week 10 of 10", "50 mi", "", "on", "sent", UNK, "Hard day", L2OF3),
  },
  held: {
    "2027-02-22": gold("69", "Build · week 3 of 10", "36 mi", "", "hold", "on", UNK, NOPLAN, L3OF3),
    "2027-03-20": gold("43", "Build · week 6 of 10", "42 mi", "", "hold", "on", REST, "Hard day", L3OF3),
  },
}[LADDER];
// Two dates are read at the edge of the day, not mid-morning: the last evening of the rebuild at 23:30 and the first
// night of the build at 00:30. A number that follows UTC instead of the local day is wrong on one of them.
const CLOCK = { "2027-02-07": "23:30", "2027-02-08": "00:30" };
const offset = (d) =>
  d >= "2027-03-14" && d < "2027-11-07" ? "-04:00" : "-05:00";
async function runDate(b, T) {
  const out = [],
    P = T + ": ",
    ok = (n, c, x) =>
      out.push((c ? "PASS " : "FAIL ") + P + n + (!c && x ? " :: " + x : ""));
  const ctx = await b.newContext({
      ...devices["iPhone 13"],
      colorScheme: "dark",
      serviceWorkers: "block",
      timezoneId: TZ,
    }),
    pg = await ctx.newPage();
  await pg.clock.install({ time: new Date(`${T}T${CLOCK[T] || "10:00"}:00${offset(T)}`) });
  const errs = [];
  pg.on("pageerror", (e) => errs.push(e.message + (process.env.NUMCHECK_STACK ? " @ " + String(e.stack).split("\n").slice(1, 4).join(" ") : "")));
  await pg.route("**/*", (r) => {
    const u = r.request().url();
    if (u.includes("supabase-js"))
      return r.fulfill({ contentType: "application/javascript", body: mockSb });
    if (u.startsWith("https://app.test/") && /\.png$/.test(u))
      return r.fulfill({
        contentType: "image/png",
        body: fs.readFileSync(path.join(DIR, "../..", u.split("/").pop())),
      });
    if (u.startsWith("https://app.test/") && /\.(webmanifest|js)$/.test(u))
      return r.fulfill({
        body: fs.readFileSync(path.join(DIR, "../..", u.split("/").pop())),
      });
    if (u.startsWith("https://app.test/"))
      return r.fulfill({ contentType: "text/html", body: html });
    return r.abort();
  });
  await pg.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem("mock-sess", JSON.stringify({ user: { id: "u1" } }));
  });
  await pg.goto("https://app.test/");
  await W(1500);
  const today = await pg.evaluate(() => {
    const d = new Date();
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  });
  ok("clock is pinned to the date", today === T, today);
  const close = () =>
    pg.evaluate(() => {
      const d = document.getElementById("dlg");
      if (d.open) d.close();
    });
  const act = async (a, ds) => {
    await pg.evaluate(
      ([a, ds]) => {
        const d = document.getElementById("dlg");
        if (d.open) d.close();
        const x = document.createElement("button");
        x.dataset.act = a;
        Object.assign(x.dataset, ds || {});
        document.getElementById("view").appendChild(x);
        x.click();
        x.remove();
      },
      [a, ds],
    );
    await W(350);
  };
  // Sheets open from the control the screen itself shows, tapped where it is. A sheet whose control is missing is opened
  // directly so its numbers are still read, and the missing control is reported below.
  const noCtl = [];
  const open = async (name, a, ds, must) => {
    const sel =
      `#view [data-act="${a}"]` +
      Object.entries(ds || {})
        .map(([k, v]) => `[data-${k}="${v}"]`)
        .join("");
    await close();
    const hit = await pg.evaluate((sel) => {
      const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length);
      if (!e) return false;
      e.scrollIntoView({ block: "center" });
      e.click();
      return true;
    }, sel);
    if (hit) await W(350);
    else {
      if (must !== false) noCtl.push(name);
      await act(a, ds);
    }
  };
  const tab = async (t) => {
    await close();
    await go(pg, t);
    await W(350);
  };
  const seen = {},
    texts = {};
  const vals = {}; // key -> Set of screens; key -> [{screen,text}]
  const read = async (name) => {
    const r = await pg.evaluate(() => {
      const dlg = document.getElementById("dlg"),
        root = dlg.open
          ? document.getElementById("sh")
          : document.getElementById("view");
      return {
        open: dlg.open,
        text: root.textContent.replace(/\s+/g, " "),
        nums: [...root.querySelectorAll("[data-num]")].map((e) => ({
          k: e.dataset.num,
          t: e.textContent.trim(),
          f: e.dataset.fmt || "",
        })),
      };
    });
    texts[name] = r.text;
    r.nums.forEach((x) => {
      (seen[x.k] = seen[x.k] || new Set()).add(name);
      (vals[x.k] = vals[x.k] || []).push({ s: name, t: x.t, f: x.f });
    });
    return r;
  };
  const N = await pg.evaluate(() => FPX.numbers());
  const E = expected(T);
  // screens
  const hasRun = !!E.runMiles,
    NEED = screensExp(T, E);
  await tab("today");
  const todayR = await read("today");
  const steps = [
    ["ready", () => open("ready", "ready")],
    // Fuel opens from its row on Health and trends (the old Progress content), no longer from Today.
    [
      "fuel",
      async () => {
        await tab("progress");
        await open("fuel", "fuel");
      },
    ],
    // Today prints today's run on its card; the run sheet (the same builder) is reached from another day's card, so it
    // has no control here and is opened directly. The PT sheets left the PT tab (slice 5: its cards tick in place).
    ["runsheet", hasRun ? () => open("runsheet", "runsheet", { d: T }, false) : null],
  ];
  for (const [n, f] of steps) {
    if (!f) {
      ok(`screen ${n} not shown today (n/a)`, true);
      continue;
    }
    await f();
    const r = await read(n);
    ok(`screen ${n} opens`, r.open && r.text.length > 20, r.text.slice(0, 60));
  }
  await tab("plan");
  await pg.tap('[data-pseg="week"]');
  await W(300);
  await read("week");
  {
    // The day sheet opens from a session of today's row in the Week list: its sheet, its ··· menu, then "See the whole day"
    // (rebuild slice 7). A day with no session has no such path, and the sheet is opened directly.
    await close();
    const via = await pg.evaluate(async (T) => {
      const w = (ms) => new Promise((r) => setTimeout(r, ms));
      const s = [...document.querySelectorAll(`#view [data-act="sess"][data-d="${T}"]`)].find((x) => x.getClientRects().length);
      if (!s) return false;
      s.scrollIntoView({ block: "center" });
      s.click();
      await w(600);
      const m = document.querySelector('#sh [data-act="sessmenu"]');
      if (!m) return false;
      m.click();
      await w(600);
      const d = document.querySelector('#sh [data-act="daysheet"]');
      if (!d) return false;
      d.click();
      return true;
    }, T);
    if (via) await W(400);
    else {
      if (plan(T) && Object.keys(plan(T)).some((k) => ["run", "lift", "extra", "soccer"].includes(k))) noCtl.push("daysheet");
      await act("daysheet", { d: T });
    }
    const r = await read("daysheet");
    ok("screen daysheet opens", r.open && r.text.length > 20, r.text.slice(0, 60));
    await close();
  }
  await pg.tap('[data-pseg="program"]');
  await W(300);
  const prog = await read("program");
  // each level row's right side (its state), read from the row itself
  const lvSide = await pg.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('#view [data-act="level"][data-n]')].map((e) => [
        e.dataset.n,
        [...e.querySelectorAll(".v, .pill, .tag")].map((x) => x.textContent.trim()).join("|"),
      ]),
    ),
  );
  await open("myplan", "myplan");
  await read("myplan");
  await act("phase", { p: "rebuild" });
  const ph1 = await read("phase-rebuild");
  ok("screen phase-rebuild opens", ph1.open);
  await act("phase", { p: "build" });
  const ph2 = await read("phase-build");
  ok("screen phase-build opens", ph2.open);
  // Each level is a pushed page (rebuild slice 7), opened from its card on Program and left with Back.
  await close();
  for (const u of UPS) {
    await open("level-" + u.n, "level", { n: String(u.n) });
    const r = await read("level-" + u.n);
    ok(
      `screen level ${u.n} opens`,
      !r.open && r.text.includes("Level " + u.n),
      r.text.slice(0, 60),
    );
    await pg.evaluate(() => document.getElementById("backBtn").click());
    await W(350);
  }
  await tab("progress");
  await read("progress");
  await open("liftdays", "liftdays");
  await read("liftdays");
  for (const k of [
    "hrv",
    "rhr",
    "sleep",
    "vo2",
    "weight",
    "steps",
    "pace",
    "long",
  ]) {
    await open("metric-" + k, "metric", { k }, E["metric." + k] !== NA);
    const r = await read("metric-" + k);
    ok(`screen metric ${k} opens`, r.open);
  }
  await close();
  // The Lift and PT tabs (shell): every number they print is read like any other screen's.
  // The Run tab: each period (week, month, year) is one screen.
  await tab("run");
  for (const k of ["w", "m", "y"]) {
    await pg.evaluate((k) => document.querySelector(`#view [data-rseg="${k}"]`).click(), k);
    await W(300);
    const r = await read("run-" + k);
    ok(`screen run ${k} shows its period`, r.text.includes("Miles") && r.nums.some((x) => x.k === `run.${k}.miles`), r.text.slice(0, 60));
  }
  await tab("lift");
  await read("lift");
  await tab("pt");
  await read("pt");
  {
    // The PT tab's two cards (session, PT at home) are read as their own screens, as the PT sheets were before slice 5:
    // each must show its count from the shared number.
    const sub = async (name, sel) => {
      const r = await pg.evaluate((sel) => {
        const root = document.querySelector(sel);
        if (!root) return null;
        return {
          text: root.textContent.replace(/\s+/g, " "),
          nums: [...root.querySelectorAll("[data-num]")].map((e) => ({ k: e.dataset.num, t: e.textContent.trim(), f: e.dataset.fmt || "" })),
        };
      }, sel);
      if (r) {
        texts[name] = r.text;
        r.nums.forEach((x) => {
          (seen[x.k] = seen[x.k] || new Set()).add(name);
          (vals[x.k] = vals[x.k] || []).push({ s: name, t: x.t, f: x.f });
        });
      }
      return r;
    };
    const ptP = plan(T) || {};
    if (E.ptDone && ptP.extra) {
      const r = await sub("ptsess", '#view [data-card="ptsess"]');
      ok("screen ptsess opens", !!r && r.nums.some((x) => x.k === "ptDone"), r ? r.text.slice(0, 60) : "no session card");
    } else ok("screen ptsess not shown today (n/a)", true);
    if (PTDAILY.length && T !== RACE) {
      const r = await sub("pthome", '#view [data-card="pthome"]');
      ok("screen pthome opens", !!r && r.nums.some((x) => x.k === "homePT"), r ? r.text.slice(0, 60) : "no PT at home card");
    } else ok("screen pthome not shown today (n/a)", true);
  }
  ok(
    "every sheet opens from a control the screen shows",
    !noCtl.length,
    "no control on screen for: " + noCtl.join(", "),
  );
  if (process.env.NUMCHECK_SHOW)
    out.push(
      "INFO " +
        P +
        JSON.stringify({
          hook: N,
          data: E,
          screens: Object.fromEntries(
            Object.entries(seen).map(([k, v]) => [k, [...v]]),
          ),
        }),
    );
  if (process.env.NUMCHECK_DUMP)
    fs.writeFileSync(
      path.join(process.env.NUMCHECK_DUMP, T + ".json"),
      JSON.stringify(texts, null, 1),
    );
  // per number
  for (const k of KEYS) {
    const hook = N[k],
      exp = E[k],
      v = vals[k] || [],
      bad = [];
    v.forEach((x) => {
      // An element with a display format (data-fmt) shows the hook's text in that form, worked out here on its own:
      // "1dp" is one decimal (the Run tab's big miles number); a text that is not a number stays as it is.
      const want = x.f === "1dp" && hook !== undefined && /^\d+(\.\d+)?$/.test(hook) ? Number(hook).toFixed(1) : hook;
      if (x.f && x.f !== "1dp") bad.push(`${x.s} has an unknown display format "${x.f}"`);
      if (x.t !== want) bad.push(`${x.s} shows "${x.t}", hook "${hook}"${x.f ? ` (format ${x.f}: "${want}")` : ""}`);
    });
    if (exp !== undefined && hook !== exp)
      bad.push(`data says "${exp}", hook "${hook}"`);
    if (hook === undefined && v.length)
      bad.push(`shown on ${[...seen[k]].join(", ")} but the hook has no value`);
    const miss = (NEED[k] || []).filter((x) => !(seen[k] && seen[k].has(x)));
    if (miss.length) bad.push(`not shown on ${miss.join(", ")}`);
    ok(
      `number ${k}`,
      !bad.length,
      bad.slice(0, 4).join("; ") +
        ` [screens: ${seen[k] ? [...seen[k]].join(",") : "none"}]`,
    );
  }
  // readiness verdict against the check-in and watch rows
  {
    const want = readyExp(T);
    ok(
      "readiness verdict agrees with the watch and check-in rows",
      N.readiness === want,
      `data says "${want}", hook "${N.readiness}"`,
    );
  }
  // fuel: the day's load, the carbs for it, and the same text on every screen
  {
    const f = fuelExp(T),
      got = N.fuelLevel;
    ok(
      "fuel level is the load of that date",
      f.names.includes(got),
      `data says ${f.names.join(" or ")}, hook "${got}"`,
    );
    const lvl = f.names[0]; // always the data's level, never the app's own answer
    ok(
      "fuel carbs follow the level and the latest weight",
      N.fuelCarbs === carbsExp(lvl),
      `data says "${carbsExp(lvl)}", hook "${N.fuelCarbs}"`,
    );
  }
  // Program shows the next decision the data gives (none: no Next line), and every level row with its state
  {
    const nx = E.next,
      txt = prog.text;
    ok(
      "Program shows the next decision the ladder gives",
      nx ? txt.includes("Next: " + nx) : !txt.includes("Next:"),
      `data says "${nx}", Program: ${txt.slice(0, 90)}`,
    );
    const bad = [],
      badSheet = [];
    UPS.forEach((u, i) => {
      const ph = E["level." + u.n],
        st = levelPhase(u, T),
        from = txt.lastIndexOf("Level " + u.n),
        nextAt = UPS[i + 1] ? txt.lastIndexOf("Level " + UPS[i + 1].n) : -1,
        seg = from < 0 ? "" : txt.slice(from, nextAt > from ? nextAt : undefined);
      // The row's right side: "Now" on the highest level that is on, the check date while the check is ahead, else the
      // phase's word. A level with no check date prints no state at all (its phase stays "check" for good).
      const word =
        u.n === LEVEL ? "Now" : ph === "check" ? (st.check ? sd(st.check) : "") : ROW_WORD[ph];
      const side = lvSide[u.n];
      if (from < 0 || side === undefined) bad.push(`no Level ${u.n} row`);
      else if (side !== word)
        bad.push(`Level ${u.n} is "${ph}", its row should say "${word}", it says "${side}": ${seg.slice(0, 60)}`);
      const sheet = texts["level-" + u.n] || "",
        rq = ph === "sent" ? st.sent : null,
        sw = rq
          ? `StatusSent ${sd(localISO(rq.created))}. Your coach confirms it at the next reviewAnswer sent`
          : u.n === LEVEL
            ? "StatusNow"
            : SHEET_WORD[ph];
      if (!sw || !sheet.includes(sw))
        badSheet.push(`Level ${u.n} is "${ph}", its sheet lacks "${sw}"`);
      // The answer buttons show while an answer is due, and after it is sent until the answer-by day (a new pick sends a new
      // answer: owner decision, rebuild slice 7).
      const ansOn = ph === "answer" || (ph === "sent" && !!st.by && st.by >= T);
      if (ansOn !== sheet.includes("Your answer"))
        badSheet.push(`Level ${u.n} is "${ph}", its sheet ${ansOn ? "lacks" : "shows"} the answer buttons`);
    });
    ok("Program shows every level row in its state", !bad.length, bad.join("; "));
    ok("each level sheet shows the level's state", !badSheet.length, badSheet.join("; "));
  }
  // values printed with no data-num: Your plan's race line and last week
  {
    const mp = texts.myplan || "",
      rl = RACE ? raceLine(T) : "";
    ok(
      "Your plan shows the same days to the race, once",
      !RACE || (mp.includes(rl) && !mp.includes(rl + rl)),
      `data says "${rl}", Your plan: ${mp.slice(0, 80)}`,
    );
    const lw = weekExp(addD(monOf(T), -7)),
      at = mp.indexOf("Last week"),
      shown = at < 0 ? "" : mp.slice(at + 9, at + 9 + lw.weekMiles.length);
    ok(
      at < 0
        ? "Your plan shows no last week (n/a)"
        : "Your plan's last week is that week's miles",
      at < 0 || (!!lw.weekMiles && shown === lw.weekMiles),
      `data says "${lw.weekMiles}", Your plan "${mp.slice(at, at + 30)}"`,
    );
  }
  // a day with no plan row is "Not written yet" on Today and on its day sheet, never a rest day
  {
    const un = !plan(T) && T !== RACE,
      ds = texts.daysheet || "",
      td = todayR.text;
    ok(
      un
        ? "a day with no plan row reads Not written yet (or From the program, with a program run) on Today and its day sheet"
        : "the day has a plan row (n/a)",
      !un ||
        (/Not written yet|From the program/.test(td) &&
          /Not written yet|From the program/.test(ds) &&
          !/Rest day/.test(ds + td)),
      `Today: ${td.slice(0, 70)} | day sheet: ${ds.slice(0, 70)}`,
    );
  }
  // a week with nothing planned and nothing run prints no miles line anywhere
  {
    const hit = Object.keys(texts).filter((k) => /(^|\D)0 of 0 mi/.test(texts[k]));
    ok('no screen prints "0 of 0 mi"', !hit.length, hit.join(", "));
  }
  // the build's synthetic data against the hand-worked values
  {
    const g = GOLD_ON ? GOLD[T] : REAL_GOLD[T] || null;
    if (g) out.push(`GOLD ${T} ${Object.keys(g).length}`);
    const
      bad = g
        ? Object.keys(g)
            .filter((k) => N[k] !== g[k])
            .map((k) => `${k}: worked out "${g[k]}", app "${N[k]}"`)
        : [];
    // On the build's data a missing GOLD row is a failure, never a pass: when the fixture's program changes, the values
    // must be worked out again. Only the private real-data run (never a gate) has no hand-worked values.
    ok(
      g || !REAL
        ? "the main values equal the ones worked out by hand for this data"
        : "no hand-worked values for the real copy on this date (n/a)",
      g ? !bad.length : !!REAL,
      g
        ? bad.join("; ")
        : "the fixture's rebuild start, race date or level count no longer match GOLD (or this date has no row): work the values out again",
    );
  }
  ok("no script errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await ctx.close();
  return out;
}

(async () => {
  const b = await chromium.launch(),
    res = {};
  await patchTaps(b);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, DATES.length) }, async () => {
      while (next < DATES.length) {
        const T = DATES[next++];
        try {
          res[T] = await runDate(b, T);
        } catch (e) {
          res[T] = [
            `FAIL ${T}: crashed :: ${String((e && e.message) || e).split("\n")[0]}`,
          ];
        }
      }
    }),
  );
  await b.close();
  // How much of the run had hand-worked values behind it: the rest is the app against this file's own mirror.
  const gl = DATES.flatMap((d) => res[d]).filter((l) => l.startsWith("GOLD ")),
    goldN = gl.reduce((n, l) => n + +l.split(" ")[2], 0);
  const lines = DATES.flatMap((d) => res[d]).filter((l) => !l.startsWith("GOLD ")),
    fails = lines.filter((l) => l.startsWith("FAIL")),
    pass = lines.filter((l) => l.startsWith("PASS")).length;
  console.log(lines.join("\n"));
  console.log(
    `numcheck${LADDER ? " (" + LADDER + " ladder)" : ""}: ${pass} pass, ${fails.length} fail, ${DATES.length} dates${REAL ? " (real data copy, not a gate)" : ""}; hand-worked gold: ${goldN} values on ${gl.length} of ${DATES.length} dates, the rest is app against mirror`,
  );
  if (process.env.NUMCHECK_REPORT) {
    const by = {};
    fails.forEach((l) => {
      const m = /^FAIL (\S+): (.*)$/.exec(l);
      (by[m[1]] = by[m[1]] || []).push(m[2]);
    });
    fs.writeFileSync(
      process.env.NUMCHECK_REPORT,
      `# Number check on the real copy\n\nRun: ${new Date().toISOString().slice(0, 10)}, ${DATES.length} dates, ${pass} checks passed, ${fails.length} failed.\n\n` +
        (fails.length
          ? Object.entries(by)
              .map(([d, a]) => `## ${d}\n${a.map((x) => "- " + x).join("\n")}`)
              .join("\n\n")
          : "No mismatches.") +
        "\n",
    );
  }
  process.exit(fails.length && !REAL ? 1 : 0);
})();
