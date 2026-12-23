// Healthspan: direct watch import.
// Health Auto Export posts its JSON (same shape as the weekly export files) to
//   POST /functions/v1/hae   with the header  x-hae-key: <import key>
// (?k=<import key> still works for automations set up before the header; request URLs land in the logs, so the
// header is the way to send it.)
// and this function writes daily metrics and runs into public.docs the same way the
// nightly coach used to from Drive. Add ?dry=1 to see what would be written without writing.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { applySoccer, bestEffort, collectDaily, type Eqable, importFailed, importKey, onlyIfVersion, compose, fillPlaceholder, fillTwin, mergeDaily, safeEqual, stampImport, type WatchRun } from "./daily.ts";

type Row = { coll: string; id: string; data: Record<string, unknown>; version?: number };

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const localDate = (s: string) => String(s || "").slice(0, 10);
const hhmm = (s: string) => String(s || "").slice(11, 16).replace(":", "") || "0000";
const r1 = (n: number) => Math.round(n * 10) / 10;
const toMiles = (qty: number, units: string) => (/km/i.test(units) ? qty / 1.609344 : /^m$|meter/i.test(units) ? qty / 1609.344 : qty);
const toFeet = (qty: number, units: string) => (/^m$|meter/i.test(units) ? qty * 3.28084 : qty);
const num = (v: unknown): number | null => {
  if (v == null) return null;
  if (typeof v === "object" && v && "qty" in (v as Record<string, unknown>)) return num((v as Record<string, unknown>).qty);
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const unitsOf = (v: unknown, fallback: string) =>
  v && typeof v === "object" && "units" in (v as Record<string, unknown>) ? String((v as Record<string, unknown>).units) : fallback;

// Daily metrics, sleep and HRV: see daily.ts and sleep.ts (pure, tested in *_test.ts).

// The one account (sign-ups are locked to it). Read once per function instance, not on every POST.
let owner0: string | null = null;
async function ownerId(): Promise<string> {
  if (owner0) return owner0;
  const { data, error } = await sb.auth.admin.listUsers({ perPage: 10 });
  if (error) throw error;
  const users = (data.users || []).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  if (!users.length) throw new Error("no owner");
  owner0 = users[0].id;
  return owner0;
}

async function fetchRows(coll: string, ids?: string[]): Promise<Row[]> {
  let q = sb.from("docs").select("coll,id,data,version").eq("coll", coll);
  if (ids && ids.length) q = q.in("id", ids);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []) as Row[];
}

