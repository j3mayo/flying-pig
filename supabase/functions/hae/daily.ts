// Pure helpers for the hae watch import: one payload's metrics -> per-day input, and what a daily, run or
// soccer row becomes. No network, no Deno APIs, so daily_test.ts can run them directly.
import {
  collectSleep,
  hrvKey,
  mergeHrv,
  mergeSleep,
  num,
  parseTs,
  r1,
  type Rec,
  type Seg,
} from "./sleep.ts";

const localDate = (s: string) => String(s || "").slice(0, 10);
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
const toLb = (qty: number, units: string) =>
  /kg/i.test(units) ? qty * 2.20462 : qty;

// metric name -> daily field and a transform
export const METRICS: Record<
  string,
  [string, (item: Rec, units: string) => number | null]
> = {
  resting_heart_rate: [
    "rhr",
    (i) => (num(i.qty) == null ? null : Math.round(num(i.qty)!)),
  ],
  heart_rate_variability: [
    "hrv",
    (i) => (num(i.qty) == null ? null : Math.round(num(i.qty)! * 10) / 10),
  ],
  sleep_analysis: ["sleep", () => null], // read in sleep.ts
  weight_body_mass: [
    "weight",
    (i, u) => (num(i.qty) == null ? null : r1(toLb(num(i.qty)!, u))),
  ],
  vo2_max: ["vo2", (i) => (num(i.qty) == null ? null : r1(num(i.qty)!))],
  step_count: [
    "steps",
    (i) => (num(i.qty) == null ? null : Math.round(num(i.qty)!)),
  ],
};
// Fields where the watch's latest reading of the day is the right one (a morning payload can carry a partial
// day). The import owns them while {field}Src is "hae"; a typed value (Src cleared by the app) is kept.
// {field}At keeps the reading's time (ms), so a re-sent older payload cannot roll the value back.
export const LATEST = ["rhr", "vo2"] as const;

export type DayIn = {
  steps?: number; // summed samples
  fill: Rec; // fill-only fields (weight)
  latest: Record<string, { v: number; t: number | null }>; // rhr, vo2: last reading of the day (t null: time unreadable)
  hrv?: Record<string, number>; // reading time -> ms
  segs?: Seg[];
  day?: Seg[];
  loose?: number; // sleep for the night ending this day
};
export type Collected = {
  days: Record<string, DayIn>;
  sleepShape: Rec | null;
  sleepSeen: Rec[];
};

export function collectDaily(metrics: Rec[]): Collected {
  const days: Record<string, DayIn> = {};
  const get = (d: string) => (days[d] ||= { fill: {}, latest: {} });
  let sleepShape: Rec | null = null;
  let sleepSeen: Rec[] = [];
  for (const m of metrics) {
    const spec = METRICS[String(m.name || "")];
    if (!spec) continue;
    const [field, fn] = spec;
    const units = String(m.units || "");
    const items = (Array.isArray(m.data) ? m.data : []) as Rec[];
    if (field === "sleep") {
      const got = collectSleep(items, units);
      sleepShape = {
        n: items.length,
        keys: Object.keys(items[0] || {}).sort(),
        units,
      };
      for (const [d, s] of Object.entries(got.segs))
        (get(d).segs ||= []).push(...s);
      for (const [d, s] of Object.entries(got.day))
        (get(d).day ||= []).push(...s);
      for (const [d, h] of Object.entries(got.loose))
        get(d).loose = Math.max(get(d).loose || 0, h);
      sleepSeen = items.slice(-8).map((i) => ({
        date: String(i.date || "").slice(0, 16),
        start: String(i.sleepStart || i.inBedStart || i.startDate || "").slice(
          0,
          16,
        ),
        end: String(i.sleepEnd || i.inBedEnd || i.endDate || "").slice(0, 16),
        stage: i.value ?? i.stage ?? null,
        total: num(i.totalSleep),
        core: num(i.core),
        deep: num(i.deep),
        rem: num(i.rem),
        asleep: num(i.asleep),
        awake: num(i.awake),
        qty: num(i.qty),
      }));
      continue;
    }
    for (const item of items) {
      const d = localDate(String(item.date || ""));
      if (!isDay(d)) continue;
      const v = fn(item, units);
      if (v == null) continue;
      const day = get(d);
      if (field === "steps")
        day.steps = (day.steps || 0) + v; // steps arrive as samples: add them up per day
      else if (field === "hrv") (day.hrv ||= {})[hrvKey(item.date)] = v;
      else if (field === "rhr" || field === "vo2") {
        // a reading whose time can't be read never beats one whose time can
        const t = parseTs(item.date);
        const had = day.latest[field];
        if (
          !had ||
          (t != null && (had.t == null || t >= had.t)) ||
          (t == null && had.t == null)
        )
          day.latest[field] = { v, t };
      } else day.fill[field] = v;
    }
  }
  return { days, sleepShape, sleepSeen };
}

