// deno test supabase/functions/hae/
// Synthetic payloads shaped like Health Auto Export's (made-up numbers, no real data).
import { assertEquals } from "jsr:@std/assert@1";
import { applySoccer, bestEffort, collectDaily, compose, errText, type Eqable, fillPlaceholder, findTwin, importFailed, isTwin, importKey, matchRun, mergeDaily, onlyIfVersion, safeEqual, stampImport } from "./daily.ts";

const metric = (name: string, units: string, data: unknown[]) => ({ name, units, data });

Deno.test("S1: resting HR takes the day's latest watch reading and keeps updating it", () => {
  const p1 = collectDaily([metric("resting_heart_rate", "count/min", [{ qty: 58, date: "2026-01-05 06:00:00 -0500" }])]);
  let row = mergeDaily(null, "2026-01-05", p1.days["2026-01-05"])!;
  assertEquals([row.rhr, row.rhrSrc], [58, "hae"]);
  const p2 = collectDaily([metric("resting_heart_rate", "count/min", [
    { qty: 61, date: "2026-01-05 09:00:00 -0500" },
    { qty: 63, date: "2026-01-05 20:00:00 -0500" },
  ])]);
  row = mergeDaily(row, "2026-01-05", p2.days["2026-01-05"])!;
  assertEquals(row.rhr, 63);
});

Deno.test("S1: a resting HR typed in (rhrSrc cleared) is kept", () => {
  const p = collectDaily([metric("resting_heart_rate", "count/min", [{ qty: 66, date: "2026-01-05 00:00:00 -0500" }])]);
  assertEquals(mergeDaily({ date: "2026-01-05", rhr: 55, rhrSrc: null }, "2026-01-05", p.days["2026-01-05"]), null);
  assertEquals(mergeDaily({ date: "2026-01-05", rhr: 55 }, "2026-01-05", p.days["2026-01-05"]), null); // older rows: no Src, left alone
});

Deno.test("S1: VO2 max follows the same rule", () => {
  const p = collectDaily([metric("vo2_max", "ml/(kg·min)", [{ qty: 55.12, date: "2026-01-05 00:00:00 -0500" }])]);
  const row = mergeDaily({ date: "2026-01-05", vo2: 54.8, vo2Src: "hae" }, "2026-01-05", p.days["2026-01-05"])!;
  assertEquals([row.vo2, row.vo2Src], [55.1, "hae"]);
});

Deno.test("steps add up per payload and keep the largest total; weight fills only an empty field", () => {
  const p = collectDaily([
    metric("step_count", "count", [{ qty: 4000, date: "2026-01-05 08:00:00 -0500" }, { qty: 2500, date: "2026-01-05 12:00:00 -0500" }]),
    metric("weight_body_mass", "kg", [{ qty: 80, date: "2026-01-05 06:00:00 -0500" }]),
  ]);
  const row = mergeDaily({ date: "2026-01-05", steps: 3000, weight: 181 }, "2026-01-05", p.days["2026-01-05"])!;
  assertEquals([row.steps, row.weight], [6500, 181]);
  assertEquals(mergeDaily(row, "2026-01-05", p.days["2026-01-05"]), null);
});

Deno.test("HRV readings average per day; other fields on the row are kept", () => {
  const p = collectDaily([metric("heart_rate_variability", "ms", [
    { qty: 120, date: "2026-01-05 02:00:00 -0500" }, { qty: 40, date: "2026-01-05 07:00:00 -0500" },
  ])]);
  const row = mergeDaily({ date: "2026-01-05", pt: { a: 1 }, energy: 4 }, "2026-01-05", p.days["2026-01-05"])!;
  assertEquals([row.hrv, row.energy, (row.pt as Record<string, number>).a], [80, 4, 1]);
});

Deno.test("a re-read row is merged again (what a version clash retry does)", () => {
  const p = collectDaily([metric("sleep_analysis", "hr", [{
    date: "2026-01-05 00:00:00 -0500", sleepStart: "2026-01-04 22:00:00 -0500", sleepEnd: "2026-01-05 05:30:00 -0500",
    core: 5, deep: 1, rem: 1.2, awake: 0.2, totalSleep: 7.2,
  }])]);
  const op = compose("2026-01-05", [(c) => mergeDaily(c, "2026-01-05", p.days["2026-01-05"]), (c) => applySoccer(c, "2026-01-05", true)]);
  const first = op({ date: "2026-01-05" })!;
  const meanwhile = { date: "2026-01-05", energy: 2, note: "tired" }; // the app saved a check-in in between
  const retry = op(meanwhile)!;
  assertEquals([first.sleep, retry.sleep, retry.energy, retry.soccer, retry.note], [7.2, 7.2, 2, true, "tired"]);
});

