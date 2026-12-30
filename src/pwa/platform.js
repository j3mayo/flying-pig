/* Platform layer: Supabase-backed db/assets with the same API the UI uses, sign-in gate, attachment text extraction. */
window.FP = (function(){
const SB_URL = "https://jpfvrrdxulcawectrozo.supabase.co";
const SB_KEY = "sb_publishable_fcvSMeCg8C95dkbSqm7Xrg_3YyC9dzK";
const sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY, {auth:{persistSession:true, autoRefreshToken:true, storageKey:"fp-auth"}}) : null;
const clone = v => v===undefined ? undefined : JSON.parse(JSON.stringify(v));
/* The server ended the sign-in (refresh token revoked by a password change, a sign-out elsewhere, reuse detection).
   supabase-js can say SIGNED_OUT while it is still starting, before the app has drawn, so listen from here, keep the
   news until the app sets FP.onSignedOut, and stop sending queued changes (they would be refused and lost). */
let ended = false, onOut = null;
function signedOut(){ ended = true; if(onOut){ try{ onOut(); }catch(e){ console.error(e); } } }
if(sb && sb.auth.onAuthStateChange) sb.auth.onAuthStateChange(evt=>{ if(evt==="SIGNED_OUT") signedOut(); });
const ls = { get(k){ try{ return localStorage.getItem(k); }catch(_){ return null; } }, set(k,v){ try{ localStorage.setItem(k,v); }catch(_){} } };

/* Errors a retry can fix (no signal, timeout, expired sign-in, a server or gateway hiccup, rate limit) keep the change on
   the phone in an outbox; hard ones (no permission, a request the server rejects) roll back. */
const authErr = e => !!e && (e.status===401 || e.code==="PGRST301" || /JWT expired/i.test(e.message||""));
function retryable(e){
  if(!e) return false;
  if(e.code==="42501" || e.status===403) return false;
  if(e.name==="AbortError" || e instanceof TypeError || authErr(e)) return true;
  const st = +e.status || 0;
  if(st>=500 || st===408 || st===429) return true;
  if(/fetch|network|timeout|offline|abort/i.test(String(e.message||""))) return true;
  if(st>=400) return false;
  /* No status, or no PostgREST error code: an empty or non-JSON reply from a gateway, not a refusal. */
  return !e.code;
}
/* A failure of the link itself (no signal, timeout, expired sign-in, a captive portal's page that is not JSON, any reply
   with no HTTP status): every row would fail the same way, so a flush stops there. Anything else retryable (a server
   error on this row, a version clash) may be that row's problem: the flush moves on to the next row. */
function transportErr(e){
  if(!e) return false;
  if(e.name==="AbortError" || e instanceof TypeError || e instanceof SyntaxError || authErr(e) || navigator.onLine===false) return true;
  if(/SyntaxError|Unexpected token|not valid JSON/i.test(String(e.message||""))) return true;
  return !(+e.status) && e.name!=="VersionClash" && !e.code;
}
/* Every request gives up after 8 s so a weak signal can't hold a save forever. */
async function timed(q){
  const ac = new AbortController(); let to;
  if(q && typeof q.abortSignal==="function") q = q.abortSignal(ac.signal);
  const late = new Promise((_,rej)=>{ to=setTimeout(()=>{ ac.abort(); const e=new Error("timeout"); e.name="AbortError"; rej(e); }, 8000); });
  try{ const r = await Promise.race([Promise.resolve(q), late]); if(r && r.error){ const e=Object.assign(new Error(r.error.message||"error"), r.error); if(r.status && !e.status) e.status=r.status; throw e; } return r; }
  finally{ clearTimeout(to); }
}

function makeDb(uid){
  const cache = new Map(), subs = [];
  let fromCache = true, started = false, lastSync = +(ls.get("fp-last-sync")||0)||0, loadState = "idle", loadStart = 0;
  const synced = () => { lastSync = Date.now(); ls.set("fp-last-sync", String(lastSync)); };
  try{ const c = JSON.parse(ls.get("fp-cache")||"null"); if(c && c.uid===uid) c.rows.forEach(([k,v])=>cache.set(k,v)); }catch(_){}
  const key = (c,i)=>c+"/"+i;
  function snapColl(coll){ const docs=[]; for(const [k,v] of cache){ const j=k.indexOf("/"); if(k.slice(0,j)===coll) docs.push({id:k.slice(j+1), data:()=>clone(v)}); } return {docs, metadata:{fromCache}}; }
  function snapDoc(coll,id){ const v=cache.get(key(coll,id)); return {id, exists:v!==undefined, data:()=>clone(v), metadata:{fromCache}}; }
  function fire(s){ try{ s.cb(s.id ? snapDoc(s.coll,s.id) : snapColl(s.coll)); }catch(e){ console.error(e); } }
  function emit(coll){ subs.forEach(s=>{ if(s.coll===coll) fire(s); }); }
  let pt; function persist(){ clearTimeout(pt); pt=setTimeout(()=>ls.set("fp-cache", JSON.stringify({uid, rows:[...cache]})), 400); }
  const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);

  /* Outbox: localStorage "fp-outbox", one entry per row {op:"set"|"patch"|"delete", coll, id, data, ts, tries?, lastFailAt?}.
     A retryable failure is never dropped. tries counts server failures of that row (5xx, 408, 429, version clash; never a
     link failure) and is only shown: the Sync sheet lists a row at 3 until it is sent or discarded. It starts over only
     when a set or delete replaces the entry (a merged edit keeps it). A change the server refuses outright goes to "fp-failed" at once. */
  const FAILED = "fp-failed", STUCK_AT = 3;
  const readFailed = () => { try{ const a=JSON.parse(ls.get(FAILED)||"[]"); return Array.isArray(a)?a:[]; }catch(_){ return []; } };
  const addFailed = (k, err) => { const a=readFailed(); a.push({k, at:Date.now(), why:String((err&&(err.message||err.code))||"refused").slice(0,120)}); ls.set(FAILED, JSON.stringify(a.slice(-20))); };
  const OB = "fp-outbox";
  const readOb = () => { try{ return JSON.parse(ls.get(OB)||"{}")||{}; }catch(_){ return {}; } };
  const writeOb = ob => { if(Object.keys(ob).length) ls.set(OB, JSON.stringify(ob)); else { try{ localStorage.removeItem(OB); }catch(_){} } };
  const pendingN = () => Object.keys(readOb()).length;
  const tellSync = () => { try{ window.dispatchEvent(new CustomEvent("fp-sync", {detail:{pending:pendingN(), load:loadState}})); }catch(_){} };
  function enqueue(op, coll, id, data){
    const ob=readOb(), k=key(coll,id), old=ob[k];
    /* A merged edit keeps the entry's tries (a row edited often but always failing still shows as stuck); a set or delete
       replaces the entry and starts again. */
    if(op==="patch" && old && old.op!=="delete") old.data=Object.assign({}, old.data||{}, clone(data));
    else ob[k]={op: op==="patch"&&old&&old.op==="delete" ? "set" : op, coll, id, data:clone(data), ts:Date.now()};
    writeOb(ob); tellSync(); armTimer();
  }
  /* Apply a write to a cache value (used for optimistic updates and to re-apply queued writes after a reload). */
  function applyTo(k, op, data){ if(op==="delete") cache.delete(k); else if(op==="patch") cache.set(k, Object.assign({}, cache.get(k)||{}, clone(data))); else cache.set(k, clone(data)); }

  /* Writes to one row go out one at a time, in the order they were made. */
  const chains = new Map();
  function chain(k, fn){
    const p = (chains.get(k)||Promise.resolve()).catch(()=>{}).then(fn);
    chains.set(k, p); p.catch(()=>{}).then(()=>{ if(chains.get(k)===p) chains.delete(k); });
    return p;
  }
  /* Sends one write. A patch reads the server row first and merges into it, so fields written elsewhere (watch import, coach)
     are kept, then writes only if the row's version is still the one read (the docs_touch trigger bumps it on every update).
     A row that appeared meanwhile, or a version that moved, means someone else wrote: read again and merge again. */
  async function send(op, coll, id, data){
    if(op==="delete"){ await timed(sb.from("docs").delete().match({coll, id})); return undefined; }
    if(op!=="patch"){ await timed(sb.from("docs").upsert({coll, id, data}, {onConflict:"coll,id"})); return data; }
    for(let i=0; i<4; i++){
      const r = await timed(sb.from("docs").select("data,version").eq("coll", coll).eq("id", id).maybeSingle());
      const have = r.data, row = Object.assign({}, (have&&have.data)||{}, data);
      let w;
      if(have && have.version!=null) w = await timed(sb.from("docs").update({data:row}).eq("coll", coll).eq("id", id).eq("version", have.version).select("id"));
      else if(have) w = await timed(sb.from("docs").update({data:row}).eq("coll", coll).eq("id", id).select("id"));
      else w = await timed(sb.from("docs").upsert({coll, id, data:row}, {onConflict:"coll,id", ignoreDuplicates:true}).select("id"));
      if(w && w.data && w.data.length) return row;
    }
    /* No code: retryable, so the change waits in the outbox and is merged again later. */
    const e = new Error("changed elsewhere on every try"); e.name = "VersionClash"; throw e;
  }
  let refreshing = null;
  function refreshAuth(){ if(refreshing || !sb.auth.refreshSession) return; refreshing = sb.auth.refreshSession().then(r=>{ if(r && !r.error) flushOutbox(); }).catch(()=>{}).finally(()=>{ refreshing=null; }); }
  const inflight = new Map();
  /* Rows whose cached value changed after the running load sent its request (a write that landed, a realtime event).
     The load's copy of those rows is older, so the load keeps the cached value for them. */
  let during = null;
  const touch = k => { if(during) during.add(k); };
  function write(op, coll, id, data){
    const k=key(coll,id), prev=cache.get(k);
    applyTo(k, op, data); const mine=cache.get(k), tok={op, data:clone(data)}; inflight.set(k, tok);
    emit(coll); persist();
    return chain(k, async()=>{
      try{
        if(readOb()[k]){ enqueue(op, coll, id, data); flushOutbox(); return {queued:true}; }
        try{
          const row = await send(op, coll, id, data); synced(); touch(k);
          if(op==="patch" && same(cache.get(k), mine) && !same(row, mine)){ cache.set(k, row); emit(coll); persist(); }
          return {saved:true};
        }catch(e){
          if(retryable(e)){ enqueue(op, coll, id, data); if(authErr(e)) refreshAuth(); return {queued:true}; }
          if(same(cache.get(k), mine)){ if(prev===undefined) cache.delete(k); else cache.set(k, prev); emit(coll); persist(); }
          throw e;
        }
      } finally { if(inflight.get(k)===tok) inflight.delete(k); }
    });
  }
  /* Re-sends queued writes in the order they were made. Runs on "online", on return to the app, after the first load, after a token refresh and every 30 s while anything waits. */
  let flushing = null;
  function flushOutbox(){
    if(flushing) return flushing;
    if(ended) return Promise.resolve();
    flushing = (async()=>{
      const list = Object.values(readOb()).sort((a,b)=>a.ts-b.ts); let dropped = false, answered = false, link = false;
      const rowFails = [];
      for(const e of list){
        const k = key(e.coll, e.id);
        const r = await chain(k, async()=>{
          const cur = readOb()[k]; if(!cur) return "ok";
          try{
            const row = await send(cur.op, cur.coll, cur.id, cur.data); touch(k); answered = true;
            const ob = readOb();
            /* Take the merged server row only when no newer change to it is on its way. */
            if(same(ob[k], cur)){ delete ob[k]; writeOb(ob); if(cur.op==="patch" && row && !inflight.has(k)){ cache.set(k, row); emit(cur.coll); persist(); } }
            synced(); return "ok";
          }catch(err){
            if(retryable(err)){
              if(transportErr(err)){ if(authErr(err)) refreshAuth(); link = true; return "stop"; }
              /* A server failure of this row (5xx, 408, 429, version clash): counted for display, never a reason to drop it. */
              rowFails.push(k); const ob = readOb(), x = ob[k]; if(x && x.op===cur.op && x.ts===cur.ts){ x.tries=(x.tries||0)+1; x.lastFailAt=Date.now(); writeOb(ob); } return "next";
            }
            answered = true;
            const ob = readOb(); if(same(ob[k], cur)){ delete ob[k]; writeOb(ob); addFailed(k, err); }
            console.warn("the server refused a queued write", k, err); dropped = true; return "ok";
          }
        }).catch(()=>"stop");
        if(r==="stop") break;
      }
      /* When every row failed (the link or the whole server), the next automatic try waits longer. */
      backoff = (link || (rowFails.length && !answered)) ? Math.min(backoff*2, BACKOFF_MAX) : BACKOFF_MIN;
      tellSync(); armTimer();
      /* A refused write was dropped: read the server rows again so the screen stops showing it. A load already
         running is enough: it reads the outbox only after its rows arrive, so it no longer sees the dropped change. */
      if(dropped) load().catch(()=>{});
    })().finally(()=>{ flushing=null; });
    return flushing;
  }
  /* While anything waits, try again after backoff: 30 s, doubling up to 10 min while every try fails. "online", return to
     the app, a token refresh and every new change still flush at once. */
  const BACKOFF_MIN = 30000, BACKOFF_MAX = 600000; let backoff = BACKOFF_MIN, timer = null;
  function armTimer(){ if(pendingN() && !timer) timer=setTimeout(()=>{ timer=null; if(pendingN()) flushOutbox(); }, backoff); }
  /* Rows the server keeps failing on (STUCK_AT tries or more), for the Sync sheet. */
  const stuck = () => Object.entries(readOb()).filter(([,x])=>(x.tries||0)>=STUCK_AT).map(([k,x])=>({k, coll:x.coll, id:x.id, tries:x.tries, lastFailAt:x.lastFailAt||0}));
  /* Drops a waiting change as it was when Discard was confirmed, in turn with that row's other writes: if the entry was
     edited since, resolves "changed" and keeps it; reads the server's copy first and changes nothing if that read fails
     (resolves false). Otherwise the server row goes back on screen, with any newer change kept on top. */
  const sameEntry = (a,b) => !!a && !!b && a.op===b.op && a.ts===b.ts && same(a.data, b.data);
  function discard(k){ const snap = clone(readOb()[k]); return chain(k, async()=>{
    const x = readOb()[k]; if(!x) return true; if(!sameEntry(x, snap)) return "changed";
    let r; try{ r = await timed(sb.from("docs").select("data").eq("coll", x.coll).eq("id", x.id).maybeSingle()); }catch(_){ return false; }
    const ob = readOb(); if(!sameEntry(ob[k], snap)) return "changed"; delete ob[k]; writeOb(ob); tellSync();
    if(during) during.delete(k);
    if(r.data) cache.set(k, r.data.data); else cache.delete(k);
    keepMine(k); emit(x.coll); persist(); return true;
  }); }

  /* Reads every row. Never waits on the sign-in check (with an expired token and no signal that can take 50 s); each page of rows gives up after 8 s. */
  /* "archive" holds old rows the app never shows (about 3 MB). Leaving it out keeps the phone copy under the
     browser's storage limit, so the next launch draws at once from it, and keeps every load small. */
  const SKIP = "archive";
  let loading = null;
  function load(){ if(loading) return loading; loading = loadAll().finally(()=>{ loading=null; }); return loading; }
  async function loadAll(){
    loadState="loading"; loadStart=Date.now(); tellSync(); during = new Set();
    try{
    let all=[], from=0;
    for(;;){ const {data} = await timed(sb.from("docs").select("coll,id,data").neq("coll", SKIP).range(from, from+999)); all=all.concat(data||[]); if(!data || data.length<1000) break; from+=1000; }
    /* A signed-out read returns no rows with no error: never let that wipe the copy on the phone. */
    if(!all.length && cache.size>20){
      /* Online with no session means the sign-in has ended: show the sign-in screen instead of a stale copy. */
      if(navigator.onLine!==false) session().then(s=>{ if(!s) signedOut(); }).catch(()=>{});
      const e=new Error("empty-result"); e.code="empty-result"; throw e; }
    const keep = new Map(); during.forEach(k=>keep.set(k, cache.get(k)));
    cache.clear(); all.forEach(r=>cache.set(key(r.coll,r.id), r.data));
    keep.forEach((v,k)=>{ if(v===undefined) cache.delete(k); else cache.set(k, v); });
    Object.values(readOb()).sort((a,b)=>a.ts-b.ts).forEach(e=>applyTo(key(e.coll,e.id), e.op, e.data));
    inflight.forEach((f,k)=>applyTo(k, f.op, f.data));
    fromCache=false; synced(); persist(); loadState="ok";
    subs.forEach(fire);
    }catch(e){ loadState="failed"; if(authErr(e)) refreshAuth(); throw e; }
    finally{ during = null; tellSync(); }
  }
  /* A realtime row replaces the cached one, but a change still waiting to be sent (or on its way) stays on top. */
  function keepMine(k){ const q=readOb()[k]; if(q) applyTo(k, q.op, q.data); const f=inflight.get(k); if(f) applyTo(k, f.op, f.data); }
  let joined = false;
  function listen(){
    sb.channel("docs-live").on("postgres_changes", {event:"*", schema:"public", table:"docs"}, p=>{
      if(((p.new&&p.new.coll)||(p.old&&p.old.coll))==="archive") return;
      if(p.eventType==="DELETE"){ const o=p.old||{}; if(o.coll){ const k=key(o.coll,o.id); cache.delete(k); touch(k); keepMine(k); emit(o.coll); } }
      else { const n=p.new, k=key(n.coll,n.id); cache.set(k, n.data); touch(k); keepMine(k); emit(n.coll); }
      persist();
    }).subscribe(status=>{
      /* After a dropped connection the channel joins again: read everything, since changes made in the gap were missed. */
      if(status==="SUBSCRIBED"){ if(joined) load().catch(()=>{}); joined=true; }
    });
  }
  async function start(){
    if(started) return; started=true;
    if(sb.auth.onAuthStateChange) sb.auth.onAuthStateChange(evt=>{
      if(evt==="TOKEN_REFRESHED"){ flushOutbox(); if(loadState==="failed") load().catch(()=>{}); }
    });
    try{ await load(); }catch(e){ subs.forEach(s=>s.err&&s.err(e)); }
    flushOutbox();
    listen();
    document.addEventListener("visibilitychange", ()=>{ if(document.visibilityState==="visible"){ flushOutbox(); load().catch(()=>{}); } });
    window.addEventListener("online", ()=>{ flushOutbox(); load().catch(()=>{}); tellSync(); });
    window.addEventListener("offline", tellSync);
    armTimer();
  }
  window.FP.sync = { pending: pendingN, get lastSync(){ return lastSync; }, get online(){ return navigator.onLine!==false; }, get load(){ return loadState; }, get loadStart(){ return loadStart; }, flush: flushOutbox,
    /* Changes the server refused outright: [{k, at, why}]. clearFailed() once the owner has seen them. */
    failed: readFailed,
    /* Waiting changes the server keeps failing on: [{k, coll, id, tries, lastFailAt}]. discard(k) drops one (resolves false,
       changing nothing, when the server can't be reached); retry() is a flush. get retryIn: the current wait between automatic tries, in ms. */
    stuck, discard, retry: () => flushOutbox(), get retryIn(){ return backoff; }, clearFailed(){ try{ localStorage.removeItem(FAILED); }catch(_){} tellSync(); },
    /* Sync now: send what waits, then read everything again. Resolves true when both worked. */
    async now(){ await flushOutbox(); try{ await load(); }catch(_){ return false; } return !pendingN(); } };
  function ref(coll, id){ return {
    id,
    set: d => write("set", coll, id, d),
    patch: d => write("patch", coll, id, d),
    update: d => write("patch", coll, id, d),
    get: async () => snapDoc(coll, id),
    delete: () => write("delete", coll, id),
    onSnapshot(cb, err){ const s={coll, id, cb, err}; subs.push(s); if(cache.size) fire(s); return ()=>{ const i=subs.indexOf(s); if(i>=0) subs.splice(i,1); }; }
  }; }
  return {
    collection: coll => ({ doc: id => ref(coll, id), onSnapshot(cb, err){ const s={coll, cb, err}; subs.push(s); if(cache.size) fire(s); return ()=>{ const i=subs.indexOf(s); if(i>=0) subs.splice(i,1); }; } }),
    doc: path => { const [c,i] = path.split("/"); return ref(c, i); },
    start
  };
}