// daily/{date}: what the row becomes, or null when nothing changes. Every key not named here is kept as is.
export function mergeDaily(
  cur: Rec | null,
  date: string,
  d: DayIn,
): Rec | null {
  const next: Rec = { ...(cur || { date }) };
  let changed = !cur;
  const sl =
    d.segs || d.day || d.loose != null
      ? mergeSleep(next, d.segs, d.loose, d.day)
      : null;
  if (sl) {
    Object.assign(next, sl);
    changed = true;
  }
  const hv = d.hrv ? mergeHrv(next, d.hrv) : null;
  if (hv) {
    Object.assign(next, hv);
    changed = true;
  }
  // partial exports can re-send a day: keep the largest step total seen for that day
  if (d.steps != null && d.steps > Number(next.steps || 0)) {
    next.steps = d.steps;
    changed = true;
  }
  for (const k of LATEST) {
    const x = d.latest[k];
    if (!x) continue;
    const empty = next[k] == null || next[k] === "";
    const at = num(next[`${k}At`]);
    // with no readable time, replace only a value that has no time either (never a timed reading)
    const notOlder = x.t == null ? at == null : at == null || x.t >= at;
    if (
      empty ||
      (next[`${k}Src`] === "hae" &&
        notOlder &&
        (next[k] !== x.v || (x.t != null && at !== x.t)))
    ) {
      next[k] = x.v;
      next[`${k}Src`] = "hae";
      if (x.t != null) next[`${k}At`] = x.t;
      else delete next[`${k}At`];
      changed = true;
    }
  }
  for (const [k, v] of Object.entries(d.fill)) {
    if (next[k] == null || next[k] === "") {
      next[k] = v;
      changed = true;
    }
  }
  return changed ? next : null;
}

// writeDoc's version check: filter on the version read, or skip the filter for a row with none (NULL never equals a
// value, so a filtered update of such a row would clash on every try and the write would never land).
export type Eqable = { eq(column: string, value: unknown): Eqable };
export function onlyIfVersion<Q extends Eqable>(q: Q, version: unknown): Q {
  return version == null ? q : (q.eq("version", version) as Q);
}

// An error as readable text: supabase-js errors are plain objects with a message, so never String(e) ("[object Object]").
export function errText(e: unknown): string {
  const m = (e as { message?: unknown } | null)?.message;
  if (typeof m === "string" && m) return m;
  try {
    return JSON.stringify(e) ?? String(e);
  } catch {
    return String(e);
  }
}

// The 500 reply: the details go to the function log only, never to the caller.
export function importFailed(e: unknown): { ok: false; error: string } {
  console.error("hae import failed:", errText(e));
  return { ok: false, error: "import failed" };
}

// Runs a write that must not fail the request (the settings/import stamp): logs the error and reports false.
export async function bestEffort(
  label: string,
  fn: () => Promise<unknown>,
): Promise<boolean> {
  try {
    await fn();
    return true;
  } catch (e) {
    console.error(label, errText(e));
    return false;
  }
}

