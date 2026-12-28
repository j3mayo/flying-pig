// Navigation helpers for the suites and the crawler (vv2.js, vv3.js, numcheck.js, src/tools/crawl.js).
// The shell: four tabs (today, run, lift, pt) and a + button in the bottom bar; Plan and Coach are pages pushed from
// Today's header (#planBtn, #coachBtn) with Back (#backBtn); Settings is the gear in Today's header (#setBtn).
// The names the suites used before the shell still work in go(): plan, coach, and progress (now the Health and trends page);
// coachmore is Coach's Updates and goals page.
const W = (ms) => new Promise((r) => setTimeout(r, ms));
// A page slide leaves a picture of the old screen (.wrap.ghost) until it ends: wait for it to go.
const settled = (pg) =>
  pg
    .waitForSelector(".wrap.ghost", { state: "detached", timeout: 3000 })
    .catch(() => {});
const state = (pg) =>
  pg.evaluate(() => ({
    pages: window.FPG ? FPG.pages() : [],
    tab: document.body.dataset.tab || "today",
  }));
// Back until no page is open (each tap is one page).
async function home(pg) {
  for (let i = 0; i < 4 && (await state(pg)).pages.length; i++) {
    await pg.tap("#backBtn");
    await settled(pg);
  }
}
// Show a tab or a page, from wherever the app is. Like the old tab tap, going to a screen that is already showing
// returns it to its top (and Today to today).
async function go(pg, name) {
  // Pushed pages that have no header button: "health" (Health and trends, where the old Progress content lives; the old
  // name "progress" lands there too), "runs" (Run history) and "day" (today as a full day page, the cards and week strip).
  if (["progress", "health", "runs", "day"].includes(name)) {
    const want = name === "progress" ? "health" : name,
      st = await state(pg);
    // "day" always starts again from Today, so it shows today (a day page left on another day does not count).
    if (want !== "day" && st.pages[st.pages.length - 1] === want) {
      await pg.evaluate(() => window.scrollTo(0, 0));
      return;
    }
    await home(pg);
    if (want === "day") {
      if ((await state(pg)).tab !== "today")
        await pg.tap('.tab[data-tab="today"]');
      await pg.evaluate(() => {
        const b = document.createElement("button");
        b.dataset.act = "dayopen";
        document.getElementById("view").appendChild(b);
        b.click();
        b.remove();
      });
    } else {
      await pg.tap('.tab[data-tab="run"]');
      await pg.tap(
        want === "health" ? '#view [data-act="tohealth"]' : '#view [data-act="allruns"]',
      );
    }
    await settled(pg);
    return;
  }
  // "coachmore": Coach's Updates and goals page (updates, goals, milestones), one row away from the chat.
  if (name === "coachmore") {
    const st = await state(pg);
    if (st.pages[st.pages.length - 1] === "coachmore") {
      await pg.evaluate(() => window.scrollTo(0, 0));
      return;
    }
    await go(pg, "coach");
    await pg.tap('#view [data-act="coachmore"]');
    await settled(pg);
    return;
  }
  const t = name;
  if (t === "plan" || t === "coach") {
    const st = await state(pg);
    if (st.pages[st.pages.length - 1] === t) {
      await pg.evaluate(() => window.scrollTo(0, 0));
      return;
    }
    await home(pg);
    if ((await state(pg)).tab !== "today")
      await pg.tap('.tab[data-tab="today"]');
    await pg.tap(t === "plan" ? "#planBtn" : "#coachBtn");
    await settled(pg);
    return;
  }
  await home(pg);
  await pg.tap(`.tab[data-tab="${t}"]`);
  if ((await pg.evaluate(() => window.scrollY)) > 0)
    await pg.tap(`.tab[data-tab="${t}"]`);
}
const openSettings = async (pg) => {
  await go(pg, "today");
  await pg.tap("#setBtn");
};
// Tap guards. A person who taps a control that has been on screen for half a second never meets them; the suites tap
// faster. So every tap and click first waits out the guards for its target (FPG.left in the app). rawTap and rawClick
// skip the wait: the checks of the guards themselves use them. Patches Playwright's Page and ElementHandle once.
async function patchTaps(browser) {
  const c = await browser.newContext(),
    p = await c.newPage();
  await p.setContent("<body><i>x</i></body>");
  const PP = Object.getPrototypeOf(p),
    EP = Object.getPrototypeOf(await p.$("i"));
  if (!PP.rawTap) {
    const wait = async (h) => {
      try {
        const ms = await h.evaluate((e) => (window.FPG ? FPG.left(e) : 0));
        if (ms > 0) await W(ms + 30);
      } catch (_) {
        /* the element went away: the tap itself reports it */
      }
    };
    for (const k of ["tap", "click"]) {
      const p0 = PP[k],
        e0 = EP[k];
      PP["raw" + k[0].toUpperCase() + k.slice(1)] = p0;
      PP[k] = async function (sel, o) {
        try {
          const h = await this.waitForSelector(sel, {
            state: "attached",
            timeout: 1500,
          });
          if (h) {
            await h.scrollIntoViewIfNeeded({ timeout: 1000 }).catch(() => {});
            await wait(h);
          }
        } catch (_) {
          /* not there yet: the tap waits for it and reports it */
        }
        return p0.call(this, sel, o);
      };
      EP[k] = async function (o) {
        await this.scrollIntoViewIfNeeded({ timeout: 1000 }).catch(() => {});
        await wait(this);
        return e0.call(this, o);
      };
    }
  }
  await c.close();
}
module.exports = { go, home, settled, openSettings, patchTaps, state };
