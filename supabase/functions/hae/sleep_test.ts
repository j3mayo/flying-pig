// deno test supabase/functions/hae/
// Synthetic payloads shaped like Health Auto Export's (made-up numbers, no real data).
import { assertEquals } from "jsr:@std/assert@1";
import {
  collectSleep,
  hrvKey,
  mergeHrv,
  mergeSegs,
  mergeSleep,
  nightOf,
  segHours,
  summaryHours,
} from "./sleep.ts";

const night = (
  start: string,
  end: string,
  core: number,
  deep: number,
  rem: number,
  awake = 0.2,
) => ({
  date: end.slice(0, 10) + " 00:00:00 -0500",
  sleepStart: start,
  sleepEnd: end,
  inBedStart: start,
  inBedEnd: end,
  core,
  deep,
  rem,
  awake,
  asleep: 0,
  inBed: 0,
  totalSleep: core + deep + rem,
  source: "Watch",
});
const stage = (value: string, s: string, e: string) => ({
  value,
  startDate: s,
  endDate: e,
  source: "Watch",
});

Deno.test("a summary counts the asleep stages, never awake or in bed", () => {
  const i = {
    ...night(
      "2026-01-04 22:00:00 -0500",
      "2026-01-05 05:30:00 -0500",
      5,
      1,
      1.2,
      0.3,
    ),
    inBed: 7.5,
  };
  assertEquals(summaryHours(i, "hr"), 7.2);
  assertEquals(
    summaryHours(
      { totalSleep: 0, core: 0, deep: 0, rem: 0, asleep: 6.5 },
      "hr",
    ),
    6.5,
  ); // no stages: plain asleep
  assertEquals(summaryHours({ totalSleep: 420 }, "min"), 7);
});

Deno.test("a night ending in the evening belongs to the next morning", () => {
  assertEquals(nightOf("2026-01-04 23:40:00 -0500"), "2026-01-05");
  assertEquals(nightOf("2026-01-05 05:30:00 -0500"), "2026-01-05");
  assertEquals(nightOf("2026-12-31 22:00:00 -0500"), "2027-01-01");
});

Deno.test(
  "a partial sync, then the full night: the full night wins, not the sum",
  () => {
    // first payload saw only the samples after a sync anchor (the truncated summary the app stored before)
    const p1 = collectSleep(
      [
        night(
          "2026-01-04 23:30:00 -0500",
          "2026-01-05 05:30:00 -0500",
          4.2,
          0.6,
          1.1,
        ),
      ],
      "hr",
    );
    let row: Record<string, unknown> = { date: "2026-01-05" };
    Object.assign(
      row,
      mergeSleep(row, p1.segs["2026-01-05"], p1.loose["2026-01-05"]),
    );
    assertEquals(row.sleep, 5.9);
    // a later payload re-sends the whole night
    const p2 = collectSleep(
      [
        night(
          "2026-01-04 22:00:00 -0500",
          "2026-01-05 05:30:00 -0500",
          5.4,
          0.6,
          1.2,
        ),
      ],
      "hr",
    );
    Object.assign(
      row,
      mergeSleep(row, p2.segs["2026-01-05"], p2.loose["2026-01-05"]),
    );
    assertEquals(row.sleep, 7.2);
    assertEquals((row.sleepSeg as unknown[]).length, 1);
    // the partial one arriving again later changes nothing
    assertEquals(mergeSleep(row, p1.segs["2026-01-05"], undefined), null);
  },
);

Deno.test(
  "a night split across two payloads with no overlap is added up",
  () => {
    const a = collectSleep(
      [
        night(
          "2026-01-04 22:10:00 -0500",
          "2026-01-05 01:40:00 -0500",
          2.6,
          0.4,
          0.4,
        ),
      ],
      "hr",
    );
    const b = collectSleep(
      [
        night(
          "2026-01-05 01:40:00 -0500",
          "2026-01-05 05:40:00 -0500",
          2.6,
          0.2,
          1.0,
        ),
      ],
      "hr",
    );
    let row: Record<string, unknown> = { date: "2026-01-05" };
    Object.assign(row, mergeSleep(row, a.segs["2026-01-05"], undefined));
    Object.assign(row, mergeSleep(row, b.segs["2026-01-05"], undefined));
    assertEquals(row.sleep, 7.2);
    // a summary that overlaps both halves only partly (and is smaller) does not double count
    const c = collectSleep(
      [
        night(
          "2026-01-04 23:00:00 -0500",
          "2026-01-05 03:00:00 -0500",
          3,
          0.4,
          0.4,
        ),
      ],
      "hr",
    );
    Object.assign(row, mergeSleep(row, c.segs["2026-01-05"], undefined) || {});
    assertEquals(row.sleep, 7.2);
  },
);