// a soccer workout: tick the planned soccer, or note an unplanned game
export function applySoccer(
  cur: Rec | null,
  date: string,
  planned: boolean,
): Rec | null {
  const base: Rec = { ...(cur || { date }) };
  if (planned) return base.soccer === true ? null : { ...base, soccer: true };
  return base.note ? null : { ...base, note: "Extra soccer (from the watch)" };
}

// run several changes to one document in order; null when none of them changed anything
export function compose(
  date: string,
  ops: Array<(cur: Rec | null) => Rec | null>,
) {
  return (cur: Rec | null): Rec | null => {
    let base: Rec | null = cur,
      changed = false;
    for (const op of ops) {
      const n = op(base);
      if (n) {
        base = n;
        changed = true;
      }
    }
    return changed ? base || { date } : null;
  };
}

export type WatchRun = {
  date: string;
  start: string;
  miles: number;
  timeSec: number | null;
  avgHR: number | null;
  maxHR: number | null;
  elevFt: number | null;
};
// a run he marked done by hand ("ran it, fill in from my watch"): take the watch numbers, while it still waits
export function fillPlaceholder(cur: Rec | null, run: WatchRun): Rec | null {
  if (!cur || cur.awaitWatch !== true) return null;
  const { miles, timeSec, avgHR, maxHR, elevFt, start } = run;
  return {
    ...cur,
    miles,
    timeSec,
    avgHR,
    maxHR,
    elevFt,
    startedAt: start,
    awaitWatch: false,
    source: "watch",
    filledFrom: "hae",
  };
}
// the same run already logged: fill only the empty watch fields
export function fillTwin(cur: Rec | null, run: WatchRun): Rec | null {
  if (!cur) return null;
  const next = { ...cur };
  let changed = false;
  for (const [k, v] of Object.entries({
    avgHR: run.avgHR,
    maxHR: run.maxHR,
    elevFt: run.elevFt,
    timeSec: run.timeSec,
  })) {
    if (v != null && (next[k] == null || next[k] === "")) {
      next[k] = v;
      changed = true;
    }
  }
  return changed ? next : null;
}

// Is an existing runs row the same run as this watch workout? Another watch row is the same run only when the starts are
// within about 2 minutes (a re-sent payload): a split long run's road and treadmill segments can be close in distance
// and start within 30 minutes, and both must be kept. A hand entry keeps the looser rule (same day, within 0.3 mi,
// starts within 30 minutes, or no clock time at all).
export const clockMin = (s: string) =>
  Number(s.slice(11, 13)) * 60 + Number(s.slice(14, 16));
export function isTwin(
  rd: Rec,
  date: string,
  miles: number,
  start: string,
): boolean {
  if (String(rd.date) !== date) return false;
  const rs = String(rd.startedAt || rd.start || "");
  const gap = rs ? Math.abs(clockMin(rs) - clockMin(start)) : null;
  if (rd.source === "watch" && gap != null) return gap <= 2;
  if (Math.abs(Number(rd.miles || 0) - miles) > 0.3) return false;
  return gap == null || gap <= 30; // a hand-logged run with no clock time on the same day and distance is the same run
}
export function findTwin<T extends { data: Rec }>(
  existing: T[],
  date: string,
  miles: number,
  start: string,
): T | undefined {
  return existing.find((r) => isTwin(r.data, date, miles, start));
}

// One watch workout against the day's runs rows so far: fill a "ran it, fill in from my watch" placeholder, else fill a
// twin's empty fields, else add a new row. `existing` is updated in place (a filled placeholder becomes the watch run it
// now is, source included; a new row joins), so the next workout in the same payload is matched against what this one
// wrote. index.ts runs exactly this and daily_test.ts tests it.
export type RunRow = { id: string; data: Rec; coll?: string; version?: number };
export type RunWrite = {
  id: string;
  op: (cur: Rec | null) => Rec | null;
  first: RunRow | null;
  kind: "filled" | "twin" | "added";
};
const hhmm = (s: string) =>
  String(s || "")
    .slice(11, 16)
    .replace(":", "") || "0000";
