# Build src/pwa/app.html from the UI (src/coach/flying-pig.html) and the data layer (platform.js).
# Everything the app runs is in those two files; this only adds the <head> tags, the supabase-js and platform.js
# scripts, the version stamp and the service worker registration, then stamps sw.js and the manifest.
import re, sys, pathlib, datetime
VERSION = datetime.datetime.now(datetime.timezone.utc).strftime("%Y.%m.%d.%H%M")
D = pathlib.Path(__file__).parent
src = (D.parent/"coach/flying-pig.html").read_text()
plat = (D/"platform.js").read_text()
ICON = "apple-touch-icon.png"
# supabase-js is served from this site (vendor/) so the service worker can keep it for launches with no signal
SUPABASE_JS = "vendor/supabase-js-2.45.4.js"
# The page colour drives the status bar, the task switcher and the manifest, so they always match the app
_bg = re.search(r"--bg:(#[0-9A-Fa-f]{6})", src)
if not _bg: sys.exit("no --bg colour in flying-pig.html")
BG = _bg.group(1)
# Light appearance: the page colour inside the prefers-color-scheme:light block
_bgl = re.search(r"prefers-color-scheme:light\)\{\s*:root\{\s*--bg:(#[0-9A-Fa-f]{6})", src)
if not _bgl: sys.exit("no light --bg colour in flying-pig.html")
BG_LIGHT = _bgl.group(1)

def rep(old, new, count=1):
    global src
    n = src.count(old)
    if n != count: sys.exit(f"expected {count} of {old[:70]!r}, found {n}")
    src = src.replace(old, new)

head = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Healthspan">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="{BG}">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="{BG_LIGHT}">
<meta name="format-detection" content="telephone=no">
<link rel="apple-touch-icon" href="{ICON}">
<link rel="icon" type="image/png" href="icon-192.png">
<link rel="manifest" href="manifest.webmanifest">
'''
# iOS launch images (first frame of the launch animation); regenerate with src/tools/make_splash.js
import json
for w, h, r in json.loads((D.parent/"tools/splash_sizes.json").read_text()):
    for scheme, d in (("dark", ""), ("light", "light/")):
        head += f'<link rel="apple-touch-startup-image" media="screen and (device-width: {w}px) and (device-height: {h}px) and (-webkit-device-pixel-ratio: {r}) and (orientation: portrait) and (prefers-color-scheme: {scheme})" href="splash/{d}{w*r}x{h*r}.png">\n'
src = head + src

rep('</style>', '</style>\n</head><body>')

# load supabase-js + platform layer before the app script
rep('<input type="file" id="fileIn" accept="image/*,application/pdf" multiple hidden>\n',
    '<input type="file" id="fileIn" accept="image/*,application/pdf" multiple hidden>\n'
    f'<script src="{SUPABASE_JS}"></script>\n'
    f'<script>window.FP_ICON={ICON!r};\n{plat}</script>\n')

src += '\n<script>window.FP_VERSION="'+VERSION+'";</script>\n<script>if("serviceWorker" in navigator && (location.protocol==="https:" || location.hostname==="localhost")){ const hadCtrl=!!navigator.serviceWorker.controller; navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}).then(r=>{ r.update().catch(()=>{}); document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="visible") r.update().catch(()=>{}); }); }).catch(()=>{}); /* A new version reloads the page, but never on the first install (nothing changed) and never under an open sheet or a box being typed in. */ let fpRel=false; navigator.serviceWorker.addEventListener("controllerchange",()=>{ if(fpRel||!hadCtrl) return; const a=document.activeElement; if(document.getElementById("dlg").open||(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return; fpRel=true; location.reload(); }); }</script>\n</body></html>\n'
(D/"app.html").write_text(src)

# stamp the service worker cache name so every build invalidates the old shell
sw = D.parent.parent/"sw.js"
sw_src = sw.read_text()
sw_new, n = re.subn(r'const C = "fp-shell-[^"]*";', f'const C = "fp-shell-{VERSION}";', sw_src)
if n != 1: sys.exit("sw.js: cache name constant not found")
sw_new, n = re.subn(r'const SB = "[^"]*";', f'const SB = "{SUPABASE_JS}";', sw_new)
if n != 1: sys.exit("sw.js: supabase-js constant not found")
sw.write_text(sw_new)

# manifest colours follow the page colour
man_p = D.parent.parent/"manifest.webmanifest"
man = json.loads(man_p.read_text())
man.update({"id": "./", "background_color": BG, "theme_color": BG})
man_p.write_text(json.dumps(man, separators=(",", ":")))
print("ok", len(src), "sw", VERSION)
