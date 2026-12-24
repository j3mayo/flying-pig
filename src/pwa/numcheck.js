// Number check: with the clock set to each date below, open every screen and sheet that shows a shared number
// (src/BUILD.md, "Shared numbers") and assert, per number, that
//   (1) every screen that shows it reads the same text as FPX.numbers(), and
//   (2) that text matches what the loaded data says (plan rows, settings/program, ladder, daily and run rows), worked out
//       here in a second, separate implementation, never by calling the app.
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
const DIR = __dirname,
  REAL = process.env.NUMCHECK_REAL || "";
const EXP = REAL
  ? path.join(REAL, "src/export")
  : process.env.NUMCHECK_EXPORT || path.join(DIR, "../export");
const TZ = "America/New_York";
const DATES = (
  process.env.NUMCHECK_DATES ||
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
    by = t > by0 ? end : by0;
  const upd = (s_(LAD.updated) || s_(PG.updated)).slice(0, 10),
    from = s_(u.from),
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
  return { n: u.n, check, by, gate: g, on, no, decided: on || no, phase };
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
    const n =
        BUILD.weeks.length ||
        Math.max(1, Math.ceil((dBetween(BUILD.start, RACE) + 1) / 7)),
      ph = phaseAt(t);
    return `${ph && /taper/i.test(ph.id || "") ? "Taper" : "Build"} · week ${Math.min(wk(BUILD.start), n)} of ${n}`;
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
const liftDone = (d) =>
  LOGS.some((l) => l.date === d && l.day !== "P" && l.status !== "in_progress");
function weekExp(m) {
  const days = Array.from({ length: 7 }, (_, i) => addD(m, i)),
    rows = days.map(plan).filter((p) => p && Object.keys(p).length),
    w = progWeek(m);
  const live = rows.length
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
  return {
    weekMiles: `${wkMi(ran)} of ${wkMi(planMi)} mi`,
    weekPlan: `${wkMi(planMi)} mi`,
    weekLifts: `${lifted} of ${lifts} lift${lifts === 1 ? "" : "s"}`,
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
  x.diff == null
    ? "No baseline yet"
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
const VERDICTS = [
  "Rest or very easy",
  "Take it easy today",
  "Go as planned",
  "Readiness unknown",
];
function readyCheck(t, got) {
  const H = recent("hrv", t),
    RH = recent("rhr", t),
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
  if (!VERDICTS.includes(got))
    return `"${got}" is not one of the four verdicts`;
  if (H.v == null && RH.v == null && sleep == null && !lowE && sore < 0)
    return got === "Readiness unknown"
      ? ""
      : `no watch data or check-in, expected "Readiness unknown", got "${got}"`;
  if (sore >= 7)
    return got === "Rest or very easy"
      ? ""
      : `soreness ${sore}, expected "Rest or very easy", got "${got}"`;
  return "";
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
  if (/vo2|interval|\d+\s*[x×]\s*\d+\s*m\b/.test(t)) return "vo2";
  if (/recovery/.test(t)) return "rec";
  if ((run && run.long) || /long/.test(t)) return "long";
  return "easy";
}
const CHO = {
  "Light day": [3, 5],
  "Moderate day": [5, 7],
  "Hard day": [6, 8],
  "Carb load": [10, 12],
};
function fuelExp(t) {
  const p = plan(t) || {},
    r = runOf(t),
    run = r && +r.miles > 0 ? r : null,
    k = run ? kindOf(run) : null,
    mi = run ? +run.miles : 0;
  const soc = !!p.soccer && !/^no game/i.test(String(p.note || "").trim()),
    load = !!RACE && t < RACE && dBetween(t, RACE) <= 2;
  const has = !!plan(t) || !!run;
  if (load) return { names: ["Carb load"] };
  if (!has) return { names: ["No plan yet"] };
  const hardRun = run && ["mp", "lt", "vo2", "race"].includes(k);
  let names;
  if (hardRun || (mi >= 12 && run)) names = ["Hard day"];
  else if (run && mi > 4)
    names = ["Moderate day", "Hard day"]; // 75 minutes depends on the pace table
  else names = run || p.lift || soc ? ["Moderate day"] : ["Light day"];
  if (soc && !hardRun && !(mi >= 12)) names = ["Moderate day", "Hard day"]; // a soccer day is hard unless the coach's note says light
  return { names };
}
function carbsExp(name) {
  const w = DAILY.filter((d) => isFinite(+d.weight) && +d.weight > 60).sort(
    (a, b) => String(b.date).localeCompare(String(a.date)),
  )[0];
  const lb = w
      ? +w.weight
      : isFinite(+ST.weightLb) && +ST.weightLb > 60
        ? +ST.weightLb
        : null,
    cho = CHO[name === "No plan yet" ? "Light day" : name];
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
  const run = runOf(t);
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
          ? String(run.detail || "").trim() || "No target yet"
          : "All out, even pacing, no HR cap";
  }
  ["A", "B", "C", "D"].forEach((x) => {
    const n = LOADS.filter(
      (l) => l.day === x && l.block !== "Prep" && l.block !== "Finish",
    ).length;
    if (LOADS.some((l) => l.day === x)) e["exCount." + x] = `${n} exercises`;
  });
  e.next = nextTitle(t);
  if (LAD)
    UPS.forEach((u) => {
      e["level." + u.n] = levelPhase(u, t).phase;
    });
  return e;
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
  "fuelLevel",
  "fuelCarbs",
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
];
// Numbers that show on two screens on every date (Today or a row and its sheet): each must show on at least two of the walked screens. The others (days to the race,
// level, week miles, fuel level, baselines) move or hide with the date, so for them only the value is checked, not how many screens show it.
const MULTI = [
  "stage",
  "fuelCarbs",
  "metric.hrv",
  "metric.rhr",
  "metric.sleep",
  "metric.vo2",
  "metric.pace",
  "metric.long",
  "metric.steps",
];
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
  await pg.clock.install({ time: new Date(T + "T10:00:00" + offset(T)) });
  const errs = [];
  pg.on("pageerror", (e) => errs.push(e.message));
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
  const tab = async (t) => {
    await close();
    await pg.tap(`.tab[data-tab="${t}"]`);
    await W(350);
  };
  const seen = {};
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
        })),
      };
    });
    r.nums.forEach((x) => {
      (seen[x.k] = seen[x.k] || new Set()).add(name);
      (vals[x.k] = vals[x.k] || []).push({ s: name, t: x.t });
    });
    return r;
  };
  const N = await pg.evaluate(() => FPX.numbers());
  const E = expected(T);
  // screens
  const hasRun = !!E.runMiles,
    hasPT = N.ptTitle !== undefined;
  await tab("today");
  const todayR = await read("today");
  const steps = [
    ["ready", () => act("ready")],
    ["fuel", () => act("fuel")],
    ["runsheet", hasRun ? () => act("runsheet", { d: T }) : null],
    ["daysheet", () => act("daysheet", { d: T })],
    ["ptsess", hasPT ? () => act("ptsess", { d: T }) : null],
    ["pthome", () => act("pthome")],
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
  await pg.tap('[data-pseg="program"]');
  await W(300);
  const prog = await read("program");
  await act("myplan");
  await read("myplan");
  await act("phase", { p: "rebuild" });
  const ph1 = await read("phase-rebuild");
  ok("screen phase-rebuild opens", ph1.open);
  await act("phase", { p: "build" });
  const ph2 = await read("phase-build");
  ok("screen phase-build opens", ph2.open);
  for (const u of UPS) {
    await act("level", { n: String(u.n) });
    const r = await read("level-" + u.n);
    ok(
      `screen level ${u.n} opens`,
      r.open && r.text.includes("Level " + u.n),
      r.text.slice(0, 60),
    );
  }
  await tab("progress");
  await read("progress");
  await act("liftdays");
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
    await act("metric", { k });
    const r = await read("metric-" + k);
    ok(`screen metric ${k} opens`, r.open);
  }
  await close();
  if (process.env.NUMCHECK_SHOW)
    out.push("INFO " + P + JSON.stringify({ hook: N, data: E }));
  // per number
  for (const k of KEYS) {
    const hook = N[k],
      exp = E[k],
      v = vals[k] || [],
      bad = [];
    v.forEach((x) => {
      if (x.t !== hook) bad.push(`${x.s} shows "${x.t}", hook "${hook}"`);
    });
    if (exp !== undefined && hook !== exp)
      bad.push(`data says "${exp}", hook "${hook}"`);
    if (hook === undefined && v.length)
      bad.push(`shown on ${[...seen[k]].join(", ")} but the hook has no value`);
    if (
      hook !== undefined &&
      MULTI.includes(k) &&
      (seen[k] ? seen[k].size : 0) < 2
    )
      bad.push(
        `shown on ${seen[k] ? seen[k].size : 0} screen(s), the inventory lists two or more`,
      );
    ok(
      `number ${k}`,
      !bad.length,
      bad.slice(0, 4).join("; ") +
        ` [screens: ${seen[k] ? [...seen[k]].join(",") : "none"}]`,
    );
  }
  // readiness verdict against the check-in and watch rows
  {
    const m = readyCheck(T, N.readiness);
    ok("readiness verdict agrees with the watch and check-in rows", !m, m);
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
    ok(
      "fuel carbs follow the level and the latest weight",
      N.fuelCarbs === carbsExp(got),
      `data says "${carbsExp(got)}", hook "${N.fuelCarbs}"`,
    );
  }
  // Program shows Next and the levels the ladder holds
  {
    const nx = N.next,
      txt = prog.text;
    ok(
      "Program shows the next decision the ladder gives",
      nx === "" || txt.includes(nx),
      `"${nx}" not in Program`,
    );
  }
  ok(
    "Program shows every level row",
    UPS.every((u) => prog.text.includes("Level " + u.n)),
    prog.text.slice(0, 80),
  );
  ok("no script errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  await ctx.close();
  return out;
}

(async () => {
  const b = await chromium.launch(),
    res = {};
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
  const lines = DATES.flatMap((d) => res[d]),
    fails = lines.filter((l) => l.startsWith("FAIL")),
    pass = lines.length - fails.length;
  console.log(lines.join("\n"));
  console.log(
    `numcheck: ${pass} pass, ${fails.length} fail, ${DATES.length} dates${REAL ? " (real data copy, not a gate)" : ""}`,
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
