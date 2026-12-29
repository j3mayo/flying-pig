// Downloads every CDN library in LIBS (src/pwa/platform.js) and checks its sha384 against the integrity value the
// app ships, so a version bump with a wrong hash fails here instead of breaking photo and PDF reading on the phone.
// Needs the network; CI runs it weekly and on demand (not in build.sh, which stays offline).
// Usage: node src/tools/check_sri.js
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const src = fs.readFileSync(path.join(__dirname, "../pwa/platform.js"), "utf8");
const libs = [...src.matchAll(/src:"(https:[^"]+)", integrity:"(sha384-[^"]+)"/g)].map((m) => ({ url: m[1], want: m[2] }));
(async () => {
  if (libs.length < 2) { console.log(`SRI: expected at least 2 libraries in LIBS, found ${libs.length}`); process.exit(1); }
  let bad = 0;
  for (const { url, want } of libs) {
    const r = await fetch(url);
    const got = "sha384-" + crypto.createHash("sha384").update(Buffer.from(await r.arrayBuffer())).digest("base64");
    const cors = r.headers.get("access-control-allow-origin");
    const okay = r.ok && got === want && cors === "*";
    if (!okay) bad++;
    console.log(`${okay ? "PASS" : "FAIL"} ${url} status=${r.status} cors=${cors} ${got === want ? "hash matches" : "hash " + got}`);
  }
  console.log(bad ? "SRI CHECK FAILED" : "SRI CHECK PASS");
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log("SRI CHECK FAILED: " + e.message); process.exit(1); });
