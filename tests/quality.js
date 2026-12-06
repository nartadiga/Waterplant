// Phase S3: QC per batch + auto-block, recall/trace, yield, expiry, GHS label + SDS, water balance, migration.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1400,height:900}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(800);
 await p.evaluate(()=>{window.printDoc=function(t,m,h){window.__printed=h};window.uiPrompt=async()=>'عيب في الجودة';window.uiConfirm=async()=>true});
 const S=await p.evaluate(()=>{
  const f=db.formulas.find(x=>!x.referenceOnly&&x.basis==='kg')||db.formulas[0];
  f.name='منظف اختبار';f.basis='kg';f.phMin='6';f.phMax='8';f.densMin='1.00';f.densMax='1.10';f.target='';f.pricing={base:{retail:10,wholesale:10,distribution:10,lowest:1}};
  const water=db.materials.find(m=>/ماء/.test(m.name));
  const other=db.materials.find(m=>m!==water);
  const mk=(lot,exp)=>({id:uid(),fid:f.id,lot,name:f.name,basis:'kg',qty:100,sold:0,st:'quarantine',date:'2026-01-01',cost:100,steps:[],qc:null,rel:null,used:[{id:other.id,n:5,lots:[{lot:'RAW-77',q:5,exp:'2027-01-01'}]}],exp:exp||'2030-01-01',recalled:false});
  db.batches=[mk('QA-1'),mk('QA-2'),mk('QA-3','2020-01-01')];db.sales=[];db.invoices=[];db.recalls=[];db.qc=[];
  db.customers=[{id:'c1',name:'عميل أول',type:'جملة',phone:'03111222'},{id:'c2',name:'عميل ثانٍ',type:'جملة',phone:'70333444'}];
  saveDB();renderAll();return {fid:f.id,ids:db.batches.map(x=>x.id),wid:water&&water.id,oid:other.id};
 });
 const qc=async(id,ph,vi,den,am)=>p.evaluate(a=>{curB=a.id;renderMbr();const set=(i,v)=>{document.getElementById(i).value=v};set('qph',a.ph);set('qvi',a.vi);set('qden',a.den);set('qam',a.am);saveQc();return {qc:db.batches.find(x=>x.id===curB).qc}},{id,ph,vi,den,am});
 // density out of range -> rejected, release blocked
 let r=await qc(S.ids[0],7,30,1.5,'');
 ok(r.qc&&r.qc.verdict==='rejected'&&r.qc.dOK===false,'density outside formula limits -> QC verdict rejected');
 await p.evaluate(()=>{document.getElementById('rby').value='مدير';decide('released')});
 ok(await p.evaluate(id=>db.batches.find(x=>x.id===id).st,S.ids[0])==='quarantine','rejected QC blocks release');
 // good QC
 r=await qc(S.ids[1],7,30,1.05,'');
 ok(r.qc&&r.qc.verdict==='accepted'&&r.qc.dOK===true&&r.qc.den===1.05,'in-range pH/density -> accepted');
 ok(await p.evaluate(id=>db.qc.find(x=>x.batchId===id).density,S.ids[1])===1.05,'measured density stored in QC log');
 await p.evaluate(()=>{document.getElementById('rby').value='مدير';decide('released')});
 ok(await p.evaluate(id=>db.batches.find(x=>x.id===id).st,S.ids[1])==='released','accepted batch can be released');
 // force release attempt on batch with rejected verdict: mark released then verify gate
 await p.evaluate(id=>{const b=db.batches.find(x=>x.id===id);b.st='released'},S.ids[0]);
 ok(await p.evaluate(id=>icSellable(db.batches.find(x=>x.id===id)),S.ids[0])===false,'batch with rejected QC is never sellable even if status forced to released');
 ok(await p.evaluate(()=>icInvBatches().map(b=>b.lot).join(',')==='QA-2'),'invoice screen lists only accepted released batch');
 ok(await p.evaluate(()=>{showTab('sales');renderSales();return Array.from(document.getElementById('slBatch').options).map(o=>o.textContent).join('|').includes('QA-1')})===false,'sales screen hides rejected batch');
 await p.evaluate(()=>{document.getElementById('slBatch').innerHTML='<option value="'+db.batches[0].id+'">x</option>';document.getElementById('slCust').value='c1';document.getElementById('slQty').value='1';document.getElementById('slPrice').value='5';addSale()});
 ok(await p.evaluate(()=>db.sales.length)===0,'addSale refuses rejected batch');
 // expired batch
 await p.evaluate(id=>{const b=db.batches.find(x=>x.id===id);b.st='released'},S.ids[2]);
 ok(await p.evaluate(id=>/منتهية/.test(icSellableWhy(db.batches.find(x=>x.id===id))),S.ids[2]),'expired finished product blocked from sale');
 ok(await p.evaluate(()=>icAddMonths('2026-01-31',1)==='2026-02-28'&&icAddMonths('2026-03-15',24)==='2028-03-15'),'icAddMonths handles month ends and 24 months');
 // sell from QA-2 via invoice then trace
 await p.evaluate(()=>{showTab('invoice');icInvInit();document.getElementById('invCust').value='c1'});
 await p.evaluate(s=>{icInvLines.length=0;icInvLines.push({batchId:s.ids[1],unit:'base',qty:'10',price:'10',auto:false});icInvRenderLines();document.getElementById('invPayMode').value='cash';icInvRecalc()},S);
 const inv=await p.evaluate(()=>icInvSave());
 ok(inv&&inv.no,'invoice from accepted batch saved');
 const t=await p.evaluate(id=>{const t=icTrace(id);return {raw:t.raw.map(r=>r.lots.map(l=>l.lot).join()).join(),cust:t.customers.map(c=>c.name+':'+c.qty+':'+c.invoices.join()),sold:t.totalSold}},S.ids[1]);
 ok(t.raw==='RAW-77'&&t.cust.length===1&&/عميل أول:10:/.test(t.cust[0])&&t.sold===10,'trace lists raw material lots and customers/invoices');
 ok(await p.evaluate(()=>icTraceByRawLot('RAW-77').length)===2||await p.evaluate(()=>icTraceByRawLot('raw-77').length)>=1,'reverse trace by raw lot finds batches');
 await p.evaluate(()=>{document.getElementById('trcBatch').value=db.batches[1].id;icTraceShow()});
 ok(await p.$('#trcCust a.trc-wa')!==null,'trace screen shows per-customer WhatsApp recall link');
 const rec=await p.evaluate(id=>icRecallExecute(id),S.ids[1]);
 ok(rec&&rec.customers.length===1&&await p.evaluate(()=>db.batches[1].recalled===true&&db.recalls.length===1),'recall logged with affected customers');
 ok(await p.evaluate(()=>icSellable(db.batches[1]))===false,'recalled batch blocked from sale');
 // yield
 await p.evaluate(id=>{curB=id},S.ids[2]);
 await p.evaluate(()=>{db.batches[2].st='quarantine';db.batches[2].exp='';renderMbr()});
 await p.evaluate(()=>{document.getElementById('qyield').value='96';document.getElementById('qexp').value='2028-06-30'});
 const y=await p.evaluate(()=>icYieldSave());
 ok(y&&Math.abs(y.lossPct-4)<1e-9&&y.over===true,'yield: 100 planned vs 96 actual = 4% loss flagged (>3%)');
 ok(await p.evaluate(()=>{const b=db.batches[2];return b.qty===96&&b.qtyPlanned===100&&b.exp==='2028-06-30'})===true,'actual yield applied to stock qty, planned and expiry kept');
 await p.evaluate(()=>{document.getElementById('qyield').value='98';icYieldSave()});
 ok(await p.evaluate(()=>icYieldInfo(db.batches[2]).over)===false,'2% loss is within 3% tolerance');
 // label + SDS
 const lab=await p.evaluate(id=>icLabelPrint(id,''),S.ids[1]);
 ok(/QA-2/.test(lab)&&/MFG/.test(lab)&&/EXP/.test(lab)&&/GHS0/.test(lab)&&/\+961/.test(lab)&&/LIBNOR/.test(lab),'label has lot, MFG/EXP, GHS pictograms, factory phone and standards note');
 const sds=await p.evaluate(id=>icSdsPrint(id,''),S.ids[1]);
 ok(/SDS/.test(sds)&&/الإسعافات/.test(sds)&&/H3|H3\d\d/.test(sds),'SDS summary has first-aid and hazard sections');
 // water balance (draft)
 const wb=await p.evaluate(s=>{showTab('formulas');resetFormulaForm();draftIngredients=[{materialId:s.oid,pct:12.3456}];renderDraftIngredients();const r=icWaterBalanceDraft();return {sum:draftIngredients.reduce((a,i)=>a+i.pct,0),n:draftIngredients.length,ok:!!r}},S);
 ok(wb.ok&&Math.abs(wb.sum-100)<1e-9&&wb.n===2,'water balance completes draft formula to exactly 100%');
 const wb2=await p.evaluate(s=>{draftIngredients=[{materialId:s.oid,pct:60},{materialId:s.wid,pct:10}];icWaterBalanceDraft();return draftIngredients.find(i=>i.materialId===s.wid).pct},S);
 ok(Math.abs(wb2-40)<1e-9,'existing water row is re-balanced (60 other -> 40 water)');
 ok(await p.evaluate(s=>{draftIngredients=[{materialId:s.oid,pct:120}];return icWaterBalanceDraft()},S)===null,'water balance refuses when others exceed 100%');
 const wt=await p.evaluate(async s=>{const f=db.formulas.find(x=>x.id===s.fid);f.items=[{materialId:s.oid,pct:30}];showTab('trial');document.getElementById('trFormula').value=s.fid;const r=await icWaterBalanceTrial();return f.items.reduce((a,i)=>a+i.pct,0)},S);
 ok(Math.abs(wt-100)<1e-9,'trial editor water balance fixes saved formula to 100%');
 // migration
 const mg=await p.evaluate(()=>{db.batches=[{id:'old1',lot:'OLD',fid:'x',name:'قديم',qty:10,sold:0,st:'released',date:'2024-01-01',steps:[],qc:{ph:7,vi:20,auto:true},exp:'bad',actualQty:-3}];delete db.recalls;migrate();const b=db.batches[0];return {rec:Array.isArray(db.recalls),re:b.recalled,verdict:b.qc.verdict,exp:b.exp,act:b.actualQty}});
 ok(mg.rec&&mg.re===false&&mg.verdict==='accepted'&&mg.exp===''&&mg.act===undefined,'migration normalises recalls, verdict, bad expiry and invalid actual qty');
 ok(errs.length===0,'no page errors '+errs.join(' | '));
 console.log(`quality: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