export function matchRun(
  existing: RunRow[],
  run: WatchRun,
  long: boolean,
): RunWrite | null {
  const { date, start } = run;
  const placeholder = existing.find(
    (r) => String(r.data.date) === date && r.data.awaitWatch === true,
  );
  if (placeholder) {
    const first = { ...placeholder, data: { ...placeholder.data } }; // a copy: the line below must not hide the wait from the first write
    Object.assign(placeholder.data, {
      miles: run.miles,
      startedAt: start,
      awaitWatch: false,
      source: "watch",
    });
    return {
      id: placeholder.id,
      op: (cur) => fillPlaceholder(cur, run),
      first,
      kind: "filled",
    };
  }
  const twin = findTwin(existing, date, run.miles, start);
  if (twin)
    return fillTwin(twin.data, run)
      ? {
          id: twin.id,
          op: (cur) => fillTwin(cur, run),
          first: twin,
          kind: "twin",
        }
      : null;
  const id = `hae-${date}-${hhmm(start)}`;
  if (existing.some((r) => r.id === id)) return null;
  const row = {
    date,
    miles: run.miles,
    timeSec: run.timeSec,
    avgHR: run.avgHR,
    maxHR: run.maxHR,
    elevFt: run.elevFt,
    startedAt: start,
    long,
    notes: "",
    source: "watch",
  };
  existing.push({
    coll: "runs",
    id,
    data: { date, miles: run.miles, startedAt: start, source: "watch" },
  });
  return { id, op: (cur) => (cur ? null : row), first: null, kind: "added" }; // never overwrite a row that appeared meanwhile
}

// The import key: the x-hae-key header first (request URLs are logged, headers are not), then the old ?k= query
// parameter, kept working until every Health Auto Export automation sends the header.
export function importKey(url: URL, headers: Headers): string {
  return headers.get("x-hae-key") || url.searchParams.get("k") || "";
}

// Compares two strings in time that does not depend on where they first differ. An empty key never matches.
export function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a),
    y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0 && a.length > 0;
}

// settings/import after one payload: merged into the stored stamp, never replaced. Each kind keeps its own
// last-arrival time (lastSleepAt, lastWorkoutAt, lastRhrAt, lastHrvAt), set only when that kind arrived with at
// least one reading, so the coach can tell a metrics-only sync from one that brought sleep or a workout, and the last
// sleep trace survives. Health Auto Export sends every selected metric on each sync, often with data: [] when nothing
// new came in: such a metric is listed in shape.metrics but stamps nothing (or the coach would skip a needed backfill).
export type StampIn = {
  now: string;
  runsAdded: number;
  runsUpdated: number;
  days: number;
  metrics: Rec[]; // the payload's metric records as sent ({name, data[]})
  workouts: number;
  sleepShape: Rec | null;
  sleepSeen: Rec[];
};
export function stampImport(prev: Rec | null, s: StampIn): Rec {
  const names = s.metrics.map((m) => String(m.name));
  const has = (n: string) =>
    s.metrics.some(
      (m) => m.name === n && Array.isArray(m.data) && m.data.length > 0,
    );
  return {
    ...(prev || {}),
    lastAt: s.now,
    source: "hae",
    runsAdded: s.runsAdded,
    runsUpdated: s.runsUpdated,
    days: s.days,
    ...(s.sleepShape
      ? { sleepShape: s.sleepShape, sleepSeen: s.sleepSeen, lastSleepAt: s.now }
      : {}),
    ...(s.workouts > 0 ? { lastWorkoutAt: s.now } : {}),
    ...(has("resting_heart_rate") ? { lastRhrAt: s.now } : {}),
    ...(has("heart_rate_variability") ? { lastHrvAt: s.now } : {}),
    shape: { metrics: names, workouts: s.workouts },
  };
}
