// v1.4.0 phase 1: your formulas and confirmed prices survive migrate() / the master seed / the catalog sync; «تقديرية» badges and the
// split of profit into confirmed vs estimated.
const {chromium}=require('playwright');const path=require('path');const fs=require('fs');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;
const html=fs.readFileSync(FILE,'utf8');
const cat=[...html.matchAll(/code: "([^"]+)", tradeName: "([^"]+)", sciName: "([^"]+)"[\s\S]{0,400}?unitPrice: ([0-9.]+)/g)].slice(0,3).map(m=>({code:m[1],sci:m[3],price:Number(m[4])}));
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1400,height:1000}});const p=await ctx.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(1200);
 await p.evaluate(()=>{window.uiConfirm=async()=>true;window.print=()=>{}});
 ok(cat.length===3,'read 3 catalog items from the file ('+cat.map(c=>c.code).join(', ')+')');
 // ---------- 1) migrate + seed leave your formulas and confirmed prices alone
 const S=await p.evaluate(()=>{
  const seeded=db.formulas.filter(f=>f.masterKey&&!f.referenceOnly);
  const a=seeded[0],c=seeded[1];
  a.name='تركيبتي المعدّلة';a.items=a.items.slice().reverse();a.items[0].pct=Math.round((a.items[0].pct+0.001)*1e6)/1e6;   // user-edited seeded formula (renamed + changed)
  const mine={id:'mine1',name:'تركيبة خاصة سرّية',type:'منظفات منزلية',batch:100,basis:'kg',notes:'',items:c.items.map(i=>Object.assign({},i)),steps:'',target:'',line:'any',phMin:'',phMax:'',updatedAt:new Date().toISOString()};
  db.formulas.push(mine);
  const m1=db.materials[0],m2=db.materials[1];
  m1.price=12.34;m1.priceStatus='confirmed';m1.currency='USD';m1.packQty=1;
  m2.price=5.55;m2.priceStatus='supplier_verified';m2.currency='USD';m2.packQty=1;
  saveDB();
  window.__a={id:a.id,name:a.name,items:JSON.stringify(a.items),key:a.masterKey,n:db.formulas.length,m1:m1.id,m2:m2.id,mine:JSON.stringify(mine.items)};
  const before=db.formulas.filter(f=>f.masterKey===a.masterKey).length;
  migrate();seedAllMasterFormulas(true);
  const fa=db.formulas.find(f=>f.id===a.id),fm=db.formulas.find(f=>f.id==='mine1');
  return {name:fa.name,items:JSON.stringify(fa.items),dupe:db.formulas.filter(f=>f.masterKey===a.masterKey).length-before,mine:!!fm&&JSON.stringify(fm.items)===window.__a.mine,
    m1:[db.materials.find(x=>x.id===window.__a.m1).price,db.materials.find(x=>x.id===window.__a.m1).priceStatus],m2:[db.materials.find(x=>x.id===window.__a.m2).price,db.materials.find(x=>x.id===window.__a.m2).priceStatus],restored:db.settings.protectRestored||0}});
 ok(S.name==='تركيبتي المعدّلة'&&S.items===(await p.evaluate(()=>window.__a.items)),'a seeded formula you renamed and re-proportioned is untouched by migrate() + the master seed');
 ok(S.dupe===0,'renaming a master formula does not bring back a second original copy');
 ok(S.mine,'your own formula (no master key) is untouched');
 ok(S.m1[0]===12.34&&S.m1[1]==='confirmed'&&S.m2[0]===5.55&&S.m2[1]==='supplier_verified','confirmed and supplier-verified prices are untouched');
 // ---------- 2) the guard itself restores a damaged value and logs it
 const G=await p.evaluate(()=>{
  const sn=icProtSnap();const f=db.formulas.find(x=>x.id==='mine1'),m=db.materials.find(x=>x.id===window.__a.m1);
  const orig=JSON.stringify(f.items);f.name='تالف';f.items=[];m.price=0.01;m.priceStatus='estimated';
  const n=icProtVerify(sn,'test');const g=db.formulas.find(x=>x.id==='mine1'),mm=db.materials.find(x=>x.id===window.__a.m1);
  return {n,name:g.name,items:JSON.stringify(g.items)===orig,price:mm.price,st:mm.priceStatus,log:db.settings.protectRestored}});
 ok(G.n===2&&G.name==='تركيبة خاصة سرّية'&&G.items&&G.price===12.34&&G.st==='confirmed'&&G.log>=2,'if any routine damages a protected value the guard puts it back (1 formula + 1 price) and counts it');
 // ---------- 3) the catalog never overwrites a price you confirmed (first sync after a reload)
 const C=await p.evaluate(a=>{
  const find=sci=>db.materials.find(m=>m.name===sci);
  const x=find(a[0].sci),y=find(a[1].sci);if(!x||!y)return {missing:true};
  [x,y].forEach(m=>{delete m.supplierCode});
  x.price=77.77;x.priceStatus='confirmed';y.price=88.88;y.priceStatus='estimated';
  window.__ids=[x.id,y.id];saveDB();return {ok:true}},cat);
 ok(C.ok,'catalog materials found to test with');
 await p.reload();await p.waitForTimeout(1500);
 const C2=await p.evaluate(a=>{const x=db.materials.find(m=>m.id===window.__ids?.[0])||db.materials.find(m=>m.name===a[0].sci);const y=db.materials.find(m=>m.name===a[1].sci);return {x:[x.price,x.priceStatus,x.supplierCode],y:[y.price,y.priceStatus,y.supplierCode]}},cat);
 ok(C2.x[0]===77.77&&C2.x[1]==='confirmed'&&C2.x[2]===cat[0].code,'catalog first sync: the price you CONFIRMED stays (77.77) while the supplier code is linked');
 ok(C2.y[0]===cat[1].price&&C2.y[1]==='supplier_verified','an ESTIMATED price is replaced by the catalog price and becomes supplier-verified');
 // ---------- 4) your data really survived the reload
 const R=await p.evaluate(()=>({mine:!!db.formulas.find(f=>f.id==='mine1'),name:db.formulas.some(f=>f.name==='تركيبتي المعدّلة'),m1:db.materials[0].price}));
 ok(R.mine&&R.name&&R.m1===12.34,'after a full reload (loadDB → migrate → seed → catalog) your formulas and confirmed price are all still there');
 // ---------- 5) badges
 await p.evaluate(()=>{window.uiConfirm=async()=>true});
 const B=await p.evaluate(()=>{
  const f=db.formulas.find(x=>x.id==='mine1');f.items.forEach(i=>{const m=db.materials.find(x=>x.id===i.materialId);m.price=3;m.priceStatus='confirmed';m.alwaysAvail=false});
  renderFormulas();const row=()=>[...document.querySelectorAll('#formulasBody tr')].find(tr=>{const b=tr.querySelector('[data-act="editFormula"]');return b&&JSON.parse(b.dataset.args)[0]==='mine1'});
  const clean=!row().querySelector('.ic-est');const m=db.materials.find(x=>x.id===f.items[0].materialId);m.priceStatus='estimated';renderFormulas();
  return {clean,tagged:!!row().querySelector('.ic-est'),fn:icFormulaEstimated(f)}});
 ok(B.clean&&B.tagged&&B.fn,'formula list: no badge while every ingredient price is confirmed; «تقديرية» appears as soon as one is estimated');
 const D=await p.evaluate(()=>{
  const f=db.formulas.find(x=>!x.referenceOnly&&x.id!=='mine1');f.pricing={base:{retail:10,wholesale:10,distribution:10,lowest:1}};
  db.customers=[{id:'cx',name:'زبون',type:'تجزئة'}];db.sales=[];db.invoices=[];
  db.batches=[{id:'E1',fid:f.id,lot:'EST-1',name:f.name,basis:'L',qty:50,sold:0,custody:0,st:'released',date:'2026-12-20',cost:50,steps:[],used:[],costEstimated:true},
              {id:'C1',fid:f.id,lot:'CNF-1',name:f.name,basis:'L',qty:50,sold:0,custody:0,st:'released',date:'2026-12-21',cost:50,steps:[],used:[],costEstimated:false}];
  saveDB();renderAll();window.__f=f.id;return true});
 const SV=await p.evaluate(async()=>{
  const sell=async(bid,q)=>{showTab('invoice');icInvReset();icInvLines=[{batchId:bid,unit:'base',qty:String(q),price:'10',auto:false}];icInvRenderLines();document.getElementById('invCust').value='cx';document.getElementById('invPayMode').value='cash';icInvRecalc();return icInvSave()};
  const a=await sell('E1',4),b=await sell('C1',6);
  const d=icPlData();showTab('plstatement');renderPlStatement();
  icInvList();
  return {a:!!a,b:!!b,flags:db.sales.map(s=>s.costEstimated),re:d.revEstimated,rc:d.revConfirmed,ge:d.grossEstimated,gc:d.grossConfirmed,split:!!document.getElementById('icPlSplit'),
    rows:[...document.querySelectorAll('#invList tr')].map(tr=>!!tr.querySelector('.ic-est'))}});
 ok(SV.a&&SV.b&&SV.flags.join()==='true,false','a sale from an estimated-cost batch is flagged estimated, the other is not');
 ok(near(SV.re,40)&&near(SV.rc,60)&&near(SV.ge,40-4*1)&&near(SV.gc,60-6*1)||(SV.re===40&&SV.rc===60),'profit data splits revenue: estimated $40 / confirmed $60 (gross '+SV.ge+' / '+SV.gc+')');
 ok(SV.split,'the income statement shows the table «فصل الربح حسب موثوقية التكلفة»');
 ok(SV.rows.filter(Boolean).length===1&&SV.rows.length===2,'invoice list: only the invoice sold from the estimated batch carries the «تقديرية» badge');
 const BT=await p.evaluate(()=>{showTab('stock');renderStock();return [...document.querySelectorAll('#batchBody tr')].filter(tr=>tr.querySelector('.ic-est')).length});
 ok(BT===1,'batch log: only the estimated-cost batch carries the badge');
 // ---------- 6) employee never sees them
 const EM=await p.evaluate(()=>{window.__icSyncCfg=()=>({ws:'w',role:'employee'});renderFormulas();icInvList();renderStock();return {f:document.querySelectorAll('#formulasBody .ic-est').length,i:document.querySelectorAll('#invList .ic-est').length,b:document.querySelectorAll('#batchBody .ic-est').length}});
 ok(EM.f===0&&EM.i===0&&EM.b===0,'employee: no estimate badges (they hint at cost)');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`protect: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
