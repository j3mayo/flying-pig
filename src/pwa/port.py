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
rep('<meta name="claude:viewport-fit-sides" content="cover">\n', '')
src = head + src

css = '''
.auth{position:fixed;inset:0;z-index:50;background:var(--bg);display:flex;align-items:center;justify-content:center;padding:24px 16px calc(24px + env(safe-area-inset-bottom,0px))}
.auth-in{width:100%;max-width:400px}
.auth-ic{display:block;width:84px;height:84px;border-radius:19px;margin:0 auto 14px;box-shadow:0 4px 16px rgba(0,0,0,.18)}
.auth input{width:100%;border:0;background:transparent;font:inherit;color:var(--label);padding:2px 0;outline:none}
.auth input::placeholder{color:var(--label-2)}
.auth .btn-big{margin-top:14px}
.auth .btn-big:disabled{opacity:.6}
.auth-h{font:700 30px/1.2 var(--font);margin:0;text-align:center}
.auth-sub{text-align:center;padding:4px 0 18px}
.auth-msg{min-height:20px;color:var(--label-2);font-size:13px;padding:8px 16px 0;text-align:center}
'''
rep('</style>', css + '</style>\n</head><body>')

# load supabase-js + platform layer before the app script
rep('<input type="file" id="fileIn" accept="image/*,application/pdf" multiple hidden>\n',
    '<input type="file" id="fileIn" accept="image/*,application/pdf" multiple hidden>\n'
    f'<script src="{SUPABASE_JS}"></script>\n'
    f'<script>window.FP_ICON={ICON!r};\n{plat}</script>\n')

# attachment URLs
src = src.replace('/_blob/${esc(f.id)}', '${esc(FP.blobSrc(f.id))}')
src = src.replace('/_blob/${esc(a.id)}', '${esc(FP.blobSrc(a.id))}')
assert '/_blob/' not in src

# text extraction during attach; wait for it on send
rep('      entry.id=r.id; entry.uploading=false;\n',
    '      entry.id=r.id; entry.uploading=false;\n      entry.ocr=FP.extractText(blob, isPdf).then(t=>{ entry.text=t; }).finally(()=>{ entry.ocr=null; });\n')
rep('''  const id=Date.now().toString(36);
  /* A failed save''',
'''  const reading=reqDraft.files.filter(f=>f.ocr).map(f=>f.ocr);
  if(reading.length){ toast("Reading your attachment…"); await Promise.race([Promise.all(reading), new Promise(r=>setTimeout(r,45000))]); }
  const id=Date.now().toString(36);
  /* A failed save''')
rep('attachments:reqDraft.files.map(f=>({id:f.id, name:f.name, type:f.type}))',
    'attachments:reqDraft.files.map(f=>({id:f.id, name:f.name, type:f.type, text:f.text||""}))')

# sign out row on You
rep('''<div class="t">Add a check-in for another day</div></div>${CHEV}</button></div></div>`;''',
    '''<div class="t">Add a check-in for another day</div></div>${CHEV}</button></div></div>
  <div class="sec"><div class="group"><button class="row" type="button" data-act="signout"><div class="main"><div class="t" style="color:var(--bad-ink);font-weight:600">Sign out</div></div></button></div><div class="foot" style="text-align:center;padding-top:10px">Healthspan · version ${esc(window.FP_VERSION||"")}</div></div>`;''')
rep('liftsheet:()=>liftSheet(a.dataset.day, a.dataset.view==="1", a.dataset.d),', 'signout:()=>FP.signOut(), liftsheet:()=>liftSheet(a.dataset.day, a.dataset.view==="1", a.dataset.d),')

# boot
rep('''  const c=window.claude; db = c&&c.use ? await c.use("db") : null; if(c&&c.use) c.use("assets").then(a=>{ assets=a; }).catch(()=>{});
  if(!db){ $("#view").innerHTML='<h1 class="large">Today</h1><div class="group"><div class="empty">Your plan can\\'t be reached in this view. Open it from your artifacts while signed in to Claude.</div></div>'; return; }''',
'''  if(!FP.ready){ $("#view").innerHTML='<h1 class="large">Today</h1><div class="group"><div class="empty">Couldn\\'t load. Check your connection and reopen the app.</div></div>'; return; }
  /* Draw from the copy on this phone at once. Only ask the network about the sign-in when no user is saved here
     (with an expired token and no signal that check can take 50 s). The sign-in screen shows only when nobody is
     signed in on this phone, or when the server says the sign-in has ended (SIGNED_OUT). */
  let uid = FP.storedUser();
  if(!uid){ const sess = await FP.session(); if(!sess){ FP.showAuth(()=>location.reload()); return; } uid = sess.user.id; }
  db = FP.makeDb(uid); assets = FP.makeAssets(uid); FP.onUrl = queue;
  FP.onSignedOut = () => { if(!document.querySelector(".auth")) FP.showAuth(()=>location.reload()); };''')
rep('''  db.doc("settings/goalSuggestions").onSnapshot(d=>{ S.goalSug=d.exists?d.data():null; queue(); },()=>{});
})();''', '''  db.doc("settings/goalSuggestions").onSnapshot(d=>{ S.goalSug=d.exists?d.data():null; queue(); },()=>{});
  db.doc("settings/ptDaily").onSnapshot(d=>{ S.ptDaily=d.exists?d.data():null; queue(); },()=>{});
  db.start();
})();''')

src = src.replace('</body>', '').replace('<div class="foot" style="padding-top:14px">Status compares', '<div class="foot" style="padding-top:14px">Status compares') 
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