Deno.test("a run marked 'fill from my watch' takes the watch numbers once", () => {
  const run = { date: "2026-12-23", start: "2026-12-23T07:00:00-05:00", miles: 3.1, timeSec: 1800, avgHR: 140, maxHR: 160, elevFt: 40 };
  const placeholder = { id: "r1", data: { date: "2026-12-23", awaitWatch: true, miles: 3 } as Record<string, unknown> };
  // index.ts hands writeDoc a copy, then marks its own list as filled
  const first = { ...placeholder, data: { ...placeholder.data } };
  Object.assign(placeholder.data, { miles: run.miles, awaitWatch: false });
  const out = fillPlaceholder(first.data, run);
  assertEquals(out?.miles, 3.1);
  assertEquals(out?.awaitWatch, false);
  assertEquals(out?.source, "watch");
  assertEquals(fillPlaceholder(out, run), null);
});

Deno.test("S1: a re-sent older payload does not roll resting HR or VO2 max back", () => {
  const late = collectDaily([
    metric("resting_heart_rate", "count/min", [{ qty: 63, date: "2026-01-05 20:00:00 -0500" }]),
    metric("vo2_max", "ml/(kg·min)", [{ qty: 55.4, date: "2026-01-05 20:00:00 -0500" }]),
  ]);
  const row = mergeDaily({ date: "2026-01-05" }, "2026-01-05", late.days["2026-01-05"])!;
  assertEquals([row.rhr, row.vo2], [63, 55.4]);
  const early = collectDaily([
    metric("resting_heart_rate", "count/min", [{ qty: 58, date: "2026-01-05 06:00:00 -0500" }]),
    metric("vo2_max", "ml/(kg·min)", [{ qty: 54.9, date: "2026-01-05 06:00:00 -0500" }]),
  ]);
  assertEquals(mergeDaily(row, "2026-01-05", early.days["2026-01-05"]), null);
  // a reading at the same time or later still replaces it
  const later = collectDaily([metric("resting_heart_rate", "count/min", [{ qty: 60, date: "2026-01-05 21:00:00 -0500" }])]);
  assertEquals(mergeDaily(row, "2026-01-05", later.days["2026-01-05"])!.rhr, 60);
});

Deno.test("the import stamp is best effort: a failed write is logged and reported, never thrown", async () => {
  const err = console.error;
  const logged: unknown[] = [];
  console.error = (...a: unknown[]) => logged.push(a);
  try {
    assertEquals(await bestEffort("stamp:", () => Promise.reject(new Error("db down"))), false);
    assertEquals(await bestEffort("stamp:", () => Promise.resolve("written")), true);
  } finally {
    console.error = err;
  }
  assertEquals(logged.length, 1);
});

Deno.test("writeDoc's version check is skipped for a row with no version, used otherwise", () => {
  const calls: Array<[string, unknown]> = [];
  const q: Eqable = { eq(c, v) { calls.push([c, v]); return q; } };
  onlyIfVersion(q, null);
  onlyIfVersion(q, undefined);
  assertEquals(calls, []);
  onlyIfVersion(q, 3);
  assertEquals(calls, [["version", 3]]);
});

Deno.test("errors are logged as text, supabase error objects included", () => {
  assertEquals(errText(new Error("boom")), "boom");
  assertEquals(errText({ message: "permission denied", code: "42501" }), "permission denied");
  assertEquals(errText({ code: "XX000" }), '{"code":"XX000"}');
});

Deno.test("a resting HR or VO2 reading with an unreadable time sets no time and never beats a timed one", () => {
  const bad = collectDaily([
    metric("resting_heart_rate", "count/min", [{ qty: 70, date: "2026-01-05 sometime" }]),
    metric("vo2_max", "ml/(kg·min)", [{ qty: 40, date: "2026-01-05 sometime" }]),
  ]);
  const row = mergeDaily({ date: "2026-01-05" }, "2026-01-05", bad.days["2026-01-05"])!;
  assertEquals([row.rhr, "rhrAt" in row, row.vo2, "vo2At" in row], [70, false, 40, false]);
  const timed = collectDaily([metric("resting_heart_rate", "count/min", [{ qty: 58, date: "2026-01-05 06:00:00 -0500" }])]);
  const row2 = mergeDaily(row, "2026-01-05", timed.days["2026-01-05"])!;
  assertEquals(row2.rhr, 58);
  assertEquals(mergeDaily(row2, "2026-01-05", bad.days["2026-01-05"]), null);
  // within one payload, a timed reading wins over an untimed one in either order
  const mixed = collectDaily([metric("resting_heart_rate", "count/min", [
    { qty: 61, date: "2026-01-05 07:00:00 -0500" }, { qty: 99, date: "2026-01-05 later" },
  ])]);
  assertEquals(mixed.days["2026-01-05"].latest.rhr.v, 61);
});

