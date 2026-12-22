// Sleep and HRV helpers for the hae watch import. Pure functions (no network, no Deno APIs) so sleep_test.ts
// can run them directly with `deno test supabase/functions/hae/`.
//
// A night's sleep is the time asleep: Core + Deep + REM (or plain "Asleep" when the watch gives no stages).
// Awake and In Bed time never count. Health Auto Export can send a night three ways, and one night can arrive
// over several payloads, so every piece keeps its window on the daily row (sleepSeg: [{s, e, h}]):
//   1. one summary per night (totalSleep, core, deep, rem, sleepStart, sleepEnd)
//   2. raw stage samples (value "Core" / "Deep" / "REM" / "Awake" / "In Bed", startDate, endDate)
//   3. a summary with no window (only a date), kept as a plain number per night
// Pieces from different payloads are combined by choosing the set of non-overlapping windows with the most
// sleep: two pieces that overlap are the same sleep sent twice (a sync that saw only part of the night, then
// a later one that saw all of it), so the fuller one wins; pieces that do not overlap are added up.

export type Rec = Record<string, unknown>;
export type Seg = { s: string; e: string; h: number };

export const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
export const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  if (typeof v === "object" && "qty" in (v as Rec)) return num((v as Rec).qty);
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
// HAE writes "2026-12-15 05:25:00 -0500"; Date.parse wants "2026-12-15T05:25:00-05:00"
export const parseTs = (v: unknown): number | null => {
  const s = String(v || "").trim();
  if (!s) return null;
  const t = Date.parse(
    s.replace(" ", "T").replace(/ ?([+-]\d{2})(\d{2})$/, "$1:$2"),
  );
  return Number.isFinite(t) ? t : null;
};
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
const localHour = (s: string) =>
  Number(String(s).slice(11, 13)) + Number(String(s).slice(14, 16)) / 60;
const toHours = (v: number, units: string) =>
  /min/i.test(units) ? v / 60 : /^s$|sec/i.test(units) ? v / 3600 : v;

// A night belongs to the local date it ends on; a stretch that ends in the evening (6 PM or later) belongs to
// the next morning's night.
export function nightOf(end: string): string | null {
  const d = String(end || "").slice(0, 10);
  if (!isDay(d)) return null;
  if (localHour(end) < 18) return d;
  const n = new Date(d + "T12:00:00Z");
  n.setUTCDate(n.getUTCDate() + 1);
  return n.toISOString().slice(0, 10);
}
// A daytime nap (starts and ends between 10 AM and 8 PM, under 4 hours) is not last night's sleep.
export function isNap(s: string, e: string, h: number): boolean {
  if (String(s).slice(0, 10) !== String(e).slice(0, 10)) return false;
  return localHour(s) >= 10 && localHour(e) <= 20 && h < 4;
}

// Hours asleep in one summary item: the asleep stages added up; totalSleep when the stages are missing.
export function summaryHours(i: Rec, units: string): number | null {
  const pos = (x: number | null) => (x != null && x > 0 ? x : 0);
  const stages =
    pos(num(i.core)) + pos(num(i.deep)) + pos(num(i.rem)) + pos(num(i.asleep));
  const v = stages > 0 ? stages : pos(num(i.totalSleep)) || pos(num(i.qty));
  return v > 0 ? toHours(v, units) : null;
}

// "Core", "Deep", "REM", "Asleep", "AsleepUnspecified", "HKCategoryValueSleepAnalysisAsleepCore"; not "Awake" or "In Bed"
const STAGE_ASLEEP = /asleep|^core$|^deep$|^rem$/i;
export const isSummary = (i: Rec) =>
  i.totalSleep != null ||
  i.core != null ||
  i.deep != null ||
  i.rem != null ||
  i.sleepStart != null ||
  i.inBedStart != null;
const stageOf = (i: Rec) =>
  String(i.value ?? i.stage ?? "").replace(/\s+/g, "");

export type NightPieces = {
  segs: Record<string, Seg[]>; // night -> windows sent in this payload
  loose: Record<string, number>; // night -> hours from summaries with no window
  naps: number; // pieces left out as daytime naps
};

// Raw asleep samples: overlapping samples (watch and phone both recording) are counted once, and samples less
// than an hour apart are one block of sleep, so a night becomes one or a few windows, not hundreds.
function blocksFromSamples(iv: Array<[number, number, string, string]>): Seg[] {
  iv.sort((a, b) => a[0] - b[0]);
  const out: Seg[] = [];
  let cur: {
    a: number;
    b: number;
    s: string;
    e: string;
    ms: number;
    covered: number;
  } | null = null;
  for (const [a, b, s, e] of iv) {
    if (cur && a <= cur.b + 3600000) {
      const from = Math.max(a, cur.covered);
      if (b > from) cur.ms += b - from;
      cur.covered = Math.max(cur.covered, b);
      if (b > cur.b) {
        cur.b = b;
        cur.e = e;
      }
    } else {
      if (cur) out.push({ s: cur.s, e: cur.e, h: r2(cur.ms / 3600000) });
      cur = { a, b, s, e, ms: b - a, covered: b };
    }
  }
  if (cur) out.push({ s: cur.s, e: cur.e, h: r2(cur.ms / 3600000) });
  return out;
}

