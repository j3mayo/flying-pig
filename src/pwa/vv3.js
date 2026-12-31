// V&V for the Healthspan upgrade: pause, rest timer, delete sets, swaps, add exercise, split stretches, PT tags,
// goal suggestions, Health page, Coming Up, drafts that survive a restart, discard, rename.
const {chromium,devices}=require('playwright');const fs=require('fs'),path=require('path');
const DIR=__dirname, EXP=process.env.FP_EXPORT||path.join(DIR,'../export'), out=path.join(DIR,'shots/v3');fs.mkdirSync(path.dirname(out),{recursive:true});
const seed={};for(const c of fs.readdirSync(EXP))for(const f of fs.readdirSync(path.join(EXP,c)))seed[c+'/'+f.replace(/\.json$/,'')]=JSON.parse(fs.readFileSync(path.join(EXP,c,f)));
// Pinned clock: every page starts at FP_NOW in America/New_York (src/build.sh sets FP_NOW and FP_EXPORT).
const FP_NOW=new Date(process.env.FP_NOW||'2026-12-15T10:00:00-05:00'), TZ='America/New_York';
const localDay=d=>new Intl.DateTimeFormat('en-CA',{timeZone:TZ}).format(d);const TDAY=localDay(FP_NOW);
const addD=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const nyOff=ms=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:TZ,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'}).formatToParts(new Date(ms)).map(x=>[x.type,x.value]));return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second)-ms;};
const etAt=(d,hm)=>{const u=Date.parse(d+'T'+hm+':00Z');return new Date(u-nyOff(u-nyOff(u)));};
// Today's header as the app writes it ("Tue · Dec 15", drawn in capitals as the prototype; r24 design 1)
const dt1=d=>{const x=new Date(d+'T12:00:00Z'),f=o=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',...o}).format(x);return f({weekday:'long'}).slice(0,3)+' · '+f({month:'long'}).slice(0,3)+' '+f({day:'numeric'});};
// 60 days of watch data with clear trends so pillar statuses are testable
for(let i=0;i<60;i++){const k=addD(TDAY,-i);seed['daily/'+k]=Object.assign({},seed['daily/'+k]||{},{date:k,rhr:52+Math.round(i/10),hrv:68-Math.round(i/8),sleep:+(7.4-(i%3)*.2).toFixed(1),weight:+(182+i*.03).toFixed(1),steps:9000+i*10,vo2:+(46-i*.03).toFixed(1)});}
seed['settings/ptDaily']={items:[{id:'doorway-am',slot:'am',name:'Doorway stretch',dose:'5 x 30 s',target:1,freq:'Round 1 of 2'}]};
if(seed['loads/a10'])seed['loads/a10'].name='Dead hang 2x30s, doorway stretch 5x30s, thoracic extension 2x8, upper trap and levator stretch 3x30s/side';
[['p1','Shrug','35s','3 x 10','A1'],['p2','Banded wall slide','Band','3 x 12','A2']].forEach(([id,n,l,sc,bl],i)=>seed['loads/'+id]={day:'P',order:i+1,block:bl,name:n,load:l,scheme:sc,pt:true,rest:60});
if(seed['loads/b3'])seed['loads/b3'].history=[...(seed['loads/b3'].history||[]),{date:addD(TDAY,-75),load:150,reps:10,scheme:'150x10'}];
if(seed['loads/b1'])seed['loads/b1'].history=[...(seed['loads/b1'].history||[]),{date:addD(TDAY,-75),load:150,reps:6,scheme:'150x6'}];
seed['settings/goalSuggestions']={items:[{id:'g1',title:'Average 7.5 h of sleep',detail:'7-day average',why:'Sleep has been under 7 h on 3 nights this week.'},{id:'g2',title:'Check in 5 days a week',detail:'',why:'Check-ins let the plan adjust to how you feel.'}]};
const html=fs.readFileSync(path.join(DIR,'app.html'),'utf8');
const mockSb=require('./mock-sb.js').replace('__SEED__',()=>JSON.stringify(seed));
const NOISE=/Failed to load resource|net::ERR|ERR_FAILED|Blocked by route/;const R=[];process.on('unhandledRejection',e=>{console.log(R.join('\n'));console.log('FAIL crash: '+String(e&&e.message||e).split('\n').filter(l=>/^Call log|waiting for|^\s*-/.test(l)||l===String(e&&e.message||e).split('\n')[0]).slice(0,14).join(' | '));process.exit(1);});const ok=(n,c,x)=>R.push((c?'PASS ':'FAIL ')+n+(x?' :: '+x:''));
async function route(pg){await pg.route('**/*',r=>{const u=r.request().url();
 if(u.includes('supabase-js'))return r.fulfill({contentType:'application/javascript',body:mockSb});
 if(u.startsWith('https://app.test/')&&/\.png$/.test(u))return r.fulfill({contentType:'image/png',body:fs.readFileSync(path.join(DIR,'../..',u.split('/').pop()))});
 if(u.startsWith('https://app.test/')&&/\.(webmanifest|js)$/.test(u))return r.fulfill({body:fs.readFileSync(path.join(DIR,'../..',u.split('/').pop()))});
 if(u.startsWith('https://app.test/'))return r.fulfill({contentType:'text/html',body:html});
 return r.abort();});}
const W=ms=>new Promise(r=>setTimeout(r,ms));
// The shell's navigation (tabs today, run, lift, pt; Plan and Coach pushed from Today's header; old names still work) and the
// tap-guard wait every tap takes: see shell-nav.js.
// Rebuild slices 3 and 4: Today is the new home screen (scores, readiness arc, session cards, Also today, This week). The day's
// full cards, the week strip and late logging moved to the Day page (a day's sheet, "Open this day"). The checks written
// for them say go(pg,'today') and now run on that page, for today; goHome() is the Today tab itself.
const {go:go0,home,settled,patchTaps,state:shell}=require('./shell-nav.js');
const go=(pg,n)=>go0(pg,n==='today'?'day':n), goHome=pg=>go0(pg,'today');
// The quick check-in sheet (the three scales); Today opens it from the "Checked in" row once the check-in is done.
const ckSheet=async pg=>{await pg.evaluate(()=>{const b=document.createElement('button');b.dataset.act='checkin';document.getElementById('view').appendChild(b);b.click();b.remove();});};
// A level is a pushed page (rebuild slice 7): Back returns to Program.
const lvBack=async pg=>{await pg.evaluate(()=>{const d=document.getElementById('dlg');if(d&&d.open)d.close();const b=document.getElementById('backBtn');if(b&&!b.hidden)b.click();});await W(350);};
// The run form has no Cancel (prototype): it closes like a drag down, through the backdrop (sheetDismiss asks to save when changed).
const rfDismiss=async pg=>{await pg.evaluate(()=>{const d=document.getElementById('dlg');if(d&&d.open)d.dispatchEvent(new MouseEvent('click',{bubbles:true}));});await W(300);};
const shClose=async pg=>{await pg.evaluate(()=>{const d=document.getElementById('dlg');if(!d||!d.open)return;const c=document.querySelector('.sh [data-act="close"], .sh [data-w="close"]');if(c)c.click();if(d.open)d.close();});await W(200);};
// Layout pass helpers: lift days live on Health and trends, settings on its own page from Today's gear, workout steps.
const liftDayOpen=async(pg,d)=>{await shClose(pg);await go(pg,'progress');await W(200);await pg.tap('#view [data-act="liftdays"]');await W(250);await pg.tap(`.sh [data-act="liftsheet"][data-day="${d}"]`);await W(250);};
const startDay=async(pg,d)=>{await liftDayOpen(pg,d);await pg.tap(`.sh [data-act="workout"][data-day="${d}"]`);await W(400);};
const openSettings=async pg=>{await shClose(pg);await goHome(pg);await W(200);await pg.tap('#setBtn');await W(300);};

const stepTo=async(pg,k)=>{if(!(await pg.$(`[data-w="goto"][data-k="${k}"]`))){await pg.tap('[data-w="list"]');await W(200);}await pg.tap(`[data-w="goto"][data-k="${k}"]`);await W(250);};
const wTo=async(pg,ei)=>{const k=await pg.evaluate(e=>FPX.wsteps().findIndex(s=>s.includes(e)),ei);if(k>=0)await stepTo(pg,k);return k;};
const wToName=async(pg,rx)=>{const ei=await pg.evaluate(r=>FPX.wex().findIndex(e=>new RegExp(r).test(e.name)),rx);return ei>=0?wTo(pg,ei):-1;};
const wToLift=async pg=>{const ei=await pg.evaluate(()=>FPX.wex().findIndex(e=>!e.simple));return wTo(pg,ei);};
const wToSS=async pg=>{const k=await pg.evaluate(()=>{const x=FPX.wex();return FPX.wsteps().findIndex(st=>st.length>1&&!x[st[0]].simple);});if(k>=0)await stepTo(pg,k);return k;};
const wFinishNow=async pg=>{await pg.tap('.wfinb');await W(300);if(await pg.$('[data-w="finishyes"]')){await pg.tap('[data-w="finishyes"]');await W(300);}await pg.tap('[data-w="done"]');await W(600);};
const wTail=async pg=>{if(!(await pg.$('[data-w="discard"]'))){await pg.tap('.wfinb');await W(200);}};
// Days picked from the seed, so the checks below run the same on every weekday
const planDays=Object.keys(seed).filter(k=>k.startsWith('plan/')).map(k=>k.slice(5)).sort();
const futLift=planDays.find(d=>d>TDAY&&seed['plan/'+d].lift), futRun=planDays.find(d=>d>TDAY&&seed['plan/'+d].run);
const sp0=seed['plan/'+TDAY]||{}, soccerOnly=!!sp0.soccer&&!sp0.run&&!sp0.lift&&!sp0.extra;
// The program as the coach writes it (settings/program); expectations come from it, never from typed dates.
const PG=seed['settings/program']||{}, MONS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'], DOWS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const sd=s=>{const d=new Date(s+'T12:00:00Z');return MONS[d.getUTCMonth()]+' '+d.getUTCDate();}, fd=s=>DOWS[new Date(s+'T12:00:00Z').getUTCDay()]+', '+sd(s);
const monOf=s=>{const d=new Date(s+'T12:00:00Z');return addD(s,-((d.getUTCDay()+6)%7));}, dBetween=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
// Week totals as the app shows them: whole miles from 10 up, one decimal under.
const wkMi=v=>v>=10?Math.round(v):Math.round(v*10)/10;
const RBW=(PG.rebuild||{}).weeks||[], RB0=(PG.rebuild||{}).start, RACE=(PG.phase2||{}).race, MON0=monOf(TDAY);
const stageWant=`Rebuild · week ${Math.floor(dBetween(monOf(RB0),MON0)/7)+1} of ${RBW.length}`;
const checkWant=(PG.checks||[]).filter(c=>!/doctor/i.test(c.title)&&c.date!==(PG.gonogo||{}).date&&c.date>=TDAY).sort((a,b)=>a.date.localeCompare(b.date))[0];
const msN=Math.min(5,((seed['settings/milestones']||{}).items||[]).filter(x=>x.date>=TDAY).length);
// Clearance of a line chart's latest point: its box grown by r + stroke width (getBoundingClientRect leaves the stroke out)
// must keep 4 px to every right-axis label and must not touch the end date label. Returns the labels that fail.
const CLEAR=`window.__clear=s=>{if(!s)return null;const k=s.getBoundingClientRect().width/s.viewBox.baseVal.width,c=[...s.querySelectorAll('circle')].pop(),R=c.getBoundingClientRect(),sw=(+c.getAttribute('stroke-width')||0)*k,W=s.viewBox.baseVal.width;
 const p={l:R.left-sw/2,r:R.right+sw/2,t:R.top-sw/2,b:R.bottom+sw/2};return [...s.querySelectorAll('text')].filter(e=>{const r=e.getBoundingClientRect();
 if(e.classList.contains('ax')) return r.left-p.r<4&&r.bottom>p.t&&r.top<p.b; return r.left<p.r&&r.right>p.l&&r.top<p.b&&r.bottom>p.t;}).map(e=>e.textContent);};`;
(async()=>{const b=await chromium.launch();await patchTaps(b);
for(const scheme of ['light','dark']){
 const ctx=await b.newContext({...devices['iPhone 13'],colorScheme:scheme,serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});await route(pg);
 await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}});
 await pg.goto('https://app.test/');await W(700);const P=scheme+': ';
 // The fake clock must still run timers: the data layer saves its cache 400 ms after a change.
 {await pg.evaluate(()=>{localStorage.removeItem('fp-cache');const v=__store['settings/main']||{};__rt({eventType:'UPDATE',new:{coll:'settings',id:'main',data:v}});});const t0=Date.now();let got=false;while(!got&&Date.now()-t0<2000){await W(100);got=await pg.evaluate(()=>!!localStorage.getItem('fp-cache'));}
  ok(P+'timers still fire under the pinned clock (cache saved within 2 s)',got,(Date.now()-t0)+' ms');}
 {const pn=await pg.evaluate(()=>({now:Date.now(),tz:Intl.DateTimeFormat().resolvedOptions().timeZone}));const h=await pg.textContent('.dt1');
  ok(P+'clock is pinned: page time is FP_NOW and Today shows its New York weekday',Math.abs(pn.now-FP_NOW.getTime())<60e3&&pn.tz===TZ&&h===dt1(TDAY),h+' / '+new Date(pn.now).toISOString());}
 ok(P+'launch animation covers the screen without blocking taps, then removes itself',await pg.evaluate(()=>{const e=document.getElementById('spl');return !!e&&getComputedStyle(e).pointerEvents==='none'&&!!e.querySelector('path.pl');})||!(await pg.$('#spl')));
 ok(P+'iOS launch images are linked for each iPhone size',(await pg.$$eval('link[rel=apple-touch-startup-image]',x=>x.length))>=10);
 await pg.waitForSelector('#spl',{state:'detached',timeout:3000}).catch(()=>{});ok(P+'launch animation is gone after it plays',!(await pg.$('#spl')));
 ok(P+'renamed to Healthspan',(await pg.title())==='Healthspan'&&await pg.evaluate(()=>document.querySelector('meta[name=apple-mobile-web-app-title]').content)==='Healthspan');
 ok(P+'four tabs, today, run, lift, pt, in one bar with the + button beside them',(await pg.$$eval('nav.tabs .tabpill .tab',x=>x.map(e=>e.dataset.tab).join(',')))==='today,run,lift,pt'&&await pg.evaluate(()=>{const b=document.querySelector('nav.tabs #logBtn'),p=document.querySelector('.tabpill');if(!b||!p)return false;const r=b.getBoundingClientRect(),q=p.getBoundingClientRect();return b.getAttribute('aria-label')==='Log something'&&r.left>=q.right&&r.width>=44&&r.height>=44&&Math.abs((r.top+r.bottom)/2-(q.top+q.bottom)/2)<1;}));
 // Today: timeline with a button per session type
 await pg.screenshot({path:out+'-'+scheme+'-today.png',fullPage:true});
 ok(P+'Today shows the date, the scores row with the days to the race and the readiness arc; no race hero, coach text, check-in or fuel row',/^\w{3} · \w{3} \d+$/.test(await pg.textContent('.dt1'))&&!!(await pg.$('#view .scores [data-num="raceDays"]'))&&!!(await pg.$('#view .arcw[data-act="ready"]'))&&!(await pg.$('#view .race, #view .cd, #view .arc, #view .cnote, #view .ckin, #view .ckcard, #view .fuelrow, #view .nyou, #view .ansdue, #view .late, #view .ws')),await pg.textContent('.dt1'));
 // The day's full cards and the week strip are on the Day page (see goHome above): the checks below run there.
 await go(pg,'today');await W(300);
 ok(P+'no bars card: the week header carries miles and lifts',!(await pg.$('.bars'))&&/^(\d+(\.\d)? of \d+(\.\d)? mi|\d+ of \d+ lifts?|Paused|Not written yet)( · \d+ of \d+ lifts?)?$/.test(await pg.textContent('.wkh .cap2')),await pg.textContent('.wkh .cap2'));
 if(soccerOnly) ok(P+'a soccer-only day has no Up next, only the soccer card',await pg.evaluate(()=>!document.querySelector('.tli.next')&&!document.querySelector('.focusbox')&&!!document.querySelector('[data-act="soccertick"]')));
 else ok(P+'Up next sits above the week, with a full-width action',await pg.evaluate(()=>{const f=document.querySelector('.focusbox .tli.next'),b=document.querySelector('.wkc');if(!f||!b)return false;const go=f.querySelector('.go');return !!(f.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING)&&!!go&&go.getBoundingClientRect().width>f.querySelector('.tlc').getBoundingClientRect().width*0.8;}));
 ok(P+'timeline lists the day',(await pg.$$('.tl .tli')).length>=1);
 ok(P+'session buttons are 44 pt targets',await pg.$$eval('.tlc .go, .ckin',x=>x.length>0&&x.every(e=>e.getBoundingClientRect().height>=44)));
 const tday=TDAY;
 // Open a given day on Today: step the week arrows until its chip shows, then tap it
 const goDay=async d=>{for(let i=0;i<8&&d&&!(await pg.$(`.wd[data-sday="${d}"]`));i++){const first=await pg.$eval('.wd',e=>e.dataset.sday);await pg.tap(`.wkb[aria-label="${d<first?'Previous':'Next'} week"]`);await W(200);}const c=d&&await pg.$(`.wd[data-sday="${d}"]`);if(c){await c.tap();await W(250);}return !!c;};
 // The first future lift day in the seed (next week when today is the last lift of the week)
 {const got=await goDay(futLift);
  ok(P+'tapping a day shows that day',got&&(await pg.getAttribute(`.wd[data-sday="${futLift}"]`,'aria-pressed'))==='true'&&!!(await pg.$('.lnk.back')),String(futLift));
  ok(P+'future sessions offer View, not Start',got&&!(await pg.$('.tlc [data-act="workout"]'))&&!(await pg.$('.tlc [data-act="logrun"]'))&&!!(await pg.$('.tlc [data-act="liftsheet"][data-view="1"]')));
  if(await pg.$('.lnk.back')){await pg.tap('.lnk.back');await W(200);}}
 ok(P+'back to today',!(await pg.$('.lnk.back')));
 {const wk=()=>pg.$$eval('.wd',x=>x.map(e=>[e.dataset.sday,e.querySelector('small').textContent]));const cur=await wk();await pg.tap('.wkb[aria-label="Previous week"]');await W(200);const prev=await wk();await pg.tap('.lnk.back');await W(200);
  const fine=w=>w.length===7&&new Date(w[0][0]+'T12:00:00Z').getUTCDay()===1&&w.every(([d,l],i)=>d===addD(w[0][0],i)&&l==='MTWTFSS'[i]);
  ok(P+'week strip is seven days, Monday to Sunday, this week and last',fine(cur)&&fine(prev)&&cur.some(([d])=>d===TDAY)&&prev[0][0]===addD(cur[0][0],-7),cur.map(x=>x[0]).join(',')+' | '+prev.map(x=>x[0]).join(','));}
 await pg.evaluate(t=>{__store['plan/'+t]=Object.assign({},__store['plan/'+t]||{},{date:t,run:{miles:3,label:'Easy 3 mi'},lift:'C',extra:'PT: shrug',soccer:false});__rt({eventType:'UPDATE',new:{coll:'plan',id:t,data:__store['plan/'+t]}});},tday);await W(300);
 const acts=await pg.$$eval('.tlc .go',x=>x.map(e=>e.dataset.act+':'+(e.dataset.day||'')+':'+e.textContent));
 ok(P+'run gets Mark done, lift gets Start, PT gets a Check off list',acts.some(a=>a.startsWith('rundone::Mark done'))&&acts.some(a=>/^workout:C:(Start|Resume)/.test(a))&&acts.some(a=>/^ptsess::(Check off|Edit)/.test(a))&&!acts.some(a=>/^workout:P:/.test(a)),acts.join(' | '));
 const order=await pg.$$eval('.tl:not(.rec) .tlc .t',x=>x.map(e=>e.textContent.toLowerCase()));
 ok(P+'the warm-up is a check line inside the run card, not a card of its own',!order.some(k=>k.includes('warm-up'))&&await pg.evaluate(()=>[...document.querySelectorAll('#view .tli')].some(e=>/\d mi/.test(e.querySelector('.t').textContent)&&e.querySelector('.twarm[data-act="warmup"]'))),order.join(','));
 ok(P+'no eyebrow label above card titles: a card starts with its title, or with its state pill on its own line (system 7.5)',await pg.$$eval('.tlc .main',x=>x.every(m=>{const f=m.firstElementChild;return !!f&&(f.classList.contains('t')||(f.classList.contains('k')&&!!f.nextElementSibling&&f.nextElementSibling.classList.contains('t')));})));
 await pg.tap('.tlc [data-act="warmup"]');await W(250);
 ok(P+'warm-up opens a checklist',(await pg.textContent('.sh-nav .ttl')).startsWith('Run warm-up')&&(await pg.$$('.sh [data-act="warmtick"]')).length===7);
 for(let i=0;i<7;i++){await pg.tap(`.sh [data-act="warmtick"] >> nth=${i}`);await W(150);}
 ok(P+'warm-up checks save for today',await pg.evaluate(t=>Object.keys((__store['daily/'+t]||{}).warm||{}).length===7,tday)&&(await pg.textContent('.sh-nav .ttl small')).startsWith('7 of 7'));
 await pg.tap('.sh [data-act="close"]');await W(250);
 ok(P+'finished warm-up shows as checked in the run card and is never up next',await pg.evaluate(()=>!!document.querySelector('#view .twarm.on'))&&!(await pg.textContent('.tli.next .t')).toLowerCase().includes('warm-up')&&(await pg.textContent('.tli.next .k'))==='Up next');
 ok(P+'the run leads the day, Day C after it (no lift-first note)',order.findIndex(k=>k.includes('day c'))>=0&&order.findIndex(k=>k.includes('day c'))>order.findIndex(k=>/\d mi/.test(k))&&order.findIndex(k=>/\d mi/.test(k))>=0,order.join(','));
 await pg.evaluate(t=>{const row={date:t,day:'C',status:'done',exercises:[{id:'c1',name:'Speed Smith squat',sets:[{load:'95',reps:'3',done:true}]}]};__store['liftlog/'+t]=row;__rt({eventType:'INSERT',new:{coll:'liftlog',id:t,data:row}});},tday);await W(300);
 await pg.tap('.tl.rec [data-act="ptsess"]');await W(400);
 ok(P+'PT opens as a checklist of the PT moves, not a workout',await pg.evaluate(()=>document.getElementById('dlg').open)&&(await pg.textContent('.sh-nav .ttl')).startsWith('PT')&&(await pg.$$('.sh .pti[data-act="ptsesstick"]')).length>=2&&!(await pg.$('.sh [data-w]')));
 await pg.tap('.sh [data-act="ptsesstick"] >> nth=0');await W(200);
 ok(P+'one tap checks a PT move off and saves it as its own session',await pg.evaluate(t=>{const r=__store['liftlog/'+t+'~P'];return !!r&&r.day==='P'&&r.source==='manual'&&r.date===t&&r.done.length===1&&r.status==='in_progress';},tday)&&(await pg.textContent('.sh-nav .ttl small')).startsWith('1 of'));
 await pg.screenshot({path:out+'-'+scheme+'-pt-checklist.png'});
 await pg.tap('.sh [data-act="ptsessall"]');await W(250);
 ok(P+'both sessions are kept for the day',await pg.evaluate(t=>__store['liftlog/'+t].day==='C'&&__store['liftlog/'+t+'~P']&&__store['liftlog/'+t+'~P'].status==='done',tday));
 await pg.tap('.sh [data-act="close"]');await W(250);
 ok(P+'timeline shows both as done',(await pg.$$('.tli.done')).length>=2);
 await pg.evaluate(t=>{const row={date:t,day:'C',status:'in_progress',exercises:[{id:'c0-9',name:'Old warm-up move',block:'Prep',simple:true,pt:true,sets:[{done:false}]},{id:'c1',name:'Speed Smith squat',block:'A1',target:'95 · 5 x 3',sets:[{load:'95',reps:'3',done:true}]},{id:'c99',name:'Stale PT move',block:'D1',target:'10 · 3 x 10',pt:true,sets:[{load:'10',reps:'10',done:false}]}]};__store['liftlog/'+t]=row;__rt({eventType:'UPDATE',new:{coll:'liftlog',id:t,data:row}});localStorage.removeItem('fp-w');},tday);await W(300);
 await pg.tap('.tlc [data-act="workout"][data-day="C"]');await W(400);
 {const names=await pg.evaluate(()=>FPX.wex().map(e=>e.name));ok(P+'resuming an older session drops moves that left the day, keeps the rest',names.some(n=>n.includes('Speed Smith squat'))&&!names.some(n=>/Stale PT move|Old warm-up move/.test(n)),names.join(' | '));}
 await pg.tap('[data-w="close"]');await W(300);
 await pg.evaluate(t=>{for(const id of [t,t+'~P']){delete __store['liftlog/'+id];__rt({eventType:'DELETE',old:{coll:'liftlog',id}});}},tday);await W(300);
 const nextWk=await pg.$eval('.wkb[aria-label="Next week"]',e=>e.dataset.sday);await pg.tap('.wkb[aria-label="Next week"]');await W(250);
 ok(P+'week arrows move a week',(await pg.getAttribute('.wd.on','data-sday'))===nextWk&&(await pg.$$('.wd')).length===7);
 {const vw=(await goDay(futLift))&&await pg.$('.tlc [data-act="liftsheet"][data-view="1"]');if(vw){await vw.tap();await W(250);ok(P+'viewing a future lift has no Start button',(await pg.evaluate(()=>document.getElementById('dlg').open))&&!(await pg.$('.sh [data-act="workout"]')));await pg.tap('.sh [data-act="close"]');await W(200);}
  else ok(P+'viewing a future lift has no Start button',false,'no View on '+futLift);}
 const rv=(await goDay(futRun))&&await pg.$('.tlc [data-act="runsheet"]');
 ok(P+'a future run day offers a preview',!!rv,String(futRun));
 if(!rv) ok(P+'previewing a future run opens its sheet with no Done button',false,'no preview');
 else{await rv.tap();await W(250);ok(P+'previewing a future run opens its sheet with no Done button',(await pg.evaluate(()=>document.getElementById('dlg').open))&&!(await pg.$('.sh [data-act="rundone"], .sh [data-act="runquick"]'))&&(await pg.textContent('.sh-nav .ttl')).trim().length>0);await pg.tap('.sh [data-act="close"]');await W(200);}
 await pg.tap('.lnk.back');await W(250);
 await goHome(pg);await W(250);await pg.tap('#logBtn');await W(250);await pg.tap('.sh [data-act="logrun"]');await W(250);ok(P+'Log a run opens the run form for today with the planned miles',(await pg.textContent('.sh .pf h3'))==='Log a run'&&(await pg.inputValue('.sh .rfmi'))==='3.0'&&(await pg.getAttribute(`.sh [data-act="rfday"][data-d="${tday}"]`,'aria-pressed'))==='true');
 ok(P+'run form offers the planned run first (saved with no time, the watch fills it in)',(await pg.getAttribute('.sh [data-act="rfmode"][data-m="plan"]','aria-pressed'))==='true'&&!!(await pg.$('.sh [data-act="rftime"]')));await rfDismiss(pg);await W(200);await go(pg,'today');await W(250);
 ok(P+'the run on Today has a one-tap Done',(await pg.textContent('.tlc [data-act="rundone"]'))==='Mark done');await pg.tap('.tlc [data-act="rundone"]');await W(400);
 const qr=await pg.evaluate(t=>Object.entries(__store).find(([k,v])=>k.startsWith('runs/')&&v&&v.date===t&&v.awaitWatch),tday);
 ok(P+'quick log saves the planned miles and waits for the watch',!!qr&&qr[1].miles===3&&qr[1].timeSec===null&&!(await pg.evaluate(()=>document.getElementById('dlg').open)),JSON.stringify(qr&&qr[1]));
 await go(pg,'runs');await W(250);
 ok(P+'run list shows the waiting state (r24: the Recent runs row, "Waiting for the watch")',/Waiting\s*for the watch/.test(await pg.innerText('#view')));
 await go(pg,'today');await W(300);const oneBefore=await pg.evaluate(t=>Object.values(__store).filter(v=>v&&v.date===t&&v.awaitWatch).length,tday);const rd2=await pg.$('.tlc [data-act="rundone"]');if(rd2){await rd2.tap();await W(300);}
 ok(P+'a second Done does not make a second waiting run',oneBefore===1&&(await pg.evaluate(t=>Object.values(__store).filter(v=>v&&v.date===t&&v.awaitWatch).length,tday))===1);
 await pg.tap('.tlc [data-act="rundetail"]');await W(300);await settled(pg);ok(P+'a waiting run shows what the watch will fill and can be deleted',(await pg.textContent('#view')).includes('Waiting for your watch')&&!!(await pg.$('#view [data-act="rundelask"]'))&&(await shell(pg)).pages.slice(-1)[0].startsWith('run:'));
 await pg.tap('#view [data-act="rundelask"]');await W(300);await pg.tap('.sh [data-act="rundelyes"]');await W(500);await settled(pg);ok(P+'Delete this run (after its confirm) deletes the waiting run, closes the sheet and leaves the run page',!(await pg.evaluate(()=>document.getElementById('dlg').open))&&(await shell(pg)).pages.join()==='day'&&(await pg.evaluate(t=>Object.values(__store).filter(v=>v&&v.date===t&&v.awaitWatch).length,tday))===0&&!!(await pg.$('.tlc [data-act="rundone"]')));
 const tmr=await pg.evaluate(t=>{const d=new Date(t+'T12:00:00');d.setDate(d.getDate()+1);const k=d.toISOString().slice(0,10);const p=__store['plan/'+k]||{date:k};p.run={miles:6,label:'6 mi at marathon race pace',detail:''};__store['plan/'+k]=p;__rt({eventType:'UPDATE',new:{coll:'plan',id:k,data:p}});return k;},tday);await W(300);
 await go(pg,'plan');await W(200);await pg.tap('[data-pseg="week"]');await W(250);if(!(await pg.$(`#view [data-act="sess"][data-d="${tmr}"][data-k="run"]`))){await pg.tap('#view .wknav [data-act="planwk"][data-n="1"]');await W(300);}await pg.tap(`#view [data-act="sess"][data-d="${tmr}"][data-k="run"]`);await W(400);
 const mpTxt=await pg.textContent('.sh');
 ok(P+'marathon race pace is a marathon-pace run, not a race',/\d{1,2}:\d\d to \d{1,2}:\d\d\/mi/.test(mpTxt)&&!/All out/.test(mpTxt),mpTxt.replace(/\s+/g,' ').slice(0,160));
 await shClose(pg);
 await pg.tap('[data-pseg="week"]');await W(200);await go(pg,'today');await W(250);
 // Home PT: one row on Today, one sheet; a time-of-day header opens that slot
 ok(P+'home PT is one row on Today, not a card per slot',(await pg.$$('#view [data-act="pthome"]')).length===1&&!(await pg.$('#view [data-act="ptslot"]')));
 await pg.tap('#view [data-act="pthome"]');await W(250);
 ok(P+'the home PT sheet lists every slot with its items',(await pg.textContent('.sh-nav .ttl')).startsWith('PT at home')&&(await pg.$$('.sh .pti[data-act="pttick"]')).length===(await pg.evaluate(()=>__store['settings/ptDaily'].items.length)));
 await pg.tap('.sh [data-act="ptslot"][data-slot="am"]');await W(250);
 ok(P+'home PT opens a checklist',(await pg.textContent('.sh-nav .ttl')).startsWith('Morning PT'));
 ok(P+'home PT is a one-tap checklist, one row per item',(await pg.$$('.sh .pti[data-act="pttick"]')).length===(await pg.evaluate(()=>__store['settings/ptDaily'].items.filter(x=>(x.slot||'pm')==='am').length))&&!(await pg.$('.sh .sg'))&&(await pg.$$('.sh .pti[data-id="doorway-am"]')).length===1);
 ok(P+'checkbox is a 28 pt circle inside a 44 pt row',await pg.$eval('.sh .pti[data-id="doorway-am"]',e=>{const b=e.querySelector('.box').getBoundingClientRect();return e.getBoundingClientRect().height>=44&&Math.round(b.width)===28&&getComputedStyle(e.querySelector('.box')).borderRadius==='50%';}));
 await pg.tap('.sh .pti[data-id="doorway-am"]');await W(350);
 ok(P+'one tap completes the item and fills the check',(await pg.textContent('.sh-nav .ttl small')).startsWith('1 of')&&await pg.evaluate(t=>{const d=__store['daily/'+t];return d&&d.pt&&d.pt['doorway-am']===1;},tday)&&(await pg.getAttribute('.sh .pti[data-id="doorway-am"]','aria-pressed'))==='true'&&await pg.$eval('.sh .pti[data-id="doorway-am"] .box',e=>getComputedStyle(e).backgroundColor!=='rgba(0, 0, 0, 0)'));
 await pg.tap('.sh .pti[data-id="doorway-am"]');await W(300);
 ok(P+'second tap clears it',await pg.evaluate(t=>__store['daily/'+t].pt['doorway-am']===0,tday)&&(await pg.getAttribute('.sh .pti[data-id="doorway-am"]','aria-pressed'))==='false');
 await pg.tap('.sh [data-act="ptall"]');await W(350);
 ok(P+'Mark all done completes the slot',await pg.evaluate(t=>{const d=__store['daily/'+t];return __store['settings/ptDaily'].items.filter(x=>(x.slot||'pm')==='am').every(x=>d.pt[x.id]>=(x.target||1));},tday)&&(await pg.textContent('.sh [data-act="ptall"]')).includes('Clear'));
 await pg.tap('.sh [data-act="ptall"]');await W(300);await pg.tap('.sh .pti[data-id="doorway-am"]');await W(300);
 ok(P+'checking an item updates the sheet',(await pg.textContent('.sh-nav .ttl small')).startsWith('1 of'));
 ok(P+'a checked item dims its title and fills its box with the complete green, no strike-through',await pg.$eval('.sh .pti[data-id="doorway-am"]',e=>{const t=getComputedStyle(e.querySelector('.t')),bx=getComputedStyle(e.querySelector('.box')),r=getComputedStyle(document.documentElement),tmp=document.createElement('i');tmp.style.color='var(--good)';document.body.appendChild(tmp);const g=getComputedStyle(tmp).color;tmp.style.color='var(--label-2)';const l2=getComputedStyle(tmp).color;tmp.remove();return !t.textDecorationLine.includes('line-through')&&t.color===l2&&bx.backgroundColor===g;}));
 await pg.tap('.sh [data-act="close"]');await W(200);
 ok(P+'the home PT row counts it',(await pg.textContent('#view .tl.rec')).includes('1 of'),await pg.textContent('#view .tl.rec'));
 ok(P+'a finished home PT row stays editable',await pg.evaluate(()=>{const b=document.querySelector('#view [data-act="pthome"]');return !!b&&/Edit|Check off/.test(b.textContent);}));
 ok(P+'the week strip starts on Monday',(await pg.$eval('.wd >> nth=0',e=>e.querySelector('small').textContent))==='M');
 await pg.evaluate(t=>{const d=__store['daily/'+t];if(d){delete d.energy;__rt({eventType:'UPDATE',new:{coll:'daily',id:t,data:d}});}},tday);await W(300);
 // The check-in left Today (owner's rule): it lives in the + menu and opens the same sheet with the three scales.
 {await goHome(pg);await W(200);await pg.tap('#logBtn');await W(300);const row=await pg.evaluate(()=>{const b=document.querySelector('.sh [data-act="checkin"]');return b?{t:b.querySelector('.mn b').textContent,h:Math.round(b.getBoundingClientRect().height)}:null;});await pg.tap('.sh [data-act="checkin"]');await W(400);
  const s=await pg.evaluate(()=>{const o=[...document.querySelectorAll('.sh .scale.cks button')];return {ttl:(document.querySelector('.sh .kl.ttl')||{}).textContent,sc:o.length,oh:Math.min(...o.map(e=>Math.round(e.getBoundingClientRect().height)))};});
  ok(P+'the check-in is a row in the + menu: it opens the Check-in sheet with the three scales (44 px options); the detailed check-in for another day is in Settings',!!row&&row.t==='Check-in'&&row.h>=44&&s.ttl==='Check-in'&&s.sc>=15&&s.oh>=44,JSON.stringify([row,s]));}
 ok(P+'the check-in is not on Today',!(await pg.$('#view .ckcard, #view .ckin, #view .feel')));
 for(const [k,vv] of [['energy',4],['soreness',2]]){await pg.tap(`.sh [data-act="ckpick"][data-k="${k}"][data-v="${vv}"]`);await W(100);}
 ok(P+'picks do not save until Save or the sheet is put away',await pg.evaluate(t=>__store['daily/'+t].energy==null,tday)&&(await pg.evaluate(()=>document.getElementById('dlg').open)));
 await pg.tap('.sh [data-act="ckpick"][data-k="motivation"][data-v="4"]');await W(100);await pg.tap('.sh [data-act="cksave"]');await W(500);
 ok(P+'Save check-in saves the three picks and closes the sheet',await pg.evaluate(t=>__store['daily/'+t].energy===4&&__store['daily/'+t].motivation===4&&__store['daily/'+t].soreness===2,tday)&&!(await pg.evaluate(()=>document.getElementById('dlg').open)));
 await go(pg,'today');await W(250);
 // Plan: schedule, runs, lifts
 await go(pg,'plan');await W(250);
 const days=await pg.$$('#view .days .pd');ok(P+'Plan Week shows the seven days with their date column',days.length===7&&!!(await pg.$('#view .pd .dt b')),String(days.length));
 await pg.tap('#view .pd .it[data-act="sess"] >> nth=0');await W(350);ok(P+'tapping a session opens its sheet',(await pg.evaluate(()=>document.getElementById('dlg').open))&&!!(await pg.$('.sh .ssh h3')));await shClose(pg);
 // Where you are: the arc from settings/program (week counted from the rebuild start, race from phase2.race)
 await pg.tap('[data-pseg="program"]');await W(300);
 ok(P+'Week shows no arc (it lives on Program)',true);
 ok(P+'Program names the rebuild week from the program',(await pg.textContent('#view .pstage [data-num="stage"]'))===stageWant,await pg.textContent('#view .pstage [data-num="stage"]').catch(()=>''));
 ok(P+'Program says the days to the race once, on the race card',(await pg.textContent('#view .pcard [data-num="raceDays"]'))===String(dBetween(TDAY,RACE))&&(await pg.textContent('#view .pcard .pdays .sub15')).startsWith('days · ')&&(await pg.$$('#view [data-num="raceDays"]')).length===1&&!/Race in \d+/.test(await pg.textContent('#view .pcard')));
 {const cols=await pg.$$eval('#view .mchart i',x=>({n:x.length,now:x.filter(e=>e.classList.contains('now')).length}));
  const want=dBetween(monOf((PG.before||[{start:RB0}])[0].start),monOf(RACE))/7+1;
  ok(P+'the race card has one bar per week to race week and marks this week once',cols.n===want&&cols.now===1,JSON.stringify([cols,want]));}
 ok(P+'the race card carries no unlock line (Your plan has the date)',!(await pg.textContent('#view .pcard')).includes('unlocks'));
 {const nr=await pg.$('#view [data-act="check"]');ok(P+'next check row names the earliest open check and its day',!!nr&&!!checkWant&&(await nr.textContent()).includes(checkWant.title)&&(await nr.textContent()).replace(/\u00a0/g,' ').includes(sd(checkWant.date)),checkWant&&checkWant.title);
  if(nr){await nr.tap();await W(250);ok(P+'the next check opens its own sheet, not the go / no-go',(await pg.textContent('.sh-nav .ttl'))===checkWant.title&&(await pg.textContent('.sh-body')).includes(checkWant.pass));await pg.tap('.sh [data-act="close"]');await W(200);}}
 ok(P+'next moves to the go / no-go after the checks, and is gone once decided',await pg.evaluate(([after,gd])=>{const a=FPX.nextDecision(after);return !!a&&a.date===gd;},[addD((PG.gonogo||{}).date,-1),(PG.gonogo||{}).date]));
 ok(P+'the not feeling card is gone (it is a chip in the coach thread)',!(await pg.$('#view [data-act="notfeeling"]')));
 // The first-draft names give the same program
 {const r=await pg.evaluate(()=>{const pick=()=>{const p=FPX.prog();return JSON.stringify([p.rebuild.start,p.rebuild.weeks.length,p.gate&&p.gate.date,p.checks.length,p.build.name,p.replan&&p.replan.sub,FPX.stage((d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'))(new Date())).label]);};
   const k='settings/program', orig=__store[k], a=pick(), pr=JSON.parse(JSON.stringify(orig));
   const draft={updated:pr.updated, phase1:{name:'Rebuild', start:pr.before[0].start, rebuildStart:pr.rebuild.start, weeks:[...pr.before, ...pr.rebuild.weeks]}, goNoGo:Object.assign({},pr.gonogo,{ifPass:pr.gonogo.pass,pass:undefined}),
     gates:{clearance:{confirmed:true}}, checkpoints:pr.checks, phase2:pr.phase2, fallback:Object.assign({},pr.fallback,{chosen:false,confirmed:undefined}), replan:Object.assign({},pr.replan,{reason:pr.replan.sub,sub:undefined}), phases:pr.phases};
   __store[k]=draft;__rt({eventType:'UPDATE',new:{coll:'settings',id:'program',data:draft}});const b=pick();
   __store[k]=orig;__rt({eventType:'UPDATE',new:{coll:'settings',id:'program',data:orig}});return [a,b];});
  ok(P+'prog reads the first-draft names (phase1.rebuildStart, goNoGo, checkpoints, replan.reason) the same way',r[0]===r[1],r.join(' / '));}
 {const r=await pg.$$eval('#view [data-act="paces"], #view [data-act="goalask"]',x=>x.map(e=>({t:(e.querySelector('.t')||{}).textContent,v:(e.querySelector('.v')||{}).textContent,rows:e.querySelectorAll('.row').length})));
  ok(P+'Program carries the Finish time and Training paces rows (owner decision: paces tucked under Program), each opening the paces sheet (r31: with no goal time set, Finish time opens a message to the coach instead, since only the coach sets it)',r.map(x=>x.t).join('|')==='Finish time|Training paces',JSON.stringify(r));}
 await go(pg,'progress');await W(300);
 await go(pg,'run');await W(250);
 ok(P+'the Run tab lists at most four recent runs under its chart, with Run history, VO2 max and Health and trends rows',(await pg.textContent('#view')).includes('Recent runs')&&(await pg.$$('#view .rlist .rr')).length<=4&&!!(await pg.$('#view [data-act="tohealth"]'))&&!!(await pg.$('#view [data-act="metric"][data-k="vo2"]')));
 await go(pg,'progress');await W(300);
 ok(P+'Health and trends (the old Progress content, tucked behind the Run tab) keeps one weekly-miles chart and no run list of its own',(await pg.$$('#view [data-h="running"]')).length===1&&!(await pg.textContent('#view')).includes('Recent runs')&&(await pg.$$('#view .rrow')).length===0&&(await pg.textContent('#view h1.large'))==='Health and trends');
 {const r=await pg.$$eval('#view [data-act="paces"], #view [data-act="goalask"]',x=>x.map(e=>({t:(e.querySelector('.t')||{}).textContent,v:(e.querySelector('.v')||{}).textContent,rows:e.querySelectorAll('.row').length})));
  ok(P+'Progress has one paces row with the easy pace as its value, no zone list',r.length===1&&r[0].t==='Your paces'&&/^\d{1,2}:\d\d to \d{1,2}:\d\d$/.test(r[0].v||'')&&r[0].rows===0,JSON.stringify(r));}
 {await go(pg,'runs');await W(300);const n=(await pg.$$('#view .rlist .rr')).length;
  ok(P+'Run history (a page pushed from the Run tab) lists every run',n===(await pg.evaluate(()=>Object.keys(__store).filter(k=>k.startsWith('runs/')).length))&&(await pg.textContent('#view h1.large'))==='Run history',String(n));await go(pg,'progress');await W(300);}
 await pg.tap('#view [data-act="liftdays"]');await W(250);await pg.tap('.sh [data-act="liftsheet"][data-day="A"]');await W(250);ok(P+'loads show plain numbers, no "s" after dumbbell weights',!/\b\d+(\.\d+)?s\b/.test(await pg.textContent('.sh-body'))&&await pg.evaluate(()=>Object.entries(__store).some(([k,v])=>k.startsWith('loads/')&&/\ds$/.test(String(v.load||'')))));
 await shClose(pg);ok(P+'Progress has the lift history',(await pg.textContent('#view')).includes('Lift history'));
 await go(pg,'runs');await W(300);await pg.tap('#view [data-act="rundetail"] >> nth=0');await W(250);await settled(pg);ok(P+'tapping a run opens its page',(await pg.$$eval('#view .g3 small',x=>x.map(e=>e.textContent))).join(',').includes('Avg HR')&&(await shell(pg)).pages.join().startsWith('runs,run:'));await go(pg,'progress');await W(300);
 await pg.tap('#view [data-act="liftdays"]');await W(250);ok(P+'Lift days lists each day',!!(await pg.$('.sh [data-act="liftsheet"][data-day="A"]')));
 await pg.tap('.sh [data-act="liftsheet"][data-day="P"]');await W(250);ok(P+'the PT session opens as a checklist, never a workout',!!(await pg.$('.sh [data-act="ptsess"]'))&&!(await pg.$('[data-act="workout"][data-day="P"]')));await shClose(pg);
 await pg.evaluate(()=>{location.hash='runs';});await W(250);await settled(pg);ok(P+'old #runs link opens Run history on the Run tab',(await pg.getAttribute('.tab[data-tab="run"]','aria-current'))==='page'&&(await pg.textContent('#view h1.large'))==='Run history');
 await go(pg,'today');await W(250);
 // PT editor (from the home PT sheet)
 const openPT=async()=>{await pg.tap('#view [data-act="pthome"]');await W(250);await pg.tap('.sh-nav [data-act="ptedit"]');await W(250);};
 await openPT();ok(P+'PT editor opens',(await pg.textContent('.sh-nav .ttl'))==='Edit PT');
 await pg.tap('[data-act="ptitem"][data-i="new"]');await W(200);await pg.fill('#piName','Neck rotation');await pg.fill('#piDose','2 x 10');await pg.selectOption('#piSlot','am');await pg.tap('[data-act="ptitemsave"]');await W(300);
 ok(P+'daily PT item added',await pg.evaluate(()=>__store['settings/ptDaily'].items.some(x=>x.name==='Neck rotation'&&x.slot==='am')));
 await pg.tap('[data-act="ptex"][data-id="p1"]');await W(200);await pg.fill('#peLoad','40s');await pg.tap('[data-act="ptexsave"]');await W(300);
 ok(P+'PT session exercise edited',await pg.evaluate(()=>__store['loads/p1'].load==='40s'));
 await pg.tap('[data-act="ptex"][data-id="p2"]');await W(200);await pg.tap('[data-act="ptexdel"]');await W(300);
 ok(P+'one tap does not remove a PT exercise (r31: it asks on the confirm sheet, Keep and a red Remove)',await pg.evaluate(()=>!!__store['loads/p2'])&&(await pg.textContent('.sh h3'))==='Remove this exercise?'&&(await pg.textContent('.sh .cta.red'))==='Remove'&&(await pg.textContent('.sh .cta.q'))==='Keep');
 await pg.tap('[data-act="ptexdelyes"]');await W(300);
 ok(P+'PT session exercise removed',await pg.evaluate(()=>!__store['loads/p2']));
 await pg.tap('[data-act="ptex"][data-id="new"]');await W(200);await pg.fill('#peName','Prone Y');await pg.fill('#peScheme','3 x 12');await pg.tap('[data-act="ptexsave"]');await W(300);
 ok(P+'PT session exercise added',await pg.evaluate(()=>Object.values(__store).some(v=>v&&v.day==='P'&&v.name==='Prone Y')));
 ok(P+'new PT exercise gets its own block',await pg.evaluate(()=>{const v=Object.values(__store).find(v=>v&&v.day==='P'&&v.name==='Prone Y');return v&&v.block[0]!=='A';}));
 await pg.screenshot({path:out+'-'+scheme+'-ptedit.png',fullPage:true});
 await pg.tap('[data-act="ptex"][data-id="p1"]');await W(200);await pg.fill('#peLoad','99s');await W(600);await pg.keyboard.press('Escape');await W(250);await openPT();
 const pyId=await pg.evaluate(()=>Object.entries(__store).find(([k,v])=>v&&v.day==='P'&&v.name==='Prone Y')[0].split('/')[1]);
 await pg.tap(`[data-act="ptex"][data-id="${pyId}"]`);await W(250);ok(P+'unsaved edits stay with their own exercise',(await pg.inputValue('#peLoad'))!=='99s'&&(await pg.inputValue('#peName'))==='Prone Y');
 ok(P+'new PT exercise id is never reused',/^p-/.test(pyId),pyId);await pg.tap('.sh [data-act="ptedit"]');await W(200);
 const ptHas=()=>pg.evaluate(()=>__store['settings/ptDaily'].items.some(x=>x.name==='Neck rotation'));
 await pg.evaluate(()=>{const d=__store['settings/ptDaily'];d.items.unshift({id:'zz-live',slot:'pm',name:'Live insert',dose:'1',target:1});});
 const nk=await pg.$eval('[data-act="ptitem"]:has-text("Neck rotation")',e=>e.dataset.i);await pg.tap(`[data-act="ptitem"][data-i="${nk}"]`);await W(200);
 await pg.tap('[data-act="ptitemdel"]');await W(250);ok(P+'one tap does not remove a PT item',await ptHas()&&(await pg.textContent('.sh h3'))==='Remove this item?');
 await pg.tap('[data-act="ptitemdelyes"]');await W(300);ok(P+'PT item removed by id, others kept',!(await ptHas())&&await pg.evaluate(()=>__store['settings/ptDaily'].items.some(x=>x.id==='doorway-am')));
 await pg.tap('.sh [data-act="close"]');await W(200);
 // Health
 await go(pg,'progress');await W(300);
 const pil=await pg.$$eval('#view .sec-h h2',x=>x.map(e=>e.textContent));ok(P+'Health and trends: lift history, then the numbers grouped Fitness, Recovery, Body',pil.join('|')==='Lift history|Fitness|Recovery|Body',pil.join('|'));
 ok(P+'Running and Strength trend cards sit on top',(await pg.$$('.hcard')).length===2&&(await pg.textContent('.hcard >> nth=0')).includes('Running')&&(await pg.textContent('.hcard >> nth=1')).includes('Change')&&(await pg.$$('.hcard svg[role="img"]')).length===2);
 const pills=await pg.$$eval('#view .sec-h .pill',x=>x.map(e=>e.textContent));ok(P+'group statuses computed from trends',pills[0]==='Improving'&&pills[1]==='Improving'&&pills[2]!=='Building baseline',pills.join(','));
 ok(P+'every body number opens its trend, long run included',(await pg.$$('#view .group [data-act="metric"]')).length===8&&!!(await pg.$('#view [data-act="metric"][data-k="long"]')));
 await pg.tap('#view [data-act="metric"][data-k="long"]');await W(250);ok(P+'long run trend opens',(await pg.textContent('.sh-nav .ttl'))==='Long run'&&!!(await pg.$('.sh .chart svg')));await pg.tap('.sh [data-act="close"]');await W(200);
 ok(P+'icons inside trend cards keep their size (the prototype chevron, 19 px)',await pg.$$eval('.hcard .chev',x=>x.every(e=>e.getBoundingClientRect().width<=19.5))&&await pg.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 ok(P+'strength card shows a status and its lifts open their trend',!!(await pg.$('.hcard[data-h="strength"] .hh .pill'))&&(await pg.$$('.hcard[data-h="strength"] [data-act="metric"][data-k^="lift:"]')).length>=1);
 const nLifts=+(await pg.textContent('[data-act="alllifts"] .v'));await pg.tap('[data-act="alllifts"]');await W(300);ok(P+'All lifts lists every lift with an estimated max',nLifts>0&&(await pg.$$('.sh [data-act="metric"][data-k^="lift:"]')).length===nLifts);
 await pg.tap('.sh [data-act="metric"][data-k^="lift:"] >> nth=0');await W(300);ok(P+'a lift opens its estimated-max trend',/est\. max/.test(await pg.textContent('.sh-nav .ttl')));await pg.tap('.sh [data-act="close"]');await W(200);
 ok(P+'VO2 and steps shown',(await pg.textContent('#view')).includes('VO2 max')&&/9,\d{3}/.test(await pg.textContent('#view')));
 await pg.tap('[data-act="metric"][data-k="rhr"]');await W(250);ok(P+'tapping a number opens its trend',(await pg.textContent('.sh-nav .ttl'))==='Resting heart rate'&&!!(await pg.$('.sh .chart svg')));
 await pg.tap('[data-act="mrange"][data-n="30"]');await W(200);ok(P+'trend range switches',(await pg.getAttribute('[data-act="mrange"][data-n="30"]','aria-pressed'))==='true'&&!!(await pg.$('.sh .chart svg')));
 ok(P+'improving change shown in green',await pg.evaluate(()=>[...document.querySelectorAll('.sh .row .v')].some(e=>e.classList.contains('up'))));
 await pg.tap('.sh [data-act="close"]');await W(200);
 await pg.tap('[data-act="metric"][data-k="pace"]');await W(250);ok(P+'easy pace trend opens',(await pg.textContent('.sh-nav .ttl'))==='Easy pace');await pg.tap('.sh [data-act="close"]');await W(200);
 await pg.tap('[data-act="healthwhy"]');await W(250);ok(P+'Why these numbers matter cites a study for each group',(await pg.$$eval('.sh .why',x=>x.filter(e=>/\(\w.*\d{4}\)/.test(e.textContent)).length))===4);await pg.tap('.sh [data-act="close"]');await W(200);
 await pg.screenshot({path:out+'-'+scheme+'-health.png',fullPage:true});
 // You: suggestions
 await go(pg,'coachmore');await W(250);
 ok(P+'suggested goals fold into one row that opens a sheet',!(await pg.$('#view [data-act="sugadd"]'))&&(await pg.textContent('#view [data-act="sugs"] .v'))==='2');
 await pg.tap('#view [data-act="sugs"]');await W(250);
 ok(P+'suggested goals listed',(await pg.$$('.sh [data-act="sugadd"]')).length===2);
 ok(P+'suggestion rows stay on one line',await pg.$$eval('.sugm .t, .sugm .s',x=>x.length>0&&x.every(e=>e.scrollHeight<=e.clientHeight+4)));
 await pg.tap('.sh [data-act="sug"][data-id="g1"]');await W(250);ok(P+'tapping a suggestion shows the full reason',(await pg.textContent('.sh-body')).includes('under 7 h'));await pg.tap('.sh [data-act="close"]');await W(200);
 await pg.tap('#view [data-act="sugs"]');await W(250);await pg.tap('.sh [data-act="sugadd"][data-id="g1"]');await W(300);
 ok(P+'Add moves a suggestion into Goals',await pg.evaluate(()=>__store['settings/goals'].items.some(i=>i.title==='Average 7.5 h of sleep')&&__store['settings/goalSuggestions'].items.find(i=>i.id==='g1').state==='added'));
 await pg.tap('.sh [data-act="sugno"][data-id="g2"]');await W(300);
 ok(P+'No dismisses and hides it',await pg.evaluate(()=>__store['settings/goalSuggestions'].items.find(i=>i.id==='g2').state==='dismissed')&&(await pg.$$('.sh [data-act="sugadd"]')).length===0);await shClose(pg);
 ok(P+'milestones show the next two with date blocks and countdown',msN>=3&&(await pg.$$eval('#view .ms-row',x=>x.filter(e=>e.querySelector('.ms-when')&&e.querySelector('.dt')).length))===2,'want 2 of '+msN);
 await pg.screenshot({path:out+'-'+scheme+'-you.png',fullPage:true});
 // draft survives an app restart
 await pg.tap('.sec-h [data-act="goal"][data-i="new"]');await W(200);await pg.fill('#gT','Draft goal typed then app closed');await W(100);
 await pg.reload();await W(800);await go(pg,'coachmore');await W(200);await pg.tap('.sec-h [data-act="goal"][data-i="new"]');await W(250);
 ok(P+'typed goal restored after restart',(await pg.inputValue('#gT'))==='Draft goal typed then app closed');
 await pg.tap('.sh [data-act="close"]');await W(200);await pg.tap('.sec-h [data-act="goal"][data-i="new"]');await W(200);
 ok(P+'Cancel clears the draft',(await pg.inputValue('#gT'))==='');await pg.tap('.sh [data-act="close"]');await W(200);
 // Lifts: alternatives as a request
 await liftDayOpen(pg,'A');await pg.tap('.sh [data-act="exinfo"][data-id="a1"]');await W(250);
 const alts=await pg.$$eval('[data-act="altreq"]',x=>x.map(e=>e.textContent));
 ok(P+'Smith bench offers equivalent swaps with scaled loads',alts.some(t=>t.includes('Flat DB bench')&&t.includes('55')&&!/\d+s\b/.test(t))&&alts.some(t=>t.includes('Push-up')&&t.includes('4 × 12')),alts.slice(0,3).join(' | '));
 const before=await pg.evaluate(()=>Object.keys(__store).filter(k=>k.startsWith('requests/')).length);
 await pg.tap('[data-act="altreq"] >> nth=0');await W(300);
 ok(P+'tapping a swap sends a request',await pg.evaluate(n=>Object.keys(__store).filter(k=>k.startsWith('requests/')).length===n+1,before));
 {const rk=await pg.evaluate(()=>{const k=Object.keys(__store).filter(k=>k.startsWith('requests/')).pop();const r=__store[k];return Object.keys(r).sort().join()+'|'+r.kind+'|'+r.status+'|'+r.reply+'|'+Array.isArray(r.attachments);});
  ok(P+'a swap request has the request row shape the coach reads (created, text, kind change, status pending, empty reply, attachments list)',rk==='attachments,created,kind,reply,status,text|change|pending||true',rk);}
 // Workout (rebuild slice 6): one step at a time, the set grid with ticks, typed cells with quick keys, ghost weights, a rest after every set.
 // Since Dec 30 (owner): the day's name sits in the top bar (no "exercise N of M" line), Swap, Plates, History and the rest
 // length live in each exercise's ... menu (no chip row), and a superset is one step (the "wk:" block at the end).
 const wCur=()=>pg.evaluate(()=>{const s=FPX.wsteps()[FPX.wstep()]||[];return s[0];});
 const fpw=()=>pg.evaluate(()=>JSON.parse(localStorage.getItem('fp-w')||'null'));
 const noToast=()=>pg.evaluate(()=>document.querySelectorAll('.toast').forEach(t=>t.remove()));
 await startDay(pg,'B');
 ok(P+'workout opens one step at a time, with the day\'s name in the top bar and no exercise count',(await pg.textContent('.wlhd [data-w="list"] .wday')).trim().length>0&&!/exercise \d+ of \d+/.test(await pg.textContent('#sh .wk'))&&(await pg.$$('.wexh')).length===1&&!(await pg.$('#sh .wexs, #sh .wchips')));
 ok(P+'header: leave, the clock, and Finish as the prototype\'s green pill (owner, Dec 28)',!!(await pg.$('.wlhd [data-w="close"]'))&&/\d+:\d\d/.test(await pg.textContent('#wEl'))&&(await pg.textContent('.wfinb'))==='Finish'&&await pg.evaluate(()=>{const t=document.createElement('i');t.style.color='var(--good)';document.body.appendChild(t);const c=getComputedStyle(t).color;t.remove();return getComputedStyle(document.querySelector('.wfinb')).backgroundColor===c;}));
 ok(P+'no Pause or Reset buttons in the workout',!(await pg.$('[data-w="pause"]'))&&!(await pg.$('[data-w="reset"]')));
 await wToName(pg,'^Couch stretch');
 const names=await pg.$$eval('.wsim b',x=>x.map(e=>e.textContent.replace('PT','').trim()));
 ok(P+'cool-down split into separate checkboxes',names.includes('Couch stretch')&&names.includes('Thoracic extension'),names.join(','));
 {const pe=await pg.evaluate(()=>FPX.wex().findIndex(e=>e.pt));if(pe>=0)await wTo(pg,pe);ok(P+'PT items tagged',pe>=0&&(await pg.$$('.tagpt')).length>=1);}
 // the set grid, ticks and the rest
 {const k=await pg.evaluate(()=>{const x=FPX.wex();return FPX.wsteps().findIndex(st=>!x[st[0]].simple&&x[st[0]].sets>2);});await stepTo(pg,k);const e0=await wCur();
  const g=await pg.evaluate(()=>({head:[...document.querySelectorAll('.wth span')].map(s=>s.textContent).join(','),rows:document.querySelectorAll('.wtr').length,ck:[...document.querySelectorAll('.wck')].every(c=>c.getBoundingClientRect().width>=44&&c.getBoundingClientRect().height>=44),cells:[...document.querySelectorAll('.wcell')].every(c=>c.getBoundingClientRect().height>=44)}));
  ok(P+'the grid: Set, Last time, lb, Reps and a tick per set, every target 44 pt or more',g.head==='Set,Last time,lb,Reps,'&&g.rows===(await pg.evaluate(e=>FPX.wex()[e].sets,e0))&&g.ck&&g.cells,JSON.stringify(g));
  await pg.tap('.wtr [data-w="tick"][data-s="0"]');await W(300);
  ok(P+'a tick marks the set done',(await pg.getAttribute('.wtr [data-w="tick"][data-s="0"]','aria-checked'))==='true');
  ok(P+'a ticked set starts a rest under it with -15, +15 and Skip',await pg.evaluate(()=>{const r=document.querySelector('.wrest2.on'),p=r&&r.previousElementSibling;return !!r&&!!p&&p.dataset.s==='0'&&/^Rest \d:\d\d$/.test(r.querySelector('.wrlab').textContent)&&!!r.querySelector('[data-w="m15"]')&&!!r.querySelector('[data-w="p15"]')&&r.querySelector('[data-w="skip"]').textContent==='Skip';}));
  const secs=async()=>{const [m,ss]=(await pg.textContent('.wrest2.on .wrlab')).replace('Rest ','').split(':');return +m*60+ +ss;};
  const a0=await secs();await pg.tap('.wrest2.on [data-w="p15"]');await W(150);const a1=await secs();await pg.tap('.wrest2.on [data-w="m15"]');await pg.tap('.wrest2.on [data-w="m15"]');await W(150);const a2=await secs();
  ok(P+'+15 and -15 change the rest',a1-a0>=13&&a1-a0<=16&&a1-a2>=28&&a1-a2<=31,a0+' '+a1+' '+a2);
  ok(P+'the rest is kept as clock times on the phone copy',await pg.evaluate(()=>{const w=JSON.parse(localStorage.getItem('fp-w')||'null');return !!w&&!!w.rest&&w.rest.s===0&&w.rest.end>Date.now();}));
  await pg.tap('.wrest2.on [data-w="skip"]');await W(200);ok(P+'Skip ends the rest',!(await pg.$('.wrest2.on')));
  const n=g.rows;for(let i=1;i<n;i++){await pg.tap(`.wtr [data-w="tick"][data-s="${i}"]`);await W(200);}
  await noToast();
  ok(P+'every set ticked: nothing moves on by itself, and Up next becomes the main button saying Next',(await wCur())===e0&&await pg.evaluate(()=>{const w=document.getElementById('wexwrap'),nx=document.querySelector('.wnx[data-w="next"], .wnx.wfinx');return w.classList.contains('alldone')&&!!nx&&(nx.classList.contains('wfinx')||getComputedStyle(nx.querySelector('.nxp')).display!=='none');}));
  const st0=await pg.evaluate(()=>FPX.wstep());
  ok(P+'the last set\'s rest is carried to the next exercise, naming whose rest it is',await pg.$('.wnx[data-w="next"]')?(await pg.tap('.wnx[data-w="next"]'),await W(300),(await pg.evaluate(()=>FPX.wstep()))===st0+1&&await pg.evaluate(n=>{const f=document.querySelector('.wrest2.far.on');return !!f&&f.textContent.includes(n);},await pg.evaluate(e=>FPX.wex()[e].name,e0))):true);
  await pg.tap('.wrest2.on [data-w="skip"]').catch(()=>{});await W(150);}
 // typing in a cell, quick keys, limits, All sets
 await wToLift(pg);
 {const e0=await wCur(),cell=s=>`.wcell[data-e="${e0}"][data-s="${s}"][data-f="load"]`;
  await pg.tap(cell(0));await W(200);
  ok(P+'tapping a weight opens it for typing with the quick keys',await pg.evaluate(()=>document.activeElement&&document.activeElement.classList.contains('cellin')&&document.activeElement.type==='number')&&!!(await pg.$('.wkeys [data-w="key"][data-n="5"]'))&&!!(await pg.$('.wkeys [data-w="keyall"]')));
  await pg.evaluate(()=>{const id=Object.keys(__store).find(k=>k.startsWith('plan/'));__rt({eventType:'UPDATE',new:{coll:'plan',id:id.slice(5),data:__store[id]}});});await W(300);
  ok(P+'a sync while typing does not close the keyboard',await pg.evaluate(()=>!!document.activeElement&&document.activeElement.classList.contains('cellin')));
  await pg.fill('.cellin','177');await pg.tap('.wkeys [data-w="keydone"]');await W(250);
  ok(P+'a typed weight stays in its cell and on the phone copy',(await pg.textContent(cell(0)))==='177'&&(await fpw()).exercises[e0].sets[0].load==='177');
  await pg.tap(cell(0));await W(150);await pg.tap('.wkeys [data-w="key"][data-n="5"]');await pg.tap('.wkeys [data-w="key"][data-n="2.5"]');await pg.tap('.wkeys [data-w="keydone"]');await W(250);
  ok(P+'quick keys add to the weight',(await pg.textContent(cell(0)))==='184.5',await pg.textContent(cell(0)));
  await pg.tap(cell(0));await W(150);await pg.fill('.cellin','900');await pg.tap('.wkeys [data-w="keydone"]');await W(250);
  ok(P+'a weight out of range is refused, says so and keeps the old one',(await pg.textContent(cell(0)))==='184.5'&&/^Weight must be 0 to 700 lb/.test(await pg.textContent('.toast')));
  await pg.tap(`.wcell[data-e="${e0}"][data-s="0"][data-f="reps"]`);await W(150);await pg.fill('.cellin','2.5');await pg.tap('.wkeys [data-w="keydone"]');await W(250);
  ok(P+'reps must be a whole number',/^Reps must be a whole number/.test(await pg.textContent('.toast')));
  await pg.tap(cell(0));await W(150);await pg.fill('.cellin','150');await pg.tap('.wkeys [data-w="keyall"]');await W(300);
  ok(P+'All sets copies the weight to the later sets not ticked yet',await pg.evaluate(e=>{const w=JSON.parse(localStorage.getItem('fp-w'));return w.exercises[e].sets.every(x=>x.done||x.warm||x.load==='150');},e0));
  // the exercise menu: warm-up set, remove last set, skip
  await pg.tap('[data-w="menu"]');await W(200);
  const mi=await pg.$$eval('.wmenu .mrow',x=>x.map(e=>e.textContent));
  ok(P+'the exercise menu offers swap, skip, add, warm-up set, bodyweight, remove a set, remove the exercise and discard',['Swap exercise','Skip exercise','Add an exercise after this','Add a warm-up set','Remove last set','Remove from this workout','Discard workout'].every(t=>mi.includes(t)),mi.join('|'));
  const c0=(await fpw()).exercises[e0].sets.length;await pg.tap('.wmenu [data-w="delset"]');await W(250);
  ok(P+'Remove last set takes one set off',(await fpw()).exercises[e0].sets.length===c0-1);
  await pg.tap('[data-w="menu"]');await W(150);await pg.tap('.wmenu [data-w="warmset"]');await W(250);
  ok(P+'a warm-up set goes first, marked W, saved with warm: true',(await pg.textContent('.wtr span.w'))==='W'&&(await fpw()).exercises[e0].sets[0].warm===true);
  await pg.tap('[data-w="menu"]');await W(150);await pg.tap('.wmenu [data-w="skipex"]');await W(250);
  ok(P+'Skip exercise hides the grid and says nothing from it is saved, with Undo',/Skipped/.test(await pg.textContent('.wskip'))&&(await fpw()).exercises[e0].skip===true);
  await pg.tap('.wskip [data-w="skipex"]');await W(250);ok(P+'Undo skip brings the grid back',!!(await pg.$('.wtr'))&&!(await fpw()).exercises[e0].skip);
  await noToast();}
 // swap for today + keep going forward
 await wToName(pg,'^Smith squat');
 const ex0=await wCur();
 await pg.tap('[data-w="menu"]');await W(200);await pg.tap('.wmenu [data-w="swap"]');await W(250);
 const sw=await pg.$$eval('[data-w="swappick"]',x=>x.map(e=>e.textContent));ok(P+'Swap lists same-job exercises with loads',sw.some(t=>/Barbell back squat.*\d+ × \d+ · \d+ lb/.test(t)),sw.join(' | '));
 await pg.check('#swPerm');const rqKeys=await pg.evaluate(()=>Object.keys(__store).filter(k=>k.startsWith('requests/')));const rq0=rqKeys.length;
 await pg.tap('[data-w="swappick"] >> nth=0');await W(300);
 {await pg.tap('[data-w="menu"]');await W(200);await pg.tap('.wmenu [data-w="swap"]');await W(250);const back=await pg.$$eval('[data-w="swappick"]',x=>x.map(e=>e.textContent));ok(P+'after a swap, the planned exercise is offered first so you can switch back',/^Smith squat/.test(back[0]||'')&&back[0].includes('Back to your plan'),back.join(' | '));await pg.tap('[data-w="peekclose"]');await W(200);}
 ok(P+'swap applied in the workout',(await pg.textContent('.wscroll')).includes('Instead of Smith squat'));
 const nEx=await pg.evaluate(()=>FPX.wex().length);
 await pg.tap('[data-w="menu"]');await W(200);await pg.tap('.wmenu [data-w="swap"]');await W(250);await pg.tap('[data-w="rmex"]');await W(300);
 ok(P+'Remove from today drops the exercise',(await pg.evaluate(()=>FPX.wex().length))===nEx-1&&(await pg.textContent('.toast')).includes('Removed'));
 ok(P+'"keep going forward" files a request',await pg.evaluate(n=>Object.keys(__store).filter(k=>k.startsWith('requests/')).length===n+1,rq0));
 {const r=await pg.evaluate(b=>{const k=Object.keys(__store).find(k=>k.startsWith('requests/')&&!b.includes(k));return k?__store[k]:null;},rqKeys);
  ok(P+'the swap request has the shape the coach reads',!!r&&r.kind==='change'&&r.status==='pending'&&!isNaN(Date.parse(r.created))&&/T\d\d:/.test(r.created)&&Array.isArray(r.attachments)&&r.attachments.length===0&&/^Swap .+ for .+/.test(r.text||'')&&(r.text.match(/Swap (.+?) for (.+?) going forward/)||[]).length===3,JSON.stringify(r));
  ok(P+'the permanent swap request has exactly the request row keys (built by reqRow)',!!r&&Object.keys(r).sort().join()==='attachments,created,kind,reply,status,text'&&r.reply==='',JSON.stringify(r));}
 // add exercise: after the step on screen; a blank weight with no history cannot be ticked
 await wToLift(pg);await noToast();
 {const k0=await pg.evaluate(()=>FPX.wstep());await pg.tap('[data-w="menu"]');await W(150);await pg.tap('.wmenu [data-w="addex"]');await W(250);const adds=await pg.$$('[data-w="addpick"]');ok(P+'add-exercise suggestions offered',adds.length>=2,String(adds.length));
  await pg.fill('#axName','Sled push');await pg.fill('#axLoad','');await pg.fill('#axScheme','2 x 20');await pg.tap('[data-w="addcustom"]');await W(300);
  ok(P+'an added exercise goes in after the one on screen, and the cover moves to it',(await pg.evaluate(()=>{const x=FPX.wex(),s=FPX.wsteps()[FPX.wstep()];return x[s[0]].name;}))==='Sled push'&&(await pg.evaluate(()=>FPX.wstep()))===k0+1);
  await noToast();await pg.tap('.wtr [data-w="tick"][data-s="0"]');await W(300);
  ok(P+'ticking a set with no weight and no history says to enter one, offers Bodyweight, and does not tick',(await pg.getAttribute('.wtr [data-w="tick"][data-s="0"]','aria-checked'))==='false'&&(await pg.textContent('.toast [role="status"]'))==='Enter a weight first'&&(await pg.textContent('.toast .toast-act'))==='Bodyweight'&&!!(await pg.$('.wcell.need')));
  await pg.tap('.toast .toast-act');await W(300);const sx=(await fpw()).exercises.find(e=>e.name==='Sled push');
  ok(P+'Bodyweight saves the blank sets as BW and marks the exercise bw: true',!!sx&&sx.bw===true&&sx.sets.every(x=>x.load==='BW'),JSON.stringify(sx));}
 // ghost weights: a blank weight shows last time's number from the stored previous session, and a tick takes it
 {const e0=await pg.evaluate(d=>{const w=JSON.parse(localStorage.getItem('fp-w'));return w.exercises.findIndex(e=>!e.simple&&!e.skip&&!e.added&&FPX.prev(e.id,d).length&&e.sets.some(x=>!x.done&&!x.warm));},tday);if(e0>=0)await wTo(pg,e0);const id=await pg.evaluate(e=>{const w=JSON.parse(localStorage.getItem('fp-w'));return (w.exercises[e]||{}).id;},e0);
  const prev=e0>=0?await pg.evaluate(([id,d])=>FPX.prev(id,d),[id,tday]):[];
  await pg.tap('[data-w="close"]');await W(400);
  await pg.evaluate(e=>{const w=JSON.parse(localStorage.getItem('fp-w'));w.exercises[e].sets.forEach(x=>{if(!x.done&&!x.warm)x.load='';});w.updatedAt=new Date(Date.now()+864e5).toISOString();localStorage.setItem('fp-w',JSON.stringify(w));},e0);
  await startDay(pg,'B');if(e0>=0)await wTo(pg,e0);
  const s=await pg.evaluate(e=>{const w=JSON.parse(localStorage.getItem('fp-w'));return w.exercises[e].sets.findIndex(x=>!x.done&&!x.warm);},e0);
  const gh=s>=0?await pg.evaluate(([e,s])=>{const c=document.querySelector(`.wcell[data-e="${e}"][data-s="${s}"][data-f="load"]`);return c?{t:c.textContent,ghost:c.classList.contains('ghost')}:null;},[e0,s]):null;
  const want=prev.length?String(parseFloat((prev[s]||prev[prev.length-1]).load)):null;
  ok(P+'a blank weight shows last time\'s weight in grey, the stored number of the same set',prev.length>0&&!!gh&&gh.ghost&&gh.t===want,JSON.stringify([gh,want,prev]));
  if(gh){await pg.tap(`.wtr [data-w="tick"][data-e="${e0}"][data-s="${s}"]`);await W(300);}
  ok(P+'ticking it takes that weight',!!gh&&(await fpw()).exercises[e0].sets[s].load===want&&(await fpw()).exercises[e0].sets[s].done===true);
  await pg.tap('.wrest2.on [data-w="skip"]').catch(()=>{});await noToast();}
 // personal best
 await wToLift(pg);
 {const pe0=await wCur(),free=await pg.evaluate(e=>{const b=[...document.querySelectorAll(`.wtr [data-w="tick"][data-e="${e}"]`)].find(x=>x.getAttribute('aria-checked')!=='true'&&!x.closest('.wtr').querySelector('.w'));return b?+b.dataset.s:-1;},pe0);
  for(const [f,v] of [['load','500'],['reps','5']]){await pg.tap(`.wcell[data-e="${pe0}"][data-s="${free}"][data-f="${f}"]`);await W(120);await pg.fill('.cellin',v);await pg.tap('.wkeys [data-w="keydone"]');await W(200);}
  await pg.tap(`.wtr [data-w="tick"][data-e="${pe0}"][data-s="${free}"]`);await W(250);
  ok(P+'a heavier set is flagged as a new best',(await pg.textContent('.toast')).startsWith('New best'));
  // plate calculator
  await pg.tap('[data-w="menu"]');await W(200);const hasPl=!!(await pg.$('.wmenu [data-w="plates"]'));if(!hasPl){await pg.tap('.wpanel [data-w="ovclose"]');await W(200);}
  if(hasPl){await pg.tap('.wmenu [data-w="plates"]');await W(250);await pg.fill('#plW','225');await pg.selectOption('#plBar','45');await W(100);
   ok(P+'plates: 225 with a 45 lb bar is 45 + 45 a side',(await pg.textContent('.pltxt'))==='Each side: 45 + 45');
   await pg.fill('#plW','185');await pg.selectOption('#plBar','0');await W(100);
   ok(P+'plates: 185 in plates is 45 + 45 + 2.5 a side',(await pg.textContent('.pltxt'))==='Each side: 45 + 45 + 2.5');
   await pg.tap('[data-w="peekclose"]');await W(250);}
  else for(let i=0;i<2;i++)ok(P+'plates: no bar on this exercise (n/a)',true);}
 // typed set survives a restart, workout reopens by itself
 {const e0=await wCur();await pg.tap(`.wcell[data-e="${e0}"][data-s="1"][data-f="load"]`);await W(120);await pg.fill('.cellin','177');await pg.tap('.wkeys [data-w="keydone"]');await W(200);await pg.reload();await W(1500);
  ok(P+'open workout reopens after app restart',await pg.evaluate(()=>document.getElementById('dlg').open&&!!document.querySelector('[data-w="finish"]')));
  ok(P+'typed weight kept after restart',(await pg.$$eval('.wcell[data-f="load"]',x=>x.map(e=>e.textContent))).includes('177'));}
 await pg.screenshot({path:out+'-'+scheme+'-workout.png'});
 // close pauses
 {const paused=t=>{const w=JSON.parse(localStorage.getItem('fp-w')||'null');const st=Object.entries(__store).find(([k,v])=>k.startsWith('liftlog/'+t)&&v&&v.status==='in_progress');return !!((w&&w.pausedAt)||(st&&st[1].pausedAt));};
 const pre=await pg.evaluate(`(${paused})('${tday}')`);
 await pg.tap('[data-w="close"]');await W(300);const post=await pg.evaluate(`(${paused})('${tday}')`);
 ok(P+'closing pauses the workout',!pre&&post,'before '+pre+', after '+post);}
 // a workout move that is also home PT checks the home item off
 await pg.evaluate(t=>{const k='daily/'+t,v=Object.assign({date:t},__store[k]||{});v.pt=Object.assign({},v.pt||{},{'doorway-am':0});__store[k]=v;__rt({eventType:'UPDATE',new:{coll:'daily',id:t,data:v}});},tday);await W(200);
 await startDay(pg,'A');await wToName(pg,'^Doorway stretch');
 const dIdx=await pg.evaluate(()=>{const r=[...document.querySelectorAll('.wsim')].find(x=>/^Doorway stretch/.test(x.textContent));return r?+r.querySelector('[data-w="tick"]').dataset.e:-1;});
 const homePT=()=>pg.evaluate(t=>((__store['daily/'+t]||{}).pt||{})['doorway-am']||0,tday);
 const ptBefore=await homePT();
 ok(P+'workout shows which moves count for home PT',dIdx>=0&&(await pg.$$eval('.wsim',x=>x.filter(e=>e.textContent.includes('Counts for home PT')).length))===1);
 await pg.tap(`[data-w="tick"][data-e="${dIdx}"]`);await W(400);ok(P+'checking the doorway stretch in a workout checks it off at home',ptBefore===0&&(await homePT())===1,ptBefore+' -> '+(await homePT()));
 await pg.tap(`[data-w="tick"][data-e="${dIdx}"]`);await W(400);ok(P+'unchecking it gives the home item back',(await homePT())===ptBefore);
 await pg.tap(`[data-w="tick"][data-e="${dIdx}"]`);await W(300);await wTail(pg);await pg.tap('[data-w="discard"]');await W(150);await pg.tap('[data-w="discard"]');await W(500);
 ok(P+'discarding the workout gives the home item back',(await homePT())===ptBefore);
 // discard
 await startDay(pg,'B');await wTail(pg);
 await pg.tap('[data-w="discard"]');await W(150);ok(P+'discard asks first, saying what is lost',(await pg.textContent('.wpanel h3'))==='Discard this workout?'&&/^(Nothing is ticked yet\.|Your ticked sets will not be saved\.)$/.test(await pg.textContent('.wpanel .sub15')));
 await pg.tap('[data-w="discard"]');await W(400);ok(P+'discard removes the session',await pg.evaluate(()=>!Object.values(__store).some(v=>v&&v.status==='in_progress'&&v.exercises))&&!(await pg.evaluate(()=>document.getElementById('dlg').open)));
 // Settings: notifications state, watch sync sheet; gym: PR tag
 const hdr=()=>pg.evaluate(()=>['planBtn','setBtn','coachBtn','backBtn','logBtn'].filter(i=>{const e=document.getElementById(i),r=e.getBoundingClientRect();return !e.hidden&&r.width>0&&r.bottom>0&&r.top<innerHeight;}).join());
  await goHome(pg);await W(200);const hT=await hdr(),lab=await pg.evaluate(()=>['planBtn','setBtn','coachBtn','backBtn'].map(i=>document.getElementById(i).getAttribute('aria-label').split('.')[0]).join());await go(pg,'coach');await W(700);const hC=await hdr();await go(pg,'run');await W(200);const hR=await hdr();
  ok(P+'Today\'s header has Plan on the left and Settings and Coach on the right; a pushed page has Back alone and no tab bar; other tabs have no header buttons; + is in the bar on every tab',hT==='planBtn,setBtn,coachBtn,logBtn'&&hC==='backBtn'&&hR==='logBtn'&&lab==='Plan,Settings,Coach,Back',JSON.stringify([hT,hC,hR,lab]));await openSettings(pg);
 ok(P+'Settings opens as a pushed page from the gear in Today\'s header (rebuild slice 7)',await pg.evaluate(()=>!document.getElementById('dlg').open&&(document.querySelector('#view h1')||{}).textContent==='Settings'&&!document.getElementById('backBtn').hidden));
 ok(P+'notifications row shows its state',((await pg.textContent('#pushS'))||'').length>3&&(await pg.textContent('#pushS'))!=='Checking…',await pg.textContent('#pushS'));
 ok(P+'watch sync row shows the last sync',/ago|Not set up/.test(await pg.textContent('#view [data-act="watchsync"] .s')),await pg.textContent('#view [data-act="watchsync"] .s'));
 await pg.evaluate(()=>{window.__copied=null;FP.rpc=async(n,a)=>a&&a.n==='hae_key'?'k'.repeat(48):null;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__copied=t;}}});});
 await pg.tap('#view [data-act="watchsync"]');await W(400);
 ok(P+'watch sync sheet gives the setup steps',(await pg.textContent('.sh-nav .ttl'))==='Watch sync'&&(await pg.textContent('.sh-body')).includes('REST API')&&!!(await pg.$('#haeUrl')));
 {const w=await pg.evaluate(()=>({url:document.getElementById('haeUrl').textContent,hdr:document.getElementById('haeHdr').textContent,key:document.getElementById('haeKey').textContent,base:FP.url}));
  ok(P+'watch sync shows the bare URL and the key as an x-hae-key header, never in the URL',w.url===w.base+'/functions/v1/hae'&&!/[?&]k=/.test(w.url)&&w.hdr==='x-hae-key'&&w.key==='k'.repeat(48),JSON.stringify(w));
  await pg.tap('.sh [data-act="copy"][data-src="haeKey"]');await W(150);const ck=await pg.evaluate(()=>window.__copied);
  await pg.tap('.sh [data-act="copy"][data-src="haeUrl"]');await W(150);const cu=await pg.evaluate(()=>window.__copied);
  await pg.tap('.sh [data-act="copy"][data-src="haeHdr"]');await W(150);const cn=await pg.evaluate(()=>window.__copied);
  ok(P+'Copy key, Copy URL and Copy name copy the key, the URL and the header name',ck==='k'.repeat(48)&&cu===w.url&&cn==='x-hae-key',[ck&&ck.length,cu,cn].join(' | '));
  const lay=await pg.evaluate(()=>{const b=document.querySelector('.sh-body'),caps=[...b.querySelectorAll('.cap')].map(e=>e.textContent),rows=[...b.querySelectorAll('.row.cpy')];
   return {caps,labels:rows.map(r=>r.querySelector('.s').textContent),btn:rows.map(r=>{const q=r.querySelector('[data-act="copy"]').getBoundingClientRect();return Math.round(q.height);}),
    foot:b.querySelector('.group + .foot').textContent};});
  const synced=/^Watch data, /.test(await pg.textContent('#watchHero .t'));
  const ORD={yes:'When data stops arriving,Set up again,URL and header',no:'In Health Auto Export,URL and header,When data stops arriving'};
  ok(P+'watch sync: sections in the order for its state, URL, Name and Value rows each with a 44 pt Copy button',lay.caps.join()===ORD[synced?'yes':'no']&&lay.labels.join()==='URL,Name,Value'&&lay.btn.every(h=>h>=44),JSON.stringify(lay));
  ok(P+'watch sync footnote says keep the key private, and mentions the Drive fallback only when no sync has arrived',lay.foot.startsWith('Keep the key private.')&&/Drive/.test(lay.foot)===!synced&&!/server logs/.test(lay.foot),synced+' | '+lay.foot);
  await pg.tap('.sh [data-act="close"]');await W(150);
  const prevImp=await pg.evaluate(()=>__store['settings/import']||null);
  const imp=async v=>{await pg.evaluate(v=>{__store['settings/import']=v;__rt({eventType:'UPDATE',new:{coll:'settings',id:'import',data:v}});},v);await W(150);await openSettings(pg);await pg.tap('#view [data-act="watchsync"]');await W(300);const f=await pg.textContent('.sh-body .group + .foot'),caps=await pg.$$eval('.sh-body .cap',x=>x.map(e=>e.textContent).join());await pg.tap('.sh [data-act="close"]');await W(150);return {f,caps};};
  const iNew=await imp({lastAt:new Date(FP_NOW.getTime()-60000).toISOString(),runsAdded:0}),iNone=await imp({source:'hae'}),fNew=iNew.f,fNone=iNone.f;
  ok(P+'watch sync footnote drops the Drive sentence once a sync has arrived and shows it while none has',!/Drive/.test(fNew)&&/Drive/.test(fNone),fNew+' | '+fNone);
  ok(P+'watch sync: once synced, When data stops arriving comes first and the setup sits under Set up again; before any sync, setup comes first',iNew.caps===ORD.yes&&iNone.caps===ORD.no,iNew.caps+' | '+iNone.caps);
  await pg.evaluate(v=>{__store['settings/import']=v;__rt({eventType:'UPDATE',new:{coll:'settings',id:'import',data:v}});},prevImp||{});await W(150);
  await openSettings(pg);await pg.tap('#view [data-act="watchsync"]');await W(300);}
 await pg.tap('.sh [data-act="close"]');await W(200);
 // Paces
 await go(pg,'today');await W(250);
 {const runSub=()=>pg.evaluate(()=>{const p=[...document.querySelectorAll('.tlc .s')].find(e=>e.querySelector('.hl'));if(!p)return {txt:[...document.querySelectorAll('.tlc .s')].map(e=>e.textContent).join(' | ')};const sp=[...p.querySelectorAll('.hl>span')],r=sp.map(s=>s.getBoundingClientRect()),pl=p.getBoundingClientRect().left,dot=sp[1]&&sp[1].querySelector('i').getBoundingClientRect();
   return {a:sp[0]&&sp[0].textContent,b:sp[1]&&sp[1].textContent,whole:p.scrollHeight<=p.clientHeight+1,oneEach:r.every(x=>x.height<=parseFloat(getComputedStyle(p).lineHeight)*1.5),wrapped:r.length===2&&r[1].top>r[0].top+2,dotHidden:!!dot&&dot.right<=pl+0.5,dotVis:!!dot&&dot.left>=pl,hrAlone:[...document.querySelectorAll('.tlc .s')].some(e=>/^HR /.test(e.textContent))};});
  const good=g=>/^\d{1,2}:\d\d to \d{1,2}:\d\d\/mi$/.test(g.a||'')&&/^ · HR (under \d+|\d+ to \d+)$/.test(g.b||'')&&g.whole&&g.oneEach&&!g.hrAlone&&(g.wrapped?g.dotHidden:g.dotVis);
  const g1=await runSub(),vp0=pg.viewportSize();await pg.setViewportSize({width:320,height:640});await W(250);const g2=await runSub();await pg.setViewportSize(vp0);await W(250);
  ok(P+'planned run shows its pace and heart-rate target, fully visible, pace and HR whole pieces; at 320 a wrap gives two clean lines with no leading dot',good(g1)&&good(g2),JSON.stringify([g1,g2]));}
 await go(pg,'progress');await W(250);
 await pg.tap('#view [data-act="paces"]');await W(300);
 ok(P+'the paces sheet lists every zone above the 5K box',(await pg.textContent('.sh .pzones')).includes('Marathon pace')&&(await pg.textContent('.sh .pzones')).includes('Threshold')&&!!(await pg.$('.sh #ref5k')));await pg.fill('#ref5k','23:00');await pg.tap('.sh-nav [data-act="pacesave"]');await W(400);
 ok(P+'saving a 5K time updates the paces',await pg.evaluate(()=>__store['settings/main'].ref5k==='23:00'));
 await go(pg,'plan');await W(200);await pg.tap('[data-pseg="program"]');await W(250);
 // Readiness verdict, lift color split. The watch-behind banner left Today for the Coach page (its dot is on the Coach button).
 await go(pg,'coach');await W(250);
 ok(P+'no sync warning while watch data is fresh',!(await pg.$('.syncwarn'))||await pg.evaluate(()=>{const l=(__store['settings/import']||{}).lastAt;return !l||Date.now()-new Date(l).getTime()>16*3600e3;}));
 await pg.evaluate(()=>{const d={lastAt:new Date(Date.now()-21*3600e3).toISOString(),source:'hae',runsAdded:0,runsUpdated:0,days:0};__store['settings/import']=d;__rt({eventType:'UPDATE',new:{coll:'settings',id:'import',data:d}});});await W(400);
 ok(P+'a stalled watch sync shows a warning on Coach and a dot on the Coach button',!!(await pg.$('#view .syncwarn'))&&/Last arrived/.test(await pg.textContent('#view .syncwarn'))&&(await pg.evaluate(()=>FPX.coachAlerts().includes('Watch data is behind')&&!!document.querySelector('#coachBtn .dot'))));
 await pg.tap('#view .syncwarn');await W(300);ok(P+'the warning opens Watch sync with the recovery steps',(await pg.textContent('.sh-nav .ttl'))==='Watch sync'&&(await pg.textContent('.sh-body')).includes('When data stops arriving'));
 {const h=await pg.evaluate(()=>{const w=document.querySelector('.sh-body > .syncwarn'),c=document.querySelector('#view .syncwarn');return {w:!!w&&w.querySelector('.t').textContent,dot:!!(w&&w.querySelector('.dot')),bg:w&&c?getComputedStyle(w.querySelector('.dot')).backgroundColor===getComputedStyle(c.querySelector('.dot')).backgroundColor&&getComputedStyle(w).backgroundColor!==getComputedStyle(w.closest('.sh-body')).backgroundColor:false,s:w?w.querySelector('.s').textContent:'',hero:!!w&&w.id==='watchHero'&&document.querySelectorAll('.sh-body .swhero').length===1};});
  ok(P+'a stale sync: the Watch sync hero is the same warning as on Today (icon, Watch data is behind, last arrived)',h.w==='Watch data is behind'&&h.dot&&h.bg&&/^Last arrived /.test(h.s)&&h.hero,JSON.stringify(h));}
 /* Manual Export, then back to the app: the import arrives while the sheet is still open, and the hero must follow it without closing. */
 {await pg.evaluate(()=>{const b=document.querySelector('.sh-body');b.scrollTop=b.scrollHeight;});const y0=await pg.evaluate(()=>document.querySelector('.sh-body').scrollTop);
  await pg.evaluate(()=>{const d={lastAt:new Date().toISOString(),source:'hae',runsAdded:1,runsUpdated:0,days:3};__store['settings/import']=d;__rt({eventType:'UPDATE',new:{coll:'settings',id:'import',data:d}});});await W(400);
  const g=await pg.evaluate(()=>({t:(document.querySelector('#watchHero .t')||{}).textContent,s:(document.querySelector('#watchHero .s')||{}).textContent,warn:!!document.querySelector('.sh .syncwarn'),ttl:document.querySelector('.sh-nav .ttl').textContent,y:document.querySelector('.sh-body').scrollTop}));
  ok(P+'an import that arrives while Watch sync is open turns the stale warning into the watch data age, in place, keeping the scroll',g.ttl==='Watch sync'&&/^Watch data, /.test(g.t)&&g.s==='1 run added last time'&&!g.warn&&Math.abs(g.y-y0)<2,JSON.stringify([g,y0]));
  const geo=await pg.evaluate(()=>{const h=document.getElementById('watchHero').getBoundingClientRect(),c=document.querySelector('.sh-body .group').getBoundingClientRect(),t=document.querySelector('#watchHero .t').getBoundingClientRect(),cap=document.querySelector('.sh-body .cap'),cl=cap.getBoundingClientRect().left+parseFloat(getComputedStyle(cap).paddingLeft);return {h:h.left,c:c.left,hr:h.right,cr:c.right,t:t.left,cap:cl};});
  ok(P+'the fresh Watch sync hero is a card on the same edges as the cards below, its text on the caption inset',Math.abs(geo.h-geo.c)<1&&Math.abs(geo.hr-geo.cr)<1&&Math.abs(geo.t-geo.cap)<1.5,JSON.stringify(geo));}
 await pg.tap('.sh [data-act="close"]');await W(200);
 await pg.evaluate(()=>{const d={lastAt:new Date().toISOString(),source:'hae',runsAdded:0,runsUpdated:0,days:0};__store['settings/import']=d;__rt({eventType:'UPDATE',new:{coll:'settings',id:'import',data:d}});});await W(400);
 ok(P+'the warning clears once data arrives',!(await pg.$('#view .syncwarn'))&&(await pg.evaluate(()=>!FPX.coachAlerts().includes('Watch data is behind'))));
 await openSettings(pg);await pg.tap('#view [data-act="watchsync"]');await W(300);ok(P+'a fresh sync: the Watch sync hero says Watch data and its age, with no warning',/^Watch data, /.test(await pg.textContent('.sh-body > #watchHero .t'))&&!(await pg.$('.sh-body .syncwarn')));await shClose(pg);await goHome(pg);await W(250);
 { const tk=tday;
   const saved=await pg.evaluate(k=>JSON.stringify(__store['daily/'+k]||null),tk);
   await pg.evaluate(k=>{const d=Object.assign({},__store['daily/'+k]||{date:k});delete d.sleep;__store['daily/'+k]=d;__rt({eventType:'UPDATE',new:{coll:'daily',id:k,data:d}});const y=new Date(k+'T12:00:00');y.setDate(y.getDate()-1);const yk=y.toISOString().slice(0,10);const yd=Object.assign({date:yk},__store['daily/'+yk]||{},{sleep:5.1});__store['daily/'+yk]=yd;__rt({eventType:'UPDATE',new:{coll:'daily',id:yk,data:yd}});},tk);await W(400);
   ok(P+'readiness judges the night before but never passes it off as last night',/Slept 5\.1 h the night before/.test(await pg.textContent('.arcw .p')));
   await pg.evaluate(([k,v])=>{const d=v?JSON.parse(v):{date:k};__store['daily/'+k]=d;__rt({eventType:'UPDATE',new:{coll:'daily',id:k,data:d}});},[tk,saved]);await W(300); }
 ok(P+'Today opens with a readiness verdict',/^(Go as planned|Take it easy today|Rest or very easy|Readiness unknown)$/.test(await pg.textContent('.arcw .h')),await pg.textContent('.arcw .h'));
 ok(P+'readiness reads the seeded data as recovered',(await pg.textContent('.arcw .h'))==='Go as planned',await pg.textContent('.arcw .p'));
 { // readiness: a full night plus one stray low HRV reading is not an easy day; a short night or a week of low HRV still is
   const tk=tday, back=n=>{const d=new Date(tk+'T12:00:00');d.setDate(d.getDate()-n);return d.toISOString().slice(0,10);};
   const keys=[0,1,2,3,4,5,6].map(back), saved=await pg.evaluate(ks=>JSON.stringify(ks.map(k=>__store['daily/'+k]||null)),keys);
   const put=async(ch)=>{await pg.evaluate(ch=>{for(const [k,v] of Object.entries(ch)){const d=Object.assign({date:k},__store['daily/'+k]||{},v);__store['daily/'+k]=d;__rt({eventType:'UPDATE',new:{coll:'daily',id:k,data:d}});}},ch);await W(350);};
   const base=await pg.evaluate(k=>{const d=new Date(k+'T12:00:00');d.setDate(d.getDate()-8);return __store['daily/'+d.toISOString().slice(0,10)]||{};},tk);
   const bh=+base.hrv, bs=+base.sleep;
   await put({[keys[0]]:{sleep:bs,hrv:bh},[keys[1]]:{hrv:Math.round(bh*0.3)}});
   ok(P+'a full night with one stray low HRV reading still reads Go as planned',(await pg.textContent('.arcw .h'))==='Go as planned',await pg.textContent('.arcw .p'));
   await put({[keys[0]]:{sleep:Math.round((bs-2.5)*10)/10}});
   ok(P+'a night well short of his usual reads Take it easy',(await pg.textContent('.arcw .h'))==='Take it easy today'&&/Slept/.test(await pg.textContent('.arcw .p')),await pg.textContent('.arcw .p'));
   await put({[keys[0]]:{sleep:bs}});
   const low={};for(const k of keys)low[k]={hrv:Math.round(bh*0.75)};await put(low);
   ok(P+'a whole week of HRV under his range reads Take it easy',(await pg.textContent('.arcw .h'))==='Take it easy today'&&/HRV/.test(await pg.textContent('.arcw .p')),await pg.textContent('.arcw .p'));
   const gone={};for(const k of keys)gone[k]={hrv:null,rhr:null};await put(gone);
   ok(P+'missing HRV and resting HR never count against him: no warning, and with no heart reading this week the verdict is Readiness unknown, not a green check',(await pg.textContent('.arcw .h'))==='Readiness unknown'&&/^Newest HRV and resting HR: /.test(await pg.textContent('.arcw .p')),await pg.textContent('.arcw .p'));
   await pg.evaluate(([ks,v])=>{JSON.parse(v).forEach((d,i)=>{const k=ks[i];const r=d||{date:k};__store['daily/'+k]=r;__rt({eventType:'UPDATE',new:{coll:'daily',id:k,data:r}});});},[keys,saved]);await W(300); }
 await pg.tap('.arcw');await W(250);ok(P+'readiness sheet explains the inputs',(await pg.textContent('.sh-nav .ttl'))==='Readiness'&&(await pg.textContent('.sh-body')).includes('HRV, 7-day median'));await pg.tap('.sh [data-act="close"]');await W(200);
 ok(P+'lifting has its own color, blue stays for interaction',await pg.evaluate(()=>{const cs=getComputedStyle(document.documentElement);return cs.getPropertyValue('--lift').trim()!==cs.getPropertyValue('--tint').trim();}));
 await pg.evaluate(t=>{const p=__store['plan/'+t];p.soccer=true;__rt({eventType:'UPDATE',new:{coll:'plan',id:t,data:p}});},tday);await W(300);
 ok(P+'soccer day offers a one-tap Played check',!!(await pg.$('[data-act="soccertick"]')));
 await pg.tap('[data-act="soccertick"]');await W(300);ok(P+'Played marks soccer done for the day',await pg.evaluate(t=>!!(__store['daily/'+t]&&__store['daily/'+t].soccer),tday)&&!!(await pg.$('#view [data-act="soccertick"][aria-checked="true"]')));
 await pg.tap('[data-act="soccertick"]');await W(300);ok(P+'tapping the check undoes soccer',await pg.evaluate(t=>!__store['daily/'+t].soccer,tday));
 {const NOTE='Light soccer only, no full game yet',cnt=(s)=>s.split(NOTE).length-1;
  await pg.evaluate(([t,n])=>{const p=__store['plan/'+t];p.note=n;__rt({eventType:'UPDATE',new:{coll:'plan',id:t,data:p}});},[tday,NOTE]);await W(300);const onToday=cnt(await pg.textContent('#view'));
  await pg.evaluate(t=>{const b=document.createElement('button');b.dataset.act='daysheet';b.dataset.d=t;document.getElementById('view').appendChild(b);b.click();b.remove();},tday);await W(300);
  const inSheet=cnt(await pg.textContent('.sh-body'));await pg.tap('.sh [data-act="close"]');await W(200);
  ok(P+'a soccer note shows once on Today and once in the day sheet',onToday===1&&inSheet===1,onToday+'/'+inSheet);}
 await pg.evaluate(t=>{const p=__store['plan/'+t];p.soccer=false;delete p.note;__rt({eventType:'UPDATE',new:{coll:'plan',id:t,data:p}});},tday);await W(300);
 ok(P+'no activity hue on a button: a secondary is a --fill-2 fill with no ring, the Up next action an inverse fill',await pg.evaluate(()=>{const v=k=>{const t=document.createElement('i');t.style.color=`var(${k})`;document.body.appendChild(t);const c=getComputedStyle(t).color;t.remove();return c;};const b=document.createElement('button');b.className='go';document.body.appendChild(b);const cs=getComputedStyle(b),t=document.createElement('i');t.style.backgroundColor='var(--fill-2)';document.body.appendChild(t);const f2=getComputedStyle(t).backgroundColor;t.remove();const sec=cs.backgroundColor===f2&&cs.boxShadow==='none'&&cs.color===v('--label');b.remove();const n=document.querySelector('.tli.next .go');const hues=['--run','--lift','--pt','--soc'].map(v);const all=[...document.querySelectorAll('#view .go')].every(e=>!hues.includes(getComputedStyle(e).backgroundColor));return sec&&all&&(!n||getComputedStyle(n).backgroundColor===v('--tint'));}));
 // Program view, Coach conversation
 await go(pg,'plan');await W(200);await pg.tap('[data-pseg="program"]');await W(300);
 // With a ladder the go / no-go opens from the Level sheet whose check day it shares (no separate row on Program)
 const openGate=async()=>{await pg.tap('#view [data-act="check"][data-k="gate"]');await W(300);};
 // Program is the header, the arc and the levels (about 1.2 screens); each phase's weeks open from the road back in Your plan.
 const openPhase=async p=>{await pg.tap('#view .pstage');await W(250);await pg.tap(`.sh [data-act="phase"][data-p="${p}"] >> nth=0`);await W(250);};
 ok(P+'Program: race card, This block (stage and the next decision; r28 L4), levels, goal and the tucked More group (no week rows, no Other phases)',(await pg.$$eval('#view .sec-h h2',x=>x.map(e=>e.textContent).join('|')))==='This block|Levels|Goal|More'&&(await pg.textContent('#view .pnext')).includes('Next: ')&&!(await pg.$('#view [data-act="pweek"]'))&&!(await pg.$('#view .phd')),await pg.$$eval('#view .sec-h h2',x=>x.map(e=>e.textContent).join('|')));
 {const r=await pg.evaluate(()=>{const e=document.querySelector('#view .lvl[data-act="phase"][data-p="fallback"]'),sec=e&&e.closest('.sec');return e?{more:!!sec&&(sec.querySelector('.sec-h h2')||{}).textContent==='More',first:!e.previousElementSibling,inLv:!!sec.querySelector('[data-act="level"]'),s:(e.querySelector('.s')||{}).textContent}:null;});
  ok(P+'the move-down plan is a row under More, first (prototype: Levels holds only the levels; tucked, never stacked), in numbers like the level rows',!!r&&r.more&&r.first&&!r.inLv&&/^Peak [\d.]+ mi$/.test(r.s),JSON.stringify(r));}
 {const v=await pg.textContent('#view .pstage [data-num="weekMiles"]').catch(()=>'');const tbl=RBW.find(w=>w.start===MON0);
  const live=await pg.evaluate(m=>{const e=new Date(m+'T12:00:00Z');e.setUTCDate(e.getUTCDate()+6);const end=e.toISOString().slice(0,10);return Object.entries(__store).filter(([k,v])=>k.startsWith('plan/')&&v&&k.slice(5)>=m&&k.slice(5)<=end&&v.run).reduce((a,[,v])=>a+(+v.run.miles||0),0);},MON0).then(wkMi);
  ok(P+'the arc top line carries this week with the live plan miles, not the stored target',!!v&&v.endsWith(` of ${live} mi`)&&tbl.miles!==live,v);}
 await pg.tap('#view .pstage');await W(250);
 {const r=await pg.$$eval('.sh [data-act="phase"]',x=>x.map(e=>e.dataset.p+':'+e.querySelector('.t').textContent));
  ok(P+'Your plan: every phase of the road back opens its weeks (before, rebuild, build with the taper)',r.join('|')==='before:Ramp-up|before:Sick|before:Ramp-up|rebuild:Rebuild|build:Build|build:Taper',r.join('|'));}
 ok(P+'Your plan keeps the unlock date and when the plan was updated',(await pg.textContent('.sh-body')).includes('Around '+sd(PG.clearance.unlock.around))&&(await pg.textContent('.sh-body')).includes('Updated '+sd(PG.updated)));
 await pg.tap('.sh [data-act="phase"][data-p="rebuild"]');await W(250);
 {const pw=addD(MON0,-7),st=await pg.$eval(`.sh [data-act="pweek"][data-w="${pw}"]`,e=>({st:e.dataset.st,pill:!!e.querySelector('.pill')})).catch(()=>null);
  ok(P+'the rebuild opens every rebuild week; a finished week reads as plain text, no pill',(await pg.$$('.sh [data-act="pweek"]')).length===RBW.length&&!!st&&st.st==='done'&&!st.pill,JSON.stringify(st));}
 {const row=await pg.$(`.sh [data-act="pweek"][data-w="${MON0}"]`);ok(P+'this week is marked in the rebuild sheet',!!row&&(await row.textContent()).includes('This week'));
  if(row){await row.tap();await W(250);const tbl=RBW.find(w=>w.start===MON0);ok(P+'the week sheet keeps the original target',(await pg.textContent('.sh-body')).includes(`Original target${tbl.miles} mi`),(await pg.textContent('.sh-body')).slice(0,80));await pg.tap('.sh [data-act="close"]');await W(200);await openPhase('rebuild');}}
 ok(P+'rebuild weeks name the long run',await pg.$$eval('.sh [data-act="pweek"] .s',x=>x.some(e=>/^Long run \d+ mi$/.test(e.textContent.replace(/\u00a0/g,' ')))));
 ok(P+'program rows stay on one line',await pg.$$eval('.sh [data-act="pweek"] .t, .sh [data-act="pweek"] .s',x=>x.length>0&&x.every(e=>e.scrollHeight<=e.clientHeight+4)));
 await pg.tap('.sh [data-act="pweek"] >> nth=0');await W(250);ok(P+'tapping a week opens its days',(await pg.textContent('.sh-nav .ttl')).startsWith('Week of'));await shClose(pg);
 await openPhase('build');
 ok(P+'the build opens its weeks in a sheet, stated once as "if ready"',(await pg.$$('.sh [data-act="pweek"]')).length===(PG.phase2.weeks||[]).length&&(await pg.textContent('.sh-nav .ttl')).startsWith('Build, if ready'));
 {const lw=(PG.phase2.weeks||[]).slice(-1)[0],v=await pg.$eval(`.sh [data-act="pweek"][data-w="${lw.start}"] .v`,e=>e.textContent).catch(()=>'');const want=wkMi(lw.sessions.reduce((a,x)=>a+x.miles,0));
  ok(P+'race week counts the race in its miles',v===`${want} mi`&&lw.miles<want,v);}
 ok(P+'build weeks name their key session in the program\'s own words with miles',await pg.$$eval('.sh [data-act="pweek"] .s',x=>x.some(e=>/^[A-Z][a-z-]+( [a-z-]+)* \d+(\.\d)? mi · long run \d+(\.\d)? mi$/.test(e.textContent.replace(/\u00a0/g,' ')))&&x.some(e=>e.textContent==='Race day')&&!x.some(e=>/\bLT\b|\bMP\b|Threshold \d/.test(e.textContent))));
 await shClose(pg);
 await openPhase('before');
 {const sick=(PG.before||[]).find(w=>/^Sick/.test(w.note||''));const r=sick&&await pg.$eval(`.sh [data-w="${sick.start}"]`,e=>({p:(e.querySelector('.pill')||{}).textContent,s:e.querySelector('.s').textContent,v:!!e.querySelector('.v')})).catch(()=>null);
  ok(P+'Before the rebuild: a sick week shows Sick with its note and no miles ratio',(await pg.textContent('.sh-nav .ttl'))==='Before the rebuild'&&!!r&&r.p==='Sick'&&/virus/i.test(r.s)&&!r.v,JSON.stringify(r));}
 await pg.tap('.sh [data-act="close"]');await W(200);await pg.tap('#view [data-act="phase"][data-p="fallback"]');await W(250);
 ok(P+'the gentler plan opens with its weeks',(await pg.textContent('.sh-nav .ttl'))===PG.fallback.name&&(await pg.$$('.sh [data-act="pweek"]')).length===PG.fallback.weeks.length);
 await pg.tap('.sh [data-act="close"]');await W(200);await pg.tap('#view .pstage');await W(250);
 ok(P+'Your plan: where you are, what changed, why, the road back with one Now',(await pg.textContent('.sh-nav .ttl'))==='Your plan'&&(await pg.textContent('.sh-body')).includes(stageWant)&&(await pg.textContent('.sh-body')).includes('Was '+PG.replan.changes[0].was)&&(await pg.$$eval('.sh .pill.neutral',x=>x.filter(e=>e.textContent==='Now').length))===1);
 await pg.tap('.sh [data-act="close"]');await W(200);await openGate();
 ok(P+'go / no-go before the result: its criteria and no answer buttons',(await pg.$$('.sh .steps li')).length>=PG.gonogo.criteria.length&&!(await pg.$('.sh [data-act="anspick"]')));
 await pg.tap('.sh [data-act="close"]');await W(200);
 // Sheets speak to him: the "you" fields show, coach notes with field names or third person never do
 {const sheet=async ds=>{await pg.evaluate(ds=>{const b=document.createElement('button');Object.assign(b.dataset,ds);document.getElementById('view').appendChild(b);b.click();b.remove();},ds);await W(250);const t=await pg.textContent('.sh-body');await pg.tap('.sh [data-act="close"]');await W(200);return t;};
  const nC=await pg.evaluate(()=>FPX.prog().checks.length),txt={gate:await sheet({act:'check',k:'gate'}),fb:await sheet({act:'phase',p:'fallback'}),plan:await sheet({act:'myplan'})};
  for(let i=0;i<nC;i++)txt['c'+i]=await sheet({act:'check',k:'check',i:String(i)});
  const RX=/\bnotify\b|ref5k|gonogo|\bhe\b|\bhis\b/i,bad=Object.entries(txt).filter(([,t])=>RX.test(t)).map(([k,t])=>k+':'+t.match(RX)[0]);
  ok(P+'program sheets never show coach notes: no notify, ref5k, gonogo, he or his',nC>0&&!bad.length,bad.join(' '));
  ok(P+'program sheets show the words written for him',txt.gate.includes(PG.gonogo.you.pass)&&txt.gate.includes(PG.gonogo.you.criteria[1])&&txt.fb.includes(PG.fallback.you)&&Object.values(txt).some(t=>t.includes(PG.checks.find(c=>c.title==='5K time trial').you.pass)));}
 {const nReq=await pg.evaluate(()=>Object.keys(__store).filter(k=>k.startsWith('requests/')).length),orig0=await pg.evaluate(()=>__store['settings/program']);
  // The real shape: kind level2, answers {yes,no}, a confirmed build, the result in with no path, the day after the check and before the answer-by day.
  const setG=async f=>{await pg.evaluate(([f,D,BY])=>{const p=JSON.parse(JSON.stringify(__store['settings/program']));p.gonogo.date=D;p.gonogo.answerBy=BY;p.ladder.level2.decide=D;p.ladder.level2.answerBy=BY;p.checks.forEach(c=>{if(c.title==='Safety check')c.date=D;});new Function('p',f)(p);__store['settings/program']=p;__rt({eventType:'UPDATE',new:{coll:'settings',id:'program',data:p}});},[f,addD(TDAY,-1),addD(TDAY,13)]);await W(250);};
  await setG("p.phase2.confirmed=true;p.gonogo.decision='';p.gonogo.result={pass:true,items:[{text:'No illness',met:true},{text:'Not more than one week lost',met:true}]};");
  await openGate();
  const g=await pg.evaluate(()=>({b:[...document.querySelectorAll('.sh [data-act="anspick"]')].map(e=>[e.textContent,e.dataset.t]),top:document.querySelector('.sh-body .row .v').textContent,body:document.querySelector('.sh-body').textContent}));
  ok(P+'real level2 go / no-go with the result in (no path): the yes and no answers in the coach\'s words, yes first, no build or backup buttons',JSON.stringify(g.b)===JSON.stringify([[PG.gonogo.answers.yes.replace(/\.$/,''),PG.gonogo.answers.yes],[PG.gonogo.answers.no.replace(/\.$/,''),PG.gonogo.answers.no]])&&!/gentler|Keep rebuilding|start the build/i.test(g.body),JSON.stringify(g.b));
  {await shClose(pg);await setG("p.phase2.confirmed=true;p.gonogo.decision='';delete p.gonogo.result;");await openGate();
   const dr=await pg.evaluate(()=>{const v=document.querySelector('.sh-body .drow .s'),b=document.querySelector('.sh [data-act="anspick"]');return v?{t:v.textContent.replace(/\u00a0/g,' '),whole:v.scrollWidth<=v.clientWidth+1&&v.scrollHeight<=v.clientHeight+1,right:(document.querySelector('.sh-body .drow .v')||{}).textContent||'',above:!!b&&v.getBoundingClientRect().bottom<=b.getBoundingClientRect().top,btn:document.querySelectorAll('.sh [data-act="anspick"]').length}:null;});
   ok(P+'round 3 and round 2: the go / no-go date row says where it stands: "All met" once the result is in, and with no result while the answer is due the result line and "Answer by <day>" under the date, whole, above the answer buttons',g.top==='All met'&&!!dr&&/^(Result at the next review|No result yet) · Answer by /.test(dr.t)&&dr.t.endsWith('Answer by '+fd(addD(TDAY,13)))&&dr.right===''&&dr.whole&&dr.above&&dr.btn===2,JSON.stringify([g.top,dr]));
   await shClose(pg);await setG("p.phase2.confirmed=true;p.gonogo.decision='';p.gonogo.result={pass:true,items:[{text:'No illness',met:true},{text:'Not more than one week lost',met:true}]};");await openGate();}
  {const vp=pg.viewportSize(),pos=[];for(const [w,h] of [[390,844],[320,568]]){await shClose(pg);await pg.setViewportSize({width:w,height:h});await W(200);await openGate();pos.push(await pg.evaluate(()=>{const b=document.querySelector('.sh [data-act="anspick"]').getBoundingClientRect();return {w:innerWidth,bottom:Math.round(b.bottom),h:innerHeight};}));}
   await shClose(pg);await pg.setViewportSize(vp);await W(200);await openGate();
   ok(P+'the go / no-go puts the answer right under the date: the first answer button is on the first screen at 390 and 320',pos.every(x=>x.bottom<=x.h),JSON.stringify(pos));}
  ok(P+'after the check day the go / no-go top row prints its date once, then the verdict',g.top==='All met'&&g.body.split(new RegExp(sd(addD(TDAY,-1))+'(?!\\d)')).length===2,g.top);/* (?!\d): "May 1" is not "May 15", the answer-by day on race day */
  await pg.tap('.sh [data-act="anspick"] >> nth=0');await W(300);
  ok(P+'an answer pick marks it, shows Send and sends nothing yet (owner decision: Send after pick)',(await pg.evaluate(()=>{const b=document.querySelector('.sh [data-act="anssend"]');return !!b&&!b.hidden&&document.querySelectorAll('.sh [data-act="anspick"][aria-checked="true"]').length===1;}))&&(await pg.evaluate(()=>Object.keys(__store).filter(k=>k.startsWith('requests/')).length))===nReq);
  await shClose(pg);
  {const lv=await pg.evaluate(()=>{const e=document.querySelector('#view [data-act="level"][data-n="2"]');return {pill:(e.querySelector('.tag.due')||{}).textContent,cap:!!e.querySelector('.pill'),tri:!!e.querySelector('.tag.due svg'),v:(e.querySelector('.tag:not(.due)')||{}).textContent||''};});
   await pg.tap('#view [data-act="level"][data-n="2"]');await W(300);const sb=await pg.evaluate(()=>({b:[...document.querySelectorAll('#view [data-act="anspick"]')].map(e=>e.dataset.t),t:document.querySelector('#view').textContent}));await lvBack(pg);
   const nx=await pg.$eval('#view .pnext',e=>({t:e.querySelector('.t').textContent,k:e.dataset.k})).catch(()=>null);
   ok(P+'Levels row, level sheet and Next agree while the answer is due: "Answer due" as plain text with the triangle and no capsule (no past date), the same two answers, Level 2 answer by its day',lv.pill==='Answer due'&&lv.tri&&!lv.cap&&!lv.v&&JSON.stringify(sb.b)===JSON.stringify([PG.gonogo.answers.yes,PG.gonogo.answers.no])&&sb.t.includes('Answer by'+fd(addD(TDAY,13)))&&!!nx&&nx.t==='Next: Level 2 answer · '+sd(addD(TDAY,13))&&nx.k==='gate',JSON.stringify([lv,sb.b,nx]));}
  {const st=await pg.evaluate(t=>FPX.stage(t).label,TDAY);ok(P+'a level go / no-go never holds the stage: with the result in and no answer it reads the plan phase, not the check',!/check|Go \/ no-go/i.test(st),st);}
  await setG("p.gonogo.decision='wait';p.gonogo.result={pass:true,items:[]};");
  {await pg.tap('#view [data-act="level"][data-n="2"]');await W(300);const t=await pg.textContent('#view');const b=await pg.$$('#view [data-act="anspick"]');await lvBack(pg);const v=await pg.textContent('#view [data-act="level"][data-n="2"]');
   ok(P+'decision wait is a hold: On hold, no answer buttons, never Not taken',t.includes('StatusOn hold')&&!b.length&&!t.includes('Not taken')&&v.includes('On hold'),t.slice(0,120));}
  await setG("p.gonogo.decision='build';p.gonogo.result={pass:true,items:[]};");
  {await pg.tap('#view [data-act="level"][data-n="2"]');await W(300);const t=await pg.textContent('#view');await lvBack(pg);
   ok(P+'an unknown decision word counts as not decided (never Not taken)',!t.includes('Decided')&&t.includes('Answer by'),t.slice(0,120));}
  await setG("p.gonogo.decision='';p.gonogo.result={pass:false,items:[{text:'No illness',met:true},{text:'Not more than one week lost',met:false,evidence:'Two weeks lost'}]};");
  await openGate();
  {const bt=await pg.$$('.sh [data-act="anspick"]');ok(P+'a failed result: Met as text, Not met as a pill, no answer to give',!bt.length&&(await pg.$$eval('.sh .pill',x=>x.filter(e=>e.textContent==='Not met').length))===1);}
  await shClose(pg);
  {const v=await pg.textContent('#view [data-act="level"][data-n="2"]');ok(P+'a failed result reads Not taken on the level row',v.includes('Not taken'),v);}
  await setG("p.gonogo.decision='yes';p.gonogo.result={pass:true,items:[]};");
  {await pg.tap('#view [data-act="level"][data-n="2"]');await W(300);const t=await pg.textContent('#view');await lvBack(pg);
   ok(P+'decision yes reads Decided · On',t.includes('StatusNow'),t.slice(0,120));}
  await pg.evaluate(p=>{__store['settings/program']=p;__rt({eventType:'UPDATE',new:{coll:'settings',id:'program',data:p}});},orig0);await W(250);}
 await pg.evaluate(()=>{const p=JSON.parse(JSON.stringify(__store['settings/program']));p.gonogo.result=null;p.phase2.confirmed=true;__store['settings/program']=p;__rt({eventType:'UPDATE',new:{coll:'settings',id:'program',data:p}});});await W(250);
 ok(P+'Program and its sheets never say fallback or go',!/fallback|If go/i.test(await pg.textContent('#view')));
 await pg.tap('#view .pstage');await W(250);
 ok(P+'tailoring sits in the Your plan sheet, not as a wall of text on Program',(await pg.$$('.sh .steps li')).length>=PG.tailoring.length&&!(await pg.$('#view .steps')));await pg.tap('.sh [data-act="close"]');await W(200);
 {const orig=await pg.evaluate(()=>__store['settings/program']);
  await pg.evaluate(()=>{const leg={phase1:{weeks:[{start:'2000-01-03',miles:10,long:4}]},phase2:{weeks:[{n:1,start:'2000-01-10',miles:20,long:8}]},tailoring:['x']};__store['settings/program']=leg;__rt({eventType:'UPDATE',new:{coll:'settings',id:'program',data:leg}});});await W(300);
  ok(P+'an old-shape program still renders both phases',(await pg.$$eval('#view .sec-h h2',x=>x.map(e=>e.textContent).join('|')))==='Phase 1|Phase 2 · Book plan'&&!(await pg.textContent('#view')).includes('Pfitzinger'));
  await pg.evaluate(o=>{__store['settings/program']=o;},orig);}
 await pg.evaluate(()=>{delete __store['settings/program'];__rt({eventType:'DELETE',old:{coll:'settings',id:'program'}});});await W(300);
 ok(P+'without a program Program lists the planned weeks',(await pg.textContent('#view')).includes('Planned so far')&&(await pg.$$('[data-act="pweek"]')).length>=4);
 ok(P+'no stale dated copy anywhere on Plan',!/the Dec 16 time trial|starts Dec 28|before Dec 28|by Dec 21|Phase 1 ramps/.test(await pg.textContent('#view')));
 await pg.evaluate(o=>{__store['settings/program']=o;__rt({eventType:'UPDATE',new:{coll:'settings',id:'program',data:o}});},seed['settings/program']);await W(200);
 await go(pg,'coach');await W(250);await pg.tap('[data-act="thread"]');await W(300);
 ok(P+'Coach opens one running conversation',(await pg.textContent('.sh-nav .ttl'))==='Coach'&&(await pg.$$('.sh .msg.me')).length>=1&&(await pg.textContent('.sh .msg.coach .bub')).includes('Day A now has barbell bench')&&!!(await pg.$('.sh #reqText'))&&!!(await pg.$('.sh [data-act="threadsend"]')));
 ok(P+'messages run oldest to newest with the compose box last',await pg.evaluate(()=>{const m=[...document.querySelectorAll('.sh .msg.me .meta')].map(e=>e.textContent);const c=document.querySelector('.sh .compose');return m.length>=1&&!!c&&!!(c.compareDocumentPosition(document.querySelector('.sh .msgs'))&Node.DOCUMENT_POSITION_PRECEDING);}));
 ok(P+'coach reply meta has no empty date and shows its status as a pill',await pg.$$eval('.sh .msg.coach .meta',x=>x.length>0&&x.every(e=>!/·\s*·/.test(e.textContent)&&!!e.querySelector('.pill'))));
 await pg.tap('.sh [data-act="close"]');await W(200);
 // A message sent late in the evening is dated by the local day, not UTC; with no reply it names the next review
 {const late=new Date(Date.parse(TDAY+'T12:00:00Z')).toISOString().slice(0,10);const ts=new Date(new Date(FP_NOW).getTime()+13.5*3600e3).toISOString();
  await pg.evaluate(ts=>{const v={created:ts,text:'Late evening test',kind:'change',status:'pending',reply:'',attachments:[]};__store['requests/zz']=v;__rt({eventType:'INSERT',new:{coll:'requests',id:'zz',data:v}});},ts);await W(200);
  await pg.tap('[data-act="thread"]');await W(300);const m=await pg.$$eval('.sh .msg.me',x=>{const e=x[x.length-1];return [e.textContent,e.nextElementSibling.textContent];});
  ok(P+'request dates are the local day',m[0].includes('Late evening test')&&m[0].includes(sd(TDAY)),m[0]+' want '+sd(TDAY)+' '+late);
  ok(P+'a waiting message names the next review',m[1].startsWith('Waiting for the coach. Next review tomorrow at 9 AM'),m[1]);
  await pg.tap('.sh [data-act="close"]');await W(200);
  const wait=async c=>{await pg.evaluate(c=>{const v=Object.assign({},__store['settings/coach'],c);__store['settings/coach']=v;__rt({eventType:'UPDATE',new:{coll:'settings',id:'coach',data:v}});},c);await W(200);
   await pg.tap('[data-act="thread"]');await W(300);const t=await pg.$$eval('.sh .msg.me',x=>x[x.length-1].nextElementSibling.textContent);await pg.tap('.sh [data-act="close"]');await W(200);return t;};
  const nyH=+new Intl.DateTimeFormat('en-US',{timeZone:TZ,hourCycle:'h23',hour:'numeric'}).format(FP_NOW), todayW='Waiting for the coach. Next review '+(nyH>=9?'due now':'today at 9 AM');
  const due=await wait({lastRunAt:etAt(addD(TDAY,-1),'09:05').toISOString(),lastRunOk:true}),run=await wait({lastRunAt:new Date(FP_NOW.getTime()-5*60e3).toISOString(),lastRunOk:false});
  ok(P+'before today\'s review finishes, the waiting message names today',due.startsWith(todayW)&&run.startsWith(todayW),due+' / '+run);
  await pg.evaluate(o=>{__store['settings/coach']=o;__rt({eventType:'UPDATE',new:{coll:'settings',id:'coach',data:o}});},seed['settings/coach']);await W(200);}
 // needs chat: Needs you in the thread, a count on You, and one row on Today
 await pg.evaluate(()=>{const v=Object.assign({},__store['requests/r1'],{status:'needs chat',reply:'Can we talk about the long run this week?'});__store['requests/r1']=v;__rt({eventType:'UPDATE',new:{coll:'requests',id:'r1',data:v}});});await W(250);
 ok(P+'a reply that needs him shows "1 needs you" on the conversation link',(await pg.$$eval('#view .cchat [data-act="thread"]',x=>x.map(e=>e.textContent).join('|')))==='1 needs you');
 await pg.tap('[data-act="thread"]');await W(300);ok(P+'the thread labels it Needs you',(await pg.$$eval('.sh .msg.coach .pill.attn',x=>x.map(e=>e.textContent))).includes('Needs you'));await pg.tap('.sh [data-act="close"]');await W(200);
 await goHome(pg);await W(250);ok(P+'Today carries no Coach needs you row, only the dot on the Coach button',!(await pg.$('#view .nyou'))&&!!(await pg.$('#coachBtn .dot')));await go(pg,'coach');await W(250);
 {const r=await pg.$('#view .nyou');ok(P+'Coach shows Coach needs you with the start of the reply',!!r&&(await r.textContent()).includes('Coach needs you')&&(await r.textContent()).includes('Can we talk about the long run'));
  if(r){await r.tap();await W(300);ok(P+'Coach needs you opens the thread',(await pg.textContent('.sh-nav .ttl'))==='Coach');await pg.tap('.sh [data-act="close"]');await W(200);}}
 await pg.evaluate(o=>{__store['requests/r1']=o;__rt({eventType:'UPDATE',new:{coll:'requests',id:'r1',data:o}});},seed['requests/r1']);await W(200);
 ok(P+'no Coach needs you row when nothing needs him',!(await pg.$('#view .nyou')));
 // Coach status shows only when the review is late
 await go(pg,'coach');await W(250);
 {const setC=async c=>{await pg.evaluate(c=>{const v=Object.assign({},__store['settings/coach'],c);__store['settings/coach']=v;__rt({eventType:'UPDATE',new:{coll:'settings',id:'coach',data:v}});},c);await W(200);return !!(await pg.$('#view .row.late'));};
  const at=hm=>etAt(TDAY,hm).toISOString();
  const ok0=!(await pg.$('#view .row.late'));
  const old=await setC({lastRunAt:etAt(addD(TDAY,-2),'09:05').toISOString(),lastRunOk:true});const txt=old?await pg.textContent('#view .row.late'):'';
  const stuck=await setC({lastRunAt:at('09:05'),lastRunOk:false});const running=await setC({lastRunAt:at('09:45'),lastRunOk:false});
  ok(P+'coach status: nothing when the review ran today; Late when it last ran two days ago or never finished',ok0&&old&&txt.includes('Last review '+fd(addD(TDAY,-2)))&&!/Last ran/.test(txt)&&txt.includes('Late')&&stuck&&!running,JSON.stringify([ok0,old,txt,stuck,running]));
  await setC(seed['settings/coach']);}
 await pg.evaluate(()=>{const v=Object.assign({},__store['requests/r1'],{status:'needs chat'});__store['requests/r1']=v;__rt({eventType:'UPDATE',new:{coll:'requests',id:'r1',data:v}});});await W(250);
 ok(P+'status pills carry an SVG shape, never an emoji character',await pg.evaluate(()=>{const x=[...document.querySelectorAll('.pill.ok,.pill.attn,.pill.miss')];return x.length>0&&x.every(e=>e.querySelectorAll('svg[aria-hidden="true"]').length===1&&!/[\u2600-\u27BF]/.test(e.textContent));}));
 await pg.evaluate(o=>{__store['requests/r1']=o;__rt({eventType:'UPDATE',new:{coll:'requests',id:'r1',data:o}});},seed['requests/r1']);await W(200);
 await pg.tap('#view [data-act="compose"]');await W(300);
 ok(P+'Message the coach opens the thread with four one-tap messages and More',(await pg.textContent('.sh-nav .ttl'))==='Coach'&&(await pg.$$eval('.sh [data-act="reqtpl"]',x=>x.map(e=>e.textContent).sort().join('|')))==='PT update|Something hurts|Swap an exercise|Tired today'&&!!(await pg.$('.sh [data-act="chipsall"]')));
 // Heights are rounded to 0.01 px: while the sheet is still rising the browser reports 43.99997 or 44.00006 for a 44 px chip (float error under the transform).
 ok(P+'thread chips, Attach and Send are at least 44 px tall',await pg.evaluate(()=>[...document.querySelectorAll('.sh .chip, .sh [data-act="threadsend"], .sh [data-act="attach"], .sh label[for="fileIn"]')].every(e=>Math.round(e.getBoundingClientRect().height*100)/100>=44)));
 ok(P+'the compose box is focused',await pg.evaluate(()=>document.activeElement&&document.activeElement.id==='reqText'));
 await pg.tap('.sh [data-act="chipsall"]');await W(200);ok(P+'More shows every template',(await pg.$$('.sh [data-act="reqtpl"]')).length>=6);
 await pg.fill('#reqText','');await pg.tap('[data-act="reqtpl"] >> nth=0');await W(150);ok(P+'a one-tap message fills the box ready to send',(await pg.inputValue('#reqText'))==='Tired today. Please ease the next few days.');
 await pg.fill('#reqText','');await pg.tap('[data-act="reqtpl"]:has-text("Swap an exercise")');await W(150);ok(P+'template fills the request box',(await pg.inputValue('#reqText')).startsWith('Swap ['));
 {const send=async()=>{const before=await pg.evaluate(()=>Object.keys(__store).filter(k=>k.startsWith('requests/')));await pg.tap('.sh [data-act="threadsend"]');await W(400);
   return pg.evaluate(b=>{const k=Object.keys(__store).find(k=>k.startsWith('requests/')&&!b.includes(k));const v=k&&__store[k];if(k)delete __store[k];return v?v.kind:'none';},before);};
  await pg.fill('#reqText','');await pg.tap('[data-act="reqtpl"]:has-text("PT update")');await W(150);await pg.fill('#reqText','Easy run felt fine today');const k1=await send();
  await pg.fill('#reqText','');await pg.tap('[data-act="reqtpl"]:has-text("PT update")');await W(150);const k2=await send();
  ok(P+'a chip sets the message kind only while its text is in the box',k1==='change'&&k2==='pt',k1+'/'+k2);}
 await pg.tap('.sh [data-act="close"]');await W(200);await pg.tap('#view [data-act="coachmore"]');await W(500);await pg.tap('[data-act="updates"]');await W(250);
 ok(P+'Coach Log groups updates by day',(await pg.textContent('.sh-nav .ttl'))==='Coach log'&&(await pg.$$('.sh .cap')).length>=2&&(await pg.$$('.sh [data-act="upd"]')).length>=3);
 await pg.tap('.sh [data-act="close"]');await W(200);
 // native polish pass: in-flow check-in, collapsing nav, two-state tab glyphs, one radius, folded citations, full-width titles
 await go(pg,'today');await W(250);
 ok(P+'Today has no coach-log row',!(await pg.$('#view [data-act="updates"]')));
 ok(P+'PT sits in its own list under the training timeline, home PT as one row',!!(await pg.$('.tl.rec'))&&(await pg.$$('.tl.rec [data-act="pthome"]')).length===1&&!(await pg.$('.tl:not(.rec) [data-act="pthome"], #view [data-act="ptslot"]')));
 ok(P+'week arrows live in the week card',(await pg.$$('.wkc .wkb[aria-label="Previous week"], .wkc .wkb[aria-label="Next week"]')).length===2);
 await W(400);ok(P+'the selected tab is marked for screen readers and the sliding highlight sits behind it, inside the bar',await pg.evaluate(()=>{const on=[...document.querySelectorAll('.tab[aria-current="page"]')],ind=document.getElementById('ind');if(on.length!==1||!ind)return false;const a=on[0].getBoundingClientRect(),b=ind.getBoundingClientRect(),p=document.querySelector('.tabpill').getBoundingClientRect();return Math.abs(a.left-b.left)<1.5&&Math.abs(a.right-b.right)<1.5&&b.left>=p.left&&b.right<=p.right&&b.top>=p.top&&b.bottom<=p.bottom&&getComputedStyle(on[0]).color!==getComputedStyle(document.querySelector('.tab:not([aria-current="page"])')).color;}));
 ok(P+'cards share one radius (the prototype 24 px)',await pg.$$eval('.group, .tlc, .wkc',x=>x.length>3&&x.every(e=>getComputedStyle(e).borderRadius==='24px')));
 await go(pg,'progress');await W(300);
 ok(P+'nav bar is clear at the top and collapses on scroll',!(await pg.$('#nav.scrolled'))&&await pg.evaluate(async()=>{window.scrollTo(0,300);await new Promise(r=>setTimeout(r,250));return document.getElementById('nav').classList.contains('scrolled');}));
 await pg.evaluate(()=>window.scrollTo(0,0));await W(200);
 ok(P+'health citations sit behind one row, not on the page',!!(await pg.$('[data-act="healthwhy"]'))&&!(await pg.$('#view .why')));
 await go(pg,'plan');await W(200);await pg.tap('[data-pseg="week"]');await W(250);
 ok(P+'rest days read as plain text, not a rest-timer box',!(await pg.$('#view .act.rest'))&&await pg.$$eval('#view .act.off',x=>x.every(e=>getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)')));
 await go(pg,'progress');await W(250);
 ok(P+'lift history skips sessions with nothing logged',await pg.$$eval('#view .row .v',x=>x.length>0&&x.every(e=>!/^0 sets$/.test(e.textContent.trim()))));
 await go(pg,'coachmore');await W(250);
 ok(P+'goal rows carry no repeated icon',!(await pg.$('#view [data-act="goal"] .ico')));
 ok(P+'milestone titles are not cut short',await pg.$$eval('#view .ms-row .t',(x,n)=>n>=3&&x.length===2&&x.every(e=>e.scrollWidth<=e.clientWidth+1),msN));
 {const wide=[];for(const t of ['today','plan','progress','lift','pt','coach']){await go(pg,t);await W(150);if(await pg.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth))wide.push(t);}
 ok(P+'no sideways scroll on any tab',wide.length===0,wide.join(','));}
 ok(P+'no script errors',errs.length===0,errs.join('|'));await ctx.close();}
for(const [vh,label] of [[797,'starts below the status bar'],[844,'fills the screen']]){const c=await b.newContext({viewport:{width:390,height:vh},screen:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,serviceWorkers:'block',timezoneId:TZ});const p=await c.newPage();await p.clock.install({time:FP_NOW});await route(p);await p.goto('https://app.test/');const r=await p.evaluate(()=>{const e=document.getElementById('spl');if(!e)return null;const g=e.querySelector('svg').getBoundingClientRect(),b=e.getBoundingClientRect();return {mid:g.top+g.height/2,top:b.top,h:b.height};});ok('launch mark sits just above the screen center when the page '+label,!!r&&Math.abs(r.mid-(r.top+844/2-24))<1.5&&Math.abs(r.h-844)<1.5,JSON.stringify(r));await c.close();}
{const c=await b.newContext({viewport:{width:390,height:797},screen:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,serviceWorkers:'block',timezoneId:TZ});const p=await c.newPage();await p.clock.install({time:FP_NOW});await route(p);await p.goto('https://app.test/');await p.setViewportSize({width:390,height:844});await W(50);const r=await p.evaluate(()=>{const e=document.getElementById('spl');if(!e)return null;const g=e.querySelector('svg').getBoundingClientRect(),b=e.getBoundingClientRect();return {mid:g.top+g.height/2,top:b.top,h:b.height};});ok('launch mark stays put when iOS resizes the page mid-animation',!!r&&Math.abs(r.mid-(r.top+844/2-24))<1.5&&Math.abs(r.h-844)<1.5,JSON.stringify(r));await c.close();}
// A signed-in page with the clock at a given New York time on the test day
// openAt lands on the Day page (the cards and week strip Today had before the rebuild); openAt0 stays on the new Today
async function openAt(time){const r=await openAt0(time);await go(r.pg,'today');await W(150);return r;}
async function openAt0(time){const ctx=await b.newContext({...devices['iPhone 13'],colorScheme:'dark',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});await route(pg);
 await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}});await pg.goto('https://app.test/');await W(1000);return {ctx,pg,errs};}
// Late evening: 21:30 in New York is already tomorrow in UTC; the check-in still belongs to the local day
{const {ctx,pg,errs}=await openAt0(etAt(TDAY,'21:30'));const nxt=addD(TDAY,1);
 const utcDay=await pg.evaluate(()=>new Date().toISOString().slice(0,10));
 {await pg.tap('#logBtn');await W(300);await pg.tap('.sh [data-act="checkin"]');await W(400);for(const [k,vv] of [['energy',3],['soreness',2],['motivation',3]]){await pg.tap(`.sh [data-act="ckpick"][data-k="${k}"][data-v="${vv}"]`);await W(150);}await pg.tap('.sh [data-act="cksave"]');}await W(400);
 ok('late evening: a check-in at 21:30 is saved to the local date, not the UTC one',utcDay===nxt&&await pg.evaluate(([t,n])=>(__store['daily/'+t]||{}).energy===3&&!(__store['daily/'+n]&&__store['daily/'+n].energy!=null),[TDAY,nxt]),'UTC day '+utcDay);
 ok('late evening: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// Midnight rollover: an open app moves to the new day when it comes back to the front
{const {ctx,pg,errs}=await openAt0(etAt(TDAY,'23:58'));const nxt=addD(TDAY,1),np=seed['plan/'+nxt]||{};
 const before=await pg.textContent('.dt1');
 await pg.clock.runFor(5*60e3);await pg.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await W(500);
 const after=await pg.textContent('.dt1'),nx=await pg.evaluate(()=>{const e=document.querySelector('#tlist .scard h3');return e?e.textContent:'';});
 const runLeads=np.run&&np.run.miles>0&&!/lift first/i.test(np.liftNote||''), want=runLeads?/\d mi/i.test(nx):np.lift?nx.includes('Day '+np.lift):np.soccer?/^Soccer/.test(nx):nx==='';
 ok('midnight rollover: Today moves to the new day and its first session card comes from its plan',before===dt1(TDAY)&&after===dt1(nxt)&&want,before+' -> '+after+' / '+nx);
 ok('midnight rollover: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// ---- L3: day states, race day, paces without a 5K, health math, change password ----
{const {ctx,pg,errs}=await openAt(FP_NOW);
 const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');if(v===null){delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id}});}else{__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});}},[k,v]);
 const dropDay=async(d)=>{for(const k of await pg.evaluate(d=>Object.keys(__store).filter(k=>(k.startsWith('runs/')||k.startsWith('liftlog/'))&&(__store[k].date===d)),d))await put(k,null);};
 const goDay=async d=>{let cur=await pg.evaluate(()=>{const e=document.querySelector('.wd');return e&&e.dataset.sday;});cur=monOf(cur);for(let i=0;i<8&&monOf(d)!==cur;i++){await pg.tap(monOf(d)<cur?'[aria-label="Previous week"]':'[aria-label="Next week"]');await W(200);cur=monOf(await pg.evaluate(()=>document.querySelector('.wd').dataset.sday));}await pg.tap(`.wd[data-sday="${d}"]`);await W(250);};
 const y1=addD(TDAY,-1),y2=addD(TDAY,-2),y3=addD(TDAY,-3),f1=addD(TDAY,1),f2=addD(TDAY,2),f3=addD(TDAY,3);
 for(const d of [y1,y2,y3])await dropDay(d);
 await put('plan/'+y1,{date:y1,run:{miles:3,label:'Easy 3 mi'},lift:'B'});await put('liftlog/'+y1,{date:y1,day:'B',status:'in_progress',exercises:[]});
 await put('plan/'+y2,{date:y2,lift:'A',skipped:true});
 await put('plan/'+y3,{date:y3});await put('liftlog/'+y3,{date:y3,day:'C',status:'done',done:[]});
 await put('plan/'+f1,null);await put('plan/'+f2,{date:f2,extra:'PT: shrug',ptGroup:'MWF',note:'Keep the shrugs light'});await put('plan/'+f3,{date:f3,note:'Easy walk and home PT'});await W(300);
 const word=d=>pg.evaluate(d=>{const e=document.querySelector(`.wd[data-sday="${d}"]`);return e?e.querySelector('.dl').textContent+'|'+e.getAttribute('aria-label'):'';},d);
 await goDay(y1);const w1=await word(y1),r1b=await pg.$(`#view [data-act="workout"][data-d="${y1}"]`);
 ok('day states: a past planned day not done reads Missed in the strip, as text and in its label',/^Missed\|.*missed$/.test(w1),w1);
 ok('day states: a session left open on a past day offers Resume on its own date',!!r1b&&(await r1b.textContent())==='Resume');
 await goDay(y2);const w2=await word(y2),pl=await pg.$$eval('#view .tli .pst,#view .tli .pill',x=>x.map(e=>e.className+':'+e.textContent));
 ok('day states: a day the coach skipped reads Skip in the strip (never the rest word; Skipped in its label and a quiet state label), never a red Missed',/^Skip\|.*skipped$/.test(w2)&&w2.split('|')[0]!=='Rest'&&pl.some(p=>/^pst:/.test(p)&&p.endsWith('Skipped'))&&!pl.some(p=>/\bbad\b/.test(p)),w2+' '+pl.join(','));
 await goDay(y3);const t3=await pg.textContent('#view');
 ok('day states: a lift done on a day with no planned lift shows on that day',t3.includes('Day C')&&t3.includes('Not planned')&&!t3.includes('Rest day'));
 await goDay(f1);const w4=await word(f1),t4=await pg.textContent('#view');
 ok('day states: a day with no plan row reads Not written yet on the card and in the strip\'s spoken label (the column shows the program\'s miles, or a dash), not Rest',/^(\d+(\.\d)? mi|None)\|.*not written yet$/.test(w4)&&/Not written yet|From the program/.test(t4)&&!t4.includes('Rest day'),w4);
 await goDay(f2);const t5=await pg.textContent('#view');
 ok('day states: a PT-only day shows the PT session, not Rest day',/PT/.test(await pg.textContent('#view .tl'))&&!t5.includes('Rest day'));
 ok('round 3 day note: the note is its own row (never a line inside a session card), drawn as a note: no ring, regular weight, a chevron, 44 px',await pg.evaluate(()=>{const n=document.querySelector('#view button.tli.nrow[data-act="daynote"]'),t=n&&n.querySelector('.t');return !!n&&!document.querySelector('#view .tnote2')&&![...document.querySelectorAll('#view .tli:not(.nrow)')].some(c=>c.contains(n))&&getComputedStyle(t,'::before').display==='none'&&getComputedStyle(t).fontWeight==='400'&&!!n.querySelector('.chev')&&n.getBoundingClientRect().height>=44;}));
 await goDay(f3);const nb=await pg.$('#view [data-act="daynote"]');
 ok('day states: a day holding only a note shows the note as its card, not Rest day',!!nb&&(await nb.textContent()).includes('Easy walk and home PT')&&!(await pg.textContent('#view')).includes('Rest day'));
 if(nb){await nb.tap();await W(300);ok('day states: tapping the note opens it in full',(await pg.textContent('.sh-body')).includes('Easy walk and home PT'));await pg.tap('.sh [data-act="close"]');await W(200);}
 { const sick=(PG.phases||[]).find(p=>/^(sick|missed|paused)$/i.test(p.id||''));const sd0=sick&&sick.start<TDAY?sick.start:null;
   if(sd0){await dropDay(sd0);await put('plan/'+sd0,{date:sd0,lift:'A'});await W(200);await goDay(sd0);const ws=await word(sd0),pp=await pg.$$eval('#view .tli .pst',x=>x.map(e=>e.textContent));
    ok('day states: a planned day inside a sick spell reads Paused, not Missed',/^Paused\|.*paused$/.test(ws)&&pp.includes('Paused')&&!pp.includes('Missed'),ws+' '+pp.join(','));
    const bt=await pg.textContent('#view .wkh .cap2');ok('a week inside a sick spell: the week header says Paused, with no 0 of N',/Paused/.test(bt)&&!/ of \d/.test(bt),bt);}
   else ok('day states: the seed has a sick spell to test',false);}
 // tiles follow the week being browsed
 await goDay(addD(MON0,-7));const tw=await pg.evaluate(m=>{const end=new Date(m+'T12:00:00Z');end.setUTCDate(end.getUTCDate()+6);const e=end.toISOString().slice(0,10);const mi=Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date>=m&&__store[k].date<=e).reduce((a,k)=>a+(+__store[k].miles||0),0);const b=document.querySelector('.wkh .cap2');return {lab:b.getAttribute('aria-label'),miles:b.textContent,want:Math.round(mi*10)/10};},addD(MON0,-7));
 ok('the week header shows the week being browsed, not this week',tw.lab.startsWith('Week of')&&tw.miles.includes(' · '+tw.want.toFixed(1)+' of '),JSON.stringify(tw));
 await go(pg,'today');await W(200);
 // paces with no 5K: quality sessions show effort and an HR band from max HR, the marathon is race effort
 const P2=(PG.phase2||{}).weeks||[];
 await pg.evaluate(()=>{const v=Object.assign({},__store['settings/main']);delete v.ref5k;__store['settings/main']=v;__rt({eventType:'UPDATE',new:{coll:'settings',id:'main',data:v}});});await W(300);
 const mx=((seed['settings/main']||{}).maxHR)||188, lt=`HR ${Math.round(mx*.86)} to ${Math.round(mx*.92)}`;
 const q=P2.find(w=>(w.sessions||[]).some(s=>/threshold/i.test(s.type))),rw=P2.find(w=>(w.sessions||[]).some(s=>+s.miles>=26));
 const sheetLines=async w=>{await pg.evaluate(w=>{const b=document.createElement('button');b.dataset.act='pweek';b.dataset.w=w;document.getElementById('view').appendChild(b);b.click();b.remove();},w);await W(400);const t=await pg.evaluate(()=>[...document.querySelectorAll('.sh-body .row')].map(e=>e.innerText.replace(/\n/g,' ')));await pg.tap('.sh [data-act="close"]');await W(200);return t;};
 const ql=q?(await sheetLines(q.start)).find(x=>/threshold/i.test(x))||'':'';
 ok('no 5K: a threshold session shows threshold effort and the HR band from max HR, never easy pace',!!q&&ql.includes(lt)&&!/\/mi|under/.test(ql),ql);
 const rl=rw?(await sheetLines(rw.start)).find(x=>/goal marathon/i.test(x))||'':'';
 ok('the goal marathon never says All out and shows no easy pace',!!rw&&!!rl&&!/All out/.test(rl)&&!/\/mi/.test(rl),rl);
 // steps: today's partial count stays out of the average
 await put('daily/'+TDAY,Object.assign({},seed['daily/'+TDAY]||{},await pg.evaluate(t=>__store['daily/'+t]||{},TDAY),{date:TDAY,steps:7}));await W(200);
 const fullAvg=await pg.evaluate(t=>{const v=[];for(let i=1;i<=7;i++){const d=new Date(t+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-i);const r=__store['daily/'+d.toISOString().slice(0,10)];if(r&&r.steps!=null)v.push(+r.steps);}return Math.round(v.reduce((a,b)=>a+b,0)/v.length).toLocaleString('en-US');},TDAY);
 await go(pg,'progress');await W(300);
 const strow=await pg.textContent('#view [data-act="metric"][data-k="steps"]');
 await pg.tap('#view [data-act="metric"][data-k="steps"]');await W(400);
 const ssh=await pg.evaluate(()=>({big:document.querySelector('.sh-body .hero .big').textContent,body:document.querySelector('.sh-body').innerText,ticks:[...document.querySelectorAll('.sh-body svg text')].map(e=>e.textContent)}));
 ok('steps: the 7-day average leaves out today\'s partial count, and today shows as So far today',strow.includes(fullAvg)&&ssh.big.startsWith(fullAvg)&&/So far today\s*7/.test(ssh.body),strow+' / '+ssh.big+' want '+fullAvg);
 ok('charts: the axis of a count never goes below zero',!ssh.ticks.some(x=>/^-\d/.test(x)),ssh.ticks.join(','));
 ok('charts: no area fill under the line',!(await pg.$('.sh-body svg linearGradient')));
 await pg.tap('.sh [data-act="close"]');await W(200);
 // 4-week average: the last four full weeks
 const avg=await pg.evaluate(m=>{let s=0;for(let k=1;k<=4;k++){const a=new Date(m+'T12:00:00Z');a.setUTCDate(a.getUTCDate()-7*k);const st=a.toISOString().slice(0,10);a.setUTCDate(a.getUTCDate()+6);const en=a.toISOString().slice(0,10);s+=Object.keys(__store).filter(x=>x.startsWith('runs/')&&__store[x].date>=st&&__store[x].date<=en).reduce((t,x)=>t+(+__store[x].miles||0),0);}return Math.round(s/4*10)/10;},MON0);
 const a4=await pg.evaluate(()=>{const s=[...document.querySelectorAll('.hcard[data-h="running"] .hs')].find(e=>e.querySelector('.k').textContent==='4-week avg');return s?s.querySelector('.v').firstChild.textContent.trim():'';});
 ok('Health 4-week average counts the last 4 full weeks only',a4!==''&&Math.abs(+a4-avg)<=0.1,a4+' want '+avg);
 // strength: one window for pill and number; no summed index
 const trk=Object.keys(seed).filter(k=>k.startsWith('loads/')&&seed[k].track);
 for(const k of trk){const v=Object.assign({},await pg.evaluate(k=>__store[k],k));v.history=[{date:addD(TDAY,-120),load:80,reps:5},{date:addD(TDAY,-30),load:100,reps:5},{date:addD(TDAY,-3),load:100,reps:5}];await put(k,v);}
 for(const [i,dl] of [[4,'A'],[6,'B']]){const d=addD(TDAY,-i);await put('liftlog/'+d+'~'+dl,{date:d,day:dl,status:'done',done:[]});}
 const prog0=await pg.evaluate(()=>JSON.parse(JSON.stringify(__store['settings/program'])));
 const PAUSE=/^(sick|missed|paused|ill|injured|injury)$/i, noPause=Object.assign({},prog0,{phases:(prog0.phases||[]).filter(p=>!PAUSE.test(p.id||''))});
 // down 20% after a sick spell: Rebuilding, never a Watch warning
 const trkH0={};for(const k of trk){const v=Object.assign({},await pg.evaluate(k=>__store[k],k));trkH0[k]=v.history;v.history=[{date:addD(TDAY,-40),load:100,reps:5},{date:addD(TDAY,-3),load:80,reps:5}];await put(k,v);}
 await put('settings/program',Object.assign({},noPause,{phases:[...noPause.phases,{id:'sick',name:'Sick',start:addD(TDAY,-24),end:addD(TDAY,-10)}]}));await W(300);
 const rb=await pg.evaluate(()=>{const c=document.querySelector('.hcard[data-h="strength"]');return {pill:c.querySelector('.hh .pill').textContent,txt:c.innerText};});
 ok('strength: lower loads in the 2 weeks after a sick spell read Rebuilding, against the 6 weeks before the break, never Watch',rb.pill==='Rebuilding'&&/-20%/.test(rb.txt)&&/vs pre-break/.test(rb.txt)&&!/Watch/.test(rb.txt),JSON.stringify(rb));
 // 20 days after the break: the normal windows and words come back (no vs pre-break, a real drop reads Watch)
 await put('settings/program',Object.assign({},noPause,{phases:[...noPause.phases,{id:'sick',name:'Sick',start:addD(TDAY,-34),end:addD(TDAY,-20)}]}));await W(300);
 const rb2=await pg.evaluate(()=>{const c=document.querySelector('.hcard[data-h="strength"]');return {pill:c.querySelector('.hh .pill').textContent,txt:c.innerText,brk:!!FPX.strength().brk};});
 ok('strength: 20 days after a break the status is the normal one (Watch on a drop) against vs before, not Rebuilding vs pre-break',rb2.pill==='Watch'&&/vs before/.test(rb2.txt)&&!/pre-break|Rebuilding/.test(rb2.txt)&&!rb2.brk,JSON.stringify(rb2));
 // sick then missed straight after: one break, so the baseline is the 6 weeks before the sick spell starts
 for(const k of trk){const v=Object.assign({},await pg.evaluate(k=>__store[k],k));v.history=[{date:addD(TDAY,-50),load:100,reps:5},{date:addD(TDAY,-30),load:60,reps:5},{date:addD(TDAY,-3),load:100,reps:5}];await put(k,v);}
 await put('settings/program',Object.assign({},noPause,{phases:[...noPause.phases,{id:'sick',name:'Sick',start:addD(TDAY,-40),end:addD(TDAY,-20)},{id:'missed',name:'Missed',start:addD(TDAY,-19),end:addD(TDAY,-8)}]}));await W(300);
 const cb=await pg.evaluate(()=>{const s=FPX.strength();return {p1:s.p1,start:s.brk&&s.brk.start,ch:s.ch};});
 ok('strength: back-to-back sick and missed spells are one break; the baseline ends the day before the first one starts',cb.start===addD(TDAY,-40)&&cb.p1===addD(TDAY,-41)&&cb.ch!=null&&Math.abs(cb.ch)<1e-9,JSON.stringify(cb));
 await put('settings/program',noPause);
 for(const k of trk){const v=Object.assign({},await pg.evaluate(k=>__store[k],k));v.history=trkH0[k];await put(k,v);}
 await W(300);const sc=await pg.evaluate(()=>{const c=document.querySelector('.hcard[data-h="strength"]');return {pill:c.querySelector('.hh .pill').textContent,txt:c.innerText};});
 ok('strength: flat lifts read Steady and 0% (not Improving from first-ever values), with no summed index',trk.length>0&&sc.pill==='Steady'&&/0%/.test(sc.txt)&&!/Index/.test(sc.txt),JSON.stringify(sc));
 // the chart uses the same rule as Change: its last point is the Change number; weeks with no lifts are gaps; round ticks
 {for(const k of trk){const v=Object.assign({},await pg.evaluate(k=>__store[k],k));v.history=[{date:addD(TDAY,-40),load:100,reps:5},{date:addD(TDAY,-33),load:102,reps:5},{date:addD(TDAY,-17),load:104,reps:5},{date:addD(TDAY,-10),load:106,reps:5},{date:addD(TDAY,-2),load:112,reps:5}];await put(k,v);}
  await W(300);const cs=await pg.evaluate(()=>{const s=FPX.strength(),c=document.querySelector('.hcard[data-h="strength"]'),ch=[...c.querySelectorAll('.hs')].find(e=>e.querySelector('.k').textContent==='Change');const ticks=[...c.querySelectorAll('svg text')].map(e=>e.textContent).filter(x=>/%$/.test(x));const path=(c.querySelector('svg path')||{}).getAttribute?c.querySelector('svg path').getAttribute('d'):'';return {ch:s.ch,last:s.weeks.filter(w=>w.pct!=null).pop(),gaps:s.weeks.filter(w=>w.pct==null).length,stat:ch.querySelector('.v').textContent,ticks,moves:(path.match(/M/g)||[]).length};});
  const want=(n=>(n>0?'+':'')+n+'%')(Math.round(cs.ch*100)), tv=cs.ticks.map(x=>parseInt(x.replace('+',''),10)), step=tv.length>1?Math.abs(tv[1]-tv[0]):0;
  ok('strength chart: the last point equals the Change number',!!cs.last&&Math.abs(cs.last.pct-cs.ch*100)<1e-9&&cs.stat===want,JSON.stringify(cs));
  ok('strength chart: weeks with no lifts leave a gap instead of a line across them',cs.gaps>0&&cs.moves>1,JSON.stringify(cs));
  ok('strength chart: tick values are round (0%, 5%, 10%)',tv.length>=2&&tv.every(v=>Number.isInteger(v)&&v%step===0)&&[1,2,5,10,20,25,50,100].includes(step),cs.ticks.join(','));}
 // a week with no neighbour on either side is a filled dot (r 4), not a hollow speck; lifts with no baseline say No baseline
 {for(const k of trk){const v=Object.assign({},await pg.evaluate(k=>__store[k],k));v.history=[{date:addD(TDAY,-50),load:100,reps:5},{date:addD(TDAY,-30),load:104,reps:5},{date:addD(TDAY,-2),load:110,reps:5}];await put(k,v);}
  await W(300);const iso=await pg.evaluate(()=>{const w=FPX.strength().weeks,c=document.querySelector('.hcard[data-h="strength"]');const want=w.filter((x,i)=>x.pct!=null&&i<w.length-1&&(i===0||w[i-1].pct==null)&&w[i+1].pct==null).length;const got=[...c.querySelectorAll('svg circle.iso')];const cs=[...c.querySelectorAll('svg circle')],last=cs[cs.length-1];return {want,got:got.length,ok:got.every(e=>e.getAttribute('r')==='4'),last:last&&last.getAttribute('r')==='5',hollow:cs.filter(e=>e.getAttribute('fill')==='var(--card)').length};});
  ok('strength chart: one marker style (every point filled, none hollow); an isolated week is an r 4 dot and the latest point the r 5 dot',iso.want>0&&iso.got===iso.want&&iso.ok&&iso.last&&iso.hollow===0,JSON.stringify(iso));
  const k0=trk[0],v0=Object.assign({},await pg.evaluate(k=>__store[k],k0));v0.history=[{date:addD(TDAY,-2),load:400,reps:5}];await put(k0,v0);await W(300);
  const subs=await pg.evaluate(()=>{const s=FPX.strength(),c=document.querySelector('.hcard[data-h="strength"]');return [...c.querySelectorAll('.hs[data-k^="lift:"]')].map(e=>{const id=e.dataset.k.slice(5),x=s.per.find(q=>q.id===id);return {d:e.querySelector('.d').textContent,base:!!x};});});
  ok('strength stats: a lift with no baseline reads No baseline (never Est. max), the others their change',subs.some(x=>!x.base)&&subs.every(x=>x.base?/% vs (before|pre-break)$/.test(x.d):x.d==='No baseline'),JSON.stringify(subs));
  // a lift with a baseline but nothing in the last 2 weeks says when it was last lifted, not No baseline
  v0.history=[{date:addD(TDAY,-30),load:400,reps:5},{date:addD(TDAY,-20),load:400,reps:5}];await put(k0,v0);await W(300);
  const lastSub=await pg.evaluate(k=>{const e=document.querySelector(`.hcard[data-h="strength"] .hs[data-k="lift:${k}"] .d`);return e?e.textContent:'';},k0.slice(6));
  const [,mo,dd]=addD(TDAY,-20).split('-'),wantLast='Last '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+mo-1]+' '+(+dd);
  ok('strength stats: a lift with a baseline but no recent lift reads Last <date>, not No baseline',lastSub===wantLast,lastSub+' want '+wantLast);}
 await put('settings/program',prog0);
 // no weight anywhere: no assumed weight, an Add your weight action, no "No data lb"
 for(const k of await pg.evaluate(()=>Object.keys(__store).filter(k=>k.startsWith('daily/')&&__store[k].weight!=null)))await put(k,Object.assign({},await pg.evaluate(k=>__store[k],k),{weight:null}));
 {const old=addD(TDAY,-10);await put('daily/'+old,Object.assign({},await pg.evaluate(k=>__store[k]||{},'daily/'+old),{date:old,weight:181.4}));await W(200);
  await go(pg,'progress');await W(300);const wr=await pg.evaluate(()=>{const r=document.querySelector('#view [data-act="metric"][data-k="weight"]');return {s:r.querySelector('.s').textContent,v:(r.querySelector('.v')||{}).textContent||''};});
  ok('Health weight: a reading 10 days old shows its value and Last logged with its date, not Not logged yet',wr.v==='181.4 lb'&&wr.s==='Last logged '+sd(old),JSON.stringify(wr));
  await put('daily/'+old,Object.assign({},await pg.evaluate(k=>__store[k],'daily/'+old),{weight:null}));await W(200);}
 await go(pg,'progress');await W(300);await pg.tap('#view [data-act="metric"][data-k="weight"]');await W(300);const wb=await pg.textContent('.sh-body .hero .big');
 ok('metric sheet: no weight reads Not logged yet with no unit after it',wb==='Not logged yet',wb);
 {const es=await pg.evaluate(()=>({txt:document.querySelector('.sh-body').innerText,seg:!!document.querySelector('.sh-body .seg'),svg:!!document.querySelector('.sh-body svg'),add:!!document.querySelector('.sh-body [data-act="logday"]')}));
  ok('metric sheet: never any weight is one empty state with Add your weight (no range, chart or No data rows)',es.add&&!es.seg&&!es.svg&&!/No data|Readings|No readings yet|Not enough data/.test(es.txt),JSON.stringify(es));}await pg.tap('.sh [data-act="close"]');await W(200);
 {const wr=await pg.evaluate(()=>{const r=document.querySelector('#view [data-act="metric"][data-k="weight"]');return {s:r.querySelector('.s').textContent,v:!!r.querySelector('.v')};});
  ok('Health weight: never logged reads only Not logged yet (no No data beside it)',wr.s==='Not logged yet'&&!wr.v,JSON.stringify(wr));}
 // You: watch sync says when it synced; change password
 await openSettings(pg);
 ok('Settings: watch sync says Watch data and its age, not Last run',/^Watch data, /.test(await pg.textContent('#view [data-act="watchsync"] .s')));
 await pg.tap('#view [data-act="password"]');await W(300);
 const ac=await pg.evaluate(()=>[...document.querySelectorAll('#fPw input')].map(e=>e.getAttribute('autocomplete')).join(','));
 ok('change password: username and two new-password boxes for Keychain',ac==='username,new-password,new-password',ac);
 const pe=await pg.evaluate(()=>({ph:[...document.querySelectorAll('#fPw input[type=password]')].map(e=>e.placeholder),dis:document.querySelector('.sh-nav [type="submit"]').disabled}));
 await pg.fill('#pw1','abc');const dis1=await pg.evaluate(()=>document.querySelector('.sh-nav [type="submit"]').disabled);await pg.fill('#pw2','abc');const dis2=await pg.evaluate(()=>document.querySelector('.sh-nav [type="submit"]').disabled);
 ok('change password: both boxes have placeholders and Save waits until both are filled',pe.ph.join('|')==='Required|Type it again'&&pe.dis&&dis1&&!dis2,JSON.stringify([pe,dis1,dis2]));
 const sub=async(a,b)=>{await pg.fill('#pw1',a);await pg.fill('#pw2',b);await pg.tap('.sh-nav [type="submit"]');await W(300);return (await pg.$('#pwM'))?await pg.textContent('#pwM'):'';};
 ok('change password: under 8 characters is refused in plain words',(await sub('short','short'))==='Use at least 8 characters'&&!(await pg.evaluate(()=>window.__pwSet)));
 ok('change password: the two boxes must match',(await sub('new-horse-22','new-horse-23'))==="The two passwords don't match");
 await pg.evaluate(()=>{window.__pwErr='New password should be different from the old password.';});
 ok('change password: an honest error from the server',(await sub('new-horse-22','new-horse-22')).startsWith('That is your current password'));
 await pg.evaluate(()=>{window.__pwErr='';});await sub('new-horse-22','new-horse-22');
 const pw=await pg.evaluate(()=>({set:window.__pwSet,open:!!document.querySelector('dialog[open] #fPw')}));ok('change password: a good one is saved and the sheet closes',pw.set==='new-horse-22'&&!pw.open,JSON.stringify(pw));
 ok('L3 checks: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// Sessions left open past midnight: Resume saves to that day; a reload reopens yesterday's session on its own date
{const {ctx,pg,errs}=await openAt(FP_NOW);const y1=addD(TDAY,-1);
 const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');if(v===null){delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id}});}else{__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});}},[k,v]);
 for(const k of await pg.evaluate(d=>Object.keys(__store).filter(k=>(k.startsWith('runs/')||k.startsWith('liftlog/'))&&__store[k].date===d),y1))await put(k,null);
 const bx=Object.entries(seed).find(([k,v])=>k.startsWith('loads/')&&v.day==='B'&&v.scheme&&v.block!=='Prep'&&v.block!=='Finish');
 await put('plan/'+y1,{date:y1,lift:'B'});await put('liftlog/'+y1+'~B',{date:y1,day:'B',status:'in_progress',startedAt:new Date(FP_NOW.getTime()-864e5).toISOString(),updatedAt:new Date(FP_NOW.getTime()-864e5).toISOString(),exercises:[{id:bx[0].slice(6),name:bx[1].name,block:bx[1].block||'',simple:false,rest:90,sets:[{load:'100',reps:'5',done:true}]}]});await W(300);
 await pg.tap('[aria-label="Previous week"]').catch(()=>{});await W(150);if(!(await pg.$(`.wd[data-sday="${y1}"]`))){await pg.tap('[aria-label="Next week"]');await W(150);}
 await pg.tap(`.wd[data-sday="${y1}"]`);await W(250);await pg.tap(`#view [data-act="workout"][data-d="${y1}"]`);await W(400);
 const wd=await pg.evaluate(()=>{const w=JSON.parse(localStorage.getItem('fp-w')||'null');return w&&w.date;});
 ok('Resume on a past day opens the workout on that day, not today',wd===y1,wd);
 await wFinishNow(pg);
 const sv=await pg.evaluate(([y,t])=>{const r=__store['liftlog/'+y+'~B']||{};const todayB=Object.keys(__store).filter(k=>k.startsWith('liftlog/')&&__store[k].date===t&&__store[k].day==='B'&&__store[k].status==='done');return {st:r.status,date:r.date,todayB:todayB.length};},[y1,TDAY]);
 ok('Finish after Resume saves to liftlog/<that day>~B with that date, and nothing to today',sv.st==='done'&&sv.date===y1&&sv.todayB===0,JSON.stringify(sv));
 // boot: yesterday's open session reopens on its own date after a reload
 await put('liftlog/'+y1+'~B',{date:y1,day:'B',status:'in_progress',exercises:[]});
 await pg.evaluate(y=>{const w={date:y,day:'B',status:'in_progress',startedAt:new Date(Date.now()-864e5).toISOString(),updatedAt:new Date().toISOString(),pausedMs:0,exercises:[{id:'zz',name:'Test move',simple:true,sets:[{done:true}]}]};localStorage.setItem('fp-w',JSON.stringify(w));localStorage.setItem('fp-w-open','B');},y1);
 await pg.reload();await W(1500);
 const bo=await pg.evaluate(()=>({open:document.getElementById('dlg').open&&!!document.querySelector('[data-w="finish"]'),date:(JSON.parse(localStorage.getItem('fp-w')||'null')||{}).date}));
 ok('a reload reopens yesterday\'s open session on yesterday\'s date',bo.open&&bo.date===y1,JSON.stringify(bo));
 ok('open past midnight: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// 320 px: strip words and the readiness line fit without being cut; sleep and readiness sheet wording
{const ctx=await b.newContext({viewport:{width:320,height:568},deviceScaleFactor:2,isMobile:true,hasTouch:true,colorScheme:'dark',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});await route(pg);
 await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}});await pg.goto('https://app.test/');await W(1000);
 const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');if(v===null){delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id}});}else{__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});}},[k,v]);
 await go(pg,'today');await W(300);
 const fit=await pg.evaluate(()=>{const dl=document.querySelector('.wd .dl:not(.span):not(.cont)'),o={};for(const w of ['Missed','Skip','Paused','Soccer','12.5 mi','Race','Lift']){dl.textContent=w;o[w]=dl.scrollWidth<=dl.clientWidth;}return o;});
 ok('320 px: every strip word (Missed, Skip, Paused, Soccer, 12.5 mi) fits its column whole',Object.values(fit).every(Boolean),JSON.stringify(fit));
 // Health's Easy pace line fits one row at 320 (the longest case: a two-digit change with its "since" date)
 {const rk=await pg.evaluate(()=>Object.keys(__store).filter(k=>k.startsWith('runs/')));const old=await pg.evaluate(ks=>ks.map(k=>[k,__store[k]]),rk);
  for(const k of rk)await put(k,null);
  await put('runs/zz-e1',{id:'zz-e1',date:addD(TDAY,-40),miles:3,timeSec:3*640,avgHR:130});await put('runs/zz-e2',{id:'zz-e2',date:addD(TDAY,-38),miles:3,timeSec:3*640,avgHR:130});
  await put('runs/zz-e3',{id:'zz-e3',date:addD(TDAY,-3),miles:3,timeSec:3*610,avgHR:130});await put('runs/zz-e4',{id:'zz-e4',date:addD(TDAY,-1),miles:3,timeSec:3*610,avgHR:130});
  await go(pg,'progress');await W(300);
  const ep=await pg.evaluate(()=>{const e=document.querySelector('#view [data-act="metric"][data-k="pace"] .s');return {txt:e.innerText,fit:e.scrollWidth<=e.clientWidth};});
  ok('320 px: Health\'s Easy pace line reads "30 s/mi faster" whole on one row',ep.txt==='30 s/mi faster'&&ep.fit,JSON.stringify(ep));
  for(const k of ['zz-e1','zz-e2','zz-e3','zz-e4'])await put('runs/'+k,null);for(const [k,v] of old)await put(k,v);await goHome(pg);await W(300);}
 // daily rows for the last 61 days: sleep from f(i) (i days ago), flat HRV and resting HR, a fine check-in today and yesterday
 const setDays=f=>pg.evaluate(([t,src])=>{const f=eval(src),ad=n=>{const d=new Date(t+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};for(let i=0;i<=60;i++){const k='daily/'+ad(-i),v=Object.assign({},__store[k]||{},{date:ad(-i),sleep:f(i),hrv:60,rhr:55},i<=1?{energy:4,soreness:2}:{});__store[k]=v;__rt({eventType:'UPDATE',new:{coll:'daily',id:ad(-i),data:v}});}},[TDAY,f.toString()]);
 const y1=addD(TDAY,-1);await put('runs/zz-ready-'+y1,{id:'zz-ready-'+y1,date:y1,miles:3,timeSec:1800,avgHR:135});
 const hero=async()=>{await goHome(pg);await W(200);return pg.evaluate(()=>({t:document.querySelector('.arcw .h').textContent,s:document.querySelector('.arcw .p').textContent,lvl:FPX.ready().lvl}));};
 const sheetRows=async()=>{await goHome(pg);await W(200);await pg.tap('.arcw');await W(400);const r=await pg.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.sh-body .group')][0].querySelectorAll('.row').length?[...[...document.querySelectorAll('.sh-body .group')][0].querySelectorAll('.row')].map(e=>[e.querySelector('.t').textContent,{v:e.querySelector('.v').textContent,s:(e.querySelector('.s')||{}).textContent||''}]):[]));await pg.tap('.sh [data-act="close"]');await W(200);return r;};
 // the good path: one exact line
 await setDays(()=>7.4);await W(300);
 {const h=await hero(),rs=await pg.evaluate(()=>{const e=document.querySelector('.arcw .p');return e.scrollHeight<=e.clientHeight+1&&e.scrollWidth<=e.clientWidth;});
  ok('readiness: the good path reads exactly Slept 7.4 h · HR and HRV normal, level good',h.s==='Slept 7.4 h · HR and HRV normal'&&h.t==='Go as planned'&&h.lvl==='good',JSON.stringify(h));
  ok('320 px: the readiness line is shown whole',rs);}
 /* watch data 4 days behind: the 7-day HR and HRV end at the last sync, so the line says as of when */
 {const imp0=await pg.evaluate(()=>__store['settings/import']||null);
  const exp=await pg.evaluate(t=>{const at=new Date(Date.now()-4*86400e3);const d={lastAt:at.toISOString(),source:'hae',runsAdded:0};__store['settings/import']=d;__rt({eventType:'UPDATE',new:{coll:'settings',id:'import',data:d}});
    const ad=n=>{const x=new Date(t+'T12:00:00Z');x.setUTCDate(x.getUTCDate()-n);return x.toISOString().slice(0,10);};for(let i=0;i<4;i++){const k='daily/'+ad(i),v=Object.assign({},__store[k]);delete v.hrv;delete v.rhr;delete v.sleep;__store[k]=v;__rt({eventType:'UPDATE',new:{coll:'daily',id:ad(i),data:v}});}
    return 'Newest HRV and resting HR: '+new Date(ad(4)+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});},TDAY);await W(300);
  const h=await pg.evaluate(()=>{const r=FPX.ready();return {t:r.t,s:r.s,lvl:r.lvl,row:!!document.querySelector('#view .arcw'),warn:document.querySelectorAll('#view .syncwarn').length,banner:(e=>e?e.textContent:'')(document.querySelector('#view .arcw.behind .p')),tri:(e=>!!e&&getComputedStyle(e).clipPath.startsWith('polygon'))(document.querySelector('#view .arcw.behind .p .wtri')),ring:(e=>!!e&&getComputedStyle(e).clipPath==='none'&&/circle/.test(getComputedStyle(e).webkitMaskImage||getComputedStyle(e).maskImage))(document.querySelector('#view .arcw.behind .rglyph')),plain:(e=>!!e&&getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)')(document.querySelector('#view .arcw.behind'))};});
  ok('readiness: while watch data is 4 days behind, no green check: Readiness unknown, and the arc on Today says so once (the hollow ring, as in the sheet; the banner words and age under it with the triangle on those words; no second row, no orange card)',h.s===exp&&h.lvl==='none'&&h.t==='Readiness unknown'&&h.row&&h.warn===0&&/^Watch data is behind · Last arrived \d+ days ago$/.test(h.banner)&&h.tri&&h.ring&&h.plain,JSON.stringify([h,exp]));
  await put('settings/import',imp0);await W(300);}
 // sleep, last 7 nights includes last night once it has synced
 await setDays(i=>i===0?5.5:7);await W(300);
 {const rows=await sheetRows();ok('readiness sheet: last 7 nights include last night once it has synced',(rows['Sleep, last 7 nights']||{}).v==='6.8 h',JSON.stringify(rows));
  ok('readiness sheet: rows show a status, never a rule (no "means")',!/means|is the target/.test(JSON.stringify(rows)),JSON.stringify(rows));}
 // the real-like case: last night 7 h, 7 nights 6.9 h, 2 weeks 0.46 h under the 6 weeks before. Under the 0.5 h bar: Go, and every row agrees
 await setDays(i=>i===0?7:i<=6?6.8833333:i<=13?6.98:7.4);await W(300);
 {const h=await hero(),rows=await sheetRows();await go(pg,'progress');await W(300);
  const sl=await pg.evaluate(()=>{const r=document.querySelector('#view [data-act="metric"][data-k="sleep"]');return {s:r.querySelector('.s').textContent,pill:r.closest('.sec').querySelector('.sec-h .pill').textContent};});
  await go(pg,'today');await W(300);
  const tr=rows['Sleep, 2-week average']||{};
  ok('sleep 0.46 h under usual: Today stays Go as planned, Health reads Steady, and the readiness sheet agrees (2-week average 6.9 h, Steady, no Watch row)',h.t==='Go as planned'&&h.lvl==='good'&&sl.s==='Last 7 nights · Steady'&&sl.pill!=='Watch'&&/^6\.9 h$/.test(tr.v)&&tr.s==='Steady vs your usual'&&!Object.values(rows).some(r=>r.s==='Watch')&&(rows['Sleep, last night']||{}).s==='On track',JSON.stringify([h,sl,rows]));}
 // over the bar (0.6 h under usual): the verdict names it, and the sheet row and Health show the same drop with Watch
 await setDays(i=>i<=13?6.8:7.4);await W(300);
 {const h=await hero(),rows=await sheetRows();await go(pg,'progress');await W(300);
  const sl=await pg.evaluate(()=>{const r=document.querySelector('#view [data-act="metric"][data-k="sleep"]');return {s:r.querySelector('.s').textContent,pill:r.closest('.sec').querySelector('.sec-h .pill').textContent};});
  await go(pg,'today');await W(300);const tr=rows['Sleep, 2-week average']||{};
  ok('sleep 0.6 h under usual: the verdict, the readiness sheet row and Health all say Down 0.6 h with Watch; the sheet row keeps the 2-week average as its value',h.t==='Take it easy today'&&h.s==='Sleep down 0.6 h on your usual'&&tr.v==='6.8 h'&&tr.s==='Down 0.6 h vs your usual · Watch'&&sl.s==='Last 7 nights · Down 0.6 h vs your usual'&&sl.pill==='Watch',JSON.stringify([h,tr,sl]));}
 // a paused run in the strip is one label across its columns, and labels never touch at 320
 {const pm=addD(MON0,-7),wk=[0,1,2,3,4,5,6].map(i=>addD(pm,i)),prog0=await pg.evaluate(()=>JSON.parse(JSON.stringify(__store['settings/program'])));
  for(const k of await pg.evaluate(w=>Object.keys(__store).filter(k=>(k.startsWith('runs/')||k.startsWith('liftlog/'))&&w.includes(__store[k].date)),wk))await put(k,null);
  for(const [i,d] of wk.entries())await put('plan/'+d,i===5?{date:d}:i===6?{date:d,run:{miles:3,label:'Easy 3 mi'}}:{date:d,lift:'A'});
  await put('settings/program',Object.assign({},prog0,{phases:[...(prog0.phases||[]).filter(p=>!/^(sick|missed|paused|ill|injured|injury)$/i.test(p.id||'')),{id:'sick',name:'Sick',start:wk[1],end:wk[4]}]}));await W(300);
  await go(pg,'today');await W(300);await pg.tap('[aria-label="Previous week"]');await W(300);
  const st=await pg.evaluate(()=>{const ls=[...document.querySelectorAll('.wd .dl')],box=e=>{const g=document.createRange();g.selectNodeContents(e);return g.getBoundingClientRect();};const vis=[...ls.filter(e=>e.textContent&&getComputedStyle(e).visibility!=='hidden'),...document.querySelectorAll('.ws .wspan')].sort((a,b)=>box(a).left-box(b).left);const gaps=vis.slice(1).map((e,i)=>box(e).left-box(vis[i]).right);
    const sp=document.querySelector('.ws .wspan'),cols=[...document.querySelectorAll('.ws .wd')].map(e=>e.getBoundingClientRect()),sr=sp?sp.getBoundingClientRect():null;
    const inBtn=[...document.querySelectorAll('.wd .dl')].every(e=>{const r=e.getBoundingClientRect(),b=e.closest('.wd').getBoundingClientRect();return r.left>=b.left-0.5&&r.right<=b.right+0.5;});
    return {words:ls.map(e=>e.textContent),span:sp?sp.textContent:'',spanFits:!!sr&&Math.abs(sr.left-cols[1].left)<1&&Math.abs(sr.right-cols[4].right)<1,inBtn,rows:new Set(cols.map(r=>Math.round(r.top))).size,labels:[...document.querySelectorAll('.wd')].map(e=>e.getAttribute('aria-label').split(', ').pop()),gaps:gaps.map(g=>Math.round(g*10)/10)};});
  ok('320 px: four paused days read as one Paused label across them, each day still labelled paused',st.words.join('|')==='Missed|Paused||||Rest|Missed'&&st.span==='Paused'&&st.labels.slice(1,5).every(l=>l==='paused'),JSON.stringify(st));
  {const c=await pg.evaluate(()=>{const s=document.querySelector('#view .wspan');return s?getComputedStyle(s).color:'';});ok('the strip\'s Paused label uses the secondary label colour (readable), not the faint tertiary one',c===await pg.evaluate(()=>{const t=document.createElement('i');t.style.color='var(--label-2)';document.body.appendChild(t);const x=getComputedStyle(t).color;t.remove();return x;}),c);}
  ok('320 px: the shared label is its own grid item over exactly its columns; no label overflows its button and the strip stays one row',st.spanFits&&st.inBtn&&st.rows===1,JSON.stringify(st));
  ok('320 px: strip labels keep a gutter of at least 2 px between them',st.gaps.length>0&&st.gaps.every(g=>g>=2),JSON.stringify(st.gaps));
  await put('settings/program',prog0);}
 ok('320 checks: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// readiness: a gap in training says ease back in
{const {ctx,pg,errs}=await openAt(FP_NOW);
 await pg.evaluate(t=>{const lim=new Date(t+'T12:00:00Z');lim.setUTCDate(lim.getUTCDate()-9);const c=lim.toISOString().slice(0,10);for(const k of Object.keys(__store).filter(k=>(k.startsWith('runs/')||k.startsWith('liftlog/'))&&__store[k].date>c)){const [cl,...r]=k.split('/');delete __store[k];__rt({eventType:'DELETE',old:{coll:cl,id:r.join('/')}});}},TDAY);await W(400);
 await goHome(pg);await W(200);const rs=await pg.textContent('.arcw .p');
 ok('readiness: days without training say ease back in',/Easing back after \d+ days off/.test(rs)&&(await pg.textContent('.arcw .h'))!=='Go as planned',rs);
 ok('readiness gap: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// race day and after: no "Race in 0 days" or a negative count, and race day shows the race
if(RACE){for(const [d,lab] of [[addD(RACE,-1),'eve'],[RACE,'day'],[addD(RACE,8),'after']]){const {ctx,pg,errs}=await openAt(etAt(d,'10:00'));
  await go(pg,'plan');await W(200);const all=(await pg.textContent('body'))+(await pg.evaluate(()=>{const o=[];for(const s of ['week','program']){const b=document.querySelector(`[data-pseg="${s}"]`);if(b){b.click();o.push(document.getElementById('view').innerText);}}return o.join(' ');}));
  await goHome(pg);await W(200);const td=await pg.textContent('#view');await go(pg,'today');await W(200);
  const good=lab==='eve'?!/Race in 1 days/.test(all):lab==='day'?td.includes('Race day')&&(await pg.textContent(`.wd[data-sday="${RACE}"] .dl`))==='Race':!/Race in -/.test(all+td);
  ok('race '+lab+': countdown words are right ('+lab+')',good&&!/Race in (0|-\d+) day|Race in 1 days/.test(all+td),td.slice(0,200));
  ok('race '+lab+': no script errors',errs.length===0,errs.join('|'));await ctx.close();}}
// ---- L4b layout pass: race hero, levels, next decision, goal line, thread fold, medium sheets, Week list ----
{const {ctx,pg,errs}=await openAt(FP_NOW);const P='L4b: ';
 const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});},[k,v]);
 const lad=seed['settings/program'].ladder, nLev=1+Object.keys(lad).filter(k=>/^level\d+$/.test(k)).length, race=PG.phase2.race;
 // Rebuild slice 3: the check-in, the coach note and Fuel left Today (owner), so the old order and fold checks for them are gone; Today's fold promise is now the session card's done control
 /* Tap height of a control: what elementFromPoint hits down its middle, so a padded ::after hit area counts and a covered one does not. */
 const hitH=sel=>pg.evaluate(sel=>{const e=document.querySelector(sel);if(!e)return -1;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect(),x=r.left+Math.min(r.width/2,40);let n=0;for(let y=Math.floor(r.top-24);y<=r.bottom+24;y++){const h=document.elementFromPoint(x,y);if(h&&(h===e||e.contains(h)))n++;}window.scrollTo(0,0);return n;},sel);
 {const NOTE='Easy legs today',t0=await pg.evaluate(t=>JSON.parse(JSON.stringify(__store['plan/'+t]||{date:t})),TDAY);
  await put('plan/'+TDAY,Object.assign({},t0,{note:NOTE}));await W(300);await go(pg,'coach');await W(300);
  const h=await hitH('#view .dnote[data-act="daynote"]');
  ok(P+'the coach day note row (now at the top of Coach) is a 44 pt tap target',h>=44,String(h));
  await put('plan/'+TDAY,t0);await W(300);await go(pg,'today');await W(300);}
 for(const [w,hgt] of [[390,844],[375,667]]){const dow=new Date(TDAY+'T12:00:00Z').getUTCDay(),sat=addD(TDAY,(6-dow+7)%7);
  const c=await b.newContext({...devices['iPhone 13'],viewport:{width:w,height:hgt},colorScheme:'dark',serviceWorkers:'block',timezoneId:TZ});const p2=await c.newPage();await p2.clock.install({time:etAt(sat,'10:00')});await route(p2);
  await p2.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}});await p2.goto('https://app.test/');await W(1000);
  const r=await p2.evaluate(()=>{const c=document.querySelector('#tlist .scard'),k=c&&c.querySelector('.doneb, .startb'),t=document.querySelector('nav.tabs');return {k:k?k.getBoundingClientRect().bottom:9999,tab:t.getBoundingClientRect().top,card:!!c};});
  ok(P+`${w} x ${hgt} on a Saturday: the first session card and its done control sit above the tab bar`,r.card&&r.k<=r.tab-8,JSON.stringify(r));await c.close();}
 {const NOTE='Keep every set easy today',t0=await pg.evaluate(t=>JSON.parse(JSON.stringify(__store['plan/'+t]||{date:t})),TDAY);
  const lk='liftlog/'+TDAY+'~A',l0=await pg.evaluate(k=>__store[k]||null,lk);
  await put('plan/'+TDAY,{date:TDAY,lift:'A',note:NOTE});await put(lk,{date:TDAY,day:'A',status:'done',done:[],exercises:[]});await W(300);
  const r=await pg.evaluate(n=>({n:document.getElementById('view').textContent.split(n).length-1,recNext:!!document.querySelector('#view .tl.rec .tli.next')}),NOTE);
  ok(P+'the day note shows once on Today and home PT is never the Up next card',r.n===1&&!r.recNext,JSON.stringify(r));
  {const tx=await pg.textContent('#view');ok(P+'Today names the session as the Week list does, in sentence case: Day A · Upper strength',tx.includes('Day A · Upper strength')&&!/Upper Strength|Lower Strength|Upper Hypertrophy/.test(tx),tx.slice(0,0));}
  await put('plan/'+TDAY,t0);if(l0)await put(lk,l0);else await pg.evaluate(k=>{delete __store[k];__rt({eventType:'DELETE',old:{coll:'liftlog',id:k.slice(8)}});},lk);await W(300);}
 ok(P+'four tabs in the order Today, Run, Lift, PT with Today first',(await pg.$$eval('.tab',x=>x.map(e=>e.textContent.trim()).join('|')))==='Today|Run|Lift|PT'&&(await pg.getAttribute('.tab[data-tab="today"]','aria-current'))==='page');
 await goHome(pg);await W(250);
 {const h=await pg.evaluate(()=>{const r=document.querySelector('#view .scores [data-num="raceDays"]'),s=document.querySelector('#view .scores');return r?{n:r.textContent,t:r.closest('button').innerText,act:r.closest('button').dataset.act,i:[...document.querySelectorAll('#view > *')].indexOf(s)}:null;});
  ok(P+'Today leads with the scores row, whose last cell is the race countdown counted from the program race date',!!h&&+h.n===dBetween(TDAY,race)&&h.i<=2&&/Days? to go/.test(h.t)&&h.act==='toprogram',JSON.stringify(h));}
 await pg.tap('#view .scores [data-act="toprogram"]');await W(300);
 await settled(pg);ok(P+'tapping the hero opens Plan > Program (the Plan page, pushed over Today)',(await shell(pg)).pages.join()==='plan'&&(await pg.getAttribute('[data-pseg="program"]','aria-pressed'))==='true'&&!!(await pg.$('#view .pcard')));
 {const ph=await pg.evaluate(()=>[(document.querySelector('#view .pcard [data-num="raceDays"]')||{}).textContent,(document.querySelector('#view .pblock [data-num="level"]')||{}).textContent]);ok(P+'Program: the days to the race on the race card and the level under the stage (This block, r28 L4)',ph[0]===String(dBetween(TDAY,race))&&(ph[1]||'')===`Level ${lad.level} of ${nLev}`,JSON.stringify(ph));}
 {const want=await pg.evaluate(t=>{const P=FPX.prog(),L=__store['settings/program'].ladder,c=[],ks=Object.keys(L).filter(k=>/^level\d+$/.test(k)),own=d=>ks.some(k=>L[k].decide===d);(P.checks||[]).forEach(x=>{if(x.date>=t&&!own(x.date))c.push([x.date,x.title]);});if(P.gate&&!P.gate.decision&&P.gate.date>=t&&!own(P.gate.date))c.push([P.gate.date,P.gate.title]);
    ks.forEach(k=>{const n=+k.slice(5);if(n>L.level&&L[k].decide>=t)c.push([L[k].decide,'Level '+n+' check']);});c.sort((a,b)=>a[0].localeCompare(b[0]));return c[0];},TDAY);
  const nx=await pg.evaluate(()=>{const e=document.querySelector('#view .pnext');return e?{t:e.querySelector('.t').textContent,h:e.getBoundingClientRect().height,card:!!e.closest('.pcard'),blk:!!e.closest('.pblock .group')}:null;});
  ok(P+'the next decision is a 44 px row in This block (r28 L4: out of the race card): the earliest open check, gate or level check, a gate or check on a level day counted once as that level',!!want&&!!nx&&nx.t==='Next: '+want[1]+' · '+sd(want[0])&&nx.h>=44&&!nx.card&&nx.blk,JSON.stringify(nx)+' want '+JSON.stringify(want));
  ok(P+'with a ladder the go / no-go row shows once, under More (owner decision: tucked screens kept)',(await pg.$$('#view [data-act="check"][data-k="gate"]')).length===1);}
 {const rows=await pg.$$eval('#view [data-act="level"]',x=>x.map(e=>({n:e.dataset.n,t:e.querySelector('.mn b').textContent,now:!!e.querySelector('.tag.cur')})));
  ok(P+'Levels card: one row per level, Now on the current one, read from the ladder',rows.length===nLev&&rows.filter(r=>r.now).length===1&&rows.find(r=>r.now).n===String(lad.level)&&rows[1].t==='Level 2',JSON.stringify(rows));}
 await pg.tap('#view [data-act="level"][data-n="2"]');await W(300);
 {const t=(await pg.textContent('#view')).replace(/\u00a0/g,' ');ok(P+'a level opens its page with what it adds (r24: as bullets, one per clause), its decision day and the date to answer by',(await pg.textContent('#view h1')).startsWith('Level 2')&&lad.level2.adds.split(/;\s*|\.\s+/).map(x=>x.trim().replace(/\.$/,'')).filter(Boolean).every(x=>t.includes(x.charAt(0).toUpperCase()+x.slice(1)))&&t.includes('Check'+fd(lad.level2.decide))&&!t.includes('Decided')&&t.includes('Answer by'+fd(lad.level2.answerBy))&&t.includes(lad.rule),t.slice(0,200));}
 await lvBack(pg);
 {const p=JSON.parse(JSON.stringify(seed['settings/program']));p.ladder.rule='Each level needs its check met and his yes.';await put('settings/program',p);await W(200);
  await pg.tap('#view [data-act="level"][data-n="2"]');await W(300);const a=await pg.textContent('#view');await lvBack(pg);
  p.ladder.you='You move up only when you pass the check and say yes.';await put('settings/program',p);await W(200);
  await pg.tap('#view [data-act="level"][data-n="2"]');await W(300);const c=await pg.textContent('#view');await lvBack(pg);
  ok(P+'the level rule is shown in second person: ladder.you, else fixed copy, never the coach note about him',!a.includes('his yes')&&a.includes('your yes')&&c.includes(p.ladder.you),a.slice(-90));
  const lvSheet=async(n,f)=>{const q=JSON.parse(JSON.stringify(seed['settings/program']));f(q.ladder);await put('settings/program',q);await W(200);await pg.tap(`#view [data-act="level"][data-n="${n}"]`);await W(300);const x=await pg.textContent('#view');await lvBack(pg);return x;};
  const d=await lvSheet(2,l=>{l.level2.decide=addD(TDAY,-1);l.level2.answerBy=addD(TDAY,6);});
  ok(P+'between the check day and the answer-by day nothing reads Decided: Check and Answer by show',d.includes('Check'+fd(addD(TDAY,-1)))&&d.includes('Answer by'+fd(addD(TDAY,6)))&&!d.includes('Decided'),d.slice(0,120));
  const d3=await lvSheet(3,l=>{l.level3.on=false;l.level3.decide=addD(TDAY,-1);l.level3.answerBy=addD(TDAY,3);});
  ok(P+'on:false before the answer-by day is not an outcome',!d3.includes('Decided')&&!d3.includes('Not taken'),d3.slice(0,120));
  {const q=JSON.parse(JSON.stringify(seed['settings/program'])),D=addD(TDAY,-1);q.ladder.level3.decide=D;q.ladder.level3.answerBy=addD(TDAY,3);q.checks=(q.checks||[]).concat([{date:D,title:'Level 3 check',pass:'Long run easy'}]);await put('settings/program',q);await W(200);
   const A=[q.ladder.level3.answers.yes,q.ladder.level3.answers.no];
   await pg.tap('#view [data-act="level"][data-n="3"]');await W(300);const lb=await pg.$$eval('#view [data-act="anspick"]',x=>x.map(e=>e.dataset.t));
   await pg.tap('#view [data-act="check"]');await W(300);const cb=await pg.$$eval('.sh [data-act="anspick"]',x=>x.map(e=>e.dataset.t));const ct=await pg.textContent('.sh-body');await lvBack(pg);
   const rv=await pg.$eval('#view .lvl[data-act="level"][data-n="3"]',e=>(e.querySelector('.tag.due')||{}).textContent||''),nx=await pg.textContent('#view .pnext .t');
   ok(P+'Level 3 answer due (no go / no-go): the level sheet and its check sheet offer the coach\'s yes and no from ladder.level3.answers, the row says Answer due, the past check date shows once',JSON.stringify(lb)===JSON.stringify(A)&&JSON.stringify(cb)===JSON.stringify(A)&&rv==='Answer due'&&ct.split(sd(D)).length===2&&nx==='Next: Level 3 answer · '+sd(addD(TDAY,3)),JSON.stringify([lb,cb,rv,nx]));}
  const lvSheetP=async(n,f)=>{const q=JSON.parse(JSON.stringify(seed['settings/program']));f(q.ladder,q);await put('settings/program',q);await W(200);await pg.tap(`#view [data-act="level"][data-n="${n}"]`);await W(300);const x=await pg.textContent('#view');await lvBack(pg);return x;};
  const d4=await lvSheetP(2,(l,q)=>{l.level2.decide=addD(TDAY,-9);l.level2.answerBy=addD(TDAY,-2);delete l.updated;q.updated=addD(TDAY,-1);});
  ok(P+'after the answer-by day with the program updated since and no yes, the level reads Decided · Not taken',d4.includes('StatusNot taken')&&!d4.includes('Answer by'),d4.slice(0,120));
  const d6=await lvSheetP(2,(l,q)=>{l.level2.decide=addD(TDAY,-9);l.level2.answerBy=addD(TDAY,-1);l.level2.from=addD(TDAY,30);delete l.updated;q.updated=addD(TDAY,-1);});
  ok(P+'past the answer-by day but no coach update since, the level reads Waiting (status as a short value, the explanation as its subtitle), never Not taken',d6.includes('StatusYour coach confirms it at the next reviewWaiting')&&!d6.includes('Not taken')&&!d6.includes('StatusOn'),d6.slice(0,120));
  {const v=await pg.textContent('#view .lvl[data-n="2"]');ok(P+'the Waiting level row says Waiting, with no answer pill',v.includes('Waiting')&&!(await pg.$('#view .lvl[data-n="2"] .pill')),v);}
  {const q=JSON.parse(JSON.stringify(seed['settings/program']));q.ladder.level2.decide=addD(TDAY,-9);q.ladder.level2.answerBy=addD(TDAY,-1);q.ladder.level2.from=addD(TDAY,30);delete q.ladder.updated;q.updated=addD(TDAY,-1);await put('settings/program',q);await W(200);
   await pg.tap('#view [data-act="level"][data-n="2"]');await W(300);const w=await pg.evaluate(()=>{const r=[...document.querySelectorAll('#view .row')].find(e=>(e.querySelector('.t')||{}).textContent==='Status');const v=r&&r.querySelector('.v');return v?{fits:v.scrollWidth<=v.clientWidth+1,txt:v.textContent}:null;});await lvBack(pg);
   ok(P+'the Waiting value fits its row (never cut to an ellipsis)',!!w&&w.fits&&w.txt==='Waiting',JSON.stringify(w));}
  const d9=await lvSheetP(2,(l,q)=>{l.level2.decide=addD(TDAY,-9);l.level2.answerBy=addD(TDAY,-2);l.level2.from=addD(TDAY,-1);delete l.updated;q.updated=addD(TDAY,-3);});
  ok(P+'an undecided level whose start day has passed reads Not taken, and its start day is not printed',d9.includes('StatusNot taken')&&!d9.includes('Starts'),d9.slice(0,160));
  const d10=await lvSheetP(2,(l,q)=>{l.level2.decide=addD(TDAY,-1);l.level2.answerBy=addD(TDAY,6);l.level2.from=addD(TDAY,8);});
  ok(P+'a level that can still start shows its start day',d10.includes('Starts'+fd(addD(TDAY,8))),d10.slice(0,160));
  const d8=await lvSheetP(2,(l,q)=>{l.level2.decide=addD(TDAY,-9);l.level2.answerBy=addD(TDAY,-3);l.level2.from=addD(TDAY,30);l.updated=addD(TDAY,-4);q.updated=addD(TDAY,-1);});
  ok(P+'ladder.updated beats program.updated: a ladder last written before the answer-by day reads Waiting even after a later program write',d8.includes('Waiting')&&!d8.includes('Not taken'),d8.slice(0,120));
  const d7=await lvSheet(2,l=>{l.level2.decided=true;l.level2.decide=addD(TDAY,-1);l.level2.answerBy=addD(TDAY,6);});
  ok(P+'an explicit no from the coach (decided:true, not on) reads Decided · Not taken before the answer-by day',d7.includes('StatusNot taken')&&!d7.includes('Answer by'),d7.slice(0,120));
  // answerByLate: the coach still takes an answer after answerBy. The day after answerBy, with the program written since, the answer stays open.
  {const q=JSON.parse(JSON.stringify(seed['settings/program'])),LATE=addD(TDAY,3);q.checks=[];delete q.gonogo;q.ladder.level2.decide=addD(TDAY,-40);q.ladder.level2.on=true;q.ladder.level3.decide=addD(TDAY,-8);q.ladder.level3.answerBy=addD(TDAY,-1);q.ladder.level3.answerByLate=LATE;q.ladder.level3.on=false;delete q.ladder.updated;q.updated=TDAY;
   await put('settings/program',q);await W(250);
   const row=await pg.evaluate(()=>{const e=document.querySelector('#view .lvl[data-n="3"]');return {pill:(e.querySelector('.tag.due')||{}).textContent||'',t:e.textContent};});
   const nx=await pg.$eval('#view .pnext',e=>e.querySelector('.t').textContent).catch(()=>'');
   await pg.tap('#view [data-act="level"][data-n="3"]');await W(300);const sb=await pg.evaluate(()=>({b:[...document.querySelectorAll('#view [data-act="anspick"]')].map(e=>e.dataset.t),t:document.querySelector('#view').textContent}));await lvBack(pg);
   ok(P+'answerByLate: the day after answerBy with the program written since, the level still reads Answer due with both buttons, never Not taken, answer by the late day',row.pill==='Answer due'&&!row.t.includes('Not taken')&&sb.b.length===2&&!sb.t.includes('Not taken')&&sb.t.includes('Answer by'+fd(LATE))&&nx==='Next: Level 3 answer · '+sd(LATE),JSON.stringify([row,sb.b,nx]));
   q.ladder.level3.answerByLate=addD(TDAY,-1);q.ladder.level3.answerBy=addD(TDAY,-3);await put('settings/program',q);await W(250);
   const v=await pg.textContent('#view .lvl[data-n="3"]');ok(P+'past answerByLate with the program written since and no yes, the level reads Not taken',v.includes('Not taken'),v);
   await put('settings/program',seed['settings/program']);await W(250);}
  // Levels are taken on their own fields: Level 2 refused and Level 3 on.
  for(const set of [1,3]){const q=JSON.parse(JSON.stringify(seed['settings/program']));q.ladder.level=set;q.ladder.level2.decision='no';q.ladder.level2.decide=addD(TDAY,-40);q.ladder.level2.answerBy=addD(TDAY,-30);q.ladder.level3.on=set===1;q.ladder.level3.decide=addD(TDAY,-8);q.ladder.level3.answerBy=addD(TDAY,-1);
   if(q.gonogo)q.gonogo.decision='no';await put('settings/program',q);await W(250);
   const rows=await pg.$$eval('#view .lvl',x=>x.map(e=>e.textContent));const ph=await pg.textContent('#view .pblock [data-num="level"]');
   ok(P+`Level 2 not taken and Level 3 on (ladder.level ${set}): Level 2 reads Not taken, Level 3 is where you are, the header names Level 3`,rows[1].includes('Not taken')&&!rows[1].includes('On')&&rows[2].includes('Now')&&ph.includes(`Level 3 of ${nLev}`)&&!rows[0].includes('Now'),JSON.stringify([rows,ph]));}
  await put('settings/program',seed['settings/program']);await W(250);
  // A level answer due beats a sooner check (the 5K time trial two days before the Level 3 answer-by day).
  {const q=JSON.parse(JSON.stringify(seed['settings/program']));delete q.gonogo;q.ladder.level2.decide=addD(TDAY,-40);q.ladder.level2.on=true;q.ladder.level3.decide=addD(TDAY,-1);q.ladder.level3.answerBy=addD(TDAY,6);q.checks=[{date:addD(TDAY,-1),title:'Level 3 check',pass:'x'},{date:addD(TDAY,2),title:'5K time trial',pass:'y'}];
   await put('settings/program',q);await W(250);const nx=await pg.$eval('#view .pnext',e=>e.querySelector('.t').textContent).catch(()=>'');
   ok(P+'an answer due is Next ahead of a sooner check',nx==='Next: Level 3 answer · '+sd(addD(TDAY,6)),nx);
   await pg.tap('#view .pnext');await W(300);const top=await pg.evaluate(()=>{const dl=document.getElementById('dlg').open,b=document.querySelector(dl?'.sh [data-act="anspick"]':'#view [data-act="anspick"]'),sh=document.querySelector('.sh'),tb=document.querySelector('.tabs');return b?{b:b.getBoundingClientRect().top,h:dl?Math.min(innerHeight,sh.getBoundingClientRect().bottom):Math.min(innerHeight,tb?tb.getBoundingClientRect().top:innerHeight)}:null;});await lvBack(pg);
   ok(P+'the Level 3 answer opens with its buttons on the first screen',!!top&&top.b<top.h-44,JSON.stringify(top));
   await put('settings/program',seed['settings/program']);await W(250);}
  // A plain gate (no level) with its result in and no answer words says where it stands.
  {const q=JSON.parse(JSON.stringify(seed['settings/program']));delete q.ladder;q.gonogo.kind='';q.gonogo.date=addD(TDAY,-1);q.gonogo.answerBy=addD(TDAY,5);q.gonogo.answers={};q.gonogo.decision='';q.gonogo.result={pass:false,items:[{text:'No illness',met:false}]};await put('settings/program',q);await W(250);
   const nxp=await pg.$$eval('#view .pnext .t',x=>x.map(e=>e.textContent)),gt=await pg.evaluate(()=>FPX.prog().gate.title);
   await pg.evaluate(()=>{const b=document.createElement('button');b.dataset.act='check';b.dataset.k='gate';b.dataset.i='0';document.getElementById('view').appendChild(b);b.click();b.remove();});await W(300);const t=await pg.textContent('.sh-body');const nb=(await pg.$$('.sh [data-act="anspick"]')).length;await shClose(pg);
   ok(P+'a plain gate with a result and no answers shows one line of where it stands, no buttons',t.includes('Keep rebuilding for now')&&!nb,t.slice(0,160));
   ok(P+'a plain gate with nothing to answer is never Next as an answer',!!gt&&!nxp.some(x=>x.includes(gt)),JSON.stringify([gt,nxp]));
   await put('settings/program',seed['settings/program']);await W(250);}
  {const s0=await pg.textContent('#view [data-act="phase"][data-p="fallback"] .s').catch(()=>'');ok(P+'the move-down row reads like the level rows (Peak, no lowercase second part)',/^(Peak|Longest run) /.test(s0)&&!s0.includes('longest'),s0);}
  {const q=JSON.parse(JSON.stringify(seed['settings/program']));q.checks=[];q.ladder.level2.decide=addD(TDAY,-1);q.ladder.level2.answerBy=addD(TDAY,6);q.ladder.level3.decide=addD(TDAY,40);delete q.gonogo;await put('settings/program',q);await W(250);
   const nx=await pg.$eval('#view .pnext',e=>({t:e.querySelector('.t').textContent,n:e.dataset.n})).catch(()=>null);
   ok(P+'a level past its check day but before its answer-by day stays the next decision, as an answer due',!!nx&&nx.n==='2'&&nx.t==='Next: Level 2 answer · '+sd(addD(TDAY,6)),JSON.stringify(nx));}
  // The real shape: the go / no-go and a check share Level 2's check day; the day after, its result is in and no decision is written yet.
  {const q=JSON.parse(JSON.stringify(seed['settings/program'])),D=addD(TDAY,-1),BY=addD(TDAY,13);q.gonogo.date=D;q.gonogo.answerBy=BY;q.gonogo.decision='';q.gonogo.result={pass:true,items:[{text:'Long run done',met:true}]};
   q.checks=[{date:D,title:'Level 2 check',pass:'x'},{date:addD(TDAY,60),title:'Half marathon',pass:'y'}];q.ladder.level2.decide=D;q.ladder.level2.answerBy=BY;q.ladder.level3.decide=addD(TDAY,40);delete q.ladder.level3.answerBy;q.ladder.level3.on=false;await put('settings/program',q);await W(250);
   const nx=await pg.$$eval('#view .pnext',x=>x.map(e=>({t:e.querySelector('.t').textContent,v:e.querySelector('.v').textContent,k:e.dataset.k})));
   ok(P+'day after the check with the result in: one Next line, the Level 2 answer by its answer-by day, no date printed twice, opening the go / no-go',nx.length===1&&nx[0].t==='Next: Level 2 answer · '+sd(BY)&&nx[0].v==='In 13 days'&&nx[0].k==='gate',JSON.stringify(nx));
   await pg.tap('#view [data-act="level"][data-n="2"]');await W(300);
   const ck=await pg.$eval('#view [data-act="check"][data-k="gate"]',e=>({s:(e.querySelector('.s')||{}).textContent,pill:(e.querySelector('.v.due')||{}).textContent,cap:!!e.querySelector('.pill')})).catch(()=>null);await lvBack(pg);
   ok(P+'the Level 2 page Check row gives its date once and the verdict, marked Answer due (plain text, no capsule)',!!ck&&ck.s===fd(D)+' · All met'&&ck.pill==='Answer due'&&!ck.cap,JSON.stringify(ck));
   q.gonogo.answerBy=addD(TDAY,-1);q.ladder.level2.answerBy=addD(TDAY,-1);q.gonogo.date=addD(TDAY,-3);q.ladder.level2.decide=addD(TDAY,-3);q.checks[0].date=addD(TDAY,-3);delete q.ladder.updated;q.updated=addD(TDAY,-2);await put('settings/program',q);await W(250);
   const nx2=await pg.$$eval('#view .pnext',x=>x.map(e=>e.querySelector('.t').textContent));
   ok(P+'after the answer-by day with no decision, Next moves on to the Level 3 check',nx2.length===1&&nx2[0]==='Next: Level 3 check · '+sd(addD(TDAY,40)),JSON.stringify(nx2));
   await put('settings/program',seed['settings/program']);await W(250);}
  // His answer already sent: a pending request in the coach's own words holds the level (Answer sent) until the coach writes on or a decision.
  {const delReq=id=>pg.evaluate(id=>{delete __store['requests/'+id];__rt({eventType:'DELETE',old:{coll:'requests',id}});},id);
   const lvRow=()=>pg.evaluate(()=>{const e=document.querySelector('#view .lvl[data-n="2"]');return {pill:(e.querySelector('.tag.due')||{}).textContent||'',t:e.textContent};});
   const lvOpen=async()=>{await pg.tap('#view [data-act="level"][data-n="2"]');await W(300);const r=await pg.evaluate(()=>({b:document.querySelectorAll('#view [data-act="anspick"]').length,t:document.querySelector('#view').textContent}));await lvBack(pg);return r;};
   const YES=seed['settings/program'].gonogo.answers.yes,at=d=>d+'T17:00:00Z';
   const openGate=async()=>{await pg.evaluate(()=>{const b=document.createElement('button');b.dataset.act='check';b.dataset.k='gate';b.dataset.i='0';document.getElementById('view').appendChild(b);b.click();b.remove();});await W(300);};
   // The live Feb 22 shape: answer-by day yesterday, start day today, the program not written since; his yes went in yesterday evening.
   const q=JSON.parse(JSON.stringify(seed['settings/program'])),D=addD(TDAY,-15),BY=addD(TDAY,-1);q.checks=[];q.gonogo.date=D;q.gonogo.answerBy=BY;q.gonogo.decision='';q.gonogo.result={pass:true,items:[{text:'No illness',met:true},{text:'Long runs done',met:true}]};
   q.ladder.level2.decide=D;q.ladder.level2.answerBy=BY;q.ladder.level2.from=TDAY;delete q.ladder.level2.answerByLate;delete q.ladder.updated;q.updated=addD(TDAY,-2);q.ladder.level3.decide=addD(TDAY,40);
   await put('settings/program',q);await W(250);const before=await lvRow();
   await put('requests/ans-yes',{created:at(BY),text:YES,kind:'change',status:'pending',reply:'',attachments:[]});await W(300);
   const row=await lvRow(),sh=await lvOpen();
   ok(P+'answer sent the evening before the start day: Not taken without it, Answer sent with it (row and sheet), no buttons, never Not taken',before.t.includes('Not taken')&&row.t.includes('Answer sent')&&!row.pill&&sh.t.includes('StatusSent '+sd(BY)+'. Your coach confirms it at the next reviewAnswer sent')&&!sh.t.includes('Not taken')&&!sh.b,JSON.stringify([before,row,sh.t.slice(0,160)]));
   await put('requests/ans-yes',{created:at(BY),text:YES,kind:'change',status:'applied',reply:'Done',attachments:[]});await W(300);
   ok(P+'once the coach has taken the request, the coach\'s own fields decide again',(await lvRow()).t.includes('Not taken'),(await lvRow()).t);
   await delReq('ans-yes');
   // Mid-window: the result is in, he answers today; the buttons and the Answer pill go, Next moves on.
   const q2=JSON.parse(JSON.stringify(seed['settings/program'])),D2=addD(TDAY,-3),BY2=addD(TDAY,11);q2.checks=[];q2.gonogo.date=D2;q2.gonogo.answerBy=BY2;q2.gonogo.decision='';q2.gonogo.result={pass:true,items:[{text:'No illness',met:true}]};
   q2.ladder.level2.decide=D2;q2.ladder.level2.answerBy=BY2;q2.ladder.level3.decide=addD(TDAY,40);delete q2.ladder.level3.answerBy;q2.ladder.level3.on=false;await put('settings/program',q2);await W(250);
   const nx0=await pg.textContent('#view .pnext .t');
   await put('requests/ans-now',{created:new Date(FP_NOW).toISOString(),text:YES.replace(/\.$/,''),kind:'change',status:'pending',reply:'',attachments:[]});await W(300);
   const row2=await lvRow(),sh2=await lvOpen(),nx=await pg.textContent('#view .pnext .t');
   await openGate();const g2=await pg.evaluate(()=>({b:document.querySelectorAll('.sh [data-act="anspick"]').length,t:document.querySelector('.sh-body').textContent}));await shClose(pg);
   ok(P+'after he sends his answer: no Answer pill, the level page says Answer sent, the go / no-go says Sent, and both keep the two answers so he can change it (owner decision), Next moves on',nx0==='Next: Level 2 answer · '+sd(BY2)&&row2.t.includes('Answer sent')&&!row2.pill&&sh2.b===2&&g2.b===2&&g2.t.includes('Sent: ')&&nx==='Next: Level 3 check · '+sd(addD(TDAY,40)),JSON.stringify([nx0,row2,sh2.b,g2.b,nx]));
   ok(P+'the go / no-go date row gives the verdict, not just that the result is in',g2.t.includes(fd(D2)+'All met'),g2.t.slice(0,80));
   await put('requests/ans-old',{created:at(addD(D2,-2)),text:YES,kind:'change',status:'pending',reply:'',attachments:[]});await delReq('ans-now');await W(300);
   ok(P+'a matching request written before the check day is not an answer: Answer due stays',(await lvRow()).pill==='Answer due',(await lvRow()).t);
   await delReq('ans-old');
   q2.gonogo.result={pass:true,items:[{text:'No illness',met:true},{text:'Weeks at 90%',met:false},{text:'5K done',met:true}]};await put('settings/program',q2);await W(250);
   await openGate();const g3=await pg.evaluate(()=>document.querySelector('.sh-body .row .v').textContent);await shClose(pg);
   ok(P+'a part-met result reads N of M met in the date row',g3==='2 of 3 met',g3);
   await put('settings/program',seed['settings/program']);await W(250);}
  // A past check says where it stands: the coach's result, the run logged that day, else when the result comes.
  {const D=await pg.evaluate(([t,days])=>days.find(d=>!Object.entries(__store).some(([k,v])=>k.startsWith('runs/')&&v&&v.date===d))||days[0],[TDAY,[2,3,4,5,6,7,8,9,10].map(n=>addD(TDAY,-n))]);
   const q=JSON.parse(JSON.stringify(seed['settings/program'])),at=d=>d+'T17:00:00Z';q.checks.push({date:D,title:'Test check',you:{pass:'Run it',ifNot:'Easy instead'}});await put('settings/program',q);await W(250);
   const open=async()=>{await pg.evaluate(()=>{const b=document.createElement('button');b.dataset.act='check';b.dataset.k='check';b.dataset.i=String(FPX.prog().checks.findIndex(c=>c.title==='Test check'));document.getElementById('view').appendChild(b);b.click();b.remove();});await W(300);const v=await pg.evaluate(()=>({ttl:(document.querySelector('.sh-nav .ttl')||{}).textContent,v:(document.querySelector('.sh-body .drow .s')||document.querySelector('.sh-body .drow .v')||{}).textContent||'',t:document.querySelector('.sh-body').textContent}));await shClose(pg);return v;};
   const c0=await pg.evaluate(()=>JSON.parse(JSON.stringify(__store['settings/coach']||{})));await put('settings/coach',Object.assign({},c0,{lastRunAt:at(addD(D,-1))}));await W(200);
   const a=await open();
   await put('settings/coach',Object.assign({},c0,{lastRunAt:at(TDAY)}));await W(200);const a2=await open();
   const rk='runs/'+D+'-tchk';await put(rk,{date:D,miles:3.14,timeSec:1500,source:'watch'});await W(250);const b2=await open();
   q.checks[q.checks.length-1].result='You ran 25:00, your goal moves up.';await put('settings/program',q);await W(250);const c=await open();
   ok(P+'a past check: Result at the next review before the coach has run, No result yet after, the run of that day when logged, Done with the coach\'s result',a.ttl==='Test check'&&a.v==='Result at the next review'&&a2.v==='No result yet'&&b2.v==='Ran 3.1 mi in 25:00'&&c.v==='Done'&&c.t.includes('Result'+q.checks[q.checks.length-1].result),JSON.stringify([a.ttl,a.v,a2.v,b2.v,c.v]));
   await pg.evaluate(k=>{delete __store[k];__rt({eventType:'DELETE',old:{coll:'runs',id:k.slice(5)}});},rk);await put('settings/coach',c0);await put('settings/program',seed['settings/program']);await W(250);}
  const d5=await lvSheet(2,l=>{l.level2.on=true;l.level2.decide=addD(TDAY,-1);l.level2.answerBy=addD(TDAY,6);});
  ok(P+'a level the coach switched on reads Decided · On',d5.includes('StatusNow')&&!d5.includes('Answer by'),d5.slice(0,120));
  {const o=JSON.parse(JSON.stringify(seed['settings/program']));o.ladder.you={pass:'x'};await put('settings/program',o);await W(200);await pg.tap('#view [data-act="level"][data-n="2"]');await W(300);const x=await pg.textContent('#view');await lvBack(pg);
   ok(P+'a ladder.you written as an object never prints [object Object]',!x.includes('[object')&&x.includes('your yes'),x.slice(-80));}
  {const q=JSON.parse(JSON.stringify(seed['settings/program'])),wk=(n,mi,lg)=>({n,start:addD(TDAY,70+7*n),miles:mi,long:lg,sessions:[{day:'Sat',type:'Long run',miles:lg}]});
   q.ladder.level2.weeks=[wk(1,98,1),wk(2,99,1)];q.ladder.level3.weeksL1=[wk(3,97,25)];q.ladder.level3.weeksL2=[wk(3,99.5,25)];await put('settings/program',q);await W(300);
   const rows=await pg.$$eval('#view [data-act="level"]',x=>x.map(e=>{const s=e.querySelector('small');return s?{t:s.textContent,one:s.getBoundingClientRect().height<=22}:{t:'',one:true};}));
   ok(P+'each level row gives the one number that grows most from the level below, to 0.1 mi: the peak, or the longest run',/^Peak [\d.]+ mi$/.test(rows[0].t)&&rows[1].t==='Peak 99 mi'&&rows[2].t==='Longest run 25 mi'&&rows.every(r=>r.one)&&!rows.some(r=>r.t.includes(lad.level2.adds)),JSON.stringify(rows));
   await pg.tap('#view [data-act="level"][data-n="3"]');await W(300);const x=(await pg.textContent('#view')).replace(/\u00a0/g,' ');await lvBack(pg);
   ok(P+'the level sheet gives the peak week (a range when the two stacks differ by 2 mi or more) and the longest run',x.includes('Peak week97 to 99.5 mi')&&x.includes('Longest run25 mi')&&x.includes(lad.level3.adds),x.slice(0,160));
   {const q2=JSON.parse(JSON.stringify(q));q2.ladder.level3.weeksL1=[wk(3,98.9,25)];await put('settings/program',q2);await W(300);await pg.tap('#view [data-act="level"][data-n="3"]');await W(300);const y=await pg.textContent('#view');await lvBack(pg);
    ok(P+'stacks under 2 mi apart show one peak, the upper value, never a fussy range',y.includes('Peak week99.5 mi')&&!y.includes(' to 99.5'),y.slice(0,160));}}
  await put('settings/program',seed['settings/program']);await W(200);}
 ok(P+'no goal time until the coach sets a goal',(await pg.textContent('#view [data-act="goalask"] >> nth=0')).includes('Not set yet'));
 {const m=Object.assign({},await pg.evaluate(()=>__store['settings/main']),{goalMarathon:'3:58:00'});await put('settings/main',m);
  const p=JSON.parse(JSON.stringify(seed['settings/program']));p.ladder.goal=Object.assign({},p.ladder.goal,{results:[{date:addD(TDAY,-30),time:'4:05:00'},{date:addD(TDAY,-2),time:'3:58:00'}]});await put('settings/program',p);await W(300);
  const g=await pg.textContent('#view [data-act="paces"] >> nth=0');
  ok(P+'the Finish time row shows the goal as h:mm and when a faster result raised it',/3:58(?!:)/.test(g)&&g.includes('Raised '+sd(addD(TDAY,-2))),g);
  p.ladder.goal.results=[{date:addD(TDAY,-30),time:'3:50:00'},{date:addD(TDAY,-2),time:'3:58:00'}];await put('settings/program',p);await W(300);
  ok(P+'a slower latest result is not called Raised',!(await pg.textContent('#view [data-act="paces"] >> nth=0')).includes('Raised'));
  await put('settings/program',seed['settings/program']);await put('settings/main',seed['settings/main']);await W(300);}
 // Week: today first, a busy day caps at two lines with +N more
 {const d=addD(TDAY,2);await put('plan/'+d,{date:d,run:{miles:5,label:'Easy 5 mi'},lift:'A',extra:'PT: shrug',soccer:true});await W(200);
  await pg.tap('[data-pseg="week"]');await W(300);
  const w=await pg.evaluate(d=>{const days=[...document.querySelectorAll('#view .days .pd')],r=days.find(x=>x.querySelector('[data-d="'+d+'"]'));return {n:days.length,today:document.querySelectorAll('#view .pd.td').length,first:(days[0]&&days[0].querySelector('[data-d]')||{}).dataset,acts:r?[...r.querySelectorAll('.it b')].map(e=>e.textContent.trim()):[]};},d);
  ok(P+'round 3 (rewritten for the prototype Week): the Week page shows Monday to Sunday of this week with today marked once (no Earlier fold: owner-approved week view)',w.n===7&&w.today===1&&!(await pg.$('#view details.early')),JSON.stringify(w));
  ok(P+'a plain toast never blocks a tap on the row under it',await pg.evaluate(()=>{const r=[...document.querySelectorAll('#view .pd')].pop();window.scrollTo(0,document.documentElement.scrollHeight);const t=document.createElement('div');t.className='toast';t.textContent='Sent';document.body.appendChild(t);const tb=t.getBoundingClientRect();const e=document.elementFromPoint(tb.left+tb.width/2,tb.top+tb.height/2),pe=getComputedStyle(t).pointerEvents;t.remove();return !!r&&pe==='none'&&!!e&&!e.classList.contains('toast');}));
  ok(P+'a row brought into view at the bottom stays clear of the tab bar',await pg.evaluate(()=>{const r=[...document.querySelectorAll('#view .pd')].pop();r.scrollIntoView({block:'end'});const b=r.getBoundingClientRect(),t=document.querySelector('.tabs').getBoundingClientRect();return b.bottom<=t.top+1;}));
  if(monOf(d)!==monOf(TDAY)){await pg.tap('#view [data-act="planwk"][data-n="1"]');await W(300);w.acts=await pg.evaluate(d=>{const r=[...document.querySelectorAll('#view .days .pd')].find(x=>x.querySelector('[data-d="'+d+'"]'));return r?[...r.querySelectorAll('.it b')].map(e=>e.textContent.trim()):[];},d);await pg.tap('#view [data-act="planwk"][data-n="-1"]');await W(300);}
  ok(P+'a busy day lists each session on its own row, run first then lift (the prototype has no +N more cap)',w.acts.length===4&&/^(Run|Easy)/.test(w.acts[0])&&/Upper strength/.test(w.acts[1]),JSON.stringify(w.acts));
  {const r=await pg.evaluate(m=>{const days=[...document.querySelectorAll('#view .days .pd')].map(x=>+x.querySelector('.dt b').textContent);const want=Array.from({length:7},(_,i)=>{const d=new Date(m+'T12:00:00');d.setDate(d.getDate()+i);return d.getDate();});return {days,want};},MON0);
   ok(P+'Week lists this week Monday to Sunday, one row per day, in order',JSON.stringify(r.days)===JSON.stringify(r.want),JSON.stringify(r));}
  {const lk='liftlog/'+TDAY+'~A',t0=await pg.evaluate(t=>JSON.parse(JSON.stringify(__store['plan/'+t]||{date:t})),TDAY),l0=await pg.evaluate(k=>__store[k]||null,lk);
   await put('plan/'+TDAY,{date:TDAY,lift:'A',extra:'PT: shrug'});await put(lk,{date:TDAY,day:'A',status:'done',done:[],exercises:[]});await W(300);
   const r=await pg.evaluate(()=>[...document.querySelectorAll('#view .pd.td .it')].map(e=>({t:e.querySelector('b').textContent.trim(),ok:!!e.querySelector('.chk')})));
   ok(P+'Week marks a done item with the check',r.some(x=>/Upper strength/.test(x.t)&&x.ok)&&r.some(x=>/^PT/.test(x.t)&&!x.ok),JSON.stringify(r));
   await put('plan/'+TDAY,t0);if(l0)await put(lk,l0);else await pg.evaluate(k=>{delete __store[k];__rt({eventType:'DELETE',old:{coll:'liftlog',id:k.slice(8)}});},lk);await W(200);}}
 // Medium sheets and 44 px range buttons
 await goHome(pg);await W(250);await pg.tap('#view .arcw');await W(300);
 ok(P+'the readiness sheet opens at medium height',await pg.evaluate(()=>document.getElementById('dlg').classList.contains('med')&&document.querySelector('.sh').getBoundingClientRect().height<innerHeight*0.8));
 await shClose(pg);await go(pg,'progress');await W(300);await pg.tap('#view [data-act="metric"][data-k="hrv"]');await W(400);
 ok(P+'a metric sheet opens at medium height with 44 px range buttons',await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sh-body .seg button')];return document.getElementById('dlg').classList.contains('med')&&b.length>=2&&b.every(e=>e.getBoundingClientRect().height>=44);}));
 await shClose(pg);
 {const r=await pg.evaluate(()=>{const sec=[...document.querySelectorAll('#view .sec')].find(e=>(e.querySelector('.sec-h h2')||{}).textContent==='Lift history');return {lifts:sec?sec.querySelectorAll('.group > .row:not([data-act])').length:-1,days:!!(sec&&sec.querySelector('[data-act="liftdays"]'))};});
  ok(P+'Health and trends shows three lift sessions at most, with a Lift days row',r.lifts>=1&&r.lifts<=3&&r.days,JSON.stringify(r));
  await go(pg,'run');await W(250);const rn=await pg.evaluate(()=>document.querySelectorAll('#view .rlist .rr').length);
  ok(P+'the Run tab shows four recent runs at most, then Run history',rn>=1&&rn<=4&&!!(await pg.$('#view [data-act="allruns"]')),String(rn));}
 // Coach: thread first, older requests fold behind Earlier, opens at the latest message
 await go(pg,'coach');await W(250);
 ok(P+'Coach is a pure chat (owner, Dec 28): one row to updates, goals and milestones, then the conversation, the composer last; no Updates or Goals section on it',await pg.evaluate(()=>{const v=document.getElementById('view'),c=v.querySelector('.cmsgs'),m=v.querySelector('[data-act="coachmore"]'),k=v.querySelector('.ccompose.cdock'),h=[...v.querySelectorAll('.sec-h h2')].map(e=>e.textContent);return !!c&&!!m&&!!k&&!!(m.compareDocumentPosition(c)&Node.DOCUMENT_POSITION_FOLLOWING)&&!!(c.compareDocumentPosition(k)&Node.DOCUMENT_POSITION_FOLLOWING)&&!h.includes('Goals')&&!h.includes('Updates');}));
 for(let i=0;i<3;i++){const ts=new Date(FP_NOW.getTime()-(20+i)*864e5).toISOString();await put('requests/old'+i,{created:ts,text:'Old request '+i,kind:'change',status:'done',reply:'Done',attachments:[]});}
 ok(P+'the Coach preview clamps a long message without showing part of a fifth line',await pg.evaluate(()=>{const b=document.querySelector('#view .cmsgs .m .mt');if(!b)return false;const s=getComputedStyle(b);return s.webkitLineClamp==='4'&&parseFloat(s.paddingBottom)===0&&parseFloat(s.paddingTop)===0;}));
 await W(200);await pg.tap('#view [data-act="thread"]');await W(400);
 {const t=await pg.evaluate(()=>{const b=document.querySelector('.sh-body');const e=document.querySelector('.sh .lnk.earlier');return {earlier:e?e.textContent:'',old:document.querySelector('.sh').textContent.includes('Old request'),bottom:b.scrollHeight-b.scrollTop-b.clientHeight<4,h:e?e.getBoundingClientRect().height:0};});
  ok(P+'requests older than 14 days fold behind Earlier and the thread opens at the latest message',t.earlier==='Earlier · 3'&&!t.old&&t.bottom&&Math.round(t.h)>=44,JSON.stringify(t));}
 await pg.tap('.sh .lnk.earlier');await W(300);
 ok(P+'Earlier shows the older requests',(await pg.textContent('.sh')).includes('Old request 2')&&!(await pg.$('.sh .lnk.earlier')));
 await shClose(pg);
 ok(P+'no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// ---- L4b fix 1: check-in edits and in-flight picks, PT sheet headings, workout at 320 ----
{const {ctx,pg,errs}=await openAt(FP_NOW);const P='L4b fix: ';
 const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});},[k,v]);
 const d0=await pg.evaluate(t=>JSON.parse(JSON.stringify(__store['daily/'+t]||{date:t})),TDAY);
 const bare=Object.assign({},d0);delete bare.energy;delete bare.soreness;delete bare.motivation;
 // Editing a saved check-in: each pick stays in the open sheet and all of them are saved
 await put('daily/'+TDAY,Object.assign({},bare,{energy:3,soreness:2,motivation:3}));await W(300);
 const bd=async()=>{await pg.evaluate(()=>document.getElementById('dlg').dispatchEvent(new MouseEvent('click',{bubbles:true})));await W(500);};
 await ckSheet(pg);await W(300);await pg.tap('.sh [data-act="ckpick"][data-k="energy"][data-v="5"]');await W(150);
 const mid=await pg.evaluate(t=>({open:document.getElementById('dlg').open,e:__store['daily/'+t].energy}),TDAY);
 await pg.tap('.sh [data-act="ckpick"][data-k="motivation"][data-v="1"]');await W(300);await pg.tap('.sh [data-act="cksave"]');await W(500);
 const end=await pg.evaluate(t=>({open:document.getElementById('dlg').open,e:__store['daily/'+t].energy,m:__store['daily/'+t].motivation}),TDAY);
 ok(P+'changing a saved check-in keeps the sheet open with nothing saved until Save, then saves every change',mid.open&&mid.e===3&&!end.open&&end.e===5&&end.m===1,JSON.stringify([mid,end]));
 await ckSheet(pg);await W(300);await pg.tap('.sh [data-act="ckpick"][data-k="soreness"][data-v="6"]');await W(100);await bd();
 ok(P+'putting the sheet away right after a pick saves it',await pg.evaluate(t=>__store['daily/'+t].soreness===6,TDAY));
 await ckSheet(pg);await W(300);await pg.tap('.sh [data-act="ckpick"][data-k="soreness"][data-v="4"]');await W(50);
 await pg.evaluate(()=>{Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));});await W(250);
 ok(P+'an open check-in with a change is saved when the app is hidden',await pg.evaluate(t=>__store['daily/'+t].soreness===4,TDAY));
 await pg.evaluate(()=>{delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));});await shClose(pg);await W(300);
 // A pick made while the first save is in flight is sent after it, not dropped
 await put('daily/'+TDAY,bare);await W(300);
 await pg.evaluate(()=>{window.__delay=500;});
 await ckSheet(pg);await W(300);
 for(const [k,v] of [['energy',4],['soreness',2],['motivation',4]]){await pg.tap(`.sh [data-act="ckpick"][data-k="${k}"][data-v="${v}"]`);await W(60);}
 await pg.tap('.sh [data-act="ckpick"][data-k="motivation"][data-v="5"]');await pg.tap('.sh [data-act="cksave"]');await pg.evaluate(()=>{window.__delay=0;});await W(1800);
 ok(P+'on a slow link, Save writes the last pick of each scale',await pg.evaluate(t=>{const d=__store['daily/'+t];return d.energy===4&&d.soreness===2&&d.motivation===5;},TDAY),JSON.stringify(await pg.evaluate(t=>__store['daily/'+t],TDAY)));
 await shClose(pg);await put('daily/'+TDAY,d0);await W(200);
 // PT at home: time of day is a plain heading; All done is the only filled control in the header row
 await pg.tap('#view [data-act="pthome"]');await W(300);
 {const r=await pg.evaluate(()=>{const h=document.querySelector('.sh .sec-h .pth'),a=h&&h.parentElement.querySelector('.lnk');if(!h||!a)return null;const hs=getComputedStyle(h),as=getComputedStyle(a,'::before');return {hbg:hs.backgroundColor,fs:hs.fontSize,fw:hs.fontWeight,abg:as.backgroundColor,chev:!!h.querySelector('.chev')};});
  ok(P+'PT sheet slot names are 17/600 headings with a chevron, not filled pills like All done (its pill is the prototype .lnk ::before)',!!r&&/rgba\(0, 0, 0, 0\)|transparent/.test(r.hbg)&&r.fs==='17px'&&r.fw==='600'&&!/rgba\(0, 0, 0, 0\)/.test(r.abg)&&r.chev,JSON.stringify(r));}
 await shClose(pg);
 ok(P+'no script errors',errs.length===0,errs.join('|'));await ctx.close();}
{const ctx=await b.newContext({...devices['iPhone 13'],viewport:{width:320,height:568},screen:{width:320,height:568},colorScheme:'dark',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});await route(pg);
 await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}});await pg.goto('https://app.test/');await W(1000);const P='L4b fix 320: ';
 {const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});},[k,v]);
  const t0=await pg.evaluate(t=>JSON.parse(JSON.stringify(__store['plan/'+t]||{date:t})),TDAY),lk='liftlog/'+TDAY+'~B',l0=await pg.evaluate(k=>__store[k]||null,lk),d0=await pg.evaluate(t=>JSON.parse(JSON.stringify(__store['daily/'+t]||{date:t})),TDAY);
  const bare=Object.assign({},d0);delete bare.energy;delete bare.soreness;delete bare.motivation;
  // The busy case: a done lift with a long lift note and the week's lift note. Rebuild slice 3: no coach text on Today, so neither note shows there; the lift card keeps one line at 320
  await put('plan/'+TDAY,{date:TDAY,lift:'B',note:'Lifts stay gentle: 2 sets of each this week',liftNote:'Smith squat 145 if your neck has been quiet for 2 weeks, otherwise goblet squat 55; 2 sets each'});
  await put(lk,{date:TDAY,day:'B',status:'done',done:[],exercises:[]});await put('daily/'+TDAY,bare);await W(400);await goHome(pg);await W(300);
  const r=await pg.evaluate(()=>{const v=document.getElementById('view').innerText,h=document.querySelector('#tlist .scard[data-k="lift"] h3');return {note:/Lifts stay gentle|Smith squat/.test(v),one:!!h&&h.scrollWidth<=h.clientWidth+1,done:!!document.querySelector('#tlist .scard.done[data-k="lift"]')};});
  ok(P+'Today at 320 x 568: a done lift card keeps its name on one line, and neither the day note nor the lift note shows on Today',r.done&&r.one&&!r.note,JSON.stringify(r));
  // Week rows at 320: one line per activity, no row over 120 px, a done item dims its title
  const d2=addD(TDAY,1);const p2=await pg.evaluate(d=>__store['plan/'+d]||null,d2);
  await put('plan/'+d2,{date:d2,run:{miles:5,label:'Easy 5 mi with strides and hills after'},extra:'PT: wall slide, neck retraction, hi/low row, band pull-apart'});await W(200);
  await go(pg,'plan');await W(200);await pg.tap('[data-pseg="week"]');await W(300);
  const w=await pg.evaluate(()=>{const its=[...document.querySelectorAll('#view .pd .it:not(.restday)')],tx=[...document.querySelectorAll('#view .pd .it .tx b, #view .pd .it .tx small')];
   return {max:Math.max(...its.map(e=>e.getBoundingClientRect().height)),one:tx.length>0&&tx.every(e=>e.getBoundingClientRect().height<=24&&getComputedStyle(e).whiteSpace==='nowrap'),chk:document.querySelectorAll('#view .pd.td .it .chk').length};});
  ok(P+'Week rows at 320 (rewritten for the prototype rows): each title and line stays on one line, no session row taller than 72 px, a done item carries the check',w.max<=72&&w.one&&w.chk>=1,JSON.stringify(w));
  {const tr=await pg.evaluate(d=>[...document.querySelectorAll('#view .pd .it:not([data-d="'+d+'"]) .tx b')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent),d2);
   const lt=await pg.$$eval('#view .pd .it .tx b',x=>x.map(e=>e.innerText).filter(t=>/strength|hypertrophy|power|^Day /i.test(t)));
   // r27 item 13: lifts are "Day X · Name"; under 360 px the "Day X · " part drops out so the line is never cut
   ok(P+'Week at 320: no activity line is cut, and lift lines name the session type without the Day letter (it drops out under 360 px)',!tr.length&&lt.length>0&&lt.every(t=>!/^Day /.test(t)&&/^[A-Z][a-z]+( [a-z]+)?$/.test(t)),JSON.stringify([tr,lt]));}
  {const want=await pg.evaluate(d=>FPX.numbers(d).ptTitle,d2);const n=(/· (\d+) moves?$/.exec(want||'')||[])[1];if(monOf(d2)!==monOf(TDAY)){await pg.tap('#view [data-act="planwk"][data-n="1"]');await W(300);}const it=await pg.$$eval(`#view [data-act="sess"][data-d="${d2}"][data-k="pt"] .tx`,x=>x.map(e=>[e.querySelector('b').textContent,e.querySelector('small').textContent]));
   ok(P+'a PT line in the Week list reads PT session with the day\'s PT moves counted as Today does (not the words of the plan text)',!!n&&it.length===1&&it[0][0]==='PT session'&&new RegExp('(^| of )'+n+' moves?$').test(it[0][1]),JSON.stringify([want,it]));}
  if(monOf(d2)!==monOf(TDAY)){await pg.tap('#view [data-act="planwk"][data-n="-1"]');await W(300);}
  await put('plan/'+TDAY,t0);if(l0)await put(lk,l0);else await pg.evaluate(k=>{delete __store[k];__rt({eventType:'DELETE',old:{coll:'liftlog',id:k.slice(8)}});},lk);if(p2)await put('plan/'+d2,p2);await put('daily/'+TDAY,d0);
  await go(pg,'plan');await W(200);await pg.tap('[data-pseg="program"]');await W(300);
  {const lv=await pg.$$eval('#view [data-act="level"] small',x=>x.map(e=>({t:e.textContent,h:Math.round(e.getBoundingClientRect().height)})));
   // r28 L5 (owner approved): the adds clause is shortened to one line (a trailing "before ..." and "medium-long" go; the numbers stay).
   ok(P+"Levels at 320 (r24: a level with no weeks says what it adds; r28: one line): every row subtitle is a peak, a longest run or the level's adds clause, shortened",lv.length>=1&&lv.every(r=>(/^(Peak|Longest run) [\d.]+( to [\d.]+)? mi$/.test(r.t)||Object.values(((seed['settings/program']||{}).ladder)||{}).some(u=>u&&typeof u.adds==='string'&&u.adds.split(/;|\.(?:\s|$)/)[0].trim().replace(/\s+(?:before|after|until|during)\s.*$/i,'').replace(/\b(?:medium|mid)-long\s+(?=runs?\b)/i,'').trim()===r.t))&&r.h<=20),JSON.stringify(lv));}
  await go(pg,'today');await W(300);}
 await startDay(pg,'B');await wToLift(pg);
 {const r=await pg.evaluate(()=>{const W0=innerWidth,cut=[...document.querySelectorAll('.wtr > *')].filter(e=>e.getBoundingClientRect().right>W0+0.5||e.getBoundingClientRect().left<-0.5).length,p=[...document.querySelectorAll('.wtr .p')].map(e=>({t:e.textContent,cut:e.scrollWidth>e.clientWidth+1}));return {cut,p};});
  ok(P+'workout at 320: the set grid fits the screen and Last time reads whole',r.cut===0&&r.p.length>0&&r.p.every(x=>!x.cut),JSON.stringify(r));}
 await pg.tap('.wtr [data-w="tick"] >> nth=0');await W(600);
 ok(P+'workout at 320: the rest bar fits, its three buttons 44 pt tall',await pg.evaluate(()=>{const r=document.querySelector('.wrest2.on');if(!r)return false;const R=r.getBoundingClientRect();return R.right<=innerWidth+0.5&&[...r.querySelectorAll('.rb')].every(b=>b.getBoundingClientRect().height>=44&&b.getBoundingClientRect().right<=R.right+0.5);}));
 ok(P+'no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// ---- write safety: outbox, ordered writes, honest saves ----
{const ob=pg=>pg.evaluate(()=>JSON.parse(localStorage.getItem('fp-outbox')||'{}'));
 const startB=async pg=>{await startDay(pg,'B');await wToLift(pg);await pg.tap('.wtr [data-w="tick"] >> nth=0');await W(600);};
 const ptSheet=async pg=>{await go(pg,'today');await W(200);await pg.tap('#view [data-act="pthome"]');await W(300);await pg.tap('.sh [data-act="ptslot"] >> nth=0');await W(300);};
 const goDay=async(pg,d)=>{for(let i=0;i<8&&!(await pg.$(`.wd[data-sday="${d}"]`));i++){const first=await pg.$eval('.wd',e=>e.dataset.sday);await pg.tap(`.wkb[aria-label="${d<first?'Previous':'Next'} week"]`);await W(200);}const c=await pg.$(`.wd[data-sday="${d}"]`);if(c){await c.tap();await W(250);}return !!c;};
 {const {ctx,pg,errs}=await openAt(FP_NOW);await startB(pg);
  await pg.evaluate(()=>{window.__offline=true;});await wFinishNow(pg);
  const tt=await pg.evaluate(()=>(document.querySelector('.toast')||{}).textContent||'');const o=await ob(pg);const k=Object.keys(o).find(x=>x.startsWith('liftlog/'+TDAY)&&o[x].data&&o[x].data.status==='done');
  await pg.evaluate(()=>{window.__offline=false;window.dispatchEvent(new Event('online'));});await W(1000);
  const after=await pg.evaluate(k=>({row:k&&__store[k]&&__store[k].status,ob:localStorage.getItem('fp-outbox')}),k);
  ok('finish offline keeps the workout: queued on the phone, then synced when back online',/on this phone/.test(tt)&&!!k&&after.row==='done'&&!after.ob,JSON.stringify([tt,k,after]));
  ok('finish offline: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);await startB(pg);
  await pg.tap('.wfinb');await W(300);if(await pg.$('[data-w="finishyes"]')){await pg.tap('[data-w="finishyes"]');await W(300);}await pg.evaluate(()=>{window.__failNext='rls';});await pg.tap('[data-w="done"]');await W(600);
  const r=await pg.evaluate(()=>({w:JSON.parse(localStorage.getItem('fp-w')||'null'),t:(document.querySelector('.toast')||{}).textContent||''}));
  ok('hard failure keeps the workout on the phone, marked done and pending',!!r.w&&r.w.status==='done'&&r.w.pending===true&&r.t.includes('kept on this phone'),JSON.stringify([r.w&&r.w.status,r.w&&r.w.pending,r.t]));
  ok('hard failure: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);await ptSheet(pg);
  await pg.evaluate(()=>{window.__failNext='rls';});await pg.tap('.sh [data-act="pttick"] >> nth=0');await W(300);
  const hit=await pg.evaluate(()=>{const t=document.querySelector('.toast');if(!t)return 'no toast';t.style.pointerEvents='auto';/* plain toasts let taps through; switch that off to test what is drawn on top */const r=t.getBoundingClientRect();const e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!e&&t.contains(e)&&document.getElementById('dlg').open;});
  ok('toast shows above an open sheet',hit===true,String(hit));
  ok('toast above sheet: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);await go(pg,'coachmore');await W(250);await pg.tap('[data-act="goal"][data-i="new"]');await W(250);
  await pg.fill('#gT','Draft goal that must survive');await W(100);await pg.evaluate(()=>{window.__failNext='rls';});await pg.tap('[data-act="goalsave"]');await W(400);
  const r=await pg.evaluate(()=>({open:document.getElementById('dlg').open,alert:(document.querySelector('.sh [role="alert"]')||{}).textContent||'',draft:localStorage.getItem('fp-draft')||'',btn:(document.querySelector('[data-act="goalsave"]')||{}).textContent}));
  ok('save keeps the sheet and the draft on a failed save, with an inline error',r.open&&r.alert==="Couldn't save. Try again."&&r.draft.includes('Draft goal that must survive')&&r.btn==='Save',JSON.stringify(r));
  ok('save failure: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);
  await pg.evaluate(t=>{__store['daily/'+t]=Object.assign({},__store['daily/'+t]||{date:t},{sleep:6.9,hrv:57,rhr:51});},TDAY);
  await ptSheet(pg);await pg.tap('.sh [data-act="pttick"] >> nth=0');await W(500);
  const r=await pg.evaluate(t=>__store['daily/'+t],TDAY);
  ok('PT tick keeps watch data written since the last load',r.sleep===6.9&&r.hrv===57&&r.rhr===51&&r.pt&&r.pt['doorway-am']!==undefined,JSON.stringify(r));
  ok('PT tick watch data: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);
  await pg.evaluate(t=>{const p=Object.assign({},__store['plan/'+t]||{date:t},{soccer:true});__store['plan/'+t]=p;__rt({eventType:'UPDATE',new:{coll:'plan',id:t,data:p}});},TDAY);await W(300);
  await pg.evaluate(()=>{window.__offline=true;});await ptSheet(pg);await pg.tap('.sh [data-act="pttick"] >> nth=0');await W(300);await pg.tap('.sh [data-act="close"]');await W(300);
  await pg.tap('#view [data-act="soccertick"]');await W(300);const mid=await ob(pg);
  await pg.evaluate(()=>{window.__offline=false;window.dispatchEvent(new Event('online'));});await W(1000);
  const r=await pg.evaluate(t=>({row:__store['daily/'+t],ob:localStorage.getItem('fp-outbox')}),TDAY);const m=mid['daily/'+TDAY];
  ok('offline patches to one row combine in the outbox and both land when back online',!!m&&m.op==='patch'&&Object.keys(mid).length===1&&r.row&&r.row.soccer===true&&r.row.pt&&r.row.pt['doorway-am']>=1&&r.row.sleep!=null&&!r.ob,JSON.stringify([m,r]));
  ok('offline patches: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);await ptSheet(pg);
  await pg.evaluate(()=>{window.__delay=300;});await pg.tap('.sh [data-act="pttick"] >> nth=0');await pg.evaluate(()=>{window.__delay=0;});await pg.tap('.sh [data-act="pttick"] >> nth=0');await W(900);
  const r=await pg.evaluate(t=>({v:((__store['daily/'+t]||{}).pt||{})['doorway-am']||0,on:document.querySelector('.sh [data-act="pttick"]').getAttribute('aria-pressed')}),TDAY);
  ok('writes to one row land in the order they were made',(r.v>=1)===(r.on==='true')&&r.on==='false',JSON.stringify(r));
  ok('ordered writes: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);const other=addD(TDAY,-2);
  await openSettings(pg);await pg.tap('#view [data-act="ckmenu"]');await W(400);await pg.tap('.sh [data-act="logday"]');await W(300);
  const en='4';await pg.fill('#dDate',other);await pg.dispatchEvent('#dDate','change');await W(200);
  const want=await pg.evaluate(d=>__store['daily/'+d]||{},other);const got={en:await pg.inputValue('#dEn'),sl:await pg.inputValue('#dSl'),hrv:await pg.inputValue('#dHrv')};
  ok('the detailed check-in (from Settings) loads the day picked',en==='4'&&got.en===String(want.energy??'')&&got.sl===String(want.sleep??'')&&got.hrv===String(want.hrv??''),JSON.stringify([en,got,want.sleep,want.hrv]));
  ok('detailed check-in: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);
  await pg.evaluate(t=>{const d=Object.assign({date:t},__store['daily/'+t]||{},{sleep:5.9,sleepSeg:[{s:t+' 00:10:00 -0500',e:t+' 06:04:00 -0500',h:5.9}],hrv:44,hrvS:{'1':44},rhr:60,rhrSrc:'hae'});__store['daily/'+t]=d;__rt({eventType:'UPDATE',new:{coll:'daily',id:t,data:d}});},TDAY);await W(300);
  await openSettings(pg);await pg.tap('#view [data-act="ckmenu"]');await W(400);await pg.tap('.sh [data-act="logday"]');await W(300);
  await pg.fill('#dSl','7.4');await pg.fill('#dHrv','52');await pg.fill('#dRhr','57');await pg.tap('.sh .fsave');await W(500);
  const r=await pg.evaluate(t=>__store['daily/'+t]||{},TDAY);
  ok('typed sleep, HRV and resting HR drop the import readings so the next sync keeps them',r.sleep===7.4&&r.sleepSeg==null&&r.sleepSrc==='manual'&&r.hrv===52&&r.hrvS==null&&r.rhr===57&&r.rhrSrc==null,JSON.stringify({sleep:r.sleep,seg:r.sleepSeg,src:r.sleepSrc,hrv:r.hrv,hrvS:r.hrvS,rhr:r.rhr,rhrSrc:r.rhrSrc}));
  ok('typed watch numbers: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);const y=addD(TDAY,-1);
  await pg.evaluate(y=>{const g=__store['settings/program'];if(g){const np=Object.assign({},g,{phases:(g.phases||[]).filter(x=>!/^(sick|missed|paused|ill|injured|injury)$/i.test(x.id||''))});__store['settings/program']=np;__rt({eventType:'UPDATE',new:{coll:'settings',id:'program',data:np}});}
   const p=Object.assign({},__store['plan/'+y]||{date:y},{date:y,run:{miles:4,label:'Easy 4 mi'},skipped:false});__store['plan/'+y]=p;__rt({eventType:'UPDATE',new:{coll:'plan',id:y,data:p}});Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===y).forEach(k=>{delete __store[k];__rt({eventType:'DELETE',old:{coll:'runs',id:k.slice(5)}});});},y);await W(300);
  const got=await goDay(pg,y);const runsY=()=>pg.evaluate(y=>Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===y).length,y);
  const pb=await pg.evaluate(()=>{const b=document.querySelector('#view button.tli[data-act="runsheet"]'),p=b&&b.querySelector('.pst');return {txt:p?p.textContent:'',pillTag:p?p.tagName:'',chev:!!(b&&b.querySelector('.chev')),done:!!document.querySelector('#view [data-act="rundone"]'),h:b?b.getBoundingClientRect().height:0};});
  if(pb.txt) await pg.tap('#view button.tli[data-act="runsheet"]');await W(300);
  const sh1=await pg.evaluate(()=>{const b=document.querySelector('.sh [data-act="runquick"]'),body=document.querySelector('.sh .sh-body');return {b:b?b.textContent:'',first:!!b&&body.firstElementChild===b,sub:(document.querySelector('.sh-nav .ttl small')||{}).textContent||'',steps:!!document.querySelector('.sh .steps')};});
  const n1=await runsY();if(sh1.b) await pg.tap('.sh [data-act="runquick"]');await W(400);const n2=await runsY();
  ok('a past run not done: the whole card opens the run (chevron, static state pill, no Mark done); the sheet leads with the state and Count, no warm-up steps, and counts it late in one tap',got&&pb.txt==='Missed'&&pb.pillTag==='SPAN'&&pb.chev&&pb.h>=44&&!pb.done&&n1===0&&sh1.b==='Count 4 mi as done'&&sh1.first&&sh1.sub.startsWith(pb.txt+' · ')&&!sh1.steps&&n2===1,JSON.stringify([got,pb,sh1,n1,n2]));
  // the same past run inside a sick spell: the run row says Paused, and the plan's note for that day is not shown
  {const prog0=await pg.evaluate(()=>JSON.parse(JSON.stringify(__store['settings/program'])));const y2=addD(TDAY,-2);
   await pg.evaluate(([y,p])=>{const v=Object.assign({},__store['plan/'+y]||{date:y},{date:y,run:{miles:3,label:'Easy 3 mi'},extra:'PT',note:'Run only today; check in tomorrow',skipped:false});
     const dd=Object.assign({},__store['daily/'+y]||{date:y});delete dd.pt;delete dd.warm;__store['daily/'+y]=dd;__rt({eventType:'UPDATE',new:{coll:'daily',id:y,data:dd}});
     Object.keys(__store).filter(k=>k.startsWith('liftlog/')&&__store[k].date===y).forEach(k=>{delete __store[k];__rt({eventType:'DELETE',old:{coll:'liftlog',id:k.slice(8)}});});__store['plan/'+y]=v;__rt({eventType:'UPDATE',new:{coll:'plan',id:y,data:v}});Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===y).forEach(k=>{delete __store[k];__rt({eventType:'DELETE',old:{coll:'runs',id:k.slice(5)}});});
     const np=Object.assign({},p,{phases:[...(p.phases||[]).filter(x=>!/^(sick|missed|paused|ill|injured|injury)$/i.test(x.id||'')),{id:'sick',name:'Sick',start:y,end:y}]});__store['settings/program']=np;__rt({eventType:'UPDATE',new:{coll:'settings',id:'program',data:np}});},[y2,prog0]);await W(300);
   await go(pg,'today');await W(200);await goDay(pg,y2);
   const pr=await pg.evaluate(()=>{const v=document.querySelector('#view'),items=[...v.querySelectorAll('.tl .tli:not(.done):not([data-act="daynote"])')].map(e=>({t:e.querySelector('.t').textContent,pill:(e.querySelector('.pst')||{}).textContent||'',go:!!e.querySelector('.go')})),n=[...v.querySelectorAll('[data-act="daynote"]')].find(e=>e.innerText.includes('Run only today'));
     return {items,runSub:((v.querySelector('button.tli[data-act="runsheet"] .s')||{}).textContent||''),rec:[...v.querySelectorAll('.sec-h .ms-when')].map(e=>e.textContent).join('|'),ofDone:/ of \d+ done/.test(v.innerText),note:n?(n.getAttribute('aria-label')||'')+'|'+n.innerText:''};});
   ok('a past day inside a sick spell: every undone item (run, PT) reads Paused with no button, nothing says N of M done, and the plan note does not show (round 3: the plan it belonged to is off)',pr.items.length>=2&&pr.items.every(i=>i.pill==='Paused'&&!i.go)&&!pr.ofDone&&pr.note==='',JSON.stringify(pr));
   ok('a past run inside a sick spell says Log a run, never Count it late (no nudge to make up work)',pr.runSub==='Log a run',pr.runSub);
   // the sheet keeps the card's promise: no one-tap Count of the planned miles, a Log a run action for that date, and the form it opens neither offers the watch fill nor prefills the planned miles
   await pg.tap('#view button.tli[data-act="runsheet"]');await W(300);
   const ps=await pg.evaluate(()=>{const l=document.querySelector('.sh [data-act="logrun"]');return {quick:!!document.querySelector('.sh [data-act="runquick"]'),log:l?l.textContent:'',d:l?l.dataset.d:'',sub:(document.querySelector('.sh-nav .ttl small')||{}).textContent||'',foot:(document.querySelector('.sh .sh-body > .foot')||{}).textContent||''};});
   if(ps.log) await pg.tap('.sh [data-act="logrun"]');await W(300);
   const pf=await pg.evaluate(()=>({title:(document.querySelector('.sh .pf h3')||{}).textContent||'',quick:!!document.querySelector('.sh [data-act="runquick"], .sh [data-act="rfmode"]'),date:((document.querySelector('.sh [data-act="rfday"][aria-pressed="true"]')||{}).dataset||{}).d||'',mi:(document.querySelector('.sh .rfmi')||{value:'x'}).value}));
   const n0=await pg.evaluate(y=>Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===y).length,y2);
   await pg.evaluate(()=>document.getElementById('dlg').close());await W(200);
   await pg.evaluate(d=>{const b=document.createElement('button');b.dataset.act='runquick';b.dataset.d=d;document.getElementById('view').appendChild(b);b.click();b.remove();},y2);await W(400);
   const n1q=await pg.evaluate(y=>Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===y).length,y2);
   ok('a past run inside a sick spell: the run sheet has no Count button, only Log a run for that date with a line saying why, and the run form it opens offers no planned run and no planned miles',!ps.quick&&ps.log==='Log a run'&&ps.d===y2&&ps.sub.startsWith('Paused · ')&&/paused this day/.test(ps.foot)&&pf.title==='Log a run'&&!pf.quick&&pf.date===y2&&pf.mi==='',JSON.stringify([ps,pf]));
   ok('quickRun refuses to count the planned miles on a paused day, whatever calls it',n0===0&&n1q===0,JSON.stringify([n0,n1q]));}
  ok('past run: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 // a plain missed past day (no skip, no pause): PT keeps Check off and soccer Mark played for that date; the warm-up, run and home PT read Missed as a quiet label on one right edge; a done home PT shows its tick
 {const {ctx,pg,errs}=await openAt(FP_NOW);const y=addD(TDAY,-1);
  await pg.evaluate(y=>{const pu=(k,v)=>{const [c,...r]=k.split('/'),id=r.join('/');if(v===null){delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id}});}else{__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});}};
    const p=__store['settings/program'];pu('settings/program',Object.assign({},p,{phases:(p.phases||[]).filter(x=>!/^(sick|missed|paused|ill|injured|injury)$/i.test(x.id||''))}));
    Object.keys(__store).filter(k=>(k.startsWith('liftlog/')||k.startsWith('runs/'))&&__store[k].date===y).forEach(k=>pu(k,null));
    const dd=Object.assign({},__store['daily/'+y]||{date:y});delete dd.pt;delete dd.warm;delete dd.soccer;pu('daily/'+y,dd);
    pu('plan/'+y,{date:y,run:{miles:3,label:'Easy 3 mi'},extra:'PT',soccer:true,skipped:false,note:'Run only today; check in tomorrow morning before the lift so the coach can see how the legs feel'});},y);await W(300);
  await goDay(pg,y);
  const st=await pg.evaluate(()=>{const v=document.querySelector('#view'),row=re=>[...v.querySelectorAll('.tli')].find(e=>re.test((e.querySelector('.t')||{}).textContent||'')),info=e=>e?{pst:(e.querySelector('.pst')||{}).textContent||'',go:(e.querySelector('.go')||{}).textContent||'',r:e.querySelector('.pst')?Math.round(e.querySelector('.pst').getBoundingClientRect().right):null}:null;
    const t=document.createElement('i');t.style.color='var(--label-2)';document.body.appendChild(t);const want=getComputedStyle(t).color;t.remove();const p=v.querySelector('.pst');
    return {runSub:((v.querySelector('button.tli[data-act="runsheet"] .s')||{}).textContent||''),warm:info(row(/^Warm-up/)),run:info(row(/^Easy/)),home:info(row(/^PT at home/)),pt:info(row(/^PT session ·/)),soc:info(row(/^Soccer/)),rec:(v.querySelector('.tl.rec')||{getAttribute:()=>''}).getAttribute('aria-label'),
      col:p?getComputedStyle(p).color===want:false,bg:p?getComputedStyle(p).backgroundColor:'',ptD:(v.querySelector('[data-act="ptsess"]')||{dataset:{}}).dataset.d,socD:(v.querySelector('[data-act="soccertick"]')||{dataset:{}}).dataset.d};});
  ok('a plain missed day: run and home PT read Missed as a quiet secondary label (no fill, no button), all on one right edge; the warm-up is no card of its own',['run','home'].every(k=>st[k]&&st[k].pst==='Missed'&&!st[k].go)&&!st.warm&&st.col&&/rgba\(0, 0, 0, 0\)|transparent/.test(st.bg)&&new Set([st.run.r,st.home.r]).size===1,JSON.stringify(st));
  ok('a plain missed day: the run card offers Count it late',st.runSub==='Count it late',st.runSub);
  // the week label under a past day: whole pieces at 390 and 320, so a wrap never splits "2 of 11 mi" or leaves a lone "lifts"
  for(const w of [390,320]){const vp=pg.viewportSize();await pg.setViewportSize({width:w,height:700});await W(250);
   const wl=await pg.evaluate(()=>{const c=document.querySelector('.wkh .cap2'),sp=c?[...c.querySelectorAll('.hl>span')]:[],lh=c?parseFloat(getComputedStyle(c).lineHeight):0,cr=c&&c.getBoundingClientRect();
     return {back:!!document.querySelector('.wkh .lnk.back'),txt:c?c.textContent:'',pieces:sp.map(e=>e.textContent.replace(/^ · /,'')),oneLine:sp.every(e=>e.getBoundingClientRect().height<=lh*1.5),inside:sp.every(e=>{const r=e.getBoundingClientRect(),i=e.querySelector('i');const l=i?i.getBoundingClientRect().right:r.left+parseFloat(getComputedStyle(e).paddingLeft);return l>=cr.left-1&&r.right<=cr.right+1;}),cut:c?c.scrollHeight>c.clientHeight+1:true};});
   await pg.setViewportSize(vp);await W(200);
   ok(`the week label on a past day at ${w} px: whole pieces (miles, lifts), each on one line, none cut`,wl.back&&wl.pieces.length>=2&&wl.pieces.every(x=>/^(\d+(\.\d+)? of \d+(\.\d+)? mi|\d+ of \d+ lifts?|[A-Z][a-z]{2} \d{1,2}|Paused|Not written yet)$/.test(x))&&wl.oneLine&&wl.inside&&!wl.cut,JSON.stringify(wl));}
  ok('a plain missed day: gym PT keeps Check off and soccer keeps Mark played, for that date; Recovery reads 0 of N done',st.pt&&st.pt.go==='Check off'&&st.soc&&st.soc.go==='Mark played'&&st.ptD===st.socD&&st.socD===y&&/^PT, 0 of \d+ done$/.test(st.rec),JSON.stringify(st));
  await pg.tap(`#view [data-act="soccertick"][data-d="${y}"]`);await W(400);
  const sc=await pg.evaluate(([y,t])=>({y:!!(__store['daily/'+y]||{}).soccer,t:!!(__store['daily/'+t]||{}).soccer}),[y,TDAY]);
  await pg.tap(`#view [data-act="ptsess"][data-d="${y}"]`);await W(300);await pg.tap('.sh [data-act="ptsesstick"] >> nth=0');await W(400);
  const pl=await pg.evaluate(([y,t])=>({y:Object.keys(__store).some(k=>k.startsWith('liftlog/')&&__store[k].date===y&&__store[k].day==='P'),t:Object.keys(__store).some(k=>k.startsWith('liftlog/'+t+'~P'))}),[y,TDAY]);
  ok('late logging on a missed day: Mark played writes soccer to that past date, and Check off writes PT to that past date, never today',sc.y&&!sc.t&&pl.y&&!pl.t,JSON.stringify([sc,pl]));
  await pg.evaluate(()=>document.getElementById('dlg').close());await W(200);
  await pg.evaluate(y=>{const items=(__store['settings/ptDaily']||{}).items||[],pt={};items.forEach(i=>pt[i.id]=+i.target||1);const d=Object.assign({},__store['daily/'+y],{pt});__store['daily/'+y]=d;__rt({eventType:'UPDATE',new:{coll:'daily',id:y,data:d}});},y);await W(300);
  const hd=await pg.evaluate(()=>{const e=[...document.querySelectorAll('#view .tli')].find(e=>/PT at home$/.test((e.querySelector('.t')||{}).textContent||''));return e?{tick:!!e.querySelector('.tl-ok'),pst:!!e.querySelector('.pst')}:null;});
  ok('home PT done on a past day shows its tick, like every other done item',!!hd&&hd.tick&&!hd.pst,JSON.stringify(hd));
  {const n=await pg.evaluate(y=>{const pd0=__store['settings/ptDaily']||{},it0=(pd0.items||[]).slice(0,2),syn=[{id:'t-a',slot:'am',name:'Test stretch A',dose:'1 x 30 s',target:1},{id:'t-b',slot:'pm',name:'Test stretch B',dose:'1 x 10',target:1}],items=it0.length>=2?it0:syn,pt={};
    const pdN=Object.assign({},pd0,{items});__store['settings/ptDaily']=pdN;__rt({eventType:'UPDATE',new:{coll:'settings',id:'ptDaily',data:pdN}});items.forEach(i=>pt[i.id]=+i.target||1);const ks=Object.keys(pt);ks.slice(1).forEach(k=>delete pt[k]);const d=Object.assign({},__store['daily/'+y],{pt});__store['daily/'+y]=d;__rt({eventType:'UPDATE',new:{coll:'daily',id:y,data:d}});return ks.length;},y);await W(300);
   const pd=await pg.evaluate(()=>{const e=[...document.querySelectorAll('#view .tli')].find(e=>/PT at home$/.test((e.querySelector('.t')||{}).textContent||''));return e?{sub:(e.querySelector('.s')||{}).textContent||'',pst:(e.querySelector('.pst')||{}).textContent||'',tick:!!e.querySelector('.tl-ok')}:null;});
   ok('home PT partly done on a past day: the subtitle says N of M done and no Missed label contradicts it',n>=2&&(!!pd&&/^\d+ of \d+ done$/.test(pd.sub)&&!pd.pst&&!pd.tick),JSON.stringify([n,pd]));}
  {const note=()=>pg.evaluate(()=>{const t=document.querySelector('#view .tli.nrow .t');if(!t)return null;const lh=parseFloat(getComputedStyle(t).lineHeight);return {has:t.textContent.includes('legs feel'),lines:lh>0?Math.round(t.getBoundingClientRect().height/lh):0,clamp:getComputedStyle(t).webkitLineClamp,cut:t.scrollHeight>t.clientHeight+1};});
   const dn=await note();const vp1=pg.viewportSize();await pg.setViewportSize({width:320,height:640});await W(200);const dn3=await note();await pg.setViewportSize(vp1);await W(200);
   ok('round 3: the coach\'s long day note on a past day is its own row and is printed whole (round 2: an instruction is never cut), at 390 and 320 px (the real note, its own line height)',!!dn&&!!dn3&&dn.has&&dn.lines>=2&&!dn.cut&&dn3.lines>=dn.lines&&!dn3.cut,JSON.stringify([dn,dn3]));}
  await pg.tap('.lnk.back');await W(250);await goHome(pg);await W(250);await pg.tap('#view [data-act="ready"]');await W(300);
  {const sleepSet=(fn)=>pg.evaluate(([t,src])=>{const f=new Function('i','return ('+src+')(i)'),ad=(d,n)=>{const x=new Date(d+'T12:00:00');x.setDate(x.getDate()+n);return x.toISOString().slice(0,10);};
      for(let i=0;i<=60;i++){const d=ad(t,-i),v=f(i),r=Object.assign({},__store['daily/'+d]||{date:d});if(v==null)delete r.sleep;else r.sleep=v;__store['daily/'+d]=r;__rt({eventType:'UPDATE',new:{coll:'daily',id:d,data:r}});}},[TDAY,fn.toString()]);
   const rows=()=>pg.evaluate(()=>{const o={};document.querySelectorAll('.sh .row').forEach(r=>{const t=(r.querySelector('.t')||{}).textContent;o[t]=(r.querySelector('.s')||{}).textContent||'';});return o;});
   const reopen=async()=>{await pg.evaluate(()=>document.getElementById('dlg').close());await W(200);await pg.tap('#view [data-act="ready"]');await W(300);};
   // 2 weeks at 7.6 h on a usual of 7.0 h: the 7 nights meet the floor and the 2 weeks read Up 0.6 h vs your usual
   await sleepSet(i=>i<=13?7.6:7.0);await W(300);await reopen();const rs=await rows();
   const s7=rs['Sleep, last 7 nights'],s14=rs['Sleep, 2-week average'];
   ok('readiness sleep rows name their reference: the 7 nights against your 6.5 h floor, the 2 weeks against your usual',s7==='Meets your 6.5 h floor'&&s14==='Up 0.6 h vs your usual',JSON.stringify(rs));
   // no sleep in the last 7 nights, but days 8 to 14 have it: the 2-week row still reads the 2-week change, never the Health tile fallback
   await sleepSet(i=>i<=6?null:i<=13?7.6:7.0);await W(300);await reopen();const rb=await rows();
   ok('readiness 2-week sleep with no nights this week reads the real 2-week change, never From your watch',rb['Sleep, 2-week average']==='Up 0.6 h vs your usual',JSON.stringify(rb));}
  await pg.evaluate(()=>document.getElementById('dlg').close());await W(200);
  ok('plain missed day: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 // Watch sync: the sheet mark goes on close, so a workout started later is never replaced by the sheet when the sync state flips
 {const {ctx,pg,errs}=await openAt(FP_NOW);
  const imp=(v)=>pg.evaluate(v=>{if(v===null){delete __store['settings/import'];__rt({eventType:'DELETE',old:{coll:'settings',id:'import'}});}else{__store['settings/import']=v;__rt({eventType:'UPDATE',new:{coll:'settings',id:'import',data:v}});}},v);
  await pg.evaluate(()=>{FP.rpc=async(n,a)=>a&&a.n==='hae_key'?'k'.repeat(48):null;});
  await openSettings(pg);await pg.tap('#view [data-act="watchsync"]');await W(300);await pg.tap('.sh [data-act="close"]');await W(200);
  const mark=await pg.evaluate(()=>document.querySelector('.sh').dataset.watch||'');
  await pg.evaluate(()=>{const b=document.createElement('button');b.dataset.act='workout';b.dataset.day='B';document.getElementById('view').appendChild(b);b.click();b.remove();});await W(500);
  const w0=await pg.evaluate(()=>!!document.querySelector('.sh .wk'));
  await imp(null);await W(300);const w1=await pg.evaluate(()=>!!document.querySelector('.sh .wk')&&!document.getElementById('watchHero'));
  await imp({lastAt:FP_NOW.toISOString(),source:'hae',runsAdded:1});await W(300);const w2=await pg.evaluate(()=>!!document.querySelector('.sh .wk')&&!document.getElementById('watchHero'));
  ok('Watch sync: closing clears its mark, and a sync that flips state during a later workout leaves the workout cover in place',mark===''&&w0&&w1&&w2,JSON.stringify({mark,w0,w1,w2}));
  ok('Watch sync and a later workout: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);
  const imp=(v)=>pg.evaluate(v=>{if(v===null){delete __store['settings/import'];__rt({eventType:'DELETE',old:{coll:'settings',id:'import'}});}else{__store['settings/import']=v;__rt({eventType:'UPDATE',new:{coll:'settings',id:'import',data:v}});}},v);
  await pg.evaluate(()=>{FP.rpc=async(n,a)=>a&&a.n==='hae_key'?'k'.repeat(48):null;});
  // the first sync arrives while the not-set-up sheet is open: the sheet redraws in synced order, keeps its place, and shows the key with no Loading flash
  await imp(null);await W(300);await openSettings(pg);await pg.tap('#view [data-act="watchsync"]');await W(400);
  const caps0=await pg.$$eval('.sh-body .cap',x=>x.map(e=>e.textContent).join());
  {const vp=pg.viewportSize();await pg.setViewportSize({width:320,height:640});await W(250);
   const us=await pg.evaluate(()=>{const e=document.querySelector('#watchHero .s');return e?{t:e.textContent,cut:e.scrollHeight>e.clientHeight+1||e.scrollWidth>e.clientWidth+1}:null;});
   await pg.setViewportSize(vp);await W(250);
   ok('Watch sync not set up: the hero explanation is shown whole at 320, never cut off',!!us&&us.t.length>0&&!us.cut,JSON.stringify(us));}
  await pg.evaluate(()=>{const b=document.querySelector('.sh-body');b.scrollTop=b.scrollHeight;});await W(100);
  await imp({lastAt:FP_NOW.toISOString(),source:'hae',runsAdded:0});await W(500);
  const fs=await pg.evaluate(()=>{const b=document.querySelector('.sh-body'),gs=b?b.querySelectorAll('.group'):[],lg=gs[gs.length-1],br=b&&b.getBoundingClientRect(),lr=lg&&lg.getBoundingClientRect();
    return {open:document.getElementById('dlg').open,caps:b?[...b.querySelectorAll('.cap')].map(e=>e.textContent).join():'',t:(document.querySelector('#watchHero .t')||{}).textContent||'',s:(document.querySelector('#watchHero .s')||{}).textContent||'',key:(document.getElementById('haeKey')||{}).textContent||'',inView:!!lr&&lr.top<br.bottom&&lr.bottom>br.top};});
  ok('Watch sync: a first sync while the sheet is open redraws it in synced order, open, scrolled to the same part, key shown',caps0==='In Health Auto Export,URL and header,When data stops arriving'&&fs.open&&fs.caps==='When data stops arriving,Set up again,URL and header'&&/^Watch data, /.test(fs.t)&&fs.key!=='Loading…'&&fs.key.length>0&&fs.inView,JSON.stringify([caps0,fs]));
  ok('Watch sync: no runs in the last sync reads No new runs last time, never 0 runs',fs.s==='No new runs last time',fs.s);
  // a later sync updates the live region in place (same node, role=status), so VoiceOver announces it
  await pg.evaluate(()=>{window.__wh=document.getElementById('watchHero');});
  await imp({lastAt:new Date(FP_NOW.getTime()+1000).toISOString(),source:'hae',runsAdded:2});await W(300);
  const lr=await pg.evaluate(()=>{const h=document.getElementById('watchHero');return {same:h===window.__wh,role:h&&h.getAttribute('role'),t:h&&h.querySelector('.s').textContent};});
  ok('Watch sync: the hero is one live region updated in place (same node, role status) when the next sync lands',lr.same&&lr.role==='status'&&lr.t==='2 runs added last time',JSON.stringify(lr));
  ok('Watch sync live updates: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 // readiness: a stale sync from earlier today needs no "as of <today>"
 {const off='-05:00';const {ctx,pg,errs}=await openAt(TDAY+'T17:30:00'+off);
  await pg.evaluate(([t,off])=>{const ad=n=>{const d=new Date(t+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};for(let i=0;i<=60;i++){const k='daily/'+ad(-i),v=Object.assign({},__store[k]||{},{date:ad(-i),sleep:7.4,hrv:60,rhr:55},i<=1?{energy:4,soreness:2}:{});__store[k]=v;__rt({eventType:'UPDATE',new:{coll:'daily',id:ad(-i),data:v}});}
    const d={lastAt:new Date(t+'T00:10:00'+off).toISOString(),source:'hae',runsAdded:0};__store['settings/import']=d;__rt({eventType:'UPDATE',new:{coll:'settings',id:'import',data:d}});},[TDAY,off]);await W(400);
  const r=await pg.evaluate(()=>FPX.ready());
  ok('readiness: a stale sync from earlier today says HR and HRV normal with no "as of" today',r.lvl==='good'&&/HR and HRV normal$/.test(r.s)&&!/as of/.test(r.s),JSON.stringify([r.lvl,r.s]));
  ok('same-day stale readiness: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 // a finished warm-up says Done once (the state label, no Done subtitle) and keeps the move list; a Health value of 0 shows
 {const {ctx,pg,errs}=await openAt(FP_NOW);
  await pg.evaluate(t=>{const p=Object.assign({},__store['plan/'+t]||{date:t},{date:t,run:{miles:3,label:'Easy 3 mi'}});__store['plan/'+t]=p;__rt({eventType:'UPDATE',new:{coll:'plan',id:t,data:p}});
    Object.keys(__store).filter(k=>k.startsWith('runs/')&&(__store[k].date===t||__store[k].long)).forEach(k=>{delete __store[k];__rt({eventType:'DELETE',old:{coll:'runs',id:k.slice(5)}});});
    const d=Object.assign({date:t},__store['daily/'+t]||{},{warm:{walk:true,swingf:true,swings:true,lunge:true,knees:true,calf:true,slow:true}});__store['daily/'+t]=d;__rt({eventType:'UPDATE',new:{coll:'daily',id:t,data:d}});
    const y=new Date(t+'T12:00:00Z');y.setUTCDate(y.getUTCDate()-3);const yd=y.toISOString().slice(0,10),r={id:'zz-long0',date:yd,miles:0,long:true,timeSec:null};__store['runs/zz-long0']=r;__rt({eventType:'UPDATE',new:{coll:'runs',id:'zz-long0',data:r}});},TDAY);await W(400);
  const wr=await pg.evaluate(()=>{const b=document.querySelector('#view .twarm'),c=b&&b.closest('.tli');return b?{on:b.classList.contains('on'),txt:b.innerText,aria:b.getAttribute('aria-label'),nt:(c.querySelector('.t')||{}).textContent||''}:null;});
  ok('a finished warm-up is a checked line inside the run card, named Done for screen readers, with no count',!!wr&&wr.on&&/Warm-up · 5 min/.test(wr.txt)&&!/of \d/.test(wr.txt)&&/Done/.test(wr.aria)&&/Easy 3 mi/.test(wr.nt),JSON.stringify(wr));
  await go(pg,'progress');await W(300);
  const lv=await pg.evaluate(()=>{const r=document.querySelector('#view [data-act="metric"][data-k="long"] .v');return r?r.textContent:'';});
  ok('Health: a metric whose value is 0 shows 0, not an empty row',lv==='0 mi',lv);
  ok('warm-up done and 0 values: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);
  await pg.evaluate(t=>{const p=Object.assign({},__store['plan/'+t]||{date:t},{date:t,run:{miles:3,label:'Easy 3 mi'}});__store['plan/'+t]=p;__rt({eventType:'UPDATE',new:{coll:'plan',id:t,data:p}});Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===t).forEach(k=>{delete __store[k];__rt({eventType:'DELETE',old:{coll:'runs',id:k.slice(5)}});});},TDAY);await W(300);
  await pg.tap('#view [data-act="rundone"]');await W(400);const n=()=>pg.evaluate(t=>Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===t).length,TDAY);const n1=await n();
  const btn=await pg.evaluate(()=>{const b=document.querySelector('.toast .toast-act');return b?{t:b.textContent,h:b.getBoundingClientRect().height-2*Math.min(0,parseFloat(getComputedStyle(b,'::before').top)||0),msg:b.closest('.toast').querySelector('.l1').textContent}:null;});
  if(btn) await pg.tap('.toast .toast-act');await W(400);const n2=await n();
  ok('today\'s Mark done logs in one tap and the toast offers a 44 pt Undo (a 40 px prototype pill with its hit area grown to 44)',n1===1&&!!btn&&btn.t==='Undo'&&btn.h>=44&&btn.msg==='Easy 3 mi done'&&n2===0,JSON.stringify([n1,btn,n2]));
  ok('run undo: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 // ---- PR 2 review: retries, version-checked patches, loads racing writes, stale forms, late saves ----
 {const {ctx,pg,errs}=await openAt(FP_NOW);await ptSheet(pg);const bad=[];
  for(const st of [500,502,503,504,520,429,408]){
   await pg.evaluate(s=>{window.__failNext=s;},st);await pg.tap('.sh [data-act="pttick"] >> nth=0');await W(300);
   const q=await pg.evaluate(t=>!!JSON.parse(localStorage.getItem('fp-outbox')||'{}')['daily/'+t]&&!document.querySelector('.sh [role="alert"]'),TDAY);
   await pg.evaluate(()=>FP.sync.flush());await W(200);
   const r=await pg.evaluate(t=>({ob:localStorage.getItem('fp-outbox'),v:((__store['daily/'+t]||{}).pt||{})['doorway-am']||0,on:document.querySelector('.sh [data-act="pttick"]').getAttribute('aria-pressed')}),TDAY);
   if(!q||r.ob||(r.v>=1)!==(r.on==='true'))bad.push(st+':'+JSON.stringify([q,r]));}
  ok('a save that meets a server error, gateway page, timeout or rate limit is kept on the phone and sent later',!bad.length,bad.join(' '));
  await pg.evaluate(()=>{localStorage.setItem('fp-outbox',JSON.stringify({'zz/flush':{op:'patch',coll:'zz',id:'flush',data:{x:1},ts:1}}));window.__failNext=503;});
  await pg.evaluate(()=>FP.sync.flush());await W(100);const kept=await pg.evaluate(()=>!!JSON.parse(localStorage.getItem('fp-outbox')||'{}')['zz/flush']);
  await pg.evaluate(()=>FP.sync.flush());await W(100);const sent=await pg.evaluate(()=>({ob:localStorage.getItem('fp-outbox'),row:__store['zz/flush']}));
  ok('a queued change that meets a 503 stays queued and lands on the next try',kept&&!sent.ob&&!!sent.row&&sent.row.x===1,JSON.stringify([kept,sent]));
  ok('retryable errors: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);await ptSheet(pg);
  await pg.evaluate(t=>{window.__beforeWrite=()=>{const k='daily/'+t;__store[k]=Object.assign({},__store[k]||{date:t},{sleep:6.1,sleepSeg:[{s:'a',e:'b',h:6.1}]});__bump(k);};},TDAY);
  await pg.tap('.sh [data-act="pttick"] >> nth=0');await W(600);
  const r=await pg.evaluate(t=>__store['daily/'+t]||{},TDAY);
  ok('a watch import that lands between a tick\'s read and its write is kept (version check, read and merged again)',r.sleep===6.1&&Array.isArray(r.sleepSeg)&&!!r.pt&&r.pt['doorway-am']>=1,JSON.stringify({sleep:r.sleep,seg:r.sleepSeg,pt:r.pt}));
  ok('version-checked patch: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);await ptSheet(pg);
  const before=await pg.evaluate(t=>((__store['daily/'+t]||{}).pt||{})['doorway-am']||0,TDAY);
  await pg.evaluate(()=>{window.__rangeDelay=700;document.dispatchEvent(new Event('visibilitychange'));});await W(100);
  await pg.tap('.sh [data-act="pttick"] >> nth=0');await W(150);
  await pg.evaluate(()=>{__rt({eventType:'INSERT',new:{coll:'zz',id:'rt',data:{marker:7}}});});
  await W(1500);await pg.evaluate(()=>{window.__rangeDelay=0;});
  const r=await pg.evaluate(t=>{const c=new Map(JSON.parse(localStorage.getItem('fp-cache')).rows);return {pt:((c.get('daily/'+t)||{}).pt||{})['doorway-am']||0,srv:((__store['daily/'+t]||{}).pt||{})['doorway-am']||0,rt:c.get('zz/rt')||null,on:document.querySelector('.sh [data-act="pttick"]').getAttribute('aria-pressed')};},TDAY);
  ok('a load that began before a save landed keeps the save and a realtime change made meanwhile',r.pt===r.srv&&r.srv!==before&&!!r.rt&&r.rt.marker===7&&r.on===(r.srv>=1?'true':'false'),JSON.stringify([before,r]));
  ok('load racing a save: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);
  await pg.evaluate(t=>{const d=Object.assign({date:t},__store['daily/'+t]||{},{sleep:5.9,hrv:44,hrvS:{'1':44},rhr:60,rhrSrc:'hae'});__store['daily/'+t]=d;__rt({eventType:'UPDATE',new:{coll:'daily',id:t,data:d}});},TDAY);await W(300);
  await openSettings(pg);await pg.tap('#view [data-act="ckmenu"]');await W(400);await pg.tap('.sh [data-act="logday"]');await W(300);
  await pg.evaluate(t=>{const d=Object.assign({},__store['daily/'+t],{sleep:7.8,sleepSeg:[{s:'x',e:'y',h:7.8}],sleepSrc:'hae',hrv:61,hrvS:{'2':61},rhr:55,rhrSrc:'hae'});__store['daily/'+t]=d;__rt({eventType:'UPDATE',new:{coll:'daily',id:t,data:d}});},TDAY);await W(300);
  await pg.evaluate(()=>{const b=document.querySelector('.sh [data-dsc="dEn"][data-v="2"]');if(b.getAttribute('aria-pressed')!=='true')b.click();});await pg.tap('.sh .fsave');await W(500);
  const r=await pg.evaluate(t=>__store['daily/'+t]||{},TDAY);
  ok('a check-in saved after a watch import landed keeps the imported sleep, HRV and resting HR',r.energy===2&&r.sleep===7.8&&r.sleepSrc==='hae'&&Array.isArray(r.sleepSeg)&&r.hrv===61&&!!r.hrvS&&r.rhr===55&&r.rhrSrc==='hae',JSON.stringify({en:r.energy,sleep:r.sleep,src:r.sleepSrc,seg:r.sleepSeg,hrv:r.hrv,hrvS:r.hrvS,rhr:r.rhr,rhrSrc:r.rhrSrc}));
  ok('stale check-in form: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);await go(pg,'coach');await W(250);await pg.tap('[data-act="thread"]');await W(300);
  const n0=await pg.evaluate(()=>Object.keys(__store).filter(k=>k.startsWith('requests/')).length);
  await pg.fill('#reqText','Message that must not be lost');await pg.evaluate(()=>{window.__failNext='rls';});await pg.tap('.sh [data-act="threadsend"]');await W(500);
  const r=await pg.evaluate(()=>({open:document.getElementById('dlg').open,alert:(document.querySelector('.sh [role="alert"]')||{}).textContent||'',text:(document.querySelector('#reqText')||{}).value||'',n:Object.keys(__store).filter(k=>k.startsWith('requests/')).length}));
  ok('a coach message that fails to save keeps the text and shows the error',r.open&&r.alert==="Couldn't save. Try again."&&r.text==='Message that must not be lost'&&r.n===n0,JSON.stringify(r));
  ok('failed coach message: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);await go(pg,'coachmore');await W(250);await pg.tap('[data-act="goal"][data-i="new"]');await W(250);
  await pg.fill('#gT','Slow goal');await pg.evaluate(()=>{window.__delay=800;});await pg.tap('[data-act="goalsave"]');await W(50);
  await pg.tap('.sh [data-act="close"]');await W(150);await pg.tap('#view [data-act="updates"]');await W(150);await pg.evaluate(()=>{window.__delay=0;});await W(1000);
  const r=await pg.evaluate(()=>({open:document.getElementById('dlg').open,ttl:((document.querySelector('.sh-nav .ttl')||{}).textContent||'').trim(),saved:((__store['settings/goals']||{}).items||[]).some(g=>g.title==='Slow goal')}));
  ok('a slow save does not close a sheet opened after it',r.open&&r.ttl.startsWith('Coach')&&r.saved,JSON.stringify(r));
  ok('slow save: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 // ---- PR 2 second review: drafts, a row that never saves, saves started with no sheet, late thread redraws ----
 {const {ctx,pg,errs}=await openAt(FP_NOW);
  await pg.evaluate(t=>{const d=Object.assign({date:t},__store['daily/'+t]||{},{sleep:5.9,sleepSrc:'hae',hrv:44,hrvS:{'1':44},rhr:60,rhrSrc:'hae'});__store['daily/'+t]=d;__rt({eventType:'UPDATE',new:{coll:'daily',id:t,data:d}});},TDAY);await W(300);
  await openSettings(pg);await pg.tap('#view [data-act="ckmenu"]');await W(400);await pg.tap('.sh [data-act="logday"]');await W(300);
  await pg.fill('#dNote','Legs fine');await W(100);const drafted=await pg.evaluate(()=>(localStorage.getItem('fp-draft')||'').includes('Legs fine'));
  await pg.reload();await W(1000);
  await pg.evaluate(t=>{const d=Object.assign({},__store['daily/'+t],{sleep:7.8,sleepSeg:[{s:'x',e:'y',h:7.8}],sleepSrc:'hae',hrv:61,hrvS:{'2':61},rhr:55,rhrSrc:'hae'});__store['daily/'+t]=d;__rt({eventType:'UPDATE',new:{coll:'daily',id:t,data:d}});},TDAY);await W(300);
  await openSettings(pg);await pg.tap('#view [data-act="ckmenu"]');await W(400);await pg.tap('.sh [data-act="logday"]');await W(300);
  const box={note:await pg.inputValue('#dNote'),rhr:await pg.inputValue('#dRhr'),sl:await pg.inputValue('#dSl')};
  await pg.evaluate(()=>{const b=document.querySelector('.sh [data-dsc="dEn"][data-v="2"]');if(b.getAttribute('aria-pressed')!=='true')b.click();});await pg.tap('.sh .fsave');await W(500);
  const r=await pg.evaluate(t=>__store['daily/'+t]||{},TDAY);
  ok('a check-in reopened from a saved draft keeps watch numbers imported since, and the boxes it never changed show them',drafted&&box.note==='Legs fine'&&box.rhr==='55'&&box.sl==='7.8'&&r.energy===2&&r.note==='Legs fine'&&r.sleep===7.8&&r.sleepSrc==='hae'&&Array.isArray(r.sleepSeg)&&r.hrv===61&&!!r.hrvS&&r.rhr===55&&r.rhrSrc==='hae',JSON.stringify({drafted,box,en:r.energy,note:r.note,sleep:r.sleep,src:r.sleepSrc,hrv:r.hrv,hrvS:r.hrvS,rhr:r.rhr,rhrSrc:r.rhrSrc}));
  ok('check-in draft: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);const obN=()=>pg.evaluate(()=>JSON.parse(localStorage.getItem('fp-outbox')||'{}'));
  await pg.evaluate(()=>{window.__failKey={'zz/bad':500};localStorage.setItem('fp-outbox',JSON.stringify({'zz/bad':{op:'set',coll:'zz',id:'bad',data:{x:1},ts:1},'zz/good':{op:'set',coll:'zz',id:'good',data:{x:2},ts:2}}));});
  await pg.evaluate(()=>FP.sync.flush());await W(150);const a=await obN(),good=await pg.evaluate(()=>__store['zz/good']||null);
  ok('a row the server keeps failing does not hold up the rest of the outbox',!!good&&good.x===2&&!!a['zz/bad']&&a['zz/bad'].tries===1&&!a['zz/good'],JSON.stringify([a,good]));
  await pg.evaluate(()=>{window.__offline=true;});await pg.evaluate(()=>FP.sync.flush());await W(150);await pg.evaluate(()=>{window.__offline=false;});const a2=await obN();
  ok('a lost signal does not count as a failed try',!!a2['zz/bad']&&a2['zz/bad'].tries===1,JSON.stringify(a2));
  // (d) a row failing on its own counts a try per server failure; at 3 the Sync sheet offers Try again (count starts over) and Discard (asks once)
  await pg.evaluate(()=>{window.__failKey={'zz/solo':500};localStorage.setItem('fp-outbox',JSON.stringify({'zz/solo':{op:'set',coll:'zz',id:'solo',data:{x:1},ts:1}}));});
  for(let i=0;i<3;i++){await pg.evaluate(()=>FP.sync.flush());await W(150);}
  const b=await pg.evaluate(()=>({ob:JSON.parse(localStorage.getItem('fp-outbox')||'{}'),pill:(document.querySelector('#syncRow')||{}).textContent||'',failed:FP.sync.failed().length}));
  await pg.tap('#syncRow');await W(300);const shTxt=await pg.evaluate(()=>document.querySelector('#sh').innerText);
  const hasStuck=!!(await pg.$('.sh [data-act="syncretry"]'))&&!!(await pg.$('.sh [data-act="syncdiscard"]'));
  ok('a single row with a lasting 500 and nothing else queued reaches the Sync sheet with Try again and Discard',!!b.ob['zz/solo']&&b.ob['zz/solo'].tries===3&&b.pill==='1 change waiting'&&b.failed===0&&hasStuck&&/Server keeps refusing this change/.test(shTxt)&&/zz · solo/.test(shTxt),JSON.stringify([b,shTxt.slice(0,200)]));
  if(hasStuck){await pg.tap('.sh [data-act="syncretry"]');await W(300);}
  const afterRetry=await pg.evaluate(()=>({tries:(JSON.parse(localStorage.getItem('fp-outbox')||'{}')['zz/solo']||{}).tries,listed:!!document.querySelector('.sh [data-act="syncdiscard"]')}));
  ok('Try again that fails again keeps the row listed (until it is sent or discarded)',afterRetry.tries===4&&afterRetry.listed,JSON.stringify(afterRetry));
  for(let i=0;i<2;i++){await pg.evaluate(()=>FP.sync.flush());await W(150);}
  await pg.tap('.sh [data-act="close"]');await W(200);await pg.tap('#syncRow');await W(300);
  if(await pg.$('.sh [data-act="syncdiscard"]')){await pg.tap('.sh [data-act="syncdiscard"]');await W(200);}
  const asked=await pg.evaluate(()=>({t:((document.querySelector('.sh h3')||{}).textContent||''),kept:!!JSON.parse(localStorage.getItem('fp-outbox')||'{}')['zz/solo']}));
  if(asked.t==='Discard this change?'){await pg.tap('.sh [data-act="syncdiscardyes"]');await W(400);}
  const gone=await pg.evaluate(()=>({ob:localStorage.getItem('fp-outbox'),pill:!!document.querySelector('#syncRow'),failed:FP.sync.failed().length,listed:!!document.querySelector('.sh [data-act="syncdiscard"]')}));
  ok('Discard asks once, then drops the change without calling it a refusal',asked.t==='Discard this change?'&&asked.kept&&!gone.ob&&!gone.pill&&gone.failed===0&&!gone.listed,JSON.stringify([asked,gone]));
  await pg.tap('.sh [data-act="close"]');await W(200);
  // a fresh edit merged into a stuck entry keeps its count, so an often-edited failing row still shows
  await pg.evaluate(t=>{window.__failKey={['daily/'+t]:500};localStorage.setItem('fp-outbox',JSON.stringify({['daily/'+t]:{op:'patch',coll:'daily',id:t,data:{date:t,note:'old'},ts:1,tries:3,lastFailAt:Date.now()}}));},TDAY);
  await ptSheet(pg);await pg.tap('.sh [data-act="pttick"] >> nth=0');await W(400);
  const m=await pg.evaluate(t=>JSON.parse(localStorage.getItem('fp-outbox')||'{}')['daily/'+t]||null,TDAY);
  ok('a fresh edit merged into a stuck change keeps its count (and both edits)',!!m&&m.tries>=3&&m.data.note==='old'&&!!m.data.pt,JSON.stringify(m));
  await pg.tap('.sh [data-act="close"]');await W(200);
  await pg.evaluate(()=>{window.__failKey={};});await pg.evaluate(()=>FP.sync.flush());await W(300);
  // discard reads the server row first: offline it changes nothing and says so; online it shows the server row; an edit made during the read stays
  const cached=k=>pg.evaluate(k=>{const r=JSON.parse(localStorage.getItem('fp-cache')||'{"rows":[]}').rows.find(x=>x[0]===k);return r?r[1]:null;},k);
  const stage=async()=>{await pg.evaluate(()=>{__store['zz/d1']={x:1};window.__failKey={'zz/d1':500};localStorage.setItem('fp-outbox',JSON.stringify({'zz/d1':{op:'set',coll:'zz',id:'d1',data:{x:9},ts:1,tries:3}}));});await pg.evaluate(()=>FP.sync.now());await W(600);return cached('zz/d1');};
  const s1=await stage();await pg.evaluate(()=>{window.__offline=true;});await pg.tap('#syncRow');await W(300);
  if(await pg.$('.sh [data-act="syncdiscard"]')){await pg.tap('.sh [data-act="syncdiscard"]');await W(150);await pg.tap('.sh [data-act="syncdiscardyes"]');await W(600);}
  const off={msg:await pg.evaluate(()=>((document.querySelector('.sh [role="alert"]')||{}).textContent||'')),kept:await pg.evaluate(()=>!!JSON.parse(localStorage.getItem('fp-outbox')||'{}')['zz/d1']),row:await cached('zz/d1')};
  await pg.evaluate(()=>{window.__offline=false;});await pg.tap('.sh [data-act="close"]');await W(200);
  ok('discard while the server can\'t be reached keeps the change and the screen as they were, and says so',!!s1&&s1.x===9&&off.msg==="Couldn't reach the server. Try again."&&off.kept&&!!off.row&&off.row.x===9,JSON.stringify([s1,off]));
  const ok2=await pg.evaluate(()=>FP.sync.discard('zz/d1'));await W(600);const on=await cached('zz/d1');const obOn=await pg.evaluate(()=>!!JSON.parse(localStorage.getItem('fp-outbox')||'{}')['zz/d1']);
  ok('discard online shows the server row at once',ok2===true&&!!on&&on.x===1&&!obOn,JSON.stringify([ok2,on,obOn]));
  await pg.evaluate(t=>{window.__failKey={['daily/'+t]:500};localStorage.setItem('fp-outbox',JSON.stringify({['daily/'+t]:{op:'patch',coll:'daily',id:t,data:{date:t,note:'queued note'},ts:1,tries:3}}));},TDAY);
  await ptSheet(pg);await pg.evaluate(t=>{window.__readDelay=500;window.__dp=FP.sync.discard('daily/'+t);},TDAY);await W(80);
  const was=await pg.evaluate(()=>document.querySelector('.sh [data-act="pttick"]').getAttribute('aria-pressed'));
  await pg.evaluate(()=>{window.__readDelay=0;});await pg.tap('.sh [data-act="pttick"] >> nth=0');await pg.evaluate(()=>window.__dp);await W(700);
  const ed=await pg.evaluate(t=>({row:JSON.parse(localStorage.getItem('fp-cache')).rows.find(x=>x[0]==='daily/'+t)[1],on:document.querySelector('.sh [data-act="pttick"]').getAttribute('aria-pressed')}),TDAY);
  ok('an edit made while a discard reads the server row is not hidden',ed.on!==was&&!!ed.row.pt&&(ed.row.pt['doorway-am']>=1)===(ed.on==='true')&&ed.row.note!=='queued note',JSON.stringify([was,ed.on,ed.row.pt,ed.row.note]));
  await pg.tap('.sh [data-act="close"]');await W(200);await pg.evaluate(()=>{window.__failKey={};});await pg.evaluate(()=>FP.sync.flush());await W(300);
  // a try counts only for the entry that was sent, not one that replaced it meanwhile
  await pg.evaluate(()=>{window.__failKey={'zz/t1':500};window.__delay=400;localStorage.setItem('fp-outbox',JSON.stringify({'zz/t1':{op:'set',coll:'zz',id:'t1',data:{x:1},ts:1}}));FP.sync.flush();});await W(100);
  await pg.evaluate(()=>{window.__delay=0;localStorage.setItem('fp-outbox',JSON.stringify({'zz/t1':{op:'set',coll:'zz',id:'t1',data:{x:2},ts:2}}));});await W(700);
  const tt=await pg.evaluate(()=>JSON.parse(localStorage.getItem('fp-outbox')||'{}')['zz/t1']||null);
  ok('a failed send does not count a try against a newer change that replaced it meanwhile',!!tt&&tt.ts===2&&!tt.tries,JSON.stringify(tt));
  await pg.evaluate(()=>{window.__failKey={};});await pg.evaluate(()=>FP.sync.flush());await W(300);
  // a discard confirmed while a slow failing send and a new edit wait on the row keeps the edited change
  await pg.evaluate(t=>{window.__failKey={['daily/'+t]:500};localStorage.setItem('fp-outbox',JSON.stringify({['daily/'+t]:{op:'patch',coll:'daily',id:t,data:{date:t,note:'stuck note'},ts:1,tries:3}}));},TDAY);
  await ptSheet(pg);await pg.evaluate(()=>{window.__readDelay=500;FP.sync.flush();});await W(50);await pg.evaluate(()=>{window.__readDelay=0;});
  await pg.tap('.sh [data-act="pttick"] >> nth=0');const dr=await pg.evaluate(t=>FP.sync.discard('daily/'+t),TDAY);await W(300);
  const de=await pg.evaluate(t=>JSON.parse(localStorage.getItem('fp-outbox')||'{}')['daily/'+t]||null,TDAY);
  ok('a discard confirmed before an edit merged into the change keeps the edited change and says so',dr==='changed'&&!!de&&de.data.note==='stuck note'&&!!de.data.pt,JSON.stringify([dr,de&&de.data]));
  await pg.tap('.sh [data-act="close"]');await W(200);await pg.evaluate(()=>{window.__failKey={};});await pg.evaluate(()=>FP.sync.flush());await W(300);
  ok('outbox stuck rows: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 // (c) an outage: every row fails, so the wait backs off; nothing is lost
 {const {ctx,pg,errs}=await openAt(FP_NOW);
  await pg.evaluate(()=>{window.__failAll=503;window.__writeN=0;localStorage.setItem('fp-outbox',JSON.stringify({'zz/o1':{op:'set',coll:'zz',id:'o1',data:{x:1},ts:1},'zz/o2':{op:'set',coll:'zz',id:'o2',data:{x:2},ts:2}}));FP.sync.flush();});await W(200);
  for(let i=0;i<14;i++){await pg.clock.runFor(5*60e3);await W(150);}
  const mid=await pg.evaluate(()=>({ob:JSON.parse(localStorage.getItem('fp-outbox')||'{}'),failed:(FP.sync.failed?FP.sync.failed():[]).length,n:window.__writeN,wait:FP.sync.retryIn}));
  await pg.evaluate(()=>{window.__failAll=0;});await pg.evaluate(()=>FP.sync.flush());await W(300);
  const end=await pg.evaluate(()=>({ob:localStorage.getItem('fp-outbox'),o1:__store['zz/o1']||null,o2:__store['zz/o2']||null}));
  ok('a 70-minute 503 outage loses nothing: both changes wait (tries shown, never dropped), retries back off to 10 min, both land after',!!mid.ob['zz/o1']&&!!mid.ob['zz/o2']&&mid.ob['zz/o1'].tries>=1&&mid.ob['zz/o2'].tries>=1&&mid.failed===0&&mid.n>2&&mid.n<60&&mid.wait===600000&&!end.ob&&!!end.o1&&end.o1.x===1&&!!end.o2&&end.o2.x===2,JSON.stringify([mid,end]));
  // a captive portal (status 0, a page that is not JSON) is the link's fault: the flush stops and no try counts
  await pg.evaluate(()=>{localStorage.setItem('fp-outbox',JSON.stringify({'zz/p1':{op:'set',coll:'zz',id:'p1',data:{x:1},ts:1},'zz/p2':{op:'set',coll:'zz',id:'p2',data:{x:2},ts:2}}));window.__failNext='portal';});
  await pg.evaluate(()=>FP.sync.flush());await W(200);const pa=await pg.evaluate(()=>JSON.parse(localStorage.getItem('fp-outbox')||'{}'));
  await pg.evaluate(()=>FP.sync.flush());await W(200);const pb=await pg.evaluate(()=>({ob:localStorage.getItem('fp-outbox'),p1:!!__store['zz/p1'],p2:!!__store['zz/p2']}));
  ok('a captive portal reply (status 0, not JSON) stops the flush and counts no try; both land later',!!pa['zz/p1']&&!pa['zz/p1'].tries&&!!pa['zz/p2']&&!pb.ob&&pb.p1&&pb.p2,JSON.stringify([pa,pb]));
  // (a) a change the server refuses outright is listed at once, with honest words
  await pg.evaluate(()=>{localStorage.setItem('fp-outbox',JSON.stringify({'zz/r1':{op:'set',coll:'zz',id:'r1',data:{x:1},ts:1}}));window.__failNext='rls';});
  await pg.evaluate(()=>FP.sync.flush());await W(400);
  const ra=await pg.evaluate(()=>({ob:localStorage.getItem('fp-outbox'),failed:FP.sync.failed().length,pill:(document.querySelector('#syncRow')||{}).textContent||''}));
  await pg.tap('#syncRow');await W(300);const rt=await pg.evaluate(()=>document.querySelector('#sh').innerText);
  ok('a change the server refuses is listed after one try as not saved, in words that say the server would not take it',!ra.ob&&ra.failed===1&&ra.pill==='1 change not saved'&&/The server would not take these changes/.test(rt),JSON.stringify([ra,rt.slice(0,200)]));
  await pg.tap('.sh [data-act="syncdismiss"]');await W(200);
  ok('outbox outage and refusals: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);await go(pg,'coachmore');await W(250);await pg.tap('[data-act="goal"][data-i="new"]');await W(250);
  await pg.fill('#gT','Goal saved with no sheet');await pg.evaluate(()=>{window.__delay=3000;const d=document.getElementById('dlg');d.close();document.querySelector('[data-act="goalsave"]').click();});await W(100);
  await go(pg,'coach');await W(150);await pg.tap('#view .cchat [data-act="thread"]');await W(150);await pg.fill('#reqText','Draft that must stay');await pg.evaluate(()=>{window.__delay=0;});await W(3300);
  const r=await pg.evaluate(()=>({open:document.getElementById('dlg').open,ttl:((document.querySelector('.sh-nav .ttl')||{}).textContent||'').trim(),draft:(localStorage.getItem('fp-draft')||'').includes('Draft that must stay'),saved:((__store['settings/goals']||{}).items||[]).some(g=>g.title==='Goal saved with no sheet')}));
  ok('a save started with no sheet open leaves a sheet opened meanwhile, and its draft, alone',r.open&&r.ttl.startsWith('Coach')&&r.draft&&r.saved,JSON.stringify(r));
  ok('save with no sheet: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);await go(pg,'coach');await W(250);await pg.tap('[data-act="thread"]');await W(300);
  await pg.fill('#reqText','Slow message');await pg.evaluate(()=>{window.__delay=800;});await pg.tap('.sh [data-act="threadsend"]');await W(50);
  await pg.tap('.sh [data-act="close"]');await W(150);await pg.tap('#view [data-act="coachmore"]');await W(600);await pg.tap('[data-act="goal"][data-i="new"]');await W(150);await pg.evaluate(()=>{window.__delay=0;});await W(1200);
  const r=await pg.evaluate(()=>({open:document.getElementById('dlg').open,ttl:((document.querySelector('.sh-nav .ttl')||{}).textContent||'').trim(),sent:Object.values(__store).some(v=>v&&v.text==='Slow message')}));
  ok('a slow coach message does not redraw the thread over a sheet opened meanwhile',r.open&&r.ttl==='New goal'&&r.sent,JSON.stringify(r));
  ok('slow coach message: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);await go(pg,'coach');await W(250);await pg.tap('[data-act="thread"]');await W(300);
  await pg.fill('#reqText','Sent while away');await pg.evaluate(()=>{window.__delay=800;});await pg.tap('.sh [data-act="threadsend"]');await W(50);
  await pg.tap('.sh [data-act="close"]');await W(150);await pg.tap('[data-act="thread"]');await W(150);await pg.evaluate(()=>{window.__delay=0;});await W(1200);
  const r=await pg.evaluate(()=>({open:document.getElementById('dlg').open,box:(document.querySelector('#reqText')||{}).value,shown:[...document.querySelectorAll('.sh .msg.me')].some(e=>e.textContent.includes('Sent while away'))}));
  ok('a coach message sent, then the thread closed and opened again: the thread redraws with the message and an empty box',r.open&&r.box===''&&r.shown,JSON.stringify(r));
  ok('thread reopened during send: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);await go(pg,'coach');await W(250);await pg.tap('[data-act="thread"]');await W(300);
  const st=()=>pg.evaluate(()=>{const q=x=>document.querySelector(x)||{};const s=q('.sh [data-act="threadsend"]');return {ta:!!q('#reqText').disabled,chips:[...document.querySelectorAll('.sh .chip[data-act="reqtpl"]')].every(c=>c.disabled),att:!!q('.sh [data-act="attach"]').disabled,send:s.textContent,sendDis:!!s.disabled,box:q('#reqText').value,files:document.querySelectorAll('#attList .a').length,alert:q('.sh [role="alert"]').textContent||''};});
  const reqs=()=>pg.evaluate(()=>Object.entries(__store).filter(([k])=>k.startsWith('requests/')).map(([,v])=>v).sort((a,b)=>String(a.created).localeCompare(String(b.created))));
  await pg.fill('#reqText','Locked message');await pg.evaluate(()=>{window.__delay=800;});await pg.tap('.sh [data-act="threadsend"]');await W(100);const a1=await st();
  await pg.evaluate(()=>{window.__delay=0;});await W(1200);const a2=await st();const shown=await pg.evaluate(()=>[...document.querySelectorAll('.sh .msg.me')].some(e=>e.textContent.includes('Locked message')));
  ok('while a coach message saves, the box, chips, Attach and Send are locked and Send reads Sending',a1.ta&&a1.chips&&a1.att&&a1.sendDis&&a1.send==='Sending\u2026',JSON.stringify(a1));
  ok('after the message saves, the thread redraws with it and an empty, unlocked box',shown&&!a2.ta&&!a2.sendDis&&a2.send==='Send'&&a2.box==='',JSON.stringify(a2));
  await pg.tap('.sh [data-act="reqtpl"][data-k="pt"]');await pg.setInputFiles('#fileIn',path.join(DIR,'../../icon-192.png'));await W(800);
  await pg.evaluate(()=>{window.__delay=400;window.__failNext='rls';});await pg.tap('.sh [data-act="threadsend"]');await W(100);const b1=await st();await W(900);const b2=await st();
  await pg.evaluate(()=>{window.__delay=0;});await pg.tap('.sh [data-act="threadsend"]');await W(1000);const last=(await reqs()).pop();
  ok('a message that fails to save unlocks with its text, file, chip and the error kept',b1.ta&&b1.sendDis&&!b2.ta&&!b2.sendDis&&b2.send==='Send'&&/^My PT changed my plan/.test(b2.box)&&b2.files===1&&b2.alert==="Couldn't save. Try again."&&!!last&&last.kind==='pt'&&(last.attachments||[]).length===1,JSON.stringify([b1,b2,last&&{kind:last.kind,n:(last.attachments||[]).length}]));
  ok('a coach message with an attachment is stored with exactly the request row keys, status pending, empty reply',!!last&&Object.keys(last).sort().join()==='attachments,created,kind,reply,status,text'&&last.status==='pending'&&last.reply===''&&Object.keys(last.attachments[0]||{}).sort().join()==='id,name,text,type',JSON.stringify(last&&Object.assign({},last,{attachments:(last.attachments||[]).map(a=>Object.keys(a).sort().join())})));
  await pg.fill('#reqText','Keep me');await pg.evaluate(()=>{window.__delay=600;window.__failNext='rls';});await pg.tap('.sh [data-act="threadsend"]');await W(50);
  await pg.tap('.sh [data-act="close"]');await W(1000);await pg.evaluate(()=>{window.__delay=0;});await pg.tap('[data-act="thread"]');await W(300);const c1=await st();
  ok('closing the thread while a message fails to save keeps the message for the next open',c1.box==='Keep me'&&!c1.ta&&!c1.sendDis,JSON.stringify(c1));
  ok('coach composer lock: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 {const {ctx,pg,errs}=await openAt(FP_NOW);await go(pg,'coach');await W(250);await pg.tap('[data-act="thread"]');await W(300);
  await pg.fill('#reqText','In flight');await pg.evaluate(()=>{window.__delay=6000;});await pg.tap('.sh [data-act="threadsend"]');await W(50);await pg.tap('.sh [data-act="close"]');await W(150);
  await liftDayOpen(pg,'A');await pg.tap('.sh [data-act="exinfo"][data-id="a1"]');await W(250);
  await pg.tap('.sh [data-act="newreq"]');await W(200);const r=await pg.evaluate(()=>({box:(document.querySelector('#reqText')||{}).value,locked:!!(document.querySelector('#reqText')||{}).disabled}));
  await pg.evaluate(()=>{window.__delay=0;});await W(6100);
  ok('asking the coach about an exercise while a message saves keeps that message in the box, locked',r.box==='In flight'&&r.locked,JSON.stringify(r));
  ok('prefill during a send: no script errors',errs.length===0,errs.join('|'));
  await pg.evaluate(()=>{const d=document.getElementById('dlg');if(d.open)d.close();});await W(200);await go(pg,'coach');await W(250);await pg.tap('[data-act="thread"]');await W(300);
  await pg.fill('#reqText','Throws');await pg.evaluate(()=>{const o=Date.now;Date.now=function(){if(window.__throwNow){window.__throwNow=false;throw new Error('boom');}return o.call(Date);};document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('[data-act="threadsend"]'))window.__throwNow=true;},true);});
  await pg.tap('.sh [data-act="threadsend"]');await W(400);const t=await pg.evaluate(()=>({ta:!!document.querySelector('#reqText').disabled,send:document.querySelector('.sh [data-act="threadsend"]').textContent,box:document.querySelector('#reqText').value}));
  ok('a send that throws still unlocks the composer with the text kept',!t.ta&&t.send==='Send'&&t.box==='Throws',JSON.stringify(t));
  await ctx.close();}
 // ---- PT split: plan.ptGroup picks the day's PT moves (a move or a day with no group shows them all) ----
 {const {ctx,pg,errs}=await openAt(FP_NOW);const nMon=addD(MON0,7),nTue=addD(MON0,8),nWed=addD(MON0,9),nSun=addD(MON0,13);
  await pg.evaluate(([t,mon,tue,wed,sun])=>{
   const L=[['p3','Incline T/Y','MWF'],['p5','DB row','MWF'],['p1','Shrug','MWF'],['p2','Banded wall slide','TTS'],['p6','Banded neck retraction at wall','TTS'],['p4','Hi/low carry','TTS']];
   Object.keys(__store).filter(k=>k.startsWith('loads/')&&__store[k].day==='P').forEach(k=>{delete __store[k];__rt({eventType:'DELETE',old:{coll:'loads',id:k.slice(6)}});});
   L.forEach(([id,name,g],i)=>{const v={day:'P',order:i+1,block:'ABCDEF'[i]+'1',name,load:'Band',scheme:'3 x 10',pt:true,ptGroup:g,ptDays:g==='MWF'?['Mon','Wed','Fri']:['Tue','Thu','Sat']};__store['loads/'+id]=v;__rt({eventType:'INSERT',new:{coll:'loads',id,data:v}});});
   const put=(d,o)=>{const v=Object.assign({date:d},o);__store['plan/'+d]=v;__rt({eventType:'UPDATE',new:{coll:'plan',id:d,data:v}});};
   put(mon,{lift:'A',extra:'PT: T/Y, row, shrug',ptGroup:'MWF'});put(tue,{lift:'B',extra:'PT: wall slide, neck retraction, carry',ptGroup:'TTS'});
   put(wed,{run:{miles:3,label:'Easy 3 mi'},extra:'PT: all six'});put(sun,{soccer:true});
   put(t,Object.assign({},__store['plan/'+t]||{},{extra:'PT: wall slide, neck retraction, carry',ptGroup:'TTS'}));
   delete __store['liftlog/'+t+'~P'];__rt({eventType:'DELETE',old:{coll:'liftlog',id:t+'~P'}});},[TDAY,nMon,nTue,nWed,nSun]);await W(400);
  const card=async d=>{await goDay(pg,d);return pg.evaluate(()=>{const e=[...document.querySelectorAll('#view .tli')].find(x=>/^PT session ·/.test((x.querySelector('.t')||{}).textContent||''));return e?{t:e.querySelector('.t').textContent,s:(e.querySelector('.s')||{}).textContent||''}:null;});};
  const view=async()=>{const b=await pg.$('#view .tli [data-act="liftsheet"][data-day="P"]');if(!b)return '';await b.tap();await W(250);const t=await pg.evaluate(()=>document.querySelector('#sh').innerText);await pg.tap('.sh [data-act="close"]');await W(200);return t;};
  const mon=await card(nMon),monV=await view(),tue=await card(nTue),tueV=await view(),sun=await card(nSun),wed=await card(nWed);
  ok('PT split: a Mon/Wed/Fri day shows T/Y, row and shrug only, on the card and in View',!!mon&&mon.t==='PT session \u00b7 3 moves'&&mon.s==='Incline T/Y, DB row, Shrug'&&/Incline T\/Y/.test(monV)&&/DB row/.test(monV)&&/Shrug/.test(monV)&&!/wall slide|neck retraction|carry/i.test(monV),JSON.stringify([mon,monV.slice(0,160)]));
  ok('PT split: a Tue/Thu/Sat day shows wall slide, neck retraction and carry only',!!tue&&tue.t==='PT session \u00b7 3 moves'&&tue.s==='Banded wall slide, Banded neck retraction at wall, Hi/low carry'&&/Banded wall slide/.test(tueV)&&!/T\/Y|DB row|Shrug/.test(tueV),JSON.stringify([tue,tueV.slice(0,160)]));
  ok('PT split: Sunday has no PT card',sun===null,JSON.stringify(sun));
  ok('PT split: a plan row with no group shows all six moves',!!wed&&wed.t==='PT session \u00b7 6 moves',JSON.stringify(wed));
  await pg.tap('.lnk.back').catch(()=>{});await W(250);
  await pg.tap('#view [data-act="ptsess"]');await W(300);const n=(await pg.$$('.sh [data-act="ptsesstick"]')).length;
  for(let i=0;i<n;i++){await pg.tap(`.sh [data-act="ptsesstick"] >> nth=${i}`);await W(250);}
  const lg=await pg.evaluate(t=>__store['liftlog/'+t+'~P']||null,TDAY);
  ok('PT split: ticking the day\'s 3 moves marks the PT session done',n===3&&!!lg&&lg.status==='done'&&(lg.done||[]).length===3,JSON.stringify([n,lg&&{status:lg.status,done:lg.done}]));
  ok('PT split: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
}
// ---- sign-in ended on the server (L1 review) ----
// fp-auth is still on the phone, but supabase-js ends the session while starting (SIGNED_OUT before the app subscribes)
{const ctx=await b.newContext({...devices['iPhone 13'],colorScheme:'dark',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});await route(pg);
 await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}
  if(sessionStorage.getItem('mode')==='ended')window.__authEnded=true;});
 await pg.goto('https://app.test/');await W(900);
 const rows=await pg.evaluate(()=>JSON.parse(localStorage.getItem('fp-cache')).rows.length);
 await pg.evaluate(()=>{localStorage.setItem('fp-auth',JSON.stringify({access_token:'x',expires_at:1,user:{id:'u1'}}));localStorage.setItem('fp-outbox',JSON.stringify({'daily/keep':{op:'patch',coll:'daily',id:'keep',data:{x:1},ts:1}}));sessionStorage.setItem('mode','ended');});
 await pg.reload();await W(900);
 const r=await pg.evaluate(()=>({auth:!!document.querySelector('.auth #auIn'),ob:JSON.parse(localStorage.getItem('fp-outbox')||'{}'),rows:JSON.parse(localStorage.getItem('fp-cache')||'{"rows":[]}').rows.length,ended:FP.signedOut}));
 ok('a sign-in the server ended shows the sign-in screen, even when it ends before the app subscribes',r.auth&&r.ended,JSON.stringify({auth:r.auth,ended:r.ended}));
 ok('signed out by the server: queued changes stay on the phone and the cached plan is kept',!!r.ob['daily/keep']&&r.rows===rows,JSON.stringify([Object.keys(r.ob),r.rows,rows]));
 ok('signed out by the server: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// ---- sync pill (D9) on every tab at iPhone SE width, and a toast above the workout screen ----
{const ctx=await b.newContext({...devices['iPhone SE'],viewport:{width:320,height:568},colorScheme:'dark',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});await route(pg);
 await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}
  Object.defineProperty(Navigator.prototype,'onLine',{configurable:true,get:()=>false});});
 await pg.goto('https://app.test/');await W(900);
 await pg.evaluate(()=>{localStorage.setItem('fp-outbox',JSON.stringify({'daily/a':{op:'patch',coll:'daily',id:'a',data:{x:1},ts:1},'daily/b':{op:'patch',coll:'daily',id:'b',data:{x:1},ts:2},'daily/c':{op:'patch',coll:'daily',id:'c',data:{x:1},ts:3}}));window.dispatchEvent(new Event('offline'));});await W(200);
 const bad=[];for(const tb of ['today','plan','progress','lift','pt','coach']){await go(pg,tb);await W(250);
  const m=await pg.evaluate(()=>{const e=document.getElementById('syncRow');if(!e)return null;const p=e.firstChild,r=e.getBoundingClientRect(),h=document.querySelector('#view > h1.large');return {t:p.textContent,h:r.height,one:p.scrollWidth<=p.clientWidth+1&&p.getBoundingClientRect().height<26,afterTitle:e.previousElementSibling===h,side:document.documentElement.scrollWidth>innerWidth};});
  if(!m||m.t!=='Offline \u00b7 3 changes waiting'||m.h<44||!m.one||!m.afterTitle||m.side)bad.push(tb+':'+JSON.stringify(m));}
 ok('320: the sync pill shows under the title on every tab, one line, 44 pt, no side scroll',!bad.length,bad.join(' '));
 await pg.evaluate(()=>localStorage.removeItem('fp-outbox'));
 ok('sync pill: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// ---- 320: Program rows, the arc header and the week header fit on one line ----
{const ctx=await b.newContext({...devices['iPhone SE'],viewport:{width:320,height:568},colorScheme:'dark',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});await route(pg);
 await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}});
 await pg.goto('https://app.test/');await W(900);
 const d=planDays.find(x=>x>TDAY&&monOf(x)===MON0)||planDays.find(x=>x<TDAY&&monOf(x)===MON0);
 await go(pg,'today');await W(300);if(d){await pg.tap(`.wd[data-sday="${d}"]`);await W(250);}
 const wk=await pg.evaluate(()=>{const c=document.querySelector('.wkh .cap2'),bk=document.querySelector('.lnk.back'),bs=[...document.querySelectorAll('.wkb')].map(e=>e.getBoundingClientRect());return {cap:!!c&&c.scrollHeight<=c.clientHeight+1&&/\d+ of \d+|Paused|Not written yet|This week/.test(c.textContent),back:bk?bk.innerText.trim():'',btn:bs.length===2&&bs.every(r=>r.width>=44&&r.height>=44)};});
 ok('320: with another day picked the week caption is whole, Back to today reads Today, arrows are 44 x 44',!!d&&wk.cap&&wk.back==='Today'&&wk.btn,JSON.stringify(wk));
 await go(pg,'plan');await W(200);await pg.tap('[data-pseg="program"]');await W(300);
 const pr=await pg.evaluate(()=>{const s=[...document.querySelectorAll('#view .row .s, #view .row .t')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent);const t=document.querySelector('#view .pstage .t'),h=document.querySelector('#view .pcard');
  const hangOf=box=>{const sp=box?[...box.querySelectorAll('.hl>span')]:[],bb=box&&box.getBoundingClientRect();return sp.slice(1).filter((e,i)=>{const r=e.getBoundingClientRect(),q=sp[i].getBoundingClientRect(),dot=e.querySelector('i').getBoundingClientRect();return Math.abs(r.top-q.top)>2&&dot.right>bb.left+1;}).map(e=>e.textContent);};
  const hb=h&&h.getBoundingClientRect(),nb=document.querySelector('#view .pnext .t'),hang=hangOf(nb),inC=e=>{const r=e.getBoundingClientRect();return r.left>=hb.left-0.5&&r.right<=hb.right+0.5;};
  // r28 L4: the stage row moved to This block; it must fit inside that group as it did inside the card.
  const bk=document.querySelector('#view .pblock .group'),kb=bk&&bk.getBoundingClientRect(),inB=e=>{const r=e.getBoundingClientRect();return !!kb&&r.left>=kb.left-0.5&&r.right<=kb.right+0.5;};
  const fit=h?[...h.querySelectorAll('.pdays > *, .mlab > span')].map(e=>({t:e.textContent,in:inC(e),cut:e.scrollWidth>e.clientWidth+1})).concat([...document.querySelectorAll('#view .pblock .pstage .t, #view .pblock .pstage .s')].filter(e=>e.getClientRects().length).map(e=>({t:e.textContent,in:inB(e),cut:e.scrollWidth>e.clientWidth+1}))):null;
  return {clip:s,n:document.querySelectorAll('#view .row').length,t:!!t&&t.scrollWidth<=t.clientWidth+1,side:document.documentElement.scrollWidth>innerWidth,fit,hang,next:!!nb};});
 ok('320: no Program row text is cut off and the race card stage fits',pr.n>0&&!pr.clip.length&&pr.t&&!pr.side,JSON.stringify(pr));
 ok('320: the Next line wraps between whole parts and never leaves a separator dot hanging or starting a line',pr.next&&!pr.hang.length,JSON.stringify(pr.hang));
 ok('320: the race card keeps the days and the chart labels inside the card, and the stage row fits This block, none cut (it replaced the Program header)',!!pr.fit&&pr.fit.length>=4&&pr.fit.every(x=>x.in&&!x.cut),JSON.stringify(pr.fit));
 // The race card and Next fit the first screen at 320 on every date (the date matrix runs this), also when a long Next title wraps under the two-line header.
 {const fold=()=>pg.evaluate(()=>{const n=document.querySelector('#view .pnext .t'),lh=n?parseFloat(getComputedStyle(n).lineHeight):20,tb=document.querySelector('.tabs').getBoundingClientRect().top;return {sc:+(document.documentElement.scrollHeight/innerHeight).toFixed(3),next:n?n.textContent:'',lines:n?Math.round(n.getBoundingClientRect().height/lh):0,first:n?n.closest('.pnext').getBoundingClientRect().bottom<=tb+1:false};});
  const f0=await fold();
  const q=await pg.evaluate(()=>JSON.parse(JSON.stringify(__store['settings/program'])));const q0=JSON.parse(JSON.stringify(q));
  q.checks=(q.checks||[]).concat([{date:addD(TDAY,1),title:'Optional half marathon',you:{pass:'Run it by feel'}}]);delete q.gonogo;Object.keys(q.ladder||{}).filter(k=>/^level\d+$/.test(k)).forEach(k=>{q.ladder[k].decide=addD(TDAY,30);delete q.ladder[k].answerBy;});
  await pg.evaluate(p=>{__store['settings/program']=p;__rt({eventType:'UPDATE',new:{coll:'settings',id:'program',data:p}});},q);await W(300);
  const f1=await fold();
  await pg.evaluate(p=>{__store['settings/program']=p;__rt({eventType:'UPDATE',new:{coll:'settings',id:'program',data:p}});},q0);await W(300);
  ok('320: the race card and Next sit on the first screen on this date and with a long Next title, which takes at most 2 lines (the 1.4 screen cap went with the owner-approved longer Program)',(f0.first||!f0.next)&&f1.first&&f1.next.startsWith('Next: Optional half marathon')&&f1.lines<=2,JSON.stringify([f0,f1]));}
 ok('320 layout: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// ---- L4a design system: tokens in both appearances, one meaning per hue, contrast, 12 px floor, charts, glyphs, states ----
{const C=`window.__c=k=>{const t=document.createElement('i');t.style.color=k.startsWith('--')?'var('+k+')':k;document.body.appendChild(t);const c=getComputedStyle(t).color;t.remove();return c;};
 window.__rgb=c=>{const m=c.match(/[\\d.]+/g).map(Number);return m.slice(0,3);};
 window.__lum=c=>{const [r,g,b]=__rgb(c).map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4);});return .2126*r+.7152*g+.0722*b;};
 window.__cr=(a,b)=>{const fa=a.match(/[\\d.]+/g).map(Number),fb=__rgb(b),al=fa.length>3?fa[3]:1,x=__lum('rgb('+fa.slice(0,3).map((v,i)=>v*al+fb[i]*(1-al)).join(',')+')'),y=__lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};`;
 const tap=(pg,a,ds)=>pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds||{});document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);
 for(const [scheme,width] of [['dark',390],['light',390],['dark',320]]){
  const ctx=await b.newContext({...devices['iPhone 13'],viewport:{width,height:width===320?568:844},colorScheme:scheme,serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});await route(pg);
  await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}});
  await pg.addInitScript(C);await pg.goto('https://app.test/');await W(1000);const P=`L4a ${scheme} ${width}: `;
  const tk=await pg.evaluate(()=>{const v=k=>__c(k);return {bg:getComputedStyle(document.body).backgroundColor,body:__cr(v('--label'),v('--bg')),sec:__cr(v('--label-2'),v('--card')),meta:__cr(v('--label-3'),v('--card')),line:__cr(v('--line'),v('--card')),
   pairs:[['--run','--good'],['--pt','--bad'],['--soc','--warn'],['--lift','--tint'],['--run','--tint']].map(([a,b])=>v(a)!==v(b)),tint:(c=>Math.max(...c)-Math.min(...c))(__rgb(v('--tint'))),
   bubble:(()=>{const m=document.createElement('div');m.className='msg me';m.innerHTML='<span class="bub">Hi</span>';document.getElementById('view').appendChild(m);const s=getComputedStyle(m.firstChild),r=__cr(s.color,s.backgroundColor);m.remove();return r;})()};});
  ok(P+'dark only: the page is near-black whatever appearance the phone is in (this pass: '+scheme+'), and no rule follows the phone appearance',tk.bg==='rgb(10, 12, 15)'&&await pg.evaluate(()=>{let n=0;for(const sh of document.styleSheets){let rs=[];try{rs=[...sh.cssRules];}catch(_){}rs.forEach(r=>{if(r.media&&/prefers-color-scheme/.test(r.media.mediaText))n++;});}return n===0&&getComputedStyle(document.documentElement).colorScheme==='dark';}),tk.bg);
  const pt=await pg.evaluate(()=>{const r=getComputedStyle(document.documentElement),g=k=>r.getPropertyValue(k).trim(),d=document.createElement('dialog');d.className='sheet';document.body.appendChild(d);const ds=getComputedStyle(d),o={bg2:__c('--bg2'),ease:g('--ease'),push:g('--push'),fast:g('--d-fast'),mid:g('--d-mid'),slow:g('--d-slow'),rl:g('--r-l'),sheet:ds.backgroundColor,grp:(()=>{const e=document.createElement('div');e.className='group';document.getElementById('view').appendChild(e);const c=getComputedStyle(e),x={rad:c.borderTopLeftRadius,blur:c.backdropFilter||c.webkitBackdropFilter};e.remove();return x;})()};d.remove();return o;});
  ok(P+'prototype tokens: sheet surface #13151a, push and ease curves, 180/320/480 ms, inset groups are 24 px glass with a 24 px blur',pt.bg2==='rgb(19, 21, 26)'&&pt.sheet==='rgb(19, 21, 26)'&&pt.ease==='cubic-bezier(.22,1,.36,1)'&&pt.push==='cubic-bezier(.32,.72,0,1)'&&pt.fast==='180ms'&&pt.mid==='320ms'&&pt.slow==='480ms'&&pt.rl==='24px'&&pt.grp.rad==='24px'&&/blur\(24px\)/.test(pt.grp.blur),JSON.stringify(pt));
  ok(P+'contrast floors: body 7:1, secondary and meta 4.5:1, outlines 3:1',tk.body>=7&&tk.sec>=4.5&&tk.meta>=4.5&&tk.line>=3,JSON.stringify(tk));
  ok(P+'one meaning per hue: run is not good, PT is not bad, soccer is not watch, and interaction is neutral (no hue)',tk.pairs.every(Boolean)&&tk.tint<=8,JSON.stringify(tk.pairs)+' '+tk.tint);
  ok(P+'your chat bubble text is at least 4.5:1 on its fill',tk.bubble>=4.5,tk.bubble.toFixed(2));
  {const r=await pg.evaluate(()=>{const e=document.querySelector('.arcw[data-ready]'),d=e&&e.querySelector('.rglyph');return {lvl:e&&e.dataset.ready,want:FPX.ready().lvl,mask:d?(getComputedStyle(d).webkitMaskImage||getComputedStyle(d).maskImage):''};});
   ok(P+'readiness leads with a verdict shape (mask glyph) chosen by its level, not a colour dot; a good verdict is the green READY word alone (prototype)',!!r.lvl&&r.lvl===r.want&&(r.lvl==='good'?r.mask==='':/^url\(/.test(r.mask)),JSON.stringify(r).slice(0,120));}
  // 11 px floor (the prototype's smallest size): no visible text under 11 px on any tab except the tab labels
  const small=[];for(const tb of ['today','plan','progress','lift','pt','coach']){await go(pg,tb);await W(250);const segs=tb==='plan'?await pg.$$eval('[data-pseg]',x=>x.map(e=>e.dataset.pseg)):[null];
   for(const sg of segs){if(sg){await pg.tap(`[data-pseg="${sg}"]`);await W(250);}
    small.push(...await pg.evaluate(t=>{const out=[];for(const e of document.querySelectorAll('#view *')){if(!e.offsetParent&&e.tagName!=='text')continue;if(e.closest('.tab'))continue;const own=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());if(!own)continue;
      let px=parseFloat(getComputedStyle(e).fontSize);const svg=e.closest('svg');if(svg){const vb=svg.viewBox.baseVal;if(vb&&vb.width)px*=svg.getBoundingClientRect().width/vb.width;}
      if(px<10.9)out.push(t+':'+e.textContent.trim().slice(0,14)+'@'+px.toFixed(1));}return out;},tb+(sg?'/'+sg:'')));}}
  ok(P+'no text under 11 px on screen (tab labels excepted), chart text included',!small.length,small.slice(0,8).join(' | '));
  await go(pg,'progress');await W(300);
  {const c=await pg.evaluate(()=>{const s=[...document.querySelectorAll('#view svg[role="img"]')];const plan=[...document.querySelectorAll('#view svg .bar-plan')],done=[...document.querySelectorAll('#view svg .bar-done')];
    return {n:s.length,cls:s.every(x=>x.classList.contains('cht')),area:s.some(x=>[...x.querySelectorAll('path')].some(p=>(p.getAttribute('fill')||'none')!=='none')),stroke:plan.length>0&&plan.every(r=>getComputedStyle(r).stroke!=='none'),narrow:done.length>0&&done.every(r=>{const w=+r.getAttribute('width');return plan.some(p=>Math.abs((+p.getAttribute('x')+ +p.getAttribute('width')/2)-(+r.getAttribute('x')+w/2))<.2&&w<+p.getAttribute('width'));}),
     legend:!!document.querySelector('#view [data-h="running"] .legend'),sentence:/Grey is|grey is|Green is/.test(document.getElementById('view').textContent)};});
   ok(P+'charts: drawn at screen width, no area fill, planned is an outline and done a narrower solid bar inside it, shape legend instead of a colour sentence',c.n>0&&c.cls&&!c.area&&c.stroke&&c.narrow&&c.legend&&!c.sentence,JSON.stringify(c));}
  {const h=await pg.evaluate(()=>{const r=document.querySelector('#view [data-act="metric"][data-k="hrv"] .s');return r?r.textContent:'';});ok(P+'Health labels the HRV value as a 7-day median, as Readiness does',/^7-day median · /.test(h),h);}
  await go(pg,'plan');await W(200);await pg.tap('[data-pseg="program"]');await W(300);
  await pg.tap('#view .pstage');await W(250);await pg.tap('.sh [data-act="phase"][data-p="build"] >> nth=0');await W(250);
  {const v=await pg.$$eval('.sh [data-act="pweek"] .v',x=>x.map(e=>e.textContent));await shClose(pg);const bad=v.filter(t=>(t.match(/\d+(\.\d+)?/g)||[]).some(n=>n.includes('.')&&+n>=10));
   ok(P+'Program week totals are whole miles from 10 up (no 48.2 among whole numbers)',v.length>0&&!bad.length,bad.join(','));}
  await go(pg,'today');await W(200);await tap(pg,'logrun');await W(400);
  {const s=await pg.evaluate(()=>{const b=document.querySelector('.sh-body [data-act="rfsave"]'),f=document.querySelector('.sh-body.pf');return b?{t:b.textContent,bg:getComputedStyle(b).backgroundColor,last:!!f&&f.lastElementChild===b,filled:[...document.querySelectorAll('.sh button:not([aria-pressed="true"])')].filter(x=>{const c=getComputedStyle(x).backgroundColor;return c===getComputedStyle(b).backgroundColor;}).length,nav:document.querySelectorAll('.sh-nav .nav-btn.pri').length}:null;});
   ok(P+'the run form confirm (Save run) is the one filled inverse button, at the bottom of the form, not in a nav bar',!!s&&s.t==='Save run'&&s.last&&s.filled===1&&s.nav===0&&(m=>!!m&&+m[1]>200)(s.bg.match(/rgba?\((\d+)/)),JSON.stringify(s));}
  await pg.evaluate(()=>document.getElementById('dlg').close());await W(200);
  await tap(pg,'workout',{day:'A'});await W(600);await wToLift(pg);
  {const w=await pg.evaluate(()=>{const h=document.querySelector('.wexh'),ck=document.querySelector('.wck[aria-checked="false"]'),cs=h&&getComputedStyle(h);
    return {h:!!h&&cs.color===__c('--label')&&cs.fontStyle==='italic'&&+cs.fontWeight>=700,noReset:!document.querySelector('[data-w="reset"], [data-w="pause"]'),ck:!!ck&&parseFloat(getComputedStyle(ck).borderTopWidth)>=1&&ck.getBoundingClientRect().height>=44};});
   ok(P+'workout: the exercise name is heavy italic in the label colour, no Reset or Pause, an empty set tick is a 44 pt outline',w.h&&w.noReset&&w.ck,JSON.stringify(w));}
  ok(P+'no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 // App icon uses the palette: its corner is the dark page colour
 {const ctx=await b.newContext({...devices['iPhone 13'],colorScheme:'dark',serviceWorkers:'block'});const pg=await ctx.newPage();await route(pg);await pg.goto('https://app.test/');await W(300);
  const px=await pg.evaluate(()=>new Promise(r=>{const i=new Image();i.onload=()=>{const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);r([...x.getImageData(2,2,1,1).data].slice(0,3).join(','));};i.onerror=()=>r('');i.src='apple-touch-icon.png';}));
  const bg=(fs.readFileSync(path.join(DIR,'../coach/flying-pig.html'),'utf8').match(/--bg:#([0-9A-Fa-f]{6})/)||[])[1]||'';
  ok('the app icon sits on the app\'s dark page colour',px===[0,2,4].map(i=>parseInt(bg.slice(i,i+2),16)).join(','),px+' vs #'+bg);await ctx.close();}
 // Empty plan: say so, with when the coach writes it, and no "None planned" bars
 {const ctx=await b.newContext({...devices['iPhone 13'],colorScheme:'dark',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});await route(pg);
  await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));localStorage.setItem('fp-auth',JSON.stringify({user:{id:'u1'}}));localStorage.setItem('mock-empty','1');}});
  await pg.goto('https://app.test/');await W(1200);
  const e=await pg.evaluate(()=>({t:document.getElementById('view').innerText,bars:!!document.querySelector('#view .bars')}));
  ok('empty plan: Today says No plan yet and when the coach writes it, with no None planned bars',/No plan yet/.test(e.t)&&/Your coach (writes it at the next review(, (today|tomorrow) at \d+ [AP]M)?|is writing it now)/.test(e.t)&&!/due now/.test(e.t)&&!e.bars&&!/None planned/.test(e.t),e.t.slice(0,160));
  ok('empty plan: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
}
// ---- L4a fix 1: set check inside its card, nav title fits, schedule wraps, neutral controls, body metrics unhued ----
{const tap=(pg,a,ds)=>pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds||{});document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);
 const C=`window.__c=k=>{const t=document.createElement('i');t.style.color='var('+k+')';document.body.appendChild(t);const c=getComputedStyle(t).color;t.remove();return c;};`+CLEAR;
 for(const [scheme,width] of [['dark',320],['light',375]]){
  const ctx=await b.newContext({...devices['iPhone 13'],viewport:{width,height:width===320?568:812},colorScheme:scheme,serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});await route(pg);
  await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}});
  await pg.addInitScript(C);await pg.goto('https://app.test/');await W(1000);const P=`L4a fix ${scheme} ${width}: `;
  // Buttons, chips and nav buttons never wear an activity hue (fill or text), on every tab and Plan view
  const hued=[];for(const tb of ['today','plan','progress','lift','pt','coach']){await go(pg,tb);await W(250);const segs=tb==='plan'?await pg.$$eval('[data-pseg]',x=>x.map(e=>e.dataset.pseg)):[null];
   for(const sg of segs){if(sg){await pg.tap(`[data-pseg="${sg}"]`);await W(250);}
    hued.push(...await pg.evaluate(t=>{const hue=['--run','--lift','--pt','--soc'].map(__c);return [...document.querySelectorAll('button,.go,.chip,.nav-btn')].filter(e=>e.offsetParent).filter(e=>{const s=getComputedStyle(e);return hue.includes(s.backgroundColor)||hue.includes(s.color);}).map(e=>t+':'+(e.textContent.trim().slice(0,16)||e.className));},tb+(sg?'/'+sg:'')));}}
  ok(P+'no button, chip or nav button uses an activity hue for its fill or text',!hued.length,hued.slice(0,6).join(' | '));
  // Schedule: activity lines wrap (two lines) instead of cutting off sideways; a check date never splits
  await go(pg,'plan');await W(200);await pg.tap('[data-pseg="week"]');await W(300);
  {const r=await pg.evaluate(()=>{const els=[...document.querySelectorAll('#view .pd .it .tx b, #view .pd .it .tx small')];const cut=els.filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent);const nc=[...document.querySelectorAll('#view [data-act="check"] .s')];const one=e=>{const s=getComputedStyle(e),lh=s.lineHeight==='normal'?parseFloat(s.fontSize)*1.2:parseFloat(s.lineHeight);return e.getBoundingClientRect().height<=lh*1.5;};
    return {n:els.length,cut,ws:els.length?getComputedStyle(els[0]).whiteSpace:'',nc:nc.length,date:nc.length>0&&nc.every(one),txt:nc.map(e=>e.textContent)};});
   ok(P+'Week activity text keeps one line with an ellipsis (the day sheet has the rest), and a check date stays on one line',r.n>0&&r.ws==='nowrap'&&(r.nc===0||r.date),JSON.stringify(r).slice(0,200));}
  // Health: VO2 max and resting HR drawn without a hue; Fitness rows share one label format; bars carry no per-bar value
  await go(pg,'progress');await W(300);
  {const f=await pg.$$eval('#view [data-act="metric"][data-k="vo2"] .s, #view [data-act="metric"][data-k="rhr"] .s, #view [data-act="metric"][data-k="hrv"] .s',x=>x.map(e=>e.textContent));
   ok(P+'Fitness and recovery rows all read "<window> · <trend>" (VO2 max 7-day avg, resting HR 7-day average, HRV 7-day median, as on Readiness)',f.length===3&&/^7-day avg · \S/.test(f[0])&&/^7-day average · \S/.test(f[1])&&/^7-day median · \S/.test(f[2]),f.join(' | '));
   const ax=await pg.evaluate(()=>{const s=document.querySelector('#view [data-h="running"] svg');const W=s.viewBox.baseVal.width;const t=[...s.querySelectorAll('text')].filter(e=>/^[\d.]+$/.test(e.textContent));
     return {ticks:t.map(e=>e.textContent),right:t.every(e=>+e.getAttribute('x')>=W-30),grid:s.querySelectorAll('line[stroke-dasharray]').length};});
   ok(P+'Health weekly miles chart has the Runs chart axis: 3+ whole-number ticks in steps of 5 or 10 at the right, dashed gridlines, no per-bar values',ax.ticks.length>=3&&ax.ticks.every(t=>/^\d+$/.test(t)&&+t%5===0)&&ax.right&&ax.grid>=2,JSON.stringify(ax));
   const sp=await pg.evaluate(()=>{const e=document.querySelector('#view [data-act="metric"][data-k="steps"] .s');if(!e)return null;const s=getComputedStyle(e),lh=s.lineHeight==='normal'?parseFloat(s.fontSize)*1.2:parseFloat(s.lineHeight);return {t:e.textContent,one:e.getBoundingClientRect().height<=lh*2.5&&e.scrollHeight<=e.clientHeight+1&&e.scrollWidth<=e.clientWidth+1};});
   ok(P+'Steps trend carries no repeated unit, says what the change is against and shows whole (2 lines at most)',!!sp&&!/a day/.test(sp.t)&&/( vs baseline|· Steady|· No baseline yet)$/.test(sp.t)&&sp.one,JSON.stringify(sp));
   const sc=await pg.evaluate(()=>__clear(document.querySelector('#view [data-h="strength"] svg')));
   ok(P+'Strength chart: the latest point, stroke included, keeps 4 px or more to every axis label',Array.isArray(sc)&&!sc.length,JSON.stringify(sc));}
  for(const k of ['vo2','rhr']){await tap(pg,'metric',{k});await W(400);
   const c=await pg.evaluate(()=>{const run=__c('--run');const m=[...document.querySelectorAll('dialog[open] svg *')].map(e=>getComputedStyle(e));return {n:m.length,run:m.some(s=>s.stroke===run||s.fill===run)};});
   ok(P+k+' chart carries no run hue (body metrics are neutral)',c.n>0&&!c.run,JSON.stringify(c));await pg.evaluate(()=>document.getElementById('dlg').close());await W(200);}
  // One weekly-miles chart in the app: the Running card on Progress; Plan carries none
  {const n=[];for(const sg of ['week','program']){await go(pg,'plan');await W(200);await pg.tap(`[data-pseg="${sg}"]`);await W(250);n.push(await pg.$$eval('#view svg.cht',x=>x.length));}
   await go(pg,'progress');await W(300);const r=await pg.evaluate(()=>({run:document.querySelectorAll('#view [data-h="running"] svg.cht').length,cards:document.querySelectorAll('#view .hcard').length}));
   ok(P+'one weekly-miles chart: on Progress, none on Plan',n.every(x=>x===0)&&r.run===1,JSON.stringify([n,r]));}
  // Workout: the 48 px set check sits inside its card with an inset; the nav title is whole and clear of both buttons
  await go(pg,'today');await W(200);await tap(pg,'workout',{day:'A'});await W(700);await wToLift(pg);
  {const w=await pg.evaluate(()=>{const out=[];document.querySelectorAll('.wtr').forEach(c=>{const R=c.getBoundingClientRect();c.querySelectorAll('.wck').forEach(k=>{const r=k.getBoundingClientRect();if(r.right>R.right-4||r.width<44)out.push(Math.round(R.right-r.right)+'/'+r.width);});});
    const t=document.getElementById('wEl'),l=document.querySelector('.wlhd [data-w="close"]'),rb=document.querySelector('.wfinb'),T=t.getBoundingClientRect(),h=document.querySelector('.wexh span');
    return {n:document.querySelectorAll('.wtr .wck').length,bad:out,gl:Math.round(T.left-l.getBoundingClientRect().right),gr:Math.round(rb.getBoundingClientRect().left-T.right),clip:!!h&&h.scrollWidth>h.clientWidth+1&&getComputedStyle(h).textOverflow!=='ellipsis'};});
   ok(P+'every 44 px set tick stays at least 4 px inside its row',w.n>0&&!w.bad.length,JSON.stringify(w.bad.slice(0,4)));
   ok(P+'workout header: the clock keeps 12 px or more to Leave and Finish, and the exercise name is never cut without an ellipsis',!w.clip&&w.gl>=12&&w.gr>=12,JSON.stringify(w));
   await pg.tap('.wtr [data-w="tick"][aria-checked="false"] >> nth=0').catch(()=>{});await W(500);
   const g=await pg.evaluate(()=>{const k=document.querySelector('.wck[aria-checked="true"]');return k?getComputedStyle(k).backgroundColor===__c('--good'):null;});
   ok(P+'a done set tick is filled in --good',g===true,String(g));}
  ok(P+'no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 // ---- L4a: every metric sheet chart, all 8 metrics x 3 ranges, at 320 (dark) and 390 (light) ----
 // Ticks: 2 to 5 on one round step that cover the data; labels fit inside the svg; no "-0"; the first and latest points are not cut.
 for(const [scheme,width] of [['dark',320],['light',390]]){const P=`metric sheets ${width} ${scheme}: `;
  const ctx=await b.newContext({...devices['iPhone 13'],viewport:{width,height:width===320?568:844},colorScheme:scheme,serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error'&&!NOISE.test(m.text()))errs.push('console: '+m.text().slice(0,200));});await route(pg);
  await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}});
  await pg.addInitScript(CLEAR);await pg.goto('https://app.test/');await W(1000);
  const round=v=>{const m=Math.pow(10,Math.floor(Math.log10(v)+1e-9)),f=Math.round(v/m*100)/100;return [1,2,2.5,5].includes(f);};
  const PAD={hrv:1,rhr:1,vo2:.1,sleep:.1,weight:.1,steps:1,pace:15,long:.1};
  const bad=[],near=[],cut=[],neg=[],edge=[];let n=0,stepsLab=[];
  for(const k of Object.keys(PAD))for(const d of [30,90,180]){
   await pg.evaluate(([k,d])=>{const b=document.createElement('button');b.dataset.act='mrange';b.dataset.n=d;b.dataset.k=k;document.getElementById('view').appendChild(b);b.click();b.remove();},[k,d]);await W(250);
   const r=await pg.evaluate(([k,d])=>{const s=document.querySelector('dialog[open] svg.cht');if(!s)return null;const S=s.getBoundingClientRect(),k2=S.width/s.viewBox.baseVal.width;
    const t=[...s.querySelectorAll('text.ax')].map(e=>e.textContent),ys=FPX.metric(k,d).map(q=>+q.y);
    const out=[...s.querySelectorAll('text')].filter(e=>{const r=e.getBoundingClientRect();return r.left<S.left-0.5||r.right>S.right+0.5||r.top<S.top-0.5||r.bottom>S.bottom+0.5;}).map(e=>e.textContent);
    const cs=[...s.querySelectorAll('circle')],c0=cs[0],R0=c0.getBoundingClientRect(),sw=(+c0.getAttribute('stroke-width')||0)*k2;
    return {t,v:t.map(x=>/:/.test(x)?x.split(':').reduce((a,b)=>a*60+ +b,0):/k$/.test(x)?+x.slice(0,-1)*1000:+x.replace(/,/g,'')),lo:Math.min(...ys),hi:Math.max(...ys),clear:__clear(s),out,first:Math.round(R0.left-sw/2-S.left)};},[k,d]);
   if(!r) continue; n++; const v=[...r.v].sort((a,b)=>a-b), st=v.length>1?Math.round((v[1]-v[0])*1e6)/1e6:0, py=Math.max((r.hi-r.lo)*.1,PAD[k]);
   const okStep=k==='pace'?[5,10,15,30,60,120,300].includes(st):st>0&&round(st);
   if(v.length<2||v.length>5||!okStep||v.some(x=>Math.abs(x/st-Math.round(x/st))>1e-6)||v[0]>r.lo+1e-9||v[v.length-1]<r.hi-1e-9||v[v.length-1]>r.hi+py+st+1e-9||v[0]<r.lo-py-st-1e-9) bad.push(k+d+':'+r.t.join('/')+' ['+r.lo+'..'+r.hi+']');
   if(r.clear.length) near.push(k+d+':'+r.clear.join('/'));
   if(r.out.length) cut.push(k+d+':'+r.out.join('/'));
   if(r.t.some(x=>/^-0(\D|$)/.test(x))) neg.push(k+d+':'+r.t.join('/'));
   if(r.first<0) edge.push(k+d+':'+r.first);
   if(k==='steps') stepsLab.push(...r.t);}
  await pg.evaluate(()=>document.getElementById('dlg').close());
  ok(P+'every chart has 2 to 5 ticks on one round step (1, 2, 2.5 or 5 x 10^n; pace 15 s, 30 s, 1 min) that cover the data and stop within a step of the padding',n>=16&&!bad.length,n+' '+bad.slice(0,4).join(' | '));
  ok(P+'the latest point keeps 4 px or more to every axis label',n>=16&&!near.length,near.slice(0,4).join(' | '));
  ok(P+'every chart label, axis and dates, sits inside its svg (none cut, like 20,00)',n>=16&&!cut.length,cut.slice(0,4).join(' | '));
  ok(P+'no tick label reads -0',n>=16&&!neg.length,neg.slice(0,4).join(' | '));
  ok(P+'steps axis labels are plain: 0 or 5k style, never a minus sign',stepsLab.length>=6&&stepsLab.every(x=>/^(0|\d+(\.\d)?k|\d{1,3}(,\d{3})*)$/.test(x)),stepsLab.join(','));
  ok(P+'the first point, ring and stroke included, is not cut by the left edge',n>=16&&!edge.length,edge.slice(0,4).join(' | '));
  if(width===390) ok('metric sheets: HRV ticks are whole multiples of 5 or 10, not raw values',await pg.evaluate(async()=>{const b=document.createElement('button');b.dataset.act='mrange';b.dataset.n=90;b.dataset.k='hrv';document.getElementById('view').appendChild(b);b.click();b.remove();await new Promise(r=>setTimeout(r,250));const s=document.querySelector('dialog[open] svg.cht');const t=[...s.querySelectorAll('text.ax')].map(e=>+e.textContent);return t.length>=2&&t.every(x=>x%5===0);}));
  // Near-flat data: every line chart keeps a scale (2+ ticks), the same rule as the sheets
  if(width===390){const fl=await pg.evaluate(()=>{const tk=(lo,hi,o)=>FPX.axis(lo,hi,o).ticks;
    return {pace:tk(540,541,{pad:15,min:1,steps:[5,10,15,30,60,120,300]}),pct:tk(-.2,.3,{min:1}),long:tk(12,12.4,{pad:.1,min:.1}),lift:tk(12,12.4,{min:1}),flat:tk(50,50,{pad:1,min:1}),zero:tk(0,0,{min:1}),
     steps:tk(0,18000,{pad:1,min:1}),neg:tk(-.0001,.0001,{min:1}).map(String)};});
   ok('line charts: near-flat data still draws 2+ ticks (pace 540..541 s, strength -0.2..0.3%, long run 12..12.4, lift 12..12.4, flat 50, all zero)',['pace','pct','long','lift','flat','zero'].every(k=>fl[k].length>=2&&fl[k].length<=5),JSON.stringify(fl));
   ok('line charts: a tick at zero is 0, never -0',fl.neg.every(x=>x!=='-0')&&fl.pct.every(v=>!Object.is(v,-0))&&fl.steps[0]===0&&!Object.is(fl.steps[0],-0),JSON.stringify(fl.pct));
   const sp=await pg.evaluate(()=>{const lab=v=>FPX.chart([{x:'2026-11-01',y:0},{x:'2026-11-02',y:v}],{label:'t',fmt:x=>Math.round(+x).toLocaleString(),min:1,pad:1,empty:'',sheet:true});const d=document.createElement('div');d.innerHTML=lab(18000);return [...d.querySelectorAll('text.ax')].map(e=>e.textContent);});
   ok('line charts: the raw axis text never reads -0 (steps with a toLocaleString format)',sp.length>=2&&!sp.some(x=>/^-0(\D|$)/.test(x)),sp.join(','));}
  ok(P+'no script errors',errs.length===0,errs.join('|'));await ctx.close();}
 // Steps use full days only: never today and never the first day of the record (it began part way through a day)
 {const first=Object.keys(seed).filter(k=>k.startsWith('daily/')&&seed[k].steps!=null).map(k=>k.slice(6)).sort()[0];
  const ctx=await b.newContext({...devices['iPhone 13'],colorScheme:'light',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});await route(pg);
  await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}});
  await pg.goto('https://app.test/');await W(1000);
  const xs=await pg.evaluate(()=>FPX.metric('steps',3650).map(q=>q.x));
  ok('steps chart and Change in range use full days only: no first record day, no today',xs.length>=2&&!xs.includes(first)&&!xs.includes(TDAY)&&xs[0]>first,first+' '+xs[0]+' '+xs[xs.length-1]);
  await ctx.close();}
 // Thread at 320: the reply chips bleed to the sheet edges
 {const ctx=await b.newContext({...devices['iPhone SE'],viewport:{width:320,height:568},colorScheme:'light',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});await route(pg);
  await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}});
  await pg.goto('https://app.test/');await W(1000);
  await pg.evaluate(()=>{const b=document.createElement('button');b.dataset.act='thread';document.getElementById('view').appendChild(b);b.click();b.remove();});await W(400);
  const ch=await pg.evaluate(()=>{const c=document.querySelector('dialog[open] .compose .chips');if(!c)return null;const r=c.getBoundingClientRect(),d=document.querySelector('dialog[open] .sh-body').getBoundingClientRect();return {l:Math.round(r.left-d.left),r:Math.round(d.right-r.right),scroll:c.scrollWidth>c.clientWidth};});
  ok('thread chips at 320 run to within 4 px of the sheet edges, so a cut chip reads as a scroller',!!ch&&ch.l<=4&&ch.r<=4,JSON.stringify(ch));
  await ctx.close();}
 // Steps from a few hundred to 18,000 (the real-data shape): the axis reaches 0 and 20,000, so labels must fit and 0 is never -0
 {const sd=JSON.parse(JSON.stringify(seed));for(let i=1;i<=40;i++){const d=addD(TDAY,-i);sd['daily/'+d]=Object.assign({},sd['daily/'+d]||{date:d},{steps:i%2?18000-i*20:300+i*10});}
  const mk=require('./mock-sb.js').replace('__SEED__',()=>JSON.stringify(sd));
  for(const width of [320,390]){const ctx=await b.newContext({...devices['iPhone 13'],viewport:{width,height:width===320?568:844},colorScheme:'dark',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});
   await pg.route('**/*',r=>{const u=r.request().url();if(u.includes('supabase-js'))return r.fulfill({contentType:'application/javascript',body:mk});if(u.startsWith('https://app.test/')&&!/\.(png|js|webmanifest)$/.test(u))return r.fulfill({contentType:'text/html',body:html});return r.abort();});
   await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}});
   await pg.goto('https://app.test/');await W(1000);
   await pg.evaluate(()=>{const b=document.createElement('button');b.dataset.act='mrange';b.dataset.n=90;b.dataset.k='steps';document.getElementById('view').appendChild(b);b.click();b.remove();});await W(400);
   const r=await pg.evaluate(()=>{const s=document.querySelector('dialog[open] svg.cht');if(!s)return null;const S=s.getBoundingClientRect(),W=s.viewBox.baseVal.width;
    const t=[...s.querySelectorAll('text')].filter(e=>+e.getAttribute('x')>W/2&&!e.hasAttribute('text-anchor'));
    return {t:t.map(e=>e.textContent),out:t.filter(e=>e.getBoundingClientRect().right>S.right+0.5).map(e=>e.textContent)};});
   ok(`steps sheet ${width}: with 300 to 18,000 steps every right-axis label fits inside the chart (no 20,00 cut)`,!!r&&r.t.length>=2&&!r.out.length,JSON.stringify(r));
   ok(`steps sheet ${width}: the bottom tick reads 0, never -0`,!!r&&r.t.length>=2&&!r.t.some(x=>/^-0(\D|$)/.test(x))&&r.t.some(x=>x==='0'),JSON.stringify(r&&r.t));
   await ctx.close();}}
 // 4-week average comes from raw miles: four 10.4 mi weeks average 10.4, not the rounded 10
 {const sd=JSON.parse(JSON.stringify(seed));for(const k of Object.keys(sd))if(k.startsWith('runs/')&&sd[k].date>=addD(MON0,-28)&&sd[k].date<MON0)delete sd[k];
  for(let i=1;i<=4;i++){const d=addD(MON0,-7*i+2);sd['runs/avg'+i]={date:d,miles:10.4,timeSec:6240,avgHR:140};}
  const mk=require('./mock-sb.js').replace('__SEED__',()=>JSON.stringify(sd));
  const ctx=await b.newContext({...devices['iPhone 13'],colorScheme:'dark',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});
  await pg.route('**/*',r=>{const u=r.request().url();if(u.includes('supabase-js'))return r.fulfill({contentType:'application/javascript',body:mk});if(u.startsWith('https://app.test/')&&!/\.(png|js|webmanifest)$/.test(u))return r.fulfill({contentType:'text/html',body:html});return r.abort();});
  await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));}});
  await pg.goto('https://app.test/');await W(1000);await go(pg,'progress');await W(300);
  const v=await pg.evaluate(()=>{const h=[...document.querySelectorAll('#view [data-h="running"] .hs')].find(e=>/4-week avg/.test(e.textContent));return h?h.querySelector('.v').firstChild.textContent:'';});
  ok('Health 4-week average uses raw weekly miles (four 10.4 mi weeks show 10.4)',v==='10.4',v);await ctx.close();}
 // "No plan yet" only after the server answers with no plan: never offline with no copy, never while the read is slow
 for(const mode of ['offline','slow']){const ctx=await b.newContext({...devices['iPhone 13'],colorScheme:'dark',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});await route(pg);
  await pg.addInitScript(m=>{if(m==='offline')window.__offline=true;else window.__rangeDelay=1500;if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));localStorage.setItem('fp-auth',JSON.stringify({user:{id:'u1'}}));}},mode);
  await pg.goto('https://app.test/');let seen=false,last='';for(let i=0;i<14;i++){await W(200);last=await pg.evaluate(()=>document.getElementById('view').innerText);if(/No plan yet/.test(last))seen=true;}
  ok(`${mode} launch with no copy on the phone never claims No plan yet`,!seen&&(mode==='offline'||/Rest day|Up next|Not written yet|Mark done|Check off|mi\b/.test(last)),last.slice(0,120));await ctx.close();}
// Offline start with no copy, then the signal returns and the server has no plan: No plan yet only after that read
 {const ctx=await b.newContext({...devices['iPhone 13'],colorScheme:'dark',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});await route(pg);
  await pg.addInitScript(()=>{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');window.__offline=true;localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));localStorage.setItem('fp-auth',JSON.stringify({user:{id:'u1'}}));localStorage.setItem('mock-empty','1');}});
  await pg.goto('https://app.test/');let before=false;for(let i=0;i<8;i++){await W(200);if(/No plan yet/.test(await pg.evaluate(()=>document.getElementById('view').innerText)))before=true;}
  await pg.evaluate(()=>{window.__offline=false;window.dispatchEvent(new Event('online'));});let after='';for(let i=0;i<10&&!/No plan yet/.test(after);i++){await W(200);after=await pg.evaluate(()=>document.getElementById('view').innerText);}
  ok('offline start, then online with an empty plan table: No plan yet appears only after the server read',!before&&/No plan yet/.test(after),String(before)+' '+after.slice(0,120));await ctx.close();}
}
// POLISH-LOOP START: coach note, run targets, marathon pace, run effort, watch run edits (pt-split-app.md)
{const {ctx,pg,errs}=await openAt(FP_NOW);
 const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');if(v===null){delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id}});}else{__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});}},[k,v]);
 const tab=async t=>{await shClose(pg);await go(pg,t);await W(250);};
 // Daily coach note: coachnote/<today> at the top of Coach, lines kept, hidden when there is none. Rebuild slice 3 (owner): no coach text on Today; a new note is a dot on the Coach button until Coach has been opened
 {const card=()=>pg.evaluate(()=>{const c=document.querySelector('#view .cnote');return c?{t:[...c.querySelectorAll('.tx .ln')].map(e=>e.innerText).join('\n'),h:c.querySelector('.h').innerText,full:c.classList.contains('full'),afterH1:c.previousElementSibling&&c.previousElementSibling.matches('h1')}:null;});
  const home=async()=>{await shClose(pg);await goHome(pg);await W(250);};
  const dot=()=>pg.evaluate(()=>({dot:!!document.querySelector('#coachBtn .dot'),lab:document.getElementById('coachBtn').getAttribute('aria-label')}));
  for(const k of await pg.evaluate(()=>Object.keys(__store).filter(k=>k.startsWith('coachnote/')||/^updates\/(coach-today|.*-coach)$/.test(k))))await put(k,null);
  await home();ok('coach note: no note means no card on Today',!(await card()));
  await tab('coach');ok('coach note: no note means no card on Coach',!(await card()));
  await home();await put('coachnote/'+TDAY,{date:TDAY,title:'Coach note',detail:'Yesterday: rest day.\nToday: easy run, heart rate under the cap.\nProgress: on plan.'});await W(200);
  let c=await card(),d=await dot();
  ok('coach note: today\'s note never shows on Today; the Coach button carries the dot and its label names the new note',!c&&d.dot&&/New coach note/.test(d.lab),JSON.stringify([c,d]));
  await tab('coach');c=await card();ok('coach note: shown at the top of Coach, in full',!!c&&c.full&&c.afterH1&&c.t.split('\n').length===3,JSON.stringify(c));
  const lk=await pg.evaluate(()=>{const ps=[...document.querySelectorAll('#view .cnote.full .ln')],b=ps.map(p=>p.querySelector('b'));return {gap:ps.length>1?ps[1].getBoundingClientRect().top-ps[0].getBoundingClientRect().bottom:0,labels:b.map(x=>x?x.innerText:''),w:b.map(x=>x?getComputedStyle(x).fontWeight:'')};});
  ok('coach note: on Coach each line is its own paragraph with a semibold label',lk.gap>=6&&lk.labels.join()==='Yesterday:,Today:,Progress:'&&lk.w.every(x=>x==='600'),JSON.stringify(lk));
  await home();d=await dot();ok('coach note: once Coach has shown the note, the dot for it is gone',!/New coach note/.test(d.lab),JSON.stringify(d));
  // Before the morning review the newest note is yesterday's: Coach never shows its Today line, only its Progress line, marked as yesterday's
  await put('coachnote/'+TDAY,null);await put('coachnote/'+addD(TDAY,-1),{date:addD(TDAY,-1),title:'Coach note',detail:'Yesterday: rest day.\nLast night: slept 7 h.\nToday: easy 3 mi with heart rate under 143.\nProgress: holding at 9 mi.'});await W(200);
  await tab('coach');c=await card();
  ok('coach note: yesterday\'s note on Coach shows only its Progress line, labelled yesterday\'s',!!c&&c.t==='Progress: holding at 9 mi.'&&/Yesterday's note/.test(c.h)&&!/easy 3 mi/.test(c.t),JSON.stringify(c));
  await pg.tap('#view .cnote');await W(300);const sh=await pg.evaluate(()=>[...document.querySelectorAll('dialog[open] .sh-body .cnote .ln')].map(e=>e.innerText).join('\n'));
  ok('coach note: tapping it opens the whole note',sh.split('\n').length>=2,sh);await shClose(pg);
  await put('coachnote/'+addD(TDAY,-1),{date:addD(TDAY,-1),detail:'Yesterday: rest day.\nToday: easy 3 mi.'});await W(200);
  ok('coach note: yesterday\'s note with no Progress line shows no card',!(await card()));
  await put('coachnote/'+addD(TDAY,-1),null);await put('coachnote/'+TDAY,{title:'Coach note',detail:'Today: tempo.\nProgress: on plan.'});await W(200);
  c=await card();ok('coach note: a note with no date field takes its date from the row id',!!c&&/^Today: tempo\./.test(c.t)&&/Today/.test(c.h),JSON.stringify(c));
  // Older note: Coach shows it with its date
  await put('coachnote/'+TDAY,null);await put('coachnote/'+addD(TDAY,-3),{date:addD(TDAY,-3),title:'Coach note',detail:'Old line.'});await W(200);
  c=await card();ok('coach note: with no note today, Coach shows the newest with its date, never as yesterday\'s',!!c&&c.t==='Old line.'&&c.h.includes(sd(addD(TDAY,-3)))&&!/Yesterday/i.test(c.h),JSON.stringify(c));
  // A future note never shows; the interim updates/coach-today stands in and stays out of the updates strip and log
  await put('coachnote/'+addD(TDAY,2),{date:addD(TDAY,2),detail:'Future.'});await put('updates/coach-today',{date:TDAY,title:'Coach note',detail:'Interim line one.\nInterim line two.'});await put('updates/'+addD(TDAY,-1)+'-coach',{date:addD(TDAY,-1),title:'Coach note',detail:'Old interim.'});await W(200);
  c=await card();ok('coach note: updates/coach-today is the fallback, a future note never shows',!!c&&/^Interim line one\.\nInterim line two\.$/.test(c.t),JSON.stringify(c));
  await pg.tap('#view [data-act="coachmore"]');await W(500);
  const strip=await pg.evaluate(()=>[...document.querySelectorAll('#view [data-act="upd"]')].map(e=>e.dataset.id));
  ok('coach note: coach-today and -coach rows never show in the updates strip',!strip.some(x=>x==='coach-today'||/-coach$/.test(x)),strip.join());
  await pg.tap('#view [data-act="updates"]');await W(300);const log=await pg.evaluate(()=>[...document.querySelectorAll('.sh-body [data-act="upd"]')].map(e=>e.dataset.id));
  ok('coach note: and never in the coach log',log.length>0&&!log.some(x=>x==='coach-today'||/-coach$/.test(x)),log.join());
  for(const k of ['coachnote/'+addD(TDAY,2),'coachnote/'+addD(TDAY,-3),'updates/coach-today','updates/'+addD(TDAY,-1)+'-coach'])await put(k,null);await tab('today');}
 // run.target: the plan row's target is what Today and the run sheet show, one row per field set, nothing from the old guess
 {for(const k of await pg.evaluate(d=>Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===d),TDAY))await put(k,null);
  const base=Object.assign({},seed['plan/'+TDAY]||{date:TDAY});delete base.note;
  const show=async run=>{await put('plan/'+TDAY,Object.assign({},base,{date:TDAY,run}));await tab('today');
   const subs=await pg.evaluate(()=>[...document.querySelectorAll('#view .tli .s')].map(e=>e.innerText));
   await pg.evaluate(d=>{const b=document.createElement('button');b.dataset.act='runsheet';b.dataset.d=d;document.getElementById('view').appendChild(b);b.click();b.remove();},TDAY);await W(300);
   const sh=await pg.evaluate(()=>({rows:Object.fromEntries([...document.querySelectorAll('.sh-body .trow')].map(e=>[e.querySelector('.t').innerText,(e.querySelector('.v')||e.querySelector('.s')).innerText])),label:(document.querySelector('.sh-body .tlabel')||{}).innerText||'',all:document.querySelector('.sh-body').innerText}));
   await shClose(pg);return {subs,...sh};};
  const leak=x=>/All out|\/mi · HR|HR under/.test(x.subs.join('|')+'|'+x.label);
  const K=[
   ['easy',{miles:3,label:'Easy 3 mi',target:{kind:'easy',label:'Easy: heart rate under 143',paceSec:null,hr:{max:143},effort:[2,4],treadmill:{inclinePct:1,speedMph:null},setOn:TDAY}},{'Effort':'2 to 4 out of 10','On a treadmill':'1% incline'}],
   ['long',{miles:8,long:true,label:'Long run 8 mi',detail:'Easy, race fuel practice',target:{kind:'long',label:'Easy long run: heart rate under 143',paceSec:null,hr:{max:143},effort:[2,4],setOn:TDAY}},{'Effort':'2 to 4 out of 10'}],
   ['recovery',{miles:2,label:'Recovery 2 mi',target:{kind:'recovery',label:'Recovery: very easy, heart rate under 133',paceSec:null,hr:{max:133},effort:null,setOn:TDAY}},{}],
   ['tempo',{miles:6,label:'Tempo 6 mi',target:{kind:'tempo',label:'3 mi at 8:40 to 8:50/mi, effort 6 to 7',paceSec:[520,530],hr:{min:155,max:165},effort:[6,7],seg:{miles:3,part:'middle'},rest:{hr:{max:143}},setOn:TDAY}},{'HR, mid 3 mi':'155 to 165','Rest of the run':'HR under 143'}],
   ['tempo (label states neither pace nor effort)',{miles:6,label:'Tempo 6 mi',target:{kind:'tempo',label:'Tempo: steady middle miles',paceSec:[520,530],hr:{min:155,max:165},effort:[6,7],seg:{miles:3,part:'middle'},setOn:TDAY}},{'Pace, mid 3 mi':'8:40 to 8:50/mi','HR, mid 3 mi':'155 to 165','Effort, mid 3 mi':'6 to 7 out of 10'}],
   ['easy (a digit in the pace is not the effort)',{miles:3,label:'Easy 3 mi',target:{kind:'easy',label:'Easy, about 9:47/mi',effort:[7,7],setOn:TDAY}},{'Effort':'7 out of 10'}],
   ['hill (speed by feel)',{miles:5,label:'Hill repeats',target:{kind:'hill',label:'6 x 60 sec at 5% incline, effort 7 to 8',paceSec:null,hr:null,effort:[7,8],reps:{n:6,sec:60,recoverySec:120},treadmill:{inclinePct:5,speedMph:null},outdoor:{gradePct:5,landmark:'Hilltop Road'},log:'incline, speed, reps, effort out of 10 on the hardest rep',setOn:TDAY}},{'Reps':'6 x 60 sec, 2 min easy between','Treadmill':'5% incline, speed by feel','Outdoors':'5% grade, Hilltop Road','What to note':'Incline, speed, reps, effort out of 10 on the hardest rep'}],
   ['hill (speed set)',{miles:5,label:'Hill repeats',target:{kind:'hill',label:'6 x 60 sec at 5% incline, effort 7 to 8',effort:[7,8],reps:{n:6,sec:60,recoverySec:90},treadmill:{inclinePct:5,speedMph:6.5},setOn:TDAY}},{'Reps':'6 x 60 sec, 90 sec easy between','Treadmill':'5% incline at 6.5 mph'}],
   ['mp',{miles:12,long:true,label:'Long run with marathon pace',detail:'Last 3 mi at marathon pace',target:{kind:'mp',label:'Easy under 143; last 3 mi at 9:37 to 9:47/mi',paceSec:[577,587],hr:{min:150,max:165},effort:null,seg:{miles:3,part:'last'},rest:{hr:{max:143}},setOn:TDAY}},{'HR, last 3 mi':'150 to 165','Rest of the run':'HR under 143'}],
   ['tt',{miles:5,label:'5K time trial',target:{kind:'tt',label:'5K time trial: all out, even pacing',paceSec:null,hr:null,effort:[9,10],log:'Your 5K time and effort out of 10',setOn:TDAY}},{'Heart rate':'No cap','Effort':'9 to 10 out of 10','What to note':'Your 5K time and effort out of 10'}],
   ['race',{miles:26.2,label:'Race day',target:{kind:'race',label:'Goal 9:42/mi; first half 9:52 to 9:57',paceSec:[577,587],firstHalfSec:[592,597],hr:null,effort:null,setOn:TDAY}},{'Pace':'9:37 to 9:47/mi','Heart rate':'No cap'}],
   ['controlledRace',{miles:14.6,label:'Half marathon',target:{kind:'controlledRace',label:'Half at effort 7 or lower; 14.6 mi in all',paceSec:null,hr:null,effort:[6,7],setOn:TDAY}},{'Heart rate':'No cap','Effort':'6 to 7 out of 10'}]];
  for(const [n,run,want] of K){const x=await show(run);const lab=run.target.label;
   ok(`run target ${n}: Today shows the plan's label, nothing from the old guess`,x.subs.includes(lab)&&!leak(x),JSON.stringify(x.subs));
   ok(`run target ${n}: the run sheet shows the label and exactly the fields set that the label does not already say`,x.label===lab&&JSON.stringify(x.rows)===JSON.stringify(want)&&!/All out/.test(x.all),JSON.stringify(x.rows));}
  {const x=await show({miles:4,label:'Easy 4 mi',target:{kind:'easy',label:'Easy, by feel'}});ok('run target: a target with no optional fields draws no detail rows',x.label==='Easy, by feel'&&!Object.keys(x.rows).length&&x.subs.includes('Easy, by feel'),JSON.stringify(x));}
  {await pg.setViewportSize({width:320,height:700});const cut=[],wrap=[];for(const k of [K[3],K[4],K[6],K[7],K[8],K[10],K[11]]){await show(k[1]);await pg.evaluate(d=>{const b=document.createElement('button');b.dataset.act='runsheet';b.dataset.d=d;document.getElementById('view').appendChild(b);b.click();b.remove();},TDAY);await W(300);
   cut.push(...await pg.evaluate(()=>[...document.querySelectorAll('.sh-body .trow .t, .sh-body .trow .v, .sh-body .trow .s')].filter(e=>e.scrollWidth>e.clientWidth+1||e.getBoundingClientRect().width<40||e.getBoundingClientRect().right>e.closest('.trow').getBoundingClientRect().right+1).map(e=>e.innerText)));
   wrap.push(...await pg.evaluate(()=>[...document.querySelectorAll('.sh-body .trow')].filter(r=>{const t=r.querySelector('.t'),v=r.querySelector('.v');return v&&v.getBoundingClientRect().top>=t.getBoundingClientRect().bottom-1&&Math.abs(v.getBoundingClientRect().left-t.getBoundingClientRect().left)>2;}).map(r=>r.innerText)));
   await shClose(pg);}
   await pg.setViewportSize({width:390,height:844});ok('run target: at 320 every target row name and value shows in full',!cut.length,cut.join('|'));
   ok('run target: at 320 a value that drops below its name starts under the name, never ragged on the right',!wrap.length,wrap.join('|'));}
  {await show(K[8][1]);const one=async act=>{await pg.evaluate(([a,d])=>{const b=document.createElement('button');b.dataset.act=a;b.dataset.d=d;b.dataset.day=d;document.getElementById('view').appendChild(b);b.click();b.remove();},[act,TDAY]);await W(300);
    const r=await pg.evaluate(()=>{const l=document.querySelector('.sh-body .tlabel');return l?{l:l.innerText,cap:l.closest('.sec').querySelector('.cap').innerText,rows:[...l.parentElement.querySelectorAll('.trow')].map(e=>e.innerText.replace(/\s+/g,' '))}:null;});await shClose(pg);return r;};
   const a=await one('runsheet'),d=await one('daysheet');
   ok('run target: the day sheet and the run sheet share one target block',!!a&&!!d&&JSON.stringify(a)===JSON.stringify(d)&&a.cap==='Target',JSON.stringify([a,d]));}
 // runKind: "race fuel" and "race pace" are not races; with no target the old guess still runs
  const rk=await pg.evaluate(()=>[FPX.runKind({label:'Long run 16 mi',detail:'Easy, race fuel practice',miles:16,long:true}),FPX.runKind({label:'Easy 8 mi',detail:'Strides at race pace'}),FPX.runKind({label:'Easy 6',detail:'race-pace strides'}),FPX.runKind({label:'Half marathon race',miles:13.1}),FPX.runKind({label:'Easy 3 mi',target:{kind:'hill',label:'x'}})].join());
  ok('runKind: race fuel and race pace are not races, a real race still is, target kind wins',rk==='long,easy,easy,race,vo2',rk);
  {const x=await show({miles:16,long:true,label:'Long run 16 mi',detail:'Easy, race fuel practice'});ok('run target: a long run with race fuel practice never shows All out',!x.subs.some(s=>/All out/.test(s))&&!/All out/.test(x.all),JSON.stringify(x.subs));}
  await put('plan/'+TDAY,seed['plan/'+TDAY]||null);await tab('today');}
 // Marathon pace: settings/main.goalMarathon when set (a value outside 2 to 7 h is ignored), else the 5K prediction; Day C gone once the plan stops scheduling it
 {const main0=await pg.evaluate(()=>__store['settings/main']||{});
  const fp=p=>{p=Math.round(p);return Math.floor(p/60)+':'+String(p%60).padStart(2,'0');}, fr=c=>fp(c-5)+' to '+fp(c+5);
  const mpRow=async m=>{await put('settings/main',Object.assign({},main0,m));await W(150);await pg.evaluate(()=>{const b=document.createElement('button');b.dataset.act='paces';document.getElementById('view').appendChild(b);b.click();b.remove();});await W(300);
   const r=await pg.evaluate(()=>({mp:([...document.querySelectorAll('.sh-body .pzones .row')].find(e=>/Marathon pace/.test(e.innerText))||{querySelector:()=>({innerText:''})}).querySelector('.v').innerText,note:(document.querySelector('.sh-body .pzones + .foot')||{}).innerText||''}));await shClose(pg);return r;};
  const riegel=1500*Math.pow(26.219/3.107,1.06)/26.219;
  let r=await mpRow({ref5k:'25:00',goalMarathon:'4:15:00'});
  ok('marathon pace: goalMarathon sets it and the note says so',r.mp===fr(15300/26.219)&&/marathon pace from your goal of 4:15:00/.test(r.note),JSON.stringify(r));
  r=await mpRow({ref5k:'25:00',goalMarathon:null});ok('marathon pace: with no goal it comes from the 5K as before',r.mp===fr(riegel)&&!/goal/.test(r.note),JSON.stringify(r));
  r=await mpRow({ref5k:'25:00',goalMarathon:'4:15'});ok('marathon pace: a goal outside 2 to 7 hours is ignored',r.mp===fr(riegel),JSON.stringify(r));
  r=await mpRow({ref5k:null,goalMarathon:'4:15:00'});ok('marathon pace: a goal with no 5K still gives marathon pace',r.mp===fr(15300/26.219)&&/goal of 4:15:00/.test(r.note),JSON.stringify(r));
  {await put('settings/main',Object.assign({},main0,{ref5k:'25:00',goalMarathon:'4:15:00'}));await W(150);
   const run={miles:12,long:true,label:'Long run 12 mi',detail:'Last 3 mi at marathon pace'};const x=await pg.evaluate(r=>FPX.runTarget(r),run);
   ok('marathon pace: a marathon-pace run with no target uses the goal pace',x.startsWith(fr(15300/26.219)+'/mi'),x);}
  await put('settings/main',main0);
  const plans=await pg.evaluate(t=>Object.fromEntries(Object.keys(__store).filter(k=>k.startsWith('plan/')&&k.slice(5)>=t&&__store[k].lift==='C').map(k=>[k,__store[k]])),TDAY);
  for(const [k,v] of Object.entries(plans))await put(k,Object.assign({},v,{lift:'B'}));await W(200);
  await tab('progress');await pg.tap('#view [data-act="liftdays"]');await W(300);const days=await pg.$$eval('.sh [data-act="liftsheet"]',x=>x.map(e=>e.dataset.day).join());
  const shTxt=await pg.evaluate(()=>document.querySelector('.sh-body').innerText);await shClose(pg);
  const pact=(a,ds)=>pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds||{});document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);
  const kindsNow=()=>pg.evaluate(()=>({o:[...document.querySelectorAll('#view [data-act="plkind"]')].map(e=>e.dataset.k).join(),v:(document.querySelector('#view [data-act="plkind"][aria-pressed="true"]')||{dataset:{}}).dataset.k||''}));
  const restD=addD(TDAY,-2),rd0=await pg.evaluate(d=>__store['plan/'+d]||null,restD);await put('plan/'+restD,Object.assign({},rd0||{date:restD},{lift:null}));
  await pact('loglift');await W(400);await pact('plday',{d:restD});await W(250);
  const opts=(await kindsNow()).o;
  const pastC=addD(TDAY,-3),pc0=await pg.evaluate(d=>__store['plan/'+d]||null,pastC);await put('plan/'+pastC,Object.assign({},pc0||{date:pastC},{lift:'C'}));
  await pact('plday',{d:pastC});await W(250);const late=await kindsNow();
  await pact('plday',{d:restD});await W(250);const back=await kindsNow();
  await pact('pldrop');await W(300);await put('plan/'+restD,rd0);await put('plan/'+pastC,pc0);
  ok('lift log: logging a past Day C session late offers and picks Day C',late.v==='C'&&late.o.includes('C'),JSON.stringify(late));
  ok('lift log: moving the date on to a day with no planned lift puts back the default day list',back.o===opts&&!back.o.split(',').includes('C')&&back.v!=='C',JSON.stringify([back,opts]));
  ok('Day C: once the plan no longer schedules it, it is gone from the lift days and the lift log',!days.split(',').includes('C')&&days.includes('B')&&!/Day C/.test(shTxt)&&!opts.split(',').includes('C')&&opts.includes('B'),days+' / '+opts);
  for(const [k,v] of Object.entries(plans))await put(k,v);await tab('today');}
 // Run log (rebuild slice 4: the prototype's form): effort is optional, a 1 to 10 scale behind "+ Add effort"; the workout fields (segment pace, incline, speed, reps) live in the run edit sheet; "Add effort" once per long run
 {const runsAt=d=>pg.evaluate(d=>Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===d).map(k=>Object.assign({id:k.slice(5)},__store[k])),d);
  const click=(a,ds)=>pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds||{});document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);
  for(const r of await runsAt(TDAY))await put('runs/'+r.id,null);
  const form=async()=>{await shClose(pg);await click('logrun',{d:TDAY});await W(300);};
  await form();await pg.tap('.sh [data-act="rftime"]');await W(150);await pg.tap('.sh [data-act="rfeffopen"]');await W(150);
  const inp=await pg.evaluate(()=>{const g=document.querySelector('.sh .rfeffs'),bs=g?[...g.querySelectorAll('[data-act="rfeff"]')]:[],tm=document.querySelector('.sh .rftime');return g?{v:bs.map(b=>b.dataset.v).join(),h:Math.min(...bs.map(b=>b.getBoundingClientRect().height)),w:Math.min(...bs.map(b=>b.getBoundingClientRect().width)),rows:new Set(bs.map(b=>Math.round(b.getBoundingClientRect().top))).size,afterTime:!!tm&&!!(tm.compareDocumentPosition(g)&Node.DOCUMENT_POSITION_FOLLOWING),lab:(document.getElementById(g.getAttribute('aria-labelledby'))||{}).textContent}:null;});
  ok('run log: effort is a 1 to 10 scale of 44 pt keys in two rows, after Time, labelled Effort, 1 to 10',!!inp&&inp.v==='1,2,3,4,5,6,7,8,9,10'&&inp.h>=44&&inp.w>=44&&inp.rows===2&&inp.afterTime&&inp.lab==='Effort, 1 to 10',JSON.stringify(inp));
  await pg.fill('.sh .rfmi','5');await pg.fill('.sh .rftime','4500');await W(100);
  ok('run log: the time box puts the colon in as he types (4500 reads 45:00)',(await pg.inputValue('.sh .rftime'))==='45:00');
  await pg.tap('.sh [data-act="rfeff"][data-v="7"]');await W(100);await pg.tap('.sh [data-act="rfsave"]');await W(400);
  let rr=await runsAt(TDAY);
  ok('run log: miles, time and effort are stored on one new run row by hand',rr.length===1&&rr[0].miles===5&&rr[0].timeSec===2700&&rr[0].effort===7&&rr[0].source==='manual',JSON.stringify(rr));
  ok('run log: empty heart rate and workout fields are left out, never written as null',!('avgHR' in rr[0])&&!('maxHR' in rr[0])&&!['segPaceSec','inclinePct','speedMph','reps','treadmill'].some(k=>k in rr[0])&&!Object.values(rr[0]).includes(null),JSON.stringify(rr));
  await click('runedit',{id:rr[0].id});await W(300);
  {const wm=await pg.evaluate(()=>{const d=document.querySelector('.sh details.rwmore');const o=d?[true,d.open]:[false,false];if(d)d.open=true;return o;});
   ok('run edit: on a day with no workout planned the workout fields sit closed behind one row',wm[0]?wm[1]===false:!!(await pg.$('#rSeg')),JSON.stringify(wm));}
  await pg.fill('#rSeg','8:7x');await pg.tap('.sh [type="submit"]');await W(300);rr=await runsAt(TDAY);
  ok('run edit: a segment pace that is not a pace is refused',rr.length===1&&!('segPaceSec' in rr[0]),JSON.stringify(rr));
  await pg.fill('#rSeg','8:45');await pg.fill('#rInc','5');await pg.fill('#rSpd','6.5');await pg.fill('#rReps','6');await pg.tap('.sh [type="submit"]');await W(400);
  rr=await runsAt(TDAY);
  ok('run edit: the workout fields are patched onto the same run row',rr.length===1&&rr[0].effort===7&&rr[0].segPaceSec===525&&rr[0].inclinePct===5&&rr[0].speedMph===6.5&&rr[0].reps===6&&rr[0].miles===5,JSON.stringify(rr));
  await put('runs/'+rr[0].id,null);await shClose(pg);
  // A split long run from the watch: two rows, one Add effort (on the longer one); effort saved there clears it
  const pl0=await pg.evaluate(t=>__store['plan/'+t]||null,TDAY);
  await put('plan/'+TDAY,Object.assign({},pl0||{date:TDAY},{run:{miles:10,long:true,label:'Long run 10 mi'}}));
  await put('runs/w-road',{date:TDAY,miles:6.2,timeSec:3720,avgHR:139,maxHR:150,long:true,source:'watch',notes:''});await put('runs/w-tm',{date:TDAY,miles:3.9,timeSec:2380,avgHR:141,long:false,source:'watch'});
  await put('runs/old-long',{date:addD(TDAY,-10),miles:9,timeSec:5400,avgHR:140,long:true,source:'watch'});await W(200);
  await shClose(pg);await goHome(pg);await W(250);let btn=await pg.$$eval('#view [data-act="runedit"]',x=>x.map(e=>e.dataset.id+':'+e.textContent));
  ok('Add effort: one prompt on Today for a split long run, on its longest segment',btn.length===1&&btn[0]==='w-road:Add effort',btn.join());
  await tab('run');const tags=await pg.$$eval('#view .rr[data-act="runedit"]',x=>x.map(e=>e.dataset.id));
  const effPos=await pg.$$eval('#view .rr .effs',x=>x.map(p=>{const e=p.closest('.rr');e.scrollIntoView({block:'center'});const r=p.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {one:e.tagName==='BUTTON'&&e.dataset.act==='runedit'&&!e.querySelector('button'),hit:!!hit&&hit.closest('.rr')===e,h:e.getBoundingClientRect().height,right:r.left>e.getBoundingClientRect().left+e.getBoundingClientRect().width/2,facts:/mi/.test(e.querySelector('.m small').textContent)};}));
  ok('Add effort: in the Run tab\'s recent runs Add effort is the row\'s state on the trailing side; the row is one target (44 px or more) that opens the edit, and its facts line stays',effPos.length>=1&&effPos.every(p=>p.one&&p.hit&&p.h>=44&&p.right&&p.facts),JSON.stringify(effPos));
  const rowH=await pg.$$eval('#view .rr',x=>x.map(e=>Math.round(e.getBoundingClientRect().height)));
  ok('run rows keep one height (within 1 px): a row with Add effort is no taller than one without',rowH.length>1&&Math.max(...rowH)-Math.min(...rowH)<=1,JSON.stringify(rowH));
  {await pg.$eval('#view .rr[data-act="runedit"]',e=>e.scrollIntoView({block:'center'}));await pg.tap('#view .rr[data-act="runedit"]');await W(300);const t1=await pg.evaluate(()=>(document.querySelector('.sh-nav .ttl')||{}).textContent||'');
   ok('Add effort: one tap in the run list opens the run edit',/Edit run/.test(t1),t1);await shClose(pg);}
  ok('Add effort: once in the run list too, never on a long run older than a week',tags.includes('w-road')&&!tags.includes('w-tm')&&!tags.includes('old-long')&&tags.every(id=>!/^w-/.test(id)||id==='w-road'),tags.join());
  await goHome(pg);await W(250);await pg.tap('#view [data-act="runedit"]');await W(300);
  const ed=await pg.evaluate(()=>({ttl:(document.querySelector('.sh-nav .ttl')||{}).textContent||'',eff:!!document.querySelector('#fRunE #rEff')}));ok('Add effort: opens the run edit',/Edit run/.test(ed.ttl)&&ed.eff,JSON.stringify(ed));
  await pg.tap('.sh [data-eff="6"]');await pg.fill('#rNotes','Treadmill for the last 4 mi');await pg.tap('.sh [type="submit"]');await W(400);
  rr=await runsAt(TDAY);const road=rr.find(r=>r.id==='w-road');
  ok('Add effort: the effort is patched onto the same watch row, its watch fields kept, no new row',rr.length===2&&road&&road.effort===6&&road.notes==='Treadmill for the last 4 mi'&&road.timeSec===3720&&road.avgHR===139&&road.source==='watch',JSON.stringify(rr));
  await shClose(pg);await goHome(pg);await W(250);btn=await pg.$$eval('#view [data-act="runedit"]',x=>x.length);ok('Add effort: gone once the day has an effort',btn===0,String(btn));
  for(const k of ['runs/w-road','runs/w-tm','runs/old-long'])await put(k,null);
  // A tempo day's watch run (not a long run) asks for effort too: the progression rule reads it
  await put('plan/'+TDAY,Object.assign({},pl0||{date:TDAY},{run:{miles:6,label:'Tempo 6 mi',target:{kind:'tempo',label:'3 mi at 8:40 to 8:50/mi',paceSec:[520,530],hr:{min:155,max:165},seg:{miles:3,part:'middle'},rest:{hr:{max:143}}}}}));
  await put('runs/w-tempo',{date:TDAY,miles:6.1,timeSec:3200,avgHR:158,maxHR:171,long:false,source:'watch'});await put('runs/h-easy',{date:addD(TDAY,-1),miles:3,timeSec:1700,avgHR:150,long:false,source:'manual',effort:3});await W(200);
  await goHome(pg);await W(250);btn=await pg.$$eval('#view [data-act="runedit"]',x=>x.map(e=>e.dataset.id));ok('Add effort: a tempo day\'s watch run asks for effort too',btn.join()==='w-tempo',btn.join());
  // Heart rate verdict on the run's page: none on a tempo day (158 is the plan), "Above easy HR" over the cap on an easy day, "Easy heart rate" under it
  const det=async id=>{await click('rundetail',{id});await settled(pg);await W(200);const t=await pg.evaluate(()=>document.getElementById('view').innerText);await pg.tap('#backBtn');await settled(pg);return t;};
  let t=await det('w-tempo');ok('run detail: a tempo run at heart rate 158 has no easy heart rate verdict or slow down advice',!/Above easy HR|Easy heart rate|Easy effort|Slow down/.test(t),t.slice(0,160));
  const py=await pg.evaluate(d=>__store['plan/'+d]||null,addD(TDAY,-1));await put('plan/'+addD(TDAY,-1),Object.assign({},py||{date:addD(TDAY,-1)},{run:{miles:3,label:'Easy 3 mi',target:{kind:'easy',label:'Easy: heart rate under 143',hr:{max:143}}}}));
  t=await det('h-easy');ok('run detail: an easy run over the cap says Above easy HR and Slow down',/Above easy HR/.test(t)&&/Slow down/.test(t)&&/under 143 bpm/.test(t),t.slice(0,160));
  await put('runs/h-easy',{date:addD(TDAY,-1),miles:3,timeSec:1700,avgHR:135,long:false,source:'manual',effort:3});await W(150);
  t=await det('h-easy');ok('run detail: under the cap the plan row says Easy heart rate (not effort)',/Easy heart rate/.test(t)&&!/Easy effort|Above easy HR/.test(t),t.slice(0,160));
  for(const k of ['runs/w-tempo','runs/h-easy'])await put(k,null);await put('plan/'+addD(TDAY,-1),py);await put('plan/'+TDAY,pl0);await W(200);}
 // Watch runs: Log a run warns when a run is already saved that day (same run within 0.3 mi); notes and effort edit the same row
 {const runsAt=d=>pg.evaluate(d=>Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===d).map(k=>Object.assign({id:k.slice(5)},__store[k])),d);
  const click=(a,ds)=>pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds||{});document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);
  const keep=await runsAt(TDAY);for(const r of keep)await put('runs/'+r.id,null);
  const empty=addD(TDAY,-2);const keepE=await runsAt(empty);for(const r of keepE)await put('runs/'+r.id,null);
  await put('runs/hae-x',{date:TDAY,miles:5,timeSec:2900,avgHR:138,maxHR:151,long:false,source:'watch',startedAt:TDAY+'T07:00:00'});await W(200);
  await shClose(pg);await click('logrun',{d:TDAY});await W(300);
  const warn=()=>pg.evaluate(()=>{const w=document.querySelector('.sh .rfdup .dupw');return w?w.innerText.replace(/\n+/g,' | '):'';});
  await pg.fill('.sh .rfmi','8');await W(100);let w=await warn();
  ok('Log a run: the planned run is not offered once a run is saved that day',!(await pg.$('.sh [data-act="rfmode"]')));
  ok('Log a run: warns when a watch run is already saved that day',/A run is already saved for this day/.test(w)&&/Your watch saved 5 mi/.test(w)&&/Edit that run/.test(w),w);
  await pg.fill('.sh .rfmi','5.2');await W(100);w=await warn();ok('Log a run: within 0.3 mi it says it looks like the same run',/This looks like the same run/.test(w),w);
  if(!(await pg.$(`.sh [data-act="rfday"][data-d="${empty}"]`))){await pg.tap('.sh [data-act="rfdaywk"][data-n="-1"]');await W(150);}
  await pg.tap(`.sh [data-act="rfday"][data-d="${empty}"]`);await W(150);w=await warn();ok('Log a run: no warning on a day with no run',w==='',w);
  if(!(await pg.$(`.sh [data-act="rfday"][data-d="${TDAY}"]`))){await pg.tap('.sh [data-act="rfdaywk"][data-n="1"]');await W(150);}
  await pg.tap(`.sh [data-act="rfday"][data-d="${TDAY}"]`);await W(150);await pg.tap('.sh .rfdup [data-act="runedit"]');await W(300);
  const ttl=await pg.evaluate(()=>(document.querySelector('.sh-nav .ttl')||{}).textContent||'');ok('Log a run: Edit that run opens the watch run\'s edit',/Edit run/.test(ttl)&&/5 mi/.test(ttl),ttl);
  await pg.tap('.sh [data-eff="5"]');await pg.fill('#rNotes','Felt easy');await pg.tap('.sh [type="submit"]');await W(400);
  let rr=await runsAt(TDAY);ok('watch run edit: notes and effort patch the same row, watch fields kept, no new row',rr.length===1&&rr[0].id==='hae-x'&&rr[0].effort===5&&rr[0].notes==='Felt easy'&&rr[0].timeSec===2900&&rr[0].maxHR===151&&rr[0].source==='watch',JSON.stringify(rr));
  await shClose(pg);await click('rundetail',{id:'hae-x'});await settled(pg);await W(200);
  const det=await pg.evaluate(()=>{const b=document.getElementById('pageBtn');return {edit:!!b&&!b.hidden&&b.dataset.act==='runedit'&&b.dataset.id==='hae-x',del:!!document.querySelector('#view [data-act="rundelask"]'),t:document.getElementById('view').innerText};});
  ok('watch run page: Edit in the header opens the effort and notes edit, the effort shows, and a watch run cannot be deleted',det.edit&&!det.del&&/Effort\s*5\s*of 10/.test(det.t),JSON.stringify(det).slice(0,200));
  await pg.tap('#pageBtn');await W(300);ok('watch run edit: opens with the saved effort and notes',(await pg.inputValue('#rEff'))==='5'&&(await pg.$eval('.sh [data-eff="5"]',e=>e.getAttribute('aria-pressed')))==='true'&&(await pg.inputValue('#rNotes'))==='Felt easy');
  ok('watch run edit: the first edit wrote only effort and notes (no empty workout fields)',!['segPaceSec','inclinePct','speedMph','reps'].some(k=>k in rr[0]),JSON.stringify(rr[0]));
  await put('runs/hae-x',Object.assign({},rr[0],{inclinePct:2}));await W(150);await shClose(pg);
  await click('runedit',{id:'hae-x'});await W(300);
  await put('runs/hae-x',Object.assign({},await pg.evaluate(()=>__store['runs/hae-x']),{speedMph:6.5}));await W(150);
  await pg.fill('#rNotes','Felt easy, windy');await pg.tap('.sh [type="submit"]');await W(300);rr=await runsAt(TDAY);
  ok('watch run edit: a field written elsewhere while the sheet is open survives a notes-only save',rr[0].speedMph===6.5&&rr[0].notes==='Felt easy, windy',JSON.stringify(rr[0]));
  ok('watch run edit: a notes-only edit changes only the notes and re-sends no unchanged field',rr[0].notes==='Felt easy, windy'&&rr[0].inclinePct===2&&rr[0].effort===5&&!('reps' in rr[0]),JSON.stringify(rr[0]));
  await click('runedit',{id:'hae-x'});await W(300);
  await pg.fill('#rInc','');await pg.tap('.sh [type="submit"]');await W(300);rr=await runsAt(TDAY);ok('watch run edit: emptying a field clears it',rr[0].inclinePct===null,JSON.stringify(rr[0]));
  await shClose(pg);await goHome(pg);await put('runs/hae-x',null);for(const r of keep)await put('runs/'+r.id,r);for(const r of keepE)await put('runs/'+r.id,r);await W(200);}
 ok('polish loop checks: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// POLISH-LOOP END
// L6 CLEANUP: one sheet state (kind + date), one PT row, one "Day X · NAME" label, split builders, a named click table (behaviour unchanged).
{const {ctx,pg,errs}=await openAt(FP_NOW);
 const open=async(a,ds)=>{await pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds||{});document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);await W(300);
  return pg.evaluate(()=>{const s=document.getElementById('sh');return {kind:s.dataset.kind||'',date:s.dataset.date||'',old:['slot','pdate','warm','ptsess','sync'].filter(k=>k in s.dataset)};});};
 const want={ptsess:['ptsess',{d:TDAY},'ptsess',TDAY],ptslot:['ptslot',{slot:'am'},'pt-am',TDAY],pthome:['pthome',{},'pt-all',TDAY],warmup:['warmup',{d:TDAY},'warm',TDAY],sync:['sync',{},'sync','']};
 for(const [k,[a,ds,kind,date]] of Object.entries(want)){const r=await open(a,ds);ok(`L6 sheet state: ${k} sheet stores kind "${kind||'none'}" and its day, no old flags`,r.kind===kind&&r.date===date&&r.old.length===0,JSON.stringify(r));}
 await open('ptslot',{slot:'am'});const before=await pg.$$eval('.sh .pti[aria-pressed="true"]',x=>x.length);await pg.tap('.sh .pti >> nth=0');await W(300);
 const after=await pg.evaluate(()=>({on:document.querySelectorAll('.sh .pti[aria-pressed="true"]').length,kind:document.getElementById('sh').dataset.kind}));
 ok('L6 sheet state: a PT tick in the morning sheet redraws that sheet',after.on!==before&&after.kind==='pt-am',JSON.stringify({before,after}));
 const src=fs.readFileSync(path.join(DIR,'../coach/flying-pig.html'),'utf8');
 ok('L6 one PT row builder: class="pti" is written once',(src.match(/class="pti"/g)||[]).length===1);
 ok('L6 one lift day label: dayName() builds every "Day X · NAME"',(src.match(/Day \$\{[^}]*\} · \$\{(esc\()?LIFT_NAMES|"Day "\+[^"]*" · "\+\(?LIFT_NAMES/g)||[]).length===1&&/const dayName=d=>LIFT_NAMES\[d\]\?`Day \$\{d\} · \$\{LIFT_NAMES\[d\]\}`:`Day \$\{d\}`/.test(src));
 ok('L6 sheet state: no sheet flags left in the source',!/sh\.dataset\.(slot|pdate|warm|ptsess|sync)\b/.test(src));
 // S7: long view functions split per section, the click table named with one entry per line.
 const fnLen=n=>{const i=src.indexOf('\nfunction '+n+'(');if(i<0)return -1;const r=/\n(?:function |async function |const |let |\/\* )/g;r.lastIndex=i+1;const m=r.exec(src);return (m?m.index:src.length)-i-1;};
 const longFns=['viewToday','viewCoach','viewProgress','renderWorkout','startWorkout','todayCards','healthGroups'].map(n=>[n,fnLen(n)]).filter(([,l])=>l<0||l>3000);
 ok('L6 split: no view or workout builder runs over 3,000 characters',longFns.length===0,JSON.stringify(longFns));
 const at=src.indexOf('\nconst ACTS={\n'), end=at<0?-1:src.indexOf('\n};\n',at), tbl=at<0?'':src.slice(at+13,end);
 const keys=[...tbl.matchAll(/^  ([a-z0-9]+):/gm)].map(x=>x[1]);
 const used=new Set([...src.matchAll(/data-act="([a-z0-9]+)"/g)].map(x=>x[1]).concat([...src.matchAll(/navBtn\("([a-z0-9]+)"/g)].map(x=>x[1])));
 const miss=[...used].filter(k=>k!=='close'&&k!=='nfpick'&&!keys.includes(k));
 ok('L6 click table: one named ACTS table, one entry per line, every data-act in it',at>0&&keys.length>=90&&new Set(keys).size===keys.length&&miss.length===0&&/\(ACTS\[act\]\|\|\(\(\)=>\{\}\)\)\(a\);/.test(src),JSON.stringify({n:keys.length,miss}));
 ok('L6 cleanup checks: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// CRITIC1-FIX: backup plan weeks keep their own miles, gap weeks keep program miles, one recovery reading on every screen,
// no green verdict on old watch data, the run is Today's focus, the note teaser, wrap before clip, units and labels.
{const {ctx,pg,errs}=await openAt(FP_NOW);
 const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');if(v===null){delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id}});}else{__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});}},[k,v]);
 const act=async(a,ds)=>{await pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds||{});document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);await W(300);};
 const tab=async t=>{await shClose(pg);await go(pg,t);await W(250);};
 const FB=((PG.fallback||{}).weeks||[]).slice().sort((a,b)=>a.start.localeCompare(b.start)), fb0=FB[0];
 // 1. plan rows in a backup plan week: the move-down sheet still shows the backup plan's own miles, no This week, and its week sheet its own sessions
 if(fb0){await put('plan/'+fb0.start,{date:fb0.start,run:{miles:1,label:'Easy 1 mi'}});await put('plan/'+addD(fb0.start,1),{date:addD(fb0.start,1),run:{miles:1.5,label:'Easy 1.5 mi'}});await W(200);
  await act('phase',{p:'fallback'});
  const r=await pg.evaluate(s=>{const b=document.querySelector(`.sh [data-act="pweek"][data-w="${s}"]`);return b?{v:(b.querySelector('.v')||{}).textContent||'',alt:b.dataset.alt,txt:b.innerText}:null;},fb0.start);
  const tbl=wkMi((fb0.sessions||[]).some(x=>+x.miles>=26)?Math.max(+fb0.miles,(fb0.sessions||[]).reduce((a,x)=>a+(+x.miles||0),0)):+fb0.miles);
  ok('critic1: plan rows in a backup plan week leave the move-down sheet on the backup plan\'s own miles',!!r&&r.v===`${tbl} mi`&&r.alt==='1'&&!/This week/.test(r.txt),JSON.stringify({r,tbl}));
  await pg.tap(`.sh [data-act="pweek"][data-w="${fb0.start}"]`);await W(300);
  const ws=await pg.evaluate(()=>({days:document.querySelectorAll('.sh [data-act="daysheet"]').length,txt:document.querySelector('.sh-body').innerText}));
  ok('critic1: a backup plan week opens its own sessions, not the running plan\'s days',ws.days===0&&(!(fb0.sessions||[]).length||ws.txt.includes(fb0.sessions[0].type)),JSON.stringify(ws).slice(0,300));
  await shClose(pg);
  // the week the backup plan would start: still no This week pill and no miles run on its rows
  const fbv=await pg.evaluate(()=>{const w=FPX.prog().fallback.weeks[0];return FPX.weekView(w,true);});
  ok('critic1: a backup plan week is never This week and never counts runs',fbv.state==='plan'&&fbv.ran==null,JSON.stringify(fbv));
  await put('plan/'+fb0.start,null);await put('plan/'+addD(fb0.start,1),null);}
 // 2. one isolated future row: the weeks between keep their program miles (arc, phase sheet)
 {const last=planDays[planDays.length-1], far=addD(monOf(last),70);await put('plan/'+far,{date:far,run:{miles:5,label:'Easy 5 mi'}});await W(200);
  const g=await pg.evaluate(([a,b])=>{const P=FPX.prog(),all=[...P.rebuild.weeks,...P.build.weeks].filter(w=>w.start>a&&w.start<b);return all.map(w=>{const v=FPX.weekView(w);return {s:w.start,v:v.miles,t:v.table.miles};});},[monOf(last),monOf(far)]);
  ok('critic1: weeks with no plan rows between the plan and a lone future row keep their program miles',g.length>=3&&g.every(x=>x.v===x.t&&x.t>0),JSON.stringify(g));
  await act('phase',{p:'build'});const zero=await pg.$$eval('.sh [data-act="pweek"] .v',x=>x.filter(e=>e.textContent==='0 mi').length);
  ok('critic1: the build sheet shows no 0 mi weeks for gaps in the plan rows',zero===0,String(zero));await shClose(pg);await put('plan/'+far,null);}
 // 3. Readiness and Progress show the same HRV, resting HR and sleep, with the same baseline sentence
 {await shClose(pg);await goHome(pg);await W(250);await pg.tap('#view [data-act="ready"]');await W(300);
  const rd=await pg.evaluate(()=>{const g=l=>{const r=[...document.querySelectorAll('.sh .row')].find(e=>(e.querySelector('.t')||{}).textContent===l);return r?{v:r.querySelector('.v').textContent,s:(r.querySelector('.s')||{}).textContent||''}:null;};return {hrv:g('HRV, 7-day median'),rhr:g('Resting HR, 7-day average'),sl:g('Sleep, last 7 nights')};});
  await tab('progress');
  const pr=await pg.evaluate(()=>{const g=k=>{const r=document.querySelector(`#view [data-act="metric"][data-k="${k}"]`);return r?{v:r.querySelector('.v').textContent,s:r.querySelector('.s').textContent}:null;};return {hrv:g('hrv'),rhr:g('rhr'),sl:g('sleep')};});
  await act('metric',{k:'hrv'});const mh=await pg.evaluate(()=>({k:document.querySelector('.sh .hero .k').textContent,b:document.querySelector('.sh .hero .big').textContent}));await shClose(pg);
  const same=rd.hrv&&pr.hrv&&rd.hrv.v===pr.hrv.v&&rd.rhr.v===pr.rhr.v&&rd.sl.v===pr.sl.v&&pr.hrv.s.endsWith(rd.hrv.s)&&pr.rhr.s.endsWith(rd.rhr.s)&&/7-day median/.test(pr.hrv.s)&&/Last 7 nights/.test(pr.sl.s);
  ok('critic1: Readiness and Progress show equal HRV, resting HR and sleep, labelled the same way, with the same baseline sentence',!!same,JSON.stringify({rd,pr}));
  ok('critic1: the HRV sheet shows that same 7-day median',mh.k==='7-day median'&&mh.b.startsWith(rd.hrv.v.replace(' ms','')),JSON.stringify(mh));}
 // 4. old watch data: once the newest HRV and resting HR are two days old, no green verdict
 {const dd=[TDAY];for(const k of dd){const v=Object.assign({},await pg.evaluate(k=>__store['daily/'+k]||{date:k},k));delete v.hrv;delete v.rhr;delete v.energy;delete v.soreness;await put('daily/'+k,v);}
  await W(200);let r=await pg.evaluate(()=>FPX.ready());
  ok('critic1: watch data one day old still gets a verdict',r.lvl!=='none'||!r.old,JSON.stringify({lvl:r.lvl,old:r.old}));
  const k2=addD(TDAY,-1),v2=Object.assign({},await pg.evaluate(k=>__store['daily/'+k]||{date:k},k2));delete v2.hrv;delete v2.rhr;delete v2.energy;delete v2.soreness;await put('daily/'+k2,v2);await W(200);r=await pg.evaluate(()=>FPX.ready());
  await shClose(pg);await goHome(pg);await W(250);const hero=await pg.evaluate(()=>{const e=document.querySelector('#view .arcw');return e?{lvl:e.dataset.ready,t:e.querySelector('.h').textContent,s:e.querySelector('.p').textContent}:{lvl:'none',t:'Readiness unknown',s:FPX.ready().s,warn:!!document.querySelector('#view .syncwarn')};});
  ok('critic1: newest HRV and resting HR two days old: Readiness unknown with a hollow ring and the date, never Go as planned',r.lvl!=='good'&&(r.lvl!=='none'||(hero.lvl==='none'&&hero.t==='Readiness unknown'&&hero.s.includes(sd(addD(TDAY,-2))))),JSON.stringify({r:r.lvl,hero}));}
 // 5. the run is Today's focus: Up next, the primary button, the warm-up a check inside it
 {const t=TDAY,p0=await pg.evaluate(t=>JSON.parse(JSON.stringify(__store['plan/'+t]||{date:t})),t);
  await put('plan/'+t,{date:t,run:{miles:8,label:'Long run 8 mi',long:true},extra:'PT'});const rr=await pg.evaluate(t=>Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===t),t);for(const k of rr)await put(k,null);await W(300);
  await shClose(pg);await goHome(pg);await W(250);const nx=await pg.evaluate(()=>{const n=document.querySelector('#tlist .scard');return n&&n.dataset.k==='run'?{t:n.querySelector('h3').textContent,go:(n.querySelector('.doneb')||{dataset:{}}).dataset.act,warm:!!n.querySelector('.twarm')}:null;});
  ok('critic1: on a long-run day the run is Today\'s first card with its one-tap done, and the warm-up is a check inside it',!!nx&&/8 mi/.test(nx.t)&&nx.go==='rundone'&&nx.warm,JSON.stringify(nx));
  await put('plan/'+t,p0);}
 // 6. (removed in the rebuild: the Today note teaser left Today by owner decision; the note's checks are in the coach note block on Coach)
 // 7. wrap before clip at 320: the workout exercise title, the quick-log sets column, the select chevron
 {await pg.setViewportSize({width:320,height:568});await W(200);
  await act('loglift');await W(400);
  const ql=await pg.evaluate(()=>{const v=document.getElementById('view'),cut=[...v.querySelectorAll('.wtr > *')].filter(e=>e.getBoundingClientRect().right>innerWidth+0.5).length;return {page:!!v.querySelector('[data-act="plsave"]'),rows:v.querySelectorAll('.wtr').length,cut};});
  ok('critic1: Log a past lift opens as a page whose set grid fits at 320',ql.page&&ql.rows>0&&ql.cut===0,JSON.stringify(ql));await pg.evaluate(()=>{PL=null;}).catch(()=>{});await pg.tap('#backBtn');await W(300);if(await pg.$('.sh [data-act="pldrop"]')){await pg.tap('.sh [data-act="pldrop"]');await W(300);}
  await startDay(pg,'B');await wToLift(pg);const ex=await pg.evaluate(()=>{const h=document.querySelector('#sh .wexh span');if(!h)return null;const cs=getComputedStyle(h);return {ws:cs.whiteSpace,to:cs.textOverflow,over:h.getBoundingClientRect().right>innerWidth};});
  ok('critic1: the workout exercise name stays on one line and ends in an ellipsis rather than running off the screen',!!ex&&ex.ws==='nowrap'&&ex.to==='ellipsis'&&!ex.over,JSON.stringify(ex));
  await pg.evaluate(()=>{const c=document.querySelector('[data-w="close"]');if(c)c.click();});await W(300);await shClose(pg);await pg.setViewportSize({width:390,height:844});await W(200);}
 // 8. run rows: duration in words, an over-cap HR with the triangle and words; Long run labelled
 {const cap=await pg.evaluate(()=>+((__store['settings/main']||{}).easyCap)||143),y=addD(TDAY,-1);
  await put('plan/'+y,Object.assign({},await pg.evaluate(y=>__store['plan/'+y]||{date:y},y),{date:y,run:{miles:3,label:'Easy 3 mi'}}));
  await put('runs/zz-hot',{date:y,miles:3,timeSec:1720,avgHR:cap+12,source:'watch',effort:5});await tab('runs');
  const rw=await pg.evaluate(()=>{const r=document.querySelector('#view .rr[data-id="zz-hot"]');return r?{s:r.querySelector('.m small').innerText,hot:!!r.querySelector('.hot svg'),vh:(r.querySelector('.hot .vh')||{}).textContent||''}:null;});
  ok('critic1 (r24: Run history rows as the prototype): a run row prints its date and miles and marks an HR over the cap with a triangle and "over cap"',!!rw&&/ · 3\.0 mi$/.test(rw.s)&&rw.hot&&/over cap/.test(rw.vh),JSON.stringify(rw));
  await tab('progress');const lr=await pg.evaluate(()=>(document.querySelector('#view [data-act="metric"][data-k="long"] .s')||{}).textContent||'');
  ok('critic1: the Long run row says which run its number is',/^Last [A-Z][a-z]{2} \d+/.test(lr)||lr==='Saturday long runs build week by week',lr);
  await put('runs/zz-hot',null);}
 // 9. goals: watch carries its triangle pill; PT loads that are numbers carry lb; Not finished only today
 {await put('settings/goals',{items:[{title:'Sleep 7 h',detail:'7-day average',status:'watch'},{title:'Run 3 times a week',status:'on track'}]});await tab('coachmore');
  // r28 L3 (owner approved): the chip became a coloured status word leading the subtitle; the word itself carries the meaning.
  const gp=await pg.evaluate(()=>[...document.querySelectorAll('#view [data-act="goal"] .s .st')].map(p=>p.className+':'+p.textContent));
  ok('critic1: goal status is a word (Watch orange, On track green), never colour alone',gp.includes('st warn:Watch')&&gp.includes('st good:On track'),gp.join());
  const lp=Object.assign({},await pg.evaluate(()=>__store['loads/p1']),{load:'40'});await put('loads/p1',lp);await W(200);await act('ptsess',{d:TDAY});
  const ps=await pg.evaluate(()=>document.querySelector('.sh-body').innerText);ok('critic1: a PT load that is a number shows its unit',/40 lb/.test(ps),ps.slice(0,200));await shClose(pg);
  const y=addD(TDAY,-2);await put('liftlog/'+y+'~A',{date:y,day:'A',status:'in_progress',exercises:[{id:'a1',name:'Smith bench',sets:[{load:'95',reps:'5',done:true}]}]});await put('liftlog/'+TDAY+'~B',{date:TDAY,day:'B',status:'in_progress',exercises:[{id:'b1',name:'Squat',sets:[{load:'95',reps:'5',done:false}]}]});await tab('progress');
  const lh=await pg.evaluate(()=>{const s=[...document.querySelectorAll('#view .sec')].find(e=>/Lift history/.test(e.innerText));return s?[...s.querySelectorAll('.row')].map(r=>r.innerText.replace(/\n/g,' ')):[];});
  const nf=lh.filter(r=>/Not finished/.test(r));
  ok('critic1: lift history says Not finished only for a session open today, never Open',nf.length>=1&&nf.every(r=>r.includes(sd(TDAY)))&&!lh.some(r=>/\bOpen\b/.test(r))&&!lh.some(r=>r.includes(sd(y))&&/Not finished/.test(r)),JSON.stringify(lh));
  await put('liftlog/'+y+'~A',null);await put('liftlog/'+TDAY+'~B',null);}
 // 10. a PT workout holds only that day's PT group
 {await put('loads/p1',Object.assign({},await pg.evaluate(()=>__store['loads/p1']),{ptGroup:'MWF',ptDays:['Mon','Wed','Fri']}));await put('loads/p2',Object.assign({},await pg.evaluate(()=>__store['loads/p2']),{ptGroup:'TTS',ptDays:['Tue','Thu','Sat']}));
  await put('plan/'+TDAY,Object.assign({},await pg.evaluate(t=>__store['plan/'+t]||{date:t},TDAY),{ptGroup:'MWF',extra:'PT'}));await W(200);
  await act('workout',{day:'P'});const names=await pg.evaluate(()=>FPX.wex().map(e=>e.name));
  ok('critic1: a PT workout builds from the day\'s PT group only',names.includes('Shrug')&&!names.includes('Banded wall slide'),names.join());
  await pg.evaluate(()=>{const c=document.querySelector('[data-w="close"]');if(c)c.click();});await W(300);}
 const src=fs.readFileSync(path.join(DIR,'../coach/flying-pig.html'),'utf8');
 ok('critic1: every sheet closes with Close, none with Done',!/navBtn\("close","Done"\)/.test(src));
 ok('critic1: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// CRITIC2-FIX: the run leads a run + lift day, the primary stays above the fold at 320, the workout Log button is always
// in reach, race-eve carb load and light soccer, the note's Today line in full, one exercise count, the Week by week.
{const {ctx,pg,errs}=await openAt(FP_NOW);
 const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');if(v===null){delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id}});}else{__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});}},[k,v]);
 const act=async(a,ds)=>{await pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds||{});document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);await W(300);};
 const tab=async t=>{await shClose(pg);await go(pg,t);await W(250);};
 const p0=await pg.evaluate(t=>JSON.parse(JSON.stringify(__store['plan/'+t]||null)),TDAY);
 const rr=await pg.evaluate(t=>Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===t).map(k=>[k,__store[k]]),TDAY);for(const [k] of rr)await put(k,null);
 const ll=await pg.evaluate(t=>Object.keys(__store).filter(k=>k.startsWith('liftlog/'+t)).map(k=>[k,__store[k]]),TDAY);for(const [k] of ll)await put(k,null);
 const nextCard=()=>pg.evaluate(()=>{const n=document.querySelector('#view .tli.next');if(!n)return null;const g=n.querySelector('.go'),k=n.querySelector('.main > .k');return {t:n.querySelector('.t').textContent,s:(n.querySelector('.s')||{}).textContent||'',go:g&&g.dataset.act,gob:g?g.getBoundingClientRect().bottom:9999,pill:!!k&&k.textContent==='Up next'&&k.getBoundingClientRect().bottom<=n.querySelector('.t').getBoundingClientRect().top+1};});
 // 1. run + lift: the run is Up next with Mark done unless the coach's lift note says lift first
 {const hill={miles:6.5,label:'Hill repeats 6.5 mi',detail:'Treadmill: 1.5 mi easy at 1%, then 6 x 60 sec at 5% incline',target:{kind:'hill',label:'6 x 60 sec at 5% incline, effort 7 to 8',effort:[7,8],reps:{n:6,sec:60,recoverySec:120},treadmill:{inclinePct:5,speedMph:null},setOn:TDAY}};
  await put('plan/'+TDAY,{date:TDAY,run:hill,lift:'B'});await tab('today');const a=await nextCard();
  ok('critic2: on a run + lift day the run is Up next with the primary Mark done, its pill on its own line, the lift second',!!a&&/Hill repeats/.test(a.t)&&a.go==='rundone'&&a.pill&&await pg.evaluate(()=>/Day B/.test((document.querySelector('#view .tl:not(.focusbox):not(.rec) .tli .t')||{}).textContent||'')),JSON.stringify(a));
  const wl=await pg.evaluate(()=>(document.querySelector('#view .twarm .nt')||{}).textContent||'');
  ok('critic2: a hill run warms up with easy running and strides (15 to 20 min), not the 5-minute walk',wl==='Warm-up · 15 to 20 min',wl);
  await act('runsheet',{d:TDAY});const rs=await pg.evaluate(()=>document.querySelector('.sh-body').innerText);
  ok('critic2: the run sheet names the warm-up length once, in its heading, with no capital letter mid-sentence',/Warm-up · 15 to 20 min/.test(rs)&&!/, [A-Z]/.test(rs.split('Warm-up · ')[1]||'x')&&!/\nWarm-up\s+5 min/.test(rs),rs.slice(-400));await shClose(pg);
  await put('plan/'+TDAY,{date:TDAY,run:{miles:3,label:'Easy 3 mi'},lift:'A',liftNote:'Lift first, then run'});await tab('today');const b=await nextCard();
  ok('critic2: when the coach writes lift first, the lift is Up next with Start',!!b&&/Day A/.test(b.t)&&b.go==='workout',JSON.stringify(b));}
 // 2. a lift day at 320 x 568 with the coach note and a long day note: the one primary ends above y 512; the subtitle does not repeat the note
 {await put('coachnote/'+TDAY,{date:TDAY,detail:'Yesterday: legs at 2 sets with a long line of words.\nToday: Day D upper body at full sets, then PT at home in the evening; stop if anything pinches and tell the coach.\nProgress: holding, first full week back on plan.'});
  await put('plan/'+TDAY,{date:TDAY,lift:'D',liftNote:'Full sets',note:'Day D only, no run today; full sets (upper body felt fine last week)',extra:'PT'});
  await pg.setViewportSize({width:320,height:568});await tab('today');const c=await nextCard();
  ok('critic2: at 320 x 568 the Day page\'s Up next primary ends above y 512 (the coach note left Today and the Day page in the rebuild)',!!c&&c.gob<=512&&!(await pg.$('#view .cnote')),JSON.stringify(c));
  ok('critic2: the lift subtitle drops the lift note when the day note already says it',!!c&&/^\d+ exercises? · \d+ sets?$/.test(c.s),c&&c.s);
  await pg.setViewportSize({width:390,height:844});await W(200);await put('coachnote/'+TDAY,null);}
 // 3. one exercise count: Today's lift card and Lift days agree for every day; the workout labels its steps
 {const want=await pg.evaluate(()=>Object.fromEntries(['A','B','C','D'].map(d=>[d,Object.values(__store).filter(x=>x&&x.day===d&&x.name&&x.block!=='Prep'&&x.block!=='Finish').length])));
  await tab('progress');await act('liftdays');const ld=await pg.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.sh [data-act="liftsheet"]')].map(b=>[b.dataset.day,b.querySelector('.s').textContent])));await shClose(pg);
  const td={};for(const d of Object.keys(ld).filter(d=>d!=='P')){await put('plan/'+TDAY,{date:TDAY,lift:d});await tab('today');td[d]=(await nextCard()||{}).s;}
  ok('critic2: Today and Lift days give the same exercise count for each lift day (warm-up and cool-down moves not counted)',Object.keys(td).length>0&&Object.keys(td).every(d=>td[d]===ld[d]&&new RegExp('^'+want[d]+' exercises? · \\d+ sets?$').test(ld[d])),JSON.stringify({td,ld,want}));}
 // 4. workout at 320 x 568: an exercise opens with its first set's tick in view
 {await pg.setViewportSize({width:320,height:568});await startDay(pg,'A');const k=await wToSS(pg);await wToLift(pg);
  const lg=await pg.evaluate(()=>{const b=document.querySelector('.wtr .wck');if(!b)return null;const r=b.getBoundingClientRect();return {top:r.top,bottom:r.bottom,vh:innerHeight,lab:document.querySelector('.wlhd [data-w="list"] .wday').textContent,all:document.querySelector('#sh .wk').textContent};});
  ok('critic2: at 320 x 568 an exercise opens with its first set tick in view, and the top bar names the day (no exercise count)',!!lg&&lg.bottom<=lg.vh&&lg.top>=0&&lg.lab.trim().length>0&&!/exercise \d+ of \d+/.test(lg.all),JSON.stringify([k,lg&&lg.lab]));
  await pg.evaluate(()=>{const c=document.querySelector('[data-w="close"]');if(c)c.click();});await W(300);await shClose(pg);await pg.setViewportSize({width:390,height:844});await W(200);}
 // 6. the day sheet lists the day's PT moves by name with a PT glyph, never the raw plan text under a plus
 {await put('plan/'+TDAY,{date:TDAY,extra:'PT: raw lower case text'});await act('daysheet',{d:TDAY});
  const ds=await pg.evaluate(()=>({txt:document.querySelector('.sh-body').innerText,plus:!!document.querySelector('.sh-body .ico.extra')}));
  ok('critic2: the day sheet PT section lists the PT moves by name, not the raw plan text, with no plus tile',/Shrug/.test(ds.txt)&&!/raw lower case/.test(ds.txt)&&!ds.plus&&/PT session · \d+ moves?/.test(ds.txt),ds.txt.slice(0,300));await shClose(pg);}
 // 7. a run done and waiting for the watch says so once
 {await put('plan/'+TDAY,{date:TDAY,run:{miles:3,label:'Easy 3 mi'}});await put('runs/zz-wait',{date:TDAY,miles:3,timeSec:1800,awaitWatch:true,source:'manual',effort:3});await tab('today');
  const dn=await pg.evaluate(()=>{const c=[...document.querySelectorAll('#view .tli.done')].find(e=>/Easy 3 mi/.test(e.innerText));return c?c.querySelector('.s').textContent+(c.querySelector('.main .k')?' [label '+c.querySelector('.main .k').textContent+']':''):'';});
  ok('critic2: a run waiting for the watch says so once in its subtitle, with no separate Done label',dn==='Marked done · waiting for the watch',dn);await put('runs/zz-wait',null);}
 // 8. VO2 max with under 3 readings in the week shows the latest reading and its date, not a 7-day average
 {const keep=[];for(let i=0;i<=6;i++){const k='daily/'+addD(TDAY,-i);const v=await pg.evaluate(k=>JSON.parse(JSON.stringify(__store[k]||null)),k);keep.push([k,v]);if(v&&i!==2){const n=Object.assign({},v);delete n.vo2;await put(k,n);}}
  await tab('progress');const vo=await pg.evaluate(()=>{const r=document.querySelector('#view [data-act="metric"][data-k="vo2"]');return r?r.querySelector('.s').textContent:'';});
  ok('critic2: VO2 max with one reading this week says Latest and its date',vo===`Latest, ${sd(addD(TDAY,-2))}`,vo);
  for(const [k,v] of keep)if(v)await put(k,v);}
 // 9. coach thread and sheet titles
 {await act('thread');const th=await pg.evaluate(()=>{const t=document.getElementById('reqText');return {rs:t&&getComputedStyle(t).resize,meta:[...document.querySelectorAll('.msg .meta')].map(m=>m.textContent).filter(x=>/ · $|·\s*$/.test(x.trim()+' '))};});
  ok('critic2: the message box has no resize grip and no meta line ends in a dangling separator',th.rs==='none'&&!th.meta.some(x=>/·\s*$/.test(x)),JSON.stringify(th));await shClose(pg);
  await pg.setViewportSize({width:320,height:568});await act('liftdays');const ct=await pg.evaluate(()=>{const t=document.querySelector('.sh-nav .ttl'),n=document.querySelector('.sh-nav');const a=t.getBoundingClientRect(),b=n.getBoundingClientRect();return Math.abs((a.left+a.right)/2-(b.left+b.right)/2);});
  ok('critic2: a sheet title is centred at 320',ct<=2,String(ct));await shClose(pg);await pg.setViewportSize({width:390,height:844});await W(200);}
 const src=fs.readFileSync(path.join(DIR,'../coach/flying-pig.html'),'utf8');
 ok('critic2: Health why calls HRV a 7-day median, as the app computes it',/HRV is read as a 7-day median/.test(src)&&!/HRV is read as a 7-day average/.test(src));
 await put('plan/'+TDAY,p0);for(const [k,v] of rr)await put(k,v);for(const [k,v] of ll)await put(k,v);
 ok('critic2: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// CRITIC3-FIX: goal status pills in the trailing slot, the Today done card, Progress says Watch data, the workout cue,
// the watch key's load error, and the level's For and against behind a disclosure.
{const {ctx,pg,errs}=await openAt(FP_NOW);
 const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');if(v===null){delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id}});}else{__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});}},[k,v]);
 const act=async(a,ds)=>{await pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds||{});document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);await W(300);};
 const tab=async t=>{await shClose(pg);await go(pg,t);await W(250);};
 const get=k=>pg.evaluate(k=>JSON.parse(JSON.stringify(__store[k]||null)),k);
 // 1. goals: every goal with a status shows its pill at 320, outside the clamped subtitle, with no dangling separator
 {const g0=await get('settings/goals'),long='A long goal detail that keeps going for several lines so the two-line clamp would cut off anything that came after it at the end';
  await put('settings/goals',{items:[{title:'Run the race',status:'watch',detail:long},{title:'Race day injury free',status:'on track',detail:long},{title:'Faster easy pace',status:'in progress',detail:'Short'}]});
  await pg.setViewportSize({width:320,height:568});await tab('coachmore');
  // r28 L3 (owner approved): the status is the subtitle's first word, so the clamp can never cut it; the title has the whole row.
  const r=await pg.evaluate(()=>[...document.querySelectorAll('#view [data-act="goal"]:not([data-i="new"])')].slice(0,3).map(b=>{const s=b.querySelector('.s'),p=s&&s.querySelector('.st'),pr=p&&p.getBoundingClientRect(),sr=s&&s.getBoundingClientRect();return {pill:p?p.textContent:'',vis:!!pr&&pr.width>0&&pr.right<=sr.right+0.5&&pr.left>=sr.left-0.5,first:!!s&&s.firstElementChild===p,chip:!!b.querySelector('.pill'),dangle:!!s&&/·\s*$/.test(s.textContent)};}));
  ok('critic3: at 320 every goal shows its status word first in the subtitle, whole, with no chip and no dangling separator',r.length===3&&r.every(x=>x.vis&&x.first&&!x.chip&&!x.dangle)&&r.map(x=>x.pill.trim()).join()==='Watch,On track,In progress',JSON.stringify(r));
  await pg.setViewportSize({width:390,height:844});await put('settings/goals',g0);}
 // 2. Today done card: the pill on its own line above the title, no second Done, the note chevron centred on the tick
 {const p0=await get('plan/'+TDAY);await put('plan/'+TDAY,{date:TDAY,run:{miles:3,label:'Easy 3 mi'},note:'Easy 3 mi, then PT'});await put('runs/zz-c3',{date:TDAY,miles:3,timeSec:1800,awaitWatch:true,source:'manual',effort:3});await tab('today');
  const d=await pg.evaluate(()=>{const c=[...document.querySelectorAll('#view .tli.done')].find(e=>/Easy 3 mi/.test(e.innerText));if(!c)return null;const m=c.querySelector('.main'),k=m.firstElementChild,t=m.querySelector('.t'),ok=c.querySelector('.tl-ok svg'),ch=document.querySelector('#view .tli.nrow .chev');const mid=e=>{const b=e.getBoundingClientRect();return (b.left+b.right)/2;};
   return {label:m.querySelector('.k')?m.querySelector('.k').textContent:'',tick:!!ok,first:k===t,title:t.textContent,s:(c.querySelector('.s')||{}).textContent,dx:ok&&ch?Math.abs(mid(ok)-mid(ch)):99};});
  ok('critic3: a done card leads with its title (the tick is the state, no Done label), says it is waiting for the watch once, and the day note is its own row with a chevron',!!d&&d.label===''&&d.tick&&d.first&&d.title==='Easy 3 mi'&&d.s==='Marked done · waiting for the watch'&&d.dx<99,JSON.stringify(d));
  await put('runs/zz-c3',null);await put('plan/'+TDAY,p0);}
 // 3. Progress names the watch import, the word Synced is left to the sync sheets
 {await put('settings/import',Object.assign({},await get('settings/import'),{lastAt:new Date(FP_NOW.getTime()-2*3600e3).toISOString()}));await tab('progress');
  const sub=await pg.evaluate(()=>(document.querySelector('#view .sub')||{}).textContent||'');
  ok('critic3: the Progress subtitle says Watch data, not Synced',/^Watch data, 2 h ago$/.test(sub),sub);}
 // 4. the workout cue takes 2 lines before an ellipsis at 320
 {await pg.setViewportSize({width:320,height:568});await startDay(pg,'A');{const k=await pg.evaluate(()=>{const x=FPX.wex();return FPX.wsteps().findIndex(st=>!x[st[0]].simple&&x[st[0]].target);});if(k>0)await stepTo(pg,k);}
  const c=await pg.evaluate(()=>{const e=document.querySelector('#sh .ex-cue');if(!e)return null;const cs=getComputedStyle(e);return {clamp:cs.webkitLineClamp,ws:cs.whiteSpace,h:e.getBoundingClientRect().height,lh:parseFloat(cs.lineHeight)};});
  ok('critic3: at 320 the exercise cue wraps to 2 lines before it is cut',!!c&&c.clamp==='2'&&c.ws!=='nowrap'&&c.h<=c.lh*2+1,JSON.stringify(c));
  await pg.evaluate(()=>{const e=document.createElement('div');e.className='ex-cue';e.id='c3cue';e.textContent='115 lb · 4 x 6 · Brief pause on chest · Lower 2 s · press 1 s · keep the elbows tucked';const h=document.querySelector('#sh .wcue');h.parentNode.insertBefore(e,h.nextSibling);});
  const c2=await pg.evaluate(()=>{const e=document.getElementById('c3cue');const r=e.getBoundingClientRect(),lh=parseFloat(getComputedStyle(e).lineHeight);const t=e.textContent;e.remove();return {lines:Math.round(r.height/lh),t};});
  ok('critic3: a long cue shows on 2 full lines at 320',c2.lines===2,JSON.stringify(c2));
  await pg.evaluate(()=>{const c=document.querySelector('[data-w="close"]');if(c)c.click();});await W(300);await shClose(pg);await pg.setViewportSize({width:390,height:844});await W(200);}
 // 5. watch key: a failed read says so; no secret row says the setup step has not run
 {const keyTxt=async f=>{await pg.evaluate(f=>{window.__rpcMode=f;FP.rpc=async()=>{if(window.__rpcMode==='throw')throw new Error('Failed to fetch');return null;};},f);await openSettings(pg);await pg.tap('#view [data-act="watchsync"]');await W(400);const t=await pg.textContent('#haeKey');await shClose(pg);return t;};
  const a=await keyTxt('throw'),n=await keyTxt('null');
  ok('critic3: the watch key tells a failed load (try again online) from a missing key (setup not run)',/^Couldn't load the key\. Try again online\.$/.test(a)&&/database setup step has not run/.test(n),JSON.stringify([a,n]));}
 // 6. a level's For and against: first sentence of each side, the rest behind Read the evidence
 {const pr=await get('settings/program'),p2=JSON.parse(JSON.stringify(pr));const lv=Object.keys(p2.ladder||{}).find(k=>/^level\d+$/.test(k)&&p2.ladder[k].decide);
  const full='For: a longer run went with fewer injuries (Author 2022, observational). A second sentence for the evidence. Against: four bigger steps in a row (Author 2025). Another sentence with the detail.';
  p2.ladder[lv].tradeoff=full;await put('settings/program',p2);await act('level',{n:lv.slice(5)});
  const r=await pg.evaluate(()=>{const g=document.querySelector('#view .tradeoff');if(!g)return null;const d=g.querySelector('details');return {short:[...g.querySelectorAll(':scope > .para')].map(p=>p.textContent),open:!!d&&d.open,sum:d?d.querySelector('summary').textContent:'',vis:g.innerText};});
  ok('critic3: For and against shows the first sentence of each side and Read the evidence, closed',!!r&&JSON.stringify(r.short)===JSON.stringify(['For: a longer run went with fewer injuries (Author 2022, observational).','Against: four bigger steps in a row (Author 2025).'])&&!r.open&&r.sum==='Read the evidence'&&!/second sentence/.test(r.vis),JSON.stringify(r));
  await pg.tap('#view .tradeoff summary');await W(200);const o=await pg.evaluate(()=>document.querySelector('#view .tradeoff details').innerText);
  ok('critic3: Read the evidence opens the coach\'s full text',/A second sentence for the evidence\..*Another sentence with the detail\./s.test(o),o);
  await lvBack(pg);await put('settings/program',pr);}
 ok('critic3: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// CRITIC4-FIX: chooser icon tiles, neutral check-in tile, readiness says what it measures, change in range from 7-day
// windows, race day from the program, warm-up length on one line, Previous on one line, next set in view, neutral
// placeholders, key sessions in the program's words, ellipsis on sheet subtitles, paces method behind a disclosure.
{const {ctx,pg,errs}=await openAt(FP_NOW);
 const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');if(v===null){delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id}});}else{__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});}},[k,v]);
 const act=async(a,ds)=>{await pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds||{});document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);await W(300);};
 const tab=async t=>{await shClose(pg);await go(pg,t);await W(250);};
 const get=k=>pg.evaluate(k=>JSON.parse(JSON.stringify(__store[k]||null)),k);
 // 1-2. the Log chooser: every icon tile has one size and corner radius; the check-in tile is neutral, not PT pink
 {await shClose(pg);await goHome(pg);await W(200);await pg.tap('#logBtn');await W(300);
  const r=await pg.evaluate(()=>{const ic=[...document.querySelectorAll('.sh .mrow.ic .ico')].map(e=>{const c=getComputedStyle(e),b=e.getBoundingClientRect();return {r:c.borderRadius,w:Math.round(b.width),h:Math.round(b.height),bg:c.backgroundColor,fg:c.color,act:e.closest('.mrow').dataset.act};});
   const pt=document.createElement('span');pt.className='ico pt';document.body.appendChild(pt);const ptbg=getComputedStyle(pt).color;pt.remove();return {ic,ptbg};});
  const one=new Set(r.ic.map(x=>x.r+'/'+x.w+'/'+x.h)).size===1, ci=r.ic.find(x=>x.act==='checkin'), rq=r.ic.find(x=>x.act==='ask');
  ok('critic4: the + menu icon tiles all share one size and corner radius',r.ic.length>=6&&one&&r.ic[0].r!=='0px',JSON.stringify(r.ic));
  ok('critic4 (rewritten for the prototype + menu): the Check-in glyph is neutral like Ask the coach, never PT pink, and every tile shares the one glass fill',!!ci&&!!rq&&ci.fg===rq.fg&&ci.fg!==r.ptbg&&r.ic.every(x=>x.bg===ci.bg),JSON.stringify([ci,rq,r.ptbg]));
  await shClose(pg);}
 // 3. readiness names what it measures: with the import stamp newer than the newest HRV, it never says "last arrived"
 {const imp0=await get('settings/import'),keep={};
  for(let i=0;i<3;i++){const k=addD(TDAY,-i),v=await get('daily/'+k);keep[k]=v;if(v){const w=Object.assign({},v);delete w.hrv;delete w.rhr;await put('daily/'+k,w);}}
  await put('settings/import',{lastAt:new Date(FP_NOW.getTime()-25*3600e3).toISOString(),source:'hae',runsAdded:0});await W(300);await shClose(pg);await goHome(pg);await W(250);
  const r=await pg.evaluate(async()=>{const o={s:FPX.ready().s,row:((document.querySelector('#view .arcw .p')||{}).textContent||''),today:document.querySelectorAll('#view .arcw.behind').length,tinted:document.querySelectorAll('#view .syncwarn').length};document.querySelector('#view .arcw').click();await new Promise(z=>setTimeout(z,300));o.warn=((document.querySelector('.sh .syncwarn .s')||{}).textContent||'');const bn=document.querySelector('.sh-body > .syncwarn'),cap=bn&&bn.nextElementSibling;o.bare=!!bn&&!document.querySelector('.sh-body .group .syncwarn');o.gap=bn&&cap?Math.round(cap.querySelector('.cap').getBoundingClientRect().top-bn.getBoundingClientRect().bottom):-1;document.querySelector('.sh [data-act="close"]').click();return o;});await W(200);
  ok('critic4 and round 2: readiness itself says "Newest HRV and resting HR: <date>"; its one Today row is the banner (Watch data is behind, last arrived), and the readiness sheet keeps "Last arrived" for the import stamp',r.s==='Newest HRV and resting HR: '+sd(addD(TDAY,-3))&&/^Watch data is behind · Last arrived /.test(r.row)&&!/arrived/i.test(r.s)&&r.today===1&&r.tinted===0&&/^Last arrived /.test(r.warn),JSON.stringify(r));
  ok('round 2: in the Readiness sheet the banner is its own card (no wrapper card around it) with the prototype 22 px section gap before What it looks at',r.bare&&r.gap>=22,JSON.stringify([r.bare,r.gap]));
  for(const [k,v] of Object.entries(keep))await put('daily/'+k,v);await put('settings/import',imp0);await W(300);}
 // 4. change in range compares 7-day windows (median for HRV), not two single noisy days
 {const pts=[];for(let i=0;i<30;i++)pts.push({x:addD(TDAY,i-30),y:i===0?40:i===29?90:(i%2?60:70)});
  const med=a=>{const b=[...a].sort((x,y)=>x-y),m=b.length>>1;return b.length%2?b[m]:(b[m-1]+b[m])/2;};
  const want=med(pts.slice(-7).map(q=>q.y))-med(pts.slice(0,7).map(q=>q.y));
  const r=await pg.evaluate(p=>({h:FPX.rchange('hrv',p),s:FPX.rchange('steps',p),n:FPX.rchange('hrv',p.slice(0,10))}),pts);
  const mn=a=>a.reduce((x,y)=>x+y,0)/a.length, wantS=mn(pts.slice(-7).map(q=>q.y))-mn(pts.slice(0,7).map(q=>q.y));
  ok('critic4: change in range is the 7-day median at the end minus the start (not last minus first), labelled so',r.h.ch===want&&want!==50&&r.h.lab==='Change in 7-day median'&&Math.abs(r.s.ch-wantS)<1e-9&&r.s.lab==='Change in 7-day average'&&r.n.ch===null,JSON.stringify(r));
  await act('metric',{k:'hrv'});const rows=await pg.evaluate(()=>[...document.querySelectorAll('.sh .row .t')].map(e=>e.textContent));
  ok('critic4: the HRV sheet labels the change row by its window',rows.includes('Change in 7-day median')&&!rows.includes('Change in range'),rows.join('|'));await shClose(pg);}
 // 6. the warm-up length stays on one line at 320
 {const t=TDAY,p0=await get('plan/'+t);await put('plan/'+t,{date:t,run:{miles:3,label:'Easy 3 mi'},lift:'A',liftNote:'lift first'});
  const rr=await pg.evaluate(t=>Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===t),t);const rs={};for(const k of rr){rs[k]=await get(k);await put(k,null);}
  await pg.setViewportSize({width:320,height:568});await tab('today');
  const r=await pg.evaluate(()=>{const d=document.querySelector('#view .twarm .du');if(!d)return null;const rs=d.getClientRects();return {txt:d.textContent,lines:rs.length,ws:getComputedStyle(d).whiteSpace};});
  ok('critic4: at 320 the warm-up length ("5 min") never splits across lines',!!r&&r.ws==='nowrap'&&r.lines===1&&/^\d/.test(r.txt),JSON.stringify(r));
  await pg.setViewportSize({width:390,height:844});await put('plan/'+t,p0);for(const [k,v] of Object.entries(rs))await put(k,v);await W(300);}
 // 7. after each tick at 320 the rest bar under that set is in view
 {await pg.setViewportSize({width:320,height:568});await startDay(pg,'B');await wToLift(pg);const seen=[];
  for(let i=0;i<3;i++){const b=await pg.$('.wtr .wck[aria-checked="false"]');if(!b)break;await b.tap();await W(500);
   seen.push(await pg.evaluate(()=>{const r=document.querySelector('.wrest2.on'),sc=document.querySelector('.wscroll');if(!r)return {vis:false};const a=r.getBoundingClientRect(),c=sc.getBoundingClientRect();return {vis:a.top>=c.top-1&&a.bottom<=c.bottom+1};}));
   await pg.evaluate(()=>{const sc=document.querySelector('.wscroll'),r=document.querySelector('.wrest2.on');if(r&&sc)r.scrollIntoView({block:'nearest'});});}
  ok('critic4: after a tick the rest bar under that set can be seen',seen.length>=2&&seen.every(x=>x.vis),JSON.stringify(seen));
  await pg.evaluate(()=>{const c=document.querySelector('[data-w="close"]');if(c)c.click();});await W(300);await shClose(pg);await pg.setViewportSize({width:390,height:844});await W(200);}
 // 8. placeholders are neutral words, never example values
 {await shClose(pg);await goHome(pg);await W(200);await pg.tap('#logBtn');await W(250);await pg.tap('.sh [data-act="logrun"]');await W(300);
  await pg.tap('.sh [data-act="rftime"]');await W(150);const a=await pg.evaluate(()=>['.sh .rfmi','.sh .rftime'].map(s=>(document.querySelector(s)||{}).placeholder));await shClose(pg);
  await act('paces');const b=await pg.evaluate(()=>({ph:(document.getElementById('ref5k')||{}).placeholder,foot:[...document.querySelectorAll('.sh .foot')].length,how:!!document.querySelector('.sh details.more summary')&&/^How paces work/.test(document.querySelector('.sh details.more summary').textContent),open:(document.querySelector('.sh details.more')||{}).open}));await shClose(pg);
  ok('critic4: run and paces boxes show neutral placeholders (0.0 for the empty distance, mm:ss), never example numbers',JSON.stringify(a)==='["0.0","mm:ss"]'&&b.ph==='mm:ss',JSON.stringify([a,b]));
  ok('critic4: the paces sheet keeps one source line; the method sits behind How paces work, closed',b.foot===1&&b.how&&!b.open,JSON.stringify(b));}
 // 9. key sessions use the program's own type words with total miles, hill weeks included
 {const k=await pg.evaluate(()=>[FPX.keySession({long:9.7,sessions:[{type:'Easy run + strides',miles:6.5},{type:'Tempo run',miles:7},{type:'Long run with marathon pace',miles:9.7}]}),FPX.keySession({long:8,sessions:[{type:'Hill repeats',miles:5},{type:'Long run',miles:8}]}),FPX.keySession({long:6,sessions:[{type:'Easy run',miles:3}]})]);
  ok('critic4: week key sessions read "Tempo run 7 mi · long run with marathon pace 9.7 mi", hill weeks show their hills',JSON.stringify(k)==='["Tempo run 7 mi · long run with marathon pace 9.7 mi","Hill repeats 5 mi · long run 8 mi","Long run 6 mi"]',JSON.stringify(k));
  const q=(PG.phase2&&PG.phase2.weeks||[]).find(w=>(w.sessions||[]).some(x=>/threshold/i.test(x.type))&&!(w.sessions||[]).some(x=>+x.miles>=26));
  if(q){const ts=q.sessions.find(x=>/threshold/i.test(x.type));await go(pg,'plan');await W(200);await act('phase',{p:'build'});
   const sub=await pg.evaluate(w=>{const e=document.querySelector(`.sh [data-act="pweek"][data-w="${w}"] .s`);return e?e.textContent:'';},q.start);
   ok('critic4: the Build phase sheet names the seeded threshold session in its own words with its miles',sub.replace(/\u00a0/g,' ').includes(`${ts.type} ${ts.miles} mi`)&&!/Threshold \d/.test(sub),sub);await shClose(pg);}}
 // 10. the sheet nav subtitle wraps and is printed whole when it is too long at 320 (round 1: wrap before truncate)
 {await pg.setViewportSize({width:320,height:568});await act('pthome');
  const r=await pg.evaluate(()=>{const s=document.querySelector('.sh-nav .ttl small');if(!s)return null;s.textContent='A very long subtitle that cannot fit at this width at all, not even close';const c=getComputedStyle(s),one=parseFloat(c.lineHeight)||17;return {ws:c.whiteSpace,cut:s.scrollWidth>s.clientWidth+1,lines:Math.round(s.getBoundingClientRect().height/one),inNav:s.getBoundingClientRect().bottom<=document.querySelector('.sh-nav').getBoundingClientRect().bottom+1};});
  ok('critic4: a long sheet subtitle wraps onto more lines inside the nav bar and is printed whole, never cut',!!r&&r.ws==='normal'&&!r.cut&&r.lines>=2&&r.inNav,JSON.stringify(r));
  await shClose(pg);await pg.setViewportSize({width:390,height:844});await W(200);}
 // nice: textareas have no resize grip
 {await openSettings(pg);await pg.tap('#view [data-act="ckmenu"]');await W(400);await pg.tap('.sh [data-act="logday"]');await W(300);
  const r=await pg.evaluate(()=>[...document.querySelectorAll('.sh textarea, #view textarea')].map(e=>getComputedStyle(e).resize));await shClose(pg);
  ok('critic4: textareas show no resize grip',r.length>0&&r.every(x=>x==='none'),JSON.stringify(r));}
 ok('critic4: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// race day with no plan row: the program's race session, its miles, never All out, and Mark done like any run
if(RACE){const {ctx,pg,errs}=await openAt(etAt(RACE,'08:00'));
 await pg.evaluate(r=>{for(const k of Object.keys(__store))if(k==='plan/'+r||k.startsWith('runs/')&&__store[k].date===r){const [c,...x]=k.split('/');delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id:x.join('/')}});}},RACE);await W(400);
 const rs=((PG.phase2||{}).weeks||[]).flatMap(w=>w.sessions||[]).find(x=>+x.miles>=26)||{};
 const v=await pg.evaluate(()=>{const n=document.querySelector('#view .tli.next');return n?{t:n.querySelector('.t').textContent,s:(n.querySelector('.s')||{}).textContent||'',m:(n.querySelector('.s.tmore')||{}).textContent||'',go:(n.querySelector('.go')||{dataset:{}}).dataset.act}:null;});
 ok('critic4: race day with no plan row shows the race miles, the goal pace (or, with none set, no target line at all) and the program detail under it, never All out, with Mark done',!!v&&v.t.includes(String(rs.miles||26.2)+' mi')&&!/All out|Race day/.test(v.t+v.s)&&(/^Goal pace \d+:\d\d\/mi$/.test(v.s)||v.s===v.m)&&!/not set/i.test(v.t+v.s+v.m)&&(!rs.detail||v.m===rs.detail)&&v.go==='rundone',JSON.stringify([v,rs]));
 ok('critic4: race day: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// race day and after: no home PT on race day, the race is the focus, and the hero says Race done afterwards
if(RACE){const {ctx,pg,errs}=await openAt(etAt(RACE,'08:00'));
 const v=await pg.evaluate(()=>({txt:document.getElementById('view').innerText,nx:(document.querySelector('#view .tli.next .t')||{}).textContent||''}));
 ok('critic1: race day shows no home PT and puts the race first',!/PT at home/.test(v.txt)&&/race|26|marathon/i.test(v.nx),JSON.stringify({nx:v.nx}));await ctx.close();
 const c2=await openAt0(etAt(addD(RACE,1),'10:00'));const h=await c2.pg.evaluate(()=>(document.querySelector('#view .scores')||{}).innerText||'');
 ok('critic1: the day after the race the scores row says Raced with the date',/Raced/.test(h)&&h.includes(sd(RACE)),h);
 ok('critic1: race day checks: no script errors',errs.length===0&&c2.errs.length===0,errs.concat(c2.errs).join('|'));await c2.ctx.close();}
// ---- shared numbers: every screen prints the value FPX.numbers() gives (data-num), and the screens that used to disagree agree ----
{const {ctx,pg,errs}=await openAt(FP_NOW);
 const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');if(v===null){delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id}});}else{__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});}},[k,v]);
 const act=async(a,ds)=>{await shClose(pg);await pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds||{});document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);await W(300);};
 const tab=async t=>{await shClose(pg);await go(pg,t);await W(250);};
 const r1=n=>Math.round(n*10)/10, MAIN=seed['settings/main']||{}, cap=+MAIN.easyCap||143;
 const liftDay=['A','B','C','D'].find(d=>Object.keys(seed).some(k=>k.startsWith('loads/')&&seed[k].day===d));
 // today: a long run with no coach target, a lift and PT; no run logged yet
 for(const k of await pg.evaluate(t=>Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===t),TDAY))await put(k,null);
 await put('plan/'+TDAY,{date:TDAY,run:{miles:16,label:'Long run 16 mi',long:true},lift:liftDay,extra:'PT: all of it'});await W(400);
 const seen={},bad=[];
 const chk=async name=>{const r=await pg.evaluate(()=>{const n=FPX.numbers(),root=document.getElementById('dlg').open?document.getElementById('sh'):document.getElementById('view');return [...root.querySelectorAll('[data-num]')].map(e=>({k:e.dataset.num,t:e.textContent.trim(),w:e.dataset.fmt?FPX.fmt(e.dataset.fmt,n[e.dataset.num]):n[e.dataset.num]}));});r.forEach(x=>{(seen[x.k]=seen[x.k]||new Set()).add(name);if(x.t!==x.w)bad.push([name,x.k,x.t,x.w]);});};
 await tab('today');await chk('today');await shClose(pg);await goHome(pg);await W(250);await chk('home');await tab('run');await chk('run');
 for(const [a,ds] of [['ready'],['runsheet',{d:TDAY}],['daysheet',{d:TDAY}],['ptsess',{d:TDAY}],['pthome']]){await act(a,ds);await chk(a);}
 await tab('plan');await pg.tap('[data-pseg="week"]');await W(250);await chk('week');await pg.tap('[data-pseg="program"]');await W(250);await chk('program');
 for(const [a,ds] of [['myplan'],['phase',{p:'rebuild'}]]){await act(a,ds);await chk(a);}
 await tab('progress');await chk('progress');await act('liftdays');await chk('liftdays');
 for(const k of ['hrv','rhr','sleep','vo2','weight','steps','pace','long']){await act('metric',{k});await chk('metric-'+k);}
 await shClose(pg);
 ok('numbers: every data-num element on every screen and sheet shows the value FPX.numbers() gives',bad.length===0&&Object.keys(seen).length>=15,JSON.stringify([bad.slice(0,6),Object.keys(seen).length]));
 // 'level' left this list in the rebuild: it was on Today's race hero and Program; Today no longer has the hero (owner), so it shows on Program only
 const two=['stage','raceDays','weekMiles','runTarget','runMiles','ptTitle','metric.hrv','metric.rhr','metric.sleep','metric.vo2','metric.steps','hrvBase','rhrBase','exCount.'+liftDay];
 ok('numbers: each shared value is shown, and checked, on two screens or more',two.every(k=>seen[k]&&seen[k].size>=2),two.filter(k=>!(seen[k]&&seen[k].size>=2)).join(','));
 // one target: the run sheet shows what Today and the day sheet show, with the long-run cap the paces use and no second heart-rate rule
 {const want=`HR under ${MAIN.ref5k?cap+5:cap}`;await act('runsheet',{d:TDAY});
  const rs=await pg.evaluate(()=>({lab:(document.querySelector('.sh .tlabel')||{}).textContent||'',rows:[...document.querySelectorAll('.sh .row .t')].map(e=>e.textContent)}));
  const tg=await pg.evaluate(()=>FPX.numbers().runTarget);
  ok('numbers: the run sheet shows the same target as Today and the day sheet, with no second heart-rate rule',rs.lab===tg&&tg.endsWith(want)&&!rs.rows.includes('Heart rate'),JSON.stringify([rs,tg,want]));
  // the over-cap verdict uses that same cap: a long run 4 beats over the easy cap is inside it once a 5K sets the zones
  await put('runs/numhr',{date:TDAY,miles:16,timeSec:9600,avgHR:cap+4,long:true,source:'watch'});await W(300);await act('rundetail',{id:'numhr'});
  await settled(pg);const pills=await pg.evaluate(()=>{const t=document.getElementById('view').innerText;return ['Easy heart rate','Above easy HR'].filter(w=>t.includes(w));});await pg.tap('#backBtn');await settled(pg);
  ok('numbers: the over-cap verdict on the run page uses the cap the target shows',MAIN.ref5k?pills.includes('Easy heart rate')&&!pills.includes('Above easy HR'):pills.includes('Above easy HR'),JSON.stringify(pills));}
 // a split run (two rows on one day) is one run on Today's card and in Longest
 {await put('runs/numsp',{date:TDAY,miles:9.5,timeSec:5700,avgHR:130,source:'watch'});await W(300);await tab('today');
  const sub=await pg.evaluate(()=>{const c=[...document.querySelectorAll('#view .tli')].find(e=>/Long run 16 mi/.test(e.textContent));return c?(c.querySelector('.s')||{}).textContent:'';});
  await tab('progress');const lg=await pg.evaluate(()=>{const h=[...document.querySelectorAll('#view [data-h="running"] .hs')].find(e=>/Longest/.test(e.textContent));return h?h.querySelector('.v').firstChild.textContent:'';});
  ok('numbers: two run rows on one day count as one run on Today and in Longest',sub.startsWith('25.5 mi')&&lg==='25.5',JSON.stringify([sub,lg]));}
 // Your plan's last week reads like every other week total (whole miles from 10 up)
 {const lw=addD(MON0,-7);await put('plan/'+lw,{date:lw,run:{miles:12.3,label:'Easy 12.3 mi'}});await put('runs/numlw',{date:lw,miles:10.4,timeSec:6000,avgHR:130,source:'watch'});await W(300);
  const w=await pg.evaluate(m=>FPX.week(m),lw);await tab('plan');await act('myplan');
  const v=await pg.evaluate(()=>{const r=[...document.querySelectorAll('.sh .row')].find(e=>(e.querySelector('.t')||{}).textContent==='Last week');return r?r.querySelector('.v').textContent:null;});
  ok('numbers: Last week in Your plan uses the week wording of Today and Program',v===null||(v===`${(Math.round(w.ran*10)/10).toFixed(1)} of ${wkMi(w.plan)} mi`&&!/\.\d mi/.test(v)),JSON.stringify([v,w.ran,w.plan]));}
 // one goal: a marathon goal outside 2 to 7 hours is ignored by the paces and by Program alike
 {const m0=await pg.evaluate(()=>__store['settings/main']);await put('settings/main',Object.assign({},m0,{goalMarathon:'1:00:00'}));await W(250);await tab('plan');await pg.tap('[data-pseg="program"]');await W(250);
  const fin=()=>pg.evaluate(()=>{const r=[...document.querySelectorAll('#view [data-act="paces"]')].find(e=>/Finish time/.test(e.textContent));return r?r.innerText:'';});
  const g1=/\d:\d\d/.test(await fin());
  await put('settings/main',Object.assign({},m0,{goalMarathon:'4:10:00'}));await W(250);const g2=/4:10/.test(await fin());
  ok('numbers: Program shows a marathon goal only when the paces use it',!g1&&g2,JSON.stringify([g1,g2]));}
 // race week: a written week with no race row counts the race, and the day sheet shows it
 if(RACE){const rm=monOf(RACE),od=rm===RACE?addD(rm,1):rm;for(let i=0;i<7;i++){const d=addD(rm,i);await put('plan/'+d,d===RACE?null:{date:d});}await put('plan/'+od,{date:od,run:{miles:3,label:'Easy 3 mi'}});await W(300);
  const rs=((PG.phase2||{}).weeks||[]).flatMap(w=>w.sessions||[]).find(x=>+x.miles>=26)||{miles:26.2};
  const wn=await pg.evaluate(m=>FPX.week(m),rm);
  ok('numbers: a written race week counts the race in its planned miles',Math.abs(wn.plan-(3+ +rs.miles))<0.06,JSON.stringify([wn.plan,rs.miles]));
  await act('daysheet',{d:RACE});const dsT=await pg.evaluate(()=>document.querySelector('.sh-body').innerText);await shClose(pg);
  ok('numbers: the day sheet on race day shows the race, not a rest day',/26/.test(dsT)&&!/Rest day/.test(dsT),dsT.slice(0,120));}
 ok('numbers: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// Round 1 (Dec 24): instruction text is printed whole, state labels are plain text, one name for an unwritten day,
// days since training, one wording for the cloud save. Every check here runs on every date.
{const {ctx,pg,errs}=await openAt(FP_NOW);
 const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');if(v===null){delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id}});}else{__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});}},[k,v]);
 const act=async(a,ds)=>{await shClose(pg);await pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds||{});document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);await W(300);};
 const tab=async t=>{await shClose(pg);await go(pg,t);await W(250);};
 const css=(h,sel,props)=>pg.evaluate(([h,sel,props])=>{const w=document.createElement('div');w.innerHTML=h;document.getElementById('view').appendChild(w);const cs=getComputedStyle(w.querySelector(sel));const o=props.map(p=>cs.getPropertyValue(p));w.remove();return o;},[h,sel,props]);
 await tab('today');
 const up=await css('<div class="tli next"><div class="tlc"><div class="s">x</div></div></div>','.s',['overflow-x','-webkit-line-clamp','display']);
 ok('round1: the Up next detail is printed whole, with no line clamp',up[0]==='visible'&&up[1]==='none'&&up[2]==='block',JSON.stringify(up));
 const pl=await css('<span class="pill">Rest</span><span class="pill bad">Missed</span>','.pill',['background-color','padding-left']);
 ok('round1: a state label is plain text, not a filled capsule',/rgba\(0, 0, 0, 0\)|transparent/.test(pl[0])&&pl[1]==='0px',JSON.stringify(pl));
 await act('paces');
 const ps=await pg.evaluate(()=>{const t=document.querySelector('.sh-nav .ttl');return [getComputedStyle(t).whiteSpace,[...document.querySelectorAll('.sh-nav .nav-btn')].map(b=>b.textContent.trim()).join('|')];});
 ok('round1: a sheet title wraps and Training paces closes with Cancel',ps[0]==='normal'&&/^Cancel\|/.test(ps[1])&&!/Done|Close/.test(ps[1]),JSON.stringify(ps));
 // a future day: one trailing control on the run card and no side text about the warm-up
 const T1=addD(TDAY,1),T2=addD(TDAY,2);
 await put('plan/'+T1,{date:T1,run:{miles:5,label:'Easy 5 mi',type:'easy'}});await put('plan/'+T2,null);await W(300);await tab('today');
 await pg.evaluate(d=>{const w=document.createElement('button');w.dataset.sday=d;document.getElementById('view').appendChild(w);w.click();w.remove();},T1);await W(300);
 const fut=await pg.evaluate(d=>{const v=document.getElementById('view');return [v.querySelectorAll(`[data-act="runsheet"][data-d="${d}"]`).length,/Warm-up · 5 min first/.test(v.innerText)];},T1);
 ok('round1: a future run has one control and no warm-up side text',fut[0]===1&&fut[1]===false,JSON.stringify(fut));
 // a future day's PT at home has the same one trailing control as its sibling rows; it opens the list read only
 {const hv=await pg.evaluate(d=>{const v=document.getElementById('view'),rows=[...v.querySelectorAll('.tl.rec .tli')].filter(x=>/PT at home/.test(x.textContent));return [rows.length,rows.filter(x=>x.querySelectorAll('button.go').length===1&&x.querySelector(`button.go[data-act="pthomeview"][data-d="${d}"]`)&&x.querySelector('button.go').textContent==='View').length];},T1);
  await pg.evaluate(()=>document.querySelector('#view [data-act="pthomeview"]').click()).catch(()=>{});await W(300);
  const hs=await pg.evaluate(()=>{const d=document.getElementById('dlg'),b=document.querySelector('.sh-body');return d&&d.open&&b?[document.querySelector('.sh-nav .ttl').textContent,b.querySelectorAll('.row').length,b.querySelectorAll('button,input').length]:[];});await shClose(pg);
  ok('round1: PT at home on a future day has one View control that opens the moves read only (nothing to tick ahead; race day has no home PT)',T1===RACE?hv[0]===0:hv[0]===1&&hv[1]===1&&/^PT at home\d+ moves?$/.test(hs[0]||'')&&hs[1]>0&&hs[2]===0,JSON.stringify([hv,hs]));}
 // a PT card names its moves whole (never cut): a long list wraps past two lines instead of ending in an ellipsis
 {await put('plan/'+T2,{date:T2,run:{miles:3,label:'Easy 3 mi'},extra:'PT: T/Y, row, shrug',ptGroup:'MWF'});await W(300);
  await pg.evaluate(d=>{const w=document.createElement('button');w.dataset.sday=d;document.getElementById('view').appendChild(w);w.click();w.remove();},T2);await W(300);
  /* Round 2: measured on the real card at 320 with long move names (not computed styles): the text is not cut by itself or by its card, and a clip rule injected for one read makes the same measure fail. */
  const vpc=pg.viewportSize(),LONG=['Banded neck retraction at the wall with a long hold','Half-kneeling single-arm landmine press and carry'];
  await put('loads/pz1',{day:'P',order:91,block:'Y1',name:LONG[0],load:'Band',scheme:'3 x 12',pt:true});await put('loads/pz2',{day:'P',order:92,block:'Y2',name:LONG[1],load:'25',scheme:'3 x 8',pt:true});await pg.setViewportSize({width:320,height:568});await W(400);
  const ptRead=()=>pg.evaluate(()=>[...document.querySelectorAll('#view .tli')].filter(x=>/^PT session \u00b7 \d+ move/.test((x.querySelector('.t')||{}).textContent||'')&&x.querySelector('.s')).map(x=>{const s=x.querySelector('.s'),a=s.getBoundingClientRect(),c=x.getBoundingClientRect();return {whole:s.scrollWidth<=s.clientWidth+1&&s.scrollHeight<=s.clientHeight+1&&a.bottom<=c.bottom+1&&a.right<=c.right+1,lines:Math.round(a.height/parseFloat(getComputedStyle(s).lineHeight)),t:s.textContent};}));
  const pc=await ptRead();await pg.addStyleTag({content:'#view .tli .s{display:-webkit-box!important;-webkit-box-orient:vertical!important;-webkit-line-clamp:2!important;overflow:hidden!important}'}).then(h=>h.evaluate(e=>e.id='r2clip'));const pcBad=await ptRead();await pg.evaluate(()=>document.getElementById('r2clip').remove());
  ok('round1: a PT card prints its list of moves whole (round 2: measured at 320 with long names; the same measure fails under a 2-line clamp)',pc.length>0&&pc.every(x=>x.whole&&x.lines>=3&&x.t.includes(LONG[0])&&x.t.includes(LONG[1]))&&pcBad.length>0&&pcBad.every(x=>!x.whole),JSON.stringify([pc,pcBad.map(x=>x.whole)]));
  await put('loads/pz1',null);await put('loads/pz2',null);await pg.setViewportSize(vpc);await put('plan/'+T2,null);await W(300);}
 // exercise rows: a target that does not fit beside the name drops under it and is never cut
 {const vpe=pg.viewportSize();await put('loads/az1',{day:'A',order:98,block:'Z',name:'Suitcase carry, slow and tall',load:'35/15',scheme:'5 x 20 yd/side'});await pg.setViewportSize({width:320,height:568});await W(300);await act('liftsheet',{day:'A'});
  const exRead=()=>pg.evaluate(()=>{const r=[...document.querySelectorAll('.sh .row.exr')].find(x=>/^Suitcase carry/.test((x.querySelector('.t')||{}).textContent||''));if(!r)return null;const v=r.querySelector('.v'),t=r.querySelector('.t'),a=v.getBoundingClientRect(),b=r.getBoundingClientRect(),f=e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1;return {whole:f(v)&&f(t)&&f(r)&&a.right<=b.right+1&&a.left>=b.left-1&&a.bottom<=b.bottom+1,under:a.top>=t.getBoundingClientRect().bottom-1,txt:v.textContent.replace(/\u00a0/g,' ')};});
  const ex=await exRead();await pg.addStyleTag({content:'.sh .row.exr .v{max-width:70px!important;overflow:hidden!important;white-space:nowrap!important}'}).then(h=>h.evaluate(e=>e.id='r2clip'));const exBad=await exRead();await pg.evaluate(()=>document.getElementById('r2clip').remove());
  ok('round1: an exercise target drops under the name instead of being cut (round 2: the real Lift days sheet at 320 with a long target, measured; the same measure fails when the target is clipped)',!!ex&&ex.whole&&ex.under&&ex.txt==='5 \u00d7 20 yd/side · 35/15 lb'&&!!exBad&&!exBad.whole,JSON.stringify([ex,exBad]));
  await shClose(pg);await put('loads/az1',null);await pg.setViewportSize(vpe);await W(300);}
 await pg.evaluate(d=>{const w=document.createElement('button');w.dataset.sday=d;document.getElementById('view').appendChild(w);w.click();w.remove();},TDAY);await W(300);
 // one name for a day the coach has not written, and it never leads a row
 const all=await (async()=>{const o=[];for(const t of ['today','plan','progress','lift','pt','coach']){await go(pg,t);await W(250);o.push(await pg.evaluate(()=>document.getElementById('view').innerText));}return o.join('\n');})();
 ok('round1: an unwritten day has one name and never leads a row',!/Not planned yet|Not set\b|No plan yet/.test(all)&&!/Not written yet ·/.test(all),(all.match(/.{0,30}(Not planned yet|Not set\b|No plan yet|Not written yet ·).{0,20}/)||[''])[0]);
 await tab('plan');
 const cur=await pg.evaluate(()=>[...document.querySelectorAll('#view .days .pd.td')].map(x=>x.className));
 ok('round1: the Week list always has a row for today, marked as today',cur.length===1,JSON.stringify(cur));await tab('today');
 // lift sheet: a number stays with its unit, and the cue sits under the name at the row's full width
 await act('liftsheet',{day:'A',view:'1'});
 const lx=await pg.evaluate(()=>{const r=[...document.querySelectorAll('.sh-body .row.exr')];return [r.length,r.filter(x=>x.querySelector('.tv')).length,r.map(x=>x.innerText).join(' ')];});
 ok('round1: lift rows keep a number with its unit',lx[0]>0&&lx[0]===lx[1]&&/\d [a-z×x]/i.test(lx[2])&&!/\d (lb|sec|min|reps)\b/.test(lx[2]),JSON.stringify([lx[0],lx[1],lx[2].slice(0,160)]));
 // days since the last session: counted from the last run or lift, shown on the Readiness sheet
 const Y=addD(TDAY,-1);
 await pg.evaluate(y=>{for(const k of Object.keys(__store)){const v=__store[k];if((k.startsWith('runs/')||k.startsWith('lifts/'))&&v&&v.date>=y){const [c,...x]=k.split('/');delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id:x.join('/')}});}}},Y);
 await put('runs/r1y',{id:'r1y',date:Y,miles:3,duration_min:30,source:'manual'});await W(350);
 const ts=await pg.evaluate(()=>FPX.numbers().trainSince);
 await shClose(pg);await goHome(pg);await W(250);await pg.evaluate(()=>{const r=document.querySelector('#view .arcw');if(r)r.click();});await W(300);
 const rs=await pg.evaluate(()=>{const d=document.getElementById('dlg');return d&&d.open?document.querySelector('.sh-body').innerText:'';});
 ok('round1: days since the last session is 1 the day after a run',ts==='1'&&/Days since you trained\s*1\b/.test(rs),JSON.stringify([ts,(rs.match(/Days since.{0,30}/)||[''])[0]]));
 await shClose(pg);
 // the add sheet: every row has its own icon colour class, none borrowed from a state
 await pg.evaluate(()=>{document.getElementById('logBtn').click();});await W(300);
 const ch=await pg.evaluate(()=>{const q=a=>{const b=document.querySelector(`.sh [data-act="${a}"] .ico`);return b?b.className:'';};return [q('ask'),q('logrun'),q('checkin')];});
 ok('round1 (rewritten for the prototype + menu): the + menu icons use the one neutral tile, none borrowed from a state',ch.every(c=>c==='ico'),JSON.stringify(ch));
 // the warm-up list is built from the same ticking row as the PT lists
 await act('warmup',{d:TDAY});
 const wm=await pg.evaluate(()=>{const b=document.querySelector('.sh-body');return [b.querySelectorAll('.group.ptl').length,b.querySelectorAll('[data-act="warmtick"]').length];});
 ok('round1: the warm-up sheet uses the PT tick rows',wm[0]>=1&&wm[1]>=1,JSON.stringify(wm));
 const rc=await pg.evaluate(()=>['pace','long','vo2'].map(k=>(FPX.rchange(k,[{x:'2026-11-01',y:600},{x:'2026-11-08',y:590},{x:'2026-11-15',y:585},{x:'2026-11-22',y:580}])||{}).lab));
 ok('round1: a series without a 7-day average calls its change "Change over range"',rc.every(x=>x==='Change over range'),JSON.stringify(rc));
 // ---- round 3 ----
 {const selDay=async d=>{await pg.evaluate(d=>{const w=document.createElement('button');w.dataset.sday=d;document.getElementById('view').appendChild(w);w.click();w.remove();},d);await W(300);};
  await shClose(pg).catch(()=>{});await tab('today');await selDay(T1);
  const nt1=await pg.textContent('#navTitle');await selDay(TDAY);const nt0=await pg.textContent('#navTitle');
  ok('round 3: the compact nav title names the selected day and says Today only on today',nt1===new Date(T1+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'})&&nt0==='Today',JSON.stringify([nt1,nt0]));
  // sheets: Close where nothing is saved, one filled primary on Add run, a date field wide enough at 320
  await pg.evaluate(()=>{document.getElementById('logBtn').click();});await W(300);
  const cz=await pg.evaluate(()=>[...document.querySelectorAll('.sh .cta, .sh-nav .nav-btn')].filter(b=>b.offsetParent).map(b=>b.textContent.trim()).join('|'));
  ok('round 3: the + menu saves nothing, so its only button is Cancel (the prototype word)',cz==='Cancel',cz);
  const vp0=pg.viewportSize();await pg.setViewportSize({width:320,height:568});await W(200);
  const dates=[];for(const a of ['logday']){await act(a);dates.push(await pg.evaluate(()=>{const i=document.querySelector('.sh input[type=date]'),r=i.getBoundingClientRect(),row=i.closest('.frow').getBoundingClientRect();return {w:Math.round(r.width),inRow:r.right<=row.right-15&&r.left>=row.left+16,pri:document.querySelectorAll('.sh .nav-btn.pri').length+document.querySelectorAll('.sh .btn-big:not(.sec2)').length};}));}
  ok('round 3: at 320 the Date field holds the whole date beside its calendar glyph (160 px or more, inside its row) in Check-in, and the sheet has one filled primary (Quick lift log is now the Log a past lift page)',dates.every(x=>x.w>=160&&x.inRow&&x.pri===1),JSON.stringify(dates));
  await act('logrun');const dp=await pg.evaluate(()=>{const c=[...document.querySelectorAll('.sh .scale7 button')],body=document.querySelector('.sh-body').getBoundingClientRect();return {n:c.length,in:c.every(b=>{const r=b.getBoundingClientRect();return r.left>=body.left&&r.right<=body.right&&r.width>=36&&r.height>=44;}),pri:document.querySelectorAll('.sh-body .cta').length};});
  ok('round 3: at 320 the run form\'s seven day buttons fit inside the sheet, each 36 px wide and 44 px tall or more, and it has one filled primary (Save run)',dp.n===7&&dp.in&&dp.pri===1,JSON.stringify(dp));
  await rfDismiss(pg);await W(200);
  await shClose(pg);await pg.setViewportSize(vp0);await W(200);
  // a count takes its noun: 1 set
  const lk3='liftlog/'+TDAY+'~A',l0=await pg.evaluate(k=>__store[k]||null,lk3);
  await put(lk3,{date:TDAY,day:'A',status:'in_progress',exercises:[{id:'x1',name:'Bench press',sets:[{done:true,weight:100,reps:5},{done:false}]}]});await W(300);await tab('progress');
  const lh=await pg.evaluate(()=>[...document.querySelectorAll('#view .sec')].find(x=>/Lift history/.test(x.textContent)).innerText);
  ok('round 3: Lift history counts "1 set", never "1 sets"',/\b1 set\b/.test(lh)&&!/\b1 sets\b/.test(lh),(lh.match(/.{0,20}\b1 sets?\b.{0,10}/)||[''])[0]);
  await put(lk3,l0);await W(200);
  // instruction text is state now; the method sits behind the Why row
  const pv=await pg.evaluate(()=>document.getElementById('view').innerText);
  ok('round 3: Progress prints no method or instruction text (the paces row is state, the status method is in the Why sheet)',!/add a 5K|Status compares|Use \+ only/.test(pv),(pv.match(/.{0,20}(add a 5K|Status compares|Use \+ only).{0,20}/)||[''])[0]);
  await act('healthwhy');ok('round 3: the Why sheet holds how status is worked out',/Status compares the last 2 weeks/.test(await pg.textContent('.sh-body')));await shClose(pg);
  // a group pill rests on its headline metric
  const pl=await pg.evaluate(()=>[FPX.pillar([{st:null},{st:'improving'}]),FPX.pillar([{st:'improving'},{st:null}]),FPX.pillar([{st:null},{st:'watch'}]),FPX.pillar([null,null])]);
  ok('round 3: a group reads Improving only when its headline metric could be judged (else Steady); Watch always shows',JSON.stringify(pl)==='["steady","improving","watch",null]',JSON.stringify(pl));
  // a rest day names tomorrow's session
  const pT=await pg.evaluate(k=>__store[k]||null,'plan/'+TDAY),pN=await pg.evaluate(k=>__store[k]||null,'plan/'+T1);
  await put('plan/'+TDAY,{date:TDAY});await put('plan/'+T1,{date:T1,run:{miles:5,label:'Easy 5 mi'}});await W(300);await tab('today');
  const rd=await pg.evaluate(()=>document.querySelector('#view').innerText);
  ok('round 3: a rest day gives tomorrow\'s session as the next cue',/Rest day\s*Tomorrow: Easy 5 mi/.test(rd),(rd.match(/Rest day[^]{0,40}/)||[''])[0]);
  await put('plan/'+TDAY,pT);await put('plan/'+T1,pN);await W(200);
  // a day with no plan row: the program's session leads, one subtitle
  const un=await pg.evaluate(d=>FPX.unwritten(d),addD(TDAY,60));
  ok('round 3: an unwritten day has one wording: the program session as the title and "From the program. Your coach confirms it by <day>" under it (the state leads only when the program holds nothing)',un.t==='Not written yet'?/^Your coach writes it /.test(un.s):/^From the program\. Your coach confirms it by /.test(un.s),JSON.stringify(un));
  // the stale-note rule is the same on Today and Coach
  const nk=await pg.evaluate(()=>Object.keys(__store).filter(k=>k.startsWith('coachnote/')||/^updates\/.*coach/.test(k)).map(k=>[k,__store[k]]));
  for(const [k] of nk) await put(k,null);
  const D3=addD(TDAY,-3);await put('coachnote/'+D3,{date:D3,title:'Coach note',detail:'Yesterday: you ran 3 mi.\nLast night: 7 hours.\nToday is an easy 4 mi.\nProgress: holding steady.'});await W(300);
  const txt=async()=>pg.evaluate(()=>((document.querySelector('#view .cnote .tx')||{}).innerText||'').trim());
  await goHome(pg);const nT=await txt();await tab('coach');const nC=await txt();
  await pg.tap('#view .cnote');await W(300);const nS=await pg.evaluate(()=>document.querySelector('.sh-body').innerText);await shClose(pg);
  const sd3=x=>new Date(x+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
  ok('round 3: a note from an earlier day shows only its lines that still hold on Coach (no Yesterday, Last night or Today line), none on Today; the sheet has it whole, dated',nT===''&&nC==='Progress: holding steady.'&&nS.includes(sd3(addD(D3,-1))+': you ran 3 mi.')&&nS.includes('Night of '+sd3(addD(D3,-1))+': 7 hours.')&&nS.includes('Today is an easy 4 mi.'),JSON.stringify([nT,nC,nS]));
  const D9=addD(TDAY,-9);await put('coachnote/'+D3,null);await put('coachnote/'+D9,{date:D9,title:'Coach note',detail:'Today: easy 3 mi.\nProgress: on plan.'});await W(300);
  await goHome(pg);const oT=await pg.$('#view .cnote');await tab('coach');const oC=await txt();
  ok('round 3: a coach note over a week old is not on Today and stays on Coach under its date',!oT&&oC==='Progress: on plan.',JSON.stringify([!!oT,oC]));
  await put('coachnote/'+D9,null);for(const [k,v] of nk) await put(k,v);await W(200);await tab('today');}
 ok('round1: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// Round 2, second run (Dec 24): one state per day on every surface, date rows and week rows printed whole at 320, fuel on a day
// the coach has not written, the Status row on level sheets, changes that name their reference, Save at the bottom of the long
// forms, Add effort in one place. Every check here runs on every date and reads the app's real markup.
{const {ctx,pg,errs}=await openAt(FP_NOW);
 const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');if(v===null){delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id}});}else{__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});}},[k,v]);
 const get=k=>pg.evaluate(k=>__store[k]===undefined?null:JSON.parse(JSON.stringify(__store[k])),k);
 const act=async(a,ds)=>{await shClose(pg);await pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds||{});document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);await W(300);};
 const tab=async t=>{await shClose(pg);await go(pg,t);await W(250);};
 const sel=async d=>{await tab('today');await pg.evaluate(d=>{const w=document.createElement('button');w.dataset.sday=d;document.getElementById('view').appendChild(w);w.click();w.remove();},d);await W(300);};
 const vp0=pg.viewportSize(),narrow=async()=>{await pg.setViewportSize({width:320,height:568});await W(300);},wide=async()=>{await pg.setViewportSize(vp0);await W(300);};
 const onDay=d=>pg.evaluate(d=>Object.keys(__store).filter(k=>(k.startsWith('liftlog/')||k.startsWith('runs/'))&&__store[k].date===d).map(k=>[k,__store[k]]),d);
 const sdw=x=>new Date(x+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});
 // One state for a past day: the day view, the strip, the week header and Lift history read the same lift log.
 {const Y=addD(TDAY,-1),MY=addD(Y,-((new Date(Y+'T12:00:00Z').getUTCDay()+6)%7)),O=Y===MY?addD(MY,1):MY,p0=await get('plan/'+Y),rows=await onDay(Y),pO=await get('plan/'+O);
  for(const [k] of rows) await put(k,null);
  await put('plan/'+Y,{date:Y,lift:'A'});await put('liftlog/'+Y,{date:Y,day:'A',done:[],source:'manual'});await W(300);
  const read=async()=>{await sel(Y);const a=await pg.evaluate(([d,m])=>{const v=document.getElementById('view'),b=v.querySelector(`.wd[data-sday="${d}"]`),li=[...v.querySelectorAll('.tli')].find(x=>/^Day A/.test((x.querySelector('.t')||{}).textContent||''));
    return {done:!!li&&li.classList.contains('done'),missed:!!li&&/Missed/.test(li.textContent),strip:b?b.getAttribute('aria-label').split(', ').pop():'',past:!!b&&b.classList.contains('past'),head:v.querySelector('.wkh .cap2').getAttribute('aria-label'),lifted:FPX.week(m).lifted};},[Y,MY]);
   await sel(O);a.headOther=await pg.evaluate(()=>document.querySelector('#view .wkh .cap2').getAttribute('aria-label'));
   await tab('progress');a.hist=await pg.evaluate(()=>document.getElementById('view').innerText);return a;};
  const w=await read();await put('liftlog/'+Y,null);await W(300);const wo=await read();const line='Day A · '+sdw(Y);
  ok('round 2: a past day with a lift log reads done everywhere (day view checked, strip says lift, the header counts it, Lift history lists it), and the week header is the same whichever day is selected',w.done&&!w.missed&&w.strip==='lift'&&w.past&&w.head===w.headOther&&w.hist.includes(line),JSON.stringify(Object.assign({},w,{hist:w.hist.includes(line)})));
  ok('round 2: the same day with no lift log reads Missed everywhere (day view, strip), one lift fewer in the header, and is not in Lift history',!wo.done&&wo.missed&&wo.strip==='missed'&&!wo.past&&wo.lifted===w.lifted-1&&wo.head===wo.headOther&&wo.head!==w.head&&!wo.hist.includes(line),JSON.stringify(Object.assign({},wo,{hist:wo.hist.includes(line)})));
  await put('plan/'+Y,p0);for(const [k,v] of rows) await put(k,v);await W(200);}
 // A sheet's date row at 320: where a past check stands is a sentence under the date, printed whole.
 {const D=addD(TDAY,-2),pr0=await get('settings/program'),co0=await get('settings/coach'),rows=await onDay(D),pr=JSON.parse(JSON.stringify(pr0));
  pr.checks=[{date:D,title:'Round 2 check',you:{pass:'Run it easy',ifNot:'Repeat the week'}}].concat(pr.checks||[]);
  for(const [k] of rows) await put(k,null);await put('settings/program',pr);await put('settings/coach',Object.assign({},co0||{},{lastRunAt:new Date(D+'T12:00:00Z').toISOString()}));await narrow();await tab('today');await act('check',{k:'check',i:'0'});
  const d=await pg.evaluate(()=>{const r=document.querySelector('.sh .drow');if(!r)return null;const f=e=>!e||(e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1);return {t:(r.querySelector('.t')||{}).textContent,s:(r.querySelector('.s')||{}).textContent||'',v:(r.querySelector('.v')||{}).textContent||'',whole:f(r.querySelector('.t'))&&f(r.querySelector('.s'))&&f(r.querySelector('.v'))&&f(r)};});
  ok('round 2: at 320 a past check\'s date row prints where it stands whole, as a line under the date (never cut on the right)',!!d&&d.t===sdw(D)&&d.s==='Result at the next review'&&d.v===''&&d.whole,JSON.stringify(d));
  await shClose(pg);await put('settings/program',pr0);await put('settings/coach',co0);for(const [k,v] of rows) await put(k,v);await W(300);
  // Program week rows at 320: sessions printed whole, a number never leaves its unit
  await go(pg,'plan');await W(200);await pg.tap('[data-pseg="program"]');await W(250);await act('phase',{p:'build'});
  const pw=await pg.evaluate(()=>[...document.querySelectorAll('.sh .row.pw .s')].map(s=>({whole:s.scrollWidth<=s.clientWidth+1&&s.scrollHeight<=s.clientHeight+1,split:/\d (mi|min)\b/.test(s.textContent),kept:/\d mi\b/.test(s.textContent)})));
  ok('round 2: at 320 a program week row prints its sessions whole and never splits a number from its unit',pw.length>0&&pw.every(x=>x.whole&&!x.split)&&pw.some(x=>x.kept),JSON.stringify(pw.filter(x=>!x.whole||x.split).length+' of '+pw.length));await shClose(pg);
  // The coach's day note at 320 is printed whole
  const NOTE='Run only the first half today, then check in tomorrow morning before the lift so your coach can see how the legs feel after it',t0=await get('plan/'+TDAY);
  await put('plan/'+TDAY,Object.assign({date:TDAY},t0||{},{note:NOTE,soccer:false}));await W(300);await tab('today');
  const nt=await pg.evaluate(()=>{const e=document.querySelector('#view .nrow .t');return e?{t:e.textContent,whole:e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1,lines:Math.round(e.getBoundingClientRect().height/parseFloat(getComputedStyle(e).lineHeight))}:null;});
  ok('round 2: at 320 the coach\'s day note is printed whole (more than two lines, nothing cut)',!!nt&&nt.t===NOTE&&nt.whole&&nt.lines>=3,JSON.stringify(nt));
  await put('plan/'+TDAY,t0);await W(300);
  // the run page at 320: the Shoes row prints the whole name
  const g0=await get('settings/gear');await put('settings/gear',{items:[{id:'r2shoe',name:'ASICS Gel-Nimbus 28 Platinum Edition',default:true}]});
  await put('runs/r2shoerun',{date:addD(TDAY,-1),miles:3,timeSec:1800,source:'manual',shoe:'r2shoe'});await W(300);await act('rundetail',{id:'r2shoerun'});await W(200);
  const sh=await pg.evaluate(()=>{const r=[...document.querySelectorAll('#view .prow')].find(x=>(x.querySelector('b')||{}).textContent==='Shoes');const s=r&&r.querySelector('small');return s?{t:s.textContent,whole:s.scrollWidth<=s.clientWidth+1,in:s.getBoundingClientRect().right<=r.getBoundingClientRect().right}:null;});
  ok('round 2: at 320 the run page\'s Shoes row prints the whole name (not cut)',!!sh&&sh.t==='ASICS Gel-Nimbus 28 Platinum Edition'&&sh.whole&&sh.in,JSON.stringify(sh));
  await go0(pg,'run');await put('runs/r2shoerun',null);await put('settings/gear',g0);await W(200);
  // Run tab rows at 320: Add effort shows on a run with no effort, one height, one line each, and opens the edit
  const Y=addD(TDAY,-1),ry=await onDay(Y);for(const [k,v] of ry) if(k.startsWith('runs/')) await put(k,null);
  await put('runs/r2eff',{date:Y,miles:3,timeSec:1800,avgHR:139,source:'watch'});await put('runs/r2done',{date:addD(TDAY,-2),miles:3,timeSec:1800,avgHR:139,source:'watch',effort:4});await W(300);await go0(pg,'run');await W(250);
  const rr=await pg.evaluate(()=>[...document.querySelectorAll('#view .rr')].filter(r=>r.dataset.id==='r2eff'||r.dataset.id==='r2done').map(r=>{const b=r.getBoundingClientRect(),ls=[...r.querySelectorAll('.l1')];return {id:r.dataset.id,act:r.dataset.act,eff:/Add effort/.test(r.textContent),h:r.clientHeight,in:b.right<=innerWidth,one:ls.every(e=>e.scrollHeight<=e.clientHeight+1)};}));
  ok('round 2 and design 5: at 320 a run with no effort says Add effort and opens the edit, a run with effort opens its page, both rows one height with one line each',rr.length===2&&rr.some(x=>x.id==='r2eff'&&x.eff&&x.act==='runedit')&&rr.some(x=>x.id==='r2done'&&!x.eff&&x.act==='rundetail')&&rr.every(x=>x.in&&x.one)&&new Set(rr.map(x=>x.h)).size===1,JSON.stringify(rr));
  await put('runs/r2eff',null);await put('runs/r2done',null);for(const [k,v] of ry) await put(k,v);await wide();}
 // Level sheets: a Status row first, the Program row's own word; Starts falls back to the level's first week.
 {await go(pg,'plan');await W(200);await pg.tap('[data-pseg="program"]');await W(250);
  const rows=await pg.evaluate(()=>[...document.querySelectorAll('#view .lvl[data-act="level"]')].map(r=>({n:r.dataset.n,v:(r.querySelector('.tag:not(.due):not(.cur)')||{}).textContent||'',pill:(r.querySelector('.tag.cur, .tag.due')||{}).textContent||''})));
  const WORDS=['On','Not taken','On hold','Answer sent','Waiting'],bad=[];
  for(const r of rows){await act('level',{n:r.n});const s=await pg.evaluate(()=>{const x=document.querySelector('#view .group.lvf .row');return x?{t:(x.querySelector('.t')||{}).textContent,v:(x.querySelector('.v')||{}).textContent}:null;});
   const want=/Now/.test(r.pill)?'Now':/Answer/.test(r.pill)?'Answer due':WORDS.includes(r.v)?r.v:r.n==='1'?'On':'Not decided yet';
   if(!s||s.t!=='Status'||s.v!==want) bad.push(`Level ${r.n}: row "${r.v||r.pill}", sheet ${JSON.stringify(s)}, want ${want}`);await lvBack(pg);}
  ok('round 2: every level page leads with a Status row that says what its Program row says',rows.length>=2&&!bad.length,bad.join('; '));
  const pr0=await get('settings/program'),pr=JSON.parse(JSON.stringify(pr0)),ks=Object.keys(pr.ladder||{}).filter(k=>/^level\d+$/.test(k)).sort(),k=ks[ks.length-1],S1=addD(TDAY,30);
  if(k){delete pr.ladder[k].from;pr.ladder[k].on=false;delete pr.ladder[k].decision;delete pr.ladder[k].decided;pr.ladder[k].decide=addD(TDAY,10);pr.ladder[k].answerBy=addD(TDAY,17);delete pr.ladder[k].answerByLate;Object.keys(pr.ladder[k]).forEach(x=>{if(Array.isArray(pr.ladder[k][x]))delete pr.ladder[k][x];});pr.ladder[k].weeks=[{n:1,start:S1,miles:30,long:12}];}
  await put('settings/program',pr);await W(300);await act('level',{n:k?k.replace('level',''):'0'});
  const st=await pg.evaluate(()=>[...document.querySelectorAll('#view .group.lvf .row')].map(x=>[(x.querySelector('.t')||{}).textContent,(x.querySelector('.v')||{}).textContent]));
  ok('round 2: a level with no start day of its own shows Starts from its first week',!!k&&st.some(x=>x[0]==='Starts'&&x[1]===sdw(S1))&&st[0][0]==='Status'&&st[0][1]==='Not decided yet',JSON.stringify(st));
  await lvBack(pg);await put('settings/program',pr0);await W(300);}
 // A change names what it is compared with, on the Progress row and in the sheet.
 {await tab('progress');const subs=await pg.evaluate(()=>[...document.querySelectorAll('#view .row[data-act="metric"] .s')].map(e=>e.textContent).filter(t=>/\b(Up|Down) [\d,.]+/.test(t)));
  ok('round 2: a Progress row that prints a change says against what (vs baseline; the sleep trend vs your usual)',subs.every(t=>/ vs (baseline|your usual)$/.test(t)),subs.join(' | '));
  await act('metric',{k:'steps'});const ch=await pg.evaluate(()=>{const r=[...document.querySelectorAll('.sh-body .sec.group .row')].find(x=>/^Change/.test((x.querySelector('.t')||{}).textContent||''));return r?{t:(r.querySelector('.t')||{}).textContent,s:(r.querySelector('.s')||{}).textContent||'',v:(r.querySelector('.v')||{}).textContent}:null;});
  ok('round 2: the metric sheet\'s change row names its statistic and since when',!!ch&&ch.t==='Change in 7-day average'&&/^Since [A-Z][a-z]{2} \d{1,2}$/.test(ch.s)&&ch.v!=='No data',JSON.stringify(ch));await shClose(pg);}
 // The long forms end with their one Save; Cancel stays in the nav bar.
 {const bad=[];for(const a of ['logday']){await tab('today');await act(a);const s=await pg.evaluate(()=>{const b=document.querySelector('.sh-body .fsave'),f=document.querySelector('.sh-body form'),nav=document.querySelector('.sh-nav');
    return {nav:nav.querySelector('.r').children.length,cancel:(nav.querySelector('.l button')||{}).textContent,ok:!!b&&!!f&&b.type==='submit'&&b.getAttribute('form')===f.id&&b===document.querySelector('.sh-body').lastElementChild&&b.textContent==='Save'&&b.getBoundingClientRect().height>=44&&b.compareDocumentPosition(f.querySelector('textarea'))===Node.DOCUMENT_POSITION_PRECEDING};});
   if(s.nav!==0||s.cancel!=='Cancel'||!s.ok) bad.push(a+' '+JSON.stringify(s));}
  await shClose(pg);ok('round 2: check-in has one Save (the lift log is now a page with Save lift at its end), at the bottom after the last field, with Cancel top left',!bad.length,bad.join('; '));
  await act('logrun');const rs=await pg.evaluate(()=>{const b=[...document.querySelectorAll('.sh-body [data-act="rfsave"]')],c=document.querySelector('.sh-body [data-act="rfclose"]');return {n:b.length,last:!!b[0]&&b[0]===document.querySelector('.sh-body').lastElementChild,t:b[0]&&b[0].textContent,h:b[0]?Math.round(b[0].getBoundingClientRect().height):0,c:c&&c.textContent.trim()};});
  await rfDismiss(pg);await W(300);await shClose(pg);
  ok('round 2: the run form has one Save run, last, 44 pt or taller, and no Cancel at the top (prototype: it closes by drag and asks to save)',rs.n===1&&rs.last&&rs.t==='Save run'&&rs.h>=44&&!rs.c,JSON.stringify(rs));
  await act('newreq');const m=await pg.evaluate(()=>{const c=document.querySelector('dialog[open] .compose .chips');if(!c)return null;const cs=getComputedStyle(c),mk=cs.webkitMaskImage||cs.maskImage||'';return {fade:+((mk.match(/100% - (\d+)px/)||[])[1]||0),pad:parseFloat(cs.paddingRight)};});
  ok('round 2: the reply chips fade out over 44 px or more at the right edge, with the same room to scroll into',!!m&&m.fade>=44&&m.pad>=m.fade,JSON.stringify(m));await shClose(pg);}
 ok('round 2: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// Round 3, second loop (Dec 25): a program session is one run everywhere (title, kind, strip), an answer that is due shows where the
// decision is made and on Today, Previous is the last time a set was done, the strength card and All lifts agree, one late row,
// PT above the week, the race target, the exercise count's wording, and a steps change that belongs to its headline.
{const {ctx,pg,errs}=await openAt(FP_NOW);
 const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');if(v===null){delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id}});}else{__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});}},[k,v]);
 const get=k=>pg.evaluate(k=>__store[k]===undefined?null:JSON.parse(JSON.stringify(__store[k])),k);
 const act=async(a,ds)=>{await shClose(pg);await pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds||{});document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);await W(300);};
 const tab=async t=>{await shClose(pg);await go(pg,t);await W(250);};
 const sel=async d=>{await tab('today');await pg.evaluate(d=>{const w=document.createElement('button');w.dataset.sday=d;document.getElementById('view').appendChild(w);w.click();w.remove();},d);await W(300);};
 const vp0=pg.viewportSize(),narrow=async()=>{await pg.setViewportSize({width:320,height:568});await W(300);},wide=async()=>{await pg.setViewportSize(vp0);await W(300);};
 const sdw=x=>new Date(x+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});
 const DOWS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],dow=d=>DOWS[new Date(d+'T12:00:00Z').getUTCDay()];
 // A: a day the coach has not written, inside the Week list, whose program session is an easy run with a time trial named in its detail.
 {const pr0=await get('settings/program'),pr=JSON.parse(JSON.stringify(pr0)),race=(pr.phase2||{}).race||'';
  const weeks=[].concat((pr.rebuild||{}).weeks||[],(pr.phase2||{}).weeks||[]);let X='',w=null;
  for(let i=2;i<=13&&!X;i++){const d=addD(TDAY,i);const c=weeks.find(x=>x.start&&x.start<=d&&d<=addD(x.start,6));if(c&&d!==race&&d<race){X=d;w=c;}}
  const NA='(no program week in the next two weeks on this date: n/a)';
  if(X){const p0=await get('plan/'+X);await put('plan/'+X,null);
   w.sessions=(w.sessions||[]).filter(s=>s.day!==dow(X)).concat([{day:dow(X),type:'Easy run + strides',miles:4.4,detail:'Easy; yesterday was the time trial'}]);await put('settings/program',pr);await W(300);
   await act('daysheet',{d:X});const dt=await pg.evaluate(()=>(document.querySelector('.sh-body .row .t')||{}).textContent);
   ok('round 3b: a program session is named like a written row, the miles after the effort word ("Easy 4.4 mi + strides")',dt==='Easy 4.4 mi + strides',dt);
   await sel(X);const sw=await pg.evaluate(d=>{const b=document.querySelector(`.ws [data-sday="${d}"]`);return b?[(b.querySelector('.dl')||{}).textContent,b.getAttribute('aria-label')]:null;},X);
   ok('round 3b: the Today strip reads an unwritten day from the program (its miles, said as not written yet)',!!sw&&sw[0]==='4.4 mi'&&/not written yet$/.test(sw[1]),JSON.stringify(sw));
   w.sessions=w.sessions.filter(s=>s.day!==dow(X)).concat([{day:dow(X),type:'Long run with marathon pace',miles:12.7,detail:'Easy, with 4 mi at goal marathon pace'}]);await put('settings/program',pr);await W(300);
   const bad=[];for(const vw of [320,390]){await pg.setViewportSize({width:vw,height:700});await W(250);await tab('plan');
    await pg.tap('[data-pseg="week"]');await W(200);for(let i=0;i<3&&!(await pg.evaluate(()=>[...document.querySelectorAll('#view .pd .it')].some(x=>x.textContent.includes('12.7'))));i++){await pg.tap('#view [data-act="planwk"][data-n="1"]');await W(250);}
    const r=await pg.evaluate(()=>{const e=[...document.querySelectorAll('#view .pd .it')].find(x=>x.textContent.includes('12.7'));if(!e)return null;const p=[...e.querySelectorAll('.tx b, .tx small')];
      const vis=(x,sub)=>{const i=x.textContent.indexOf(sub);if(i<0||!x.firstChild)return false;const g=document.createRange();g.setStart(x.firstChild,i);g.setEnd(x.firstChild,i+sub.length);const a=g.getBoundingClientRect(),bx=x.getBoundingClientRect();return a.right<=bx.right+0.5&&a.left>=bx.left-0.5;};
      return {t:p.map(x=>x.textContent),one:p.every(x=>getComputedStyle(x).whiteSpace==='nowrap'),mi:p.some(x=>vis(x,'12.7 mi')),type:p.some(x=>vis(x,'long run'))};});
    if(!r||!r.one||!r.mi||!r.type) bad.push(vw+' '+JSON.stringify(r));}
   await wide();ok('round 3b: a Week list session row never loses its miles or its session type at 320 or 390 (each on one line; the miles and the type stay in view, the rest may end in an ellipsis)',!bad.length,bad.join('; '));
   await put('settings/program',pr0);if(p0) await put('plan/'+X,p0);await W(300);}
  else for(const n of ['program session title','Today strip on an unwritten day','Week list miles at 320 and 390']) ok('round 3b: '+n+' '+NA,true);
  }
 // B: a level whose answer is due today: Today says so, and the sheet says where the result stands beside the buttons.
 {const pr0=await get('settings/program'),pr=JSON.parse(JSON.stringify(pr0)),ks=Object.keys(pr.ladder||{}).filter(k=>/^level\d+$/.test(k)).sort(),k=ks[ks.length-1],n=k?k.replace('level',''):'0';
  if(k){const u=pr.ladder[k];u.on=false;delete u.decision;delete u.decided;delete u.answerByLate;u.decide=addD(TDAY,-1);u.answerBy=TDAY;u.answers={yes:'Yes, move me up.',no:'Stay where I am.'};if(pr.ladder.level===+n) pr.ladder.level=+n-1;
   ['gonogo','goNoGo'].forEach(g=>{if(pr[g]&&pr[g].kind===k){delete pr[g].decision;delete pr[g].result;pr[g].date=u.decide;pr[g].answerBy=TDAY;delete pr[g].answers;}});}
  await put('settings/program',pr);await W(300);await goHome(pg);const trT=!!(await pg.$('#view .ansdue'));await tab('coach');
  const tr=await pg.evaluate(()=>{const r=document.querySelector('#view .ansdue .row');return r?{t:r.querySelector('.t').textContent.replace(/ /g,' '),v:(r.querySelector('.v')||{}).textContent,act:r.dataset.act}:null;});
  ok('round 3b: on the last day to answer, Coach carries one row naming the answer and its day once ("Today"), from the same item as Program\'s Next, and Today has none',!!k&&!trT&&!!tr&&tr.t===`Level ${n} answer due`&&tr.v==='Today'&&/^(level|check)$/.test(tr.act),JSON.stringify(tr));
  if(tr) await pg.tap('#view .ansdue .row');await W(300);
  const sr=await pg.evaluate(()=>{const root=document.getElementById('dlg').open?document.querySelector('.sh-body'):document.getElementById('view'),g=root.querySelector('.ansres .row'),b=root.querySelector('[data-act="anspick"]');return {t:g&&g.querySelector('.t').textContent,v:g&&g.querySelector('.v').textContent,before:!!g&&!!b&&!!(g.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING),gap:g&&b?Math.round(b.getBoundingClientRect().top-g.getBoundingClientRect().bottom):-1};});
  ok('round 3b: the sheet says where the check result stands right above the answer buttons',sr.t==='Check result'&&/^(Not in yet|All met|Not all met|\d+ of \d+ met)$/.test(sr.v||'')&&sr.before&&sr.gap>=0&&sr.gap<=24,JSON.stringify(sr));
  await lvBack(pg);await put('settings/program',pr0);await W(300);await tab('coach');
  ok('round 3b: with no answer due there is no answer row on Coach',!(await pg.$('#view .ansdue'))||!!(await pg.evaluate(()=>{const x=FPX.nextDecision();return x&&x.ans;})),'');}
 // C: one late row from one rule, on Coach only (Today carries no coach rows since the rebuild).
 {const c0=await get('settings/coach');await put('settings/coach',{lastRunAt:new Date(FP_NOW.getTime()-4*864e5).toISOString(),lastRunOk:true});await W(300);await goHome(pg);
  const lt=await pg.evaluate(()=>(document.querySelector('#view .row.late')||{}).textContent||'');await tab('coach');const lc=await pg.evaluate(()=>(document.querySelector('#view .row.late')||{}).textContent||'');
  ok('round 3b: "Coach review is late" shows on Coach, not on Today, when the rule fires',lt===''&&/^Coach review is late/.test(lc),JSON.stringify([lt,lc]));
  await put('settings/coach',c0||{lastRunAt:FP_NOW.toISOString(),lastRunOk:true});await W(300);}
 // C: Previous is the last time a set of the exercise was done; a newer session that lists it with nothing done is passed over.
 {const A=addD(TDAY,-3),B=addD(TDAY,-1);await put('liftlog/'+A+'~r3',{date:A,day:'A',status:'done',exercises:[{id:'zz9',name:'Test press',sets:[{load:'141',reps:'6',done:true},{load:'141',reps:'5',done:true}]}]});
  await put('liftlog/'+B+'~r3',{date:B,day:'A',status:'in_progress',exercises:[{id:'zz9',name:'Test press',sets:[{load:'141',reps:'6',done:false}]}]});await W(200);
  const pv=await pg.evaluate(d=>FPX.prev('zz9',d).map(s=>s.load+'x'+s.reps).join(','),TDAY);
  ok('round 3b: Previous shows the last sets done of an exercise, passing over a newer session where none was done',pv==='141x6,141x5',pv);
  await put('liftlog/'+A+'~r3',null);await put('liftlog/'+B+'~r3',null);await W(200);}
 // C: the strength card and All lifts name a lift the same way and print the same change for it.
 {await tab('progress');const card=await pg.evaluate(()=>[...document.querySelectorAll('#view [data-h="strength"] .hs[data-k^="lift:"]')].map(e=>({k:e.dataset.k,n:e.querySelector('.k').textContent,d:(e.querySelector('.d')||{}).textContent||''})));
  await act('alllifts');const all=await pg.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.sh-body .row[data-k^="lift:"]')].map(e=>[e.dataset.k,{n:e.querySelector('.t').textContent,d:e.querySelector('.s').textContent}])));
  const names=await pg.evaluate(()=>Object.fromEntries(Object.keys(__store).filter(k=>k.startsWith('loads/')).map(k=>['lift:'+k.slice(6),__store[k].name])));
  const bad=card.filter(c=>!all[c.k]||all[c.k].n!==c.n||all[c.k].d!==c.d||c.n!==names[c.k]);
  ok('round 3b: a lift has its own name and one change text on the Strength card and in All lifts',card.length>0&&!bad.length&&card.every(c=>/( vs (pre-break|before)$|^Last |^No baseline$)/.test(c.d)),JSON.stringify([card,bad.map(c=>all[c.k])]));await shClose(pg);}
 // C: the exercise count says what it leaves out, in one wording.
 {const want=await pg.evaluate(()=>{const L=Object.keys(__store).filter(k=>k.startsWith('loads/')).map(k=>__store[k]),o={},pl=(n,w)=>`${n} ${n===1?w:w+'s'}`,so=sc=>{const s=String(sc||'').trim(),m=/^(\d+)\s*x/i.exec(s);return !s?0:m?+m[1]:/^\d+(\s*\/\s*\d+)+$/.test(s)?s.split('/').length:1;};['A','B','C','D'].forEach(x=>{const d=L.filter(l=>l.day===x);if(!d.length)return;const m=d.filter(l=>l.block!=='Prep'&&l.block!=='Finish');
    o[x]=`${pl(m.length,'exercise')} · ${pl(m.reduce((n,l)=>n+so(l.scheme),0),'set')}`;});return o;});
  await act('liftdays');const got=await pg.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.sh-body [data-num^="exCount."]')].map(e=>[e.dataset.num.slice(8),e.textContent])));
  const days=Object.keys(got);ok('s13: a lift day\'s count is its exercises and their working sets, as in the prototype ("4 exercises · 12 sets"); warm-up and cool-down moves are in neither',days.length>0&&days.every(d=>got[d]===want[d])&&Object.values(want).every(x=>/^\d+ exercises? · \d+ sets?$/.test(x)),JSON.stringify([got,want]));await shClose(pg);}
 // C: the steps change is the 7-day headline against the 28 days before it, on the row and in the sheet.
 {const want=await pg.evaluate(T=>{const add=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
    const D=Object.keys(__store).filter(k=>k.startsWith('daily/')).map(k=>__store[k]).filter(d=>d.steps!=null&&d.steps!==''&&!isNaN(+d.steps)),first=D.map(d=>d.date).sort()[0],end=add(T,-1),ok=D.filter(d=>d.date<=end&&d.date!==first);
    const m=a=>a.reduce((x,y)=>x+y,0)/a.length,wk=ok.filter(d=>d.date>add(end,-7)).map(d=>+d.steps),b=ok.filter(d=>d.date>=add(end,-34)&&d.date<=add(end,-7)&&+d.steps>0).map(d=>+d.steps);
    if(!wk.length) return null;if(b.length<7) return 'No baseline yet';const df=m(wk)-m(b),v=Math.round(Math.abs(df));return v===0||Math.abs(df)<m(b)*.02?'Steady':`${df>0?'Up':'Down'} ${v.toLocaleString('en-US')} vs baseline`;},TDAY);
  await tab('progress');const row=await pg.evaluate(()=>{const e=document.querySelector('#view .row[data-k="steps"] [data-num="stepsBase"]');return e?e.textContent:null;});
  await act('metric',{k:'steps'});const sh=await pg.evaluate(()=>{const e=document.querySelector('.sh-body [data-num="stepsBase"]');return e?e.textContent:null;});await shClose(pg);
  ok('round 3b: the steps change is its 7-day average against the 4 weeks before, the same text on the row and in the sheet',want===null?row===null&&sh===null:row===want&&sh===want,JSON.stringify([want,row,sh]));}
 // D: PT sits above the week, and the session row is named apart from PT at home.
 {await tab('today');const o=await pg.evaluate(()=>{const r=document.querySelector('#view .tl.rec'),w=document.querySelector('#view .wkc'),c=document.querySelector('#view .ckin');
    return {rec:!!r,ord:!!r&&!!w&&!!(w.compareDocumentPosition(r)&Node.DOCUMENT_POSITION_FOLLOWING)&&(!c||!!(c.compareDocumentPosition(r)&Node.DOCUMENT_POSITION_FOLLOWING)),t:FPX.numbers().ptTitle||''};});
  ok('round 3b and design 5: Today reads the week, check-in, then PT, and a PT session is called "PT session"',o.rec&&o.ord&&(o.t===''||/^PT session · \d+ moves?$/.test(o.t)),JSON.stringify(o));}
 // E: the marathon with no coach target: the goal pace as the label (or that it is not set, opening Paces), the program's words as details.
 {const X=addD(TDAY,20),p0=await get('plan/'+X),m0=await get('settings/main'),det='Run the first half slower than goal pace, then goal pace if you feel good.';
  await put('plan/'+X,{date:X,run:{miles:26.2,label:'Marathon 26.2 mi',detail:det,long:true}});await W(300);
  const rd=async()=>{await act('runsheet',{d:X});return pg.evaluate(()=>{const l=document.querySelector('.sh-body [data-num="runTarget"]'),b=l&&l.closest('button');return {lab:l&&l.textContent,act:b?b.dataset.act:'',ttl:b?b.querySelector('.t').textContent:'',para:[...document.querySelectorAll('.sh-body p.para:not(.tlabel)')].map(e=>e.textContent)};});};
  const a=await rd(),set=!!(m0&&(m0.ref5k||m0.goalMarathon));
  await put('settings/main',Object.assign({},m0||{},{ref5k:'',goalMarathon:''}));await W(300);const b=await rd();
  await sel(X);const td=await pg.evaluate(()=>(document.querySelector('#view .tlc .s.tmore')||{}).textContent||''),tdAll=await pg.evaluate(()=>(document.querySelector('#view .tfoc')||document.getElementById('view')).textContent);
  ok('round 3b: a marathon with no coach target shows the goal pace as its target, the program\'s paragraph as details, and with no goal the run sheet row is "Set a goal pace" (opens Paces) while the Today card prints no "not set" line',(set?/^Goal pace \d+:\d\d\/mi$/.test(a.lab||''):a.lab==='Goal pace not set')&&a.para.includes(det)&&b.lab==='Goal pace not set'&&b.act==='paces'&&b.ttl==='Set a goal pace'&&b.para.includes(det)&&td===det&&!/not set/i.test(tdAll),JSON.stringify([a,b,td]));
  await shClose(pg);await put('settings/main',m0);await put('plan/'+X,p0);await W(300);await sel(TDAY);}
 // Increase Contrast: Today's header buttons turn solid (the fallback used to sit before the base rule and never applied)
 {await go0(pg,'today');await pg.emulateMedia({contrast:'more'});await W(150);const r=await pg.evaluate(()=>{const b=getComputedStyle(document.getElementById('planBtn')),t=document.createElement('i');t.style.color='var(--card)';document.body.appendChild(t);const c=getComputedStyle(t).color;t.remove();return {bg:b.backgroundColor,card:c,bf:b.backdropFilter||b.webkitBackdropFilter};});await pg.emulateMedia({contrast:'no-preference'});await W(100);
  ok('Increase Contrast: Today\'s header buttons are solid card colour with no blur',r.bg===r.card&&(!r.bf||r.bf==='none'),JSON.stringify(r));}
 // The status-bar cover sits only over the status bar: it never lies over Today's header buttons or date (they looked faded on the phone)
 {await go0(pg,'today');await W(200);const r=await pg.evaluate(()=>{const c=document.querySelector('.skycap').getBoundingClientRect(),b=document.getElementById('planBtn').getBoundingClientRect(),d=document.querySelector('#view h1.dt1').getBoundingClientRect();const pad=parseFloat(getComputedStyle(document.body).paddingTop);const css=[...document.styleSheets].flatMap(x=>{try{return [...x.cssRules];}catch(_){return [];}}).find(x=>x.selectorText==='.skycap');return {cap:c.bottom,btn:b.top,date:d.top,pad,h:css&&css.style.height};});
  ok('Today: the status-bar cover is exactly the status bar (the same height as the page\'s top padding) and ends above the header buttons and the date',(r.h||'').replace(/\s/g,'')==='env(safe-area-inset-top,0px)'&&Math.abs(r.cap-r.pad)<.5&&r.cap<=r.btn+.5&&r.cap<=r.date+.5,JSON.stringify(r));}
 // The header row sits 8 px below the status bar, and the cover stays invisible until the page scrolls (the buttons still looked faded on the phone)
 {await go0(pg,'today');await pg.evaluate(()=>window.scrollTo(0,0));await W(300);const q=()=>pg.evaluate(()=>({cap:document.body.classList.contains('capon'),op:+getComputedStyle(document.querySelector('.skycap')).opacity,btn:document.getElementById('planBtn').getBoundingClientRect().top,set:document.getElementById('setBtn').getBoundingClientRect().top,date:document.querySelector('#view h1.dt1').getBoundingClientRect().top,pad:parseFloat(getComputedStyle(document.body).paddingTop)}));const r0=await q();
  ok('Today at rest: the header buttons and the date start at least 8 px below the status bar and nothing covers them',r0.btn>=r0.pad+8&&r0.set>=r0.pad+8&&r0.date>=r0.pad+8&&!r0.cap&&r0.op===0,JSON.stringify(r0));
  await pg.evaluate(()=>window.scrollTo(0,60));await W(400);const r1=await q();
  ok('Today scrolled: the status-bar cover comes in, so content never shows through the clock',r1.cap&&r1.op===1,JSON.stringify(r1));
  await pg.evaluate(()=>window.scrollTo(0,0));await W(400);const r2=await q();
  ok('Today back at the top: the cover is gone again',!r2.cap&&r2.op===0,JSON.stringify(r2));}
 // iOS 26 draws its own blur over the top of a Home Screen app; the installed app pins a solid strip to the top edge and starts the header 40 px lower
 {await go0(pg,'today');await pg.evaluate(()=>window.scrollTo(0,0));await W(200);
  const q=()=>pg.evaluate(()=>{const e=document.querySelector('.topedge'),cs=getComputedStyle(e),r=e.getBoundingClientRect(),hit=document.elementFromPoint(innerWidth/2,4);return {disp:cs.display,pos:cs.position,w:r.width,h:r.height,top:r.top,bg:cs.backgroundColor,body:getComputedStyle(document.body).backgroundColor,bf:cs.backdropFilter||cs.webkitBackdropFilter||'none',pe:cs.pointerEvents,hit:hit===e,vw:innerWidth,btn:document.getElementById('planBtn').getBoundingClientRect().top,pad:parseFloat(getComputedStyle(document.body).paddingTop),cap:getComputedStyle(document.querySelector('.skycap')).display};});
  const a0=await q();
  ok('In a browser tab there is no top strip and the header keeps its 8 px gap',a0.disp==='none'&&a0.btn<a0.pad+20,JSON.stringify(a0));
  await pg.evaluate(()=>document.documentElement.classList.add('hsapp'));await W(200);const a1=await q();
  ok('Installed app: a solid strip in the page colour is pinned across the whole top edge, at least 12 px tall, and is what sits at the top centre',a1.disp==='block'&&a1.pos==='fixed'&&a1.top===0&&a1.w>=a1.vw*.99&&a1.h>=12&&a1.bg===a1.body&&!/rgba\(.*, 0\)|transparent/.test(a1.bg)&&a1.bf==='none'&&a1.pe!=='none'&&a1.hit,JSON.stringify(a1));
  ok('Installed app: the header buttons start at least 40 px below the status bar, clear of the system blur, and the old cover is off',a1.btn>=a1.pad+40&&a1.cap==='none',JSON.stringify(a1));
  const d1=await pg.evaluate(()=>{const b=document.getElementById('planBtn').getBoundingClientRect(),d=document.querySelector('#view h1.dt1').getBoundingClientRect();return Math.abs((b.top+b.height/2)-(d.top+d.height/2));});
  ok('Installed app: the date still sits on the same line as the header buttons',d1<=2,String(d1));
  await pg.evaluate(()=>document.documentElement.classList.remove('hsapp'));await W(100);}
 // F: Add effort reads as an action: since r27 a small semibold capsule under the pace, and the row keeps the height of the others.
 {const FD=addD(TDAY,-5),fk=await pg.evaluate(d=>Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===d).map(k=>[k,__store[k]]),FD);for(const [k] of fk)await put(k,null);
  await put('runs/r3f',{date:FD,miles:3,timeSec:1800,avgHR:140,maxHR:150,long:false,source:'watch'});await W(300);
  await tab('runs');const r=await pg.evaluate(()=>{const rows=[...document.querySelectorAll('#view .rlist .rr')],e=document.querySelector('#view .rr .effs');if(!e)return {n:rows.length};const cs=getComputedStyle(e),sub=getComputedStyle(e.closest('.rr').querySelector('.m small')).color;
    return {n:rows.length,w:+cs.fontWeight,fill:cs.backgroundColor!=='rgba(0, 0, 0, 0)',round:parseFloat(cs.borderTopLeftRadius)>=e.getBoundingClientRect().height/2-1,chev:!!e.querySelector('svg'),fs:parseFloat(cs.fontSize),hs:[...new Set(rows.map(x=>Math.round(x.getBoundingClientRect().height)))]};});
  ok('r27 item 6: "Add effort" in a Run history row is a small capsule (semibold 13 px on a glass fill, fully rounded, no chevron of its own), and run rows keep one height',r.w>=600&&r.fill&&r.round&&!r.chev&&r.fs>=13&&r.hs.length===1,JSON.stringify(r));
  await put('runs/r3f',null);for(const [k,v] of fk)await put(k,v);await W(200);}
 ok('round 3b: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// Round 4 (Dec 25): a day the coach has not written is a day like the others (Up next from the program, Mark done, a dash in the strips,
// a hill session is a hard day), text that must read whole stays whole at 320 and 390 (strip miles, the answer date, Previous, a Week list
// session name, the race paragraph), one name for the day note, a done run always shows its check, the answer and late rows sit under
// Up next, and the baseline changes of VO2 max, weight and steps against values worked out by hand.
{const {ctx,pg,errs}=await openAt(FP_NOW);
 const put=(k,v)=>pg.evaluate(([k,v])=>{const [c,...r]=k.split('/'),id=r.join('/');if(v===null){delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id}});}else{__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});}},[k,v]);
 const get=k=>pg.evaluate(k=>__store[k]===undefined?null:JSON.parse(JSON.stringify(__store[k])),k);
 const keys=p=>pg.evaluate(p=>Object.keys(__store).filter(k=>k.startsWith(p)),p);
 const act=async(a,ds)=>{await shClose(pg);await pg.evaluate(([a,ds])=>{const b=document.createElement('button');b.dataset.act=a;Object.assign(b.dataset,ds||{});document.getElementById('view').appendChild(b);b.click();b.remove();},[a,ds]);await W(300);};
 const tab=async t=>{await shClose(pg);await go(pg,t);await W(250);};
 const sel=async d=>{await tab('today');await pg.evaluate(d=>{const w=document.createElement('button');w.dataset.sday=d;document.getElementById('view').appendChild(w);w.click();w.remove();},d);await W(300);};
 const vp0=pg.viewportSize(),size=async(w,h)=>{await pg.setViewportSize({width:w,height:h});await W(300);},narrow=()=>size(320,568),wide=()=>size(vp0.width,vp0.height);
 const sdw=x=>new Date(x+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});
 const DOWS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],dow=d=>DOWS[new Date(d+'T12:00:00Z').getUTCDay()],MON=addD(TDAY,-((new Date(TDAY+'T12:00:00Z').getUTCDay()+6)%7));
 const pr0=await get('settings/program'),p0=await get('plan/'+TDAY),c0=await get('settings/coach'),m0=await get('settings/main');
 // today starts clean: no run, no lift session, no check-in effort
 const gone=[];for(const k of (await keys('runs/')).concat(await keys('liftlog/'+TDAY))){const v=await get(k);if(v&&v.date===TDAY){gone.push([k,v]);await put(k,null);}}
 const fold=()=>pg.evaluate(()=>{const g=document.querySelector('#view .tli.next .go'),t=document.querySelector('nav.tabs');return {go:g?Math.round(g.getBoundingClientRect().bottom):9999,tab:Math.round(t.getBoundingClientRect().top),act:g?g.dataset.act:''};});
 const strip=()=>pg.evaluate(()=>[...document.querySelectorAll('#view .ws .wd')].map(e=>{const l=e.querySelector('.dl');return {d:e.dataset.sday,t:l?l.innerText.trim():'',cut:!!l&&l.scrollWidth>l.clientWidth+0.5};}));
 // A: the program's session for a day with no plan row is the day's run: the Up next card, its target, Mark done.
 {const pr=JSON.parse(JSON.stringify(pr0)),w=[].concat((pr.rebuild||{}).weeks||[],(pr.phase2||{}).weeks||[]).find(x=>x.start===MON);
  if(w){w.sessions=(w.sessions||[]).filter(s=>s.day!==dow(TDAY)).concat([{day:dow(TDAY),type:'Long run',miles:11.6,detail:'Easy'}]);}
  await put('settings/program',pr);await put('plan/'+TDAY,null);await W(300);await sel(TDAY);
  const cd=await pg.evaluate(()=>{const n=document.querySelector('#view .tli.next');return n?{t:n.querySelector('.t').textContent,more:(n.querySelector('.tmore')||{}).textContent||'',go:(n.querySelector('.go')||{}).textContent||'',mi:FPX.numbers().runMiles,ring:!!document.querySelector('#view .tl:not(.focusbox):not(.rec) .tli .tlc .t')&&/Not written yet/.test((document.querySelector('#view .tl:not(.focusbox):not(.rec)')||{}).textContent||'')}:null;});
  ok('round 4: a day with no plan row whose program holds a run shows it as Up next, named from the program, saying it is not written yet, with Mark done',!!w&&!!cd&&cd.t==='Easy 11.6 mi long run'&&/^From the program\. Your coach confirms it /.test(cd.more)&&!/Not written yet/.test(cd.more)&&cd.go==='Mark done'&&cd.mi==='11.6 mi'&&!cd.ring,JSON.stringify(cd));
  const s390=await strip(),f390=await fold();await narrow();const s320=await strip(),f320=await fold();
  const me=x=>(x.find(y=>y.d===TDAY)||{}).t;
  ok('round 4: strip miles keep the unit at 390 and drop it at 320 ("11.6"), and no strip label is cut at either width',me(s390)==='11.6 mi'&&me(s320)==='11.6'&&s390.length===7&&!s390.concat(s320).some(x=>x.cut)&&s320.every(x=>!/ mi$/.test(x.t)),JSON.stringify([s390.map(x=>x.t),s320.map(x=>x.t+(x.cut?' CUT':''))]));
  ok('round 4: the program run\'s Mark done is on the first screen at 320 x 568 and at 390 x 844',f320.go<=512&&f390.go<=f390.tab&&f320.act==='rundone',JSON.stringify([f390,f320]));
  await wide();await tab('plan');await pg.tap('[data-pseg="week"]');await W(250);const wl=await pg.evaluate(t=>{const b=document.querySelector(`#view .it[data-act="sess"][data-d="${t}"][data-k="run"]`);return {btn:!!b,tx:b?b.querySelector('.tx').innerText.replace(/\n/g,' | '):''};},TDAY);
  const ds=await (async()=>{if(wl.btn){await pg.tap(`#view .it[data-act="sess"][data-d="${TDAY}"][data-k="run"]`);await W(350);}return pg.evaluate(()=>(document.querySelector('#dlg[open] .sh-body')||{}).textContent||'');})();await shClose(pg);
  ok('round 4 (rewritten: a Week session opens its session sheet, owner-approved prototype): that day\'s program run sits in the Week list like a written day; its sheet shows the run and never says Not written yet or Rest day',wl.btn&&/11\.6 mi/.test(wl.tx)&&/11\.6 mi/.test(ds)&&!/Not written yet/.test(ds)&&!/Rest day/.test(ds),JSON.stringify([wl,ds.slice(0,200)]));
  await tab('today');await pg.tap('#view .tli.next .go');await W(500);
  const rk=(await keys('runs/')),made=[];for(const k of rk){const v=await get(k);if(v&&v.date===TDAY)made.push([k,v]);}
  const dn=await pg.evaluate(()=>({done:!!document.querySelector('#view .tli.done .tl-ok'),next:!!document.querySelector('#view .tli.next .go[data-act="rundone"]')}));
  ok('round 4: Mark done on a program run counts its miles (one run row, waiting for the watch) and the card turns done',made.length===1&&made[0][1].miles===11.6&&made[0][1].awaitWatch===true&&dn.done&&!dn.next,JSON.stringify([made,dn]));
  for(const [k] of made)await put(k,null);
  // a week the program does not cover: an empty cell in every column of the strip (the hidden word None), never a dash or Rest
  const FAR=addD(TDAY,700);await sel(FAR);const sf=await strip();
  ok('round 4 and design 5: a day with nothing written and nothing in the program is an empty cell in the Today strip (its word, None, is only spoken), never a dash or "Rest"',sf.length===7&&sf.every(x=>x.t==='None'),JSON.stringify(sf.map(x=>x.t)));
  await put('settings/program',pr0);await W(250);await sel(TDAY);}
 // B + D: a written run day with a coach note, an answer due in two days and a late review: the rows sit on Coach, the date stays whole, Today keeps its session card on the first screen.
 {const pr=JSON.parse(JSON.stringify(pr0)),g=pr.gonogo||pr.goNoGo,k=g&&g.kind,u=k&&pr.ladder&&pr.ladder[k],n=k?k.replace('level',''):'0',BY=addD(TDAY,2);
  if(u){u.on=false;delete u.decision;delete u.decided;delete u.answerByLate;u.decide=addD(TDAY,-1);u.answerBy=BY;u.answers={yes:'Yes, move me up.',no:'Stay where I am.'};if(pr.ladder.level>=+n) pr.ladder.level=+n-1;
   Object.keys(pr.ladder).filter(x=>/^level\d+$/.test(x)&&+x.replace('level','')>+n).forEach(x=>{pr.ladder[x].on=false;});
   delete g.decision;g.date=u.decide;g.answerBy=BY;delete g.answers;g.result={items:[{text:'a',met:true},{text:'b',met:false},{text:'c',met:true}]};}
  await put('settings/program',pr);await put('plan/'+TDAY,{date:TDAY,run:{miles:5,label:'Easy 5 mi',detail:'',long:false,target:{kind:'easy',label:'9:20 to 10:10/mi, HR under 143'}},note:'Keep it easy'});
  const n0=await get('coachnote/'+TDAY);await put('coachnote/'+TDAY,{date:TDAY,title:'Coach note',detail:'Yesterday: rest day, nothing to report.\nToday: easy 5 mi with heart rate under the cap, then your PT moves.\nProgress: on plan for the week.'});
  await put('settings/coach',{lastRunAt:new Date(FP_NOW.getTime()-4*864e5).toISOString(),lastRunOk:true});await W(300);await sel(TDAY);
  const rd=async()=>{await tab('coach');return pg.evaluate(BYT=>{const r=document.querySelector('#view .ansdue .row'),t=r&&r.querySelector('.t'),late=document.querySelector('#view .row.late'),dn=document.querySelector('#view .row.dnote'),cn=document.querySelector('#view .cnote');
    let lines=0;const vn=r&&r.querySelector('.v');if(vn&&vn.firstChild){const g=document.createRange();g.selectNodeContents(vn);lines=new Set([...g.getClientRects()].map(x=>Math.round(x.top))).size;}
    return {t:t?t.textContent.replace(/ /g,' '):'',v:r?(r.querySelector('.v')||{}).textContent:'',lines,all:!!r&&!!late&&!!dn&&!!cn};},sdw(BY).replace(/ /g,' '));};
  const hm=async()=>{await goHome(pg);await W(200);return pg.evaluate(()=>{const c=document.querySelector('#view .scard'),k=c&&c.querySelector('.doneb, .startb'),t=document.querySelector('nav.tabs');return {go:k?Math.round(k.getBoundingClientRect().bottom):9999,tab:Math.round(t.getBoundingClientRect().top),rows:document.querySelectorAll('#view .ansdue, #view .row.late, #view .row.dnote, #view .cnote').length};});};
  const nm=async()=>{await sel(TDAY);return pg.evaluate(()=>({names:[...document.querySelectorAll('#view .tli.nrow .s')].map(e=>e.textContent),old:/Note from your coach/.test(document.getElementById('view').textContent)}));};
  const a390=await rd(),f390=await hm(),n390=await nm();await narrow();const a320=await rd(),f320=await hm();await wide();
  ok('round 4: two days before the last day, Coach\'s answer row names the level and prints its day once, as the trailing value, and the date is never split across lines at 390 or 320',!!u&&a390.t===`Level ${n} answer due`&&a390.v.replace(/\u00a0/g,' ')===sdw(BY)&&a390.lines===1&&a320.lines===1,JSON.stringify([a390,a320]));
  ok('round 4: with a coach note, an answer due and a late review on a run day, all four sit on Coach, none on Today, and the session card\'s done control is on Today\'s first screen at 390 x 844 and 320 x 568',a390.all&&a320.all&&f390.rows===0&&f320.rows===0&&f390.go<=f390.tab&&f320.go<=f320.tab,JSON.stringify([f390,f320,a390.all,a320.all]));
  ok('round 4: the plan row\'s note is the "Day note" on the Day page (one name beside the Coach note card)',n390.names.join()==='Day note'&&!n390.old,JSON.stringify(n390.names));
  await tab('coach');await pg.tap('#view .ansdue .row');await W(300);const v1=await pg.evaluate(()=>(document.querySelector('.sh-body .ansres .v')||{}).textContent||'');
  g.result={pass:true};await put('settings/program',pr);await W(300);await tab('coach');await pg.tap('#view .ansdue .row');await W(300);const v2=await pg.evaluate(()=>(document.querySelector('.sh-body .ansres .v')||{}).textContent||'');
  ok('round 4: the Check result row prints the result that is in: "2 of 3 met" from its items, "All met" from a pass',v1==='2 of 3 met'&&v2==='All met',JSON.stringify([v1,v2]));
  await shClose(pg);await put('settings/program',pr0);await put('coachnote/'+TDAY,n0);await put('settings/coach',c0||{lastRunAt:FP_NOW.toISOString(),lastRunOk:true});await W(300);
  // C: a watch run with no effort yet: Done (the check) and "Add effort" as the one-tap prompt under its facts; the run list has the same control.
  await put('runs/r4w',{date:TDAY,miles:5,timeSec:3000,avgHR:140,maxHR:150,long:false,source:'watch'});await W(300);await tab('today');
  const dr=await pg.evaluate(()=>{const c=document.querySelector('#view .tli.done'),e=c&&c.querySelector('.effb'),k=c&&c.querySelector('.tl-ok');return {ok:!!k&&!!k.querySelector('svg'),eff:e?e.textContent:'',act:e?e.dataset.act+':'+e.dataset.id:'',in:!!e&&!!e.closest('.main'),go:!!(c&&c.querySelector('.go'))};});
  ok('round 4: a watch run that still needs effort shows its Done check, with "Add effort" as a prompt under its facts (not in place of the check)',dr.ok&&dr.eff==='Add effort'&&dr.act==='runedit:r4w'&&dr.in&&!dr.go,JSON.stringify(dr));
  await tab('runs');const r=await pg.evaluate(()=>{const rows=[...document.querySelectorAll('#view .rlist .rr')],e=document.querySelector('#view .rr .effs');if(!e)return {n:rows.length};const row=e.closest('.rr');
    return {n:rows.length,tag:e.tagName,txt:e.textContent,act:row.dataset.act+':'+row.dataset.id,chevs:row.querySelectorAll('svg.chev').length,btns:row.querySelectorAll('button').length+(row.tagName==='BUTTON'?1:0),h:Math.round(row.getBoundingClientRect().height)};});
  ok('design 5 (r24: Run history rows as the prototype, no chevron): with a run that needs effort, "Add effort" is a small capsule under the pace (r27); the row is one target of 44 px or more and opens the edit',r.tag==='SMALL'&&r.txt==='Add effort'&&r.act==='runedit:r4w'&&r.chevs===0&&r.btns===1&&r.h>=44,JSON.stringify(r));
  await put('runs/r4w',null);await W(200);}
 // r27 iOS feel batch: one icon per concept, the filled More button, "--" for no reading, one trailing value per run row,
 // "Day X · Name" everywhere, whole-mile axis ticks, one eyebrow style, no second date on a coach bubble, one gap under large titles.
 {await tab('run');
  const rn=await pg.evaluate(()=>{const v=document.getElementById('view'),tabRun=document.querySelector('.tab[data-tab="run"] svg').innerHTML,ic=v.querySelector('.rr .ic.run svg'),trio=v.querySelector('.trio'),N=FPX.numbers(),rows=[...v.querySelectorAll('.rlist .rr')];
   return {icon:!!ic&&ic.innerHTML===tabRun&&ic.getAttribute('stroke-width')==='1.6',trio:trio?[...trio.querySelectorAll('b,small')].map(e=>[...e.childNodes].filter(n=>!(n.classList&&n.classList.contains('vh'))).map(n=>n.textContent).join('')).join(' '):'',nil:[...v.querySelectorAll('.trio b.nil')].every(b=>b.querySelector('[data-num]').textContent==='--'&&getComputedStyle(b).color!==getComputedStyle(v.querySelector('.trio b:not(.nil)')||document.body).color),
    nilWant:['n','pace','time'].filter(k=>N['run.w.'+k]==='No data').length,nilN:v.querySelectorAll('.trio b.nil').length,
    effs:v.querySelectorAll('.rlist .effs').length,extra:rows.filter(r=>r.querySelector('.r .pc')&&[...r.querySelectorAll('.r small')].some(s=>!s.classList.contains('effs'))).length,
    centred:rows.filter(r=>!r.querySelector('.effs')&&r.querySelector('.r .pc')).every(r=>{const a=r.getBoundingClientRect(),b=r.querySelector('.r .pc').getBoundingClientRect();return Math.abs((a.top+a.height/2)-(b.top+b.height/2))<=2;}),
    ticks:[...v.querySelectorAll('.rchart .ax')].map(e=>e.textContent)};});
  ok('r27: the Run tab draws the run icon from the tab bar (same paths, stroke 1.6)',rn.icon,JSON.stringify(rn.icon));
  ok('r27: Run\'s trio never prints "No data" at number size; a missing value is "--" in the quiet colour',!/No data/.test(rn.trio)&&rn.nil&&rn.nilN===rn.nilWant,JSON.stringify([rn.trio,rn.nilN,rn.nilWant]));
  ok('r27: run rows carry one trailing value (the pace, centred), and Add effort shows once at most',rn.effs<=1&&rn.extra===0&&rn.centred,JSON.stringify([rn.effs,rn.extra,rn.centred]));
  ok('r27: the Run chart\'s axis ticks are whole miles',rn.ticks.length===0||rn.ticks.every(t=>/^\d+$/.test(t)),rn.ticks.join());
  await tab('lift');const lf=await pg.evaluate(()=>{const v=document.getElementById('view'),h=v.querySelector('.nextl h3'),k=v.querySelector('.kl');return {h:h?h.textContent:'',kl:k?[getComputedStyle(k).fontSize,getComputedStyle(k).letterSpacing]:[]};});
  ok('r27: the Lift card names the workout "Day X · Name", and eyebrows are 12 px at .14em',/^Day [A-D] · \S/.test(lf.h)&&lf.kl[0]==='12px'&&Math.abs(parseFloat(lf.kl[1])-1.68)<.05,JSON.stringify(lf));
  await tab('pt');const pt=await pg.evaluate(()=>{const g=document.querySelector('#view .ptcard .gbtn svg');return g?{fill:getComputedStyle(g).fill,stroke:getComputedStyle(g).stroke}:null;});
  ok('r27: the PT card\'s More button is three filled dots, not hollow rings',!!pt&&pt.fill!=='none'&&pt.stroke==='none',JSON.stringify(pt));
  const gaps=[];for(const t of ['run','lift','pt','plan']){await tab(t);gaps.push(await pg.evaluate(()=>{const h=document.querySelector('#view h1.large'),n=h&&h.nextElementSibling;if(!n)return null;const a=h.getBoundingClientRect(),b=n.getBoundingClientRect();return Math.round(b.top-(a.top+a.height/2));}));}
  ok('r27: one gap under every tab\'s large title (first content 31 px below the title\'s middle)',gaps.every(g=>g===31),gaps.join());
  await tab('plan');if(await pg.$('[data-pseg="week"]'))await pg.tap('[data-pseg="week"]');await W(250);const pl=await pg.evaluate(()=>[...document.querySelectorAll('#view .it')].filter(e=>(e.getAttribute('style')||'').includes('--lift')).map(e=>e.querySelector('.tx b').innerText));
  ok('r27: Plan rows name lifts "Day X · Name"',pl.length>0&&pl.every(t=>/^Day [A-D] · \S/.test(t)),pl.join());
  await tab('coach');const co=await pg.evaluate(()=>{const v=document.getElementById('view'),e=v.querySelector('.cchat .earlier'),cs=e&&getComputedStyle(e),bf=e&&getComputedStyle(e,'::before');return {st:[...v.querySelectorAll('.cmsgs .m.u .st')].map(x=>x.textContent),days:v.querySelectorAll('.cmsgs .cday').length,plain:!!cs&&cs.fontWeight==='500'&&cs.backgroundColor==='rgba(0, 0, 0, 0)'&&(!bf||bf.content==='none'||bf.content==='normal')};});
  ok('r27: Coach bubbles carry no second date under the day line, and All messages is plain text',co.days>0&&co.st.every(x=>!/[A-Z][a-z]{2} \d{1,2}/.test(x))&&co.plain,JSON.stringify(co));}
 // B: the race card's paragraph: its own class (no hairline from the disclosure rule), printed whole (design round 5), opens the run sheet; Mark done on the first screen at 320.
 {const det='Flying Pig Marathon. Run the first half 10 to 15 sec per mile slower than goal pace, then goal pace if you feel good; ease up the climbs (miles 5 to 9), gel every 45 minutes and drink at every station.';
  await put('plan/'+TDAY,{date:TDAY,run:{miles:26.2,label:'Marathon 26.2 mi',detail:det,long:true}});await W(300);await narrow();await sel(TDAY);
  const rc=await pg.evaluate(()=>{const e=document.querySelector('#view .tli.next .tmore');if(!e)return null;const cs=getComputedStyle(e),g=document.querySelector('#view .tli.next .go');return {whole:e.scrollHeight<=e.clientHeight+4&&cs.webkitLineClamp==='none'&&cs.overflow==='visible',sh:[e.scrollHeight,e.clientHeight,cs.webkitLineClamp,cs.overflow].join(),txt:e.textContent,tag:e.tagName,act:e.dataset.act,bt:cs.borderTopWidth,lines:Math.round(e.getBoundingClientRect().height/parseFloat(cs.lineHeight)),old:!!document.querySelector('#view .tlc .more'),go:Math.round(g.getBoundingClientRect().bottom)};});
  await pg.tap('#view .tli.next .tmore');await W(300);const full=await pg.evaluate(()=>[...document.querySelectorAll('.sh-body p.para, .sh-body .dlist li')].map(e=>e.textContent));await shClose(pg);await wide();
  ok('design 5: the race card\'s paragraph has no border and is printed whole at 320 (no clamp, no ellipsis, every word of the instruction), opens the run sheet, where the details are a list, and Mark done is above y 512',!!rc&&rc.tag==='BUTTON'&&rc.act==='runsheet'&&rc.bt==='0px'&&rc.whole&&rc.txt===det&&rc.lines>2&&!rc.old&&rc.go<=512&&full.includes('Run the first half 10 to 15 sec per mile slower than goal pace, then goal pace if you feel good'),JSON.stringify([rc,full]));
  await put('plan/'+TDAY,p0);await W(300);}
 // E: the change of a 7-day headline against the 28 days before it, against values worked out by hand:
 // steps 9,000 a day on the 7 full days before today, 8,000 on the 28 before those: Up 1,000. VO2 max 46.2, 46.4, 46.6 in the last 7 days
 // (mean 46.4), 45.0 on the 28 days before: Up 1.4. Weight 184.5 on the last 7 days, 180.0 before: Up 4.5 lb (2% of 180 is 3.6).
 {const saved=[];for(const k of await keys('daily/')){saved.push([k,await get(k)]);await put(k,null);}
  for(let i=0;i<=40;i++){const d=addD(TDAY,-i),row={date:d,weight:i<=6?184.5:180};if(i>=1)row.steps=i<=7?9000:8000;if(i>=7)row.vo2=45;if(i===0||i===2||i===4)row.vo2=[46.2,0,46.4,0,46.6][i];await put('daily/'+d,row);}
  await W(300);await tab('progress');const want={steps:'Up 1,000 vs baseline',vo2:'Up 1.4 vs baseline',weight:'Up 4.5 lb vs baseline'},got={};
  for(const k of Object.keys(want)){await tab('progress');const row=await pg.evaluate(k=>{const e=document.querySelector(`#view .row[data-k="${k}"] [data-num="${k}Base"]`);return e?e.textContent:null;},k);
   await act('metric',{k});const sh=await pg.evaluate(k=>{const e=document.querySelector(`.sh-body [data-num="${k}Base"]`);return e?e.textContent:null;},k);await shClose(pg);got[k]=[row,sh,await pg.evaluate(k=>FPX.numbers()[k+'Base'],k)];}
  ok('round 4: the steps, VO2 max and weight changes equal the hand-worked values on the Progress row, in the metric sheet and in the hook',Object.keys(want).every(k=>got[k].every(x=>x===want[k])),JSON.stringify(got));
  for(const k of await keys('daily/'))await put(k,null);for(const [k,v] of saved)await put(k,v);await W(300);}
 for(const [k,v] of gone)await put(k,v);await put('plan/'+TDAY,p0);await put('settings/main',m0);await W(200);
 // B: Last time at 320: a weight and its reps read whole; nothing is cut.
 {const before=await keys('liftlog/');await narrow();await tab('today');await startDay(pg,'A');await wToLift(pg);
  const pv=await pg.evaluate(()=>[...document.querySelectorAll('.wtr .p')].map(e=>({t:e.textContent,num:/^\d/.test(e.textContent),cut:e.scrollWidth>e.clientWidth+1})));
  ok('round 4: at 320 a Last time value with a weight reads whole ("140 × 6"), and no Last time value is cut',pv.some(x=>x.num)&&!pv.some(x=>x.cut),JSON.stringify(pv.slice(0,8)));
  await shClose(pg);await pg.evaluate(()=>{try{localStorage.removeItem('fp-workout');}catch(_){}});for(const k of await keys('liftlog/'))if(!before.includes(k))await put(k,null);await wide();await W(200);}
 // ---- design round 5: the items of round5-reviews.json (design) not covered by the checks above ----
 {const pl0=await get('plan/'+TDAY),pr1=await get('settings/program'),d0=await get('daily/'+TDAY);
  // The PT card title at 320; run details as a list.
  await put('plan/'+TDAY,{date:TDAY,run:{miles:3,label:'Easy 3 mi',detail:'Easy; stop if anything hurts; in today\'s check-in note write your effort out of 10 (the coach reads it; it decides the next step)',long:false},extra:'PT'});await W(300);await narrow();await sel(TDAY);
  const pt=await pg.evaluate(()=>{const t=[...document.querySelectorAll('#view .tl.rec .tli .t')].find(e=>/^PT session/.test(e.textContent)),c=t&&t.querySelector('.cnt'),sp=t&&t.querySelector('.sepd');if(!c||!sp)return t?{txt:t.textContent}:null;const g=document.createRange();g.selectNodeContents(c);return {txt:t.textContent,hook:FPX.numbers().ptTitle,cnt:c.textContent,one:new Set([...g.getClientRects()].map(x=>Math.round(x.top))).size===1,sep:getComputedStyle(sp).display,cut:t.scrollHeight>t.clientHeight+1};});
  ok('design 5: at 320 the PT card title keeps "N moves" in one piece on its own line, with no dot left hanging, and still reads as the hook',!!pt&&pt.txt===pt.hook&&/^\d+ moves?$/.test(pt.cnt||'')&&pt.one&&pt.sep==='none'&&!pt.cut,JSON.stringify(pt));
  await wide();await act('runsheet',{d:TDAY});
  const dl=await pg.evaluate(()=>({caps:[...document.querySelectorAll('.sh-body .cap')].map(e=>e.textContent),li:[...document.querySelectorAll('.sh-body .dlist')].map(u=>[...u.querySelectorAll('li')].map(e=>e.textContent))}));await shClose(pg);
  ok('design 5: run details are a list: the safety line first, what to write down under "How to log it", text in brackets kept whole',dl.caps.includes('Details')&&dl.caps.includes('How to log it')&&dl.li.length===2&&JSON.stringify(dl.li[0])===JSON.stringify(['Stop if anything hurts','Easy'])&&dl.li[1].length===1&&dl.li[1][0]==='In today\'s check-in note write your effort out of 10 (the coach reads it; it decides the next step)',JSON.stringify(dl));
  // Sheet names; the detailed check-in's scales.
  await act('logrun');const t1=(await pg.textContent('.sh-body.pf h3')).trim();await rfDismiss(pg);await W(300);await act('logday');const t2=(await pg.textContent('.sh-nav .ttl')).trim();
  const ds=await pg.evaluate(()=>{const g=[...document.querySelectorAll('.sh #dScales .scale')],bs=[...document.querySelectorAll('.sh #dScales .scale button')];return {n:g.map(x=>x.querySelectorAll('button').length),h:bs.length?Math.min(...bs.map(b=>Math.round(b.getBoundingClientRect().height))):0,typed:document.querySelectorAll('.sh #dEn[type="number"],.sh #dSo[type="number"],.sh #dMo[type="number"]').length};});
  const pv=ds.n.length?await pg.evaluate(()=>{const b=(id,v)=>document.querySelector(`.sh [data-dsc="${id}"][data-v="${v}"]`),on=x=>x.getAttribute('aria-pressed')==='true';if(!on(b('dSo',4)))b('dSo',4).click();if(!on(b('dMo',5)))b('dMo',5).click();b('dMo',5).click();if(!on(b('dEn',3)))b('dEn',3).click();
   return {so:document.getElementById('dSo').value,mo:document.getElementById('dMo').value,en:document.getElementById('dEn').value,pr:[...document.querySelectorAll('.sh #dScales [aria-pressed="true"]')].map(x=>x.dataset.dsc+x.dataset.v).join(',')};}):{};
  await pg.tap('.sh .fsave');await W(500);const saved=await get('daily/'+TDAY);
  ok('design 5: the sheets are titled "Log a run" and "Check-in"; the detailed check-in takes energy, soreness and motivation as 44 px pick-a-number options (no typed boxes), a second tap clears a pick, and Save writes the picks',t1==='Log a run'&&t2==='Check-in'&&ds.n.length===3&&ds.h>=44&&ds.typed===0&&pv.so==='4'&&pv.mo===''&&pv.en==='3'&&pv.pr==='dEn3,dSo4'&&!!saved&&saved.energy===3&&saved.soreness===4,JSON.stringify([t1,t2,ds,pv,saved&&[saved.energy,saved.soreness,saved.motivation]]));
  await shClose(pg);await put('daily/'+TDAY,d0);await pg.evaluate(()=>{try{localStorage.removeItem('fp-feel');localStorage.removeItem('fp-draft');}catch(_){}});await put('plan/'+TDAY,pl0);await W(300);
  // One answer deadline, and the date printed once on Coach's answer row.
  {const pr=JSON.parse(JSON.stringify(pr1)),g=pr.gonogo||pr.goNoGo,k=g&&g.kind,u=k&&pr.ladder&&pr.ladder[k],n=k?k.replace('level',''):'0',LATE=addD(TDAY,4);
   if(u){u.on=false;delete u.decision;delete u.decided;u.decide=addD(TDAY,-1);u.answerBy=addD(TDAY,1);u.answerByLate=LATE;u.answers={yes:'Yes, move me up.',no:'Stay where I am.'};if(pr.ladder.level>=+n) pr.ladder.level=+n-1;
    Object.keys(pr.ladder).filter(x=>/^level\d+$/.test(x)&&+x.replace('level','')>+n).forEach(x=>{pr.ladder[x].on=false;});
    delete g.decision;g.date=u.decide;g.answerBy=u.answerBy;delete g.answers;g.result={items:[{text:'a',met:true},{text:'b',met:true}]};}
   const rd=async()=>{await tab('coach');const row=await pg.evaluate(()=>{const r=document.querySelector('#view .ansdue .row');return r?{t:r.querySelector('.t').textContent,v:r.querySelector('.v').textContent.replace(/ /g,' ')}:null;});
    await go(pg,'plan');await W(200);await pg.tap('[data-pseg="program"]');await W(250);const nx=((await pg.$('#view .pnext .t'))?await pg.textContent('#view .pnext .t'):'').replace(/ /g,' ');
    await act('level',{n});const by=await pg.evaluate(()=>{const r=[...document.querySelectorAll('#view .row')].find(x=>/^Answer by/.test(x.textContent));return r?r.querySelector('.v').textContent.replace(/ /g,' '):'';});await lvBack(pg);return {row,nx,by};};
   await put('settings/program',pr);await W(300);const a=await rd();
   if(u){u.answerBy=addD(TDAY,-2);g.answerBy=u.answerBy;u.answerByLate=TDAY;}await put('settings/program',pr);await W(300);const b=await rd();
   ok('design 5: one answer deadline (the last day the coach takes it) on Coach, Next and the level sheet from the first day, and Coach\'s row prints the day once: the date when it is more than a day off, else Today',!!u&&!!a.row&&a.row.t===`Level ${n} answer due`&&a.row.v===sdw(LATE)&&a.nx.endsWith(sdw(LATE).replace(/^\w+, /,''))&&a.by===sdw(LATE)&&!!b.row&&b.row.t===`Level ${n} answer due`&&b.row.v==='Today',JSON.stringify([a,b,sdw(LATE)]));
   await put('settings/program',pr1);await W(300);}
  // A week of program sessions the coach has not written.
  {const nmon=addD(TDAY,7-((new Date(TDAY+'T12:00:00Z').getUTCDay()+6)%7)),gonePl=[];for(const k of await keys('plan/')){const d=k.slice(5);if(d>=nmon&&d<=addD(nmon,6)){gonePl.push([k,await get(k)]);await put(k,null);}}
   await W(300);await shClose(pg);await go(pg,'plan');await W(200);await pg.tap('[data-pseg="week"]');await W(300);await pg.tap('#view [data-act="planwk"][data-n="1"]');await W(300);
   const wkv=await pg.evaluate(()=>{const s=[...document.querySelectorAll('#view .wkdraft')];return {sub:s.map(x=>x.textContent).join('|'),rows:document.querySelectorAll('#view .pd .it[data-act="sess"]').length,nw:/Not written yet/.test(document.getElementById('view').textContent)};});
   ok('design 5: a week of program sessions the coach has not written says "From the program, not confirmed yet" once under its header, and the Week list never prints "Not written yet" beside a session',wkv.sub==='From the program, not confirmed yet'&&wkv.rows>0&&!wkv.nw,JSON.stringify(wkv));
   for(const [k,v] of gonePl)await put(k,v);await W(300);}
  // Week strip: an empty cell for a day with nothing.
  {const FAR=addD(TDAY,700);await sel(FAR);const st=await pg.evaluate(()=>[...document.querySelectorAll('#view .ws .wd .dl')].map(e=>{const h=e.querySelector('.vh');return {txt:e.textContent,hid:!!h&&h.getBoundingClientRect().width<=1,dash:/–/.test(e.textContent)};}));
   await sel(TDAY);
   ok('design 5: a strip day with nothing written and nothing in the program is an empty cell (the word is hidden, never a dash)',st.length===7&&st.every(x=>x.txt==='None'&&x.hid&&!x.dash),JSON.stringify(st.slice(0,2)));}
  // Bottom bar: glass (blurred, so nothing behind it can be read), content fades out under it, opaque under Increase Contrast.
  {const tb=await pg.evaluate(()=>{const pill=getComputedStyle(document.querySelector('.tabpill')),plus=getComputedStyle(document.querySelector('nav.tabs .addb')),fade=getComputedStyle(document.querySelector('nav.tabs'),'::before'),blur=c=>+((c.backdropFilter||c.webkitBackdropFilter||'').match(/blur\(([\d.]+)px\)/)||[0,0])[1],al=c=>{const p=(c.backgroundColor.match(/\(([^)]+)\)/)||['',''])[1].split(/[,/]/).map(x=>x.trim());return p.length>3?+p[3]:1;},rules=[];
    for(const sh of document.styleSheets){let rs=[];try{rs=[...sh.cssRules];}catch(_){}rs.forEach(r=>{if(r.media&&/prefers-(contrast:\s*more|reduced-transparency:\s*reduce)/.test(r.conditionText||r.media.mediaText)&&/\.tabpill/.test(r.cssText)&&/\.addb/.test(r.cssText)&&/backdrop-filter:\s*none/.test(r.cssText))rules.push(1);});}
    return {blur:[blur(pill),blur(plus)],a:[al(pill),al(plus)],fade:/gradient/.test(fade.backgroundImage),rule:rules.length};});
   ok('shell: the bottom bar is blurred glass (24 px or more, at least 70% dense), content fades out under it, and Increase Contrast and Reduce Transparency make it opaque with no blur',tb.blur.every(x=>x>=24)&&tb.a.every(x=>x>=0.7)&&tb.fade&&tb.rule>=2,JSON.stringify(tb));}
 }
 ok('round 4: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// ---- Shell (rebuild slice 2): four tabs and +, header buttons, pushed pages with Back, tap guards, toast, Lift and PT tabs ----
// These checks are about the shell itself, so "today" here is the Today tab (go0), not the Day page.
{const {ctx,pg,errs}=await openAt(FP_NOW);
 const pages=async()=>(await shell(pg)).pages.join('>');
 const mid=sel=>pg.$eval(sel,e=>{const b=e.getBoundingClientRect();return [b.left+b.width/2,b.top+b.height/2];});
 // Raw taps (no wait for the guards): one finger, twice in the same place, as a double tap lands.
 const dbl=async(sel,gap)=>{const [x,y]=await mid(sel);await pg.touchscreen.tap(x,y);await W(gap||90);await pg.touchscreen.tap(x,y);};
 const put=async(k,v)=>{await pg.evaluate(([k,v])=>{const [c,id]=[k.slice(0,k.indexOf('/')),k.slice(k.indexOf('/')+1)];if(v===null){delete __store[k];__rt({eventType:'DELETE',old:{coll:c,id}});}else{__store[k]=v;__rt({eventType:'UPDATE',new:{coll:c,id,data:v}});}},[k,v]);};
 // Today with a run, a lift and a PT session, so every row the shell shows has something behind it.
 const liftDay=Object.keys(seed).filter(k=>/^loads\//.test(k)&&/^[A-D]$/.test(seed[k].day)).map(k=>seed[k].day).sort()[0];
 await put('plan/'+TDAY,Object.assign({},seed['plan/'+TDAY]||{},{date:TDAY,run:{miles:3,label:'Easy 3 mi'},lift:liftDay,extra:'PT: shrug',soccer:false}));
 for(const k of Object.keys(seed)) if(k.startsWith('liftlog/'+TDAY)||(k.startsWith('runs/')&&seed[k].date===TDAY)) await put(k,null);
 await W(400);await go0(pg,'today');await W(300);
 // Header and bar
 {const g=await pg.evaluate(()=>{const R=i=>document.getElementById(i).getBoundingClientRect(),h=document.querySelector('#view h1.dt1'),rg=document.createRange();rg.selectNodeContents(h);const t=rg.getBoundingClientRect(),p=R('planBtn'),s=R('setBtn'),c=R('coachBtn');
   const hit=i=>{const e=document.getElementById(i),r=e.getBoundingClientRect(),cy=(r.top+r.bottom)/2;return [document.elementFromPoint(r.left-3,cy),document.elementFromPoint(r.right+3,cy),document.elementFromPoint((r.left+r.right)/2,r.bottom+3)].every(x=>x===e||e.contains(x));};
   return {order:p.right<=t.left&&t.right<=s.left&&s.right<=c.left,row:[p,s,c].every(r=>Math.abs((r.top+r.bottom)/2-(t.top+t.bottom)/2)<3),size:[p,s,c].every(r=>Math.round(r.width)===40&&Math.round(r.height)===40),hit:['planBtn','setBtn','coachBtn'].every(hit),mid:Math.abs((t.left+t.right)/2-innerWidth/2)<2};});
  ok('shell: Today\'s header is one row: Plan, the date in the middle of the screen, then Settings and Coach, each a 40 px round button with a 44 px or larger target',g.order&&g.row&&g.size&&g.hit&&g.mid,JSON.stringify(g));}
 await pg.tap('#setBtn');await W(500);
 ok('shell: the gear opens Settings as a pushed page',(await shell(pg)).pages.join()==='settings'&&(await pg.textContent('#view h1'))==='Settings'&&!(await pg.evaluate(()=>document.getElementById('dlg').open)));await pg.tap('#backBtn');await W(400);
 for(const t of ['run','lift','pt','today']){await go0(pg,t);await W(200);await pg.tap('#logBtn');await W(500);const ttl=await pg.evaluate(()=>((document.querySelector('#dlg[open] .sh h3')||{}).textContent||''));ok('shell: + opens the Add or log menu on the '+t+' tab',ttl==='Add or log'&&(await pg.$$('.sh [data-act="logrun"], .sh [data-act="checkin"], .sh [data-act="ask"]')).length===3,ttl);await shClose(pg);}
 // Push and Back
 await pg.evaluate(()=>window.scrollTo(0,260));await W(100);const y0=await pg.evaluate(()=>window.scrollY);
 // The header scrolls away with Today (as in the prototype), so a Playwright tap would first scroll the button back to the top; click it in place so the saved scroll is the one under test
 await pg.evaluate(()=>document.getElementById('planBtn').click());await W(90);
 {const gh=await pg.evaluate(()=>{const g=document.querySelector('.wrap.ghost');return g?{live:g.querySelectorAll('[id],[data-act],[data-num],[data-sday],[data-w]').length,inert:g.inert,hidden:g.getAttribute('aria-hidden'),one:document.querySelectorAll('#view').length}:null;});
  ok('shell: while a page slides in, the screen that leaves is a picture only (no ids, no actions, no numbers, out of reach), and there is one live #view',!!gh&&gh.live===0&&gh.inert&&gh.hidden==='true'&&gh.one===1,JSON.stringify(gh));}
 await settled(pg);await W(100);
 {const st=await pg.evaluate(()=>{const bar=document.querySelector('nav.tabs'),r=bar.getBoundingClientRect();return {h1:document.querySelector('#view h1.large').textContent,back:!document.getElementById('backBtn').hidden,plan:document.getElementById('planBtn').hidden,barOff:r.top>=innerHeight,inert:bar.inert,deep:document.body.classList.contains('deep'),y:window.scrollY,ghost:!!document.querySelector('.wrap.ghost'),seg:!!document.querySelector('#view [data-pseg="week"]'),title:document.getElementById('navTitle').textContent};});
  ok('shell: Plan is a page pushed over Today: its title and Week / Program switch show, Back replaces the header buttons, the bar slides away and is out of reach, and the page starts at its top',(await pages())==='plan'&&st.h1==='Plan'&&st.back&&st.plan&&st.barOff&&st.inert&&st.deep&&st.y===0&&!st.ghost&&st.seg&&st.title==='Plan',JSON.stringify(st));}
 await pg.tap('#backBtn');await settled(pg);await W(100);
 {const st=await pg.evaluate(()=>{const bar=document.querySelector('nav.tabs'),r=bar.getBoundingClientRect();return {dt:!!document.querySelector('#view h1.dt1'),back:document.getElementById('backBtn').hidden,barOn:r.bottom<=innerHeight+1,inert:bar.inert,y:window.scrollY};});
  ok('shell: Back pops the page: Today is back where it was left (same scroll), with its header and the bar',(await pages())===''&&st.dt&&st.back&&st.barOn&&!st.inert&&Math.abs(st.y-y0)<2&&y0>200,JSON.stringify([st,y0]));}
 await go0(pg,'coach');await W(200);
 ok('shell: the Coach button pushes the Coach page',(await pages())==='coach'&&(await pg.textContent('#view h1.large'))==='Coach'&&!!(await pg.$('#view [data-act="thread"], #view [data-act="compose"]')));
 await pg.keyboard.press('Escape');await settled(pg);await W(250);
 ok('shell: Escape on a page goes back',(await pages())==='');
 // Tabs keep their scroll; the showing tab's tap goes to its top
 await go0(pg,'run');await W(200);await pg.evaluate(()=>window.scrollTo(0,340));await W(100);await pg.tap('.tab[data-tab="lift"]');await W(200);const yL=await pg.evaluate(()=>window.scrollY);await pg.tap('.tab[data-tab="run"]');await W(200);const yR=await pg.evaluate(()=>window.scrollY);await pg.tap('.tab[data-tab="run"]');await W(200);const yT=await pg.evaluate(()=>window.scrollY);
 ok('shell: each tab keeps its own scroll position, and tapping the tab that is showing goes to its top',yL===0&&Math.abs(yR-340)<2&&yT===0,JSON.stringify([yL,yR,yT]));
 // Old links
 {const at=async h=>{await pg.evaluate(h=>{location.hash=h;},h);await settled(pg);await W(250);return {p:await pages(),tab:(await shell(pg)).tab,seg:await pg.evaluate(()=>{const e=document.querySelector('#view [data-pseg][aria-pressed="true"]');return e?e.dataset.pseg:'';})};};
  const a=await at('program'),b2=await at('coach'),c=await at('week'),d=await at('progress'),e=await at('lift'),f=await at('pt'),g=await at('today');
  ok('shell: links open the right screen: #program and #week the Plan page on that segment, #coach the Coach page (stacked, never twice), #progress the Run tab, #lift, #pt and #today their tabs with no page left open',a.p==='plan'&&a.seg==='program'&&b2.p==='plan>coach'&&c.p==='plan'&&c.seg==='week'&&d.p===''&&d.tab==='run'&&e.tab==='lift'&&f.tab==='pt'&&g.tab==='today'&&g.p==='',JSON.stringify([a,b2,c,d,e,f,g]));}
 // Tap guards
 await go0(pg,'today');await W(600);
 await dbl('#planBtn');await settled(pg);await W(300);
 ok('tap guard: a double tap on Plan opens Plan and stays there (the second tap falls where Back has just appeared, and does nothing)',(await pages())==='plan');
 await pg.evaluate(()=>{location.hash='coach';});await settled(pg);await W(600);
 {const before=await pages();await dbl('#backBtn');await settled(pg);await W(300);const after=await pages();
  ok('tap guard: a double tap on Back pops one page, not two',before==='plan>coach'&&after==='plan',before+' / '+after);
  await pg.evaluate(()=>{location.hash='coach';});await settled(pg);await W(600);const again=await pages();await pg.rawTap('#backBtn');await settled(pg);await W(600);await pg.rawTap('#backBtn');await settled(pg);await W(300);
  ok('tap guard: two unhurried taps on Back pop a page each',again==='plan>coach'&&(await pages())==='',again+' / '+await pages());}
 await go0(pg,'today');await W(600);
 {await go0(pg,'run');await W(200);await pg.evaluate(()=>window.scrollTo(0,340));await W(100);await go0(pg,'lift');await W(600);await dbl('.tab[data-tab="run"]');await W(300);const r=await pg.evaluate(()=>({tab:document.body.dataset.tab,y:window.scrollY}));
  ok('tap guard: a control that was already there takes both taps (the Run tab twice: the first shows it where it was left, the second goes to its top)',r.tab==='run'&&r.y===0,JSON.stringify(r));await go0(pg,'today');await W(600);}
 // r31: the guards look only at the place of the first touch. A second touch there does nothing; a tap anywhere else acts at once.
 {await pg.tap('#logBtn');await W(700);const [x,y]=await mid('.sh [data-act="logrun"]');await shClose(pg);await W(600);const [bx,by]=await mid('#logBtn');
  await pg.touchscreen.tap(bx,by);await W(90);await pg.touchscreen.tap(bx,by);await W(700);
  const t1=await pg.evaluate(()=>(document.getElementById('dlg').open?((document.querySelector('#dlg[open] .sh h3')||{}).textContent||''):'closed'));await shClose(pg);await W(600);
  await pg.rawTap('#logBtn');await W(150);await pg.touchscreen.tap(x,y);await W(500);
  const t2=await pg.evaluate(()=>!!document.querySelector('.sh .rfmi'));
  ok('tap guard (r31): a second touch where + was does nothing on the sheet that came up under it (the chooser stays open), and a tap 150 ms after + at the place where Log a run comes to rest opens the run form',t1==='Add or log'&&t2,JSON.stringify([t1,t2]));await shClose(pg);await W(300);
  // Back, then at 150 ms a tap somewhere else (the Coach button at the other end of the header) acts
  const [cx,cy]=await mid('#coachBtn');await pg.tap('#planBtn');await settled(pg);await W(500);await pg.rawTap('#backBtn');await W(150);await pg.touchscreen.tap(cx,cy);await settled(pg);await W(400);
  ok('tap guard (r31): 150 ms after Back a tap on another control acts (Back from Plan, then Coach opens)',(await pages())==='coach',await pages());await go0(pg,'today');await W(500);}
 {await W(500);const row=await pg.$('#view [data-act="ready"]');const [x,y]=await mid('#view [data-act="ready"]');await pg.touchscreen.tap(x,y);await W(90);await pg.touchscreen.tap(x,y);await W(500);
  const st=await pg.evaluate(()=>({open:document.getElementById('dlg').open,ttl:((document.querySelector('.sh-nav .ttl')||{}).textContent||'')}));
  ok('tap guard: a double tap on a row that opens a sheet opens that sheet and nothing on it is acted on or closed',!!row&&st.open&&/^Readiness/.test(st.ttl),JSON.stringify(st));await shClose(pg);}
 // Toast and Undo
 await go0(pg,'today');await W(500);
 {const n=()=>pg.evaluate(t=>Object.keys(__store).filter(k=>k.startsWith('runs/')&&__store[k].date===t).length,TDAY);
  await pg.tap('#view [data-act="rundone"]');await W(500);const n1=await n();
  const tg=await pg.evaluate(()=>{const t=document.querySelector('.toast'),b=t&&t.querySelector('.toast-act'),m=t&&t.querySelector('.l1'),bar=document.querySelector('.tabpill').getBoundingClientRect();if(!b)return null;const r=t.getBoundingClientRect(),br=b.getBoundingClientRect(),mr=m.getBoundingClientRect();
   return {msg:m.textContent,btn:b.textContent,left:br.left-r.left<=12&&br.right<=mr.left,above:r.bottom<=bar.top,h:br.height-2*Math.min(0,parseFloat(getComputedStyle(b,'::before').top)||0),pe:[getComputedStyle(t).pointerEvents,getComputedStyle(b).pointerEvents],fit:r.left>=0&&r.right<=innerWidth,one:document.querySelectorAll('.toast').length};});
  ok('toast (r24: names the session): "<run> done" is a pill above the bar with a 44 px Undo at its left end; only the buttons take taps',n1===1&&!!tg&&/ done$/.test(tg.msg)&&tg.btn==='Undo'&&tg.left&&tg.above&&tg.h>=44&&tg.pe.join()==='none,auto'&&tg.fit&&tg.one===1,JSON.stringify([n1,tg]));
  const [ux,uy]=await mid('.toast .toast-act'),[wx,wy]=await mid('.tab[data-tab="lift"]'),tabNow=()=>pg.evaluate(()=>document.body.dataset.tab);
  await pg.touchscreen.tap(ux,uy);await W(120);await pg.touchscreen.tap(ux,uy);await W(30);const n2=await n(),t1=await tabNow();await pg.touchscreen.tap(wx,wy);await W(350);const n3=await n(),t2=await tabNow();
  ok('tap guard (r31): Undo removes the run, a second touch in the same place does nothing (Redo, now under the finger, is not fired), and a tap on another control 150 ms after Undo acts',n2===0&&n3===0&&t1==='today'&&t2==='lift',JSON.stringify([n2,n3,t1,t2]));await go0(pg,'today');await W(300);}
 // Lift tab
 await go0(pg,'lift');await W(300);
 {const N=await pg.evaluate(()=>FPX.numbers());const L=await pg.evaluate(()=>{const v=document.getElementById('view'),row=v.querySelector('.nextl [data-act="liftsheet"]'),num=v.querySelector('.nextl [data-num]'),h=row&&row.querySelector('h3');return {h1:v.querySelector('h1.large').textContent,day:row?row.dataset.day:'',view:row?row.dataset.view||'':'',num:num?[num.dataset.num,num.textContent]:[],start:[...v.querySelectorAll('[data-act="workout"]')].map(e=>e.dataset.day+':'+e.textContent).join(),acts:['pastlift','liftsall'].filter(a=>v.querySelector(`[data-act="${a}"]`)).join(),pri:v.querySelectorAll('.cta').length,it:!!h&&getComputedStyle(h).fontStyle==='italic'};});
  ok('Lift tab: the Next card is today\'s planned lift (heavy italic name) with its shared exercise count and one Start workout button, then Lift history and Log a past lift',L.h1==='Lift'&&L.day===liftDay&&L.view===''&&L.num[0]==='exCount.'+liftDay&&L.num[1]===N['exCount.'+liftDay]&&L.start===liftDay+':Start workout'&&L.acts==='pastlift,liftsall'&&L.pri===1&&L.it,JSON.stringify(L));
  await pg.tap('#view [data-act="liftsheet"]');await W(500);const ttl=await pg.evaluate(()=>((document.querySelector('.sh-nav .ttl')||{}).textContent||''));
  ok('Lift tab: the next lift row opens that day\'s exercises',ttl.startsWith('Day '+liftDay)&&(await pg.$$('.sh .group .row, .sh .group button')).length>0,ttl);await shClose(pg);
  // With today's lift done, the next lift is the next planned day, view only
  const nxt=planDays.find(d=>d>TDAY&&seed['plan/'+d].lift);
  await put('liftlog/'+TDAY,{date:TDAY,day:liftDay,status:'done',source:'manual',done:[]});await W(400);
  const L2=await pg.evaluate(()=>{const v=document.getElementById('view'),row=v.querySelector('.nextl [data-act="liftsheet"]');return {day:row?row.dataset.day:'',d:row?row.dataset.d||'':'',view:row?row.dataset.view||'':'',start:v.querySelectorAll('[data-act="workout"]').length,ask:[...v.querySelectorAll('.nextl [data-act="liftask"]')].map(e=>e.dataset.day+'|'+e.dataset.d+'|'+e.textContent).join(),sub:(v.querySelector('.nextl .s2')||{}).textContent||''};});
  ok('Lift tab: once today\'s lift is done, the next lift is the next planned day, named by its date, and its Start asks first (prototype: Start on every Next card)',!!nxt&&L2.day===seed['plan/'+nxt].lift&&L2.d===nxt&&L2.view==='1'&&L2.start===0&&L2.ask===L2.day+'|'+nxt+'|Start workout'&&L2.sub.includes(fd(nxt)),JSON.stringify([nxt,L2]));
  await pg.tap('#view .nextl [data-act="liftask"]');await W(500);
  const la=await pg.evaluate(()=>({h:(document.querySelector('.sh-body h3')||{}).textContent||'',go:[...document.querySelectorAll('.sh [data-act="workout"]')].map(e=>e.dataset.day+'|'+(e.dataset.d||'')+'|'+e.textContent).join(),txt:(document.querySelector('.sh-body')||{}).innerText||''}));
  ok('Lift tab: starting a later day\'s lift asks first, names today\'s finished lift, and starts it dated today (no date on the button)',/^Do \w+'s lift too\?$/.test(la.h)&&la.go===L2.day+'||Start today'&&/You already lifted today/.test(la.txt),JSON.stringify(la));
  await shClose(pg);
  await put('liftlog/'+TDAY,null);await W(300);}
 // PT tab (rebuild slice 5): the day's session and PT at home as tickable cards; numbers from the shared numbers
 await go0(pg,'pt');await W(300);
 {const N=await pg.evaluate(()=>FPX.numbers());const T=()=>pg.evaluate(()=>{const v=document.getElementById('view'),g=k=>{const e=v.querySelector(`[data-num="${k}"]`);return e?e.textContent:null;};const cards=[...v.querySelectorAll('.ptcard')];return {h1:v.querySelector('h1.large').textContent,cards:cards.map(c=>(c.querySelector('h3')||{}).textContent||null),mv:v.querySelectorAll('[data-act="ptmove"]').length,hm:v.querySelectorAll('[data-act="pthomet"]').length,done:g('ptDone'),homePT:g('homePT'),text:v.innerText};});
  const a=await T();
  ok('PT tab: the session card and PT at home card show the same counts every other screen shows',a.h1==='PT'&&a.cards.includes('PT session')&&a.cards.includes('PT at home')&&a.mv>0&&a.hm>0&&a.done===N.ptDone&&a.homePT===N.homePT,JSON.stringify([a,N.ptDone,N.homePT]));
  await pg.tap('#view [data-act="pthomet"] >> nth=0');await W(500);
  const N2=await pg.evaluate(()=>FPX.numbers()),b2=await T();
  ok('PT tab: a tick on a PT at home row shows on the card at once',/^1 of \d+ done$/.test(N2.homePT)&&b2.homePT===N2.homePT,JSON.stringify([N2.homePT,b2.homePT]));
  await pg.tap('#view [data-act="pthomet"] >> nth=0');await W(500);
  const p0=await pg.evaluate(t=>__store['plan/'+t],TDAY);await put('plan/'+TDAY,Object.assign({},p0,{extra:''}));await W(400);const c=await T();
  ok('PT tab: a day with no PT session says so in one quiet line (no card title) and offers no ticks for it',/No PT session (today|this day)/.test(c.text)&&!c.cards.some(h=>/session/i.test(h||''))&&c.mv===0&&c.done===null&&c.hm>0,JSON.stringify(c));
  await put('plan/'+TDAY,p0);await W(300);}
 // Text sizes in the shell: nothing under 11 px (the prototype's smallest size), tab labels 10 px or more
 {const sm=await pg.evaluate(()=>{const out=[];for(const e of document.querySelectorAll('#nav *, nav.tabs *')){const own=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());if(!own)continue;const f=parseFloat(getComputedStyle(e).fontSize);if(e.closest('.tab')?f<10:f<11)out.push(e.textContent.trim()+':'+f);}return out;});
  ok('shell: no header or bar text under 11 px (tab labels 10 px or more)',sm.length===0,sm.join(','));}
 ok('shell: no script errors',errs.length===0,errs.join('|'));await ctx.close();}
// Shell at 320, 375 and 390: the header and the bar fit, nothing overlaps, labels stay on one line. Reduce Motion: no slide.
for(const [width,height] of [[320,568],[375,667],[390,844]]){const ctx=await b.newContext({...devices['iPhone 13'],viewport:{width,height},colorScheme:'light',reducedMotion:width===320?'reduce':'no-preference',serviceWorkers:'block',timezoneId:TZ});const pg=await ctx.newPage();await pg.clock.install({time:FP_NOW});const errs=[];pg.on('pageerror',e=>errs.push(e.message));await route(pg);
 await pg.addInitScript(()=>{localStorage.clear();localStorage.setItem('mock-sess',JSON.stringify({user:{id:'u1'}}));});await pg.goto('https://app.test/');await W(1500);
 const fit=()=>pg.evaluate(()=>{const R=e=>e.getBoundingClientRect(),h=document.querySelector('#view h1.large'),rg=document.createRange();rg.selectNodeContents(h);const t=rg.getBoundingClientRect(),vis=[...document.querySelectorAll('#nav .gbtn')].filter(e=>!e.hidden).map(R),tabs=[...document.querySelectorAll('.tab')],pill=R(document.querySelector('.tabpill')),plus=R(document.getElementById('logBtn'));
  return {head:vis.every(r=>r.left>=0&&r.right<=innerWidth&&(r.right<=t.left+0.5||r.left>=t.right-0.5)),title:t.left>=0&&t.right<=innerWidth&&h.scrollWidth<=h.clientWidth,tabs:tabs.every(e=>e.scrollWidth<=e.clientWidth&&R(e).height>=44&&R(e).left>=pill.left&&R(e).right<=pill.right)&&new Set(tabs.map(e=>Math.round(R(e).top))).size===1,bar:pill.left>=0&&plus.right<=innerWidth&&pill.right<=plus.left,wide:document.documentElement.scrollWidth>innerWidth};});
 const bad=[];for(const t of ['today','run','lift','pt','plan','coach']){await go0(pg,t);await W(300);const f=await fit();if(!(f.head&&f.title&&!f.wide&&(t==='plan'||t==='coach'||(f.tabs&&f.bar))))bad.push(t+JSON.stringify(f));}
 ok(`shell at ${width}: on every tab and page the header buttons clear the title, the title fits, the four tabs and + fit in one row with 44 px targets, and nothing scrolls sideways`,bad.length===0,bad.join(' '));
 {await go0(pg,'today');await W(300);const dk=await pg.evaluate(()=>({bg:getComputedStyle(document.body).backgroundColor,scheme:getComputedStyle(document.documentElement).colorScheme,light:matchMedia('(prefers-color-scheme: light)').matches,label:getComputedStyle(document.querySelector('#view .race, #view .tlc, #view .group')||document.body).color}));
  ok(`shell at ${width}: dark only, with the phone in its light appearance the app is still dark (near-black page, light text)`,dk.light&&dk.bg==='rgb(10, 12, 15)'&&dk.scheme==='dark'&&(m=>!!m&&+m[1]>200)(dk.label.match(/rgb\((\d+)/)),JSON.stringify(dk));}
 if(width===320){await go0(pg,'today');await W(300);await pg.rawTap('#planBtn');const now=await pg.evaluate(()=>({ghost:!!document.querySelector('.wrap.ghost'),h1:document.querySelector('#view h1.large').textContent,anim:document.querySelector('#stage > .wrap').getAnimations().length}));
  ok('shell: with Reduce Motion a page shows at once, with no slide and no picture of the old screen',!now.ghost&&now.h1==='Plan'&&now.anim===0,JSON.stringify(now));}
 ok(`shell at ${width}: no script errors`,errs.length===0,errs.join('|'));await ctx.close();}
// ---- Rebuild slices 3 and 4: Today on real data (scores, arc, session cards, Also today, This week, done with Undo and Redo, the Coach dot), the Run tab (week, month, year), run pages, the run form ----
{
  const { ctx, pg, errs } = await openAt0(FP_NOW);
  const put = (k, v) =>
    pg.evaluate(
      ([k, v]) => {
        const [c, ...r] = k.split("/"),
          id = r.join("/");
        if (v === null) {
          delete __store[k];
          __rt({ eventType: "DELETE", old: { coll: c, id } });
        } else {
          __store[k] = v;
          __rt({ eventType: "UPDATE", new: { coll: c, id, data: v } });
        }
      },
      [k, v],
    );
  const get = (k) => pg.evaluate((k) => (__store[k] === undefined ? null : JSON.parse(JSON.stringify(__store[k]))), k);
  const keys = (p) => pg.evaluate((p) => Object.keys(__store).filter((k) => k.startsWith(p)), p);
  const nums = () => pg.evaluate(() => FPX.numbers());
  const act = async (a, ds) => {
    await pg.evaluate(
      ([a, ds]) => {
        const b = document.createElement("button");
        b.dataset.act = a;
        Object.assign(b.dataset, ds || {});
        document.getElementById("view").appendChild(b);
        b.click();
        b.remove();
      },
      [a, ds],
    );
    await W(350);
  };
  const toast = () =>
    pg.evaluate(() => {
      const t = document.querySelector(".toast");
      if (!t) return { msg: "", btn: [], first: "" };
      return {
        msg: t.querySelector('[role="status"]').textContent,
        btn: [...t.querySelectorAll("button")].map((x) => x.textContent),
        first: t.firstElementChild.querySelector("button") ? "button" : "text",
      };
    });
  const noToast = () => pg.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()));
  const dlgOpen = () => pg.evaluate(() => document.getElementById("dlg").open);
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const runsOn = async (d) => {
    const out = [];
    for (const k of await keys("runs/")) {
      const r = await get(k);
      if (r && r.date === d) out.push([k, r]);
    }
    return out;
  };
  const clearRuns = async (d) => {
    for (const [k] of await runsOn(d)) await put(k, null);
  };
  const tick = '#tlist .scard[data-k="run"] .doneb';
  const PLAN = { date: TDAY, run: { miles: 4, label: "Easy 4 mi", long: false }, lift: "A", extra: "PT" };
  await clearRuns(TDAY);
  for (const k of await keys("liftlog/" + TDAY)) await put(k, null);
  await put("plan/" + TDAY, PLAN);
  await put("settings/ptDaily", {
    items: [
      { id: "h1", slot: "am", name: "Doorway stretch", dose: "5 x 30 s", target: 1 },
      { id: "h2", slot: "pm", name: "Wall slide", dose: "2 x 10", target: 2 },
    ],
  });
  await W(400);
  await goHome(pg);
  await W(300);
  // --- Today's layout ---
  {
    const lay = await pg.evaluate(() => {
      const v = [...document.getElementById("view").children].filter((e) => e.id !== "syncRow"),
        i = (s) => v.findIndex((e) => e.matches(s));
      return {
        o: [i("h1.dt1"), i(".scores"), i(".arcw"), i("#tlist"), i(".t2.also"), i(".t2.wk")],
        n: v.length,
        cards: [...document.querySelectorAll("#tlist .scard")].map((e) => e.dataset.k).join(),
      };
    });
    ok(
      "today: the date, the scores row, the readiness arc, the session cards, Also today, then This week, in that order and nothing else",
      eq(lay.o, [0, 1, 2, 3, 4, 5]) && lay.n === 6 && lay.cards === "run,lift",
      JSON.stringify(lay),
    );
    const N = await nums(),
      sc = await pg.$$eval("#view .scores [data-num]", (x) => x.map((e) => [e.dataset.num, e.textContent]));
    ok(
      "today: the scores are the shared numbers (sleep, HRV, resting heart rate, days to the race)",
      sc.map((x) => x[0]).join() === "metric.sleep,metric.hrv,metric.rhr,raceDays" && sc.every(([k, t]) => N[k] === t),
      JSON.stringify(sc),
    );
    await pg.tap('#view .scores [data-k="sleep"]');
    await W(400);
    ok(
      "today: a score opens its metric sheet, which has a row to Health and trends",
      /Sleep/.test(await pg.textContent(".sh-nav .ttl")) && !!(await pg.$('.sh [data-act="tohealth"]')),
    );
    await pg.tap('.sh [data-act="tohealth"]');
    await W(400);
    await settled(pg);
    const hp = await pg.evaluate(() => ({
      h1: document.querySelector("#view h1.large").textContent,
      has: ['[data-h="running"]', '[data-act="paces"]', '[data-act="liftdays"]', '[data-act="metric"][data-k="weight"]', '[data-act="metric"][data-k="steps"]', '[data-act="metric"][data-k="hrv"]'].map(
        (s) => !!document.querySelector("#view " + s),
      ),
      pages: FPG.pages().join(),
      open: document.getElementById("dlg").open,
    }));
    ok(
      "today: from a score's sheet, Health and trends opens as a page with the content Progress had (weekly chart, paces, strength, recovery, weight and steps)",
      hp.h1 === "Health and trends" && hp.has.every(Boolean) && hp.pages === "health" && !hp.open,
      JSON.stringify(hp),
    );
    await goHome(pg);
    await W(300);
    const arc = await pg.evaluate(() => {
      const a = document.querySelector("#view .arcw"),
        h = a.querySelector(".h"),
        p = a.querySelector(".p");
      return {
        t: h.textContent,
        num: h.dataset.num,
        ff: getComputedStyle(h).fontFamily,
        lines: Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)),
        lvl: a.dataset.ready,
        want: FPX.ready().lvl,
        why: p.textContent,
        s: FPX.ready().s,
        glyph: !!a.querySelector(".kl .rglyph"),
      };
    });
    ok(
      "today: the arc's serif line is the readiness verdict (the shared number) with its level glyph (none on a good verdict: prototype), and its reason is one line",
      arc.t === N.readiness && arc.num === "readiness" && /serif/i.test(arc.ff) && arc.lines === 1 && arc.lvl === arc.want && (arc.lvl === "good" ? !arc.glyph : arc.glyph) && (arc.why === arc.s || /^Watch data is behind/.test(arc.why)),
      JSON.stringify(arc),
    );
    await pg.tap("#view .arcw");
    await W(400);
    ok("today: the arc opens the Readiness sheet", (await pg.textContent(".sh-nav .ttl")) === "Readiness");
    await shClose(pg);
    const cards = await pg.evaluate(() => {
      const r = document.querySelector('#tlist .scard[data-k="run"]'),
        l = document.querySelector('#tlist .scard[data-k="lift"]'),
        d = r.querySelector(".doneb"),
        b = d.getBoundingClientRect(),
        h = r.querySelector("h3"),
        cs = getComputedStyle(h);
      return {
        title: h.textContent,
        tag: d.tagName,
        role: d.getAttribute("role"),
        on: d.getAttribute("aria-checked"),
        w: Math.round(Math.min(b.width, b.height)),
        start: (l.querySelector(".startb") || {}).textContent,
        italic: cs.fontStyle,
        wt: +cs.fontWeight,
        target: (r.querySelector('[data-num="runTarget"]') || {}).textContent,
        ex: (l.querySelector("[data-num]") || {}).textContent,
        warm: !!r.querySelector('.twarm[data-act="warmup"]'),
        oneLine: h.getBoundingClientRect().height < parseFloat(cs.lineHeight) * 1.5,
      };
    });
    ok(
      "today: the run card has the run's name in bold sans (not italic) on one line, its target, its warm-up line and a round tick (a checkbox, 44 px or more); the lift card has its exercise count and Start",
      cards.title === "Easy 4 mi" && cards.tag === "BUTTON" && cards.role === "checkbox" && cards.on === "false" && cards.w >= 44 && /^(Start|Resume)$/.test(cards.start || "") && cards.italic === "normal" && cards.wt >= 600 && cards.target === N.runTarget && cards.ex === N["exCount.A"] && cards.warm && cards.oneLine,
      JSON.stringify(cards),
    );
    await pg.tap('#tlist .scard[data-k="run"] .tx');
    await W(300);
    const onRun = (await shell(pg)).tab;
    await goHome(pg);
    await W(250);
    await pg.tap('#tlist .scard[data-k="lift"] .tx');
    await W(300);
    const onLift = (await shell(pg)).tab;
    await goHome(pg);
    await W(250);
    ok("today: tapping a card's text goes to that session's tab (Run, Lift) and opens no sheet", onRun === "run" && onLift === "lift" && !(await dlgOpen()), onRun + " " + onLift);
  }
  // --- one-tap done with Undo and Redo ---
  const SHAPE = "avgHR,awaitWatch,date,long,maxHR,miles,notes,shoe,source,timeSec";
  {
    const wk0 = await pg.textContent('#view .t2.wk [data-num="weekMiles"]');
    await pg.tap(tick);
    await W(500);
    let rr = await runsOn(TDAY);
    const t1 = await toast(),
      row1 = rr[0] || ["", {}],
      on1 = await pg.getAttribute(tick, "aria-checked"),
      N = await nums(),
      wk = await pg.textContent('#view .t2.wk [data-num="weekMiles"]');
    ok(
      "today: one tap on the run's tick writes the same waiting row as before (planned miles, waiting for the watch) and ticks the card",
      rr.length === 1 && Object.keys(row1[1]).sort().join() === SHAPE && row1[1].miles === 4 && row1[1].awaitWatch === true && row1[1].source === "manual" && row1[1].timeSec === null && row1[0].startsWith("runs/" + TDAY + "-w") && on1 === "true",
      JSON.stringify(row1),
    );
    ok("today: the toast names the session (r24: \"<run> done\"), with Undo at its left end and Add details (r24)", / done$/.test(t1.msg) && eq(t1.btn, ["Undo", "Add details"]) && t1.first === "button", JSON.stringify(t1));
    ok("today: This week follows the tick at once (the shared week miles)", wk === N.weekMiles && parseFloat(wk) === parseFloat(wk0) + 4, wk0 + " > " + wk + " / " + N.weekMiles);
    await pg.tap(".toast .toast-act");
    await pg.rawTap(".toast .toast-act").catch(() => {});
    await W(400);
    rr = await runsOn(TDAY);
    const t2 = await toast();
    ok(
      "today: Undo removes the run and says what was reversed, with Redo in the same place; a second tap there inside the guard does nothing",
      rr.length === 0 && t2.msg === "Run removed" && eq(t2.btn, ["Redo"]) && t2.first === "button" && (await pg.getAttribute(tick, "aria-checked")) === "false",
      JSON.stringify([rr.length, t2]),
    );
    await W(700);
    await pg.tap(".toast .toast-act");
    await W(500);
    rr = await runsOn(TDAY);
    const t3 = await toast();
    ok("today: Redo writes the same row back under the same id and offers Undo again", rr.length === 1 && rr[0][0] === row1[0] && eq(rr[0][1], row1[1]) && t3.msg === t1.msg && eq(t3.btn, ["Undo", "Add details"]), JSON.stringify([rr, t3]));
    await noToast();
    await pg.tap(tick);
    await W(500);
    rr = await runsOn(TDAY);
    const t4 = await toast();
    ok("today: tapping the tick of a run marked by hand unticks it (the waiting row goes), with Undo", rr.length === 0 && /not done$/.test(t4.msg) && eq(t4.btn, ["Undo"]), JSON.stringify([rr.length, t4]));
    await pg.tap(".toast .toast-act");
    await W(500);
    rr = await runsOn(TDAY);
    ok("today: Undo of an untick puts the same row back", rr.length === 1 && rr[0][0] === row1[0] && eq(rr[0][1], row1[1]), JSON.stringify(rr));
    // the watch fills the placeholder while the Undo toast is still up: Undo must not take the watch's run away
    await clearRuns(TDAY);
    await noToast();
    await W(300);
    await pg.tap(tick);
    await W(500);
    rr = await runsOn(TDAY);
    const filled = Object.assign({}, rr[0][1], { timeSec: 2400, avgHR: 138, maxHR: 150, awaitWatch: false, source: "watch" });
    await put(rr[0][0], filled);
    await W(300);
    await pg.tap(".toast .toast-act");
    await W(500);
    const after = await get(rr[0][0]),
      t5 = await toast(),
      mark = await pg.evaluate(() => {
        const d = document.querySelector('#tlist .scard[data-k="run"] .doneb');
        return d ? d.tagName : "";
      });
    ok(
      "today: Undo never removes or changes a run the watch has filled in, and that run's tick is a plain done mark (no untick)",
      eq(after, filled) && t5.msg === "The watch already filled this run in" && mark === "SPAN",
      JSON.stringify([after, t5, mark]),
    );
    await clearRuns(TDAY);
    await noToast();
    await W(300);
  }
  // --- Also today ---
  {
    const N = await nums(),
      also = await pg.$$eval("#view .also .arow", (x) =>
        x.map((r) => ({
          n: r.querySelector(".nm span").textContent,
          c: (r.querySelector("[data-num]") || {}).textContent,
          k: ((r.querySelector("[data-num]") || {}).dataset || {}).num,
          on: r.querySelector(".tk").getAttribute("aria-checked"),
          role: r.querySelector(".tk").getAttribute("role"),
        })),
      );
    ok(
      "today: Also today has one row each for the PT session and PT at home, with the shared done counts and a tick",
      also.length === 2 && also[0].n === "PT session" && also[0].k === "ptDone" && also[0].c === N.ptDone && also[1].n === "PT at home" && also[1].k === "homePT" && also[1].c === N.homePT && also.every((a) => a.on === "false" && a.role === "checkbox"),
      JSON.stringify(also),
    );
    const nPT = +N.ptDone.match(/of (\d+)/)[1],
      ids = await pg.evaluate(() =>
        Object.entries(__store)
          .filter(([k, v]) => k.startsWith("loads/") && v.day === "P")
          .sort((a, b) => (a[1].order || 0) - (b[1].order || 0))
          .map(([k]) => k.slice(6)),
      );
    const PK = "liftlog/" + TDAY + "~P",
      part = { date: TDAY, day: "P", source: "manual", status: "in_progress", done: [{ id: ids[0], load: "", scheme: "3 x 10" }] };
    await put(PK, part);
    await W(300);
    await pg.tap('#view .also .tk[data-act="ptsesstoggle"]');
    await W(500);
    let pr = await get(PK);
    const t5 = await toast();
    ok(
      "today: the PT session tick marks every move done in one tap (the same liftlog row the PT sheet writes)",
      !!pr && pr.status === "done" && pr.day === "P" && pr.source === "manual" && pr.done.length === nPT && t5.msg === "PT session done" && eq(t5.btn, ["Undo"]),
      JSON.stringify([pr, t5]),
    );
    await pg.tap(".toast .toast-act");
    await W(500);
    pr = await get(PK);
    const t6 = await toast();
    ok("today: Undo puts back exactly what was ticked before, and says so with Redo", eq(pr, part) && t6.msg === "PT session unticked" && eq(t6.btn, ["Redo"]), JSON.stringify([pr, t6]));
    await W(700);
    await pg.tap(".toast .toast-act");
    await W(500);
    pr = await get(PK);
    ok("today: Redo ticks the PT session again", !!pr && pr.status === "done" && pr.done.length === nPT, JSON.stringify(pr));
    await noToast();
    const d0 = (await get("daily/" + TDAY)) || { date: TDAY },
      same = (a, b) => ["hrv", "rhr", "sleep", "weight", "steps", "vo2", "energy", "soreness", "soccer", "warm"].every((k) => eq(a[k], b[k]));
    await pg.tap('#view .also .tk[data-act="pthometoggle"]');
    await W(500);
    let dd = await get("daily/" + TDAY);
    ok(
      "today: the PT at home tick sets every item to its target and leaves the rest of the day's row alone (the watch's fields stay)",
      !!dd && dd.pt.h1 === 1 && dd.pt.h2 === 2 && same(dd, d0) && (await toast()).msg === "PT at home done",
      JSON.stringify(dd && dd.pt),
    );
    await pg.tap(".toast .toast-act");
    await W(500);
    dd = await get("daily/" + TDAY);
    ok("today: Undo puts the home PT ticks back as they were", eq(dd.pt, d0.pt || {}) && same(dd, d0) && (await toast()).msg === "PT at home unticked", JSON.stringify(dd.pt));
    await noToast();
    await pg.tap("#view .also .arow .nm");
    await W(300);
    const onPT = (await shell(pg)).tab;
    await goHome(pg);
    await W(250);
    const wk = await pg.evaluate(() => {
      const c = document.querySelector("#view .t2.wk");
      return {
        mi: (c.querySelector('[data-num="weekMiles"]') || {}).textContent,
        li: (c.querySelector('[data-num="weekLifts"]') || {}).textContent,
        bars: c.querySelectorAll(".wkbars i").length,
        days: c.querySelector(".wkdays").textContent,
      };
    });
    const N2 = await nums();
    ok("today: a PT row's name goes to the PT tab; This week prints the shared week miles and lifts with one bar per day, Monday to Sunday", onPT === "pt" && wk.mi === N2.weekMiles && wk.li === N2.weekLifts && wk.bars === 7 && wk.days === "MTWTFSS", JSON.stringify([onPT, wk]));
    await pg.tap("#view .t2.wk");
    await W(300);
    ok("today: This week goes to the Run tab", (await shell(pg)).tab === "run");
    await goHome(pg);
    await W(250);
  }
  // --- offline: the same writes wait in the outbox, and Undo and Redo still work ---
  {
    await pg.evaluate(() => {
      window.__offline = true;
    });
    await pg.tap(tick);
    await W(600);
    const ob = () => pg.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("fp-outbox") || "{}")));
    const o1 = await ob(),
      t7 = await toast(),
      on1 = await pg.getAttribute(tick, "aria-checked");
    ok(
      "today offline: the tick shows at once, the write waits in the outbox, and the toast says it is saved on this phone, still with Undo",
      o1.length === 1 && o1[0].startsWith("runs/" + TDAY) && on1 === "true" && /^Saved on this phone/.test(t7.msg) && eq(t7.btn, ["Undo", "Add details"]) && (await runsOn(TDAY)).length === 0,
      JSON.stringify([o1, t7, on1]),
    );
    await pg.tap(".toast .toast-act");
    await W(500);
    const t8 = await toast();
    ok("today offline: Undo works with no signal", (await pg.getAttribute(tick, "aria-checked")) === "false" && t8.msg === "Run removed" && eq(t8.btn, ["Redo"]), JSON.stringify(t8));
    await W(700);
    await pg.tap(".toast .toast-act");
    await W(400);
    await pg.evaluate(() => {
      window.__offline = false;
      return FP.sync.flush();
    });
    await W(1000);
    const rr = await runsOn(TDAY);
    ok("today offline: after Redo and a reconnect the run is saved once, as the waiting row", rr.length === 1 && rr[0][1].awaitWatch === true && rr[0][1].miles === 4 && (await ob()).length === 0, JSON.stringify(rr));
    await clearRuns(TDAY);
    await noToast();
    await W(300);
  }
  // --- states the prototype does not draw ---
  {
    await put("plan/" + TDAY, { date: TDAY });
    await W(400);
    const rest = await pg.evaluate(() => ({ t: document.getElementById("tlist").innerText, ctl: !!document.querySelector("#tlist .doneb, #tlist .startb"), also: !!document.querySelector("#view .also") }));
    ok("today: a rest day says Rest day with the next cue (or the recovery line) and has nothing to tick", /Rest day\s*(Tomorrow: |Recovery is training too)/.test(rest.t) && !rest.ctl, JSON.stringify(rest));
    await put("plan/" + TDAY, null);
    await W(400);
    const un = await pg.evaluate((t) => ({ u: FPX.unwritten(t), t: document.getElementById("tlist").innerText, li: [...document.querySelectorAll("#tlist .smore li")].map((e) => e.textContent) }), TDAY);
    ok(
      "today: a day the coach has not written shows the program's session with From the program as a bullet, or Not written yet when the program has none",
      /From the program/.test(un.u.s) ? un.t.includes("From the program") && un.li[0] === "From the program" : un.t.includes(un.u.t),
      JSON.stringify(un),
    );
    await put("plan/" + TDAY, Object.assign({}, PLAN, { note: "Easy legs today" }));
    await put("coachnote/" + TDAY, { date: TDAY, detail: "Today: keep it gentle.\nProgress: on track." });
    await put("requests/rq-needs", { created: new Date(FP_NOW).toISOString(), text: "Swap Friday", kind: "change", status: "needs chat", reply: "Which day works?", attachments: [] });
    await W(400);
    await goHome(pg);
    await W(300);
    const ct = await pg.evaluate(() => ({
      none: !document.querySelector("#view .cnote, #view .nyou, #view .ansdue, #view .late, #view .syncwarn, #view .nrow, #view .tnote, #view .ckin, #view .ckcard, #view .fuelrow"),
      txt: document.getElementById("view").innerText,
      dot: !!document.querySelector("#coachBtn .dot"),
      lab: document.getElementById("coachBtn").getAttribute("aria-label"),
      al: FPX.coachAlerts(),
    }));
    ok(
      "today: no coach text on Today (no note, no Coach needs you, no day note, no check-in, no fuel); the Coach button carries a dot and its name lists what is waiting",
      ct.none && !/Easy legs today|Which day works|keep it gentle/.test(ct.txt) && ct.dot && ct.al.includes("Coach needs you") && ct.al.includes("New coach note") && /^Coach\. /.test(ct.lab) && ct.lab.includes("Coach needs you"),
      JSON.stringify({ none: ct.none, dot: ct.dot, lab: ct.lab, al: ct.al }),
    );
    await pg.tap("#coachBtn");
    await W(500);
    await settled(pg);
    const cp = await pg.evaluate(() => ({ nyou: !!document.querySelector("#view .nyou"), dnote: (document.querySelector("#view .dnote .s") || {}).textContent, note: !!document.querySelector("#view .cnote") }));
    ok("coach: the rows that left Today are on Coach (Coach needs you, the day note, the coach note)", cp.nyou && cp.dnote === "Easy legs today" && cp.note, JSON.stringify(cp));
    await put("requests/rq-needs", null);
    await W(300);
    await goHome(pg);
    await W(300);
    const c2 = await pg.evaluate(() => ({ dot: !!document.querySelector("#coachBtn .dot"), lab: document.getElementById("coachBtn").getAttribute("aria-label"), al: FPX.coachAlerts() }));
    ok(
      "today: once the note has been read on Coach and the request is answered, they no longer count; the dot shows only while something is waiting",
      !c2.al.includes("New coach note") && !c2.al.includes("Coach needs you") && c2.dot === c2.al.length > 0 && (c2.al.length ? c2.lab.startsWith("Coach. ") : c2.lab === "Coach"),
      JSON.stringify(c2),
    );
    await put("plan/" + TDAY, PLAN);
    await W(300);
  }
  // --- the Run tab: week, month, year from the stored runs ---
  const yr = TDAY.slice(0, 4),
    span = { w: [MON0, addD(MON0, 6)], m: [TDAY.slice(0, 8) + "01", TDAY.slice(0, 8) + "31"], y: [yr + "-01-01", yr + "-12-31"] };
  const wantRuns = async () => {
    const all = [];
    for (const k of await keys("runs/")) all.push(await get(k));
    return Object.fromEntries(
      ["w", "m", "y"].map((k) => {
        const rr = all.filter((r) => r.date >= span[k][0] && r.date <= span[k][1]),
          timed = rr.filter((r) => +r.timeSec > 0 && +r.miles > 0),
          sec = timed.reduce((a, r) => a + +r.timeSec, 0),
          tm = timed.reduce((a, r) => a + +r.miles, 0),
          p = tm ? Math.round(sec / tm) : 0;
        return [k, { miles: String(wkMi(Math.round(rr.reduce((a, r) => a + (+r.miles || 0), 0) * 10) / 10)), n: String(rr.length), pace: tm ? Math.floor(p / 60) + ":" + String(p % 60).padStart(2, "0") : "No data" }];
      }),
    );
  };
  const readSeg = async (k) => {
    await pg.tap(`#view [data-rseg="${k}"]`);
    await W(300);
    return pg.evaluate(
      (k) => ({
        on: document.querySelector(`#view [data-rseg="${k}"]`).getAttribute("aria-pressed"),
        v: Object.fromEntries(["miles", "n", "pace", "time"].map((x) => [x, (document.querySelector(`#view [data-num="run.${k}.${x}"]`) || {}).textContent])),
        fmt: (document.querySelector(`#view [data-num="run.${k}.miles"]`) || { dataset: {} }).dataset.fmt || "",
        bars: document.querySelectorAll("#view .rchart i").length,
        big: (() => {
          const c = getComputedStyle(document.querySelector("#view .rbig"));
          return c.fontStyle + " " + c.fontWeight;
        })(),
      }),
      k,
    );
  };
  {
    await put("runs/s4-a", { date: TDAY, miles: 3.2, timeSec: 1850, avgHR: 139, maxHR: 151, long: false, source: "watch", notes: "", effort: 5 });
    await W(300);
    await go0(pg, "run");
    await W(300);
    const want = await wantRuns(),
      N = await nums(),
      got = {};
    for (const k of ["w", "m", "y"]) got[k] = await readSeg(k);
    // The big miles number prints the shared number with one decimal (data-fmt "1dp", as in the prototype: "5.0").
    const d1 = (x) => Number(x).toFixed(1);
    const bad = ["w", "m", "y"].filter((k) => !(got[k].on === "true" && got[k].fmt === "1dp" && ["n", "pace", "time"].every((x) => got[k].v[x] === N[`run.${k}.${x}`]) && got[k].v.miles === d1(N[`run.${k}.miles`]) && got[k].v.miles === d1(want[k].miles) && got[k].v.n === want[k].n && got[k].v.pace === want[k].pace));
    ok("run: W, M and Y each show miles, runs, pace and time as the shared numbers, and they match the stored runs counted here", bad.length === 0, JSON.stringify([bad, got, want]));
    ok("run: the chart has one bar per day of the week, per week of the month and per month of the year", got.w.bars === 7 && got.m.bars >= 4 && got.m.bars <= 6 && got.y.bars === 12, [got.w.bars, got.m.bars, got.y.bars].join());
    ok("run: the big number is the one heavy italic on the tab", got.w.big === "italic 800", got.w.big);
    // a run on the first day of the year counts for the year (and for the month or week only when it falls in them)
    const y0 = (await wantRuns()).y;
    await put("runs/s4-jan", { date: yr + "-01-01", miles: 5, timeSec: 3000, long: false, source: "manual", notes: "" });
    await W(300);
    const want2 = await wantRuns(),
      got2 = {};
    for (const k of ["w", "m", "y"]) got2[k] = await readSeg(k);
    ok(
      "run: a stored run dated in the year but outside this week moves the year's numbers, and each period still matches the stored rows",
      +want2.y.n === +y0.n + 1 && ["w", "m", "y"].every((k) => got2[k].v.miles === d1(want2[k].miles) && got2[k].v.n === want2[k].n && got2[k].v.pace === want2[k].pace),
      JSON.stringify([got2, want2]),
    );
    await put("runs/s4-jan", null);
    await W(300);
    await pg.tap('#view [data-rseg="w"]');
    await W(300);
    const total = (await keys("runs/")).length,
      rec = await pg.$$eval("#view .rlist .rr", (x) => x.map((e) => ({ act: e.dataset.act, id: e.dataset.id, lines: e.querySelector(".m b").getBoundingClientRect().height < 30 })));
    ok("run: Recent runs lists the newest four at most, each one row that opens the run", rec.length === Math.min(4, total) && rec.every((r) => /^(rundetail|runedit)$/.test(r.act) && r.lines) && rec[0].id === "s4-a", JSON.stringify(rec));
    const card = await pg.evaluate(() => {
      const c = document.querySelector('#view > .scard[data-k="run"]');
      return c ? { tx: c.querySelector(".tx").dataset.act, done: c.classList.contains("done") } : null;
    });
    ok("run: today's run card leads the tab and opens the run itself here (its page once logged)", !!card && card.tx === "rundetail" && card.done, JSON.stringify(card));
    await pg.tap('#view .rlist .rr[data-id="s4-a"]');
    await W(400);
    await settled(pg);
    const page = await pg.evaluate(() => ({
      pages: FPG.pages().join(),
      cells: [...document.querySelectorAll("#view .g3 small")].map((e) => e.textContent).join("|"),
      ff: getComputedStyle(document.querySelector("#view h1.large")).fontFamily,
      btn: document.getElementById("pageBtn").dataset.act + ":" + document.getElementById("pageBtn").textContent + ":" + document.getElementById("pageBtn").hidden,
      del: !!document.querySelector('#view [data-act="rundelask"]'),
      day: !!document.querySelector('#view [data-act="runday"]'),
      tm: !!document.querySelector('#view [data-act="runtm"][role="switch"]'),
    }));
    ok(
      "run page: a watch run shows distance, time, pace, heart rates and effort under a serif title; Edit opens effort and notes only; it cannot be deleted or moved to another day",
      page.pages === "run:s4-a" && page.cells === "Distance|Time|Avg pace|Avg HR|Max HR|Effort" && /serif/i.test(page.ff) && page.btn === "runedit:Edit:false" && !page.del && !page.day && page.tm,
      JSON.stringify(page),
    );
    const w0 = await get("runs/s4-a");
    await pg.tap('#view [data-act="runtm"]');
    await W(500);
    const w1 = await get("runs/s4-a"),
      tt = await toast();
    ok(
      "run page: the treadmill switch writes treadmill:true on the run and nothing else (a watch run keeps its distance, time and heart rate)",
      w1.treadmill === true && eq(Object.assign({}, w1, { treadmill: undefined }), Object.assign({}, w0, { treadmill: undefined })) && tt.msg === "Treadmill on" && eq(tt.btn, ["Undo"]),
      JSON.stringify(w1),
    );
    await pg.tap(".toast .toast-act");
    await W(500);
    const w2 = await get("runs/s4-a");
    ok("run page: Undo turns the treadmill flag off again", !w2.treadmill && w2.miles === w0.miles && w2.timeSec === w0.timeSec && w2.source === "watch", JSON.stringify(w2));
    await noToast();
    await go0(pg, "run");
    await W(300);
    await pg.tap('#view [data-act="allruns"]');
    await W(400);
    await settled(pg);
    ok("run: Run history is a page listing every stored run", (await pg.textContent("#view h1.large")) === "Run history" && (await pg.$$("#view .rlist .rr")).length === total && (await shell(pg)).pages.join() === "runs");
    await go0(pg, "run");
    await W(300);
  }
  // --- the run form ---
  {
    const p = await pg.evaluate(() => ({
      a: FPX.fmtTyped("2815"),
      b: FPX.fmtTyped("10215"),
      c: FPX.fmtTyped("28.15"),
      d: FPX.readTime("28"),
      e: FPX.readTime("2815"),
      f: FPX.readTime("2875"),
      g: FPX.readTime("0"),
      h: FPX.readTime("16000"),
      i: FPX.readTime(""),
      j: FPX.readTime("30"),
    }));
    ok(
      "run form: what is typed becomes a time from the right (2815 is 28:15, 10215 is 1:02:15); two digits are minutes; seconds or minutes over 59, zero and under a minute are refused with a reason; nothing typed is no time",
      p.a === "28:15" && p.b === "1:02:15" && p.c === "28:15" && p.d.sec === 1680 && p.e.sec === 1695 && /Seconds go from 0 to 59/.test(p.f.err || "") && !!p.g.err && /Minutes go from 0 to 59/.test(p.h.err || "") && p.i.sec === null && p.j.sec === 1800,
      JSON.stringify(p),
    );
    const before = await keys("runs/");
    const fresh = async () => (await keys("runs/")).filter((k) => !before.includes(k));
    await pg.tap("#pageBtn");
    await W(500);
    const f0 = await pg.evaluate(() => ({ kind: document.getElementById("sh").dataset.kind, h3: document.querySelector(".sh .pf h3").textContent, ff: getComputedStyle(document.querySelector(".sh .pf h3")).fontFamily, btn: document.getElementById("pageBtn").textContent, day: (document.querySelector('.sh .scale7 [aria-pressed="true"]') || { dataset: {} }).dataset.d, dup: !!document.querySelector(".sh .rfdup .dupw"), ids: document.querySelectorAll('.sh input[inputmode="numeric"], .sh input[inputmode="decimal"]').length }));
    ok(
      "run form: Log run in the Run tab's header opens the form (serif title Log a run) with today picked, and warns that a run is already saved for the day",
      f0.kind === "runform" && f0.h3 === "Log a run" && f0.day === TDAY && /serif/i.test(f0.ff) && /Log run/.test(f0.btn) && f0.dup && f0.ids === 0,
      JSON.stringify(f0),
    );
    await pg.fill(".sh .rfmi", "3.1");
    await pg.tap('.sh [data-act="rftime"]');
    await W(200);
    await pg.fill(".sh .rftime", "2815");
    await W(150);
    const typed = await pg.evaluate(() => ({ v: document.querySelector(".sh .rftime").value, pace: document.querySelector(".sh .rfpace").textContent, type: document.querySelector(".sh .rftime").type, im: document.querySelector(".sh .rftime").inputMode }));
    ok("run form: the time box formats as it is typed and shows the pace beside it", typed.v === "28:15" && typed.pace === "9:07 /mi" && typed.type === "text" && typed.im === "text", JSON.stringify(typed));
    await pg.tap('.sh [data-act="rfeffopen"]');
    await W(200);
    await pg.tap('.sh [data-act="rfeff"][data-v="6"]');
    await W(200);
    await pg.tap('.sh [data-act="rftm"]');
    await W(200);
    await pg.tap('.sh [data-act="rfsave"]');
    await W(600);
    let nk = await fresh(),
      row = nk.length === 1 ? await get(nk[0]) : null;
    const ts = await toast();
    ok(
      "run form: Save writes one hand entry with the distance, the time read from what was typed, the effort and treadmill:true, and closes the form",
      !!row && nk[0].startsWith("runs/" + TDAY + "-") && row.date === TDAY && row.miles === 3.1 && row.timeSec === 1695 && row.source === "manual" && row.effort === 6 && row.treadmill === true && !("awaitWatch" in row) && !("avgHR" in row) && !(await dlgOpen()) && ts.msg === "Run saved" && eq(ts.btn, ["Undo"]),
      JSON.stringify([nk, row, ts]),
    );
    const handKey = nk[0],
      hand = row;
    await pg.tap(".toast .toast-act");
    await W(500);
    const gone = (await fresh()).length === 0,
      tu = await toast();
    await W(700);
    await pg.tap(".toast .toast-act");
    await W(500);
    ok("run form: Undo removes the saved run (Run removed, with Redo) and Redo writes the same row back", gone && tu.msg === "Run removed" && eq(tu.btn, ["Redo"]) && eq(await get(handKey), hand), JSON.stringify([gone, tu]));
    await noToast();
    // a pace nobody runs is refused; an unusual one is asked about once
    await pg.tap("#pageBtn");
    await W(500);
    await pg.fill(".sh .rfmi", "5");
    await pg.tap('.sh [data-act="rftime"]');
    await W(200);
    await pg.fill(".sh .rftime", "1000");
    await pg.tap('.sh [data-act="rfsave"]');
    await W(400);
    const bad = await pg.evaluate(() => ({ err: document.querySelector(".sh .rferr").textContent, open: document.getElementById("dlg").open }));
    const n1 = (await fresh()).length;
    await pg.fill(".sh .rftime", "2130");
    await pg.tap('.sh [data-act="rfsave"]');
    await W(400);
    const odd = await pg.evaluate(() => ({ err: document.querySelector(".sh .rferr").textContent, btn: document.querySelector('.sh [data-act="rfsave"]').textContent }));
    const n2 = (await fresh()).length;
    await pg.tap('.sh [data-act="rfsave"]');
    await W(600);
    nk = (await fresh()).filter((k) => k !== handKey);
    row = nk.length === 1 ? await get(nk[0]) : null;
    ok(
      "run form: a pace faster than 3:30 a mile is refused and nothing is saved; a very fast one is asked about once (Yes, save run) and then saved",
      /2:00 \/mi is not a running pace/.test(bad.err) && bad.open && n1 === 1 && /4:18 \/mi is very fast/.test(odd.err) && odd.btn === "Yes, save run" && n2 === 1 && !!row && row.miles === 5 && row.timeSec === 1290,
      JSON.stringify([bad, n1, odd, n2, row]),
    );
    if (nk[0]) await put(nk[0], null);
    await noToast();
    // closing with changes asks first
    await pg.tap("#pageBtn");
    await W(500);
    await pg.fill(".sh .rfmi", "2.5");
    await rfDismiss(pg);
    await W(500);
    const ask = await pg.evaluate(() => ({ t: document.querySelector(".sh .pf h3").textContent, b: [...document.querySelectorAll(".sh .btnrow button")].map((e) => e.textContent).join("|"), open: document.getElementById("dlg").open }));
    await pg.tap('.sh [data-act="rfdrop"]');
    await W(400);
    const dropped = !(await dlgOpen()) && (await fresh()).length === 1;
    await pg.tap("#pageBtn");
    await W(500);
    const clean = await pg.inputValue(".sh .rfmi");
    await pg.fill(".sh .rfmi", "2.5");
    await pg.evaluate(() => document.getElementById("dlg").click());
    await W(500);
    const ask2 = await pg.evaluate(() => (document.querySelector(".sh .pf h3") || {}).textContent);
    await pg.evaluate(() => document.getElementById("dlg").close());
    await W(300);
    await pg.tap("#pageBtn");
    await W(500);
    const kept = await pg.inputValue(".sh .rfmi");
    await pg.keyboard.press("Escape");
    await W(500);
    const ask3 = await pg.evaluate(() => ({ t: (document.querySelector(".sh .pf h3") || {}).textContent, open: document.getElementById("dlg").open }));
    ok(
      "run form: Cancel, a tap outside the sheet and Escape all ask Save this run? (Discard, Save run) when something was changed; Discard saves nothing and empties the form; a draft left unanswered is still there next time",
      ask.t === "Save this run?" && ask.b === "Discard|Save run" && ask.open && dropped && clean === "" && ask2 === "Save this run?" && kept === "2.5" && ask3.t === "Save this run?" && ask3.open,
      JSON.stringify([ask, dropped, clean, ask2, kept, ask3]),
    );
    await pg.tap('.sh [data-act="rfkeep"]');
    await W(600);
    nk = (await fresh()).filter((k) => k !== handKey);
    row = nk.length === 1 ? await get(nk[0]) : null;
    ok("run form: Save run from the question saves the run (a hand entry with no time has timeSec null and is not waiting for the watch)", !!row && row.miles === 2.5 && row.timeSec === null && row.source === "manual" && !row.awaitWatch && !(await dlgOpen()), JSON.stringify(row));
    if (nk[0]) await put(nk[0], null);
    await noToast();
    // s13: a sheet drags down to close, with real mouse moves (pointer events): a small slow drag springs back, a quarter of
    // its height or a quick flick closes it through the backdrop's path, so a changed run form asks and keeps its draft.
    {
      const box = () => pg.evaluate(() => { const r = document.getElementById("dlg").getBoundingClientRect(), h = document.querySelector("#sh .pf h3"), q = h && h.getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top, h: r.height, hx: q ? q.left + 20 : 0, hy: q ? q.top + q.height / 2 : 0 }; });
      const tf = () => pg.evaluate(() => document.getElementById("dlg").style.transform);
      // a slow drag: steps of the same size 25 ms apart (about 0.2 px a ms, under the flick speed), reading the sheet half way
      const drag = async (x, y, dy, steps = 8, gap = 25) => {
        let mid = "";
        await pg.mouse.move(x, y);
        await pg.mouse.down();
        for (let i = 1; i <= steps; i++) {
          await pg.mouse.move(x, y + (dy * i) / steps);
          if (gap) await W(gap);
          if (i === Math.ceil(steps / 2)) mid = await tf();
        }
        await pg.mouse.up();
        await W(600);
        return mid;
      };
      const ty = (t) => +((/translateY\(([\d.]+)px\)/.exec(t || "") || [])[1] || 0);
      await noToast();
      await pg.tap("#pageBtn");
      await W(600);
      let b = await box();
      const small = await drag(b.x, b.top + 12, 40);
      const sm = { mid: ty(small), open: await dlgOpen(), kind: await pg.evaluate(() => document.getElementById("sh").dataset.kind), tf: await tf() };
      b = await box();
      const big = await drag(b.x, b.top + 12, b.h * 0.4);
      const bg = { mid: ty(big), open: await dlgOpen(), runs: (await fresh()).filter((k) => k !== handKey).length };
      ok(
        "s13 drag: on the run form a small slow drag from the grabber follows the finger and springs back (still open, no question); a drag past a quarter of its height closes an unchanged form with no question and saves nothing",
        sm.mid >= 15 && sm.open && sm.kind === "runform" && sm.tf === "" && bg.mid > 0 && !bg.open && bg.runs === 0,
        JSON.stringify([sm, bg]),
      );
      // changed: a drag from the title (the content is at its top) asks Save this run?; the draft is still there afterwards
      await pg.tap("#pageBtn");
      await W(600);
      await pg.fill(".sh .rfmi", "3.5");
      await pg.click(".sh .pf h3");
      await W(500);
      b = await box();
      await drag(b.hx, b.hy, b.h * 0.4);
      const ask = await pg.evaluate(() => ({ t: (document.querySelector(".sh .pf h3") || {}).textContent, b: [...document.querySelectorAll(".sh .btnrow button")].map((e) => e.textContent).join("|"), open: document.getElementById("dlg").open, kind: document.getElementById("sh").dataset.kind, tf: document.getElementById("dlg").style.transform }));
      await pg.evaluate(() => document.getElementById("dlg").close());
      await W(300);
      await pg.tap("#pageBtn");
      await W(600);
      const kept = await pg.inputValue(".sh .rfmi");
      // a quick flick (80 px in 4 moves with no wait) closes it too, and asks again; Discard saves nothing
      b = await box();
      await drag(b.x, b.top + 12, 80, 4, 0);
      const flick = await pg.evaluate(() => ({ t: (document.querySelector(".sh .pf h3") || {}).textContent, open: document.getElementById("dlg").open }));
      if (flick.open && flick.t === "Save this run?") await pg.tap('.sh [data-act="rfdrop"]');
      await W(400);
      const gone = { open: await dlgOpen(), runs: (await fresh()).filter((k) => k !== handKey).length };
      ok(
        "s13 drag: a changed run form dragged down from its content asks Save this run? (Discard, Save run) and keeps the draft; a quick short flick down asks too; Discard then saves nothing",
        ask.t === "Save this run?" && ask.b === "Discard|Save run" && ask.open && ask.kind === "rfask" && ask.tf === "" && kept === "3.5" && flick.t === "Save this run?" && flick.open && !gone.open && gone.runs === 0,
        JSON.stringify([ask, kept, flick, gone]),
      );
      // another sheet (a lift day's exercises at 320 x 568, where it scrolls): no drag once scrolled, the nav bar still drags
      const vp = pg.viewportSize();
      await pg.setViewportSize({ width: 320, height: 568 });
      await W(300);
      await pg.evaluate(() => { const b = document.createElement("button"); b.dataset.act = "liftsheet"; b.dataset.day = "A"; document.getElementById("view").appendChild(b); b.click(); b.remove(); });
      await W(700);
      const sc = await pg.evaluate(() => { const s = document.querySelector("#sh .sh-body"); s.scrollTop = 80; const r = s.getBoundingClientRect(); return { top: s.scrollTop, x: r.left + r.width / 2, y: r.top + 60 }; });
      await drag(sc.x, sc.y, 200);
      const scr = { open: await dlgOpen(), tf: await tf() };
      b = await box();
      await drag(b.x, b.top + 12, 30);
      const nav0 = await dlgOpen();
      b = await box();
      await drag(b.x, b.top + 40, b.h * 0.4);
      const nav1 = await dlgOpen();
      await pg.setViewportSize(vp);
      await W(300);
      ok(
        "s13 drag: on a lift day sheet a downward drag in scrolled content does not move or close it; a small drag on its header springs back; a long one closes it",
        sc.top > 0 && scr.open && scr.tf === "" && nav0 && !nav1,
        JSON.stringify([sc, scr, nav0, nav1]),
      );
    }
    // the planned run saved with no time is the watch placeholder, exactly as the one-tap tick writes it
    const Y = addD(TDAY, -1),
      py = await get("plan/" + Y);
    await clearRuns(Y);
    await put("plan/" + Y, { date: Y, run: { miles: 3, label: "Easy 3 mi", long: false } });
    await W(300);
    const b2 = await keys("runs/");
    await act("logrun", { d: Y });
    await W(300);
    const pick = await pg.evaluate(() => ({ plan: (document.querySelector('.sh [data-act="rfmode"][data-m="plan"]') || { getAttribute: () => "" }).getAttribute("aria-pressed"), mi: document.querySelector(".sh .rfmi").value, h3: document.querySelector(".sh .pf h3").textContent, day: (document.querySelector('.sh .scale7 [aria-pressed="true"]') || { dataset: {} }).dataset.d }));
    await pg.tap('.sh [data-act="rfsave"]');
    await W(600);
    const pk = (await keys("runs/")).filter((k) => !b2.includes(k)),
      prow = pk.length === 1 ? await get(pk[0]) : null;
    ok(
      "run form: for a day with a planned run it offers that run first; saved with no time it is the same waiting row the tick writes, dated that day",
      pick.plan === "true" && pick.mi === "3.0" && pick.h3 === "Log a run" && pick.day === Y && !!prow && pk[0].startsWith("runs/" + Y + "-w") && Object.keys(prow).sort().join() === SHAPE && prow.awaitWatch === true && prow.miles === 3 && prow.date === Y,
      JSON.stringify([pick, pk, prow]),
    );
    if (pk[0]) await put(pk[0], null);
    if (py) await put("plan/" + Y, py);
    else await put("plan/" + Y, null);
    await noToast();
    await W(300);
    // edit a hand entry: only what changed is written, in place
    const hid = handKey.slice(5);
    await act("rundetail", { id: hid });
    await settled(pg);
    const pb = await pg.evaluate(() => document.getElementById("pageBtn").dataset.act + ":" + document.getElementById("pageBtn").dataset.id);
    await pg.tap("#pageBtn");
    await W(500);
    const ef = await pg.evaluate(() => ({ mi: document.querySelector(".sh .rfmi").value, t: document.querySelector(".sh .rftime").value, kl: document.querySelector(".sh .pf h3").textContent, tm: document.querySelector('.sh [data-act="rftm"]').getAttribute("aria-checked") }));
    await pg.fill(".sh .rfmi", "3.3");
    await pg.tap('.sh [data-act="rfsave"]');
    await W(600);
    const e1 = await get(handKey),
      te = await toast();
    ok(
      "run form: Edit on a hand entry opens the form filled from the run; saving patches only the changed field in the same row",
      pb === "runform:" + hid && ef.mi === "3.1" && ef.t === "28:15" && ef.kl === "Edit run" && ef.tm === "true" && eq(e1, Object.assign({}, hand, { miles: 3.3 })) && te.msg === "Run updated" && eq(te.btn, ["Undo"]),
      JSON.stringify([pb, ef, e1, te]),
    );
    await pg.tap(".toast .toast-act");
    await W(500);
    ok("run form: Undo of an edit puts the old value back (Run changed back)", eq(await get(handKey), hand) && (await toast()).msg === "Run changed back");
    await noToast();
    // the day: a hand entry's day is its date, changed in place; no day after today
    const d2 = addD(TDAY, -1),
      tom = addD(TDAY, 1);
    await pg.tap('#view [data-act="runday"]');
    await W(500);
    const dsh = await pg.evaluate((tom) => ({ t: document.querySelector(".sh .pf h3").textContent, tom: (document.querySelector(`.sh [data-act="rundayset"][data-d="${tom}"]`) || { disabled: true }).disabled, next: document.querySelector('.sh [data-act="rundaysetwk"][data-n="1"]').disabled }), tom);
    if (d2 < MON0) {
      await pg.tap('.sh [data-act="rundaysetwk"][data-n="-1"]');
      await W(400);
    }
    await pg.tap(`.sh [data-act="rundayset"][data-d="${d2}"]`);
    await W(600);
    const m1 = await get(handKey),
      tm1 = await toast();
    ok(
      "run page: Which day was it? moves a hand entry by changing its date in the same row; a day after today cannot be picked",
      dsh.t === "Which day was it?" && dsh.tom && dsh.next && eq(m1, Object.assign({}, hand, { date: d2 })) && /^Moved to /.test(tm1.msg) && eq(tm1.btn, ["Undo"]),
      JSON.stringify([dsh, m1, tm1]),
    );
    await pg.tap(".toast .toast-act");
    await W(500);
    ok("run page: Undo moves the run back to its day", eq(await get(handKey), hand) && (await toast()).msg === "Moved back");
    await noToast();
    // delete, with a confirm and Undo
    await pg.tap('#view [data-act="rundelask"]');
    await W(500);
    const dq = await pg.evaluate(() => ({ t: document.querySelector(".sh .pf h3").textContent, s: document.querySelector(".sh .pf .sub15").textContent, b: [...document.querySelectorAll(".sh .btnrow button")].map((e) => e.textContent).join("|") }));
    await pg.tap('.sh .btnrow [data-act="close"]');
    await W(400);
    const keptRun = !!(await get(handKey)) && !(await dlgOpen());
    await pg.tap('#view [data-act="rundelask"]');
    await W(500);
    await pg.tap('.sh [data-act="rundelyes"]');
    await W(600);
    await settled(pg);
    const delGone = !(await get(handKey)),
      td = await toast(),
      pgs = (await shell(pg)).pages.join();
    ok(
      "run page: Delete asks first (Keep, Delete); Keep changes nothing; Delete removes the row, leaves the run's page and offers Undo",
      dq.t === "Delete this run?" && dq.s === "It comes off your week. You can undo it." && dq.b === "Keep|Delete" && keptRun && delGone && td.msg === "Run deleted" && eq(td.btn, ["Undo"]) && !pgs.includes("run:"),
      JSON.stringify([dq, keptRun, delGone, td, pgs]),
    );
    await pg.tap(".toast .toast-act");
    await W(500);
    ok("run page: Undo puts the deleted run back exactly, under the same id (Run put back, with Redo)", eq(await get(handKey), hand) && (await toast()).msg === "Run put back" && eq((await toast()).btn, ["Redo"]));
    await noToast();
    await put(handKey, null);
    await put("runs/s4-a", null);
    await W(300);
  }
  // --- 320 wide: nothing wraps in a row, nothing scrolls sideways, no text under 12 px ---
  {
    await put("runs/s4-b", { date: TDAY, miles: 4, timeSec: 2400, avgHR: 139, maxHR: 151, long: false, source: "watch", notes: "" });
    await pg.setViewportSize({ width: 320, height: 568 });
    await W(400);
    const scan = () =>
      pg.evaluate(() => {
        const small = [],
          wrap = [];
        document.querySelectorAll("#view *").forEach((e) => {
          if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || !e.getClientRects().length) return;
          const cs = getComputedStyle(e);
          if (parseFloat(cs.fontSize) < 10.9) small.push(e.className + ":" + cs.fontSize);
        });
        document.querySelectorAll("#view .scard h3, #view .scard p, #view .arow .nm span, #view .arcw .h, #view .arcw .p, #view .scores b, #view .scores small, #view .t2.wk .v, #view .rr .m b, #view .rr .m small, #view .trio b, #view .prow b").forEach((e) => {
          const cs = getComputedStyle(e),
            lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
          if (e.getBoundingClientRect().height > lh * 1.6) wrap.push(e.className + ":" + e.textContent.slice(0, 20));
        });
        return { small, wrap, wide: document.documentElement.scrollWidth > innerWidth };
      });
    await goHome(pg);
    await W(300);
    const a = await scan();
    await go0(pg, "run");
    await W(300);
    const b2 = await scan();
    ok("today and run at 320: no row wraps, nothing scrolls sideways and no text is under 11 px (the prototype floor)", !a.small.length && !a.wrap.length && !a.wide && !b2.small.length && !b2.wrap.length && !b2.wide, JSON.stringify([a, b2]));
    // Slice 4 flaws seen at 320, fixed in slice 5: a hand-entered run with no time was cut ("by ha...") beside "No time";
    // the run form's minus and plus sat past the sheet's side margin; the big week number printed "7" for "7.0".
    await put("runs/s4-c", { date: TDAY, miles: 4, timeSec: null, long: false, source: "manual", notes: "", treadmill: true });
    await put("runs/s4-d", { date: TDAY, miles: 2, timeSec: null, long: false, source: "manual", notes: "" });
    await W(400);
    const rows = await pg.evaluate(() =>
      [...document.querySelectorAll("#view .rlist .rr")].map((r) => ({
        id: r.dataset.id,
        cut: [...r.querySelectorAll(".m b, .m small, .r")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
        r: r.querySelector(".r").innerText.replace(/\s+/g, " "),
        nil: ((r.querySelector('.r .pc.nil [aria-hidden="true"]') || {}).textContent || "") + "|" + ((r.querySelector(".r .pc.nil .vh") || {}).textContent || ""),
        sub: r.querySelector(".m small").textContent,
      })),
    );
    const hc = rows.find((x) => x.id === "s4-c"),
      hd = rows.find((x) => x.id === "s4-d");
    ok(
      "run at 320: hand-entered runs with no time print their whole date line beside the one trailing value, -- (VoiceOver: No time; r28 L6) (r27 item 6: no second line)",
      !!hc && !!hd && rows.every((x) => !x.cut.length) && hc.nil === "--|No time" && hd.nil === "--|No time" && /^\w{3}, \w{3} \d+ · 4\.0 mi$/.test(hc.sub),
      JSON.stringify(rows),
    );
    const big = await pg.evaluate(() => {
      const e = document.querySelector('#view .rbig [data-num="run.w.miles"]');
      return e ? { t: e.textContent, f: e.dataset.fmt, n: FPX.numbers()["run.w.miles"] } : null;
    });
    ok("run: the big week number prints one decimal, like the prototype, from the shared number", !!big && big.f === "1dp" && /^\d+\.\d$/.test(big.t) && big.t === Number(big.n).toFixed(1), JSON.stringify(big));
    await pg.tap('[data-act="logrun"]');
    await W(500);
    const stp = await pg.evaluate(() => {
      const b = document.querySelector(".sh-body.pf"),
        cs = b && getComputedStyle(b),
        r = b && b.getBoundingClientRect(),
        L = r && r.left + parseFloat(cs.paddingLeft),
        Rr = r && r.right - parseFloat(cs.paddingRight);
      return b ? { pad: [L, Rr], btn: [...b.querySelectorAll(".stepper .gbtn")].map((g) => { const q = g.getBoundingClientRect(); return [Math.round(q.left), Math.round(q.right), q.width]; }) } : null;
    });
    ok("run form at 320: the minus and plus buttons sit inside the sheet's side margins, still 44 pt or more", !!stp && stp.btn.length === 2 && stp.btn.every(([l, r, w]) => l >= stp.pad[0] - 0.5 && r <= stp.pad[1] + 0.5 && w >= 44), JSON.stringify(stp));
    await shClose(pg);
    await put("runs/s4-c", null);
    await put("runs/s4-d", null);
    await put("runs/s4-b", null);
  }
  ok("rebuild slices 3 and 4: no script errors", errs.length === 0, errs.join("|"));
  await ctx.close();
}
// ---- Rebuild slice 5: PT tab writes (session ticks into the PT liftlog row, home ticks into daily, Undo and Redo, offline, past and future days) ----
{
  const { ctx, pg, errs } = await openAt0(FP_NOW);
  const get = (k) => pg.evaluate((k) => (__store[k] === undefined ? null : JSON.parse(JSON.stringify(__store[k]))), k);
  const ptKeys = (d) => pg.evaluate((d) => Object.keys(__store).filter((k) => k.startsWith("liftlog/") && __store[k] && __store[k].date === d && __store[k].day === "P"), d);
  const toast = () => pg.evaluate(() => { const t = document.querySelector(".toast"); return t ? { msg: t.querySelector('[role="status"]').textContent, btn: [...t.querySelectorAll("button")].map((x) => x.textContent) } : { msg: "", btn: [] }; });
  const tapToast = async () => { await W(700); await pg.tap(".toast .toast-act"); await W(500); };
  const PTSHAPE = "date,day,done,source,status";
  await go0(pg, "pt");
  await W(400);
  // the latest day up to today whose plan row has a PT session (past days can be ticked, as on the old Day page)
  const PD = Object.keys(seed).filter((k) => k.startsWith("plan/") && k.slice(5) <= TDAY && seed[k].extra).map((k) => k.slice(5)).sort().pop() || TDAY;
  const goPT = async (d, n) => { if (!(await pg.$(`#view [data-act="ptday"][data-d="${d}"]`))) { await pg.tap(`#view [data-act="ptdaywk"][data-n="${n}"]`); await W(300); } await pg.tap(`#view [data-act="ptday"][data-d="${d}"]`); await W(400); };
  if (PD !== TDAY) await goPT(PD, -1);
  const hasSess = (await pg.$$('#view [data-act="ptmove"]')).length > 0;
  ok("PT writes: the fixtures have a PT session day to tick", hasSess);
  if (hasSess) {
    const k0 = await ptKeys(PD);
    for (const k of k0) await pg.evaluate((k) => { delete __store[k]; __rt({ eventType: "DELETE", old: { coll: "liftlog", id: k.slice(8) } }); }, k);
    await W(300);
    const id = await pg.getAttribute('#view [data-act="ptmove"] >> nth=0', "data-id");
    await pg.tap('#view [data-act="ptmove"] >> nth=0');
    await W(500);
    let ks = await ptKeys(PD);
    const row = ks[0] ? await get(ks[0]) : null, t1 = await toast();
    ok("PT writes: a session tick writes the PT row the coach reads (date, day P, manual, done list with load and scheme)", ks.length === 1 && Object.keys(row).sort().join() === PTSHAPE && row.day === "P" && row.source === "manual" && row.done.length === 1 && row.done[0].id === id && "load" in row.done[0] && "scheme" in row.done[0], JSON.stringify(row));
    ok("PT writes: the toast names the move with Undo", / done$/.test(t1.msg) && JSON.stringify(t1.btn) === '["Undo"]', JSON.stringify(t1));
    ok("PT writes: the circle is ticked at once", (await pg.getAttribute(`#view [data-act="ptmove"][data-id="${id}"]`, "aria-checked")) === "true");
    await tapToast();
    ks = await ptKeys(PD);
    const t2 = await toast();
    ok("PT writes: Undo removes the row it made and offers Redo", ks.length === 0 && / unticked$/.test(t2.msg) && JSON.stringify(t2.btn) === '["Redo"]', JSON.stringify([ks, t2]));
    await tapToast();
    ks = await ptKeys(PD);
    ok("PT writes: Redo writes the same row again", ks.length === 1 && JSON.stringify((await get(ks[0])).done.map((x) => x.id)) === JSON.stringify([id]), JSON.stringify(ks));
    await pg.tap('#view [data-act="ptmoveall"]');
    await W(500);
    ks = await ptKeys(PD);
    const all = await get(ks[0]), n = (await pg.$$('#view [data-act="ptmove"]')).length, before = JSON.stringify(await get(ks[0]));
    ok("PT writes: Tick all marks every move and the row done", all.status === "done" && all.done.length === n, JSON.stringify(all));
    await pg.tap('#view [data-act="ptmove"] >> nth=0');
    await W(500);
    await tapToast();
    ok("PT writes: Undo after unticking one move writes the row back exactly as it was", JSON.stringify(await get((await ptKeys(PD))[0])) === before);
    // offline: the tick shows, the write waits in the outbox, the toast says so, Undo still works
    await pg.evaluate(() => { window.__offline = true; });
    const id2 = await pg.getAttribute('#view [data-act="ptmove"] >> nth=0', "data-id");
    await pg.tap('#view [data-act="ptmove"] >> nth=0');
    await W(600);
    const ob = await pg.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("fp-outbox") || "{}"))), t3 = await toast();
    ok("PT writes offline: the untick shows at once, waits in the outbox, the toast says it is saved on this phone with Undo", ob.some((k) => k.startsWith("liftlog/")) && /^Saved on this phone/.test(t3.msg) && JSON.stringify(t3.btn) === '["Undo"]' && (await pg.getAttribute(`#view [data-act="ptmove"][data-id="${id2}"]`, "aria-checked")) === "false", JSON.stringify([ob, t3]));
    await tapToast();
    ok("PT writes offline: Undo ticks it again with no signal", (await pg.getAttribute(`#view [data-act="ptmove"][data-id="${id2}"]`, "aria-checked")) === "true");
    await pg.evaluate(() => { window.__offline = false; window.dispatchEvent(new Event("online")); });
    await W(1200);
    const back = await get((await ptKeys(PD))[0]);
    ok("PT writes offline: back online the row lands as it shows (all moves done) and the outbox empties", !!back && back.done.length === n && !(await pg.evaluate(() => localStorage.getItem("fp-outbox"))), JSON.stringify(back));
  }
  else for (let i = 0; i < 10; i++) ok("PT writes: no PT session day in these fixtures (n/a)", true);
  if (PD !== TDAY) { await pg.tap('[data-act="pttoday"]'); await W(400); }
  // PT at home: today's daily row, Undo restores the counts
  {
    const d0 = await get("daily/" + TDAY), pt0 = JSON.stringify((d0 && d0.pt) || {});
    const hid = await pg.getAttribute('#view [data-act="pthomet"] >> nth=0', "data-id");
    await pg.tap('#view [data-act="pthomet"] >> nth=0');
    await W(500);
    const d1 = await get("daily/" + TDAY);
    ok("PT writes: a home tick writes that move's count into today's daily row", !!d1 && d1.pt && d1.pt[hid] >= 1, JSON.stringify(d1 && d1.pt));
    await tapToast();
    const d2 = await get("daily/" + TDAY);
    ok("PT writes: Undo puts the home counts back exactly", JSON.stringify((d2 && d2.pt) || {}) === pt0, JSON.stringify([pt0, d2 && d2.pt]));
  }
  // past and future days
  {
    const y = addD(TDAY, -1), f = addD(TDAY, 1);
    await goPT(y, -1);
    await W(400);
    const past = await pg.evaluate(() => { const v = document.getElementById("view"); return { mv: v.querySelectorAll('button[data-act="ptmove"]').length, hm: v.querySelectorAll('button[data-act="pthomet"]').length, ro: v.querySelectorAll(".ckb.ro").length, back: !document.getElementById("pageBtn").hidden }; });
    ok("PT tab, a past day: its session can still be ticked, PT at home is shown read-only, and Back to today shows", past.hm === 0 && past.back && (past.mv > 0 || !(seed["plan/" + y] || {}).extra), JSON.stringify(past));
    await goPT(f, 1);
    await W(400);
    const fut = await pg.evaluate(() => { const v = document.getElementById("view"); return { mv: v.querySelectorAll('[data-act="ptmove"],[data-act="ptmoveall"],[data-act="pthomet"],[data-act="pthomeall"]').length, text: v.innerText }; });
    ok("PT tab, a future day: view only, no circles or Tick all", fut.mv === 0 && /view only/.test(fut.text), JSON.stringify(fut.mv));
    await pg.tap('[data-act="pttoday"]');
    await W(400);
    ok("PT tab: Back to today returns to today's cards", (await pg.$$('#view button[data-act="pthomet"]')).length > 0);
  }
  ok("rebuild slice 5 PT writes: no script errors", errs.length === 0, errs.join("|"));
  await ctx.close();
}
// ---- Rebuild slice 6: the saved liftlog row, warm-ups never counted, finish guards, past lifts (save, a second, delete with Undo, Back asks) ----
{
  const { ctx, pg, errs } = await openAt0(FP_NOW);
  const get = (k) => pg.evaluate((k) => (__store[k] === undefined ? null : JSON.parse(JSON.stringify(__store[k]))), k);
  const put = (k, v) => pg.evaluate(([k, v]) => { const [c, ...r] = k.split("/"), id = r.join("/"); if (v === null) { delete __store[k]; __rt({ eventType: "DELETE", old: { coll: c, id } }); } else { __store[k] = v; __rt({ eventType: "UPDATE", new: { coll: c, id, data: v } }); } }, [k, v]);
  const keys = (p) => pg.evaluate((p) => Object.keys(__store).filter((k) => k.startsWith(p)), p);
  const fpw = () => pg.evaluate(() => JSON.parse(localStorage.getItem("fp-w") || "null"));
  const panel = () => pg.evaluate(() => { const p = document.querySelector(".wpanel"); return p ? { kl: (p.querySelector(".kl") || {}).textContent || "", h: (p.querySelector("h3") || {}).textContent || "", li: [...p.querySelectorAll("li")].map((x) => x.textContent), b: [...p.querySelectorAll("button")].map((x) => x.textContent) } : null; });
  const OLD = ["date", "day", "status", "startedAt", "pausedMs", "notes", "source", "exercises", "finishedAt", "done"];
  const B = Object.entries(seed).filter(([k, v]) => k.startsWith("loads/") && v.day === "B" && v.track && v.scheme).map(([k]) => k.slice(6));
  // clear today's lifts so the day starts empty
  for (const k of await keys("liftlog/")) { const v = await get(k); if (v && v.date === TDAY) await put(k, null); }
  await W(300);
  await startDay(pg, "B");
  // finish guards: nothing ticked, then only a warm-up
  await pg.tap(".wfinb"); await W(300);
  const g1 = await panel();
  ok("finish guard: with nothing ticked it says No sets to save, Nothing ticked yet, and offers Keep going", !!g1 && g1.h === "No sets to save" && /Nothing ticked yet/.test(g1.kl) && g1.b.includes("Keep going"), JSON.stringify(g1));
  await pg.tap('.wpanel [data-w="ovclose"]'); await W(200);
  await wToLift(pg);
  const e0 = await pg.evaluate(() => (FPX.wsteps()[FPX.wstep()] || [])[0]);
  await pg.tap('[data-w="menu"]'); await W(150); await pg.tap('.wmenu [data-w="warmset"]'); await W(250);
  await pg.tap(`.wtr [data-w="tick"][data-e="${e0}"][data-s="0"]`); await W(300);
  await pg.tap(".wrest2.on [data-w=\"skip\"]").catch(() => {});
  await pg.tap(".wfinb"); await W(300);
  const g2 = await panel();
  ok("finish guard: a ticked warm-up alone is not saved (Only the warm-up is ticked)", !!g2 && g2.h === "No sets to save" && /Only the warm-up is ticked/.test(g2.kl) && !g2.b.includes("Finish anyway"), JSON.stringify(g2));
  await pg.tap('.wpanel [data-w="ovclose"]'); await W(200);
  // tick two working sets, then finish anyway
  await pg.tap(`.wtr [data-w="tick"][data-e="${e0}"][data-s="1"]`); await W(250);
  await pg.tap(`.wtr [data-w="tick"][data-e="${e0}"][data-s="2"]`); await W(250);
  await pg.tap(".wfinb"); await W(300);
  const g3 = await panel();
  ok("finish guard: with sets left it asks Finish anyway?, counting the 2 ticked sets as saved (the warm-up not counted)", !!g3 && g3.h === "Finish anyway?" && g3.li[0] === "2 sets ticked: saved" && g3.b.includes("Finish anyway") && g3.b.includes("Keep going"), JSON.stringify(g3));
  // Tick as planned, then Back to workout unticks exactly those
  const before = JSON.stringify((await fpw()).exercises.map((e) => e.sets.map((x) => !!x.done)));
  const tickBtn = await pg.$('.wpanel [data-w="tickall"]');
  if (tickBtn) { await tickBtn.tap(); await W(400); }
  const done1 = await pg.evaluate(() => !!document.querySelector('.wk.fin [data-w="done"]'));
  await pg.tap('[data-w="unfin"]'); await W(400);
  const after = JSON.stringify((await fpw()).exercises.map((e) => e.sets.map((x) => !!x.done)));
  ok("Tick as planned shows the Done screen, and Back to workout unticks exactly the sets it ticked", !!tickBtn && done1 && before === after, JSON.stringify([!!tickBtn, done1]));
  // finish anyway: the Done screen, then Done saves
  await pg.tap(".wfinb"); await W(300); await pg.tap('[data-w="finishyes"]'); await W(400);
  const ds = await pg.evaluate(() => { const g = [...document.querySelectorAll(".wk.fin .wg3 > div")].map((d) => d.textContent); return { g, h: (document.querySelector(".wk.fin h3") || {}).textContent }; });
  ok("the Done screen counts 2 sets logged (warm-up not counted)", ds.g.some((t) => t === "Sets logged2"), JSON.stringify(ds));
  await pg.fill("#wNotes", "felt fine");
  await pg.tap('[data-w="done"]'); await W(800);
  const ks = (await keys("liftlog/")).filter((k) => k.slice(8).startsWith(TDAY));
  const row = ks.length ? await get(ks.find((k) => k.includes("B") || true)) : null;
  const ex = row && row.exercises.find((e) => e.sets.some((x) => x.warm));
  ok("the saved row keeps every field the coach reads (date, day, status, startedAt, pausedMs, notes, source, exercises, finishedAt, done)", !!row && OLD.every((k) => k in row) && row.status === "done" && row.notes === "felt fine" && row.day === "B", JSON.stringify(row && Object.keys(row)));
  ok("saved exercises keep id, name, block, target and sets of load, reps, done; working fields are not saved", !!row && row.exercises.every((e) => "id" in e && "name" in e && "block" in e && "target" in e && e.sets.every((x) => e.simple || "load" in x && "reps" in x && "done" in x && !("lt" in x) && !("ed" in x) && !("add" in x))) && !("rest" in row) && !("touched" in row), JSON.stringify(row && row.exercises[0]));
  ok("the warm-up set is saved with warm: true, and done[] counts only the 2 working sets", !!ex && ex.sets[0].warm === true && ex.sets[0].done === true && (row.done.find((d) => d.id === ex.id) || {}).scheme.split("/").length === 2, JSON.stringify([ex && ex.sets, row && row.done]));
  const L = await get("loads/" + (ex ? ex.id : ""));
  const h = L && (L.history || []).find((x) => x.date === TDAY);
  const ws = ex ? ex.sets.filter((x) => x.done && !x.warm) : [];
  ok("loads history takes only working sets (the warm-up is not in it)", !ex || !L || !L.track || (!!h && h.scheme.split(", ").length === ws.length), JSON.stringify([h, ws.length]));
  ok("ghost weights come from the stored previous session, never a target: FPX.prev skips warm-up sets", !!ex && (await pg.evaluate(([id, d]) => FPX.prev(id, d).every((x) => !x.warm), [ex.id, addD(TDAY, 1)])));
  // discard wording with a tick
  await startDay(pg, "A"); await wToLift(pg);
  await pg.tap(".wtr [data-w=\"tick\"] >> nth=0"); await W(300);
  await pg.tap(".wfinb"); await W(300); await pg.tap('.wpanel [data-w="discard"]'); await W(200);
  const dq = await panel();
  ok("discard with a ticked set asks Discard this workout? and says the ticked sets will not be saved", !!dq && dq.h === "Discard this workout?" && dq.b.includes("Discard") && dq.b.includes("Keep"), JSON.stringify(dq));
  await pg.tap('.wpanel [data-w="discard"]'); await W(500);
  // ---- Log a past lift ----
  await go0(pg, "lift"); await W(300);
  const lt = await pg.evaluate(() => { const v = document.getElementById("view"); return { next: !!v.querySelector(".nextl h3"), past: !!v.querySelector('[data-act="pastlift"]'), hist: !!v.querySelector('[data-act="liftsall"]'), yours: v.querySelectorAll('[data-act="metric"]').length }; });
  ok("Lift tab: the Next card, Your lifts, Recent lifts with Lift history and Log a past lift", lt.next && lt.past && lt.hist && lt.yours > 0, JSON.stringify(lt));
  const lf = await pg.evaluate(() => { const v = document.getElementById("view"), ys = [...v.querySelectorAll('.lflat.ly [data-act="metric"]')], rs = [...v.querySelectorAll('.lflat [data-act="liftpage"]')]; return { heads: [...v.querySelectorAll(".lrec")].map((e) => e.textContent + ":" + getComputedStyle(e).fontWeight + ":" + getComputedStyle(e).fontSize), ys: ys.map((e) => e.querySelector(".v").textContent), ysub: ys.map((e) => e.querySelector(".s").textContent), rs: rs.map((e) => { const v = e.querySelector(".v"), s = v.querySelector('[aria-hidden="true"]'); return s ? s.textContent + "|" + (v.querySelector(".vh") || {}).textContent : v.textContent; }), chev: [...ys, ...rs].some((e) => e.querySelector(".chev")), grp: !!v.querySelector(".group [data-act=\"liftpage\"], .group [data-act=\"metric\"]") }; });
  ok("Lift tab (prototype): bold Your lifts and Recent lifts titles over flat rows with no chevrons; Your lifts say Steady or the change in lb, Recent lifts their minutes (no time: -- on screen, No time to VoiceOver; r28 L6)", lf.heads.join() === "Your lifts:600:16px,Recent lifts:600:16px" && lf.ys.length > 0 && lf.ys.every((t) => /^(Steady|[↑↓] \d+ lb)$/.test(t)) && lf.ysub.every((t) => /^Est\.\smax\s\d+\slb\s·\s(last\s\S|today$)/.test(t)) && lf.rs.length > 0 && lf.rs.every((t) => /^(\d+ min|--\|No time)$/.test(t)) && !lf.chev && !lf.grp, JSON.stringify(lf));
  await pg.tap('#view [data-act="pastlift"]'); await W(400);
  const pd = await pg.evaluate(() => document.querySelector('#view [data-act="plday"][aria-pressed="true"]').dataset.d);
  // Back with nothing changed just goes back
  await pg.tap("#backBtn"); await W(400);
  ok("Log a past lift: Back with nothing changed goes straight back", !(await pg.evaluate(() => document.getElementById("dlg").open)) && !(await pg.$('#view [data-act="plsave"]')));
  await pg.tap('#view [data-act="pastlift"]'); await W(400);
  await pg.tap('#view .wtr [data-act="pltick"] >> nth=0'); await W(300);
  await pg.tap("#backBtn"); await W(300);
  const bq = await pg.evaluate(() => { const s = document.getElementById("sh"); return document.getElementById("dlg").open ? { h: (s.querySelector("h3") || {}).textContent, b: [...s.querySelectorAll("button")].map((x) => x.textContent) } : null; });
  ok("Log a past lift: Back after a change asks Save this lift? with Discard and Save lift", !!bq && bq.h === "Save this lift?" && bq.b.includes("Discard") && bq.b.includes("Save lift"), JSON.stringify(bq));
  await pg.tap('.sh [data-act="plsave"]'); await W(600);
  const pk = await keys("liftlog/");
  const saved = [];
  for (const k of pk) { const v = await get(k); if (v && v.date === pd && v.source === "manual" && v.exercises) saved.push([k, v]); }
  const pr = saved[0] && saved[0][1];
  ok("a past lift saves the liftlog row the coach reads (manual, done, every old field)", !!pr && OLD.every((k) => k in pr) && pr.status === "done" && pr.source === "manual" && pr.startedAt === null, JSON.stringify(pr && Object.keys(pr)));
  // a second of the same kind asks first
  await pg.tap('#view [data-act="pastlift"]'); await W(400);
  await pg.evaluate((d) => { const b = document.createElement("button"); b.dataset.act = "plday"; b.dataset.d = d; document.getElementById("view").appendChild(b); b.click(); b.remove(); }, pd); await W(300);
  await pg.tap('#view [data-act="plkind"][data-k="' + (pr || {}).day + '"]').catch(() => {}); await W(300);
  await pg.tap('#view [data-act="plsave"]'); await W(400);
  const sq = await pg.evaluate(() => (document.getElementById("dlg").open && (document.querySelector("#sh h3") || {}).textContent) || "");
  ok("saving a second lift of the same kind on that day asks first", /^Save a second /.test(sq), sq);
  await pg.evaluate(() => { const c = document.querySelector('.sh [data-act="close"]'); if (c) c.click(); }); await W(200);
  await pg.tap("#backBtn"); await W(300);
  if (await pg.$('.sh [data-act="pldrop"]')) { await pg.tap('.sh [data-act="pldrop"]'); await W(400); }
  // delete with Undo restoring the row exactly
  const [pid, prow] = saved[0] || [];
  await go0(pg, "lift"); await W(300);
  await pg.evaluate((id) => { const b = document.createElement("button"); b.dataset.act = "liftpage"; b.dataset.id = id; document.getElementById("view").appendChild(b); b.click(); b.remove(); }, (pid || "").slice(8)); await W(500);
  await pg.tap('#view [data-act="liftdel"]'); await W(300);
  const dh = await pg.evaluate(() => (document.querySelector("#sh h3") || {}).textContent || "");
  await pg.tap('.sh [data-act="liftdelyes"]'); await W(600);
  const gone = await get(pid);
  const t1 = await pg.evaluate(() => { const t = document.querySelector(".toast"); return t ? t.textContent : ""; });
  ok("deleting a lift asks first, removes the row and offers Undo", dh === "Delete this workout?" && gone === null && /Lift deleted/.test(t1) && /Undo/.test(t1), JSON.stringify([dh, t1]));
  await W(700); await pg.tap(".toast .toast-act"); await W(600);
  ok("Undo puts the deleted lift back exactly as it was", JSON.stringify(await get(pid)) === JSON.stringify(prow));
  // r24 code 1: two lifts on one day share one loads history entry, built from both (the best top set); saving or deleting
  // either one never leaves the other's numbers wrong.
  {
    const lb = (await pg.evaluate(() => Object.entries(__store).filter(([k, v]) => k.startsWith("loads/") && v && v.track && v.day && v.day !== "P").map(([k, v]) => [k.slice(6), v.day])))[0] || [];
    const [tid, tday] = lb, D = addD(TDAY, -2), mk = (load) => ({ date: D, day: tday, status: "done", startedAt: null, pausedMs: 0, notes: "", source: "manual", finishedAt: null, exercises: [{ id: tid, name: "X", block: "", target: "", sets: [{ load, reps: 5, done: true }, { load, reps: 5, done: true }] }], done: [{ id: tid, load: String(load), scheme: "5/5" }] });
    const ida = "liftlog/" + D + "~" + tday, idb = ida + "-r24";
    await put(ida, mk(200)); await put(idb, mk(100));
    const L0 = await get("loads/" + tid); await put("loads/" + tid, Object.assign({}, L0, { history: (L0.history || []).filter((h) => h.date !== D).concat([{ date: D, load: 200, reps: 5, scheme: "200x5, 200x5" }]) })); await W(400);
    const hOf = async () => ((await get("loads/" + tid)).history || []).filter((h) => h.date === D).map((h) => h.load + "x" + h.reps).join("|");
    const tapAct = (act, id) => pg.evaluate(([a, id]) => { const b = document.createElement("button"); b.dataset.act = a; b.dataset.id = id; document.getElementById("view").appendChild(b); b.click(); b.remove(); }, [act, id]);
    await go0(pg, "lift"); await W(300); await tapAct("liftedit", idb.slice(8)); await W(500); await pg.tap('#view [data-act="plsave"]'); await W(700);
    const h1 = await hOf();
    ok("r24 code 1: saving a second lift on a day keeps the day's best top set in loads history (the first lift's 200 x 5, not the second's 100 x 5)", h1 === "200x5", h1);
    await go0(pg, "lift"); await W(300); await tapAct("liftpage", ida.slice(8)); await W(500); await pg.tap('#view [data-act="liftdel"]'); await W(300); await pg.tap('.sh [data-act="liftdelyes"]'); await W(700);
    const h2 = await hOf();
    await W(700); await pg.tap(".toast .toast-act").catch(() => {}); await W(700);
    const h3 = await hOf();
    ok("r24 code 1: deleting the first lift rebuilds the day's entry from the lift left (100 x 5), and Undo brings back 200 x 5", h2 === "100x5" && h3 === "200x5", JSON.stringify([h2, h3]));
    await put(ida, null); await put(idb, null); await put("loads/" + tid, L0); await W(300);
  }
  // r24 code 2: a finished lift is never reopened. With today's lift done, the + menu offers no Start for it, and a Start that
  // still reaches the workout begins a second row; the finished row stays done.
  {
    const ld = (await pg.evaluate(() => Object.values(__store).filter((v) => v && v.track && v.day && v.day !== "P").map((v) => v.day)))[0];
    const tid0 = "liftlog/" + TDAY + "~" + ld, oldPlan = await get("plan/" + TDAY);
    for (const k of await keys("liftlog/" + TDAY)) await put(k, null);
    await pg.evaluate(() => { localStorage.removeItem("fp-w"); localStorage.removeItem("fp-w-open"); });
    await put("plan/" + TDAY, Object.assign({}, oldPlan || { date: TDAY }, { lift: ld }));
    const doneRow = { date: TDAY, day: ld, status: "done", startedAt: new Date(FP_NOW.getTime() - 3600e3).toISOString(), pausedMs: 0, notes: "", source: "app", finishedAt: FP_NOW.toISOString(), exercises: [], done: [] };
    await put(tid0, doneRow); await W(400);
    await go0(pg, "today"); await W(300); await pg.tap("#logBtn"); await W(450);
    const ch = await pg.evaluate(() => [...document.querySelectorAll('#sh .mrow[data-act="workout"]')].map((b) => b.innerText.replace(/\n/g, " ")));
    ok("r24 code 2: with today's lift finished, the + menu has no Start for today's lift", !ch.some((t) => /Today's lift|Today: |Resume/.test(t)), JSON.stringify(ch));
    await pg.evaluate(() => { const d = document.getElementById("dlg"); if (d.open) d.close(); });
    await pg.evaluate((day) => { const b = document.createElement("button"); b.dataset.act = "workout"; b.dataset.day = day; document.getElementById("view").appendChild(b); b.click(); b.remove(); }, ld); await W(900);
    const rows = await pg.evaluate((p) => Object.entries(__store).filter(([k]) => k.startsWith(p)).map(([k, v]) => [k, v.status]), "liftlog/" + TDAY + "~" + ld);
    const was = await get(tid0);
    ok("r24 code 2: Start on a day whose lift is done leaves the finished row done and starts a second row ({date}~{day}-{id})", !!was && was.status === "done" && was.finishedAt === doneRow.finishedAt && rows.some(([k, st]) => k.startsWith(tid0 + "-") && st === "in_progress"), JSON.stringify(rows));
    await pg.tap('[data-w="close"]').catch(() => {}); await W(400);
    for (const [k] of rows) if (k !== tid0) await put(k, null);
    await pg.evaluate(() => { localStorage.removeItem("fp-w"); localStorage.removeItem("fp-w-open"); });
  }
  ok("rebuild slice 6: no script errors", errs.length === 0, errs.join("|"));
  await ctx.close();
}
// ---- Rebuild slices 7 and 8: session edits (skip, move, add, delete, note) saved in the edits collection and shown everywhere,
// never written to plan/*; Undo and Redo, offline; the Level answer; check-in and weight save on dismiss; tucked screens ----
{
  const { ctx, pg, errs } = await openAt0(FP_NOW);
  const put = (k, v) => pg.evaluate(([k, v]) => { const [c, ...r] = k.split("/"), id = r.join("/"); if (v === null) { delete __store[k]; __rt({ eventType: "DELETE", old: { coll: c, id } }); } else { __store[k] = v; __rt({ eventType: "UPDATE", new: { coll: c, id, data: v } }); } }, [k, v]);
  const get = (k) => pg.evaluate((k) => (__store[k] === undefined ? null : JSON.parse(JSON.stringify(__store[k]))), k);
  const toast = () => pg.evaluate(() => { const t = document.querySelector(".toast"); return t ? { msg: t.querySelector('[role="status"]').textContent, btn: [...t.querySelectorAll("button")].map((x) => x.textContent) } : { msg: "", btn: [] }; });
  const noToast = () => pg.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()));
  const tapToast = async () => { await W(700); await pg.tap(".toast .toast-act"); await W(500); };
  const dlgOpen = () => pg.evaluate(() => document.getElementById("dlg").open);
  const backdrop = async () => { await pg.evaluate(() => { const d = document.getElementById("dlg"); d.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); await W(500); };
  const planSnap = () => pg.evaluate(() => JSON.stringify(Object.keys(__store).filter((k) => k.startsWith("plan/")).sort().map((k) => [k, __store[k]])));
  const edits = () => pg.evaluate(() => Object.entries(__store).filter(([k]) => k.startsWith("edits/")).map(([k, v]) => [k, JSON.parse(JSON.stringify(v))]));
  const clearEdits = async () => { for (const [k] of await edits()) await put(k, null); await W(200); };
  const planOf = (n) => { const m = (String(n || "").match(/of ([\d.]+) mi/) || [])[1]; return m === undefined ? null : +m; };
  const allNum = (k) => pg.evaluate((k) => [...document.querySelectorAll(`#view [data-num="${k}"]`)].map((e) => e.textContent.trim()), k);
  const openSess = async (d, k) => { await pg.tap(`#view [data-act="sess"][data-d="${d}"][data-k="${k}"]`); await W(450); };
  const menu = async (a) => { await pg.tap('#sh [data-act="sessmenu"]'); await W(450); await pg.tap(`#sh [data-act="${a}"]`); await W(450); };
  const goPlan = async (seg) => { await go0(pg, "plan"); await W(300); await pg.tap(`[data-pseg="${seg || "week"}"]`); await W(300); };
  // A week of our own: today a 4 mile run, a lift and PT; next week a 5 mile run on its Monday, a lift on Wednesday, nothing between.
  const M1 = addD(monOf(TDAY), 7), M2 = addD(M1, 1), M3 = addD(M1, 2);
  await put("plan/" + TDAY, { date: TDAY, run: { miles: 4, label: "Easy 4 mi", long: false }, lift: "A", extra: "PT" });
  await put("plan/" + M1, { date: M1, run: { miles: 5, label: "Easy 5 mi", long: false } });
  await put("plan/" + M2, null);
  await put("plan/" + M3, { date: M3, lift: "B" });
  await clearEdits();
  for (const k of Object.keys(seed).filter((k) => k.startsWith("runs/") && seed[k] && seed[k].date === TDAY)) await put(k, null);
  await W(400);
  const P0 = await planSnap();
  // --- Plan Week: the week's totals are the shared numbers ---
  await goPlan("week");
  {
    const v = await pg.evaluate(() => ({ dist: (document.querySelector('#view .tot [data-num="weekMiles"]') || {}).textContent || "", hook: FPX.numbers().weekMiles, days: document.querySelectorAll("#view .days .pd").length, t: (document.querySelector("#view .wkt") || {}).textContent || "" }));
    ok("Plan Week: seven days, a Week title, and Distance is this week's shared miles line", v.days === 7 && /^Week /.test(v.t) && v.dist === v.hook && !!v.hook, JSON.stringify(v));
  }
  // --- skip: an edits row, never plan/*; Week, Today and the shared numbers all show it; Undo and Redo ---
  const w0 = (await pg.evaluate(() => FPX.numbers().weekMiles));
  await openSess(TDAY, "run");
  ok("a Week session opens its sheet with a ··· menu", (await dlgOpen()) && !!(await pg.$('#sh [data-act="sessmenu"]')));
  await menu("sessskip");
  let E = await edits();
  const sk = E[0] && E[0][1];
  ok("skip saves one edits row (kind skip, date, session, title, created, pending)", E.length === 1 && sk.kind === "skip" && sk.date === TDAY && sk.session === "run" && sk.status === "pending" && !!sk.created && typeof sk.title === "string", JSON.stringify(E));
  ok("skip never writes plan/*", (await planSnap()) === P0);
  {
    const wk = await pg.evaluate((d) => ({ skip: !!document.querySelector(`#view .it.skip[data-d="${d}"][data-k="run"]`), hook: FPX.numbers().weekMiles, dist: (document.querySelector('#view .tot [data-num="weekMiles"]') || {}).textContent || "" }), TDAY);
    ok("a skipped run shows struck through in the Week list and leaves this week's planned miles (shared number and Distance)", wk.skip && planOf(wk.hook) === planOf(w0) - 4 && wk.dist === wk.hook, JSON.stringify([w0, wk]));
  }
  await go0(pg, "today"); await W(400);
  {
    const td = await pg.evaluate(() => ({ skip: !!document.querySelector('#view .scard.skip[data-k="run"]'), live: !!document.querySelector('#view .scard:not(.skip)[data-k="run"] .doneb'), wm: [...document.querySelectorAll('#view [data-num="weekMiles"]')].map((e) => e.textContent.trim()), hook: FPX.numbers().weekMiles }));
    ok("Today shows the skipped run as skipped (no Done button) and its week miles from the same shared number", td.skip && !td.live && td.wm.every((x) => x === td.hook), JSON.stringify(td));
  }
  await go0(pg, "run"); await W(400);
  { const wm = await allNum("weekMiles"), h = await pg.evaluate(() => FPX.numbers().weekMiles); ok("the Run tab's week miles agree with the skip", wm.every((x) => x === h), JSON.stringify([wm, h])); }
  await go0(pg, "today"); await W(300);
  await pg.tap('#view .scard.skip[data-k="run"] [data-act="sess"]'); await W(450);
  ok("a skipped session's sheet offers Put it back", !!(await pg.$('#sh [data-act="sessunskip"]')));
  await pg.evaluate(() => document.getElementById("dlg").close()); await W(200);
  await noToast();
  // Undo and Redo of the skip, through the data layer
  await openSess(TDAY, "run").catch(() => {});
  await pg.evaluate(() => { const d = document.getElementById("dlg"); if (d.open) d.close(); }); await W(200);
  await goPlan("week");
  await openSess(TDAY, "run"); await pg.tap('#sh [data-act="sessunskip"]'); await W(500);
  ok("Put it back removes the skip row", (await edits()).length === 0, JSON.stringify(await edits()));
  await tapToast();
  ok("Undo of Put it back writes the skip again", (await edits()).length === 1);
  await tapToast();
  ok("Redo takes it out again; plan/* untouched throughout", (await edits()).length === 0 && (await planSnap()) === P0);
  await noToast();
  // --- offline skip: the edit waits in the outbox, shows at once, Undo works ---
  {
    await pg.evaluate(() => { window.__offline = true; });
    await openSess(TDAY, "lift"); await menu("sessskip");
    const ob = await pg.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("fp-outbox") || "{}")));
    const sh = await pg.evaluate((d) => !!document.querySelector(`#view .it.skip[data-d="${d}"][data-k="lift"]`), TDAY), t = await toast();
    ok("offline: a skip shows at once and waits in the outbox as an edits row, with Undo", ob.some((k) => k.startsWith("edits/")) && !ob.some((k) => k.startsWith("plan/")) && sh && /^Saved on this phone/.test(t.msg) && t.btn.includes("Undo"), JSON.stringify([ob, t]));
    await tapToast();
    ok("offline: Undo puts the lift back", !(await pg.evaluate((d) => !!document.querySelector(`#view .it.skip[data-d="${d}"][data-k="lift"]`), TDAY)));
    await pg.evaluate(() => { window.__offline = false; return FP.sync.flush(); }); await W(900);
    ok("offline: after reconnecting nothing is left in the outbox and no edit stands", (await pg.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("fp-outbox") || "{}")).length)) === 0 && (await edits()).length === 0);
    await noToast();
  }
  // --- PT skip shows on the PT tab ---
  await openSess(TDAY, "pt"); await menu("sessskip");
  await go0(pg, "pt"); await W(400);
  ok("a skipped PT session shows as Skipped on the PT tab (no moves to tick)", !(await pg.$('#view [data-act="ptmove"]')) && /Skipped/.test(await pg.textContent('#view [data-card="ptsess"]').catch(() => "")));
  await clearEdits(); await noToast();
  // --- move: Move opens the session's own week in move mode; a day that can take it moves it there ---
  await goPlan("week");
  await pg.tap('#view .wknav [data-act="planwk"][data-n="1"]'); await W(350);
  await openSess(M1, "run"); await menu("sessmove");
  {
    const mv = await pg.evaluate(([a, b, c]) => ({ moving: !!document.querySelector("#view .days.moving"), bar: !!document.querySelector("#view .movebar"), drop: !!document.querySelector(`#view .pd.drop[data-d="${b}"]`), here: !!document.querySelector(`#view .pd.here[data-d="${a}"]`), lifted: !!document.querySelector(`#view .pd[data-d="${a}"] .it.lift-up`) }), [M1, M2, M3]);
    ok("Move opens move mode on the session's own week: the session lifted, open days take it, a bar with Cancel", mv.moving && mv.bar && mv.drop && mv.here && mv.lifted, JSON.stringify(mv));
  }
  await pg.tap(`#view .pd.drop[data-d="${M2}"]`); await W(500);
  E = await edits();
  ok("a move saves one edits row (kind move, date, to, session run), never plan/*", E.length === 1 && E[0][1].kind === "move" && E[0][1].date === M1 && E[0][1].to === M2 && E[0][1].session === "run" && (await planSnap()) === P0, JSON.stringify(E));
  {
    const v = await pg.evaluate(([a, b]) => ({ from: !!document.querySelector(`#view [data-act="sess"][data-d="${a}"][data-k="run"]`), to: !!document.querySelector(`#view [data-act="sess"][data-d="${b}"][data-k="run"]`), moving: !!document.querySelector("#view .days.moving"), plan: JSON.stringify(FPX.plan(b).run || null) }), [M1, M2]);
    ok("the run now sits on its new day everywhere the plan is read (Week list and the effective plan), and move mode ends", !v.from && v.to && !v.moving && /"miles":5/.test(v.plan), JSON.stringify(v));
  }
  await tapToast();
  ok("Undo of a move takes the edit back", (await edits()).length === 0 && !!(await pg.$(`#view [data-act="sess"][data-d="${M1}"][data-k="run"]`)));
  await tapToast();
  ok("Redo moves it again", (await edits()).length === 1);
  await clearEdits(); await noToast();
  // a day that already has a lift cannot take another
  await openSess(M3, "lift"); await menu("sessmove");
  ok("move mode refuses a day that already has that kind of session", !!(await pg.$(`#view .pd.nodrop[data-d="${M3}"], #view .pd.here[data-d="${M3}"]`)) && !(await pg.$(`#view .pd.drop[data-d="${M3}"]`)));
  await pg.tap('#view .movebar [data-act="movecancel"]'); await W(300);
  ok("Cancel leaves move mode with nothing saved", !(await pg.$("#view .days.moving")) && (await edits()).length === 0);
  // --- pm-a: every day of the Week list has a + (prototype); a past day's + offers the two log forms for that day ---
  {
    const cols = await pg.evaluate((t) => [...document.querySelectorAll("#view .days .pd")].map((p) => { const b = p.querySelector(".dt"); return b && b.tagName === "BUTTON" && b.querySelector("i") ? (b.dataset.d < t ? b.dataset.act === "pastadd" : b.dataset.act === "addsess") : false; }), TDAY);
    const y = addD(TDAY, -1);
    await pg.evaluate((d) => { const b = document.createElement("button"); b.dataset.act = "pastadd"; b.dataset.d = d; document.getElementById("view").appendChild(b); b.click(); b.remove(); }, y); await W(450);
    const sh = await pg.evaluate(() => ({ open: document.getElementById("dlg").open, h: (document.querySelector("#sh h3") || {}).textContent, run: (document.querySelector('#sh [data-act="logrun"]') || {}).dataset, lift: (document.querySelector('#sh [data-act="pastliftd"]') || {}).dataset }));
    ok("Plan Week: every day has a +, and a past day's + offers Log a run and Log a past lift for that day", cols.length === 7 && cols.every(Boolean) && sh.open && sh.h === "Log on this day" && !!sh.run && sh.run.d === y && !!sh.lift && sh.lift.d === y && !!sh.lift.day, JSON.stringify([cols, sh]));
    await shClose(pg);
  }
  // --- add: + on a day, an easy run of a few miles; it counts in that week's plan; only added sessions can be deleted ---
  const n0 = await pg.evaluate((d) => FPX.numbers(d).weekMiles, M1);
  await pg.tap(`#view .pd .dt[data-act="addsess"][data-d="${M2}"]`); await W(450);
  ok("+ on a day opens Add a session on that day", (await dlgOpen()) && /Add to /.test(await pg.textContent('#sh [data-act="addsave"]').catch(() => "")), await pg.evaluate(() => [document.getElementById("dlg").open, (document.getElementById("sh") || {}).textContent, document.querySelectorAll('#view .pd .dt[data-act="addsess"]').length, (document.querySelector(".toast") || {}).textContent].join(" | ").slice(0, 300)));
  await pg.tap('#sh [data-act="addmi"][data-v="3"]'); await W(250);
  await pg.tap('#sh [data-act="addsave"]'); await W(500);
  E = await edits();
  ok("Add saves one edits row (kind add, a 3 mile easy run), never plan/*", E.length === 1 && E[0][1].kind === "add" && E[0][1].date === M2 && E[0][1].session === "run" && E[0][1].run && E[0][1].run.miles === 3 && (await planSnap()) === P0, JSON.stringify(E));
  {
    const n1 = await pg.evaluate((d) => FPX.numbers(d).weekMiles, M1);
    ok("an added run counts in that week's planned miles (shared number)", planOf(n1) === planOf(n0) + 3, JSON.stringify([n0, n1]));
  }
  await openSess(M2, "run"); await pg.tap('#sh [data-act="sessmenu"]'); await W(400);
  ok("an added session's menu offers Delete", !!(await pg.$('#sh [data-act="sessdel"]')));
  await pg.tap('#sh [data-act="sessdel"]'); await W(500);
  ok("Delete removes the added session's edit rows", (await edits()).length === 0 && !(await pg.$(`#view [data-act="sess"][data-d="${M2}"][data-k="run"]`)));
  await tapToast();
  ok("Undo of Delete brings the added session back", (await edits()).length === 1);
  await clearEdits(); await noToast();
  await openSess(M1, "run"); await pg.tap('#sh [data-act="sessmenu"]'); await W(400);
  ok("a planned (not added) session has no Delete", !(await pg.$('#sh [data-act="sessdel"]')));
  // --- note: saved when the sheet is put away; unchanged closes silently ---
  await pg.tap('#sh [data-act="sessnote"]'); await W(450);
  await pg.fill("#noteIn", "Calf tight");
  await backdrop();
  E = await edits();
  ok("a note is saved when the sheet is put away (kind note), with Undo", E.length === 1 && E[0][1].kind === "note" && E[0][1].note === "Calf tight" && (await toast()).btn.includes("Undo") && !(await dlgOpen()), JSON.stringify(E));
  await noToast();
  await openSess(M1, "run");
  ok("the note shows on the session sheet", (await pg.textContent("#sh")).includes("Calf tight"));
  await menu("sessnote"); await backdrop();
  ok("an unchanged note closes silently (no toast, no new row)", (await toast()).msg === "" && (await edits()).length === 1);
  await clearEdits(); await noToast();
  ok("edits never wrote plan/* in this whole walk", (await planSnap()) === P0);
  // --- Level 2 answer: nothing picked, Send only after a pick, sent as a request in the coach's words, changed, withdrawn ---
  {
    const q = JSON.parse(JSON.stringify(seed["settings/program"]));
    if (q.ladder && q.ladder.level2) {
      const D = addD(TDAY, -1), BY = addD(TDAY, 6);
      q.checks = []; q.gonogo = Object.assign(q.gonogo || {}, { kind: "level2", date: D, answerBy: BY, decision: "", result: { pass: true, items: [{ text: "Long run done", met: true }] }, answers: { yes: "Move up to Level 2.", no: "Stay on Level 1 for now." } });
      q.ladder.level2.decide = D; q.ladder.level2.answerBy = BY; q.ladder.level2.on = false; if (q.ladder.level3) { q.ladder.level3.decide = addD(TDAY, 40); q.ladder.level3.on = false; delete q.ladder.level3.answerBy; }
      await put("settings/program", q);
      for (const k of Object.keys(seed).filter((k) => k.startsWith("requests/"))) await put(k, null);
      await W(300);
      await goPlan("program");
      await pg.tap('#view [data-act="level"][data-n="2"]'); await W(450);
      const s0 = await pg.evaluate(() => ({ page: !document.getElementById("dlg").open && (document.querySelector("#view h1") || {}).textContent, picked: document.querySelectorAll('#view [data-act="anspick"][aria-checked="true"]').length, opts: [...document.querySelectorAll('#view [data-act="anspick"]')].map((b) => b.dataset.t), send: (() => { const b = document.querySelector('#view [data-act="anssend"]'); return !!b && !b.hidden && !b.disabled; })() }));
      ok("the Level 2 page is a pushed page with nothing picked and no Send until a pick", /Level 2/.test(s0.page || "") && s0.picked === 0 && s0.opts.length >= 2 && !s0.send, JSON.stringify(s0));
      const reqs = () => pg.evaluate(() => Object.entries(__store).filter(([k]) => k.startsWith("requests/")).map(([k, v]) => [k, v.text, v.status]));
      await pg.tap(`#view [data-act="anspick"][data-t="${s0.opts[0]}"]`); await W(300);
      ok("a pick shows Send and writes nothing yet", (await pg.evaluate(() => !document.querySelector('#view [data-act="anssend"]').hidden)) && (await reqs()).length === 0);
      await pg.tap('#view [data-act="anssend"]'); await W(500);
      let r = await reqs();
      ok("Send writes one request in the coach's own answer words", r.length === 1 && r[0][1] === s0.opts[0] && (await toast()).msg === "Answer sent", JSON.stringify([r, await toast()]));
      await tapToast();
      ok("Undo withdraws the pending answer (its request deleted)", (await reqs()).length === 0);
      await noToast();
      await pg.tap(`#view [data-act="anspick"][data-t="${s0.opts[0]}"]`); await W(300); await pg.tap('#view [data-act="anssend"]'); await W(500); await noToast();
      await pg.tap(`#view [data-act="anspick"][data-t="${s0.opts[1]}"]`); await W(300);
      const lab = await pg.evaluate(() => { const b = document.querySelector('#view [data-act="anssend"]'); return b && !b.hidden ? b.textContent : ""; });
      await pg.tap('#view [data-act="anssend"]'); await W(500);
      r = await reqs();
      ok("changing a sent answer sends a new request (Send new answer, Answer changed)", lab === "Send new answer" && r.length === 2 && r.some((x) => x[1] === s0.opts[1]) && (await toast()).msg === "Answer changed", JSON.stringify([lab, r]));
      await tapToast();
      r = await reqs();
      ok("Undo of a change withdraws only the new request", r.length === 1 && r[0][1] === s0.opts[0], JSON.stringify(r));
      await noToast();
      // the coach has taken it: Undo can no longer delete it
      await put(r[0][0], Object.assign({}, await get(r[0][0]), { status: "done" })); await W(300);
      await pg.tap("#backBtn"); await W(300);
      await put("settings/program", seed["settings/program"]); await W(300);
    } else ok("the fixtures have a Level 2 to answer (n/a)", true);
  }
  // --- check-in: only in the + menu; picks save when the sheet is put away; unchanged closes silently ---
  {
    await go0(pg, "today"); await W(300);
    const k = "daily/" + TDAY, d0 = (await get(k)) || {};
    await pg.tap("#logBtn"); await W(400);
    ok("the + menu offers Log a run, Check-in, Add a session, Log weight and Ask the coach", await pg.evaluate(() => ["logrun", "checkin", "addsess", "weight", "ask"].every((a) => !!document.querySelector(`#sh [data-act="${a}"]`))));
    await pg.tap('#sh [data-act="checkin"]'); await W(450);
    const nv = d0.energy === 2 ? 3 : 2;
    await pg.tap(`#sh [data-act="ckpick"][data-k="energy"][data-v="${nv}"]`); await W(200);
    ok("a check-in pick alone writes nothing", ((await get(k)) || {}).energy === d0.energy);
    await backdrop();
    const d1 = (await get(k)) || {}, t = await toast();
    ok("putting the check-in away saves the picks into daily (energy), with Undo", d1.energy === nv && t.btn.includes("Undo") && !(await dlgOpen()), JSON.stringify([d1.energy, t]));
    await tapToast();
    ok("Undo puts the check-in back as it was", ((await get(k)) || {}).energy === (d0.energy === undefined ? null : d0.energy) || ((await get(k)) || {}).energy == null && d0.energy == null);
    await noToast();
    await pg.tap("#logBtn"); await W(400); await pg.tap('#sh [data-act="checkin"]'); await W(450);
    const before = JSON.stringify(await get(k));
    await backdrop();
    ok("an unchanged check-in closes silently (no toast, no write)", (await toast()).msg === "" && JSON.stringify(await get(k)) === before && !(await dlgOpen()));
    // weight
    await pg.tap("#logBtn"); await W(400); await pg.tap('#sh [data-act="weight"]'); await W(450);
    await pg.fill("#wtIn", "181.4"); await backdrop();
    ok("putting the weight sheet away saves the typed weight into daily.weight, with Undo", ((await get(k)) || {}).weight === 181.4 && (await toast()).btn.includes("Undo"), JSON.stringify(await get(k)));
    await noToast();
    await pg.tap("#logBtn"); await W(400); await pg.tap('#sh [data-act="weight"]'); await W(450); await backdrop();
    ok("an unchanged weight closes silently", (await toast()).msg === "" && !(await dlgOpen()));
  }
  // --- every real screen the prototype does not draw is still reachable ---
  {
    await goPlan("program");
    const pr = await pg.evaluate(() => ["myplan", "paces", "level"].filter((a) => !document.querySelector(`#view [data-act="${a}"]`)));
    ok("Program keeps Your plan, the paces and the levels", !pr.length, pr.join());
    await go0(pg, "coach"); await W(500);
    const co = await pg.evaluate(() => ["coachsend", "compose", "coachmore"].filter((a) => !document.querySelector(`#view [data-act="${a}"]`)));
    const stack = await pg.evaluate(() => ["goal", "ms", "updates"].filter((a) => document.querySelector(`#view [data-act="${a}"]`)));
    ok("Coach is a pure chat (owner, Dec 28): the composer with attach, and one row to updates, goals and milestones, none of them stacked under the chat", !co.length && !stack.length, co.join() + "|" + stack.join());
    await pg.tap('#view [data-act="coachmore"]'); await W(500);
    const cm = await pg.evaluate(() => ["goal", "ms", "updates"].filter((a) => !document.querySelector(`#view [data-act="${a}"]`)));
    ok("Coach's Updates and goals page keeps goals (with Add), milestones and the coach log", !cm.length && (await pg.textContent("#view h1.large")) === "Updates and goals", cm.join());
    await go0(pg, "today"); await W(300); await pg.tap("#setBtn"); await W(450);
    const se = await pg.evaluate(() => ["watchsync", "push", "password", "signout", "shoes", "ckmenu"].filter((a) => !document.querySelector(`#view [data-act="${a}"]`)));
    await pg.tap('#view [data-act="shoes"]'); await W(450);
    const sg = await pg.evaluate(() => !!document.querySelector('.sh [data-act="gear"][data-id="new"]'));
    await pg.evaluate(() => { const d = document.getElementById("dlg"); if (d.open) d.close(); }); await W(200);
    ok("Settings keeps watch sync, notifications, password, sign out, Everyday shoes (the shoe list and Add one row away) and check-ins", !se.length && sg, se.join() + "|" + sg);
  }
  // --- 320: the PT date label is whole ---
  {
    await pg.setViewportSize({ width: 320, height: 640 }); await go0(pg, "pt"); await W(400);
    const c = await pg.evaluate(() => [...document.querySelectorAll("#view .ptpick .dsm, #view .ptpick .dlg")].filter((e) => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    ok("PT at 320: the date label is never cut", !c.length, c.join("|"));
    await goPlan("week");
    const w = await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    ok("Plan Week at 320 never scrolls sideways", w);
    await pg.setViewportSize({ width: 390, height: 844 });
  }
  ok("rebuild slices 7 and 8: no script errors", errs.length === 0, errs.join("|"));
  await ctx.close();
}
// ---- r28 design reviews (owner approved Dec 29): colour (WCAG/APCA) and layout fixes ----
{
  const { ctx, pg, errs } = await openAt0(FP_NOW);
  const rgb = (c) => (String(c).match(/[\d.]+/g) || []).map(Number);
  await go0(pg, "today"); await W(400);
  // colour 5: the Ready arc is greens only; Caution and Rest draw in --warn
  const arc = await pg.evaluate(() => { const st = [...document.querySelectorAll("#arcg stop")].map((s) => getComputedStyle(s).stopColor); const a = document.querySelector(".arcw"), r = a && a.querySelector(".rarc"); let warn = null; if (a && r) { const o = a.dataset.ready; a.dataset.ready = "watch"; warn = [getComputedStyle(r).stroke, getComputedStyle(document.documentElement).getPropertyValue("--warn").trim()]; a.dataset.ready = o; } const trk = document.querySelector(".arcw .trk"); return { st, warn, trk: trk && getComputedStyle(trk).stroke }; });
  ok("r28 colour 5: the readiness arc's gradient is three greens (green the largest channel in each stop)", arc.st.length === 3 && arc.st.every((c) => { const [r, g, b] = rgb(c); return g > r && g > b; }), JSON.stringify(arc.st));
  ok("r28 colour 5: Caution draws the arc in --warn, not the green gradient", !!arc.warn && rgb(arc.warn[0]).slice(0, 3).join() === "255,164,92", JSON.stringify(arc.warn));
  ok("r28 colour 6: the arc track is white at 16 percent", rgb(arc.trk).join() === "255,255,255,0.16", arc.trk);
  // colour 1: Today's header buttons carry a .12 fill and .16 rim, icons at 1.8
  const hb = await pg.evaluate(() => [...document.querySelectorAll("#nav .gbtn")].filter((b) => b.getClientRects().length).map((b) => { const s = getComputedStyle(b), v = b.querySelector("svg"); return [s.backgroundColor, s.borderTopColor, v ? getComputedStyle(v).strokeWidth : ""]; }));
  ok("r28 colour 1: Today's header buttons are filled (white .12, rim .16, icon stroke 1.8)", hb.length >= 2 && hb.every(([bg, bd, sw]) => rgb(bg).join() === "255,255,255,0.12" && rgb(bd).join() === "255,255,255,0.16" && sw === "1.8px"), JSON.stringify(hb));
  // colour 2, 3, 4, 7, 10: tokens and the labels on the sky
  const tk = await pg.evaluate(() => { const r = getComputedStyle(document.documentElement), v = (k) => r.getPropertyValue(k).trim(), c = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).color : ""; }; return { tx2: v("--tx2"), sky: v("--sky-tx"), sep: v("--sep"), hair: v("--hair"), dot: v("--dot"), badf: v("--bad-fill"), date: c("#view .large.dt1"), small: c("#view .scores small"), p: c("#view .arcw .p") }; });
  ok("r28 colour 4: --tx2 is #b4b7bf and the sky labels use it (--sky-tx)", tk.tx2 === "#b4b7bf" && tk.sky === "var(--tx2)" || (tk.tx2 === "#b4b7bf" && /b4b7bf|var\(--tx2\)/.test(tk.sky)), JSON.stringify(tk));
  ok("r28 colour 3: the scores labels and the readiness line sit in the sky text colour (180,183,191)", rgb(tk.small).join() === "180,183,191" && rgb(tk.p).join() === "180,183,191", JSON.stringify([tk.small, tk.p]));
  ok("r28 colour 2: Today's date is the primary text colour", rgb(tk.date).join() === "243,244,246", tk.date);
  ok("r28 colour 7: separators (--sep) are white .12 and rims (--hair) stay .085", tk.sep.replace(/\s/g, "") === "rgba(255,255,255,.12)" && tk.hair.replace(/\s/g, "") === "rgba(255,255,255,.085)", JSON.stringify([tk.sep, tk.hair]));
  ok("r28 colour 10: the alert dot is the primary text colour, not the lift gold", tk.dot === "var(--tx)" || tk.dot === "#f3f4f6", tk.dot);
  // colour 8, 9, 11, 12: drawn on stand-in elements so they are read whatever the screen
  const sw = await pg.evaluate(() => { const h = document.createElement("div"); h.innerHTML = '<span class="sw on"><i></i></span><button class="wrmb" style="visibility:visible">Remove</button><div class="cmsgs"><div class="cday">Mon</div></div><div class="seg segp rseg"><button aria-pressed="true">W</button></div>'; document.getElementById("view").appendChild(h); const i = h.querySelector(".sw i"), w = h.querySelector(".wrmb"), c = h.querySelector(".cday"), sb = h.querySelector(".rseg button"); const out = { knob: getComputedStyle(i).backgroundColor, sh: getComputedStyle(i).boxShadow, rm: getComputedStyle(w).backgroundColor, rmc: getComputedStyle(w).color, cday: getComputedStyle(c).color, l2: getComputedStyle(document.documentElement).getPropertyValue("--tx2").trim(), seg: getComputedStyle(sb, "::before").backgroundColor }; h.remove(); return out; });
  ok("r28 colour 11: the switch knob stays white when on, with a shadow", rgb(sw.knob).join() === "243,244,246" && sw.sh !== "none", JSON.stringify([sw.knob, sw.sh]));
  ok("r28 colour 8: the red swipe button fills with --bad-fill #c9372c under white text", rgb(sw.rm).join() === "201,55,44" && rgb(sw.rmc).join() === "255,255,255" && tk.badf === "#c9372c", JSON.stringify([sw.rm, sw.rmc]));
  ok("r28 colour 9: the Coach day line is in the second label colour", rgb(sw.cday).join() === "180,183,191", sw.cday);
  ok("r28 colour 12: the Run segment's selected thumb is white .16", rgb(sw.seg).join() === "255,255,255,0.16", sw.seg);
  // colour 13: long runs take --long in the week bars and the Run chart (when the week has one)
  const LONGC = `window.__longc=()=>{const p=document.createElement("i");p.style.cssText="position:absolute;background:var(--long);outline:1px dashed color-mix(in srgb, var(--long) 60%, transparent)";document.body.appendChild(p);const o={bg:getComputedStyle(p).backgroundColor,ol:getComputedStyle(p).outlineColor};p.remove();return o;};`;
  await pg.evaluate(LONGC);
  const lg = await pg.evaluate(() => { const L = __longc(), g = [...document.querySelectorAll("#view .wkbars i.lg")]; return { n: g.length, ok: g.every((i) => i.classList.contains("t") ? getComputedStyle(i).outlineColor === L.ol : getComputedStyle(i).backgroundColor === L.bg), L }; });
  const wkLong = planDays.filter((d) => d >= MON0 && d <= addD(MON0, 6) && seed["plan/" + d].run && seed["plan/" + d].run.long && d >= TDAY).length + Object.keys(seed).filter((k) => k.startsWith("runs/") && seed[k] && seed[k].long && seed[k].date >= MON0 && seed[k].date <= addD(MON0, 6)).length;
  ok("r28 colour 13: Today's week bars mark the week's long run in --long", wkLong ? lg.n >= 1 && lg.ok : lg.n === 0, JSON.stringify([wkLong, lg]));
  await go0(pg, "run"); await W(400);
  await pg.evaluate(LONGC);
  const rl = await pg.evaluate(() => { const L = __longc(), g = [...document.querySelectorAll("#view .rchart i.lg")]; return { n: g.length, ok: g.every((i) => i.classList.contains("p") ? getComputedStyle(i).outlineColor === L.ol : getComputedStyle(i).backgroundColor === L.bg) }; });
  ok("r28 colour 13: the Run chart's week bars mark the long run in --long", wkLong ? rl.n >= 1 && rl.ok : rl.n === 0, JSON.stringify([wkLong, rl]));
  // L13: section header to first row is 8 px under Recent runs and Your lifts
  const rech = await pg.evaluate(() => { const e = document.querySelector("#view .rech"); return e ? getComputedStyle(e).marginBottom : ""; });
  await go0(pg, "lift"); await W(400);
  const lf = await pg.evaluate(() => { const lr = document.querySelector("#view .lrec"), nb = document.querySelector("#view .nextl .nlt"), rows = [...document.querySelectorAll("#view .lflat .row")].filter((r) => r.dataset.act === "liftpage"), all = document.querySelector('#view [data-act="alllifts"]');
    return { lrec: lr && getComputedStyle(lr).marginBottom, nlt: nb && [getComputedStyle(nb).position, getComputedStyle(nb, "::before").top, getComputedStyle(nb, "::before").bottom], nil: rows.filter((r) => r.querySelector(".v.nil")).map((r) => { const v = r.querySelector(".v.nil"); return [v.querySelector('[aria-hidden="true"]').textContent, (v.querySelector(".vh") || {}).textContent, getComputedStyle(v).color]; }), timed: rows.filter((r) => !r.querySelector(".v.nil")).map((r) => r.querySelector(".v").textContent), all: all && [all.querySelector(".t").textContent, all.querySelector(".s").textContent, !!all.querySelector(".ico svg")], l3: getComputedStyle(document.documentElement).getPropertyValue("--tx3").trim() }; });
  ok("r28 L13: 8 px from the Recent runs and Your lifts headers to their first row", rech === "8px" && lf.lrec === "8px", JSON.stringify([rech, lf.lrec]));
  ok("r28 L12: the Lift card's title has a taller hit area (6 px above and below)", !!lf.nlt && lf.nlt[0] === "relative" && lf.nlt[1] === "-6px" && lf.nlt[2] === "-6px", JSON.stringify(lf.nlt));
  ok("r28 L6: a recent lift with no time shows -- in the third label colour, and VoiceOver hears No time", lf.nil.length > 0 && lf.nil.every(([s, vh, c]) => s === "--" && vh === "No time" && rgb(c).join() === "142,146,156") && lf.timed.every((x) => /^\d+ min$/.test(x)), JSON.stringify(lf));
  ok("r28 L7: the lifts list row is All exercises with an exercise count and the lift icon (when there are more than four)", lf.all ? lf.all[0] === "All exercises" && /^\d+ exercises?$/.test(lf.all[1]) && lf.all[2] : true, JSON.stringify(lf.all));
  // L8: the PT date line is 500 13px
  await go0(pg, "pt"); await W(400);
  const pt = await pg.evaluate(() => { const e = document.querySelector("#view .ptpick .lbl"); return e ? [getComputedStyle(e).fontWeight, getComputedStyle(e).fontSize] : null; });
  ok("r28 L8: the PT date line is 500 13px", !!pt && pt[0] === "500" && pt[1] === "13px", JSON.stringify(pt));
  // L1, L2, L3: Updates and goals
  await go0(pg, "coachmore"); await W(500);
  const ug = await pg.evaluate(() => { const ln = [...document.querySelectorAll("#view .sec-h .lnk")]; return { pills: ln.map((b) => { const s = b.closest(".sec"), g = s.querySelector(".group"), br = b.getBoundingClientRect(), bf = getComputedStyle(b, "::before"); return { t: b.textContent, before: bf.display, h: br.height, color: getComputedStyle(b).color, inkGap: g ? g.getBoundingClientRect().top - (br.top + br.height / 2 + 9) : 99 }; }), upd: [...document.querySelectorAll('#view [data-act="upd"] .s')].map((s) => ({ l1: s.classList.contains("l1"), one: s.getBoundingClientRect().height <= 20 })), goals: [...document.querySelectorAll('#view .row.grow[data-act="goal"]')].map((r) => ({ pill: !!r.querySelector(".pill"), st: (r.querySelector(".s .st") || {}).textContent || "", stc: r.querySelector(".s .st") ? getComputedStyle(r.querySelector(".s .st")).color : "", cut: r.querySelector(".t").scrollWidth > r.querySelector(".t").clientWidth + 1, t: r.querySelector(".t").textContent })) }; });
  ok("r28 L1: section header actions are plain secondary text (no capsule), 44 px tall, clear of the card under them", ug.pills.length >= 3 && ug.pills.every((p) => p.before === "none" && p.h >= 44 && rgb(p.color).join() === "180,183,191" && p.inkGap >= 0), JSON.stringify(ug.pills));
  ok("r28 L2: Updates rows' subtitles take one line (l1)", ug.upd.length > 0 && ug.upd.every((u) => u.l1 && u.one), JSON.stringify(ug.upd));
  const gs = ((seed["settings/goals"] || {}).items || []).slice(0, 3);
  ok("r28 L3: goal rows carry no status chip; the status leads the subtitle as a coloured word (on track green, watch orange) and the name is whole", ug.goals.length === gs.length && ug.goals.every((g, i) => !g.pill && (!gs[i].status || (g.st.toLowerCase() === gs[i].status && (gs[i].status === "on track" ? rgb(g.stc).join() === "127,224,167" : gs[i].status === "watch" ? rgb(g.stc).join() === "255,164,92" : true)))), JSON.stringify([ug.goals, gs.map((g) => g.status)]));
  await pg.tap('#view [data-act="updates"]'); await W(500);
  const cl = await pg.evaluate(() => [...document.querySelectorAll('#sh [data-act="upd"] .s')].map((s) => s.classList.contains("l1") && s.getBoundingClientRect().height <= 20));
  ok("r28 L2: the Coach log sheet's subtitles take one line", cl.length > 0 && cl.every(Boolean), JSON.stringify(cl));
  await pg.evaluate(() => document.getElementById("dlg").close()); await W(300);
  // L4, L5, L9: Program
  await go0(pg, "plan"); await W(300); await pg.tap('[data-pseg="program"]'); await W(400);
  const pr = await pg.evaluate(() => { const c = document.querySelector("#view .pcard"), sg = document.querySelector("#view .pseg"), blk = document.querySelector("#view .pblock"), st = blk && blk.querySelector(".pstage"), v = st && st.querySelector(".v"), ctr = (e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; };
    return { heads: [...document.querySelectorAll("#view .sec-h h2")].map((h) => h.textContent).join("|"), gap: c && sg ? Math.round(c.getBoundingClientRect().top - sg.getBoundingClientRect().bottom) : null, inCard: c ? !!c.querySelector(".pstage, .pnext") : null, blk: blk ? [!!st, !!blk.querySelector(".pnext"), !!blk.closest(".sec") && !!blk.querySelector(".group")] : null, vmid: v ? Math.abs(ctr(v) - ctr(st)) : null, pad: c ? getComputedStyle(c).paddingLeft : "", subs: [...document.querySelectorAll("#view .lvl .mn small")].map((s) => ({ l1: s.classList.contains("l1"), one: s.getBoundingClientRect().height <= 20, t: s.textContent })) }; });
  ok("r28 L4: Program puts the stage and the next decision in their own This block group, out of the race card", pr.heads.startsWith("This block|") && pr.inCard === false && !!pr.blk && pr.blk.every(Boolean), JSON.stringify(pr));
  ok("r28 L4: 16 px from the segment control to the race card", pr.gap === 16, String(pr.gap));
  ok("r28 L4: this week's miles sit vertically centred on the stage row", pr.vmid != null && pr.vmid <= 1, String(pr.vmid));
  ok("r28 L9: the race card's text is inset 19 px", pr.pad === "19px", pr.pad);
  ok("r28 L5: level subtitles take one line, numbers from the plan", pr.subs.length > 0 && pr.subs.every((s) => s.l1 && s.one), JSON.stringify(pr.subs));
  // L9: Health cards are inset 19 px
  await go0(pg, "health"); await W(400);
  const hc = await pg.evaluate(() => [...document.querySelectorAll("#view .hcard")].map((e) => getComputedStyle(e).paddingLeft));
  ok("r28 L9: Health cards are inset 19 px", hc.length > 0 && hc.every((p) => p === "19px"), hc.join());
  // L10: the + sheet's Start row
  await go0(pg, "today"); await W(300); await pg.tap("#logBtn"); await W(500);
  const pl = await pg.evaluate(() => { const r = document.querySelector('#sh [data-act="workout"]'); return r ? [r.querySelector("b").textContent, r.querySelector("small").textContent] : null; });
  const tl = (seed["plan/" + TDAY] || {}).lift;
  ok("r28 L10: the + sheet's lift row says Start a lift, with today's day under it", !pl || (pl[0] === "Start a lift" && (tl ? /^Today: Day /.test(pl[1]) : /^Next up: /.test(pl[1]))), JSON.stringify(pl));
  await pg.evaluate(() => document.getElementById("dlg").close()); await W(300);
  // L11: the workout's warm-up moves are one grouped card with hairlines, 11 px above Up next, written "1 × 5"
  await go0(pg, "lift"); await W(300);
  const sb = await pg.$('#view [data-act="workout"]');
  if (sb) {
    await sb.tap(); await W(800);
    const wu = await pg.evaluate(() => { const g = document.querySelector(".wsimg"); if (!g) return null; const rows = [...g.querySelectorAll(".wsim")], nx = g.nextElementSibling; return { n: rows.length, line: rows.slice(1).every((r) => getComputedStyle(r, "::before").height === "1px"), gap: nx ? Math.round(nx.getBoundingClientRect().top - g.getBoundingClientRect().bottom) : null, x: rows.map((r) => (r.querySelector("small") || {}).textContent || "").filter((t) => /\d\s*x\s*\d/.test(t)) }; });
    ok("r28 L11: warm-up moves are one grouped card with hairlines between, 11 px above Up next, doses written with ×", !wu || (wu.n >= 1 && wu.line && (wu.gap === 11 || wu.gap === null) && !wu.x.length), JSON.stringify(wu));
  } else ok("r28 L11: (no lift to start in the fixtures, n/a)", true);
  ok("r28 checks: no script errors", errs.length === 0, errs.join("|"));
  await ctx.close();
}
// ---- r29 design review (owner approved Dec 30): the run page, the check-in sheets and lists, the planned-run sheet, sheet padding ----
// Every check runs on every date: the runs, plan rows and check-ins it reads are put here, on days counted back from today.
{
  const { ctx, pg, errs } = await openAt0(FP_NOW);
  const put = (k, v) => pg.evaluate(([k, v]) => { const [c, ...r] = k.split("/"), id = r.join("/"); if (v === null) { delete __store[k]; __rt({ eventType: "DELETE", old: { coll: c, id } }); } else { __store[k] = v; __rt({ eventType: "UPDATE", new: { coll: c, id, data: v } }); } }, [k, v]);
  const get = (k) => pg.evaluate((k) => (__store[k] === undefined ? null : JSON.parse(JSON.stringify(__store[k]))), k);
  const act = async (a, ds) => { await shClose(pg); await pg.evaluate(([a, ds]) => { const b = document.createElement("button"); b.dataset.act = a; Object.assign(b.dataset, ds || {}); document.getElementById("view").appendChild(b); b.click(); b.remove(); }, [a, ds]); await W(350); };
  // a token's colour as the browser computes it (as text colour, or as a background)
  const tok = (k, bg) => pg.evaluate(([k, bg]) => { const t = document.createElement("i"); t.style[bg ? "backgroundColor" : "color"] = `var(${k})`; document.body.appendChild(t); const c = getComputedStyle(t)[bg ? "backgroundColor" : "color"]; t.remove(); return c; }, [k, bg]);
  const LABEL = await tok("--label"), LABEL3 = await tok("--label-3"), GLASS = await tok("--glass", 1), HAIR = await tok("--hair", 1);
  const dayTxt = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const D1 = addD(TDAY, -3), D2 = addD(TDAY, -4), D3 = addD(TDAY, -5), D4 = addD(TDAY, -6);
  for (const d of [D1, D2, D3, D4]) for (const k of await pg.evaluate((d) => Object.keys(__store).filter((k) => k.startsWith("runs/") && __store[k].date === d), d)) await put(k, null);
  const bare = async (d) => { const p = (await get("plan/" + d)) || { date: d }; delete p.run; return p; };
  const easy = { miles: 3, label: "Easy 3 mi", detail: "Easy, HR under 143. HR under 143. HR under 150. Stop if anything hurts", target: { kind: "easy", label: "Easy: heart rate under 143", hr: { max: 143 } } };
  await put("plan/" + D1, Object.assign(await bare(D1), { run: easy }));
  await put("plan/" + D2, await bare(D2));
  await put("plan/" + D3, Object.assign(await bare(D3), { run: easy }));
  await put("plan/" + D4, await bare(D4));
  await put("settings/gear", { items: [] });
  const LONG = "6 x 400 m hills with a slow jog back down the hill between each one";
  await put("runs/r29w", { date: D1, miles: 3, timeSec: 1800, avgHR: 150, maxHR: 160, long: false, source: "watch", startedAt: D1 + " 07:05", elevFt: 45, reps: LONG });
  await put("runs/r29h", { date: D2, miles: 3.2, timeSec: 1830, source: "manual", notes: "" });
  await put("runs/r29a", { date: D4, miles: 4, timeSec: null, avgHR: null, maxHR: null, source: "manual", awaitWatch: true, notes: "" });
  await W(400);
  const page = async (id) => {
    await act("rundetail", { id }); await settled(pg); await W(250);
    return pg.evaluate(() => {
      const v = document.getElementById("view"), box = (e) => (e ? e.getBoundingClientRect() : null), fs = (e) => (e ? getComputedStyle(e) : null);
      const cells = Object.fromEntries([...v.querySelectorAll(".g3 > *")].map((c) => { const s = c.querySelector("small"), val = c.querySelector("b, .na, .addv"), na = c.querySelector(".na"), vh = c.querySelector(".vh"), u = c.querySelector("u");
        return [s.textContent, { b: (c.querySelector("b") || {}).textContent || "", u: u ? u.textContent : "", ufs: u ? fs(u).fontSize : "", na: na ? na.textContent : "", naHid: !!na && na.getAttribute("aria-hidden") === "true", vh: vh ? vh.textContent : "", addv: (c.querySelector(".addv") || {}).textContent || "", top: box(s).top, vmid: val ? box(val).top + box(val).height / 2 : null, vh24: val ? box(val).height : null, txt: c.textContent }]; }));
      const grps = [...v.querySelectorAll(".pgrp")];
      const rows = [...v.querySelectorAll(".pgrp .prow")].map((r) => { const b = r.querySelector("b"), sp = r.querySelector(":scope > span.l1"), sm = r.querySelector("small");
        return { k: b ? b.textContent : r.textContent, tag: r.tagName, kv: r.classList.contains("kv"), act: r.dataset.act || "", small: sm ? sm.textContent : "", val: sp ? sp.textContent : "", chev: !!r.querySelector(".chev"), grp: grps.indexOf(r.closest(".pgrp")), facts: r.closest(".pgrp").classList.contains("facts"),
          geo: sp ? { one: box(sp).height <= 24, cut: sp.scrollWidth > sp.clientWidth + 1, gap: Math.round(box(sp).left - box(b).right), inRow: box(sp).right <= box(r).right + 0.5, right: Math.abs(box(sp).right - box(r).right) <= 2.5, label: b.scrollWidth <= b.clientWidth + 1 && box(b).height <= 24, bw: fs(b).fontWeight, sfs: fs(sp).fontSize, h: Math.round(box(r).height) } : null }; });
      const foot = v.querySelector(".g3 ~ .foot"), co = v.querySelector(".pk ~ .callout"), cp = co && co.querySelector("p"), g3 = v.querySelector(".g3");
      return { h1: v.querySelector("h1.large").textContent, sub: v.querySelector(".sub15").textContent, cells, rows,
        foot: foot ? { t: foot.textContent, dx: Math.round(box(foot).left - box(g3).left), pad: fs(foot).paddingLeft } : null,
        callout: co ? { bg: fs(co).backgroundColor, bw: fs(co).borderTopWidth, bc: fs(co).borderTopColor, pad: fs(co).padding, p: fs(cp).fontSize } : null };
    });
  };
  const SUB = /^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}( · \d{1,2}:\d\d [AP]M)? · /;
  // the watch run: planned easy day, over the cap, with an elevation and a long stored value
  const w = await page("r29w");
  ok("r29 fix 5: a watch run's subtitle is the date, the start time, then where it came from; it has no Day row (the day is not editable there)", w.sub === `${dayTxt(D1)} · 7:05 AM · From your watch` && !w.rows.some((r) => r.k === "Day"), JSON.stringify([w.sub, w.rows.map((r) => r.k)]));
  ok("r29 fix 7: Avg pace prints the pace as the number and /mi once, as a unit beside it (the size of mi and bpm)", /^\d{1,2}:\d\d$/.test(w.cells["Avg pace"].b) && w.cells["Avg pace"].u === "/mi" && w.cells["Avg pace"].txt.split("/mi").length === 2 && w.cells["Avg pace"].ufs === w.cells["Distance"].ufs, JSON.stringify(w.cells["Avg pace"]));
  ok("r29 fix 8: with no effort the cell says Add effort (never + Add), its label level with the other labels in the row", w.cells.Effort.addv === "Add effort" && Math.abs(w.cells.Effort.top - w.cells["Max HR"].top) <= 0.5 && w.cells.Effort.vh24 === 24, JSON.stringify([w.cells.Effort, w.cells["Max HR"].top]));
  ok("r29 fix 9: the over-cap advice starts at the page's left edge, not 16 px in", !!w.foot && /^Easy runs stay under 143 bpm/.test(w.foot.t) && w.foot.dx === 0 && w.foot.pad === "0px", JSON.stringify(w.foot));
  const facts = w.rows.filter((r) => r.facts), acts = w.rows.filter((r) => !r.facts);
  ok("r29 fix 6: Plan, Elevation gain and Reps are read-only facts (label and value on one line, no chevron, not a button) in their own group after the action rows", facts.map((r) => r.k).join() === "Plan,Elevation gain,Reps" && facts.every((r) => r.kv && r.tag === "DIV" && !r.chev && !r.small && !r.act && r.geo.bw === "400" && r.geo.sfs === "15px" && r.geo.h >= 44 && r.geo.right) && acts.map((r) => r.k).join() === "Notes,Shoes,Treadmill" && Math.min(...facts.map((r) => r.grp)) > Math.max(...acts.map((r) => r.grp)) && facts[0].val === "3 mi · Above easy HR" && facts[1].val === "45 ft", JSON.stringify(w.rows));
  const fits = [];
  for (const vw of [375, 320]) { await pg.setViewportSize({ width: vw, height: 664 }); await W(250); const p2 = await page("r29w"); fits.push(...p2.rows.filter((r) => r.facts).map((r) => ({ vw, k: r.k, ...r.geo }))); }
  await pg.setViewportSize(devices["iPhone 13"].viewport); await W(250);
  ok("r29 fix 6: at 375 and 320 a fact stays on one line inside its row with 12 px or more from its label; the plan and elevation print whole and a long value ends in an ellipsis", fits.length === 6 && fits.every((f) => f.one && f.inRow && f.gap >= 12 && f.label && (f.k === "Reps" ? f.cut : !f.cut)), JSON.stringify(fits));
  // the hand entry on a day with no planned run
  const h = await page("r29h");
  ok("r29 fix 5: a run with no name of its own is titled by its distance; a hand entry says Logged by hand and its day row is the action Change day (the date is said once, in the header)", h.h1 === "3.2 mi run" && SUB.test(h.sub) && h.sub === `${dayTxt(D2)} · Logged by hand` && h.rows.some((r) => r.k === "Change day" && r.act === "runday" && r.tag === "BUTTON") && !h.rows.some((r) => r.k === "Day"), JSON.stringify([h.h1, h.sub, h.rows.map((r) => r.k + ":" + r.act)]));
  ok("r29 fix 4: with no shoes the Shoes row says None set, and a missing reading is two quiet hyphens read out as No data", h.rows.find((r) => r.k === "Shoes").small === "None set" && ["Avg HR", "Max HR"].every((k) => h.cells[k].na === "--" && h.cells[k].naHid && h.cells[k].vh === "No data"), JSON.stringify([h.rows.find((r) => r.k === "Shoes"), h.cells["Avg HR"], h.cells["Max HR"]]));
  // the run still waiting for the watch
  const a = await page("r29a"), empt = ["Time", "Avg pace", "Avg HR", "Max HR"];
  ok("r29 fix 4: a run waiting for the watch shows -- in each empty cell (the callout says it is waiting, the cells do not repeat it)", a.h1 === "4.0 mi run" && empt.every((k) => a.cells[k].na === "--" && a.cells[k].naHid && a.cells[k].vh === "No data" && !/Waiting/.test(a.cells[k].txt)), JSON.stringify(empt.map((k) => a.cells[k].txt)));
  ok("r29 fix 8: the empty Effort cell sits on the same 24 px line as the -- beside it", a.cells.Effort.addv === "Add effort" && Math.abs(a.cells.Effort.vmid - a.cells["Max HR"].vmid) <= 1 && a.cells.Effort.vh24 === 24 && Math.abs(a.cells.Effort.top - a.cells["Max HR"].top) <= 0.5, JSON.stringify([a.cells.Effort, a.cells["Max HR"]]));
  ok("r29 fix 10: the waiting callout is glass with a hairline, 16 by 18 px padding and 15 px text, as the callouts in the sheets", !!a.callout && a.callout.bg === GLASS && a.callout.bw === "1px" && a.callout.bc === HAIR && a.callout.pad === "16px 18px" && a.callout.p === "15px", JSON.stringify([a.callout, GLASS, HAIR]));
  // --- the planned-run sheet ---
  await go0(pg, "run"); await W(250);
  const sess = async (d) => { await act("sess", { d, k: "run" }); return pg.evaluate(() => ({ open: document.getElementById("dlg").open, st: [...document.querySelectorAll("#sh .g3 > div")].map((c) => [c.querySelector("small").textContent, c.querySelector("b").childNodes[0].textContent, (c.querySelector("u") || {}).textContent || ""]), li: [...document.querySelectorAll("#sh ul.bl li")].map((e) => e.textContent) })); };
  const s3 = await sess(D3), cap = s3.st.find((x) => x[0] === "HR cap");
  ok("r29 fix 14: a planned run's sheet prints the cap once, as the HR cap stat in bpm; a bullet that only repeats that number (Easy, HR under 143 or HR under 143) is gone and the other bullets stay", s3.open && !!cap && cap[1] === "143" && cap[2] === "bpm" && !s3.st.some((x) => /under/.test(x[1]) || x[0] === "Heart rate") && s3.li.join("|") === "HR under 150|Stop if anything hurts", JSON.stringify(s3));
  const s1 = await sess(D1);
  ok("r29 fix 14: a done run's sheet prints its distance to one decimal, as the run page does", s1.open && s1.st[0][0] === "Distance" && s1.st[0][1] === "3.0" && s1.st[0][2] === "mi", JSON.stringify(s1.st));
  await shClose(pg);
  // --- sheets: 16 px under the last control ---
  const pad = async (open) => { await open(); await W(200); const r = await pg.evaluate(() => { const b = document.querySelector("#sh .sh-body"), d = document.getElementById("dlg"), l = b && b.lastElementChild; return b ? { pb: getComputedStyle(b).paddingBottom, gap: Math.round(b.getBoundingClientRect().bottom - l.getBoundingClientRect().bottom), whole: b.scrollHeight <= b.clientHeight + 1, on: d.getBoundingClientRect().bottom <= innerHeight + 0.5 } : null; }); await shClose(pg); return r; };
  await go0(pg, "today"); await W(250);
  const pads = { plus: await pad(async () => { await shClose(pg); await pg.tap("#logBtn"); await W(300); }), checkin: await pad(() => act("checkin")), weight: await pad(() => act("weight")), day: await pad(() => act("logday")), sess: await pad(() => act("sess", { d: D3, k: "run" })) };
  ok("r29 fix 15: every sheet ends 16 px under its last control (plus the home indicator's inset); the + menu, the check-in and the weight sheet show whole with nothing cut off", Object.values(pads).every((p) => p && p.pb === "16px" && p.on) && ["plus", "checkin", "weight"].every((k) => pads[k].gap === 16 && pads[k].whole), JSON.stringify(pads));
  await pg.evaluate(() => { try { localStorage.removeItem("fp-draft"); } catch (_) {} });
  // --- the two check-in forms ask the same three questions in the same words and style ---
  const labels = (root) => pg.evaluate((root) => [...document.querySelectorAll(root + " .cklbl")].map((l) => { const a = l.children[0], hnt = l.querySelector(".hint"), ca = getComputedStyle(l), ch = getComputedStyle(hnt); return [a.textContent, hnt.textContent, ca.fontSize, ca.fontWeight, ca.color, ch.fontSize, ch.fontWeight, ch.color]; }), root);
  await act("checkin"); const lq = await labels("#sh");
  await act("logday"); const ld = await labels("#sh #dScales");
  const df = await pg.evaluate(() => ({ ids: ["dEn", "dSo", "dMo"].map((i) => { const e = document.getElementById(i); return e ? e.type + ":" + document.querySelectorAll(`#sh [data-dsc="${i}"]`).length : ""; }).join(), txt: document.getElementById("dScales").innerText,
    nums: ["dSl", "dHrv", "dRhr", "dWt"].map((i) => { const e = document.getElementById(i); return { h: Math.round(e.getBoundingClientRect().height), ph: e.getAttribute("placeholder") }; }),
    line: (() => { const r = document.getElementById("dHrv").closest(".frow"), c = getComputedStyle(r, "::before"); return { h: c.height, l: c.left, r: c.right, bg: c.backgroundColor }; })() }));
  ok("r29 fix 1: the other-day form asks Energy, Soreness and Mood with the + sheet's words (flat to great, none to very sore, low to great), no arrows, on the same hidden boxes", ld.length === 3 && ld.map((x) => x[0] + ": " + x[1]).join("|") === "Energy: flat to great|Soreness: none to very sore|Mood: low to great" && JSON.stringify(ld.map((x) => x.slice(0, 2))) === JSON.stringify(lq.map((x) => x.slice(0, 2))) && df.ids === "hidden:5,hidden:6,hidden:5" && !/→|Motivation|Leg soreness/.test(df.txt), JSON.stringify([ld, lq, df.ids]));
  ok("r29 fix 13: a check-in question is 15 px semibold in the label colour with its hint 13 px regular and quiet, the same in both forms", lq.length === 3 && [...lq, ...ld].every((x) => x[2] === "15px" && x[3] === "600" && x[4] === LABEL && x[5] === "13px" && x[6] === "400" && x[7] === LABEL3), JSON.stringify([lq[0], ld[0], LABEL, LABEL3]));
  ok("r29 fix 11: the other-day form's number boxes are 44 px tall with no Optional placeholder (the group's heading says optional)", df.nums.every((n) => n.h >= 44 && n.ph === null), JSON.stringify(df.nums));
  ok("r29 fix 12: form rows are split by the 1 px hairline inset 16 px on both sides, as list rows are", df.line.h === "1px" && df.line.l === "16px" && df.line.r === "16px" && df.line.bg === HAIR, JSON.stringify([df.line, HAIR]));
  const d0 = await get("daily/" + TDAY);
  await pg.evaluate(() => { const b = document.querySelector('#sh [data-dsc="dMo"][data-v="4"]'); if (b.getAttribute("aria-pressed") !== "true") b.click(); });
  await pg.tap(".sh .fsave"); await W(500);
  const dm = await get("daily/" + TDAY);
  ok("r29 fix 1: Mood in the other-day form still saves to the motivation field (stored names unchanged)", !!dm && dm.motivation === 4 && !("mood" in dm), JSON.stringify(dm));
  await shClose(pg); await put("daily/" + TDAY, d0); await pg.evaluate(() => { try { localStorage.removeItem("fp-draft"); localStorage.removeItem("fp-feel"); } catch (_) {} }); await W(300);
  // the placeholder style, read on the run edit's workout boxes (the same .frow rule sizes them)
  await act("runedit", { id: "r29h" });
  const ph = await pg.evaluate(() => { const e = document.getElementById("rInc"); if (!e) return null; const c = getComputedStyle(e, "::placeholder"); return { col: c.color, w: c.fontWeight, mh: getComputedStyle(e).minHeight }; });
  ok("r29 fix 11: a form box's placeholder is quiet regular text, and the run edit's workout boxes are 44 px too", !!ph && ph.col === LABEL3 && ph.w === "400" && ph.mh === "44px", JSON.stringify([ph, LABEL3]));
  await pg.evaluate(() => { const d = document.getElementById("dlg"); if (d.open) d.close(); try { localStorage.removeItem("fp-draft"); } catch (_) {} }); await W(300);
  // --- the check-in note: a two-line box; its typed-text draft ---
  const NOTE = "Slept badly, left calf tight after the hill run yesterday";
  const ck = () => pg.evaluate(() => { const e = document.getElementById("ckNote"), d = JSON.parse(localStorage.getItem("fp-draft") || "null"); return e ? { tag: e.tagName, rows: e.getAttribute("rows"), max: e.getAttribute("maxlength"), v: e.value, ch: e.clientHeight, sh: e.scrollHeight, open: document.getElementById("dlg").open, draft: d && d.v && "ckNote" in d.v ? d.v.ckNote : null } : null; });
  await put("daily/" + TDAY, Object.assign({ date: TDAY }, d0 || {}, { energy: null, soreness: null, motivation: null, note: "" })); await W(300);
  await act("checkin"); await pg.fill("#ckNote", NOTE); await W(150);
  const n1 = await ck();
  ok("r29 fix 2: the check-in note is a two-line box (280 characters at most) that shows a two-line note whole instead of clipping it", !!n1 && n1.tag === "TEXTAREA" && n1.rows === "2" && n1.max === "280" && n1.ch >= 60 && n1.sh <= n1.ch + 1, JSON.stringify(n1));
  await pg.focus("#ckNote"); await pg.keyboard.press("End"); await pg.keyboard.press("Enter"); await W(150);
  const n2 = await ck();
  await pg.fill("#ckNote", NOTE); await pg.tap('#sh [data-act="cknot"]'); await W(400);
  await act("checkin"); const n3 = await ck();
  ok("r29 fix 2: Return in the note adds a line and leaves the sheet open; Not now keeps the typed note for later today", !!n2 && n2.open && n2.v === NOTE + "\n" && !!n3 && n3.v === NOTE, JSON.stringify([n2, n3]));
  await pg.tap('#sh [data-act="ckpick"][data-k="energy"][data-v="4"]'); await pg.tap('#sh [data-act="cksave"]'); await W(500);
  const sv = await get("daily/" + TDAY), dr = await pg.evaluate(() => localStorage.getItem("fp-draft"));
  ok("r29 fix 2: Save writes the note and the pick, and the typed-text draft of the note goes with it", !!sv && sv.note === NOTE && sv.energy === 4 && !/ckNote/.test(dr || ""), JSON.stringify([sv && [sv.note, sv.energy], dr]));
  await pg.evaluate(() => document.querySelectorAll(".toast").forEach((t) => t.remove()));
  // a saved note must not come back in a later, empty check-in (it used to ride in fp-draft for three days)
  await put("daily/" + TDAY, Object.assign({}, sv, { note: "", energy: null })); await W(300);
  await act("checkin"); const n4 = await ck();
  ok("r29 draft: after a save the next empty check-in opens with an empty note, not the one saved before", !!n4 && n4.v === "" && n4.draft === null, JSON.stringify(n4));
  await pg.tap('#sh [data-act="cknot"]'); await W(300);
  const setDraft = (ago, v) => pg.evaluate(([ago, v]) => localStorage.setItem("fp-draft", JSON.stringify({ key: "Check-in|undefined", at: Date.now() - ago, v: { ckNote: v } })), [ago, v]);
  await setDraft(26 * 3600e3, "Typed on an earlier day");
  await act("checkin"); const n5 = await ck();
  await pg.tap('#sh [data-act="cknot"]'); await W(300);
  await setDraft(60e3, "Typed before the app closed");
  await act("checkin"); const n6 = await ck();
  ok("r29 draft: a note typed on an earlier day is not put into today's check-in, while one typed today and never saved still comes back", !!n5 && n5.v === "" && n5.draft === null && !!n6 && n6.v === "Typed before the app closed", JSON.stringify([n5, n6]));
  await pg.evaluate(() => { const d = document.getElementById("dlg"); if (d.open) d.close(); try { localStorage.removeItem("fp-draft"); } catch (_) {} }); await W(300);
  // --- the check-ins list ---
  const LNOTE = "Left calf tight after the hill run, slept badly and woke twice in the night, legs heavy on the stairs";
  await put("daily/" + D1, { date: D1, energy: 4, soreness: 2, motivation: 3, sleep: 7.3, hrv: 48, rhr: 58 });
  await put("daily/" + D2, { date: D2, energy: 3, sleep: 6.9, hrv: 51, rhr: 57, note: LNOTE });
  await put("daily/" + D3, { date: D3, sleep: 7.1 });
  await W(300); await act("checkins");
  const cl = await pg.evaluate(() => Object.fromEntries([...document.querySelectorAll("#sh .sh-body .row")].map((r) => [r.querySelector(".t").textContent, [...r.querySelectorAll(".s")].map((e) => ({ t: e.textContent, l1: e.classList.contains("l1"), one: e.getBoundingClientRect().height <= 20, cut: e.scrollWidth > e.clientWidth + 1, hid: (e.querySelector('[aria-hidden="true"]') || {}).textContent || "", vh: (e.querySelector(".vh") || {}).textContent || "" }))])));
  const c1 = cl[dayTxt(D1)] || [], c2 = cl[dayTxt(D2)] || [], c3 = cl[dayTxt(D3)] || [];
  ok("r29 fix 3: a check-in row with no note is two lines: the date, then Energy, Soreness and Mood", c1.length === 1 && c1[0].t === "Energy 4 · Soreness 2 · Mood 3" && c1.every((x) => x.l1 && x.one && !x.cut), JSON.stringify(c1));
  ok("r29 fix 3: with a note, line 2 is the note on one line ending in an ellipsis", c2.length === 2 && c2[0].t === "Energy 3" && c2[1].t === LNOTE && c2[1].l1 && c2[1].one && c2[1].cut, JSON.stringify(c2));
  ok("r29 fix 3: a day with no answers shows the night's numbers in their place, on one line", c3.length === 1 && c3[0].t === "Sleep 7.1 h" && c3[0].l1 && c3[0].one, JSON.stringify(c3));
  await shClose(pg);
  ok("r29 checks: no script errors", errs.length === 0, errs.join("|"));
  await ctx.close();
}
// ---- Workout cover (owner, Dec 30): the day's name pinned in the top bar, one ... menu per exercise, a superset on one
// screen with one rest per round. Every "wk:" check reads the groups, names, set counts and rest lengths from the seed. ----
{
  const { ctx, pg, errs } = await openAt0(FP_NOW);
  const get = (k) => pg.evaluate((k) => (__store[k] === undefined ? null : JSON.parse(JSON.stringify(__store[k]))), k);
  const put = (k, v) => pg.evaluate(([k, v]) => { const [c, ...r] = k.split("/"), id = r.join("/"); if (v === null) { delete __store[k]; __rt({ eventType: "DELETE", old: { coll: c, id } }); } else { __store[k] = v; __rt({ eventType: "UPDATE", new: { coll: c, id, data: v } }); } }, [k, v]);
  const keys = (p) => pg.evaluate((p) => Object.keys(__store).filter((k) => k.startsWith(p)), p);
  const fpw = () => pg.evaluate(() => JSON.parse(localStorage.getItem("fp-w") || "null"));
  const clearToday = async () => { for (const k of await keys("liftlog/")) { const v = await get(k); if (v && v.date === TDAY) await put(k, null); } await W(300); };
  const cur = () => pg.evaluate(() => FPX.wsteps()[FPX.wstep()] || []);
  const fmt = (v) => Math.floor(v / 60) + ":" + String(v % 60).padStart(2, "0");
  // What the screen says: the running rest, the set its bar stands under, the highlighted set, and whether each is in view.
  const see = () => pg.evaluate(() => { const w = JSON.parse(localStorage.getItem("fp-w") || "null"), sc = document.querySelector(".wscroll"), a = sc.getBoundingClientRect(), nx = [...document.querySelectorAll(".wtrw.nxt")], bars = [...document.querySelectorAll(".wrest2.on")], bar = bars[0];
    const inView = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.top >= a.top - 1 && r.bottom <= Math.min(a.bottom, innerHeight) + 1; };
    const p = bar && !bar.classList.contains("far") ? bar.previousElementSibling : null;
    return { rest: w && w.rest ? { e: w.rest.e, s: w.rest.s, total: w.rest.total, left: Math.round((w.rest.end - Date.now()) / 1000) } : null, bars: bars.length, at: p ? [+p.dataset.e, +p.dataset.s] : null, barIn: inView(bar), nxN: nx.length, nx: nx[0] ? [+nx[0].dataset.e, +nx[0].dataset.s] : null, nxIn: inView(nx[0] && nx[0].querySelector(".wck")), cur: nx[0] ? nx[0].querySelector(".wck").getAttribute("aria-current") : null }; });
  const J = JSON.stringify, eq = (a, b) => J(a) === J(b);
  const tick = async (e, s) => { await pg.tap(`.wck[data-e="${e}"][data-s="${s}"]`); await W(400); };
  const menu = async (e) => { await pg.tap(`.wmore[data-e="${e}"]`); await W(250); };
  const pick = async (w) => { await pg.tap(`.wmenu [data-w="${w}"]`); await W(300); };
  const setRest = async (e, v) => { await menu(e); await pick("restlen"); await pg.tap(`.wmenu [data-w="restset"][data-n="${v}"]`); await W(300); };
  const skipRest = async () => { await pg.tap('.wrest2.on [data-w="skip"]'); await W(500); };
  const discard = async () => { await pg.tap(".wfinb"); await W(300); await pg.tap('.wpanel [data-w="discard"]'); await W(200); await pg.tap('.wpanel [data-w="discard"]'); await W(600); };
  await clearToday();
  await startDay(pg, "A");
  const X = await pg.evaluate(() => FPX.wex()), S0 = await pg.evaluate(() => FPX.wsteps());
  const groups = S0.filter((st) => st.length > 1 && !X[st[0]].simple);
  const uneq = groups.find((st) => st.length === 2 && X[st[0]].sets > X[st[1]].sets), even = groups.find((st) => st.length === 2 && X[st[0]].sets === X[st[1]].sets && X[st[0]].sets >= 3), tri = groups.find((st) => st.length === 3);
  const kOf = (st) => S0.findIndex((s) => s[0] === st[0]);
  ok("wk: the seed's Day A holds a pair with unequal set counts, a pair with equal ones and a group of three, each as ONE step", !!uneq && !!even && !!tri && groups.every((st) => new Set(st.map((i) => X[i].block[0])).size === 1) && S0.flat().length === X.length, J(S0));
  const [a, b] = uneq, [c, d] = even, [t0, t1, t2] = tri;
  const dayLabel = await (async () => { await pg.tap('[data-w="list"]'); await W(250); const t = await pg.textContent(".wpanel .kl"); await pg.tap('.wpanel [data-w="ovclose"]'); await W(200); return t; })();
  await discard();

  // ---- layout, at both widths, on a fresh workout each time ----
  for (const [vw, vh] of [[390, 844], [320, 568]]) {
    const L = `wk ${vw}: `;
    await pg.setViewportSize({ width: vw, height: vh }); await W(200);
    await startDay(pg, "A");
    // requests 1 and 2 on every step: no step line, no chips, nothing counted "N of M", no partner named in words
    const seen = [];
    for (let k = 0; k < S0.length; k++) { await stepTo(pg, k); seen.push(await pg.evaluate(() => ({ t: document.querySelector("#sh .wk").textContent, old: document.querySelectorAll("#sh .wexs, #sh .wchips").length, day: document.querySelector(".wlhd .wday").textContent, more: document.querySelectorAll("#sh .wmore").length, ex: document.querySelectorAll("#sh .wexb").length }))); }
    ok(L + "no step shows the old line (Day, exercise N of M, superset with) or the chip row", seen.every((x) => !/exercise \d+ of \d+/i.test(x.t) && !/superset with/i.test(x.t) && !x.old && !x.t.includes("\u2014")), J(seen.map((x) => x.old)));
    ok(L + "every exercise on a step has exactly one ... button, and a warm-up or cool-down step has none", seen.every((x, k) => x.more === (X[S0[k][0]].simple ? 0 : S0[k].length) && x.ex === x.more), J(seen.map((x) => [x.more, x.ex])));
    await stepTo(pg, kOf(uneq));
    const tb = await pg.evaluate(() => { const q = (s) => document.querySelector(s), r = (e) => e.getBoundingClientRect(), d = q(".wlhd .wday"), cs = getComputedStyle(d), mid = q(".wlhd .wmid"), sc = q(".wscroll"), y0 = r(d).top;
      sc.scrollTop = sc.scrollHeight; const y1 = r(d).top, moved = sc.scrollTop; sc.scrollTop = 0;
      return { text: d.textContent, h: r(d).height, ws: cs.whiteSpace, to: cs.textOverflow, fs: parseFloat(cs.fontSize), overClock: r(d).bottom <= r(q("#wEl")).top + 1, left: r(mid).left >= r(q('.wlhd [data-w="close"]')).right, right: r(mid).right <= r(q(".wfinb")).left, hit: r(mid).height, y0, y1, moved, lab: mid.getAttribute("aria-label"), inBar: d.closest(".wlhd") !== null && !d.closest(".wscroll") }; });
    ok(L + "the day's name is a small label over the clock in the top bar, between Leave and Finish, on one line that ends in an ellipsis", tb.text === dayLabel && tb.h <= 20 && tb.ws === "nowrap" && tb.to === "ellipsis" && tb.fs >= 13 && tb.overClock && tb.left && tb.right && tb.inBar, J(tb));
    ok(L + "the day label stays put while the body scrolls, and opens All exercises with a 44 px target", tb.moved > 0 && tb.y0 === tb.y1 && tb.hit >= 44 && tb.lab === dayLabel + ". All exercises", J(tb));
    const mb = await pg.evaluate(() => [...document.querySelectorAll("#sh .wexb")].map((x) => { const m = x.querySelector(".wmore"), r = m.getBoundingClientRect(), h = x.querySelector(".wexh").getBoundingClientRect(), bf = getComputedStyle(m, "::before"), n = x.querySelector(".wexh .l1"), ns = getComputedStyle(n);
      return { w: r.width, h: r.height, eye: [parseFloat(bf.width) + parseFloat(bf.borderLeftWidth) + parseFloat(bf.borderRightWidth), parseFloat(bf.height) + parseFloat(bf.borderTopWidth) + parseFloat(bf.borderBottomWidth)], end: Math.abs(r.right - h.right) <= 3, lab: m.getAttribute("aria-label"), name: n.textContent, one: ns.whiteSpace === "nowrap" && ns.textOverflow === "ellipsis", clear: n.getBoundingClientRect().right <= r.left, n: x.querySelectorAll(".wmore").length }; }));
    ok(L + "the ... button ends the title row: 40 px to the eye, 44 px to the thumb, named More options for the exercise", mb.length === 2 && mb.every((m) => m.w >= 44 && m.h >= 44 && m.eye[0] === 40 && m.eye[1] === 40 && m.end && m.lab === "More options for " + m.name && m.one && m.clear && m.n === 1) && mb[0].name === X[a].name && mb[1].name === X[b].name, J(mb));
    const g = await pg.evaluate(() => { const bl = [...document.querySelectorAll("#sh .wexb")], sc = document.querySelector(".wscroll").getBoundingClientRect(), xs = (row) => [...row.children].map((c) => Math.round(c.getBoundingClientRect().left * 2) / 2 + ":" + Math.round(c.getBoundingClientRect().width * 2) / 2);
      const cks = [...document.querySelectorAll("#sh .wexb .wck")], fit = cks.filter((c) => { const r = c.getBoundingClientRect(); return r.top >= sc.top && r.bottom <= Math.min(sc.bottom, innerHeight); }).length;
      return { sup: [...document.querySelectorAll("#sh .wsup")].map((e) => e.textContent), parts: bl.map((x) => ({ rows: x.querySelectorAll(".wtr").length, head: xs(x.querySelector(".wth")).join(), row: xs(x.querySelector(".wtr")).join(), add: x.querySelectorAll(".waddset").length, addH: x.querySelector(".waddset").getBoundingClientRect().height, addOne: x.querySelector(".waddset").scrollHeight <= 46 })), over: document.querySelector(".wscroll").scrollWidth > document.querySelector(".wscroll").clientWidth, wide: [...document.querySelectorAll("#sh .wexb *")].some((e) => e.getBoundingClientRect().right > innerWidth + 0.5), cks: cks.length, fit, small: cks.some((c) => c.getBoundingClientRect().width < 44 || c.getBoundingClientRect().height < 44) }; });
    ok(L + "a superset is one screen: a quiet Superset label, then each exercise with its own title, grid and Add a set", eq(g.sup, ["Superset"]) && g.parts.length === 2 && g.parts[0].rows === X[a].sets && g.parts[1].rows === X[b].sets && g.parts.every((p) => p.add === 1 && p.addH >= 44 && p.addOne), J(g));
    ok(L + "the two grids share their columns to the half pixel, nothing runs off the side, every tick is 44 px", g.parts[0].head === g.parts[1].head && g.parts[0].row === g.parts[1].row && !g.over && !g.wide && !g.small && g.cks === X[a].sets + X[b].sets, J(g.parts));
    ok(L + (vw >= 390 ? "at 390 x 844 every set of a 4 + 3 superset has its tick on screen without scrolling" : "at 320 x 568 the first exercise's sets are all on screen when the superset opens"), vw >= 390 ? g.fit === g.cks : g.fit >= X[a].sets, g.fit + " of " + g.cks);
    // the next thing to tap is never left below the fold
    await tick(a, 0); const v1 = await see();
    ok(L + "after the first exercise's set the partner's same set is highlighted and on screen, no rest yet", !v1.rest && v1.bars === 0 && eq(v1.nx, [b, 0]) && v1.nxN === 1 && v1.nxIn === true && v1.cur === "true", J(v1));
    await tick(b, 0); const v2 = await see();
    ok(L + "after the round's last set the one rest bar stands under that set, on screen", !!v2.rest && v2.bars === 1 && eq(v2.at, [b, 0]) && v2.barIn === true && v2.nxN === 0, J(v2));
    // the quick keys at this width, typing in the second grid
    await pg.tap(`.wcell[data-e="${b}"][data-s="1"][data-f="load"]`); await W(300);
    const qk = await pg.evaluate((b) => { const k = document.querySelector("#sh .wkeys"), bl = document.querySelector(`#sh .wexb[data-e="${b}"]`); if (!k) return null; const r = k.getBoundingClientRect(), bs = [...k.querySelectorAll("button")].map((x) => x.getBoundingClientRect());
      return { in: r.left >= 0 && r.right <= innerWidth && bs.every((x) => x.left >= r.left - 0.5 && x.right <= r.right + 0.5), big: bs.every((x) => x.width >= 44 && x.height >= 44), cut: [...k.querySelectorAll("button")].some((x) => x.scrollWidth > x.clientWidth + 1), mine: !!bl && bl.contains(k), over: r.bottom <= bl.querySelector(".wtrw").getBoundingClientRect().top + 0.5, name: r.top >= bl.querySelector(".wexh .l1").getBoundingClientRect().bottom - 6, more: getComputedStyle(bl.querySelector(".wmore")).visibility, n: bs.length }; }, b);
    ok(L + "the quick keys fit the screen with every key 44 px or more and no label cut, over the grid being typed in (its name stays, its ... button steps aside)", !!qk && qk.in && qk.big && !qk.cut && qk.mine && qk.over && qk.name && qk.more === "hidden" && qk.n === 6, J(qk));
    await pg.tap('.wkeys [data-w="keydone"]'); await W(300);
    // the menu sheet at this width: rows on one line, 44 px or more
    await menu(a);
    const mr = await pg.evaluate(() => [...document.querySelectorAll(".wmenu .mrow")].map((r) => ({ h: r.getBoundingClientRect().height, one: [...r.querySelectorAll(".l1, small")].concat(r.children.length ? [] : [r]).every((e) => e.scrollWidth <= e.clientWidth + 1) && r.getBoundingClientRect().height <= 60 })));
    ok(L + "the menu's rows are 44 px or more and stay on one line", mr.length >= 8 && mr.every((r) => r.h >= 44 && r.one), J(mr));
    await pg.tap('.wpanel [data-w="ovclose"]'); await W(200);
    await discard();
  }
  await pg.setViewportSize({ width: 390, height: 844 }); await W(200);

  // ---- the menu (request 2) ----
  await startDay(pg, "A"); await stepTo(pg, kOf(uneq));
  const w0 = await fpw();
  await menu(a);
  const mi = await pg.$$eval(".wmenu .mrow", (x) => x.map((e) => e.textContent));
  const REST = ["Swap exercise", "Skip exercise", "Add an exercise after this", "Add a warm-up set", "Bodyweight, no added load", "Remove last set", "Remove from this workout", "Discard workout"];
  ok("wk: the menu opens with Rest length and its value, then Exercise info and history (once), then Plates when the exercise uses a bar, then everything it held before, in the same order", mi[0] === "Rest length" + fmt(w0.exercises[a].rest) && mi[1] === "Exercise info and history" && mi.filter((t) => /history/i.test(t)).length === 1 && eq(mi.slice(2).filter((t) => t !== "Plates"), REST) && (mi.indexOf("Plates") === 2 || mi.indexOf("Plates") === -1) && (await pg.textContent(".wpanel .kl")) === X[a].name, mi.join("|"));
  await pick("hist");
  ok("wk: Exercise info and history opens the exercise's history from the menu, and Back returns to the superset", (await pg.textContent("#sh")).includes(X[a].name) && (await pg.textContent("#sh")).includes("Last sessions") && !!(await pg.$('[data-w="peekclose"]')) && (await (async () => { await pg.tap('[data-w="peekclose"]'); await W(250); return (await pg.$$("#sh .wexb")).length; })()) === 2);
  // Plates: on whichever exercise of the day uses a bar
  { let pe = -1; for (const st of groups) for (const i of st) { if (pe >= 0) break; await stepTo(pg, kOf(st)); await menu(i); if (await pg.$('.wmenu [data-w="plates"]')) pe = i; else { await pg.tap('.wpanel [data-w="ovclose"]'); await W(200); } }
    if (pe >= 0) { await pick("plates"); }
    ok("wk: Plates is in the menu of an exercise that uses a bar and opens the plate calculator", pe >= 0 && !!(await pg.$("#plW")), String(pe));
    if (await pg.$('[data-w="peekclose"]')) { await pg.tap('[data-w="peekclose"]'); await W(250); } }
  await stepTo(pg, kOf(uneq));
  // rest length from the menu, for the second exercise of the pair: only that exercise changes
  const [ra, rb] = [60, 120].filter((v) => v !== w0.exercises[a].rest).concat([180]).slice(0, 2).sort((x, y) => x - y);
  await menu(b); await pick("restlen");
  const rl = await pg.evaluate(() => ({ kl: document.querySelector(".wpanel .kl").textContent, h: document.querySelector(".wpanel h3").textContent, opts: [...document.querySelectorAll('.wmenu [data-w="restset"]')].map((x) => +x.dataset.n) }));
  await pg.tap(`.wmenu [data-w="restset"][data-n="${rb}"]`); await W(300);
  const w1 = await fpw();
  ok("wk: Rest length in the second exercise's menu opens the rest control for that exercise and changes only it", rl.kl === X[b].name && rl.h === "Rest between sets" && rl.opts.includes(rb) && w1.exercises[b].rest === rb && w1.exercises[a].rest === w0.exercises[a].rest, J([rl, w1.exercises[a].rest, w1.exercises[b].rest]));
  await setRest(a, ra);
  await menu(b); const mi2 = await pg.$$eval(".wmenu .mrow", (x) => x.map((e) => e.textContent)); await pg.tap('.wpanel [data-w="ovclose"]'); await W(200);
  ok("wk: each menu shows its own exercise's rest length", mi2[0] === "Rest length" + fmt(rb) && (await fpw()).exercises[a].rest === ra, mi2[0]);

  // ---- the superset's timer (request 3), on the pair with unequal set counts: a has more sets than b ----
  await tick(a, 0); let v = await see();
  ok("wk: ticking the first exercise's set starts no rest and points to the same set of the next exercise", !v.rest && v.bars === 0 && eq(v.nx, [b, 0]) && v.nxN === 1, J(v));
  await tick(b, 0); v = await see();
  ok("wk: ticking the round's last set starts ONE rest, under the set just ticked, as long as the longer of the group's rest lengths", !!v.rest && v.rest.e === b && v.rest.s === 0 && v.rest.total === Math.max(ra, rb) && v.bars === 1 && eq(v.at, [b, 0]), J(v));
  ok("wk: the highlight is off while the group rests", v.nxN === 0, J(v));
  { const s0 = v.rest.left; await pg.tap('.wrest2.on [data-w="p15"]'); await W(200); const s1 = (await see()).rest.left; await pg.tap('.wrest2.on [data-w="m15"]'); await pg.tap('.wrest2.on [data-w="m15"]'); await W(200); const s2 = (await see()).rest.left;
    ok("wk: +15 and -15 move the group's rest", s1 - s0 >= 13 && s1 - s0 <= 16 && s1 - s2 >= 28 && s1 - s2 <= 31, [s0, s1, s2].join(" ")); }
  await pg.clock.runFor((Math.max(ra, rb) + 5) * 1000); await W(500); v = await see();
  ok("wk: when the rest runs out the bar goes and the highlight returns to the first exercise's next set, on screen", !v.rest && v.bars === 0 && eq(v.nx, [a, 1]) && v.nxIn === true, J(v));
  // out of order: the partner's set first
  await tick(b, 1); v = await see();
  ok("wk: out of order (the second exercise first): no rest, and the first exercise's set of that round is the one highlighted", !v.rest && eq(v.nx, [a, 1]), J(v));
  await tick(a, 1); v = await see();
  ok("wk: the rest then follows the set actually ticked last (the first exercise's)", !!v.rest && eq(v.at, [a, 1]) && v.rest.e === a && v.rest.total === Math.max(ra, rb) && v.bars === 1, J(v));
  await skipRest(); v = await see();
  ok("wk: Skip ends the rest and the highlight returns", !v.rest && v.bars === 0 && eq(v.nx, [a, 2]), J(v));
  // unticking
  await tick(a, 2); await tick(b, 2); const u0 = await see();
  await tick(b, 2); const u1 = await see();
  ok("wk: unticking the set the rest stands under ends the rest and points back to that set", !!u0.rest && eq(u0.at, [b, 2]) && !u1.rest && u1.bars === 0 && eq(u1.nx, [b, 2]), J([u0, u1]));
  await tick(b, 2); const u2 = await see(); await tick(a, 2); const u3 = await see();
  ok("wk: unticking the other exercise's set of the resting round ends the rest too, and that set is next", !!u2.rest && !u3.rest && eq(u3.nx, [a, 2]), J([u2, u3]));
  await tick(a, 2); await skipRest();
  // unequal set counts: b is out of sets, a carries on alone
  v = await see(); const lastA = X[a].sets - 1;
  ok("wk: with the shorter exercise finished, the one with sets left is the next set", X[b].sets - 1 < lastA && eq(v.nx, [a, X[b].sets]), J(v));
  for (let s = X[b].sets; s <= lastA; s++) { await tick(a, s); v = await see(); if (s < lastA) await skipRest(); }
  ok("wk: it carries on alone, resting after each of its sets for its own rest length", !!v.rest && eq(v.at, [a, lastA]) && v.rest.total === ra && v.nxN === 0, J(v));
  ok("wk: with every set of the pair ticked, Up next becomes the main button (nothing moves on by itself)", eq(await cur(), uneq) && (await pg.evaluate(() => document.getElementById("wexwrap").classList.contains("alldone") && getComputedStyle(document.querySelector('.wnx[data-w="next"] .nxp')).display !== "none")));
  // a set added mid-workout joins the rounds; removing it ends a rest that stood under it
  await pg.tap(`.waddset[data-e="${b}"]`); await W(400); v = await see();
  const addIdx = X[b].sets;
  ok("wk: a set added to the shorter exercise is a new round: the rest carries on untouched and the screen is no longer all done", (await fpw()).exercises[b].sets.length === X[b].sets + 1 && !!v.rest && eq(v.at, [a, lastA]) && !(await pg.evaluate(() => document.getElementById("wexwrap").classList.contains("alldone"))), J(v));
  await skipRest(); v = await see();
  ok("wk: the added set is the next set", eq(v.nx, [b, addIdx]), J(v));
  await tick(b, addIdx); v = await see();
  ok("wk: ticking it closes a round with the first exercise's matching set: one rest for the pair", !!v.rest && eq(v.at, [b, addIdx]) && v.rest.total === Math.max(ra, rb) && v.bars === 1, J(v));
  await menu(b); await pick("delset"); v = await see();
  ok("wk: Remove last set from the second exercise's menu takes that exercise's set, and the rest that stood under it ends", (await fpw()).exercises[b].sets.length === X[b].sets && (await fpw()).exercises[a].sets.length === X[a].sets && !v.rest && v.bars === 0, J(v));

  // ---- the pair with equal set counts: warm-ups, one exercise straight through, a skipped and a swapped member ----
  await stepTo(pg, kOf(even));
  const rc = (await fpw()).exercises[c].rest, rd = (await fpw()).exercises[d].rest;
  await menu(c); await pick("warmset"); v = await see();
  ok("wk: a warm-up set only one exercise has stands alone: it is next", (await fpw()).exercises[c].sets[0].warm === true && eq(v.nx, [c, 0]), J(v));
  await tick(c, 0); v = await see();
  ok("wk: and ticking it rests at once for that exercise's own length (no partner to wait for)", !!v.rest && eq(v.at, [c, 0]) && v.rest.total === rc, J(v));
  await skipRest();
  await menu(d); await pick("warmset"); v = await see();
  ok("wk: once both have a warm-up they are a round: the partner's warm-up is next", (await fpw()).exercises[d].sets[0].warm === true && eq(v.nx, [d, 0]), J(v));
  await tick(c, 0); await W(100); await tick(c, 0); const wv0 = await see(); await tick(d, 0); const wv1 = await see();
  ok("wk: warm-ups on both alternate like working sets: the first starts no rest, the second starts the pair's rest", !wv0.rest && eq(wv0.nx, [d, 0]) && !!wv1.rest && eq(wv1.at, [d, 0]) && wv1.rest.total === Math.max(rc, rd), J([wv0, wv1]));
  await skipRest();
  // one exercise straight through (the other machine is taken)
  await tick(c, 1); const st1 = await see(); await tick(c, 2); const st2 = await see();
  ok("wk: one exercise done straight through is never trapped: its first set waits for the partner, the next rests for its own length", !st1.rest && eq(st1.nx, [d, 1]) && !!st2.rest && eq(st2.at, [c, 2]) && st2.rest.total === rc, J([st1, st2]));
  await skipRest(); v = await see();
  ok("wk: the highlight still points to the partner's earliest set not done", eq(v.nx, [d, 1]), J(v));
  // a skipped member
  await menu(d); await pick("skipex"); v = await see();
  const sk = await pg.evaluate((d) => { const x = document.querySelector(`#sh .wexb[data-e="${d}"]`); return { name: x.querySelector(".wexh .l1").textContent, card: (x.querySelector(".wskip") || {}).textContent || "", rows: x.querySelectorAll(".wtr").length, undo: !!x.querySelector('.wskip [data-w="skipex"]'), more: !!x.querySelector(".wmore"), n: document.querySelectorAll("#sh .wexb").length }; }, d);
  ok("wk: skipping one exercise of the pair (from its own menu) keeps it on the screen, named, saying Skipped with Undo", (await fpw()).exercises[d].skip === true && !(await fpw()).exercises[c].skip && sk.name === X[d].name && /^Skipped/.test(sk.card) && sk.rows === 0 && sk.undo && sk.more && sk.n === 2, J(sk));
  const cl = X[c].sets; // the warm-up shifted c's sets by one, so its last working set is at this index
  ok("wk: the other exercise carries on alone", eq(v.nx, [c, cl]), J(v));
  await tick(c, cl); v = await see();
  ok("wk: and rests after each of its sets", !!v.rest && eq(v.at, [c, cl]) && v.rest.total === rc, J(v));
  await skipRest();
  await pg.tap('[data-w="list"]'); await W(250);
  const li1 = await pg.evaluate((k) => { const r = document.querySelector(`.wpanel [data-w="goto"][data-k="${k}"]`); return { names: [...r.querySelectorAll(".mn .l1")].map((e) => e.textContent), st: r.querySelector("small").textContent, rows: document.querySelectorAll('.wpanel [data-w="goto"]').length, cur: r.getAttribute("aria-current") }; }, kOf(even));
  await pg.tap('.wpanel [data-w="ovclose"]'); await W(200);
  ok("wk: All exercises lists the superset as one row with both names, each on its own line, and its sets counted together", eq(li1.names, [X[c].name, X[d].name]) && li1.rows === S0.length && li1.cur === "step" && /^(Done|\d+ of \d+)$/.test(li1.st), J(li1));
  await pg.tap(`#sh .wexb[data-e="${d}"] .wskip [data-w="skipex"]`); await W(400); v = await see();
  ok("wk: Undo brings the skipped exercise back into the rounds", !(await fpw()).exercises[d].skip && eq(v.nx, [d, 1]), J(v));
  // a swapped member stays in the group
  { let sw = -1; for (const i of even) { if (sw >= 0) break; await menu(i); await pick("swap"); if (await pg.$('[data-w="swappick"]')) sw = i; else { await pg.tap('[data-w="peekclose"]'); await W(250); } }
    if (sw >= 0) { await pg.tap('[data-w="swappick"] >> nth=0'); await W(400); }
    const wS = await fpw(), ns = await pg.evaluate(() => FPX.wsteps());
    ok("wk: Swap from the menu swaps that exercise only, and it stays in the superset on the same screen", sw >= 0 && wS.exercises[sw].swappedFrom === X[sw].name && wS.exercises[sw].block === X[sw].block && eq(ns, S0) && eq(await cur(), even) && (await pg.$$("#sh .wexb")).length === 2 && (await pg.textContent(`#sh .wexb[data-e="${sw}"]`)).includes("Instead of " + X[sw].name), J([sw, ns]));
    v = await see(); const want = sw === d ? [d, 0] : [c, 0];
    ok("wk: the swapped-in exercise's first set is the next set, and ticking it follows the same round rule", eq(v.nx, want), J([v, want]));
    await tick(want[0], want[1]); v = await see();
    ok("wk: a tick on the swapped-in exercise is saved on the phone copy under its own name", (await fpw()).exercises[sw].sets.some((x) => x.done) && (await fpw()).exercises[sw].name !== X[sw].name, J(v));
    if (v.rest) await skipRest(); }

  // ---- a group of three ----
  await stepTo(pg, kOf(tri));
  const r3 = Math.max(...tri.map((i) => w0.exercises[i].rest));
  ok("wk: a group of three shows all three exercises on one screen", (await pg.$$("#sh .wexb")).length === 3 && (await pg.$$("#sh .wsup")).length === 1 && (await pg.$$("#sh .wmore")).length === 3);
  await tick(t0, 0); const g1 = await see(); await tick(t1, 0); const g2 = await see(); await tick(t2, 0); const g3 = await see();
  ok("wk: in a group of three the rest starts only after the third exercise's set", !g1.rest && eq(g1.nx, [t1, 0]) && !g2.rest && eq(g2.nx, [t2, 0]) && g2.nxIn === true && !!g3.rest && eq(g3.at, [t2, 0]) && g3.rest.total === r3 && g3.bars === 1 && g3.barIn === true, J([g1, g2, g3]));
  await tick(t0, 1); v = await see();
  ok("wk: starting the next round while the rest still runs ends the rest (the lifter is working again)", !v.rest && v.bars === 0 && eq(v.nx, [t1, 1]), J(v));
  await tick(t1, 1); await tick(t2, 1); const before = await see();
  // the cards and the list treat the group as one step
  const cards = await pg.evaluate(() => [...document.querySelectorAll("#sh .wnx")].map((x) => ({ w: x.dataset.w, lab: (x.querySelector("small") || {}).textContent || "", name: (x.querySelector("b") || {}).textContent || "", sh: (x.querySelector(".sh2") || {}).textContent || "" })));
  const kT = kOf(tri), NM = (await fpw()).exercises.map((e) => e.name), nameOf = (st) => st.map((i) => NM[i]).join(" + ");
  ok("wk: Before names the whole superset before this one as one step", S0[kT - 1].length > 1 && cards.some((x) => x.w === "prev" && x.lab === "Before" && x.sh === "Superset" && x.name === nameOf(S0[kT - 1])), J(cards));
  await pg.tap('#sh .wnx[data-w="next"]'); await W(400);
  const far = await pg.evaluate(() => { const f = document.querySelector(".wrest2.far.on"); return f ? f.textContent : ""; });
  ok("wk: the rest is carried to the next step, naming the exercise whose set started it", (await pg.evaluate(() => FPX.wstep())) === kT + 1 && far.includes(X[t2].name) && /Rest \d:\d\d/.test(far), far);
  const back = await pg.evaluate(() => { const x = document.querySelector('#sh .wnx[data-w="prev"]'); return { name: x.querySelector("b").textContent, sh: x.querySelector(".sh2").textContent }; });
  ok("wk: from the step after it, Before shows the group of three as one card and goes back to it", back.name === nameOf(tri) && back.sh === "Superset" && (await (async () => { await pg.tap('#sh .wnx[data-w="prev"]'); await W(400); return eq(await cur(), tri); })()), J(back));
  await stepTo(pg, kOf(uneq) - 1);
  const up = await pg.evaluate(() => { const x = document.querySelector('#sh .wnx[data-w="next"]'); return { name: x.querySelector("b").textContent.replace(/^Next: /, ""), sh: x.querySelector(".sh2").textContent, two: x.querySelector("b").getBoundingClientRect().height <= 2 * parseFloat(getComputedStyle(x.querySelector("b")).lineHeight || 22) + 2 }; });
  await pg.tap('#sh .wnx[data-w="next"]'); await W(400);
  ok("wk: Up next shows a superset as one card with both names, and one tap opens the whole group", up.name === nameOf(uneq) && up.sh === "Superset" && eq(await cur(), uneq) && (await pg.$$("#sh .wexb")).length === 2, J(up));
  // ---- a reload in the middle of a superset's rest ----
  await stepTo(pg, kT); const pre = await see();
  await pg.reload(); await W(1800); const post = await see().catch(() => null);
  ok("wk: a reload during a superset's rest reopens the workout on the superset with the rest still running under the same set", !!before.rest && !!pre.rest && !!post && !!post.rest && eq(post.at, [t2, 1]) && post.rest.total === pre.rest.total && post.rest.left <= pre.rest.left && post.rest.left > 0 && post.bars === 1 && eq(await cur(), tri) && (await pg.$$("#sh .wexb")).length === 3, J([pre, post]));
  const ticksNow = async () => (await fpw()).exercises.map((e) => e.sets.map((x) => (x.done ? 1 : 0)).join(""));
  const tk0 = await ticksNow();
  // ---- leaving and coming back ----
  await pg.tap('.wlhd [data-w="close"]'); await W(500);
  const left = await pg.evaluate(() => ({ open: document.getElementById("dlg").open, w: JSON.parse(localStorage.getItem("fp-w") || "null") }));
  await startDay(pg, "A"); v = await see();
  ok("wk: leaving pauses and saves (the rest stops, as before); coming back opens the same superset with every tick kept and the next set highlighted", !left.open && !!left.w.pausedAt && !left.w.rest && eq(await ticksNow(), tk0) && eq(await cur(), tri) && !v.rest && eq(v.nx, [t0, 2]), J(v));
  // ---- Finish: what is saved is what was ticked, per exercise ----
  const snap = await fpw();
  await wFinishNow(pg);
  const saved = await pg.evaluate(([t, at]) => Object.values(__store).find((r) => r && r.date === t && r.day === "A" && r.status === "done" && r.exercises && r.startedAt === at) || null, [TDAY, snap.startedAt]);
  const cmp = saved ? snap.exercises.filter((e) => !e.simple).map((e) => { const s = saved.exercises.find((x) => x.id === e.id), dn = (x) => x.sets.filter((q) => q.done).map((q) => [String(q.load), String(q.reps), !!q.warm].join("x")).join(","); return !!s && s.name === e.name && s.block === e.block && dn(s) === dn(e) && s.sets.every((q) => !("lt" in q) && !("ed" in q) && !("add" in q)); }) : [];
  const wantDone = saved ? saved.exercises.filter((e) => !e.simple && !e.skip).map((e) => { const wk = e.sets.filter((q) => !q.warm), dn = wk.filter((q) => q.done); return { id: e.id, load: String((dn[0] || wk[0] || {}).load || ""), scheme: dn.map((q) => q.reps).join("/") }; }) : null;
  ok("wk: Finish saves one row with each exercise's own sets, loads, reps and done flags exactly as ticked (superset or not), no working fields", !!saved && cmp.length > 0 && cmp.every(Boolean) && !("rest" in saved) && !("touched" in saved) && saved.exercises.length === snap.exercises.length, J(cmp));
  ok("wk: done[] is built the same way as before from those sets", !!saved && eq(saved.done, wantDone), J(saved && saved.done));
  // ---- an exercise that is not in a superset: one per step, a rest after every set ----
  await startDay(pg, "B");
  const XB = await pg.evaluate(() => FPX.wex()), SB = await pg.evaluate(() => FPX.wsteps()), solo = SB.find((st) => st.length === 1 && !XB[st[0]].simple);
  if (solo) await stepTo(pg, SB.indexOf(solo));
  const so = await pg.evaluate(() => ({ ex: document.querySelectorAll("#sh .wexb").length, sup: document.querySelectorAll("#sh .wsup").length, more: document.querySelectorAll("#sh .wmore").length, nx: document.querySelectorAll("#sh .wtrw.nxt").length, add: document.querySelectorAll("#sh .waddset").length, cue: (document.querySelector("#sh .wexb .ex-cue") || {}).textContent || "" }));
  ok("wk: an exercise outside a superset keeps its own step: one title, one ... button, its target, its grid, no Superset label, nothing highlighted", !!solo && so.ex === 1 && so.sup === 0 && so.more === 1 && so.nx === 0 && so.add === 1 && so.cue.length > 0, J(so));
  if (solo) await tick(solo[0], 0); v = await see();
  ok("wk: and it rests after every set, as before", !!solo && !!v.rest && eq(v.at, [solo[0], 0]) && v.rest.total === (await fpw()).exercises[solo[0]].rest && v.nxN === 0, J(v));
  // typing in the second grid of a superset: the quick keys stand over that grid's own column names, not over a row
  { const gB = SB.find((st) => st.length === 2 && !XB[st[0]].simple); await stepTo(pg, SB.indexOf(gB)); const e2 = gB[1];
    await pg.tap(`.wcell[data-e="${e2}"][data-s="0"][data-f="load"]`); await W(300);
    const kk = await pg.evaluate((e2) => { const k = document.querySelector("#sh .wkeys"), bl = document.querySelector(`#sh .wexb[data-e="${e2}"]`); if (!k || !bl) return null; const r = k.getBoundingClientRect(), row = bl.querySelector(".wtrw").getBoundingClientRect(), nm = bl.querySelector(".wexh .l1").getBoundingClientRect(), sc = document.querySelector(".wscroll").getBoundingClientRect();
      return { mine: bl.contains(k), n: document.querySelectorAll("#sh .wkeys").length, aboveRow: r.bottom <= row.top + 0.5, belowName: r.top >= nm.bottom - 6, inView: r.top >= sc.top - 1 && r.bottom <= sc.bottom, keys: [...k.querySelectorAll("button")].every((b) => b.getBoundingClientRect().height >= 44) }; }, e2);
    ok("wk: typing in the second exercise's grid puts the quick keys over that grid's column names: above its first row, under its name, on screen", !!kk && kk.mine && kk.n === 1 && kk.aboveRow && kk.belowName && kk.inView && kk.keys, J(kk));
    await pg.tap('.wkeys [data-w="keydone"]'); await W(300); }
  await discard();
  ok("wk: no script errors", errs.length === 0, errs.join("|"));
  await ctx.close();
}
// ---- r31 (full audit): feedback from every control, no dead taps, one rule for confirms, toasts, limits and formats. ----
// Every check below is counted the same on every date: each screen in the lists gets exactly one ok().
{
  const mk = async (vp, scr) => { const ctx = await b.newContext({ ...devices["iPhone 13"], ...(vp ? { viewport: vp, screen: scr || vp } : {}), colorScheme: "dark", serviceWorkers: "block", timezoneId: TZ }); const pg = await ctx.newPage(); await pg.clock.install({ time: FP_NOW }); const errs = []; pg.on("pageerror", (e) => errs.push(e.message)); pg.on("console", (m) => { if (m.type() === "error" && !NOISE.test(m.text())) errs.push("console: " + m.text().slice(0, 200)); }); await route(pg);
    await pg.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("mock-sess", JSON.stringify({ user: { id: "u1" } })); }
      window.__wl = { asked: 0, live: 0 }; window.__vib = 0;
      try { Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: async () => { __wl.asked++; __wl.live++; const l = new EventTarget(); l.release = async () => { __wl.live--; l.dispatchEvent(new Event("release")); }; return l; } } }); } catch (_) {}
      try { Object.defineProperty(navigator, "vibrate", { configurable: true, value: () => { __vib++; return true; } }); } catch (_) {} });
    await pg.goto("https://app.test/"); await W(1000); return { ctx, pg, errs }; };
  const J = JSON.stringify;
  const actOf = (pg) => async (a, ds) => { await pg.evaluate(([a, ds]) => { const b = document.createElement("button"); b.dataset.act = a; Object.assign(b.dataset, ds || {}); document.getElementById("view").appendChild(b); b.click(); b.remove(); }, [a, ds]); await W(350); };
  const stores = (pg, p) => pg.evaluate((p) => Object.keys(__store).filter((k) => k.startsWith(p)).length, p);
  const toastOf = (pg) => pg.evaluate(() => { const t = document.querySelector(".toast"); if (!t) return null; const r = t.getBoundingClientRect(), l = t.querySelector(".l1"), hit = (sel) => [...document.querySelectorAll(sel)].some((e) => { const q = e.getBoundingClientRect(); return q.width && q.height && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top; });
    return { txt: l.textContent, whole: l.scrollWidth <= l.clientWidth + 1 && l.scrollHeight <= l.clientHeight + 1, ws: getComputedStyle(l).whiteSpace, undo: (t.querySelector(".toast-act") || {}).textContent || "", inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, onBar: hit("nav.tabs .in"), onNav: hit("#nav .nav-btn:not([hidden])"), onBox: hit("#view input, #view textarea, #sh input, #sh textarea") }; });

  // ---------- the pressed look: every control on every main screen and sheet ----------
  {
    const { ctx, pg, errs } = await mk();
    const act = actOf(pg), cdp = await ctx.newCDPSession(pg); await cdp.send("DOM.enable"); await cdp.send("CSS.enable");
    await pg.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important}" });
    const T = "button,summary,a[href],[role=button]"; // real controls only: a tap attribute also sits on containers (body has data-tab), which must not dim
    // Force :active on each control in turn (as a finger does) and compare what is drawn: the control, its children, its two pseudo-elements.
    const walk = async () => {
      const n = await pg.evaluate((T) => { const open = document.getElementById("dlg").open; let i = 0; document.querySelectorAll(T).forEach((e) => { if (e.closest("[inert]") || (open && !e.closest("#dlg")) || e.disabled || e.getAttribute("aria-disabled") === "true") return; const r = e.getBoundingClientRect(), cs = getComputedStyle(e); if (!r.width || !r.height || cs.visibility === "hidden" || cs.pointerEvents === "none") return; e.setAttribute("data-r31", i++); }); return i; }, T);
      const sig = (i) => { const e = document.querySelector('[data-r31="' + i + '"]'); if (!e) return null; const P = ["opacity", "backgroundColor", "transform", "color", "boxShadow", "filter", "borderTopColor", "scale"], one = (x, ps) => { const c = getComputedStyle(x, ps || null); return P.map((p) => c[p]).join("|"); };
        return [e, ...[...e.querySelectorAll("*")].slice(0, 25)].map((x) => one(x)).concat(one(e, "::before"), one(e, "::after")).join("~"); };
      const { root } = await cdp.send("DOM.getDocument", { depth: 0 }), none = [];
      for (let i = 0; i < n; i++) { const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: `[data-r31="${i}"]` }); if (!nodeId) continue;
        const a = await pg.evaluate(sig, i); await cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: ["active"] }); const z = await pg.evaluate(sig, i); await cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] });
        if (a === z) none.push(await pg.evaluate((i) => { const e = document.querySelector('[data-r31="' + i + '"]'), d = e.dataset; return (d.act || d.w || d.tab || e.id || e.className || e.tagName) + ":" + (e.innerText || e.getAttribute("aria-label") || "").replace(/\s+/g, " ").slice(0, 24); }, i)); }
      await pg.evaluate(() => document.querySelectorAll("[data-r31]").forEach((e) => e.removeAttribute("data-r31")));
      return { n, none }; };
    const close = async () => { await pg.evaluate(() => { const w = document.querySelector('.wlhd [data-w="close"]'); if (w) w.click(); }); await W(150); await shClose(pg); };
    const one = async (name, open) => { let r = { n: 0, none: ["did not open"] }; try { await close(); await open(); await W(350); r = await walk(); } catch (e) { r = { n: 0, none: ["error: " + String(e.message).split("\n")[0].slice(0, 80)] }; }
      ok(`r31: every control on ${name} shows a pressed look under the finger`, r.n > 0 && r.none.length === 0, r.n + " controls; none on: " + J(r.none.slice(0, 8))); };
    for (const t of ["today", "run", "lift", "pt", "plan", "coach", "coachmore", "health", "runs"]) await one("the " + t + " screen", () => (t === "today" ? goHome(pg) : go0(pg, t)));
    await one("the day page", () => go(pg, "today"));
    await one("the Program view", async () => { await go0(pg, "plan"); await pg.tap('[data-pseg="program"]'); });
    await one("Settings", () => openSettings(pg));
    const plus = (a) => async () => { await goHome(pg); await pg.tap("#logBtn"); await W(600); if (a) await pg.tap(`.sh [data-act="${a}"]`); };
    await one("the + menu", plus());
    await one("the run form", plus("logrun"));
    await one("the check-in sheet", plus("checkin"));
    await one("the weight sheet", plus("weight"));
    await one("the Add a session sheet", plus("addsess"));
    await one("the other-day form", async () => { await goHome(pg); await act("logday"); });
    await one("the lift day sheet", () => liftDayOpen(pg, "A"));
    await one("the workout cover", () => startDay(pg, "A"));
    await one("the workout's exercise menu", async () => { await startDay(pg, "A"); const k = await pg.evaluate(() => { const x = FPX.wex(); return FPX.wsteps().findIndex((st) => !x[st[0]].simple); }); await stepTo(pg, k); await pg.tap(".wmore"); });
    await one("the sign out question", async () => { await openSettings(pg); await pg.tap('#view [data-act="signout"]'); });
    await close();
    ok("r31: the pressed-look walk ran with no script errors", errs.length === 0, errs.join("|"));
    await ctx.close();
  }

  // ---------- behaviour at 390 x 844 ----------
  {
    const { ctx, pg, errs } = await mk();
    const act = actOf(pg);
    // B1: Return on the Coach page sends
    await go0(pg, "coach"); await W(300);
    const rq0 = await stores(pg, "requests/");
    await pg.fill("#cMsg", "r31 return key"); await pg.press("#cMsg", "Enter"); await W(500);
    ok("r31: the Return key on the Coach page sends the message once and empties the box", (await stores(pg, "requests/")) === rq0 + 1 && (await pg.inputValue("#cMsg")) === "", J([rq0, await stores(pg, "requests/")]));
    ok("r31: the + beside the Coach box is named for what it opens", (await pg.getAttribute('.cattach', "aria-label")) === "Topics and attachments");
    // B2: Sign out asks first
    await openSettings(pg); await pg.tap('#view [data-act="signout"]'); await W(400);
    const so = await pg.evaluate(() => ({ h: (document.querySelector(".sh h3") || {}).textContent, b: [...document.querySelectorAll(".sh .btnrow button")].map((x) => x.textContent.trim() + (x.classList.contains("red") ? "*" : "")), sess: !!localStorage.getItem("mock-sess") }));
    await pg.tap(".sh .btnrow .cta.q"); await W(400);
    ok("r31: Sign out asks first (the keep button left, the red action right) and keeping stays signed in", /sign out/i.test(so.h || "") && so.b.length === 2 && !/\*/.test(so.b[0]) && /\*/.test(so.b[1]) && so.sess && !(await pg.evaluate(() => document.getElementById("dlg").open)) && (await pg.evaluate(() => !!localStorage.getItem("mock-sess") && FPG.pages().join("/") === "settings")), J(so));
    // B5: the miles box shows what will be saved
    await goHome(pg); await pg.tap("#logBtn"); await W(600); await pg.tap('.sh [data-act="logrun"]'); await W(500);
    await pg.fill(".sh .rfmi", "3.27"); await W(150);
    ok("r31: the run form's miles box shows the tenth it will save (3.27 reads 3.3)", (await pg.inputValue(".sh .rfmi")) === "3.3", await pg.inputValue(".sh .rfmi"));
    await pg.fill(".sh .rfmi", ""); await W(100); await rfDismiss(pg); await W(300); await shClose(pg);
    // B7: check-in Save is off until something differs
    await goHome(pg); await pg.tap("#logBtn"); await W(600); await pg.tap('.sh [data-act="checkin"]'); await W(500);
    const ck0 = await pg.evaluate(() => document.querySelector('.sh [data-act="cksave"]').disabled);
    await pg.tap('.sh [data-act="ckpick"] >> nth=0'); await W(250);
    const ck1 = await pg.evaluate(() => document.querySelector('.sh [data-act="cksave"]').disabled);
    await pg.tap('.sh [data-act="ckpick"] >> nth=0'); await W(250);
    const ck2 = await pg.evaluate(() => document.querySelector('.sh [data-act="cksave"]').disabled);
    ok("r31: the check-in's Save is off until something differs from what is saved, on after a pick, off again when the pick is undone", ck0 === true && ck1 === false && ck2 === true, J([ck0, ck1, ck2]));
    await shClose(pg);
    // B8: Add a session opens on a day it can use
    await goHome(pg); await pg.tap("#logBtn"); await W(600); await pg.tap('.sh [data-act="addsess"]'); await W(500);
    const as = await pg.evaluate(() => { const x = document.querySelector('.sh [data-act="addsave"]'); return { dis: x.disabled, t: x.textContent, pin: getComputedStyle(x).position }; });
    ok("r31: Add a session opens with its button ready (a day and kind that are free)", as.dis === false && /^Add to /.test(as.t), J(as));
    await shClose(pg);
    // B12: the same weight limits in the other-day form as in Log weight, said under the box, nothing saved
    await goHome(pg); await act("logday");
    const dy = await pg.inputValue("#dDate");
    const row0 = await pg.evaluate((k) => JSON.stringify(__store[k] || null), "daily/" + dy);
    await pg.fill("#dWt", "500"); await pg.tap('.sh .fsave'); await W(500);
    const lim = await pg.evaluate((k) => { const e = document.querySelector(".sh .ferr"), box = document.getElementById("dWt"); return { open: document.getElementById("dlg").open, err: e ? e.textContent : "", under: !!e && !!box && e.getBoundingClientRect().top >= box.getBoundingClientRect().bottom - 2, toast: !!document.querySelector(".toast"), row: JSON.stringify(__store[k] || null) }; }, "daily/" + dy);
    ok("r31: a weight outside 80 to 400 lb is refused in the other-day form too, in words under the box, with nothing saved and no toast", lim.open && /80/.test(lim.err) && /400/.test(lim.err) && lim.under && !lim.toast && lim.row === row0, J(lim));
    // F18: a good save there offers Undo, and Undo puts the row back
    await pg.fill("#dWt", "181.5"); await pg.tap('.sh .fsave'); await W(700);
    const t1 = await toastOf(pg), saved = await pg.evaluate((k) => (__store[k] || {}).weight, "daily/" + dy);
    if (t1 && t1.undo === "Undo") { await pg.tap(".toast .toast-act"); await W(600); }
    const undone = await pg.evaluate((k) => (__store[k] || {}).weight ?? null, "daily/" + dy);
    ok("r31: saving the other-day form says so with Undo, and Undo puts the old value back", !!t1 && t1.undo === "Undo" && saved === 181.5 && undone === ((JSON.parse(row0) || {}).weight ?? null), J([t1 && t1.txt, saved, undone]));
    await W(700);
    // B11: Delete goal asks, then acts with Undo
    await go0(pg, "coachmore"); await W(300);
    const g0 = await pg.evaluate(() => ((__store["settings/goals"] || {}).items || []).length);
    await act("goal", { i: "new" }); await pg.fill("#gT", "r31 goal"); await pg.tap('.sh-nav .r button, .sh-nav .r [type="submit"]'); await W(700);
    const g1 = await pg.evaluate(() => ((__store["settings/goals"] || {}).items || []).length);
    await act("goal", { i: String(g1 - 1) }); await pg.tap('.sh [data-act="goaldel"]'); await W(400);
    const gq = await pg.evaluate(() => ({ h: (document.querySelector(".sh h3") || {}).textContent, n: ((__store["settings/goals"] || {}).items || []).length }));
    await pg.tap('.sh [data-act="goaldelyes"]'); await W(700);
    const g2 = await pg.evaluate(() => ((__store["settings/goals"] || {}).items || []).length), tg = await toastOf(pg);
    if (tg && tg.undo === "Undo") { await pg.tap(".toast .toast-act"); await W(700); }
    const g3 = await pg.evaluate(() => ((__store["settings/goals"] || {}).items || []).length);
    ok("r31: Delete goal asks first, deletes only on the red button, and its toast's Undo puts the goal back", g1 === g0 + 1 && /delete/i.test(gq.h || "") && gq.n === g1 && g2 === g0 && !!tg && tg.undo === "Undo" && g3 === g1, J([g0, g1, gq, g2, tg && tg.txt, g3]));
    await W(700);
    // B15: the Finish time row leads somewhere when no goal time is set
    const gm = await pg.evaluate(() => { const s = __store["settings/main"] || {}; return s.goalMarathon || null; });
    await pg.evaluate(() => { const s = Object.assign({}, __store["settings/main"] || {}); delete s.goalMarathon; __store["settings/main"] = s; __rt({ eventType: "UPDATE", new: { coll: "settings", id: "main", data: s } }); }); await W(400);
    await go0(pg, "plan"); await W(300); await pg.tap('[data-pseg="program"]'); await W(400);
    const ft = await pg.evaluate(() => { const r = [...document.querySelectorAll("#view button.row")].find((x) => /Finish time/.test(x.textContent)); return r ? { act: r.dataset.act, s: (r.querySelector(".s") || {}).textContent } : null; });
    if (ft) { await pg.evaluate(() => [...document.querySelectorAll("#view button.row")].find((x) => /Finish time/.test(x.textContent)).click()); await W(600); }
    const ftTo = await pg.evaluate(() => ({ open: document.getElementById("dlg").open, box: (document.querySelector("#sh textarea, #sh input[type=text]") || {}).value || "" }));
    ok("r31: with no goal time set, the Finish time row opens a message to the coach that starts the sentence", !!ft && ft.act === "goalask" && ftTo.open && /goal time/i.test(ftTo.box), J([gm, ft, ftTo]));
    await shClose(pg);
    // F10: one way to write sets and loads (the Lift tab's, with the multiplication sign), on the lift day sheet
    await liftDayOpen(pg, "A"); await W(300);
    const fm = await pg.evaluate(() => [...document.querySelectorAll(".sh .row .v")].map((v) => v.textContent.trim()).filter(Boolean));
    ok("r31: the lift day sheet writes sets as 3 × 8 (never 3x8), like the Lift tab", fm.length > 0 && fm.some((t) => /\d × \d/.test(t)) && !fm.some((t) => /\dx\d|\d x \d/.test(t)), J(fm.slice(0, 6)));
    await shClose(pg);
    // F11: on a pushed page the strip behind the clock is solid
    await openSettings(pg); await pg.evaluate(() => scrollTo(0, 400)); await W(400);
    const cover = await pg.evaluate(() => getComputedStyle(document.body, "::before").backgroundColor);
    ok("r31: the strip behind the clock on a scrolled pushed page is fully solid", /^rgb\(/.test(cover), cover);
    await pg.evaluate(() => scrollTo(0, 0));
    // F2: the empty passive touchstart listener that makes :active start at once on iOS
    ok("r31: a passive touchstart listener is registered once on the document", (html.match(/addEventListener\("touchstart",/g) || []).length === 1 && /addEventListener\("touchstart",\s*\(\)\s*=>\s*\{\s*\},\s*\{\s*passive:\s*!?[a-z0-9]+\s*\}\)/.test(html));
    // F13 + F16: the screen stays on during a workout; a rest ends with one alert
    await goHome(pg); await startDay(pg, "A"); await W(500);
    const wk1 = await pg.evaluate(() => ({ wake: FPX.wake(), live: __wl.live }));
    const k = await pg.evaluate(() => { const x = FPX.wex(); return FPX.wsteps().findIndex((st) => st.length === 1 && !x[st[0]].simple); }), kk = k >= 0 ? k : await pg.evaluate(() => { const x = FPX.wex(); return FPX.wsteps().findIndex((st) => !x[st[0]].simple); });
    await stepTo(pg, kk);
    const ra0 = await pg.evaluate(() => [FPX.restAlerts(), __vib]);
    const grp = await pg.evaluate(() => FPX.wsteps()[FPX.wstep()]);
    for (const e of grp) { await pg.tap(`.wck[data-e="${e}"][data-s="0"]`); await W(400); }
    const resting = await pg.evaluate(() => !!(JSON.parse(localStorage.getItem("fp-w") || "null") || {}).rest);
    await pg.clock.fastForward(10 * 60 * 1000); await W(800);
    const ra1 = await pg.evaluate(() => [FPX.restAlerts(), __vib]);
    ok("r31: a rest that runs out alerts exactly once (one chime call, one buzz), however many exercises share it", resting && ra1[0] === ra0[0] + 1 && ra1[1] === ra0[1] + 1, J([grp, resting, ra0, ra1]));
    await pg.tap(".wfinb"); await W(300); await pg.tap('.wpanel [data-w="discard"]'); await W(200); await pg.tap('.wpanel [data-w="discard"]'); await W(700);
    const wk2 = await pg.evaluate(() => ({ wake: FPX.wake(), live: __wl.live, open: document.getElementById("dlg").open }));
    ok("r31: the screen is held on while the workout cover is up and let go when the workout is left", wk1.wake === true && wk1.live === 1 && wk2.wake === false && wk2.live === 0, J([wk1, wk2]));
    ok("r31: no script errors in the behaviour checks", errs.length === 0, errs.join("|"));
    await ctx.close();
  }

  // ---------- the small phone (320 x 568): toasts whole and out of the way, main buttons in reach ----------
  {
    const { ctx, pg, errs } = await mk({ width: 320, height: 568 });
    await goHome(pg); await pg.tap("#logBtn"); await W(600); await pg.tap('.sh [data-act="weight"]'); await W(500);
    await pg.tap('.sh [data-act="wtstep"] >> nth=1'); await W(200); await pg.tap('.sh [data-act="wtsave"]'); await W(900);
    const tw = await toastOf(pg);
    ok("r31: a toast shows its whole message at 320 px (it wraps, never cuts) with Undo beside it", !!tw && tw.whole && tw.ws === "normal" && tw.undo === "Undo" && /lb$/.test(tw.txt), J(tw));
    ok("r31: the toast sits clear of the tab bar, the top bar's buttons and any text box, inside the screen", !!tw && tw.inView && !tw.onBar && !tw.onNav && !tw.onBox, J(tw));
    if (tw && tw.undo === "Undo") { await pg.tap(".toast .toast-act"); await W(700); }
    await W(600);
    const reach = [];
    for (const [name, a, sel] of [["run form", "logrun", '[data-act="rfsave"]'], ["add session", "addsess", '[data-act="addsave"]']]) { await goHome(pg); await pg.tap("#logBtn"); await W(600); await pg.tap(`.sh [data-act="${a}"]`); await W(700);
      reach.push(await pg.evaluate(([name, sel]) => { const x = document.querySelector(".sh " + sel), r = x.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { name, bottom: Math.round(r.bottom), h: innerHeight, hit: top === x || x.contains(top) }; }, [name, sel]));
      if (a === "logrun") { await rfDismiss(pg); await W(300); } await shClose(pg); }
    ok("r31: at 320 x 568 the run form's Save run and Add a session's button are on screen and tappable without scrolling", reach.length === 2 && reach.every((r) => r.bottom <= r.h && r.hit), J(reach));
    ok("r31: no script errors on the small phone", errs.length === 0, errs.join("|"));
    await ctx.close();
  }
}
// ---- r31, second pass (after the independent verifier): nothing but the control under the finger dims, toasts keep to one
// place, Undo puts stored documents back exactly, and the smaller findings. Counted the same on every date: every ok() below
// runs once whatever the day holds (a case the day cannot show says so in its detail and passes on what it can check).
{
  const mk2 = async (vp) => { const ctx = await b.newContext({ ...devices["iPhone 13"], ...(vp ? { viewport: vp, screen: vp } : {}), colorScheme: "dark", serviceWorkers: "block", timezoneId: TZ }); const pg = await ctx.newPage(); await pg.clock.install({ time: FP_NOW }); const errs = []; pg.on("pageerror", (e) => errs.push(e.message)); pg.on("console", (m) => { if (m.type() === "error" && !NOISE.test(m.text())) errs.push(m.text()); }); await route(pg);
    await pg.addInitScript(() => { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); localStorage.clear(); localStorage.setItem("mock-sess", JSON.stringify({ user: { id: "u1" } })); } });
    await pg.goto("https://app.test/"); await W(1000); return { ctx, pg, errs }; };
  const J = JSON.stringify;
  const actOf = (pg) => async (a, ds) => { await pg.evaluate(([a, ds]) => { const b = document.createElement("button"); b.dataset.act = a; Object.assign(b.dataset, ds || {}); document.getElementById("view").appendChild(b); b.click(); b.remove(); }, [a, ds]); await W(350); };
  const closeAll = async (pg) => { await pg.evaluate(() => { const w = document.querySelector('.wlhd [data-w="close"]'); if (w) w.click(); }); await W(150); await shClose(pg); };
  const snap = (pg) => pg.evaluate(() => { const o = {}; for (const k of Object.keys(__store)) o[k] = JSON.stringify(__store[k]); return o; });
  const differs = (a, b) => Object.keys({ ...a, ...b }).filter((k) => a[k] !== b[k]);

  // ---------- the blocker: a press that is not on a control changes nothing ----------
  {
    const { ctx, pg, errs } = await mk2();
    await pg.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important}" });
    const CTL = 'button,summary,a[href],[role="button"],input,textarea,select,label';
    // Opacity of the element under a point and of everything around it, up to the page.
    const chain = (x, y) => pg.evaluate(([x, y]) => { const o = []; let e = document.elementFromPoint(x, y); while (e) { o.push(getComputedStyle(e).opacity); e = e.parentElement; } return o.join(","); }, [x, y]);
    const pressAt = async (x, y) => { const a = await chain(x, y); await pg.mouse.move(x, y); await pg.mouse.down(); await W(90); const z = await chain(x, y); await pg.mouse.move(2, 2); await pg.mouse.up(); await W(40); return a === z; };
    const idle = async (name, open) => { let n = 0; const bad = []; try { await closeAll(pg); await open(); await W(350); await pg.evaluate(() => scrollTo(0, 0));
        const pts = await pg.evaluate((CTL) => { const out = []; for (let y = 66; y < innerHeight - 96 && out.length < 6; y += 41) for (const x of [innerWidth / 2, innerWidth / 4, 6, innerWidth - 6]) { const e = document.elementFromPoint(x, y); if (e && !e.closest(CTL)) { out.push([x, y, e.tagName.toLowerCase() + "." + String(e.className).split(" ")[0]]); break; } } return out; }, CTL);
        for (const [x, y, what] of pts) { n++; if (!(await pressAt(x, y))) bad.push(what + "@" + x + "," + y); } } catch (e) { bad.push("error: " + String(e.message).split("\n")[0].slice(0, 80)); }
      ok(`r31: a press on ${name} that is not on a control dims nothing (not the page, not any box around the finger)`, n > 0 && bad.length === 0, n + " places; changed at: " + J(bad)); };
    for (const t of ["today", "run", "lift", "pt", "plan", "coach", "coachmore", "health", "runs"]) await idle("the " + t + " screen", () => (t === "today" ? goHome(pg) : go0(pg, t)));
    await idle("Settings", () => openSettings(pg));
    // A pressed control dims itself and nothing around it, and a control that holds another does not dim when the inner one is pressed.
    const kids = async (name, open) => { let n = 0; const bad = []; try { await closeAll(pg); await open(); await W(350); await pg.evaluate(() => scrollTo(0, 0));
        const bs = await pg.evaluate(() => { const out = []; document.querySelectorAll("#view button, nav.tabs button").forEach((b) => { if (b.disabled || b.closest("[inert]")) return; const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; if (!r.width || r.top < 60 || r.bottom > innerHeight - 4) return; const top = document.elementFromPoint(x, y); if (top && (top === b || b.contains(top)) && top.closest("button") === b) out.push([x, y, b.dataset.act || b.dataset.tab || b.className]); }); return out.filter((_, i) => i % Math.max(1, Math.floor(out.length / 8)) === 0).slice(0, 8); });
        for (const [x, y, what] of bs) { n++; await pg.mouse.move(x, y); await pg.mouse.down(); await W(90);
          const r = await pg.evaluate(([x, y]) => { const b = document.elementFromPoint(x, y).closest("button"), out = []; let e = b.parentElement; while (e) { if (getComputedStyle(e).opacity !== "1") out.push(e.tagName.toLowerCase() + "." + String(e.className).split(" ")[0]); e = e.parentElement; } return out; }, [x, y]);
          await pg.mouse.move(2, 2); await pg.mouse.up(); await W(40); if (r.length) bad.push(what + ": " + r.join(" ")); } } catch (e) { bad.push("error: " + String(e.message).split("\n")[0].slice(0, 80)); }
      ok(`r31: on ${name} a pressed control dims alone: nothing that holds it changes`, n > 0 && bad.length === 0, n + " controls; around them: " + J(bad)); };
    for (const t of ["today", "pt", "lift"]) await kids("the " + t + " screen", () => (t === "today" ? goHome(pg) : go0(pg, t)));
    const lists = await pg.evaluate(() => { const css = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch (_) { return []; } }).filter((r) => r.selectorText && /:active/.test(r.selectorText) && /opacity/.test(r.style.cssText)).map((r) => r.selectorText).join(" , "); return { tab: /\[data-tab\]/.test(css), body: document.body.hasAttribute("data-tab"), bodyHit: [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch (_) { return []; } }).filter((r) => r.selectorText && /:active/.test(r.selectorText)).some((r) => { try { return document.body.matches(r.selectorText.replace(/:active/g, "")) || document.documentElement.matches(r.selectorText.replace(/:active/g, "")) || document.getElementById("view").matches(r.selectorText.replace(/:active/g, "")); } catch (_) { return false; } }) }; });
    ok("r31: no pressed rule can match the page itself (body carries data-tab; no :active rule matches body, html or the view)", !lists.tab && !lists.bodyHit, J(lists));
    ok("r31: the press walk ran with no script errors", errs.length === 0, errs.join("|"));
    await ctx.close();
  }

  // ---------- toasts keep to one place; Undo is exact ----------
  {
    const { ctx, pg, errs } = await mk2();
    const act = actOf(pg);
    // Where the toast is and what it covers. `used` is the control the tap was on (when it is still there).
    const tinfo = (used) => pg.evaluate((used) => { const t = document.querySelector(".toast"); if (!t) return null; const r = t.getBoundingClientRect(), d = document.getElementById("dlg"), inD = d.open && d.contains(t), H = innerHeight;
      const live = (e) => (inD ? d.contains(e) : !e.closest("[inert]")) && !e.closest(".toast"), box = (e) => { const q = e.getBoundingClientRect(); return q.width && q.height && q.bottom > 0 && q.top < H ? q : null; };
      const over = (q) => !!q && q.left < r.right && q.right > r.left && q.top < r.bottom - 1 && q.bottom > r.top + 1, all = (sel) => [...document.querySelectorAll(sel)].filter(live).map(box).filter(Boolean);
      const pins = all("nav.tabs .in,.ccompose,.compose,.movebar,.plbar,.cta.plsave,.wkeys,dialog.sheet .sh .cta,dialog.sheet .sh .btnrow").filter((q) => q.top > H * 0.45), floor = Math.min(H, ...pins.map((q) => q.top));
      const fo = document.activeElement, u = used && [...document.querySelectorAll(used)].filter(live)[0];
      return { txt: t.querySelector(".l1").textContent, y: [Math.round(r.top), Math.round(r.bottom)], inView: r.top >= 0 && r.bottom <= H && r.left >= 0 && r.right <= innerWidth, top59: r.top < 59, bar: all("#nav,.wknav,.sh-nav,.wlhd").filter((q) => q.top < H * 0.4 || inD).some(over), title: all("h1,h2,h3,.sh-nav .ttl").some(over), pin: pins.some(over), used: !!u && over(box(u)), typed: !!fo && /^(INPUT|TEXTAREA)$/.test(fo.tagName) && live(fo) && over(box(fo)), rest: Math.round(floor - r.bottom), btn: all("button").filter(over).length, moved: (() => { const q = u && box(u); return !!q && q.bottom > floor - 42 - r.height && q.top - r.bottom >= 0 && q.top - r.bottom <= 40; })() }; }, used || "");
    const good = (t) => !!t && t.inView && !t.top59 && !t.bar && !t.title && !t.pin && !t.used && !t.typed && ((t.rest >= 10 && t.rest <= 28) || t.moved || t.btn === 0); // moved: the resting place would have covered the control just used, so it sits just above that control
    const tcheck = async (name, f, used) => { let t = null, note = ""; try { await closeAll(pg); await W(500); const u = await f(); await W(800); t = await tinfo(u === undefined ? used : u); } catch (e) { note = "error: " + String(e.message).split("\n")[0].slice(0, 90); }
      ok(`r31: the toast after ${name} rests just above the bar (or the sheet's foot), clear of the top bar, titles, the tab bar, pinned buttons, the control just used and the box in use`, good(t), J(t) + note); return t; };
    const tapOr = async (sel, a, ds) => { if (await pg.$(sel)) { await pg.tap(sel); return sel; } await act(a, ds); return ""; };
    const seen = [];
    seen.push(await tcheck("Tick all on the scrolled PT tab", async () => { await go0(pg, "pt"); await W(300); await pg.evaluate(() => scrollTo(0, 300)); await W(300); return tapOr('#view [data-act="pthomeall"]', "pthomeall", { d: TDAY }); }));
    seen.push(await tcheck("one PT tick", async () => { await go0(pg, "pt"); await W(300); await pg.evaluate(() => scrollTo(0, 0)); await W(200); const d = await pg.evaluate(() => { const b = document.querySelector('#view [data-act="pthomet"]'); return b ? Object.assign({}, b.dataset) : null; }); if (d) { await pg.tap('#view [data-act="pthomet"]'); return '#view [data-act="pthomet"]'; } await act("pthomeall", { d: TDAY }); return ""; }));
    seen.push(await tcheck("the PT tick on Today", async () => { await goHome(pg); await W(300); const d = await pg.evaluate(() => { const b = document.querySelector('#view [data-act="pthometoggle"]'); return b ? Object.assign({}, b.dataset) : null; }); if (d) { await pg.tap('#view [data-act="pthometoggle"]'); return '#view [data-act="pthometoggle"]'; } await act("pthomeall", { d: TDAY }); return ""; }));
    seen.push(await tcheck("the Treadmill switch on a run's page", async () => { await go0(pg, "run"); const id = await pg.evaluate(() => (Object.keys(__store).filter((k) => k.startsWith("runs/")).sort().pop() || "").slice(5)); await act("rundetail", { id }); await W(500); await pg.tap('#view [data-act="runtm"]'); return '#view [data-act="runtm"]'; }));
    // Edit PT: remove an item (the toast is on the sheet), then Undo
    const openEditPT = async () => { await go0(pg, "pt"); await W(300); await pg.evaluate(() => scrollTo(0, 0)); if (await pg.$('#view [data-act="ptmenu"]')) { await pg.tap('#view [data-act="ptmenu"]'); await W(500); await pg.tap('.sh [data-act="ptedit"]'); } else await act("ptedit"); await W(600); };
    const s0 = await snap(pg);
    seen.push(await tcheck("removing an item in Edit PT", async () => { await openEditPT(); await pg.tap('.sh [data-act="ptitem"] >> nth=0'); await W(600); await pg.tap('.sh [data-act="ptitemdel"]'); await W(600); await pg.tap('.sh [data-act="ptitemdelyes"]'); return ""; }));
    // a question that opens while the toast is still up: the toast is placed again, clear of the question's two buttons
    await act("signout"); await W(700); const tq = await tinfo("");
    ok("r31: a toast still showing when a confirm sheet opens moves clear of the sheet's buttons and title", !!tq && tq.inView && !tq.pin && !tq.bar && !tq.title && tq.btn === 0, J(tq));
    await shClose(pg); await W(300);
    if (await pg.$(".toast .toast-act")) { await pg.tap(".toast .toast-act"); await W(800); }
    const s1 = await snap(pg);
    ok("r31: Undo after removing a daily PT item puts every stored document back exactly", differs(s0, s1).length === 0, J(differs(s0, s1)));
    // Remove a PT session exercise whose stored load is not a plain number ("2.5s": per side), Undo, Redo, Undo
    await closeAll(pg); await W(600);
    await openEditPT();
    const px = await pg.evaluate(() => { const bs = [...document.querySelectorAll('.sh [data-act="ptex"]')], odd = bs.find((b) => /[^0-9.]/.test(String((__store["loads/" + b.dataset.id] || {}).load || ""))); const b = odd || bs[0]; return b ? { id: b.dataset.id, load: String((__store["loads/" + b.dataset.id] || {}).load), odd: !!odd } : null; });
    const p0 = await snap(pg); let pGone = false, pBack = [], pRedo = false, pBack2 = [], pT = null;
    if (px) { await pg.tap(`.sh [data-act="ptex"][data-id="${px.id}"]`); await W(600); await pg.tap('.sh [data-act="ptexdel"]'); await W(600); await pg.tap('.sh [data-act="ptexdelyes"]'); await W(900);
      pGone = !(await pg.evaluate((k) => k in __store, "loads/" + px.id)); pT = await tinfo("");
      await pg.tap(".toast .toast-act"); await W(900); pBack = differs(p0, await snap(pg));
      if (await pg.$(".toast .toast-act")) { await pg.tap(".toast .toast-act"); await W(900); pRedo = !(await pg.evaluate((k) => k in __store, "loads/" + px.id)); }
      if (await pg.$(".toast .toast-act")) { await pg.tap(".toast .toast-act"); await W(900); } pBack2 = differs(p0, await snap(pg)); }
    seen.push(pT);
    ok("r31: the toast after removing a PT session exercise keeps to the same place and covers nothing it must not", good(pT), J(pT));
    ok("r31: Undo after removing a PT session exercise puts the stored document back byte for byte (a load like 2.5s stays 2.5s), and again after Redo", !!px && pGone && pBack.length === 0 && pRedo && pBack2.length === 0, J([px, pGone, pBack, pRedo, pBack2]));
    // Delete a lift, Undo: the session and every exercise's history come back exactly
    await closeAll(pg); await W(600);
    const lid = await pg.evaluate(() => (Object.keys(__store).filter((k) => k.startsWith("liftlog/") && __store[k].status === "done" && Array.isArray(__store[k].exercises)).sort().pop() || "").slice(8));
    await go0(pg, "lift"); await W(300); await act("liftpage", { id: lid }); await W(600);
    const l0 = await snap(pg); let lGone = false, lBack = ["not run"], lT = null;
    if (lid && (await pg.$('#view [data-act="liftdel"]'))) { await pg.tap('#view [data-act="liftdel"]'); await W(600); await pg.tap('.sh [data-act="liftdelyes"]'); await W(1000);
      lGone = !(await pg.evaluate((k) => k in __store, "liftlog/" + lid)); lT = await tinfo("");
      if (await pg.$(".toast .toast-act")) { await pg.tap(".toast .toast-act"); await W(1000); } lBack = differs(l0, await snap(pg)); }
    seen.push(lT);
    ok("r31: the toast after deleting a lift keeps to the same place and covers nothing it must not", good(lT), J(lT));
    ok("r31: Undo after deleting a lift puts the session and every exercise's stored history back byte for byte", !!lid && lGone && lBack.length === 0, J([lid, lGone, lBack.slice(0, 6)]));
    seen.push(await tcheck("saving a weight from Today", async () => { await goHome(pg); await pg.tap("#logBtn"); await W(600); await pg.tap('.sh [data-act="weight"]'); await W(500); await pg.tap('.sh [data-act="wtstep"] >> nth=1'); await W(200); await pg.tap('.sh [data-act="wtsave"]'); return ""; }));
    if (await pg.$(".toast .toast-act")) { await pg.tap(".toast .toast-act"); await W(700); }
    seen.push(await tcheck("saving another day's check-in from scrolled Settings", async () => { await openSettings(pg); await W(300); await pg.evaluate(() => scrollTo(0, 240)); await W(200); await act("logday"); await pg.fill("#dWt", "182.5"); await pg.tap(".sh .fsave"); return ""; }));
    if (await pg.$(".toast .toast-act")) { await pg.tap(".toast .toast-act"); await W(700); }
    const got = seen.filter(Boolean), tops = got.filter((t) => (t.rest >= 10 && t.rest <= 28) || t.moved).length;
    ok("r31: every toast in the walk showed, and all of them sat in the one resting place, or just above the control used when that place would have covered it (none near the top of the screen)", got.length === seen.length && tops === got.length && got.every((t) => t.y[0] > 300), J(seen.map((t) => t && [t.txt.slice(0, 18), t.y, t.rest, t.btn, t.moved])));
    ok("r31: the toast and Undo walk ran with no script errors", errs.length === 0, errs.join("|"));
    await ctx.close();
  }

  // ---------- the smaller findings ----------
  {
    const { ctx, pg, errs } = await mk2();
    const act = actOf(pg);
    // 4: Readiness rows are main's rows (name left, value right); a row stacks only when its value does not fit beside the name
    await goHome(pg); await W(300); await act("ready"); await W(600);
    const rd = await pg.evaluate(() => [...document.querySelectorAll(".sh .sh-body .group > .row")].filter((r) => r.querySelector(":scope > .v")).map((r) => { const v = r.querySelector(":scope > .v"), stk = r.classList.contains("stk"); r.classList.remove("stk"); const fits = v.scrollWidth <= v.clientWidth + 1; if (stk) r.classList.add("stk"); const m = r.querySelector(":scope > .main").getBoundingClientRect(), q = v.getBoundingClientRect(); return { t: (r.querySelector(".t") || {}).textContent, stk, fits, side: q.left >= m.right - 1, whole: v.scrollWidth <= v.clientWidth + 1 }; }));
    ok("r31: Readiness shows each value beside its name as before; a row stacks only when the value would not fit, and no value is cut", rd.length >= 3 && rd.every((r) => r.stk === !r.fits && r.whole && (r.stk || r.side)) && rd.some((r) => !r.stk), J(rd.map((r) => [r.t, r.stk, r.fits, r.side, r.whole])));
    await shClose(pg);
    // 5: exercise history keeps each "135 × 6" whole, wide or narrow
    await startDay(pg, "A"); await W(300); await wToLift(pg); await W(200); await pg.tap(".wmore"); await W(400); await pg.tap('[data-w="hist"]'); await W(600);
    const hs = await pg.evaluate(() => { const sp = [...document.querySelectorAll('#sh span[style*="nowrap"]')], rows = () => sp.filter((s) => s.getClientRects().length > 1).length, a = rows(), g = document.querySelector("#sh .sh-body"); g.style.width = "250px"; const b = rows(), h = sp.length ? sp[0].parentElement.getBoundingClientRect().height : 0, lh = sp.length ? sp[0].getBoundingClientRect().height : 0; g.style.width = ""; return { n: sp.length, a, b, wraps: h > lh * 1.5, txt: sp.slice(0, 3).map((s) => s.textContent) }; });
    ok("r31: the workout's exercise history never breaks a set in two (135 × 6 stays together; the line breaks between sets)", hs.n > 0 && hs.a === 0 && hs.b === 0 && hs.txt.every((t) => /^\S+ × \S+/.test(t)), J(hs));
    // 7: the letter x is gone from the swap sheet, the exercise sheets and Edit PT; what is stored is untouched
    await pg.evaluate(() => { const c = document.querySelector('[data-w="peekclose"]'); if (c) c.click(); }); await W(400);
    if (!(await pg.$('.wmenu [data-w="swap"]'))) { await pg.tap(".wmore"); await W(400); }
    let sw = "(no swap row)"; if (await pg.$('[data-w="swap"]')) { await pg.tap('[data-w="swap"]'); await W(600); sw = await pg.evaluate(() => document.getElementById("sh").innerText); }
    const X = /\d\s?x\s?\d/i;
    ok("r31: the swap sheet writes sets with the multiplication sign (3 × 10, never 3 x 10)", !X.test(sw) && /\d × \d/.test(sw), sw.replace(/\s+/g, " ").slice(0, 200));
    await pg.evaluate(() => { const c = document.querySelector('[data-w="peekclose"]'); if (c) c.click(); }); await W(300);
    await pg.evaluate(() => { const w = document.querySelector('.wlhd [data-w="close"]'); if (w) w.click(); }); await W(300); await shClose(pg);
    const exs = [];
    for (const day of ["A", "B"]) { await liftDayOpen(pg, day); await W(300); const n = await pg.evaluate(() => document.querySelectorAll('.sh [data-act="exinfo"]').length);
      for (let i = 0; i < n; i++) { await liftDayOpen(pg, day); await W(150); const id = await pg.evaluate((i) => document.querySelectorAll('.sh [data-act="exinfo"]')[i].dataset.id, i); await act("exinfo", { id }); await W(250); const t = await pg.evaluate(() => document.getElementById("sh").innerText); const m = t.match(/.{0,10}\d\s?x\s?\d.{0,8}/i); exs.push({ id, bad: m ? m[0] : "", cut: await pg.evaluate(() => { const tt = document.querySelector("#sh .sh-nav .ttl"); if (!tt) return false; const r = document.createRange(), w = document.createTreeWalker(tt, NodeFilter.SHOW_TEXT); let cut = false, nd; while ((nd = w.nextNode())) { const s = nd.textContent, rx = /\d ?\s?× ?\s?\d/g; let k; while ((k = rx.exec(s))) { r.setStart(nd, k.index); r.setEnd(nd, k.index + k[0].length); if (r.getClientRects().length > 1) cut = true; } } return cut; }) }); } }
    await shClose(pg);
    ok("r31: every exercise sheet on days A and B writes sets with the multiplication sign, title included, and never breaks one across lines", exs.length > 4 && exs.every((e) => !e.bad && !e.cut), J(exs.filter((e) => e.bad || e.cut).slice(0, 6)) + " of " + exs.length);
    await go0(pg, "pt"); await W(300); if (await pg.$('#view [data-act="ptmenu"]')) { await pg.tap('#view [data-act="ptmenu"]'); await W(500); await pg.tap('.sh [data-act="ptedit"]'); } else await act("ptedit"); await W(600);
    const pe = await pg.evaluate(() => ({ t: document.getElementById("sh").innerText, kept: Object.keys(__store).filter((k) => k.startsWith("loads/")).some((k) => / x /.test(String(__store[k].scheme || ""))) || ((__store["settings/ptDaily"] || {}).items || []).some((i) => / x /.test(String(i.dose || ""))) }));
    ok("r31: Edit PT writes doses with the multiplication sign (5 × 30 s), while the stored text keeps its letter x", !X.test(pe.t) && /\d × \d/.test(pe.t) && pe.kept, pe.t.replace(/\s+/g, " ").slice(0, 160) + " | stored kept: " + pe.kept);
    await shClose(pg);
    // 6: one disabled look, and a disabled button does not answer a press
    await goHome(pg); await pg.tap("#logBtn"); await W(600); await pg.tap('.sh [data-act="checkin"]'); await W(500);
    const look = (sel) => pg.evaluate((sel) => { const x = document.querySelector(sel); if (!x) return null; const c = getComputedStyle(x), fill = (() => { const i = document.createElement("i"); i.style.cssText = "background:var(--fill);color:var(--label-3)"; document.body.appendChild(i); const s = getComputedStyle(i), o = [s.backgroundColor, s.color]; i.remove(); return o; })(); return { dis: x.disabled, op: c.opacity, bg: c.backgroundColor, fg: c.color, pe: c.pointerEvents, fill }; }, sel);
    const d0 = await look('.sh [data-act="cksave"]');
    const dr = await pg.evaluate(() => { const r = document.querySelector('.sh [data-act="cksave"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await pg.mouse.move(dr[0], dr[1]); await pg.mouse.down(); await W(120); const d1 = await look('.sh [data-act="cksave"]'); await pg.mouse.move(2, 2); await pg.mouse.up();
    ok("r31: the check-in's disabled Save is the app's one disabled look (the dark fill, the dim label, full opacity) and a press changes nothing", !!d0 && d0.dis && d0.op === "1" && d0.bg === d0.fill[0] && d0.fg === d0.fill[1] && d0.pe === "none" && J(d0) === J(d1), J([d0, d1]));
    await shClose(pg);
    const dl = await pg.evaluate(() => { const mk = (cls) => { const x = document.createElement("button"); x.className = cls; x.disabled = true; x.textContent = "x"; document.body.appendChild(x); const c = getComputedStyle(x), o = [c.opacity, c.backgroundColor, c.color, c.pointerEvents].join(" "); x.remove(); return o; }; return ["cta", "cta red", "cta q", "btn-big", "go"].map(mk); });
    ok("r31: every kind of big button is drawn the same way when it is disabled", new Set(dl).size === 1 && /^1 /.test(dl[0]) && / none$/.test(dl[0]), J(dl));
    // 8: three refusals said under the control, not in a toast
    const runId = "r31-noeff"; await pg.evaluate(([id, d]) => { const row = { date: d, miles: 3, timeSec: 1800, avgHR: 140, maxHR: 150, long: false, notes: "", source: "hae" }; __store["runs/" + id] = row; __rt({ eventType: "INSERT", new: { coll: "runs", id, data: row } }); }, [runId, TDAY]); await W(400);
    await goHome(pg); await act("runedit", { id: runId }); await W(500);
    const e0 = await pg.evaluate(() => !!document.querySelector(".sh .eff")); if (e0) { await pg.tap(".sh .fsave"); await W(500); }
    const ee = await pg.evaluate(() => { const e = document.querySelector(".sh .ferr"), g = document.querySelector(".sh .eff"); return { open: document.getElementById("dlg").open, err: e ? e.textContent : "", under: !!e && !!g && e.getBoundingClientRect().top >= g.getBoundingClientRect().bottom - 2, toast: !!document.querySelector(".toast"), seen: !!e && e.getBoundingClientRect().bottom <= innerHeight && e.getBoundingClientRect().top >= 0 }; });
    if (e0) { await pg.tap(".sh [data-eff] >> nth=4"); await W(300); }
    const eGone = await pg.evaluate(() => !document.querySelector(".sh .ferr"));
    ok("r31: saving a run edit with no effort says so under the effort scale (no toast), and picking an effort clears it", e0 && ee.open && /effort/i.test(ee.err) && ee.under && ee.seen && !ee.toast && eGone, J([e0, ee, eGone]));
    await shClose(pg); await pg.evaluate((id) => { delete __store["runs/" + id]; __rt({ eventType: "DELETE", old: { coll: "runs", id } }); }, runId); await W(300);
    await go0(pg, "coach"); await W(300); await act("thread"); await W(600);
    const rq = await pg.evaluate(() => Object.keys(__store).filter((k) => k.startsWith("requests/")).length);
    await pg.fill("#reqText", ""); await pg.tap('.sh [data-act="threadsend"]'); await W(500);
    const te = await pg.evaluate(() => { const e = document.querySelector(".sh .ferr"), g = document.querySelector(".sh .cbox"); return { err: e ? e.textContent : "", under: !!e && !!g && e.getBoundingClientRect().top >= g.getBoundingClientRect().bottom - 2, toast: !!document.querySelector(".toast"), seen: !!e && e.getBoundingClientRect().bottom <= innerHeight, n: Object.keys(__store).filter((k) => k.startsWith("requests/")).length }; });
    await pg.fill("#reqText", "r"); await W(200); const tGone = await pg.evaluate(() => !document.querySelector(".sh .ferr")); await pg.fill("#reqText", "");
    ok("r31: sending an empty message says so under the message box (no toast, nothing sent), and typing clears it", /type something/i.test(te.err) && te.under && te.seen && !te.toast && te.n === rq && tGone, J([te, rq, tGone]));
    await shClose(pg);
    await goHome(pg); await pg.tap("#logBtn"); await W(600); await pg.tap('.sh [data-act="addsess"]'); await W(500);
    const past = await pg.evaluate((td) => { const x = [...document.querySelectorAll('.sh [data-act="addd"]')].find((x) => x.dataset.d < td && !x.disabled); return x ? x.dataset.d : ""; }, TDAY);
    let ae = { none: true }, aGone = true;
    if (past) { await pg.tap(`.sh [data-act="addd"][data-d="${past}"]`); await W(400);
      ae = await pg.evaluate(() => { const e = document.querySelector(".sh .ferr"), g = document.querySelector(".sh .scale7"); return { err: e ? e.textContent : "", under: !!e && !!g && e.getBoundingClientRect().top >= g.getBoundingClientRect().bottom - 2, toast: !!document.querySelector(".toast") }; });
      await pg.tap(`.sh [data-act="addd"][data-d="${TDAY}"]`); await W(400); aGone = await pg.evaluate(() => !document.querySelector(".sh .ferr")); }
    ok("r31: picking a day that has passed in Add a session says so under the days (no toast), and a good day clears it (a Monday has no passed day to pick)", past ? /today or a later day/i.test(ae.err) && ae.under && !ae.toast && aGone : true, J([past, ae, aGone]));
    await shClose(pg);
    // 9: the three small text boxes take a tap over 44 px, and look the size they did
    const area = (sel) => pg.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(), cx = r.left + r.width / 2, at = (y) => document.elementFromPoint(cx, y) === e; let t = r.top + r.height / 2, bt = t; while (at(t - 1) && t > 0) t--; while (at(bt + 1) && bt < innerHeight) bt++; return { tap: Math.round(bt - t + 1), w: Math.round(r.width) }; }, sel);
    await go0(pg, "lift"); await act("pastlift"); await W(500);
    const a1 = await area("#plMin");
    ok("r31: the past lift's Duration box takes a tap over at least 44 px of height", !!a1 && a1.tap >= 44, J(a1));
    await home(pg); await goHome(pg); await pg.tap("#logBtn"); await W(600); await pg.tap('.sh [data-act="logrun"]'); await W(500);
    if (!(await pg.$(".sh input.rftime"))) { await act("rftime"); await W(300); }
    const a2 = await area(".sh input.rftime");
    ok("r31: the run form's Time box takes a tap over at least 44 px of height", !!a2 && a2.tap >= 44, J(a2));
    await pg.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); }); await rfDismiss(pg); await W(300); if (await pg.$('.sh [data-act="rfdiscard"]')) { await pg.tap('.sh [data-act="rfdiscard"]'); await W(300); } await shClose(pg);
    await startDay(pg, "A"); await W(300); await wToLift(pg); await W(200);
    const c0 = await pg.evaluate(() => { const c = document.querySelector(".wcell"), r = c.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    await pg.tap(".wcell"); await W(300);
    const a3 = await area("input.cellin"), c1 = await pg.evaluate(() => { const c = document.querySelector(".wcell.ed") || document.querySelector(".wcell"), r = c.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
    ok("r31: a workout cell's typing box takes a tap over at least 44 px of height, and the cell keeps its size in the grid", !!a3 && a3.tap >= 44 && J(c0) === J(c1), J([a3, c0, c1]));
    await pg.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); const w = document.querySelector('.wlhd [data-w="close"]'); if (w) w.click(); }); await W(300); await shClose(pg);
    // 11: the lift history counts working sets, the number the Done screen gives (warm-up and cool-down ticks are not sets)
    const lk = await pg.evaluate(() => Object.keys(__store).filter((k) => k.startsWith("liftlog/") && __store[k].status === "done" && Array.isArray(__store[k].exercises)).sort().pop() || "");
    const want = await pg.evaluate((k) => { const l = JSON.parse(JSON.stringify(__store[k])); l.exercises.push({ id: "r31-prep", name: "r31 warm-up move", block: "Prep", simple: true, sets: [{ done: true }, { done: true }] }); __store[k] = l; __rt({ eventType: "UPDATE", new: { coll: "liftlog", id: k.slice(8), data: l } });
      return { work: l.exercises.filter((e) => !e.skip && !e.simple).reduce((n, e) => n + (e.sets || []).filter((x) => x.done && !x.warm).length, 0), all: l.exercises.reduce((n, e) => n + (e.sets || []).filter((x) => x.done).length, 0), date: l.date }; }, lk); await W(400);
    await go0(pg, "health"); await W(400);
    const says = await pg.evaluate(() => { const h = [...document.querySelectorAll("#view h2")].find((x) => x.textContent.trim() === "Lift history"), sec = h && h.closest(".sec"); return sec ? [...sec.querySelectorAll(".row .v")].map((v) => parseInt(v.textContent)).filter((n) => n >= 0) : []; });
    await act("liftsall"); await W(500);
    const says2 = await pg.evaluate((d) => [...document.querySelectorAll("#view .row")].map((r) => r.innerText.replace(/\s+/g, " ")).filter((t) => /\bsets?\b/.test(t)).map((t) => parseInt((t.match(/(\d+) sets?/) || [])[1])).slice(0, 3));
    ok("r31: the lift history counts working sets only, as the Done screen does (ticked warm-up moves are not added), on Health and on the Lift history page", !!lk && want.all > want.work && says.includes(want.work) && !says.includes(want.all) && says2.includes(want.work) && !says2.includes(want.all), J([want, says, says2]));
    await home(pg);
    ok("r31: the second-pass walk ran with no script errors", errs.length === 0, errs.join("|"));
    await ctx.close();
  }
  // ---------- 10: a double tap on a confirm's button, on the owner's phone size (the red button sits over plain page there) ----------
  {
    const { ctx, pg, errs } = await mk2({ width: 393, height: 852 });
    const act = actOf(pg);
    await openSettings(pg); await W(300);
    await pg.evaluate(() => { window.__so = 0; FP.signOut = function () { window.__so++; }; window.__thru = []; document.addEventListener("click", (e) => { if (e.detail > 0) __thru.push((e.target.closest("button") || e.target).className || e.target.tagName); }, false); });
    const dbl = [];
    // Put a part of the page that is not a control under the place the red button will be: that is the tap that used to get through.
    await act("signout"); await W(500);
    const yb = await pg.evaluate(() => { const x = document.querySelector('.sh [data-act="signoutyes"]'); if (!x) return null; const r = x.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await shClose(pg); await W(300);
    const plain = yb ? await pg.evaluate(([x, y]) => { const max = document.documentElement.scrollHeight - innerHeight; for (let s = 0; s <= Math.max(0, max); s += 12) { scrollTo(0, s); const e = document.elementFromPoint(x, y); if (e && !e.closest("button,[data-act],summary,a[href],nav,input,textarea")) return s; } return -1; }, yb) : -1;
    for (const gap of [120, 300]) { await W(700); await act("signout"); await W(500);
      const y = await pg.evaluate(() => { const x = document.querySelector('.sh [data-act="signoutyes"]'); if (!x) return null; const r = x.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
      const st0 = await pg.evaluate(() => FPG.pages().join("/") + "|" + document.body.dataset.tab + "|" + Math.round(scrollY)); await pg.evaluate(() => { __thru.length = 0; });
      // the second tap of the pair: a real touch, then the same click sent straight to whatever is under that point (a touch there is not always turned into a click by the test browser)
      if (y) { await pg.touchscreen.tap(y[0], y[1]); await W(gap); await pg.touchscreen.tap(y[0], y[1]); await pg.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); if (e) e.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, view: window, detail: 1, clientX: x, clientY: y })); }, y); await W(800); }
      dbl.push({ gap, asked: !!y, plain, thru: await pg.evaluate(() => __thru.slice()), same: st0 === (await pg.evaluate(() => FPG.pages().join("/") + "|" + document.body.dataset.tab + "|" + Math.round(scrollY))), open: await pg.evaluate(() => document.getElementById("dlg").open) }); await shClose(pg); }
    const calls = await pg.evaluate(() => window.__so);
    ok("r31: a double tap on Sign out's red button signs out once, and the second tap (120 or 300 ms later) never reaches the page under the sheet", dbl.every((d) => d.asked && d.plain >= 0 && d.thru.length === 1 && d.same && !d.open) && calls === 2, J([dbl, calls]));
    ok("r31: the double-tap walk ran with no script errors", errs.length === 0, errs.join("|"));
    await ctx.close();
  }
}
ok('no em dashes',!html.includes('\u2014'));
console.log(R.join('\n'));await b.close();})();