Deno.test("a failed import answers with a generic error and logs the details server-side only", () => {
  const err = console.error;
  const logged: unknown[][] = [];
  console.error = (...a: unknown[]) => logged.push(a);
  try {
    const body = importFailed({ message: 'relation "docs" violates policy', code: "42501" });
    assertEquals(body, { ok: false, error: "import failed" });
  } finally {
    console.error = err;
  }
  assertEquals(logged.length, 1);
  assertEquals(String(logged[0][1]).includes("violates policy"), true);
});

Deno.test("the import key comes from the x-hae-key header first, then the old ?k= parameter", () => {
  const h = (o: Record<string, string>) => new Headers(o);
  assertEquals(importKey(new URL("https://x/hae"), h({ "x-hae-key": "hk" })), "hk");
  assertEquals(importKey(new URL("https://x/hae?k=qk"), h({ "x-hae-key": "hk" })), "hk");
  assertEquals(importKey(new URL("https://x/hae?k=qk"), h({})), "qk");
  assertEquals(importKey(new URL("https://x/hae"), h({})), "");
});

Deno.test("key compare: equal only when the same and not empty", () => {
  assertEquals(safeEqual("abc", "abc"), true);
  assertEquals(safeEqual("abc", "abd"), false);
  assertEquals(safeEqual("abc", "abcd"), false);
  assertEquals(safeEqual("", ""), false);
});

Deno.test("the import stamp keeps each kind's last arrival and the last sleep trace across a metrics-only sync", () => {
  const base = { runsAdded: 0, runsUpdated: 0, days: 1, sleepSeen: [] };
  const m = (...names: string[]) => names.map((n) => metric(n, "x", [{ qty: 1, date: "2026-01-05 06:00:00 -0500" }]));
  const first = stampImport(null, { ...base, now: "T1", metrics: m("sleep_analysis", "resting_heart_rate"), workouts: 2, sleepShape: { n: 1 }, sleepSeen: [{ a: 1 }] });
  assertEquals([first.lastSleepAt, first.lastWorkoutAt, first.lastRhrAt, first.lastHrvAt], ["T1", "T1", "T1", undefined]);
  const second = stampImport({ ...first, coachNote: "kept" }, { ...base, now: "T2", metrics: m("heart_rate_variability"), workouts: 0, sleepShape: null });
  assertEquals(second.lastAt, "T2");
  assertEquals([second.lastSleepAt, second.lastWorkoutAt, second.lastRhrAt, second.lastHrvAt], ["T1", "T1", "T1", "T2"]);
  assertEquals(second.sleepShape, { n: 1 });
  assertEquals(second.sleepSeen, [{ a: 1 }]);
  assertEquals(second.coachNote, "kept");
  assertEquals(second.shape, { metrics: ["heart_rate_variability"], workouts: 0 });
});

Deno.test("a metric sent with no readings (data: []) is listed in the shape but does not refresh its stamp", () => {
  const base = { runsAdded: 0, runsUpdated: 0, days: 0, sleepSeen: [], workouts: 0, sleepShape: null };
  const prev = { lastAt: "T1", lastRhrAt: "T1", lastHrvAt: "T1" };
  const s = stampImport(prev, {
    ...base, now: "T2",
    metrics: [metric("resting_heart_rate", "count/min", []), metric("heart_rate_variability", "ms", [{ qty: 40, date: "2026-01-05 06:00:00 -0500" }]), { name: "step_count" }],
  });
  assertEquals([s.lastAt, s.lastRhrAt, s.lastHrvAt], ["T2", "T1", "T2"]);
  assertEquals(s.shape, { metrics: ["resting_heart_rate", "heart_rate_variability", "step_count"], workouts: 0 });
});