function makeAssets(uid){ return {
  async upload(blob, opt){
    if(blob.size > 20*1024*1024) throw {code:"too_large"};
    const type = (opt&&opt.type) || blob.type, ext = type==="application/pdf" ? "pdf" : "jpg";
    const path = uid+"/"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8)+"."+ext;
    const {error} = await sb.storage.from("attachments").upload(path, blob, {contentType:type, upsert:false});
    if(error) throw error;
    return {id:path};
  }
}; }

/* Signed URLs for private attachments. Returns a placeholder until ready, then asks the UI to redraw. */
const urls = {}, pending = {}; let onUrl = null;
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
function blobSrc(id){
  if(!id) return BLANK;
  if(urls[id]) return urls[id];
  if(!pending[id] && sb){ pending[id]=true; sb.storage.from("attachments").createSignedUrl(id, 60*60*24).then(({data})=>{ if(data&&data.signedUrl){ urls[id]=data.signedUrl; onUrl&&onUrl(); } }).finally(()=>{ pending[id]=false; }); }
  return BLANK;
}

/* Text extraction so the nightly review can read PT plans. Runs on the phone. */
/* Both libraries come from public CDNs, pinned to one version and checked against these hashes (Subresource
   Integrity), so a changed file is refused instead of running on a page that holds the sign-in token. The hashes are
   of the npm package files (tesseract.js 5.1.1 dist/tesseract.min.js, pdfjs-dist 3.11.174 build/pdf.min.js). */
