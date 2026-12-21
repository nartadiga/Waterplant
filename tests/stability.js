// v1.3.0 item 1: data stability and safety — IndexedDB store guarantee, persistent storage, LOCAL dates, durable lot sequence,
// cancelBatch keeping expiry dates, multi-tab warning, XSS escaping across every screen, no silent empty catch blocks.
const {chromium}=require('playwright');const path=require('path');const fs=require('fs');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const DB='IdealCleanEnterpriseIDB_v20';
const idbInfo=()=>new Promise(r=>{const q=indexedDB.open('IdealCleanEnterpriseIDB_v20');q.onsuccess=()=>{const d=q.result;const o={ver:d.version,stores:[...d.objectStoreNames]};d.close();r(o)};q.onerror=()=>r({err:String(q.error)})});
(async()=>{
 const b=await chromium.launch();
 // ---------- 1) IndexedDB: store guaranteed, also over a database that lacks it
 {
  const ctx=await b.newContext();const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto('file://'+FILE);await p.waitForTimeout(900);
  await p.evaluate(()=>{db.settings.stamp='s1';saveDB()});await p.waitForTimeout(600);
  const i=await p.evaluate(idbInfo);
  const has=await p.evaluate(()=>new Promise(r=>{const q=indexedDB.open('IdealCleanEnterpriseIDB_v20');q.onsuccess=()=>{const d=q.result;const g=d.transaction('app_state','readonly').objectStore('app_state').get('latest_db');g.onsuccess=()=>{const v=g.result;d.close();r(!!v)};g.onerror=()=>{d.close();r(false)}};q.onerror=()=>r(false)}));
  ok(i.stores&&i.stores.includes('app_state')&&has,'fresh start: the app_state store exists and holds the saved copy (IndexedDB v'+i.ver+')');
  ok(errs.length===0,'no page errors on a fresh start');
  await ctx.close();
 }
 for(const [ver,label] of [[2,'same version (2)'],[7,'a HIGHER version (7)']]){
  const ctx=await b.newContext();
  await ctx.addInitScript(`(function(){try{var q=indexedDB.open('${DB}',${ver});q.onupgradeneeded=function(){q.result.createObjectStore('legacy_junk')};q.onsuccess=function(){q.result.close()};q.onerror=function(){}}catch(e){}})()`);
  const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto('file://'+FILE);await p.waitForTimeout(1500);
  await p.evaluate(()=>{db.settings.stamp='s2';saveDB()});await p.waitForTimeout(800);
  const i=await p.evaluate(idbInfo);
  const has=await p.evaluate(()=>new Promise(r=>{const q=indexedDB.open('IdealCleanEnterpriseIDB_v20');q.onsuccess=()=>{const d=q.result;if(!d.objectStoreNames.contains('app_state')){d.close();r(false);return}const g=d.transaction('app_state','readonly').objectStore('app_state').get('latest_db');g.onsuccess=()=>{const v=g.result;d.close();r(!!v)};g.onerror=()=>{d.close();r(false)}};q.onerror=()=>r(false)}));
  ok(i.stores&&i.stores.includes('app_state')&&i.stores.includes('legacy_junk')&&i.ver>ver-1&&has,'an existing database at '+label+' WITHOUT app_state is upgraded in place: store created, old store kept, copy saved (v'+i.ver+')');
  ok(errs.length===0,'no page errors over that database');
  await ctx.close();
 }
 // ---------- 2) persistent storage requested
 {
  const ctx=await b.newContext();
  await ctx.addInitScript(`try{navigator.storage.persist=function(){window.__persistCalls=(window.__persistCalls||0)+1;return Promise.resolve(true)}}catch(e){}`);
  const p=await ctx.newPage();await p.goto('file://'+FILE);await p.waitForTimeout(900);
  const r=await p.evaluate(()=>({calls:window.__persistCalls||0,flag:window.__icStoragePersisted}));
  ok(r.calls>=1&&r.flag===true,'navigator.storage.persist() is requested at start and the result is kept ('+r.calls+' call)');
  await ctx.close();
 }
 // ---------- 3) dates use the LOCAL clock (fixed instant 2026-12-31 22:30 UTC)
 for(const [tz,expect] of [['Asia/Beirut','2027-01-01'],['America/Los_Angeles','2026-12-31'],['Pacific/Kiritimati','2027-01-01']]){
  const ctx=await b.newContext({timezoneId:tz,locale:'ar'});
  await ctx.addInitScript(`(function(){var R=Date,F=Date.UTC(2026,11,31,22,30);function D(){if(arguments.length===0)return new R(F);var a=[null].concat([].slice.call(arguments));return new (Function.prototype.bind.apply(R,a))}D.prototype=R.prototype;D.now=function(){return F};D.UTC=R.UTC;D.parse=R.parse;window.Date=D})()`);
  const p=await ctx.newPage();await p.goto('file://'+FILE);await p.waitForTimeout(900);
  const r=await p.evaluate(()=>{showTab('invoice');return {t:today(),utc:new Date().toISOString().slice(0,10),inv:document.getElementById('invDate').value,lot:nextLotNumber(today())}});
  ok(r.t===expect&&r.inv===expect&&r.lot.indexOf('LOT-'+expect.replace(/-/g,''))===0,tz+': today() = '+r.t+' (UTC date would be '+r.utc+'); the invoice date and the lot number use it too');
  await ctx.close();
 }
 // ---------- main page for the rest
 const ctx=await b.newContext({viewport:{width:1400,height:1000}});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);await p.evaluate(()=>{window.uiConfirm=async()=>true;window.print=()=>{}});
 // 4) lot sequence survives cancelBatch and a reload
 const L=await p.evaluate(async()=>{
  const d='2026-12-21';db.batches=[];const a=nextLotNumber(d);db.batches.push({id:'b1',fid:db.formulas[0].id,lot:a,name:'x',qty:10,sold:0,used:[],st:'quarantine',date:d,steps:[]});
  const c=nextLotNumber(d);db.batches.push({id:'b2',fid:db.formulas[0].id,lot:c,name:'y',qty:10,sold:0,used:[],st:'quarantine',date:d,steps:[]});
  await cancelBatch('b2');const after=nextLotNumber(d);const seq=Object.assign({},db.settings.lotSeq);saveDB();return {a,c,after,seq,n:db.batches.length}});
 ok(L.a.endsWith('-001')&&L.c.endsWith('-002')&&L.after.endsWith('-003')&&L.n===1,'lot numbers never repeat after a cancelled batch: 001, 002, (cancel 002) → next is 003 ('+L.after+')');
 await p.reload();await p.waitForTimeout(900);
 const L2=await p.evaluate(()=>({seq:db.settings.lotSeq&&db.settings.lotSeq['20261221'],next:nextLotNumber('2026-12-21')}));
 ok(L2.seq===3&&L2.next.endsWith('-004'),'the counter is stored in the data and survives a reload (next = 004)');
 await p.evaluate(()=>{window.uiConfirm=async()=>true;window.print=()=>{}});
 // 5) cancelBatch keeps expiry dates and original lot numbers
 const X=await p.evaluate(async()=>{
  const m=db.materials[0];m.alwaysAvail=false;m.lots=[{lot:'AA',exp:'2027-03-31',qty:6},{lot:'BB',exp:'2028-01-15',qty:5}];m.stock=11;
  const used=consume(m,8);const mid={stock:m.stock,lots:m.lots.map(l=>l.lot+'|'+l.exp+'|'+l.qty)};
  db.batches.push({id:'bx',fid:db.formulas[0].id,lot:'LOT-X',name:'z',qty:8,sold:0,used:[{id:m.id,n:8,lots:used}],st:'quarantine',date:'2026-12-21',steps:[]});
  await cancelBatch('bx');return {used,mid,stock:m.stock,lots:m.lots.map(l=>l.lot+'|'+l.exp+'|'+l.qty).sort()}});
 ok(X.stock===11&&X.lots.join()==='AA|2027-03-31|6,BB|2028-01-15|5','cancelBatch returns the material to the SAME lots with their ORIGINAL expiry dates (AA 6 → 2027-03-31, BB 5 → 2028-01-15)');
 // 6) multi-tab warning
 const T=await p.evaluate(()=>{const o={};window.dispatchEvent(new StorageEvent('storage',{key:'some-other-app-key',newValue:'1'}));o.other=!!document.getElementById('icStaleBanner');
  window.dispatchEvent(new StorageEvent('storage',{key:KEY,newValue:'{}'}));window.dispatchEvent(new StorageEvent('storage',{key:KEY,newValue:'{}'}));
  const bn=document.querySelectorAll('#icStaleBanner');o.n=bn.length;o.alert=bn[0]&&bn[0].getAttribute('role');o.txt=bn[0]&&bn[0].textContent;o.flag=window.__icStaleTab;return o});
 ok(!T.other&&T.n===1&&T.alert==='alert'&&/تبويب|نافذة/.test(T.txt)&&T.flag===true,'a change to the data from another tab shows ONE clear alert banner with a reload button (an unrelated key does not)');
 await p.reload();await p.waitForTimeout(900);await p.evaluate(()=>{window.uiConfirm=async()=>true;window.print=()=>{}});
 // 7) XSS across every screen
 const XS=await p.evaluate(async()=>{
  window.__xss=0;const P1='<img src=x onerror="window.__xss++">',P2='"><svg onload="window.__xss++"></svg>',P3="'';<script>window.__xss++<\/script>";
  const f=db.formulas.find(x=>!x.referenceOnly)||db.formulas[0];f.name='F'+P1;f.notes=P2+P3;f.type='T'+P1;
  const m=db.materials[0];m.name='M'+P1;m.supplier=P2;m.category=db.materials[0].category;
  db.customers=[{id:'cx',name:'C'+P1,type:'تجزئة',phone:P2,note:P3},{id:'cy',name:'D'+P2,type:'جملة'}];
  db.suppliers=[{id:'s1',name:'S'+P1,phone:P2,note:P3}];
  db.batches=[{id:'bb',fid:f.id,lot:'L'+P1,name:'B'+P2,qty:50,sold:0,custody:0,used:[],st:'released',date:'2026-12-21',steps:[],cost:50}];
  db.expensesList=[{id:'e1',date:'2026-12-21',title:'E'+P1,cat:'C'+P2,amt:5}];
  db.sales=[];db.invoices=[];
  const R=icRepSave({name:'R'+P1,model:'A',commissionPct:5,phone:P2});
  db.vanLoads=[{id:'v1',no:'VL'+P1,date:'2026-12-21',repId:R.id,repName:'R'+P1,model:'A',cid:R.cid,status:'loaded',lines:[{kind:'product',ref:f.id,name:'N'+P2,unit:'base',qty:1,factor:1,baseQty:1,batchId:'bb',lot:'L'+P1,basis:'L',price:1}],loadedUSD:1,note:P3}];
  db.settings.brand=db.settings.brand||{};try{db.settings.brand.name='Brand'+P1}catch(e){}
  saveDB();renderAll();
  // an invoice and a quote through the real flow
  showTab('invoice');icInvReset();icInvLines=[{batchId:'bb',unit:'base',qty:'2',price:'3',auto:false}];icInvRenderLines();document.getElementById('invCust').value='cx';document.getElementById('invNote').value=P1+P2;icInvRecalc();
  const inv=await icInvSave();
  const tabs=[...document.querySelectorAll('section.tab')].map(s=>s.id);const seen=[];
  for(const t of tabs){try{showTab(t);renderAll();seen.push(t)}catch(e){seen.push(t+'!'+e.message)}}
  const pa=document.getElementById('printArea');
  try{showTab('invoice');icInvList();pa.innerHTML=icInvoiceHtml(db.invoices[0],'a4')}catch(e){seen.push('print!'+e.message)}
  try{pa.innerHTML=icDist.sheet(db.vanLoads[0],false)}catch(e){seen.push('sheet!'+e.message)}
  try{showTab('suppliers');}catch(e){}
  const bad=document.querySelectorAll('img[src="x"],[onerror],[onload],svg[onload]').length;
  const scripts=[...document.querySelectorAll('script')].filter(s=>/__xss/.test(s.textContent)).length;
  await new Promise(r=>setTimeout(r,300));
  return {xss:window.__xss,bad,scripts,tabs:tabs.length,seen:seen.filter(x=>x.indexOf('!')>0),inv:!!inv}});
 ok(XS.inv&&XS.tabs>=25&&XS.seen.length===0,'every one of '+XS.tabs+' screens (plus invoice and distribution print sheets) renders with hostile names without a script error '+XS.seen.join('|'));
 ok(XS.xss===0&&XS.bad===0&&XS.scripts===0,'XSS: <img onerror>, <svg onload> and <script> payloads in customers, suppliers, materials, formulas, batches, invoices, reps, loads, expenses never execute or become elements');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 // ---------- 8) no silent empty catch blocks anywhere in the shipped source
 const files=[FILE];const walk=d=>fs.readdirSync(d,{withFileTypes:true}).forEach(e=>{const f=path.join(d,e.name);if(e.isDirectory())walk(f);else if(/\.js$/.test(e.name))files.push(f)});
 walk(path.join(__dirname,'..','src'));
 const re=/catch\s*(\(\s*\w*\s*\))?\s*\{\s*\}/g;let empties=[];
 files.forEach(f=>{const t=fs.readFileSync(f,'utf8');let m,n=0;while((m=re.exec(t)))n++;if(n)empties.push(path.basename(f)+':'+n)});
 ok(empties.length===0,'no empty catch blocks left in IdealClean.html or src/ (every failure is logged or reported)'+(empties.length?' → '+empties.join(','):''));
 console.log(`stability: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