export function collectSleep(items: Rec[], units: string): NightPieces {
  const segs: Record<string, Seg[]> = {},
    loose: Record<string, number> = {};
  let naps = 0;
  const raw: Record<string, Array<[number, number, string, string]>> = {};
  const put = (night: string, x: Seg) => {
    if (isNap(x.s, x.e, x.h)) {
      naps++;
      return;
    }
    (segs[night] ||= []).push(x);
  };
  for (const i of items) {
    if (!i || typeof i !== "object") continue;
    if (isSummary(i)) {
      const h = summaryHours(i, units);
      if (h == null) continue;
      const s = String(i.sleepStart || i.inBedStart || ""),
        e = String(i.sleepEnd || i.inBedEnd || "");
      if (
        parseTs(s) != null &&
        parseTs(e) != null &&
        parseTs(e)! > parseTs(s)!
      ) {
        const night = nightOf(e);
        if (night) put(night, { s, e, h: r2(h) });
      } else {
        const d = String(i.date || "").slice(0, 10);
        if (isDay(d)) loose[d] = Math.max(loose[d] || 0, r2(h));
      }
      continue;
    }
    // a raw stage sample
    if (!STAGE_ASLEEP.test(stageOf(i))) continue; // Awake and In Bed are not sleep
    const s = String(i.startDate ?? i.start ?? ""),
      e = String(i.endDate ?? i.end ?? "");
    const a = parseTs(s),
      b = parseTs(e);
    if (a != null && b != null && b > a) {
      const night = nightOf(e);
      if (night) (raw[night] ||= []).push([a, b, s, e]);
      continue;
    }
    const q = num(i.qty),
      d = nightOf(String(i.date || ""));
    if (q != null && q > 0 && d) loose[d] = (loose[d] || 0) + toHours(q, units); // no window: add the pieces up
  }
  for (const [night, iv] of Object.entries(raw))
    for (const x of blocksFromSamples(iv)) put(night, x);
  return { segs, loose, naps };
}

// Pick the non-overlapping windows with the most sleep (weighted interval scheduling). Windows that overlap by
// five minutes or less still count as separate pieces, since a sync boundary can repeat a sample's edge.
const SLACK = 5 * 60000;
export function mergeSegs(prev: unknown, add: Seg[]): Seg[] {
  const seen = new Set<string>();
  const all = [...(Array.isArray(prev) ? (prev as Seg[]) : []), ...add]
    .filter(
      (x) =>
        x &&
        x.s &&
        x.e &&
        Number(x.h) > 0 &&
        parseTs(x.s) != null &&
        parseTs(x.e) != null &&
        parseTs(x.e)! > parseTs(x.s)!,
    )
    .map((x) => ({
      s: String(x.s),
      e: String(x.e),
      h: Number(x.h),
      a: parseTs(x.s)!,
      b: parseTs(x.e)!,
    }))
    .filter((x) => {
      const k = `${x.a}|${x.b}|${x.h}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((p, q) => p.b - q.b || p.a - q.a);
  const n = all.length;
  const best: number[] = new Array(n + 1).fill(0);
  const take: boolean[] = new Array(n).fill(false);
  const prevOk: number[] = all.map((x, i) => {
    let j = i - 1;
    while (j >= 0 && all[j].b - SLACK > x.a) j--;
    return j;
  });
  for (let i = 0; i < n; i++) {
    const withIt = all[i].h + best[prevOk[i] + 1],
      without = best[i];
    // on a tie, keep the piece being looked at (same sleep either way)
    if (withIt >= without) {
      best[i + 1] = withIt;
      take[i] = true;
    } else best[i + 1] = without;
  }
  const out: Seg[] = [];
  for (let i = n - 1; i >= 0;) {
    if (take[i]) {
      out.push({ s: all[i].s, e: all[i].e, h: all[i].h });
      i = prevOk[i];
    } else i--;
  }
  return out.sort((p, q) => p.s.localeCompare(q.s));
}
export const segHours = (segs: Seg[]) => r1(segs.reduce((a, x) => a + x.h, 0));

// What a daily row's sleep becomes. Returns the fields to set, or null when nothing changes.
// The total only ever goes up: a later, fuller sync wins; a partial one never shrinks a night already stored
// (the coach or the owner may have filled it from the full export).
export function mergeSleep(
  cur: Rec,
  segs: Seg[] | undefined,
  loose: number | undefined,
): Rec | null {
  const out: Rec = {};
  let total = Number(cur.sleep || 0);
  if (segs && segs.length) {
    const merged = mergeSegs(cur.sleepSeg, segs);
    if (JSON.stringify(merged) !== JSON.stringify(cur.sleepSeg || []))
      out.sleepSeg = merged;
    const t = segHours(merged);
    if (t > total) {
      total = t;
      out.sleep = t;
    }
  }
  if (loose != null && r1(loose) > total) out.sleep = r1(loose);
  return Object.keys(out).length ? out : null;
}

// ---------- HRV: the direct sync sends single HRV readings (one every few hours), not a daily average.
// Keep each reading on the row keyed by its timestamp (hrvS), so a later payload adds to the day instead of the
// first reading sticking, and the day's HRV is their mean. A summary item (date at midnight) is one reading
// for the whole day; a later summary for the same day replaces it.
export function mergeHrv(cur: Rec, add: Record<string, number>): Rec | null {
  const had =
    cur.hrvS && typeof cur.hrvS === "object"
      ? (cur.hrvS as Record<string, number>)
      : null;
  // an HRV typed in by hand (or filled by the coach) before readings were kept: leave it alone
  if (!had && cur.hrv != null && cur.hrv !== "") return null;
  const all: Record<string, number> = { ...(had || {}), ...add };
  const vals = Object.values(all).filter((v) => Number.isFinite(v) && v > 0);
  if (!vals.length) return null;
  const hrv = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  if (had && JSON.stringify(all) === JSON.stringify(had) && cur.hrv === hrv)
    return null;
  return { hrvS: all, hrv };
}
