// v1.3.0 item 2: cancel / edit a saved invoice (owner only) — stock per batch and per pack form, cash box, customer account, numbering, audit.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1500,height:1100}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{window.uiConfirm=async()=>true;window.print=()=>{};
  const f=db.formulas.find(x=>!x.referenceOnly)||db.formulas[0];f.name='منظف أرضيات';f.basis='L';f.pricing={base:{retail:3,wholesale:2.5,lowest:1}};
  db.batches=[];db.sales=[];db.invoices=[];db.customers=[{id:'cx',name:'زبون',type:'تجزئة'}];
  const fl=(key,name,cap,u)=>({packKey:key,packName:name,capMl:cap,qty:u*cap/1000,units:u,cartonKey:'',cartonName:'',perBox:0,cartons:0,baseUnit:cap/1000});
  const fc=(u,cap,bottle)=>({liquid:2*u*cap/1000,pack:bottle*u,bottle:bottle,cartonShare:0,liquidPerUnit:2*cap/1000,perUnit:2*cap/1000+bottle,total:2*u*cap/1000+bottle*u,refill:false,cartonWaste:0});
  db.batches.push({id:'B1',fid:f.id,lot:'LOT-1',name:f.name,basis:'L',qty:100,sold:0,custody:0,st:'released',date:'2026-12-01',cost:200,steps:[],
    fillLines:[fl('mat:r','غالون 3.5 لتر مبروم',3500,10),fl('mat:q','غالون 3.5 لتر مربع',3500,10)],fillCost:[fc(10,3500,0.8),fc(10,3500,1.2)],pkgCostUSD:20,unpackedQty:30,looseCost:60});
  saveDB();renderAll();window.__f=f.id;
  window.__st=()=>({sold:db.batches[0].sold,r:icPackStock(db.batches[0],'mat:r'),q:icPackStock(db.batches[0],'mat:q'),bal:icCustBalance('cx').balance,cash:icPlData().cashIn,rev:icPlData().revenue,cogs:icPlData().cogs,n:db.invoices.length});
  window.__mk=async(lines,paid,mode)=>{icInvReset();icInvLines=lines;icInvRenderLines();document.getElementById('invCust').value='cx';document.getElementById('invPayMode').value=mode||'credit';document.getElementById('invPaid').value=String(paid||0);document.getElementById('invPaidCur').value='USD';icInvRecalc();return icInvSave()}});
 await p.evaluate(()=>showTab('invoice'));
 const S0=await p.evaluate(()=>window.__st());
 // ---- invoice A: 4 «مبروم» containers @10 + 10 loose liters @3 = $70, paid $20 on account
 const A=await p.evaluate(async()=>{const inv=await __mk([{batchId:'B1',unit:'pk:mat:r',qty:'4',price:'10',auto:false},{batchId:'B1',unit:'base',qty:'10',price:'3',auto:false}],20,'credit');return {id:inv&&inv.id,no:inv&&inv.no,net:inv&&inv.netUSD,st:__st()}});
 ok(A.id&&near(A.net,70)&&A.st.r===6&&near(A.st.sold,24)&&near(A.st.bal,50)&&near(A.st.cash-S0.cash,20),'invoice A saved: 4 containers + 10 L, net $70, paid $20 (account balance $50, cash +$20, «مبروم» 6 left)');
 // ---- the table: owner sees «تعديل» and «إلغاء»; an employee does not
 await p.evaluate(()=>{icInvList()});
 ok(await p.evaluate(id=>{const r=[...document.querySelectorAll('#invList tr')].find(t=>t.innerText.includes(db.invoices[0].no));const t=[...r.querySelectorAll('button')].map(x=>x.textContent.trim());return t.includes('تعديل')&&t.includes('إلغاء')},A.id),'owner: the saved-invoices table has «تعديل» and «إلغاء»');
 await p.evaluate(()=>{window.__icSyncCfg=()=>({ws:'w',role:'employee'});icInvList()});
 ok(await p.evaluate(()=>icCurrentRole()==='employee'&&![...document.querySelectorAll('#invList button')].some(x=>/^(تعديل|إلغاء)$/.test(x.textContent.trim()))),'employee: the buttons are not shown');
 const EM=await p.evaluate(id=>{icInvCancel(id,{reason:'x'});const a=db.invoices[0].cancelled;const o=icInvEditOpen(id);return {cancelled:!!a,open:!!o,st:__st(),edit:!!icInvAdmin.state()}},A.id);
 ok(!EM.cancelled&&!EM.edit&&EM.st.r===6&&near(EM.st.bal,50),'employee: cancel and edit are refused and nothing changes');
 await p.evaluate(()=>{delete window.__icSyncCfg;icInvList()});
 // ---- cancel
 const noReason=await p.evaluate(id=>{icInvCancel(id,{reason:'  '});return {c:!!db.invoices[0].cancelled,st:__st()}},A.id);
 ok(!noReason.c&&noReason.st.r===6,'cancel without a reason is refused');
 const C1=await p.evaluate(id=>{icInvCancel(id,{reason:'زبون ألغى الطلب'});const inv=db.invoices[0];return {c:inv.cancelled,st:__st(),again:(()=>{icInvCancel(id,{reason:'مرة ثانية'});return db.sales.filter(s=>s.cancelInv).length})(),ed:icInvEditOpen(id),aud:db.auditLog.some(a=>a.action==='إلغاء فاتورة')}},A.id);
 ok(C1.c&&C1.c.reason==='زبون ألغى الطلب'&&near(C1.c.refundUSD,20),'cancelled: reason + refund $20 recorded on the invoice');
 ok(C1.st.r===S0.r&&C1.st.q===S0.q&&near(C1.st.sold,S0.sold),'stock returns to the SAME batch and the SAME pack form (10 «مبروم», 10 «مربع», sold 0)');
 ok(near(C1.st.bal,S0.bal)&&near(C1.st.cash,S0.cash)&&near(C1.st.rev,S0.rev)&&near(C1.st.cogs,S0.cogs),'customer account, cash box (the $20 is refunded), revenue and cost all back to the start');
 ok(C1.again===2&&C1.ed===false&&C1.aud,'a cancelled invoice cannot be cancelled or edited again; the action is in the audit log');
 ok(await p.evaluate(()=>{icInvList();const r=[...document.querySelectorAll('#invList tr')][0];return /ملغاة/.test(r.innerText)&&![...r.querySelectorAll('button')].some(x=>/^(تعديل|إلغاء)$/.test(x.textContent.trim()))}),'the cancelled invoice stays in the table marked «ملغاة» with no edit/cancel buttons');
 ok(await p.evaluate(id=>/فاتورة ملغاة/.test(icInvoiceHtml(db.invoices[0],'a4')),A.id),'a cancelled invoice prints with a «فاتورة ملغاة» banner');
 ok(await p.evaluate(()=>{const st=icStatement('customer','cx');const t=st.rows.map(r=>r.desc).join('|');return /إلغاء فاتورة/.test(t)&&!/مرتجع مبيعات/.test(t)&&Math.abs(st.closing)<1e-9}),'the customer statement shows «إلغاء فاتورة» (not a return) and closes at zero');
 ok(await p.evaluate(()=>{showTab('returns');icRetLog();return !/إلغاء فاتورة/.test(document.getElementById('retLog').innerText)&&document.querySelectorAll('#retLog tr').length>=1}),'the returns log does not list cancellations as returns');
 // ---- an invoice with a return cannot be cancelled / edited
 const RB=await p.evaluate(async()=>{showTab('invoice');const inv=await __mk([{batchId:'B1',unit:'base',qty:'5',price:'3',auto:false}],0,'credit');
  showTab('returns');document.getElementById('retCust').value='cx';icRetRenderRows();document.getElementById('retDest').value='stock';document.getElementById('retMode').value='credit';
  const sid=db.sales.find(s=>s.invoiceId===inv.id).id;document.querySelector('#retBody tr[data-sid="'+sid+'"] input[data-f="retq"]').value='1';icRetSalesApply();
  const v=db.invoices.find(x=>x.id===inv.id);const before=__st();icInvCancel(inv.id,{reason:'محاولة'});const e=icInvEditOpen(inv.id);
  return {c:!!v.cancelled,e:e,same:JSON.stringify(before)===JSON.stringify(__st()),msg:document.getElementById('message').textContent,id:inv.id}});
 ok(!RB.c&&RB.e===false&&RB.same&&/مرتجعات سابقة/.test(RB.msg),'an invoice that already has a return cannot be cancelled or edited (clear message, nothing changes)');
 // ---- edit invoice D
 await p.evaluate(()=>showTab('invoice'));
 const base=await p.evaluate(()=>__st());
 const D=await p.evaluate(async()=>{const inv=await __mk([{batchId:'B1',unit:'pk:mat:r',qty:'4',price:'10',auto:false},{batchId:'B1',unit:'base',qty:'10',price:'3',auto:false}],20,'credit');return {id:inv.id,no:inv.no,date:inv.date,st:__st()}});
 const opened=await p.evaluate(id=>{const o=icInvEditOpen(id);return {o:o,lines:icInvLines.map(l=>l.unit+'|'+l.qty+'|'+l.price),cust:document.getElementById('invCust').disabled&&document.getElementById('invCust').value,date:document.getElementById('invDate').disabled,bar:!!document.getElementById('icInvEditBar'),paid:document.getElementById('invPaid').value,mode:document.getElementById('invPayMode').value}},D.id);
 ok(opened.o&&opened.lines.includes('pk:mat:r|4|10')&&opened.lines.includes('base|10|3')&&opened.cust==='cx'&&opened.date&&opened.bar,'«تعديل» opens the invoice in the sales screen with all its lines, prices and quantities; customer and date are locked');
 ok(opened.paid==='20'&&opened.mode==='credit','the payment is pre-filled (paid $20, on account)');
 // validation failure leaves everything as it was
 const F=await p.evaluate(async()=>{const before=JSON.stringify(__st());icInvLines[0].qty='11';icInvRenderLines();icInvRecalc();const r=await icInvSave();return {r:!!r,b:before,a:JSON.stringify(__st()),same:before===JSON.stringify(__st()),edit:!!icInvAdmin.state(),msg:document.getElementById('message').textContent}});
 ok(!F.r&&F.same&&F.edit,'asking for 11 «مبروم» (only 10 exist, 4 of them already on this invoice) is refused; stock and ledger exactly as before, still editing');
 // the real edit: 4 -> 7 containers, drop the loose line, price 10 -> 11, pay in full
 const U=await p.evaluate(async()=>{icInvLines=[{batchId:'B1',unit:'pk:mat:r',qty:'7',price:'11',auto:false}];icInvRenderLines();document.getElementById('invPayMode').value='cash';icInvRecalc();
  const inv=await icInvSave();const v=db.invoices.find(x=>x.id===window.__did);return {inv:inv,st:__st(),n:db.invoices.length,bar:!!document.getElementById('icInvEditBar'),dis:document.getElementById('invCust').disabled}});
 const U2=await p.evaluate(id=>{const v=db.invoices.find(x=>x.id===id);return {no:v.no,date:v.date,net:v.netUSD,paid:v.paidUSD,rev:(v.revisions||[]).length,lines:v.lines.length,lu:v.lines[0].unit,pu:v.lines[0].packUnits,st:__st()}},D.id);
 ok(U.inv&&U2.no===D.no&&U2.date===D.date&&U.n===D.st.n,'saved under the SAME invoice number and date; no new invoice was added ('+U2.no+')');
 ok(near(U2.net,77)&&near(U2.paid,77)&&U2.lines===1&&U2.pu===7&&U2.rev===1,'new totals: 7 × $11 = $77 paid in full; one revision kept on the invoice');
 ok(U2.st.r===3&&U2.st.q===10&&near(U2.st.sold,base.sold+24.5),'«مبروم» stock reflects 7 containers (3 left); «مربع» untouched; batch sold +24.5 L');
 ok(near(U2.st.bal,base.bal)&&near(U2.st.cash-base.cash,77),'customer account unchanged by a fully paid invoice; the cash box holds exactly +$77 (the old $20 was netted)');
 ok(!U.bar&&!U.dis,'the edit bar disappears and the customer / date fields unlock after saving');
 ok(await p.evaluate(()=>db.auditLog.some(a=>a.action==='تعديل فاتورة'&&/70/.test(a.details||a.detail||''))),'the edit is audited with before → after totals');
 ok(await p.evaluate(()=>{const st=icStatement('customer','cx');return /تعديل فاتورة/.test(st.rows.map(r=>r.desc).join('|'))}),'the customer statement labels the reversed old lines «تعديل فاتورة»');
 // ---- abort an edit
 const AB=await p.evaluate(id=>{const before=JSON.stringify(__st());icInvEditOpen(id);icInvLines[0].qty='1';icInvEditCancel();return {same:before===JSON.stringify(__st()),edit:!!icInvAdmin.state(),dis:document.getElementById('invCust').disabled}},D.id);
 ok(AB.same&&!AB.edit&&!AB.dis,'«إلغاء التعديل» changes nothing and unlocks the form');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`invoice-admin: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
