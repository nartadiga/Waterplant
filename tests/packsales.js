// v1.2.1: finished stock + invoices bound to the pack form (product + container); full unit cost into the sale; returns restore the form's stock.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1500,height:1100}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{window.uiConfirm=async()=>true;window.print=()=>{}});
 // one batch (100 L, liquid $2/L) filled in three forms: 10 × «مبروم» 3.5 L, 10 × «مربع» 3.5 L, and 30 L left loose
 await p.evaluate(()=>{
  const f=db.formulas.find(x=>!x.referenceOnly)||db.formulas[0];f.name='منظف أرضيات';f.basis='L';f.pricing={base:{retail:3,wholesale:2.5,lowest:1}};
  db.batches=[];db.sales=[];db.invoices=[];db.customers=[{id:'cx',name:'زبون',type:'تجزئة'}];
  const fl=(key,name,cap,u)=>({packKey:key,packName:name,capMl:cap,qty:u*cap/1000,units:u,cartonKey:'',cartonName:'',perBox:0,cartons:0,baseUnit:cap/1000});
  const fc=(u,cap,bottle)=>({liquid:2*u*cap/1000,pack:bottle*u,bottle:bottle,cartonShare:0,liquidPerUnit:2*cap/1000,perUnit:2*cap/1000+bottle,total:2*u*cap/1000+bottle*u,refill:false,cartonWaste:0});
  db.batches.push({id:'B1',fid:f.id,lot:'LOT-1',name:f.name,basis:'L',qty:100,sold:0,custody:0,st:'released',date:'2026-12-01',cost:200,steps:[],
    fillLines:[fl('mat:r','غالون 3.5 لتر مبروم',3500,10),fl('mat:q','غالون 3.5 لتر مربع',3500,10)],fillCost:[fc(10,3500,0.8),fc(10,3500,1.2)],pkgCostUSD:20,unpackedQty:30,looseCost:60});
  db.packaging=db.packaging||[];saveDB();renderAll();showTab('invoice');window.__f=f.id});
 // ---- the picker offers the forms with their real stock
 const opts=await p.evaluate(()=>{const f=db.formulas.find(x=>x.id===window.__f);document.getElementById('invPickProd').value=f.id;icInvRenderPicker();return {o:[...document.getElementById('invPickUnit').options].map(x=>x.value+'|'+x.textContent),info:document.getElementById('invPickInfo').textContent}});
 ok(opts.o.some(x=>/^pk:mat:r\|.*مبروم.*متوفر 10/.test(x))&&opts.o.some(x=>/^pk:mat:q\|.*مربع.*متوفر 10/.test(x)),'the invoice picker lists «مبروم» and «مربع» as separate forms with their stock (10 each)');
 ok(/الأشكال المتوفرة/.test(opts.info)&&/مبروم ×10/.test(opts.info),'the product info line lists the forms and stock');
 ok(opts.o.some(x=>/^base\|/.test(x)),'the loose / refill unit (liter) is still offered');
 // ---- price suggestion = per-liter price × container size
 const L=await p.evaluate(()=>{icInvReset();icInvAddProduct(window.__f,'pk:mat:r',4);const l=icInvLines.find(x=>x.batchId==='B1');return {u:l.unit,q:l.qty,pr:l.price,n:icInvLines.length}});
 ok(L.u==='pk:mat:r'&&L.q==='4'&&Math.abs(Number(L.pr)-10.5)<1e-6,'adding 4 «مبروم» containers suggests $10.50 each (3.00 per liter × 3.5 L)');
 // ---- the invoice shows the FULL unit cost (liquid 7.00 + container 0.80 = 7.80) and the profit uses it
 const C=await p.evaluate(()=>{const c=icInvCompute();const l=c.lines[0];return {costU:l.costU,cost:l.cost,base:l.baseQty,profit:c.profit,net:c.net}});
 ok(near(C.costU,7.8)&&near(C.cost,31.2)&&near(C.base,14)&&near(C.profit,42-31.2),'unit cost pulled from the batch = $7.80 (liquid + container); 4 containers = $31.20 cost, profit $10.80');
 // ---- save
 const S=await p.evaluate(async()=>{document.getElementById('invCust').value='cx';document.getElementById('invPayMode').value='cash';const inv=await icInvSave();return {ok:!!inv,sale:db.sales[0],line:inv&&inv.lines[0],bsold:db.batches[0].sold}});
 ok(S.ok&&S.sale.packKey==='mat:r'&&S.sale.packUnits===4&&near(S.sale.qty,14)&&near(S.bsold,14),'saved: sale carries pack form + 4 containers; batch sold = 14 L');
 ok(near(S.sale.cost,31.2)&&S.sale.pkgCost===0&&S.sale.soldUnit==='pk:mat:r'&&S.sale.soldQty===4,'sale cost = full unit cost × containers ($31.20); packaging is not charged a second time (pkgCost 0)');
 ok(/4 × غالون 3.5 لتر مبروم/.test(S.line.name)&&S.line.packName==='غالون 3.5 لتر مبروم','the invoice line names the container form');
 const forms=await p.evaluate(()=>icPackForms(db.formulas.find(x=>x.id===window.__f)).map(e=>e.name+':'+e.stock));
 ok(forms.includes('غالون 3.5 لتر مبروم:6')&&forms.includes('غالون 3.5 لتر مربع:10'),'only the «مبروم» form was reduced (6 left); «مربع» still 10: '+forms.join(' | '));
 // ---- cannot sell more containers than that form holds, nor a fraction
 const M=await p.evaluate(async()=>{icInvReset();icInvLines=[{batchId:'B1',unit:'pk:mat:r',qty:'7',price:'10',auto:false}];icInvRenderLines();icInvRecalc();document.getElementById('invCust').value='cx';const a=await icInvSave();const m1=document.getElementById('message').textContent;
  icInvLines=[{batchId:'B1',unit:'pk:mat:r',qty:'1.5',price:'10',auto:false}];icInvRenderLines();icInvRecalc();const b2=await icInvSave();const m2=document.getElementById('message').textContent;return {a:!!a,b:!!b2,m1,m2,n:db.invoices.length}});
 ok(!M.a&&/المتوفر من هذا الشكل 6/.test(M.m1),'asking for 7 when only 6 «مبروم» remain is refused with the stock of that form');
 ok(!M.b&&/رقماً صحيحاً/.test(M.m2)&&M.n===1,'a fraction of a container is refused '+JSON.stringify({b:M.b,m2:M.m2,n:M.n}));
 // ---- allocation never exceeds the form (asks 8 -> 6 added, shortage reported)
 const AL=await p.evaluate(()=>{icInvReset();const r=icInvAddProduct(window.__f,'pk:mat:r',8,true);return {q:icInvLines.filter(x=>x.batchId).reduce((a,x)=>a+Number(x.qty),0),short:r.short}});
 ok(AL.q===6&&AL.short===2,'automatic allocation adds only the 6 available and reports the 2 missing');
 // ---- the loose liquid and the other form are untouched by selling one form; selling loose liters leaves forms alone while loose remains
 const LS=await p.evaluate(async()=>{icInvReset();icInvLines=[{batchId:'B1',unit:'base',qty:'20',price:'3',auto:false}];icInvRenderLines();icInvRecalc();document.getElementById('invCust').value='cx';const i=await icInvSave();
  return {ok:!!i,forms:icPackForms(db.formulas.find(x=>x.id===window.__f)).map(e=>e.name+':'+e.stock),rem:icBatchRemaining(db.batches[0])}});
 ok(LS.ok&&LS.forms.includes('غالون 3.5 لتر مبروم:6')&&LS.forms.includes('غالون 3.5 لتر مربع:10'),'selling 20 loose liters (30 L loose) leaves both container forms intact');
 // ---- selling loose beyond the loose part eats containers: the forms shrink to what the liquid allows
 const LS2=await p.evaluate(async()=>{icInvReset();icInvLines=[{batchId:'B1',unit:'base',qty:'20',price:'3',auto:false}];icInvRenderLines();icInvRecalc();document.getElementById('invCust').value='cx';await icInvSave();
  const f=db.formulas.find(x=>x.id===window.__f);return {rem:icBatchRemaining(db.batches[0]),forms:icPackForms(f).map(e=>e.name+':'+e.stock)}});
 ok(near(LS2.rem,46)&&LS2.forms.every(x=>Number(x.split(':')[1])<=13),'when liters run out the container stock never exceeds what the liquid allows ('+LS2.forms.join(' | ')+')');
 // ---- a return to stock (7 L of the 14 L sold = 2 containers) gives that form its containers back; a waste return does not
 const RR=await p.evaluate(()=>{const sid=db.sales[0].id,b0=icPackStock(db.batches[0],'mat:r');showTab('returns');const rc=document.getElementById('retCust');rc.value='cx';icRetRenderRows();
  document.getElementById('retDest').value='stock';document.getElementById('retMode').value='credit';
  document.querySelector('#retBody tr[data-sid="'+sid+'"] input[data-f="retq"]').value='7';const r=icRetSalesApply();
  const ret=db.sales.find(x=>x.isReturn&&x.refSaleId===sid);return {ok:!!r,b0:b0,b1:icPackStock(db.batches[0],'mat:r'),pu:ret&&ret.packUnits,k:ret&&ret.packKey}});
 ok(RR.ok&&RR.k==='mat:r'&&near(RR.pu,-2)&&RR.b1>=RR.b0,'a stock return of 7 L carries −2 containers of the same form ('+RR.b0+' → '+RR.b1+')');
 const RW=await p.evaluate(()=>{const sid=db.sales[0].id,b0=icPackStock(db.batches[0],'mat:r');showTab('returns');document.getElementById('retCust').value='cx';icRetRenderRows();
  document.getElementById('retDest').value='waste';document.getElementById('retMode').value='credit';
  document.querySelector('#retBody tr[data-sid="'+sid+'"] input[data-f="retq"]').value='3.5';const r=icRetSalesApply();
  const ret=db.sales.filter(x=>x.isReturn&&x.refSaleId===sid).pop();return {ok:!!r,pu:ret&&ret.packUnits,b1:icPackStock(db.batches[0],'mat:r'),b0:b0}});
 ok(RW.ok&&RW.pu===undefined&&RW.b1===RW.b0,'a waste (damaged) return does not put containers back in stock');
 // ---- finished-goods panel: one row per product + form + loose
 const FG=await p.evaluate(()=>{db.batches[0].st='released';showTab('stock');icFgStockRender();return document.getElementById('icFgStock').innerText.replace(/\s+/g,' ')});
 ok(/غالون 3\.5 لتر مبروم/.test(FG)&&/غالون 3\.5 لتر مربع/.test(FG)&&/إعادة تعبئة \/ فلت/.test(FG),'the stock screen separates «مبروم», «مربع» and «إعادة تعبئة / فلت» for the product');
 // ---- old data: a batch without fillLines still sells by liter / piece, and offers no container forms
 const OLD=await p.evaluate(async()=>{const f=db.formulas.find(x=>x.id===window.__f);db.batches.push({id:'B2',fid:f.id,lot:'OLD-9',name:f.name,basis:'L',qty:50,sold:0,custody:0,st:'released',date:'2026-01-01',cost:100,steps:[]});
  icInvReset();icInvLines=[{batchId:'B2',unit:'base',qty:'5',price:'3',auto:false}];icInvRenderLines();icInvRecalc();document.getElementById('invCust').value='cx';const i=await icInvSave();return {ok:!!i,s:db.sales[db.sales.length-1]}});
 ok(OLD.ok&&!OLD.s.packKey&&near(OLD.s.cost,10),'a batch saved before v1.2.1 (no filling lines) still sells by liter with the old cost ($2/L × 5)');
 // ---- print + whatsapp name the container
 const PR=await p.evaluate(()=>{const inv=db.invoices[0];return {html:icInvoiceHtml(inv,'a4'),wa:typeof icWaInvoiceText==='function'?icWaInvoiceText(inv.id):''}});
 ok(/4 × غالون 3\.5 لتر مبروم/.test(PR.html)&&/عبوة/.test(PR.html),'the printed invoice shows «4 × غالون…» and the unit «عبوة»');
 // ---- the quick-sale screen keeps the old units (no container options leak there)
 const QS=await p.evaluate(()=>{const f=db.formulas.find(x=>x.id===window.__f);return icSalesUnitOptions(f).some(o=>/^pk:/.test(o[0]))});
 ok(QS===false,'container units are offered only in the invoice screen (not in the quick-sale or scan flows)');
 // ---- employee sale: cost hidden at sale time, filled by the owner with the container unit
 const BF=await p.evaluate(()=>{const s={id:'emp1',date:today(),cid:'cx',bid:'B1',qty:3.5,rev:10,cost:null,soldUnit:'pk:mat:q',soldQty:1,packKey:'mat:q',packUnits:1};db.sales.push(s);const n=window.__icV110.backfillCosts();return {n:n,cost:s.cost}});
 ok(BF.n>=1&&near(BF.cost,2*3.5+1.2),'owner backfill of an employee container sale uses the full unit cost ($8.20)');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`packsales: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