type Op = (cur: Record<string, unknown> | null) => Record<string, unknown> | null;
// Write one document without losing a change made meanwhile (the app, the coach or another payload): read it,
// apply op, then update only if its version is still the one read (the docs_touch trigger bumps version on every
// update). A new row is inserted with on-conflict-do-nothing. On a clash, read again and redo op, up to 4 tries.
async function writeDoc(owner: string, coll: string, id: string, op: Op, first?: Row | null): Promise<"written" | "same"> {
  let have: Row | null | undefined = first;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (have === undefined || attempt > 0) have = (await fetchRows(coll, [id]))[0] || null;
    const next = op(have ? have.data : null);
    if (!next) return "same";
    if (have) {
      // docs.version is NOT NULL today; a row without one is still written (unchecked) rather than clashing forever
      const base = sb.from("docs").update({ data: next }).eq("coll", coll).eq("id", id);
      const q = onlyIfVersion(base as unknown as Eqable, have.version) as unknown as typeof base;
      const { data, error } = await q.select("id");
      if (error) throw error;
      if (data && data.length) return "written";
    } else {
      const { data, error } = await sb.from("docs").upsert([{ owner, coll, id, data: next }], { onConflict: "coll,id", ignoreDuplicates: true }).select("id");
      if (error) throw error;
      if (data && data.length) return "written";
    }
  }
  throw new Error(`${coll}/${id}: changed by someone else on every try`);
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  const url = new URL(req.url);
  const key = importKey(url, req.headers);
  const { data: expected, error: kerr } = await sb.rpc("fp_secret", { n: "hae_key" });
  if (kerr || !expected || !safeEqual(key, String(expected))) return json({ ok: false, error: "bad key" }, 401);
  const dry = url.searchParams.get("dry") === "1";

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ ok: false, error: "body must be JSON" }, 400);
  }
  const data = (payload.data || payload) as Record<string, unknown>;
  const metrics = (data.metrics || []) as Array<Record<string, unknown>>;
  const workouts = (data.workouts || []) as Array<Record<string, unknown>>;

  // ---- daily metrics: one op per day (sleep, HRV, steps, latest RHR and VO2 max, fill-only weight)
  const got = collectDaily(metrics);
  const dailyOps: Record<string, Op[]> = {};
  for (const [d, day] of Object.entries(got.days)) (dailyOps[d] ||= []).push((cur) => mergeDaily(cur, d, day));

  // ---- workouts: runs, plus extra soccer notes
  const runs = workouts.filter((w) => /run/i.test(String(w.name || "")));
  const soccer = workouts.filter((w) => /soccer|football/i.test(String(w.name || "")));
  const runDates = [...new Set(runs.map((w) => localDate(String(w.start || ""))))];
  const existingRuns = runDates.length ? (await fetchRows("runs")).filter((r) => runDates.includes(String(r.data.date || ""))) : [];
  const planRows = runDates.length || soccer.length ? await fetchRows("plan", [...runDates, ...soccer.map((w) => localDate(String(w.start || "")))]) : [];
  const runOps: Array<{ id: string; op: Op; first: Row | null }> = [];
  let runsAdded = 0, runsUpdated = 0;
  for (const w of runs) {
    const start = String(w.start || "");
    const date = localDate(start);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const dur = num(w.duration);
    const hr = (w.heartRate || {}) as Record<string, unknown>;
    const elevRaw = (w.elevation as Record<string, unknown> | undefined)?.ascent ?? w.elevationUp ?? w.elevationAscended;
    const run: WatchRun = {
      date, start,
      miles: r1(toMiles(num(w.distance) ?? 0, unitsOf(w.distance, "mi"))),
      timeSec: dur == null ? null : Math.round(dur > 36000 ? dur / 1000 : dur),
      avgHR: num(hr.avg) ?? num(w.avgHeartRate) ?? num(w.averageHeartRate),
      maxHR: num(hr.max) ?? num(w.maxHeartRate),
      elevFt: elevRaw == null ? null : Math.round(toFeet(num(elevRaw) ?? 0, unitsOf(elevRaw, "m"))),
    };
    const plan = planRows.find((p) => p.id === date);
    const planRun = (plan?.data as Record<string, unknown> | undefined)?.run as Record<string, unknown> | undefined;
    const startMin = Number(start.slice(11, 13)) * 60 + Number(start.slice(14, 16));
    // a run he marked done by hand ("ran it, fill in from my watch"): take the watch numbers wholesale
    const placeholder = existingRuns.find((r) => String(r.data.date) === date && r.data.awaitWatch === true);
    if (placeholder) {
      runOps.push({ id: placeholder.id, op: (cur) => fillPlaceholder(cur, run), first: { ...placeholder, data: { ...placeholder.data } } }); // a copy: the line below must not hide the wait from the first write
      Object.assign(placeholder.data, { miles: run.miles, startedAt: start, awaitWatch: false }); // a second run that day is matched against the real numbers
      runsUpdated++;
      continue;
    }
    const twin = existingRuns.find((r) => {
      const rd = r.data;
      if (String(rd.date) !== date) return false;
      if (Math.abs(Number(rd.miles || 0) - run.miles) > 0.3) return false;
      const rs = String(rd.startedAt || rd.start || "");
      if (!rs) return true; // a hand-logged run with no clock time on the same day and distance is the same run
      const rm = Number(rs.slice(11, 13)) * 60 + Number(rs.slice(14, 16));
      return Math.abs(rm - startMin) <= 30;
    });
    if (twin) {
      if (fillTwin(twin.data, run)) { runOps.push({ id: twin.id, op: (cur) => fillTwin(cur, run), first: twin }); runsUpdated++; }
      continue;
    }
    const id = `hae-${date}-${hhmm(start)}`;
    if (existingRuns.some((r) => r.id === id)) continue;
    const row = { date, miles: run.miles, timeSec: run.timeSec, avgHR: run.avgHR, maxHR: run.maxHR, elevFt: run.elevFt, startedAt: start, long: !!(planRun && planRun.long), notes: "", source: "watch" };
    runOps.push({ id, op: (cur) => (cur ? null : row), first: null }); // never overwrite a row that appeared meanwhile
    existingRuns.push({ coll: "runs", id, data: { date, miles: run.miles, startedAt: start } });
    runsAdded++;
  }
  for (const w of soccer) {
    const date = localDate(String(w.start || ""));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const plan = planRows.find((p) => p.id === date);
    const planned = !!(plan && (plan.data as Record<string, unknown>).soccer);
    (dailyOps[date] ||= []).push((cur) => applySoccer(cur, date, planned));
  }

  const dayIds = Object.keys(dailyOps);
  const summary = {
    ok: true, dry, days: dayIds.length, runsAdded, runsUpdated,
    metricsSeen: metrics.map((m) => m.name), workoutsSeen: workouts.length,
  };
  if (dry) {
    const existing = dayIds.length ? await fetchRows("daily", dayIds) : [];
    const dailyWrites = dayIds.map((d) => ({ id: d, data: compose(d, dailyOps[d])(existing.find((r) => r.id === d)?.data || null) })).filter((x) => x.data);
    const runWrites = runOps.map((r) => ({ id: r.id, data: r.op(r.first ? r.first.data : null) })).filter((x) => x.data);
    return json({ ...summary, dailyWrites, runWrites });
  }

  const owner = await ownerId();
  try {
    const existing = dayIds.length ? await fetchRows("daily", dayIds) : [];
    let days = 0;
    for (const d of dayIds) if ((await writeDoc(owner, "daily", d, compose(d, dailyOps[d]), existing.find((r) => r.id === d) || null)) === "written") days++;
    summary.days = days;
    for (const r of runOps) await writeDoc(owner, "runs", r.id, r.op, r.first);
  } catch (e) {
    return json(importFailed(e), 500);
  }
  // settings/import: merged, never replaced, so the last sleep trace survives a metrics-only sync. The data is
  // already written: a failed stamp is logged and the summary still returned (stamped: false).
  const now = new Date().toISOString();
  const stamped = await bestEffort("settings/import stamp failed:", () => writeDoc(owner, "settings", "import", (prev) => stampImport(prev, {
    now, runsAdded, runsUpdated, days: summary.days, metrics: metrics.map((m) => String(m.name)), workouts: workouts.length,
    sleepShape: got.sleepShape, sleepSeen: got.sleepSeen,
  })));
  return json({ ...summary, stamped });
});