const LIBS = {
  tesseract: {src:"https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js", integrity:"sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F"},
  pdf: {src:"https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", integrity:"sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e", worker:"https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"},
};
function loadScript(lib){ return new Promise((res,rej)=>{ const s=document.createElement("script"); s.src=lib.src; s.integrity=lib.integrity; s.crossOrigin="anonymous"; s.onload=res; s.onerror=rej; document.head.appendChild(s); }); }
async function ocr(img){
  if(!window.Tesseract) await loadScript(LIBS.tesseract);
  /* Clean up phone photos first: grayscale, stronger contrast, about 2000 px wide. Much better results on handouts. */
  try{ const bmp = img instanceof HTMLCanvasElement ? img : await createImageBitmap(img); const sc=Math.min(2.5, 2000/Math.max(bmp.width,1));
    const c=document.createElement("canvas"); c.width=Math.round(bmp.width*sc); c.height=Math.round(bmp.height*sc); const x=c.getContext("2d");
    x.filter="grayscale(1) contrast(1.8) brightness(1.08)"; x.drawImage(bmp,0,0,c.width,c.height); img=c; }catch(_){}
  const r = await window.Tesseract.recognize(img, "eng");
  return (r && r.data && r.data.text || "").trim();
}
async function pdfText(file){
  if(!window.pdfjsLib){ await loadScript(LIBS.pdf); window.pdfjsLib.GlobalWorkerOptions.workerSrc=LIBS.pdf.worker; }
  const doc = await window.pdfjsLib.getDocument({data: await file.arrayBuffer()}).promise;
  let out = [];
  for(let p=1; p<=Math.min(doc.numPages, 20); p++){ const pg=await doc.getPage(p); const tc=await pg.getTextContent(); out.push(tc.items.map(i=>i.str).join(" ")); }
  let text = out.join("\n").trim();
  if(text.length < 40){ /* scanned PDF: OCR the first pages */
    out = [];
    for(let p=1; p<=Math.min(doc.numPages, 4); p++){ const pg=await doc.getPage(p); const vp=pg.getViewport({scale:2}); const c=document.createElement("canvas"); c.width=vp.width; c.height=vp.height; await pg.render({canvasContext:c.getContext("2d"), viewport:vp}).promise; out.push(await ocr(c)); }
    text = out.join("\n").trim();
  }
  return text;
}
async function extractText(blob, isPdf){ try{ const t = isPdf ? await pdfText(blob) : await ocr(blob); return t.slice(0, 20000); }catch(e){ console.warn(e); return ""; } }

