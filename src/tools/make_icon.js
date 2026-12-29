// App icons from the launch mark: the H in --tx (the label colour) with the pulse in run sky, on the dark page colour, so the icon
// matches the app's palette. Run from the repo root after changing the mark or the tokens:
//   node src/tools/make_icon.js
// Writes apple-touch-icon.png (180), icon-192.png and icon-512.png. iOS rounds the corners itself, so the art is full bleed.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "../..");
const html = fs.readFileSync(path.join(ROOT, "src/coach/flying-pig.html"), "utf8");
const tok = (k) => html.match(new RegExp(`--${k}:(#[0-9A-Fa-f]{6})`))[1];
const mark = html.match(/<div class="spl"[^>]*>(<svg[\s\S]*?<\/svg>)/)[1]
  .replace(/currentColor/g, tok("tx"))
  .replace(/var\(--run\)/g, tok("run"))
  .replace(/ class="pl"/, "");
(async () => {
  const b = await chromium.launch();
  for (const [file, size] of [["apple-touch-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512]]) {
    const pg = await b.newPage({ viewport: { width: size, height: size } });
    await pg.setContent(`<body style="margin:0;background:${tok("bg")};width:${size}px;height:${size}px;display:grid;place-items:center">${mark.replace("<svg ", `<svg width="${size * 0.86}" height="${size * 0.86}" `)}</body>`);
    await pg.screenshot({ path: path.join(ROOT, file) });
    await pg.close();
  }
  await b.close();
  console.log("wrote 3 icons");
})();