Deno.test(
  "raw stage samples: asleep stages add up, awake and in-bed do not, overlaps count once",
  () => {
    const items = [
      stage("In Bed", "2026-01-04 21:50:00 -0500", "2026-01-05 05:40:00 -0500"),
      stage("Core", "2026-01-04 22:00:00 -0500", "2026-01-05 00:00:00 -0500"),
      stage("Deep", "2026-01-05 00:00:00 -0500", "2026-01-05 01:00:00 -0500"),
      stage("Awake", "2026-01-05 01:00:00 -0500", "2026-01-05 01:15:00 -0500"),
      stage("REM", "2026-01-05 01:15:00 -0500", "2026-01-05 02:45:00 -0500"),
      stage("Core", "2026-01-05 02:45:00 -0500", "2026-01-05 05:30:00 -0500"),
      stage("Asleep", "2026-01-04 22:30:00 -0500", "2026-01-04 23:30:00 -0500"), // the phone, inside the watch's Core
    ];
    const got = collectSleep(items, "hr");
    assertEquals(segHours(got.segs["2026-01-05"]), 7.3); // 2 + 1 + 1.5 + 2.75
    assertEquals(got.segs["2026-01-05"].length, 1); // one block, the short awake gap does not split it
  },
);

Deno.test(
  "raw samples from two payloads (before and after a sync) make the whole night",
  () => {
    const a = collectSleep(
      [stage("Core", "2026-01-04 22:00:00 -0500", "2026-01-05 01:00:00 -0500")],
      "hr",
    );
    const b = collectSleep(
      [stage("Core", "2026-01-05 01:00:00 -0500", "2026-01-05 05:00:00 -0500")],
      "hr",
    );
    let row: Record<string, unknown> = { date: "2026-01-05", sleep: 3 };
    Object.assign(row, mergeSleep(row, a.segs["2026-01-05"], undefined) || {});
    Object.assign(row, mergeSleep(row, b.segs["2026-01-05"], undefined) || {});
    assertEquals(row.sleep, 7);
  },
);

Deno.test("a daytime nap is not last night's sleep", () => {
  const got = collectSleep(
    [
      night(
        "2026-01-04 22:30:00 -0500",
        "2026-01-05 05:30:00 -0500",
        5,
        0.6,
        1,
      ),
      stage("Core", "2026-01-05 14:00:00 -0500", "2026-01-05 14:40:00 -0500"),
    ],
    "hr",
  );
  assertEquals(segHours(got.segs["2026-01-05"]), 6.6);
  assertEquals(got.day["2026-01-05"].length, 1);
  const row = mergeSleep({ date: "2026-01-05" }, got.segs["2026-01-05"], undefined, got.day["2026-01-05"]);
  assertEquals(row && row.sleep, 6.6); // the 14:00 nap is left out
});

Deno.test("a stored night is never shrunk by a partial sync", () => {
  const p = collectSleep(
    [
      night(
        "2026-01-05 03:00:00 -0500",
        "2026-01-05 05:30:00 -0500",
        2,
        0.2,
        0.3,
      ),
    ],
    "hr",
  );
  const out = mergeSleep(
    { date: "2026-01-05", sleep: 7.4 },
    p.segs["2026-01-05"],
    undefined,
  );
  assertEquals(out && out.sleep, undefined);
});

Deno.test("a summary with only a date still counts", () => {
  const got = collectSleep(
    [
      {
        date: "2026-01-05 00:00:00 -0500",
        totalSleep: 7.1,
        core: 5,
        deep: 0.8,
        rem: 1.3,
      },
    ],
    "hr",
  );
  assertEquals(
    mergeSleep({ date: "2026-01-05" }, undefined, got.loose["2026-01-05"]),
    { sleep: 7.1 },
  );
});

Deno.test("overlapping copies of one window keep the bigger value", () => {
  const segs = mergeSegs(
    [
      {
        s: "2026-01-04 23:00:00 -0500",
        e: "2026-01-05 05:00:00 -0500",
        h: 5.5,
      },
    ],
    [
      {
        s: "2026-01-04 23:00:00 -0500",
        e: "2026-01-05 05:00:00 -0500",
        h: 5.8,
      },
    ],
  );
  assertEquals(segs, [
    { s: "2026-01-04 23:00:00 -0500", e: "2026-01-05 05:00:00 -0500", h: 5.8 },
  ]);
});

