// V&V for the standalone app: mocks Supabase, Tesseract and pdf.js at the network layer.
const {chromium,devices}=require('playwright');const fs=require('fs'),path=require('path');
const DIR=__dirname, EXP=process.env.FP_EXPORT||path.join(DIR,'../export'), out=path.join(DIR,'shots/vv');
// Pinned clock: every page starts at FP_NOW in America/New_York (src/build.sh sets FP_NOW and FP_EXPORT).
const FP_NOW=new Date(process.env.FP_NOW||'2026-12-15T10:00:00-05:00'), TZ='America/New_York';
const TDAY=new Intl.DateTimeFormat('en-CA',{timeZone:TZ}).format(FP_NOW);
fs.mkdirSync(path.dirname(out),{recursive:true});
const seed={};for(const c of fs.readdirSync(EXP))for(const f of fs.readdirSync(path.join(EXP,c)))seed[c+'/'+f.replace(/\.json$/,'')]=JSON.parse(fs.readFileSync(path.join(EXP,c,f)));
const html=fs.readFileSync(path.join(DIR,'app.html'),'utf8');
const mockSb=require('./mock-sb.js').replace('__SEED__',()=>JSON.stringify(seed));
// Shell navigation (tabs, pushed pages) and the tap-guard wait every tap takes: see shell-nav.js.
const {go,openSettings,patchTaps}=require('./shell-nav.js');
const mockTess=`window.Tesseract={recognize:async()=>({data:{text:'Side plank 3 x 30 s each side. Band external rotation 3 x 15.'}})};`;
const mockPdf=`window.pdfjsLib={GlobalWorkerOptions:{},getDocument:()=>({promise:Promise.resolve({numPages:1,getPage:async()=>({getTextContent:async()=>({items:[{str:'PT plan: Wall slides 3 x 10, prone Y 3 x 12, chin tucks daily.'}]})})})})};`;
const NOISE=/Failed to load resource|net::ERR|ERR_FAILED|Blocked by route/;const R=[];
const SRC=fs.readFileSync(path.join(DIR,'../coach/flying-pig.html'),'utf8'),PORT=fs.readFileSync(path.join(DIR,'port.py'),'utf8');process.on('unhandledRejection',e=>{console.log(R.join('\n'));console.log('FAIL crash: '+String(e&&e.message||e).split('\n')[0]);process.exit(1);});const ok=(n,c,x)=>R.push((c?'PASS ':'FAIL ')+n+(x?' :: '+x:''));
// The UI source is what ships: port.py adds only the head tags, the two scripts, the version and the worker
ok('source: no dead artifact boot, no /_blob/ URLs; the app runs FP directly',!/window\.claude|claude:viewport|\/_blob\//.test(SRC)&&SRC.includes('FP.makeDb(uid)')&&SRC.includes('db.start()')&&SRC.includes('FP.blobSrc('));
ok('build: port.py patches only the head and the script tags (2 rep calls)',(PORT.match(/^rep\(/gm)||[]).length===2&&!/replace\('\/_blob/.test(PORT),String((PORT.match(/^rep\(/gm)||[]).length));
// The CDN libraries are served as small mocks. The app checks them by sha384 (Subresource Integrity), so the mocks'
// own hashes replace the real ones as platform.js creates FP; the CORS header is what a crossorigin load needs.
const sri=b=>'sha384-'+require('crypto').createHash('sha384').update(b).digest('base64');
const SRI_TESS=sri(mockTess),SRI_PDF=sri(mockPdf),CORS={'Access-Control-Allow-Origin':'*'};
async function route(pg){await pg.addInitScript(([t,p])=>{let fp;Object.defineProperty(window,'FP',{configurable:true,get:()=>fp,set:v=>{fp=v;if(v&&v.libs){v.libs.tesseract.integrity=t;v.libs.pdf.integrity=p;}}});},[SRI_TESS,SRI_PDF]);
 await pg.route('**/*',r=>{const u=r.request().url();
 if(u.includes('supabase-js'))return r.fulfill({contentType:'application/javascript',body:mockSb});
 if(u.startsWith('https://app.test/')&&/\.png$/.test(u))return r.fulfill({contentType:'image/png',body:fs.readFileSync(path.join(DIR,'../..',u.split('/').pop()))});
 if(u.startsWith('https://app.test/')&&/\.(webmanifest|js)$/.test(u))return r.fulfill({contentType:'application/octet-stream',body:fs.readFileSync(path.join(DIR,'../..',u.split('/').pop()))});
 if(u.startsWith('https://app.test/'))return r.fulfill({contentType:'text/html',body:html});
 if(u.includes('tesseract'))return r.fulfill({contentType:'application/javascript',headers:CORS,body:mockTess});
 if(u.includes('pdf.min.js'))return r.fulfill({contentType:'application/javascript',headers:CORS,body:mockPdf});
 return r.abort();});}
(async()=>{const b=await chromium.launch();await patchTaps(b);
// ---- auth gate ----
{const ctx=await b.newContext({...devices['iPhone 13'],serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});await route(pg);
 await pg.goto('https://app.test/');await pg.waitForTimeout(500);
 ok('auth: sign-in screen shows when signed out',await pg.isVisible('.auth #auIn'));
 await pg.screenshot({path:out+'-auth.png'});
 const au=await pg.evaluate(()=>{const h=document.querySelector('.auth h1'),r=h.getBoundingClientRect(),cs=getComputedStyle(h);return {btn:document.querySelector('#auIn').textContent,up:!!document.querySelector('#auUp'),txt:document.querySelector('.auth').textContent,mid:Math.abs((r.left+r.right)/2-innerWidth/2),align:cs.textAlign};});
 ok('auth: sentence case button, no sign-up path, centred title',au.btn==='Sign in'&&!au.up&&!/Create|Sign In/.test(au.txt)&&au.mid<2&&au.align==='center',JSON.stringify(au));
 await pg.fill('#auE','owner@example.com');await pg.fill('#auP','wrong-pass-1');await pg.tap('#auIn');await pg.waitForTimeout(200);
 ok('auth: wrong password message',(await pg.textContent('#auM')).includes('incorrect'));
 await pg.evaluate(()=>{window.__offline=true;});await pg.tap('#auIn');await pg.waitForTimeout(200);
 ok('auth: no signal gives plain words, not "Failed to fetch"',(await pg.textContent('#auM')).startsWith('No connection')&&!(await pg.textContent('#auM')).includes('Failed'),await pg.textContent('#auM'));
 await pg.evaluate(()=>{window.__offline=false;window.__authDelay=600;});await pg.fill('#auP','correct-horse-1');await pg.tap('#auIn');await pg.waitForTimeout(150);
 const busy=await pg.evaluate(()=>{const b=document.querySelector('#auIn');return {d:b.disabled,t:b.textContent};});
 await pg.evaluate(()=>document.querySelector('#auIn').click());await pg.waitForTimeout(1300);
 ok('auth: button is disabled while signing in (no double sign-in)',busy.d&&busy.t.startsWith('Signing in'),JSON.stringify(busy));
 ok('auth: signed in, plan loads and the session is kept on the phone',!(await pg.$('.auth'))&&!!(await pg.$('#view .dt1'))&&await pg.evaluate(()=>!!localStorage.getItem('fp-auth')));
 ok('auth: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// ---- app, light + dark ----
for(const scheme of ['light','dark']){
 const ctx=await b.newContext({...devices['iPhone 13'],colorScheme:scheme,serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});await route(pg);
 await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}});
 await pg.goto('https://app.test/');await pg.waitForTimeout(700);
 // The fake clock must still run timers: the data layer saves its cache 400 ms after a change.
 {await pg.evaluate(()=>{localStorage.removeItem('fp-cache');const v=__store['settings/main']||{};__rt({eventType:'UPDATE',new:{coll:'settings',id:'main',data:v}});});const t0=Date.now();let got=false;while(!got&&Date.now()-t0<2000){await pg.waitForTimeout(100);got=await pg.evaluate(()=>!!localStorage.getItem('fp-cache'));}
  ok(scheme+': timers still fire under the pinned clock (cache saved within 2 s)',got,(Date.now()-t0)+' ms');}
 const planN=Object.keys(seed).filter(k=>k.startsWith('plan/')).length;const st=await pg.evaluate(()=>({plan:Object.keys(__store).filter(k=>k.startsWith('plan/')).length}));
 ok(scheme+': plan days all in store ('+planN+')',st.plan===planN&&(await pg.$$('#view .scard, #view .t2')).length>=1,String(st.plan));
 ok(scheme+': home-screen tags present',await pg.evaluate(()=>!!document.querySelector('link[rel=apple-touch-icon]')&&document.querySelector('meta[name=apple-mobile-web-app-capable]').content==='yes'));
 await pg.tap('#logBtn');await pg.waitForTimeout(200);
 ok(scheme+': sheet opens with no button focused',await pg.evaluate(()=>document.activeElement&&document.activeElement.id)==='sh');
 await pg.tap('.sh [data-act="close"]');await pg.waitForTimeout(500);await pg.tap('#coachBtn');await pg.waitForTimeout(500);await pg.tap('#view [data-act="thread"]');await pg.waitForTimeout(300);
 ok(scheme+': the Coach page opens the one coach conversation (the + menu has no New request since the rebuild)',(await pg.textContent('.sh-nav .ttl'))==='Coach'&&!!(await pg.$('#reqText')));
 await pg.tap('.sh [data-act="reqtpl"][data-k="pt"]');await pg.waitForTimeout(150);
 ok(scheme+': the PT update chip fills the box',(await pg.inputValue('#reqText')).startsWith('My PT changed'));
 await pg.fill('#reqText','New PT plan from today');
 await pg.setInputFiles('#fileIn',[{name:'pt-plan.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 test')},{name:'photo.png',mimeType:'image/png',buffer:fs.readFileSync(path.join(DIR,'../../apple-touch-icon.png'))}]);
 await pg.waitForTimeout(900);ok(scheme+': two attachments uploaded to storage',(await pg.evaluate(()=>__uploads.length))===2&&(await pg.$$('#attList .a')).length===2);
 ok(scheme+': files stored in owner folder',await pg.evaluate(()=>__uploads.every(u=>u.p.startsWith('u1/'))));
 await pg.tap('#attList [data-act="attdel"] >> nth=-1');await pg.waitForTimeout(200);ok(scheme+': removing an attachment drops it from the draft',(await pg.$$('#attList .a')).length===1);
 await pg.setInputFiles('#fileIn',[{name:'photo.png',mimeType:'image/png',buffer:fs.readFileSync(path.join(DIR,'../../apple-touch-icon.png'))}]);await pg.waitForTimeout(900);ok(scheme+': an attachment can be added back',(await pg.$$('#attList .a')).length===2);
 await pg.tap('[data-act="threadsend"]');await pg.waitForTimeout(500);
 ok(scheme+': sending says the coach reads it at the next review',/next review/.test(await pg.textContent('.toast').catch(()=>'')));
 const req=await pg.evaluate(()=>Object.values(__store).find(v=>v&&v.kind==='pt'&&v.attachments));
 ok(scheme+': PT request saved with text read from PDF and photo',req&&req.attachments.length===2&&req.attachments.some(a=>a.text.includes('Wall slides'))&&req.attachments.some(a=>a.text.includes('Side plank')),JSON.stringify(req&&req.attachments.map(a=>a.text.slice(0,20))));
 ok(scheme+': after Send the thread stays open with the message in it',(await pg.textContent('.sh-nav .ttl'))==='Coach'&&(await pg.textContent('.sh .msgs')).includes('New PT plan from today'));
 await pg.tap('.sh [data-act="close"]');await pg.waitForTimeout(200);
 await go(pg,'coach');await pg.waitForTimeout(200);await pg.tap('#view [data-act="thread"]');await pg.waitForTimeout(300);
 ok(scheme+': the thread shows the attachments on the message',await pg.$$eval('.sh .msg.me',x=>x.length>0&&x[x.length-1].querySelectorAll('.att .a').length===2));await pg.tap('.sh [data-act="close"]');await pg.waitForTimeout(200);
 await openSettings(pg);await pg.waitForTimeout(250);await pg.tap('#view [data-act="shoes"]');await pg.waitForTimeout(450);await pg.tap('.sh [data-act="gear"][data-id="new"]');await pg.waitForTimeout(200);await pg.fill('#gnName','Nike Pegasus 41');await pg.fill('#gnSince','2026-10-20');await pg.fill('#gnBase','10');await pg.tap('[data-act="gearsave"]');await pg.waitForTimeout(300);
 const shoeMi=String(Math.round((10+Object.entries(seed).filter(([k,v])=>k.startsWith('runs/')&&v.date>='2026-10-20'&&!v.shoe).reduce((a,[,v])=>a+(+v.miles||0),0))*10)/10)+' mi';
 ok(scheme+': shoes added with miles counted ('+shoeMi+')',(await pg.$$eval('[data-act="gear"]',x=>x.map(e=>e.textContent))).some(t=>t.includes('Pegasus')&&t.includes(shoeMi)));
 const gid=await pg.evaluate(()=>{const it=((__store['settings/gear']||{}).items||[]).find(x=>x.name==='Nike Pegasus 41');return it&&it.id;});
 if(gid){await pg.tap(`[data-act="gear"][data-id="${gid}"]`);await pg.waitForTimeout(250);await pg.tap('[data-act="gearretire"]');await pg.waitForTimeout(300);await pg.tap('[data-act="gearretireyes"]');await pg.waitForTimeout(300);}
 await pg.evaluate(()=>{const c=document.querySelector('.sh [data-act="close"]');if(c)c.click();});await pg.waitForTimeout(200);
 ok(scheme+': retiring shoes marks them retired',!!gid&&await pg.evaluate(()=>(__store['settings/gear'].items||[]).some(x=>x.name==='Nike Pegasus 41'&&x.retired)));
 await go(pg,'coach');await pg.waitForTimeout(200);await pg.tap('#view [data-act="coachmore"]');await pg.waitForTimeout(500);await pg.tap('[data-act="goal"][data-i="new"]');await pg.waitForTimeout(200);await pg.fill('#gT','Sub 4:00 marathon');await pg.tap('[data-act="goalsave"]');await pg.waitForTimeout(300);
 ok(scheme+': goal added',await pg.evaluate(()=>__store['settings/goals'].items.some(i=>i.title==='Sub 4:00 marathon')));
 await pg.evaluate(()=>{window.__failNext='rls';});await pg.tap('[data-act="goal"][data-i="new"]');await pg.waitForTimeout(200);await pg.fill('#gT','Should not stick');await pg.tap('[data-act="goalsave"]');await pg.waitForTimeout(300);
 ok(scheme+': failed save shows message and rolls back',((await pg.textContent('.sh [role="alert"]'))||'').includes("Couldn't save")&&!(await pg.textContent('#view')).includes('Should not stick'));
 await pg.evaluate(()=>{const c=document.querySelector('[data-act="close"]');if(c)c.click();});await pg.waitForTimeout(200);
 await pg.evaluate(t=>__rt({eventType:'INSERT',new:{coll:'updates',id:t+'-9',data:{date:t,title:'Nightly test update',detail:'Pushed live'}}}),TDAY);await pg.waitForTimeout(300);
 ok(scheme+': nightly change appears live without reopening',(await pg.textContent('#view')).includes('Nightly test update'));
 await pg.screenshot({path:out+'-'+scheme+'-you.png',fullPage:true});
 await go(pg,'progress');await pg.waitForTimeout(200);await pg.tap('[data-act="liftdays"]');await pg.waitForTimeout(250);await pg.tap('.sh [data-act="liftsheet"][data-day="A"]');await pg.waitForTimeout(250);await pg.tap('.sh [data-act="workout"][data-day="A"]');await pg.waitForTimeout(300);
 const n0=await pg.evaluate(()=>Object.values(__store).filter(v=>v&&v.status==='done'&&v.exercises).length);
 {const k=await pg.evaluate(()=>{const x=FPX.wex();return FPX.wsteps().findIndex(st=>!x[st[0]].simple);});if(k>0){await pg.tap('[data-w="list"]');await pg.waitForTimeout(150);await pg.tap(`[data-w="goto"][data-k="${k}"]`);await pg.waitForTimeout(200);}}
 await pg.tap('.wtr [data-w="tick"] >> nth=0');await pg.waitForTimeout(150);await pg.tap('.wtr [data-w="tick"] >> nth=1');await pg.waitForTimeout(150);await pg.tap('.wfinb');await pg.waitForTimeout(300);
 if(await pg.$('[data-w="finishyes"]')){await pg.tap('[data-w="finishyes"]');await pg.waitForTimeout(300);}await pg.tap('[data-w="done"]');await pg.waitForFunction(()=>!document.getElementById('dlg').open,null,{timeout:8000}).catch(()=>{});await pg.waitForTimeout(300);
 ok(scheme+': workout logged set by set and saved',await pg.evaluate(n=>Object.values(__store).filter(v=>v&&v.status==='done'&&v.exercises).length===n+1,n0));
 await go(pg,'today');await pg.waitForTimeout(200);await pg.tap('#logBtn');await pg.waitForTimeout(200);await pg.tap('.sh [data-act="logrun"]');await pg.waitForTimeout(250);
 await pg.tap('.sh [data-act="rftime"]');await pg.waitForTimeout(150);
 ok(scheme+': run time box has a keyboard with a colon',await pg.$eval('.sh .rftime',e=>e.type==='text'&&e.inputMode==='text'));
 await pg.fill('.sh .rfmi','3.1');await pg.fill('.sh .rftime','28.44');await pg.tap('.sh [data-act="rfeffopen"]');await pg.tap('.sh [data-act="rfeff"][data-v="5"]');await pg.tap('.sh [data-act="rfsave"]');await pg.waitForTimeout(400);
 ok(scheme+': 28.44 is read as 28:44',await pg.evaluate(()=>Object.values(__store).some(v=>v&&v.miles===3.1&&v.timeSec===1724&&v.effort===5)));
 for(const t of ['today','plan']){await go(pg,t);await pg.waitForTimeout(200);await pg.screenshot({path:out+'-'+scheme+'-'+t+'.png'});}
 ok(scheme+': no sideways scroll',!(await pg.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth)));
 // archive rows (old data the app never shows, about 3 MB live) stay off the phone, from the load and from realtime, so the copy fits the browser's storage
 await pg.evaluate(()=>{__store['archive/t1']={big:'x'.repeat(5000)};localStorage.setItem('mock-store',JSON.stringify(__store));});await pg.reload();await pg.waitForTimeout(1200);
 await pg.evaluate(()=>{__rt({eventType:'INSERT',new:{coll:'archive',id:'t2',data:{big:'y'}}});});await pg.waitForTimeout(700);
 ok(scheme+': archive rows are neither loaded nor kept in the phone copy',await pg.evaluate(()=>{const c=JSON.parse(localStorage.getItem('fp-cache')||'null');return !!c&&c.rows.length>100&&!c.rows.some(r=>r[0].startsWith('archive/'));}));
 // offline relaunch uses cache
 await pg.evaluate(()=>{window.supabase=undefined;});
 ok(scheme+': local cache written for fast relaunch',await pg.evaluate(()=>{const c=JSON.parse(localStorage.getItem('fp-cache')||'null');return !!c&&c.rows.length>100;}));
 await openSettings(pg);await pg.waitForTimeout(250);await pg.tap('#view [data-act="signout"]');await pg.waitForTimeout(300);await pg.tap('.sh [data-act="signoutyes"]');await pg.waitForTimeout(600);
 ok(scheme+': sign out returns to sign-in screen',await pg.isVisible('.auth #auIn'));
 ok(scheme+': no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// ---- platform: expired sign-in and an empty read ----
{const ctx=await b.newContext({...devices['iPhone 13'],colorScheme:'dark',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});await route(pg);
 await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}});
 await pg.goto('https://app.test/');await pg.waitForTimeout(1000);
 await pg.evaluate(t=>{const v={date:t,run:{miles:3,label:'Easy 3 mi'}};__store['plan/'+t]=Object.assign({},__store['plan/'+t]||{},v,{soccer:true});__rt({eventType:'UPDATE',new:{coll:'plan',id:t,data:__store['plan/'+t]}});},TDAY);await pg.waitForTimeout(300);
 const was=await pg.evaluate(t=>!!(__store['daily/'+t]||{}).soccer,TDAY);
 await pg.evaluate(()=>{window.__failNext='jwt';});await pg.tap('#view [data-act="soccertick"]');await pg.waitForTimeout(800);
 const r=await pg.evaluate(t=>({toast:(document.querySelector('.toast')||{}).textContent||'',ref:window.__refreshed||0,store:!!(__store['daily/'+t]||{}).soccer,ob:localStorage.getItem('fp-outbox')}),TDAY);
 ok('expired sign-in queues the write (no rollback), refreshes the token, then sends it',!/Couldn't save/.test(r.toast)&&r.ref>=1&&r.store===!was&&!r.ob,JSON.stringify(r));
 const rows=await pg.evaluate(()=>JSON.parse(localStorage.getItem('fp-cache')).rows.length);
 await pg.evaluate(()=>localStorage.setItem('mock-empty','1'));await pg.reload();await pg.waitForTimeout(1000);
 const after=await pg.evaluate(()=>({rows:JSON.parse(localStorage.getItem('fp-cache')).rows.length,tli:document.querySelectorAll('#view .scard, #view .t2').length}));
 ok('an empty read does not wipe the cached plan',after.rows===rows&&after.tli>=1,JSON.stringify([rows,after]));
 // CDN libraries load pinned and integrity-checked (Subresource Integrity); the route aborts the request itself
 {const good=await pg.evaluate(()=>FP.libs.pdf.integrity);
  const bad=await pg.evaluate(async()=>{FP.libs.pdf.integrity='sha384-'+'A'.repeat(64);const t=await FP.extractText(new Blob(['%PDF-1.4'],{type:'application/pdf'}),true);return {t,lib:!!window.pdfjsLib};});
  ok('a CDN library whose bytes do not match its hash is refused',bad.t===''&&!bad.lib,JSON.stringify(bad));
  await pg.waitForTimeout(100);const refused=errs.filter(e=>/valid digest in the 'integrity'/.test(e)).length;errs.splice(0,errs.length,...errs.filter(e=>!/valid digest in the 'integrity'/.test(e)));ok('the browser reports the refused file',refused===1,String(refused));
  await pg.evaluate(g=>{document.querySelectorAll('script[src*="pdf.js"]').forEach(x=>x.remove());FP.libs.pdf.integrity=g;},good);}
 {const t=await pg.evaluate(()=>FP.extractText(new Blob(['%PDF-1.4'],{type:'application/pdf'}),true));ok('with the matching hash the PDF reader loads and reads',/PT plan/.test(t),t);}
 const lib=await pg.evaluate(()=>[...document.querySelectorAll('script[src*="pdf.js"]')].map(x=>({src:x.src,sri:x.integrity,co:x.crossOrigin})));
 ok('PDF reader script loads with an integrity hash and crossorigin',lib.length===1&&/^sha384-[A-Za-z0-9+/=]{64}$/.test(lib[0].sri)&&lib[0].co==='anonymous'&&/3\.11\.174/.test(lib[0].src),JSON.stringify(lib));
 ok('both CDN libraries carry a pinned version and a sha384 hash',await pg.evaluate(()=>Object.values(FP.libs).every(l=>/@?\d+\.\d+\.\d+/.test(l.src)&&/^sha384-/.test(l.integrity))));
 ok('platform checks: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// ---- launch and offline (L1) ----
{const ctx=await b.newContext({...devices['iPhone 13'],colorScheme:'dark',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});await route(pg);
 await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}
  const m=sessionStorage.getItem('mode');if(m==='expired'){window.__offline=true;window.__authHang=true;}if(m==='off')window.__offline=true;});
 await pg.goto('https://app.test/');await pg.waitForTimeout(1000);
 ok('a normal launch shows no sync pill',!(await pg.$('#syncRow')));
 // expired token, no signal: the saved user draws the cached plan at once, never the sign-in screen
 await pg.evaluate(()=>{localStorage.removeItem('mock-sess');localStorage.setItem('fp-auth',JSON.stringify({access_token:'x',expires_at:1,user:{id:'u1'}}));localStorage.setItem('fp-last-sync',String(Date.now()-3*3600e3));sessionStorage.setItem('mode','expired');});
 await pg.reload();await pg.waitForTimeout(800);
 const ex=await pg.evaluate(()=>({auth:!!document.querySelector('.auth'),tli:document.querySelectorAll('#view .scard, #view .t2').length,pill:(document.querySelector('#syncRow')||{}).textContent||'',v:document.querySelector('#view').textContent.slice(0,200)}));
 ok('expired sign-in with no signal: cached plan shows within 1 s, no sign-in screen',!ex.auth&&ex.tli>=1,JSON.stringify(ex));
 ok('a failed load with an old sync shows "Updated 3 h ago"',ex.pill==='Updated 3 h ago',ex.pill);
 await pg.evaluate(()=>{sessionStorage.removeItem('mode');localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));});await pg.reload();await pg.waitForTimeout(900);
 ok('back online: the pill goes away after a good load',!(await pg.$('#syncRow')));
 // no connection: pill at once, changes wait, then sync when the signal is back
 const goOff=v=>pg.evaluate(v=>{Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>!v});window.dispatchEvent(new Event(v?'offline':'online'));},v);
 await goOff(true);await pg.waitForTimeout(150);
 ok('offline shows "Offline" at once',((await pg.textContent('#syncRow'))||'').startsWith('Offline'));
 await pg.evaluate(t=>{const v=Object.assign({},__store['plan/'+t]||{},{date:t,soccer:true});__store['plan/'+t]=v;__rt({eventType:'UPDATE',new:{coll:'plan',id:t,data:v}});},TDAY);await pg.waitForTimeout(300);
 const was=await pg.evaluate(t=>!!(__store['daily/'+t]||{}).soccer,TDAY);
 await pg.tap('#view [data-act="soccertick"]');await pg.waitForTimeout(400);
 ok('a change made offline shows "Offline · 1 change waiting"',(await pg.textContent('#syncRow'))==='Offline \u00b7 1 change waiting',await pg.textContent('#syncRow'));
 // a realtime echo of the old row must not hide the waiting change
 await pg.evaluate(t=>{__rt({eventType:'UPDATE',new:{coll:'daily',id:t,data:Object.assign({},__store['daily/'+t]||{date:t})}});},TDAY);await pg.waitForTimeout(600);
 ok('a realtime row does not undo a change still waiting to sync',await pg.evaluate(([t,w])=>{const c=JSON.parse(localStorage.getItem('fp-cache'));const r=c.rows.find(x=>x[0]==='daily/'+t);return !!r&&!!r[1].soccer===!w;},[TDAY,was]));
 await pg.tap('#syncRow');await pg.waitForTimeout(300);
 const ss=await pg.evaluate(()=>({t:(document.querySelector('.sh-nav .ttl')||{}).textContent,b:document.querySelector('.sh-body').textContent}));
 ok('tapping the pill opens Saved to cloud with connection, last saved and waiting (offline: no Save now button, a quiet note)',ss.t==='Saved to cloud'&&/Offline/.test(ss.b)&&/Last saved/.test(ss.b)&&/1 change/.test(ss.b)&&!/Save now|Sync/.test(ss.b)&&/Saves when you're back online/.test(ss.b),JSON.stringify(ss));
 await goOff(false);await pg.waitForTimeout(800);
 ok('back online: the waiting change is sent and the pill goes away',await pg.evaluate(t=>!!(__store['daily/'+t]||{}).soccer,TDAY)===!was&&!(await pg.$('#syncRow'))&&!(await pg.evaluate(()=>localStorage.getItem('fp-outbox'))),await pg.evaluate(()=>localStorage.getItem('fp-outbox')));
 ok('the Sync sheet follows the change (Sync now is back once online)',/Online/.test(await pg.textContent('.sh-body'))&&/None/.test(await pg.textContent('.sh-body'))&&!!(await pg.$('.sh [data-act="syncnow"]')));
 await pg.tap('.sh [data-act="syncnow"]');await pg.waitForTimeout(500);
 ok('Sync now reports up to date',((await pg.textContent('.toast'))||'').includes('Up to date'));
 await pg.evaluate(()=>{const c=document.querySelector('.sh [data-act="close"]');if(c)c.click();});await pg.waitForTimeout(200);
 // realtime rejoin after a gap reads everything again
 await pg.evaluate(t=>{__store['updates/'+t+'-gap']={date:t,title:'Gap test update',detail:'Made while the channel was down'};__rtStatus('CLOSED');__rtStatus('SUBSCRIBED');},TDAY);await pg.waitForTimeout(500);
 await go(pg,'coach');await pg.waitForTimeout(250);await pg.tap('#view [data-act="coachmore"]');await pg.waitForTimeout(500);
 ok('a realtime rejoin reloads rows changed during the gap',(await pg.textContent('#view')).includes('Gap test update'));
 await pg.evaluate(t=>{__store['updates/'+t+'-on']={date:t,title:'Online test update',detail:'x'};window.dispatchEvent(new Event('online'));},TDAY);await pg.waitForTimeout(500);
 ok('the online event reloads too',(await pg.textContent('#view')).includes('Online test update'));
 await pg.evaluate(()=>{window.__offline=true;sessionStorage.setItem('mode','off');});await go(pg,'today');await pg.waitForTimeout(200);await pg.tap('#view [data-act="soccertick"]');await pg.waitForTimeout(400);
 await pg.reload();await pg.waitForTimeout(900);
 const relaunch=await pg.evaluate(()=>({toast:(document.querySelector('.toast')||{}).textContent||'',ob:Object.keys(JSON.parse(localStorage.getItem('fp-outbox')||'{}')).length,pill:(document.querySelector('#syncRow')||{}).textContent||''}));
 ok('a relaunch with changes still waiting shows the pill, not the "Saved on this phone" toast again',relaunch.ob===1&&!/Saved on this phone/.test(relaunch.toast)&&relaunch.pill==='1 change waiting',JSON.stringify(relaunch));
 await pg.evaluate(()=>{sessionStorage.removeItem('mode');window.__offline=false;window.__failNext='rls';FP.sync.flush();});await pg.waitForTimeout(1200);
 ok('a queued change the server refuses is dropped and the screen goes back to the server row',await pg.evaluate(t=>{const c=JSON.parse(localStorage.getItem('fp-cache'));const r=c.rows.find(x=>x[0]==='daily/'+t);return !localStorage.getItem('fp-outbox')&&!!(r&&r[1].soccer)===!!(__store['daily/'+t]||{}).soccer;},TDAY));
 ok('launch and offline: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// ---- service worker: real install, offline relaunch, slow network ----
{const http=require('http');const ROOT=path.resolve(DIR,'../..');const MIME={'.js':'application/javascript','.png':'image/png','.webmanifest':'application/manifest+json','.html':'text/html'};let mode='up';
 const srv=http.createServer((q,s)=>{if(mode==='down'){q.socket.destroy();return;}const u=decodeURIComponent(q.url.split('?')[0]);const send=()=>{
   if(u==='/'||u==='/index.html'){s.writeHead(200,{'content-type':'text/html'});return s.end(html);}
   if(u.includes('supabase-js')){s.writeHead(200,{'content-type':'application/javascript'});return s.end(mockSb);}
   const f=path.join(ROOT,u);if(!f.startsWith(ROOT+path.sep)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){s.writeHead(404);return s.end();}
   s.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'});s.end(fs.readFileSync(f));};
  if(mode==='slow')setTimeout(()=>{if(!s.destroyed)send();},15000);else send();});
 await new Promise(r=>srv.listen(0,r));const URL0='http://localhost:'+srv.address().port+'/';
 const ctx=await b.newContext({...devices['iPhone 13'],colorScheme:'dark',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});
 await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}if(sessionStorage.getItem('off'))window.__offline=true;});
 let navs=0;pg.on('framenavigated',f=>{if(f===pg.mainFrame())navs++;});await pg.goto(URL0);await pg.evaluate(()=>{window.__mark=1;});
 const ctl=await pg.evaluate(async()=>{await navigator.serviceWorker.ready;for(let i=0;i<40&&!navigator.serviceWorker.controller;i++)await new Promise(r=>setTimeout(r,100));return !!navigator.serviceWorker.controller;});
 await pg.waitForTimeout(400);
 ok('service worker installs and controls the page',ctl);
 ok('the first install does not reload the page',navs===1&&await pg.evaluate(()=>window.__mark===1),'navigations '+navs);
 const keys=await pg.evaluate(async()=>{const out=[];for(const n of await caches.keys()){const c=await caches.open(n);(await c.keys()).forEach(r=>out.push(new URL(r.url).pathname));}return out;});
 ok('the offline shell stores supabase-js and the page',keys.some(k=>/vendor\/supabase-js-[\d.]+\.js$/.test(k))&&keys.includes('/'),JSON.stringify(keys));
 mode='down';await pg.evaluate(()=>sessionStorage.setItem('off','1'));await pg.reload();await pg.waitForTimeout(1200);
 const off=await pg.evaluate(()=>({ready:!!(window.FP&&FP.ready),tli:document.querySelectorAll('#view .scard, #view .t2').length,txt:document.querySelector('#view').textContent.slice(0,120)}));
 ok('with no network at all the app opens from the shell and shows the cached plan',off.ready&&off.tli>=1&&!/Couldn't load/.test(off.txt),JSON.stringify(off));
 mode='slow';const t0=Date.now();await pg.reload({waitUntil:'commit',timeout:12000}).catch(()=>{});let shown=false;while(!shown&&Date.now()-t0<9000){await pg.waitForTimeout(200);shown=await pg.evaluate(()=>document.querySelectorAll('#view .scard, #view .t2').length>0).catch(()=>false);}
 ok('on a signal that never answers, the shell opens within about 3 s',shown&&Date.now()-t0<6000,(Date.now()-t0)+' ms');
 ok('service worker: no script errors',errs.length===0,errs.join('|'));
 await ctx.close();srv.closeAllConnections();srv.close();}
// ---- build output: theme colour, manifest, vendored library ----
{const ROOT=path.resolve(DIR,'../..');const bg=(fs.readFileSync(path.join(ROOT,'src/coach/flying-pig.html'),'utf8').match(/--bg:(#[0-9A-Fa-f]{6})/)||[])[1];
 const man=JSON.parse(fs.readFileSync(path.join(ROOT,'manifest.webmanifest'),'utf8')),sw=fs.readFileSync(path.join(ROOT,'sw.js'),'utf8');const src=(html.match(/<script src="([^"]*supabase-js[^"]*)"><\/script>/)||[])[1];
 ok('theme colour, manifest colours and the page colour match',!!bg&&html.includes(`<meta name="theme-color" content="${bg}">`)&&man.theme_color===bg&&man.background_color===bg&&man.id==='./',JSON.stringify([bg,man.theme_color,man.id]));
 ok('dark only: one theme colour, a dark color-scheme, a status bar with a white clock, and one launch image for each size (no light set linked)',!/prefers-color-scheme/.test(html)&&html.includes('<meta name="color-scheme" content="dark">')&&html.includes('content="black-translucent"')&&(html.match(/name="theme-color"/g)||[]).length===1&&!html.includes('splash/light/')&&JSON.parse(fs.readFileSync(path.join(ROOT,'src/tools/splash_sizes.json'),'utf8')).every(([w,h,r])=>fs.existsSync(path.join(ROOT,'splash',`${w*r}x${h*r}.png`))&&html.includes(`href="splash/${w*r}x${h*r}.png"`)),bg);
 ok('supabase-js loads from this site and the shell list includes it',!!src&&!/^https?:/.test(src)&&fs.existsSync(path.join(ROOT,src))&&fs.statSync(path.join(ROOT,src)).size>100000&&sw.includes(`const SB = "${src}"`)&&/SHELL = \[[^\]]*SB/.test(sw),src);
 ok('launch images include the iPhone Air size',JSON.parse(fs.readFileSync(path.join(ROOT,'src/tools/splash_sizes.json'),'utf8')).some(([w,h,r])=>w===420&&h===912&&r===3)&&fs.existsSync(path.join(ROOT,'splash/1260x2736.png')));}
ok('no em dashes in app',!html.includes('\u2014'));
ok('no secret keys in app (publishable key only)',!/service_role|sb_secret_/.test(html));
console.log(R.join('\n'));await b.close();})();