// The import as index.ts runs it (matchRun): each workout is matched against the rows so far, and a new row joins them.
function importRuns(existing: { id: string; data: Record<string, unknown> }[], runs: { start: string; miles: number }[]) {
  const rows = existing.map((r) => ({ ...r, data: { ...r.data } }));
  for (const w of runs) {
    const run = { date: w.start.slice(0, 10), start: w.start, miles: w.miles, timeSec: 1200, avgHR: 140, maxHR: 150, elevFt: null };
    matchRun(rows, run, false);
  }
  return rows;
}

Deno.test("twins: a filled 'ran it' placeholder is a watch run, so a split run's treadmill segment is still its own row", () => {
  const ph = [{ id: "2026-03-01-ph", data: { date: "2026-03-01", miles: 4, awaitWatch: true, source: "manual" } }];
  const rows = importRuns(ph, [{ start: "2026-03-01 07:00:00 -0500", miles: 2.0 }, { start: "2026-03-01 07:25:00 -0500", miles: 1.9 }]);
  assertEquals(rows.length, 2);
  assertEquals(rows[0].data.source, "watch");
  assertEquals(rows[0].data.awaitWatch, false);
  assertEquals(rows[1].id, "hae-2026-03-01-0725");
});

Deno.test("matchRun: the placeholder's first write still sees the wait; a twin with nothing new writes nothing", () => {
  const rows: { id: string; data: Record<string, unknown> }[] = [{ id: "p", data: { date: "2026-03-01", miles: 4, awaitWatch: true } }];
  const run = { date: "2026-03-01", start: "2026-03-01 07:00:00 -0500", miles: 4.1, timeSec: 2400, avgHR: 140, maxHR: 150, elevFt: 30 };
  const m = matchRun(rows, run, true)!;
  assertEquals(m.kind, "filled");
  assertEquals(m.op(m.first!.data)?.source, "watch");
  assertEquals(m.op(m.first!.data)?.miles, 4.1);
  const again = matchRun(rows, run, true)!; // the same workout re-sent: a twin of the filled row, never a new row
  assertEquals([again.kind, again.id, again.op(m.op(m.first!.data))], ["twin", "p", null]);
  const added = matchRun([], run, true)!;
  assertEquals([added.kind, added.op(null)?.long, added.op({ x: 1 })], ["added", true, null]);
});

Deno.test("twins: a split long run's road and treadmill segments of similar length both become rows", () => {
  const rows = importRuns([], [{ start: "2026-03-01 07:00:00 -0500", miles: 2.0 }, { start: "2026-03-01 07:25:00 -0500", miles: 1.9 }]);
  assertEquals(rows.map((r) => r.id), ["hae-2026-03-01-0700", "hae-2026-03-01-0725"]);
});

Deno.test("twins: the treadmill segment arriving in a later payload is still its own row", () => {
  const first = importRuns([], [{ start: "2026-03-01 07:00:00 -0500", miles: 2.0 }]);
  const rows = importRuns(first, [{ start: "2026-03-01 07:25:00 -0500", miles: 1.9 }]);
  assertEquals(rows.length, 2);
});

Deno.test("twins: the same payload sent twice makes one row (starts within 2 minutes)", () => {
  const p = [{ start: "2026-03-01 07:00:00 -0500", miles: 2.0 }];
  assertEquals(importRuns(importRuns([], p), p).length, 1);
  assertEquals(importRuns(importRuns([], p), [{ start: "2026-03-01 07:02:00 -0500", miles: 2.01 }]).length, 1);
  assertEquals(importRuns(importRuns([], p), [{ start: "2026-03-01 07:03:00 -0500", miles: 2.0 }]).length, 2);
});

Deno.test("twins: a hand entry keeps the 0.3 mi and 30 minute rule", () => {
  const hand = (data: Record<string, unknown>) => [{ id: "2026-03-01-ab12", data: { date: "2026-03-01", source: "manual", ...data } }];
  const w = [{ start: "2026-03-01 07:20:00 -0500", miles: 2.1 }];
  assertEquals(importRuns(hand({ miles: 2.0 }), w).length, 1); // no clock time: same day and distance
  assertEquals(importRuns(hand({ miles: 2.0, startedAt: "2026-03-01 07:00:00 -0500" }), w).length, 1);
  assertEquals(importRuns(hand({ miles: 2.0, startedAt: "2026-03-01 06:40:00 -0500" }), w).length, 2); // 40 minutes apart
  assertEquals(importRuns(hand({ miles: 2.5 }), w).length, 2); // 0.4 mi apart
  assertEquals(isTwin({ date: "2026-03-02", miles: 2.1, source: "watch", startedAt: "2026-03-02 07:20:00 -0500" }, "2026-03-01", 2.1, w[0].start), false);
});