/* Sign-in gate */
async function session(){ if(!sb) return null; const {data} = await sb.auth.getSession(); return data && data.session; }
/* The signed-in user saved on this phone. supabase-js keeps it in "fp-auth" even when the token has expired and can't be refreshed offline. */
function storedUser(){ try{ const s=JSON.parse(ls.get("fp-auth")||"null"); const u=s&&(s.user||(s.currentSession&&s.currentSession.user)); return u&&u.id?String(u.id):null; }catch(_){ return null; } }
const netErr = e => !!e && (e instanceof TypeError || e.name==="AuthRetryableFetchError" || /fetch|network|timeout|offline|load failed/i.test(String(e.message||e)));
function authMsg(e){
  if(netErr(e) || navigator.onLine===false) return "No connection. Try again when you're back online.";
  if(/Invalid login/i.test(String(e.message||""))) return "Email or password is incorrect";
  if(/rate|too many/i.test(String(e.message||""))) return "Too many tries. Wait a minute and try again.";
  return "Couldn't sign in. Try again.";
}
function showAuth(done){
  const el = document.createElement("div"); el.className="auth";
  el.innerHTML = `<div class="auth-in"><img class="auth-ic" src="${window.FP_ICON||""}" alt=""><h1 class="auth-h">Healthspan</h1>
    <div class="sub auth-sub">Sign in to your training plan</div>
    <div class="group"><label class="row"><input id="auE" type="email" autocomplete="username" inputmode="email" placeholder="Email" autocapitalize="off" aria-label="Email"></label><label class="row"><input id="auP" type="password" autocomplete="current-password" placeholder="Password" aria-label="Password"></label></div>
    <div class="auth-msg" id="auM" role="status"></div>
    <button class="btn-big" type="button" id="auIn">Sign in</button></div>`;
  document.body.appendChild(el);
  const msg = t => { el.querySelector("#auM").textContent = t; };
  const btn = el.querySelector("#auIn");
  let busy = false;
  btn.onclick = async () => {
    if(busy) return;
    const email = el.querySelector("#auE").value.trim(), password = el.querySelector("#auP").value;
    if(!email || !password){ msg("Enter your email and password"); return; }
    busy = true; btn.disabled = true; btn.textContent = "Signing in\u2026"; msg("");
    let error = null;
    try{ const r = await sb.auth.signInWithPassword({email, password}); error = r && r.error; }catch(e){ error = e; }
    busy = false; btn.disabled = false; btn.textContent = "Sign in";
    if(error){ msg(authMsg(error)); return; }
    el.remove(); done();
  };
  el.querySelector("#auP").addEventListener("keydown", e=>{ if(e.key==="Enter") btn.click(); });
}
/* Change the password of the signed-in user. Returns "" on success or a plain message. */
async function changePassword(password){
  if(!sb) return "Couldn't change it here. Try again.";
  if(!password || password.length < 8) return "Use at least 8 characters";
  let error = null;
  try{ const r = await sb.auth.updateUser({password}); error = r && r.error; }catch(e){ error = e; }
  if(!error) return "";
  const m = String(error.message||"");
  if(netErr(error) || navigator.onLine===false) return "No connection. Try again when you're back online.";
  if(/different from the old|same/i.test(m)) return "That is your current password. Pick a new one.";
  if(/weak|short|at least|characters/i.test(m)) return "That password is too weak. Try a longer one.";
  if(/reauth|session|jwt|not authenticated|expired/i.test(m)) return "Sign out and back in, then try again.";
  if(/rate|too many/i.test(m)) return "Too many tries. Wait a minute and try again.";
  return "Couldn't change the password. Try again.";
}
function email(){ try{ const s=JSON.parse(ls.get("fp-auth")||"null"); const u=s&&(s.user||(s.currentSession&&s.currentSession.user)); return (u&&u.email)||""; }catch(_){ return ""; } }
async function signOut(){ await sb.auth.signOut(); try{ localStorage.removeItem("fp-cache"); }catch(_){} location.reload(); }

