// iOS launch images for the home-screen app: the plain app background, one PNG per iPhone screen.
// The H fades in afterwards in the app, so the launch image never has to line up with it. Run from the repo root:
//   node src/tools/make_splash.js
// Writes splash/<w>x<h>.png and prints the <link> tags port.py embeds (it reads SPLASH below).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "../..");
const SPLASH = require("./splash_sizes.json");
const html = fs.readFileSync(path.join(ROOT, "src/coach/flying-pig.html"), "utf8");
const bg = html.match(/--bg:(#[0-9A-Fa-f]{6})/)[1];
const bgLight = html.match(/prefers-color-scheme:light\)\{\s*:root\{\s*--bg:(#[0-9A-Fa-f]{6})/)[1];
(async () => {
  const b = await chromium.launch();
  // Dark set in splash/, light set in splash/light/ (port.py links each with a prefers-color-scheme media query)
  for (const [dir, colour] of [["splash", bg], ["splash/light", bgLight]]) {
    fs.mkdirSync(path.join(ROOT, dir), { recursive: true });
    for (const [w, h, dpr] of SPLASH) {
      const pg = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
      await pg.setContent(`<body style="margin:0;background:${colour};display:flex;align-items:center;justify-content:center;height:100vh"></body>`);
      await pg.screenshot({ path: path.join(ROOT, dir, `${w * dpr}x${h * dpr}.png`) });
      await pg.close();
    }
  }
  await b.close();
  console.log("wrote", SPLASH.length * 2, "launch images");
})();
