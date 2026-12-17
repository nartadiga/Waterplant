// Phase S1: auto tier by customer type, FIFO by product, per-item bonus (10+1), WhatsApp paste, migration.
const {chromium}=require('playwright');const path=require('path'),fs=require('fs');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1400,height:900}});const p=await ctx.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(800);
 // seed: 1 formula with pricing + 3 batches (old first), 2 customers
 const S=await p.evaluate(()=>{
  const f=db.formulas.find(x=>!x.referenceOnly)||db.formulas[0];
  f.name='جل غسيل اختبار';f.basis='kg';f.pricing={base:{retail:10,wholesale:8,distribution:6,lowest:5}};
  db.batches=[];
  const mk=(lot,date,q)=>({id:uid(),fid:f.id,lot,name:f.name,basis:'kg',qty:q,sold:0,st:'released',date,cost:2*q,steps:[]});
  db.batches.push(mk('L-OLD','2025-01-01',5),mk('L-MID','2025-02-01',5),mk('L-NEW','2025-03-01',50));
  db.customers=[{id:'c1',name:'محل مفرق',type:'تجزئة'},{id:'c2',name:'تاجر جملة',type:'جملة'},{id:'c3',name:'موزع',type:'موزع'}];
  saveDB();renderAll();showTab('invoice');icInvInit();
  return {fid:f.id};
 });
 // 1) tier follows customer type
 const tier=async c=>{await p.selectOption('#invCust',c);return p.$eval('#invTier',e=>e.value)};
 ok(await tier('c1')==='retail','retail customer -> retail tier');
 ok(await tier('c2')==='wholesale','wholesale customer -> wholesale tier');
 ok(await tier('c3')==='distribution','distributor -> distribution tier');
 // 2) FIFO split: 8 kg => 5 from OLD, 3 from MID
 await p.selectOption('#invPickProd',S.fid);await p.fill('#invPickQty','8');await p.click('#invoice >> text=+ إضافة >> nth=0');
 let L=await p.evaluate(()=>icInvLines.map(l=>({lot:db.batches.find(b=>b.id===l.batchId).lot,q:+l.qty,bonus:!!l.bonus,price:l.price})));
 ok(L.length===2&&L[0].lot==='L-OLD'&&L[0].q===5&&L[1].lot==='L-MID'&&L[1].q===3,'FIFO: 8 kg split 5 (oldest) + 3 (next)');
 ok(L.every(x=>x.price==='6'),'price auto-filled from customer tier (distribution=6)');
 // manual edit still possible
 await p.fill('#invLines tr[data-i="0"] [data-f="price"]','7');
 ok(await p.evaluate(()=>icInvLines[0].price==='7'&&icInvLines[0].auto===false),'manual price edit still works');
 // 3) bonus 10+1
 await p.evaluate(fid=>{db.formulas.find(f=>f.id===fid).bonus={buy:10,free:1};saveDB();icInvRenderPicker()},S.fid);
 await p.evaluate(()=>icInvReset());await p.selectOption('#invCust','c2');
 await p.selectOption('#invPickProd',S.fid);await p.fill('#invPickQty','20');await p.click('#invoice >> text=+ إضافة >> nth=0');
 const bl=await p.evaluate(()=>icInvLines.filter(l=>l.bonus).map(l=>({q:+l.qty,price:l.price})));
 ok(bl.length>=1&&bl.reduce((a,x)=>a+x.q,0)===2&&bl.every(x=>x.price==='0'),'20 kg with 10+1 -> 2 free kg at price 0');
 const cmp=await p.evaluate(()=>{const c=icInvCompute();const free=c.lines.filter(l=>l.bonus);return {gross:c.gross,cost:c.cost,freeCost:free.reduce((a,l)=>a+(l.cost||0),0),freeGross:free.reduce((a,l)=>a+l.gross,0),belowCost:free.some(l=>l.belowCost)}});
 ok(cmp.freeGross===0&&cmp.freeCost>0&&Math.abs(cmp.cost-22*2)<1e-6,'bonus cost (2/kg x 22 kg) is included in invoice cost; free lines have 0 revenue');
 ok(!cmp.belowCost,'bonus lines do not trigger the below-cost warning');
 // changing qty re-syncs bonus
 await p.fill('#invLines tr[data-i="2"] [data-f="qty"]','5');await p.dispatchEvent('#invLines tr[data-i="2"] [data-f="qty"]','change');
 ok(await p.evaluate(()=>icInvLines.filter(l=>l.bonus).reduce((a,l)=>a+(+l.qty),0))===1,'bonus re-syncs after quantity edit (third line 10->5 kg gives 15 paid -> 1 free)');
 // save: bonus recorded as zero-revenue sale with cost
 await p.evaluate(()=>{icInvReset()});await p.selectOption('#invCust','c2');
 await p.selectOption('#invPickProd',S.fid);await p.fill('#invPickQty','10');await p.click('#invoice >> text=+ إضافة >> nth=0');
 const before=await p.evaluate(()=>({sales:db.sales.length,inv:(db.invoices||[]).length,sold:db.batches.reduce((a,b)=>a+b.sold,0)}));
 const inv=await p.evaluate(async()=>{const i=await icInvSave();return i?{no:i.no,lines:i.lines.map(l=>({bonus:!!l.bonus,rev:l.lineRev,q:l.baseQty})),net:i.netUSD}:null});
 const after=await p.evaluate(()=>({sales:db.sales.length,inv:(db.invoices||[]).length,sold:db.batches.reduce((a,b)=>a+b.sold,0),bonusSale:db.sales.filter(s=>s.bonus).map(s=>({rev:s.rev,cost:s.cost,qty:s.qty}))}));
 ok(inv&&after.inv===before.inv+1,'invoice with bonus saved');
 ok(after.sold-before.sold===11,'stock deducted for paid (10) + free (1) kg');
 ok(after.bonusSale.length===1&&after.bonusSale[0].rev===0&&after.bonusSale[0].cost>0,'bonus sale: revenue 0, cost > 0 (reduces net profit)');
 // 4) WhatsApp paste
 await p.evaluate(()=>{db.formulas.find(f=>f.name==='جل غسيل اختبار').bonus=undefined;delete db.formulas.find(f=>f.name==='جل غسيل اختبار').bonus;icInvReset()});
 await p.click('text=📋 لصق طلب واتساب');
 await p.fill('#invPasteTxt','- 4 كيلو جل غسيل\nجل غسيل x2\nمنتج غير موجود 3\nكلام بدون كمية');
 const r=await p.evaluate(()=>icInvParsePaste());
 ok(r.ok===2&&r.bad===2,'paste: 2 lines understood, 2 reported as not understood');
 ok(await p.evaluate(()=>icInvLines.filter(l=>!l.bonus&&l.batchId).reduce((a,l)=>a+(+l.qty),0))>=6,'paste lines became draft invoice lines (qty 6 total)');
 // 5) migration: old data without new fields loads fine; invalid bonus dropped
 const mig=await p.evaluate(()=>{const f=db.formulas[0];f.bonus={buy:0,free:3};const g=db.formulas[1];g.bonus={buy:'12',free:'2'};migrate();return {a:f.bonus,b:g.bonus}});
 ok(mig.a===undefined&&mig.b&&mig.b.buy===12&&mig.b.free===2,'migration drops invalid bonus rules and normalises valid ones');
 ok(errs.length===0,'no page errors '+(errs[0]||''));
 console.log(pass+' passed, '+fail+' failed');await b.close();process.exit(fail?1:0);
})();