Deno.test(
  "HRV readings are averaged per day across payloads; a hand-typed HRV is kept",
  () => {
    let row: Record<string, unknown> = { date: "2026-01-05" };
    Object.assign(row, mergeHrv(row, { "2026-01-05 02:10:00 -0500": 120 }));
    assertEquals(row.hrv, 120);
    Object.assign(
      row,
      mergeHrv(row, {
        "2026-01-05 06:10:00 -0500": 40,
        "2026-01-05 13:00:00 -0500": 50,
      }),
    );
    assertEquals(row.hrv, 70);
    assertEquals(mergeHrv(row, { "2026-01-05 06:10:00 -0500": 40 }), null); // the same reading again
    assertEquals(
      mergeHrv(
        { date: "2026-01-05", hrv: 52 },
        { "2026-01-05 02:10:00 -0500": 120 },
      ),
      null,
    );
  },
);

// ---- review fixes (M1, S4, S5)
const seg = (s: string, e: string, h: number) => ({ s: `2026-01-0${s}`, e: `2026-01-0${e}`, h });

Deno.test("M1: raw blocks from two payloads overlapping 40 min make the whole night (~8.0 h)", () => {
  const a = collectSleep([stage("Core", "2026-01-04 23:00:00 -0500", "2026-01-05 03:40:00 -0500")], "hr");
  const b = collectSleep([stage("Core", "2026-01-05 03:00:00 -0500", "2026-01-05 07:00:00 -0500")], "hr");
  const row: Record<string, unknown> = { date: "2026-01-05" };
  Object.assign(row, mergeSleep(row, a.segs["2026-01-05"], undefined));
  Object.assign(row, mergeSleep(row, b.segs["2026-01-05"], undefined));
  assertEquals(row.sleep, 8);
});

Deno.test("M1: summaries 23:00-03:20 (4.1 h) then 03:10-07:00 (3.6 h) give ~7.5 h, not 4.1", () => {
  const out = mergeSegs([seg("4 23:00:00 -0500", "5 03:20:00 -0500", 4.1)], [seg("5 03:10:00 -0500", "5 07:00:00 -0500", 3.6)]);
  assertEquals(segHours(out), 7.5);
  assertEquals(out.length, 2);
  assertEquals(out[1].s, "2026-01-05 03:20:00 -0500"); // the later piece now starts where the earlier ends
});

Deno.test("M1: a window sharing more than half of another is the same sleep twice", () => {
  const out = mergeSegs([seg("4 23:00:00 -0500", "5 05:00:00 -0500", 5.6)], [seg("4 23:30:00 -0500", "5 05:30:00 -0500", 5.8)]);
  assertEquals(segHours(out), 5.8);
});

Deno.test("S4: totalSleep and asleep repeating the stages are not added to them", () => {
  const i = { totalSleep: 7, asleep: 7, core: 4, deep: 1, rem: 2 };
  assertEquals(summaryHours(i, "hr"), 7);
  assertEquals(summaryHours({ core: 9, deep: 1, rem: 1 }, "hr", 8), 8); // never more than its window
  const got = collectSleep([{ ...i, date: "2026-01-05 00:00:00 -0500", sleepStart: "2026-01-04 22:00:00 -0500", sleepEnd: "2026-01-05 05:30:00 -0500" }], "hr");
  assertEquals(segHours(got.segs["2026-01-05"]), 7);
});

Deno.test("S5: back to sleep after waking (10:05-11:45 after 00:30-06:00) keeps the 1.7 h", () => {
  const got = collectSleep([
    stage("Core", "2026-01-05 00:30:00 -0500", "2026-01-05 06:00:00 -0500"),
    stage("Core", "2026-01-05 10:05:00 -0500", "2026-01-05 11:45:00 -0500"),
  ], "hr");
  const row = mergeSleep({ date: "2026-01-05" }, got.segs["2026-01-05"], undefined, got.day["2026-01-05"]);
  assertEquals(row && row.sleep, 7.2); // 5.5 + 1.7
});

Deno.test("a sleep he typed in is never changed by the import", () => {
  const got = collectSleep([night("2026-01-04 22:00:00 -0500", "2026-01-05 05:30:00 -0500", 5.4, 0.6, 1.2)], "hr");
  assertEquals(mergeSleep({ date: "2026-01-05", sleep: 6, sleepSrc: "manual", sleepSeg: null }, got.segs["2026-01-05"], undefined), null);
});

Deno.test("HRV readings are keyed by their parsed time", () => {
  assertEquals(hrvKey("2026-01-05 02:10:00 -0500"), String(Date.parse("2026-01-05T02:10:00-05:00")));
  assertEquals(hrvKey("2026-01-05 02:10:00 -0500"), hrvKey("2026-01-05T07:10:00Z"));
});