/* Push notifications and small helpers */
async function rpc(name, args){ if(!sb || !sb.rpc) return null; const {data, error} = await sb.rpc(name, args||{}); if(error) throw error; return data; }
const standalone = () => !!(window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
const b64u8 = s => { const b = atob((s + "=".repeat((4 - s.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function pushState(){
  if(!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) return "unsupported";
  if(Notification.permission === "denied") return "denied";
  try{ const reg = await navigator.serviceWorker.getRegistration(); const sub = reg && await reg.pushManager.getSubscription(); return sub ? "on" : "off"; }catch(_){ return "off"; }
}
async function pushSubscribe(){
  const perm = await Notification.requestPermission(); if(perm !== "granted") return "denied";
  const reg = await navigator.serviceWorker.ready;
  const r = await fetch(SB_URL + "/functions/v1/push/vapid"); const j = await r.json(); if(!j.publicKey) throw new Error("no key");
  const sub = await reg.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:b64u8(j.publicKey)});
  const s = await session(); if(!s) throw new Error("signed out");
  const res = await fetch(SB_URL + "/functions/v1/push/subscribe", {method:"POST", headers:{"Content-Type":"application/json", "Authorization":"Bearer " + s.access_token, "apikey":SB_KEY}, body:JSON.stringify({subscription:sub.toJSON(), ua:navigator.userAgent})});
  if(!res.ok) throw new Error("subscribe failed");
  return "on";
}
async function pushUnsubscribe(){ try{ const reg = await navigator.serviceWorker.getRegistration(); const sub = reg && await reg.pushManager.getSubscription(); if(sub) await sub.unsubscribe(); }catch(_){} return "off"; }

return { ready: !!sb, url: SB_URL, libs: LIBS, get onSignedOut(){ return onOut; }, set onSignedOut(f){ onOut = f; if(ended && f) signedOut(); }, get signedOut(){ return ended; }, sync: null, makeDb, makeAssets, blobSrc, extractText, session, storedUser, showAuth, signOut, changePassword, email, rpc, standalone, pushState, pushSubscribe, pushUnsubscribe, set onUrl(f){ onUrl=f; } };
})();
