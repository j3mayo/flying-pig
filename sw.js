/* Offline shell. Pages ask the network first (bypassing the browser cache) so updates show on the next open,
   but fall back to the stored shell after 2.5 s so a weak gym signal never holds the launch. */
const C = "fp-shell-2026.12.23.1233";
const SB = "vendor/supabase-js-2.45.4.js";
const SHELL = ["./", SB, "apple-touch-icon.png", "icon-192.png", "manifest.webmanifest"];
const NAV_WAIT = 2500;
self.addEventListener("install", e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL.map(u => new Request(u, {cache:"reload"}))))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: "Healthspan", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Healthspan", { body: d.body || "", icon: "icon-192.png", badge: "icon-192.png", tag: d.tag || "healthspan", data: { url: d.url || "./" } }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const target = new URL(e.notification.data && e.notification.data.url || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => { const w = list.find(c => c.url.startsWith(self.registration.scope)); if (w) { w.navigate(target); return w.focus(); } return self.clients.openWindow(target); }));
});
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET") return;
  const u = new URL(r.url), nav = r.mode === "navigate", same = u.origin === location.origin;
  if (!(nav || same)) return;
  const key = nav ? "./" : r;
  /* The vendored library never changes under one file name: serve it from the cache when it is there. */
  if (u.pathname.includes("/vendor/")) { e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(C).then(c => c.put(r, cp)); } return res; }))); return; }
  const net = fetch(r.url, {cache:"no-store", credentials:"same-origin"}).then(res => { if (res.ok) { const cp = res.clone(); return caches.open(C).then(c => c.put(key, cp)).then(() => res, () => res); } return res; });
  e.waitUntil(net.catch(() => {}));
  if (!nav) { e.respondWith(net.catch(() => caches.match(key).then(c => c || Response.error()))); return; }
  /* Navigation: whichever comes first of the network and (after NAV_WAIT) the stored shell; a failed network uses the shell at once. */
  e.respondWith(new Promise(resolve => {
    let done = false; const fin = v => { if (!done && v) { done = true; resolve(v); } };
    const t = setTimeout(() => caches.match("./").then(fin), NAV_WAIT);
    net.then(res => { clearTimeout(t); fin(res); }, () => { clearTimeout(t); caches.match("./").then(c => fin(c || Response.error())); });
  }));
});
