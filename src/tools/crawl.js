// Taps every visible control on every tab and pushed page (and every day of the week on Today), one level into each sheet, and reports script errors.
const {chromium,devices}=require(process.argv[2]+'/node_modules/playwright');const fs=require('fs'),path=require('path');
const REPO=process.argv[2],OUT=process.argv[3];fs.mkdirSync(OUT,{recursive:true});const DIR=path.join(REPO,'src/pwa');
// Fixtures: FP_EXPORT when set (for example src/export for real rows), else fresh synthetic ones for today in OUT/export.
let EXP=process.env.FP_EXPORT;
if(!EXP){EXP=path.join(OUT,'export');fs.rmSync(EXP,{recursive:true,force:true});require('child_process').execFileSync('python3',[path.join(REPO,'src/tools/make_fixtures.py'),'--out',EXP,'--today',new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format(new Date())],{stdio:'inherit'});}
const seed={};for(const c of fs.readdirSync(EXP))for(const f of fs.readdirSync(path.join(EXP,c)))seed[c+'/'+f.replace(/\.json$/,'')]=JSON.parse(fs.readFileSync(path.join(EXP,c,f)));
const html=fs.readFileSync(path.join(DIR,'app.html'),'utf8');
const mockSb=require(path.join(DIR,'mock-sb.js')).replace('__SEED__',()=>JSON.stringify(seed));
const W=ms=>new Promise(r=>setTimeout(r,ms));
// Shell navigation and the tap-guard wait every click takes: src/pwa/shell-nav.js.
const {go,settled,patchTaps,state}=require(path.join(DIR,'shell-nav.js'));
// rundelyes deletes the run whose page is being crawled (its confirm sheet is still opened and logged).
const SKIP_ACT=new Set(['signout','signoutyes','rundelyes']);
const SKIP_W=new Set(['discard','finish','rmex','delset']);
const NOISE=/Failed to load resource|net::ERR|ERR_FAILED|Blocked by route/;
(async()=>{const b=await chromium.launch();await patchTaps(b);const ctx=await b.newContext({...devices['iPhone 13'],serviceWorkers:'block',colorScheme:'dark'});const pg=await ctx.newPage();
const errors=[];pg.on('pageerror',e=>errors.push('pageerror: '+e.message.split('\n')[0]));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errors.push('console: '+m.text().slice(0,200));});
await pg.route('**/*',r=>{const u=r.request().url();if(u.includes('supabase-js'))return r.fulfill({contentType:'application/javascript',body:mockSb});if(u.startsWith('https://app.test/')&&/\.png$/.test(u))return r.fulfill({contentType:'image/png',body:fs.readFileSync(path.join(REPO,u.split('/').pop()))});if(u.startsWith('https://app.test/')&&/\.(webmanifest|js)$/.test(u))return r.fulfill({body:fs.readFileSync(path.join(REPO,u.split('/').pop()))});if(u.startsWith('https://app.test/'))return r.fulfill({contentType:'text/html',body:html});return r.abort();});
await pg.addInitScript(()=>{localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));});
await pg.goto('https://app.test/');await W(900);
const log=[];let clicks=0;
await pg.evaluate(()=>{const t=new Date();const k=t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');const p=__store['plan/'+k]||{date:k};p.run={miles:4,label:'Easy 4 mi',detail:'HR under 143'};p.lift='A';p.liftNote='Lift first, then run';p.extra='PT: shrug, T/Y, wall slide, hi/low carry';p.soccer=true;__store['plan/'+k]=p;__rt({eventType:'UPDATE',new:{coll:'plan',id:k,data:p}});/* a run typed by hand, so its page has every row (day, shoes, treadmill, delete) */const r={date:k,miles:3.1,timeSec:1695,long:false,source:'manual',notes:''};__store['runs/crawl-hand']=r;__rt({eventType:'INSERT',new:{coll:'runs',id:'crawl-hand',data:r}});});await W(400);
const isOpen=()=>pg.evaluate(()=>document.getElementById('dlg').open);
const forceClose=async()=>{await pg.evaluate(()=>{const d=document.getElementById('dlg');if(d.open)d.close();});await W(150);};
const where=async()=>{const st=await state(pg);return st.tab+'>'+st.pages.join('>');};
/* back: how to get to this screen again after a control left it (a card on Today goes to its tab). */
async function clickAll(scopeSel, label, depth, back){
  const sel=`${scopeSel} button:not([disabled]), ${scopeSel} [data-act]:not(button), ${scopeSel} [data-w]:not(button)`;
  const seen=new Set();
  for(let i=0;i<300;i++){
    /* Rows folded behind a details line (Earlier this week) are reachable by one tap on its summary: open them so they are crawled too. */
    await pg.evaluate(q=>document.querySelectorAll(q+' details:not([open])').forEach(d=>{d.open=true;}),scopeSel);
    const els=await pg.$$(sel); if(i>=els.length) break; const el=els[i];
    const info=await el.evaluate(e=>({act:e.dataset.act||'',w:e.dataset.w||'',key:(e.dataset.act||e.dataset.w||'')+'|'+(e.dataset.d||e.dataset.k||e.dataset.i||e.dataset.e||e.dataset.slot||e.dataset.id||'')+'|'+(e.getAttribute('aria-label')||e.textContent||'').trim().slice(0,24),vis:!!(e.offsetWidth||e.offsetHeight),cls:e.className,nav:!!(e.closest('.tabs,.tabbar,nav.tabs')||e.matches('.tab,.wd,.wkb,[data-pseg],[data-rseg],[data-lday],.lnk.back,.seg button'))}));
    if(!info.vis||seen.has(info.key)||/\bwscrim\b/.test(info.cls)) continue; seen.add(info.key);
    if(SKIP_ACT.has(info.act)||SKIP_W.has(info.w)){log.push(`${label} | ${info.key} | skipped`);continue;}
    if(info.nav) continue;
    if(depth>0&&(info.act==='close'||info.w==='close'||info.w==='peekclose')) continue;
    const before=errors.length, wasOpen=await isOpen(), deep=await pg.evaluate(()=>FPG.pages().length), at=depth===0?await where():'';
    try{await el.click({timeout:1500});}catch(e){log.push(`${label} | ${info.key} | unclickable: ${e.message.split('\n')[0].slice(0,80)}`);continue;}
    clicks++; await W(220);
    /* A control that pushes a page (the race card opens Plan): note it and come back, so the rest of this screen is crawled too. */
    if(depth===0&&await pg.evaluate(()=>FPG.pages().length)>deep){ await settled(pg); log.push(`${label} | ${info.key} | ${errors.length>before?'ERROR '+errors.slice(before).join(' ; '):'pushed '+await pg.evaluate(()=>FPG.pages().join('>'))}`); await pg.tap('#backBtn'); await settled(pg); await W(150); continue; }
    /* A control that goes to another tab or leaves this page: note it and come back the way this screen was reached. */
    if(depth===0&&back&&!(await isOpen())&&await where()!==at){ await settled(pg); log.push(`${label} | ${info.key} | ${errors.length>before?'ERROR '+errors.slice(before).join(' ; '):'went to '+await where()}`); await back(); await W(200); continue; }
    const nowOpen=await isOpen();
    const title=nowOpen?await pg.evaluate(()=>((document.querySelector('.sh-nav .ttl')||document.querySelector('.sh h1')||{}).textContent||'').trim().slice(0,40)):'';
    const res=errors.length>before?`ERROR ${errors.slice(before).join(' ; ')}`:nowOpen&&!wasOpen?`opened "${title}"`:'ok';
    log.push(`${label} | ${info.key} | ${res}`);
    /* The workout cover's own overlays (exercise menu, step list, finish and discard questions) sit over the cover: close
       them so the rest of the cover stays tappable (their scrim is not a control of its own). */
    await pg.evaluate(()=>{const c=document.querySelector('#sh .wov .wpanel [data-w="ovclose"]');if(c)c.click();});
    if(nowOpen&&!wasOpen&&depth===0){ await clickAll('#sh', `${label} > ${title}`, 1); await forceClose(); }
    else if(nowOpen&&depth>0&&!wasOpen){ /* a sheet opened from a sheet: leave it, the parent closes it */ }
  }
}
// Screens: the four tabs, and the pages: Plan and Coach (pushed from Today's header), a day in full (from a day's sheet),
// Run history, one run's page and Health and trends (from the Run tab). go() gets to each from wherever the crawl is.
const SCREENS=['today','day','plan','run','runs','runpage','health','lift','pt','coach'];
const act=async(a,ds)=>{await pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds);document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);await settled(pg);await W(250);};
for(const t of SCREENS){
  if(t==='day'){
    const day=async d=>{ await go(pg,'day');await W(200); const wd=await pg.$$('.wd'); if(!wd[d]) return false; await wd[d].click();await W(300); return true; };
    for(let d=0;d<7;d++){ if(!await day(d)) break; await clickAll('#view',`day ${d+1}`,0,()=>day(d)); await forceClose(); }
    await go(pg,'day');await W(200);await pg.tap('.wkb[aria-label="Previous week"]');await W(300);await clickAll('#view .tl, #view .tl.rec','day prev-week',0);await forceClose();
    continue;
  }
  if(t==='runpage'){
    const open=async()=>{ await go(pg,'run');await W(200); await act('rundetail',{id:'crawl-hand'}); };
    await open(); await clickAll('#view','run page',0,open); await forceClose();
    await open(); const before=errors.length; await pg.tap('#pageBtn');await W(300); log.push(`run page | #pageBtn | ${errors.length>before?'ERROR':await isOpen()?'opened the run form':'ERROR no sheet'}`); clicks++; await forceClose();
    continue;
  }
  await go(pg,t);await W(400);
  if(t==='plan'){
    for(const seg of ['week','program']){ await go(pg,'plan');await W(200); await pg.tap(`[data-pseg="${seg}"]`);await W(300); await clickAll('#view',`plan ${seg}`,0); await forceClose(); }
  } else if(t==='run'){
    for(const seg of ['w','m','y']){ const here=async()=>{ await go(pg,'run');await W(200); await pg.tap(`#view [data-rseg="${seg}"]`);await W(300); }; await here(); await clickAll('#view',`run ${seg}`,0,here); await forceClose(); }
  } else if(t==='health'){
    await clickAll('#view',t,0,()=>go(pg,'health')); await forceClose();
    // each lift day lives two sheets deep (Lift days > Day): walk every one
    for(const d of ['A','B','C','D','P']){ await go(pg,'health');await W(200); const ld=await pg.$('#view [data-act="liftdays"]'); if(!ld) break; await ld.click();await W(250);
      const day=await pg.$(`#sh [data-act="liftsheet"][data-day="${d}"]`); if(day){ await day.click();await W(250); await clickAll('#sh',`health lift day ${d}`,1); } await forceClose(); }
  } else { await clickAll('#view',t,0,()=>go(pg,t)); await forceClose(); }
}
// Shell buttons: + in the bar on every tab, the gear on Today, Log run in the Run tab's header, and Plan, Coach and Back in the header.
for(const [t,btn] of [['today','#logBtn'],['run','#logBtn'],['lift','#logBtn'],['pt','#logBtn'],['today','#setBtn'],['run','#pageBtn']]){ await go(pg,t);await W(250); const before=errors.length; await pg.tap(btn);await W(250); const title=await pg.evaluate(()=>((document.querySelector('.sh-nav .ttl')||document.querySelector('.sh .pf h3')||{}).textContent||'').trim().slice(0,40)); log.push(`${t} | ${btn} | ${errors.length>before?'ERROR':title?'opened "'+title+'"':'ERROR no sheet'}`); if(t==='today'||btn==='#pageBtn') await clickAll('#sh',`${t} > ${btn} "${title}"`,1); await forceClose(); }
for(const [btn,page] of [['#planBtn','plan'],['#coachBtn','coach']]){ await go(pg,'today');await W(250); const before=errors.length; await pg.tap(btn);await settled(pg); const on=await pg.evaluate(()=>FPG.pages().join()); await pg.tap('#backBtn');await settled(pg); const off=await pg.evaluate(()=>FPG.pages().join()); clicks+=2; log.push(`today | ${btn} then Back | ${errors.length>before?'ERROR':on===page&&off===''?'ok':'ERROR pages '+on+' > '+off}`); }
fs.writeFileSync(path.join(OUT,'crawl.log'),log.join('\n'));
const bad=log.filter(l=>/ERROR|unclickable/.test(l));
console.log(`clicks=${clicks} logged=${log.length} opened=${log.filter(l=>/opened/.test(l)).length} skipped=${log.filter(l=>/skipped/.test(l)).length} errors=${errors.length} bad=${bad.length}`);
if(bad.length) console.log(bad.join('\n')); if(errors.length) console.log(errors.join('\n'));
await b.close();})().catch(e=>{console.error('FAIL',e.message.split('\n')[0]);process.exit(1)});
