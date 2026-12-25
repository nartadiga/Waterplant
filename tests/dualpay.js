// v1.4.0 phase 2: paying one invoice in two currencies (USD + L.L, EUR), the change, the cash drawer per currency.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1400,height:1100}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{window.uiConfirm=async()=>true;window.print=()=>{};
  const f=db.formulas.find(x=>!x.referenceOnly);f.name='منظف';f.basis='L';f.pricing={base:{retail:1,wholesale:1,lowest:0.1}};
  db.settings.rates.LBP=90000;db.settings.rates.EUR=0.5;db.settings.euro={enabled:true,usdPerEur:2,updated:'2026-12-01'};
  db.batches=[{id:'B1',fid:f.id,lot:'L1',name:f.name,basis:'L',qty:1000,sold:0,custody:0,st:'released',date:'2026-12-01',cost:100,steps:[],used:[]}];
  db.sales=[];db.invoices=[];db.ownerDraws=[];db.expensesList=[];db.customerReceipts=[];db.customers=[{id:'cx',name:'زبون',type:'تجزئة'}];saveDB();renderAll();showTab('invoice');
  window.__sale=async(o)=>{icInvReset();icInvLines=[{batchId:'B1',unit:'base',qty:String(o.net),price:'1',auto:false}];icInvRenderLines();
   document.getElementById('invCust').value='cx';document.getElementById('invPayMode').value=o.mode||'cash';
   window.__icTenderTouched=true;const v=(i,x)=>{document.getElementById(i).value=x};v('invPaid',o.a1!==undefined?o.a1:0);v('invPaidCur',o.c1||'USD');v('invPaid2',o.a2!==undefined?o.a2:0);v('invPaidCur2',o.c2||'LBP');v('invChangeCur',o.chg||'');
   const c=icInvRecalc();window.__c=c;return icInvSave()}});
 // ---- the form
 const F=await p.evaluate(()=>({f:!!document.getElementById('invPaid2'),o:[...document.querySelectorAll('#invPaidCur2 option')].map(o=>o.value).join(),ch:[...document.querySelectorAll('#invChangeCur option')].map(o=>o.value).join(),dis:document.getElementById('invPaid').disabled}));
 ok(F.f&&F.o==='USD,LBP,EUR'&&F.ch===',USD,LBP,EUR','second payment line + change-currency toggle exist (EUR appears when enabled)');
 ok(F.dis===false,'in cash mode «المستلم» is typeable (it was locked before)');
 // ---- 1) exact split: $20 invoice = $10 + 900,000 L.L (=$10)
 const A=await p.evaluate(async()=>{const inv=await __sale({net:20,a1:10,c1:'USD',a2:900000,c2:'LBP'});return {id:!!inv,paid:inv.paidUSD,rem:inv.remainingUSD,parts:inv.payParts,change:inv.change,cash:inv.cashByCur}});
 ok(A.id&&near(A.paid,20)&&near(A.rem,0)&&A.parts.length===2&&A.change===null&&A.cash.USD===10&&A.cash.LBP===900000,'$20 paid as $10 + 900,000 L.L: no change, drawer +$10 and +900,000 L.L');
 // ---- 2) over-payment in USD: change in USD by default
 const B=await p.evaluate(async()=>{const inv=await __sale({net:12,a1:20,c1:'USD'});return {paid:inv.paidUSD,change:inv.change,cash:inv.cashByCur,info:document.getElementById('icTenderInfo')?.innerText}});
 ok(near(B.paid,12)&&B.change&&B.change.cur==='USD'&&B.change.amount===8&&B.cash.USD===12&&!B.cash.LBP,'$12 invoice, customer gives $20: change $8 in USD, drawer +$12 net');
 // ---- 3) mixed: $5 + 500,000 L.L on a $10 invoice → change in L.L (a part was in L.L)
 const C=await p.evaluate(async()=>{const inv=await __sale({net:10,a1:5,c1:'USD',a2:500000,c2:'LBP'});return {change:inv.change,cash:inv.cashByCur,paid:inv.paidUSD}});
 ok(C.change&&C.change.cur==='LBP'&&C.change.amount===50000&&C.cash.USD===5&&C.cash.LBP===450000&&near(C.paid,10),'mixed payment: change defaults to L.L (50,000); drawer +$5 and +450,000 L.L net');
 // ---- 4) the quick toggle: same payment, change given in USD
 const D=await p.evaluate(async()=>{const inv=await __sale({net:10,a1:5,c1:'USD',a2:500000,c2:'LBP',chg:'USD'});return {change:inv.change,cash:inv.cashByCur}});
 ok(D.change&&D.change.cur==='USD'&&near(D.change.amount,0.56)&&near(D.cash.USD,4.44)&&D.cash.LBP===500000,'toggle «$»: change $0.56 recorded as a negative USD movement; the L.L stay in the drawer');
 // ---- 5) EUR part
 const E=await p.evaluate(async()=>{const inv=await __sale({net:10,a1:10,c1:'EUR'});return {paid:inv.paidUSD,change:inv.change,cash:inv.cashByCur}});
 ok(near(E.paid,10)&&E.change&&E.change.cur==='EUR'&&near(E.change.amount,5)&&E.cash.EUR===5,'10 € on a $10 invoice (1 € = $2): change 5 €, drawer +5 € net');
 // ---- 6) credit mode: partial two-currency first payment, rest stays on the customer
 const G=await p.evaluate(async()=>{const inv=await __sale({net:30,mode:'credit',a1:10,c1:'USD',a2:900000,c2:'LBP'});return {paid:inv.paidUSD,rem:inv.remainingUSD,change:inv.change,bal:icCustBalance('cx').balance,parts:inv.payParts.length}});
 ok(near(G.paid,20)&&near(G.rem,10)&&G.change===null&&G.parts===2,'on account: $10 + 900,000 L.L = $20 paid, $10 remains on the customer');
 // ---- 7) short cash payment is refused
 const H=await p.evaluate(async()=>{const n=db.invoices.length;const inv=await __sale({net:30,mode:'cash',a1:10,c1:'USD'});return {inv:inv,n:db.invoices.length-n}});
 ok(H.inv===null&&H.n===0,'cash invoice with less received than the total is refused (nothing saved)');
 const H2=await p.evaluate(async()=>{icInvReset();icInvLines=[{batchId:'B1',unit:'base',qty:'30',price:'1',auto:false}];icInvRenderLines();document.getElementById('invCust').value='cx';document.getElementById('invPayMode').value='cash';document.getElementById('invPaid').value='10';const inv=await icInvSave();return {paid:inv&&inv.paidUSD,parts:inv&&inv.payParts}});
 ok(near(H2.paid,30)&&H2.parts===undefined,'a left-over amount nobody typed (cash mode) is ignored as before: invoice paid in full, no tender recorded');
 // ---- 8) no tender typed (old behaviour): cash = net, no parts stored
 const I=await p.evaluate(async()=>{const inv=await __sale({net:7,mode:'cash'});return {paid:inv.paidUSD,parts:inv.payParts}});
 ok(near(I.paid,7)&&I.parts===undefined,'cash with nothing typed behaves as before (paid = total, no tender detail)');
 // ---- 9) the drawer per currency
 const T=await p.evaluate(()=>{const inv=db.invoices.slice();return {t:icCashByCurrency(),n:inv.length}});
 // A:+10 USD,+900000 | B:+12 | C:+5,+447000 | D:+4.41,+500000 | E: EUR | G:+10,+900000 | I:+7 USD (no parts)
 ok(near(T.t.USD,10+12+5+4.44+10+7+30,1e-6)&&T.t.LBP===900000+450000+500000+900000&&T.t.EUR===5,'drawer by currency adds every movement in its own currency (USD '+T.t.USD+' / L.L '+T.t.LBP+' / EUR '+T.t.EUR+')');
 await p.evaluate(()=>{db.ownerDraws.push({id:'d1',date:'2026-12-02',amountOrig:100000,cur:'LBP',amountUSD:1.1,void:false});db.customerReceipts.push({id:'r1',amountUSD:5,cur:'USD',amountOrig:5});db.expensesList.push({id:'x',amt:2,cat:'نقل'});showTab('plstatement');renderPlStatement()});
 const U=await p.evaluate(()=>({t:icCashByCurrency(),box:!!document.getElementById('icCashCur'),txt:document.getElementById('icCashCur')?.innerText||''}));
 ok(U.box&&near(U.t.USD,78.44+5-2,1e-6)&&U.t.LBP===2750000-100000,'owner draw in L.L, a USD receipt and a USD expense move the right currency; table shown in the income statement');
 // ---- 10) cancel removes it from the drawer; edit shows the tender again
 const K=await p.evaluate(async()=>{const inv=db.invoices.find(v=>v.change&&v.change.cur==='LBP'&&v.change.amount===50000);const before=icCashByCurrency();icInvCancel(inv.id,{reason:'اختبار'});const after=icCashByCurrency();return {dUSD:before.USD-after.USD,dLBP:before.LBP-after.LBP}});
 ok(near(K.dUSD,5)&&K.dLBP===450000,'cancelling an invoice takes its exact currency movement out of the drawer');
 const L=await p.evaluate(async()=>{const inv=db.invoices.find(v=>!v.cancelled&&v.change&&v.change.cur==='USD'&&v.change.amount===8);icInvEditOpen(inv.id);return {a:document.getElementById('invPaid').value,c:document.getElementById('invPaidCur').value,chg:document.getElementById('invChangeCur').value,info:document.getElementById('icTenderInfo').innerText}});
 ok(L.a==='20'&&L.c==='USD'&&L.chg==='USD'&&/الباقي/.test(L.info),'editing a saved invoice reloads what the customer handed over and the change');
 // ---- 11) employee: no drawer table; sync fields are plain JSON
 const EM=await p.evaluate(()=>{window.__icSyncCfg=()=>({ws:'w',role:'employee'});renderPlStatement();return !!document.getElementById('icCashCur')});
 ok(EM===false,'employee: the currency drawer table is not shown');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`dualpay: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
