// Phase S2: credit limit, ageing, currency/rate on invoice, WhatsApp statement, deposits ledger, returns to batch/waste + credit note, migration.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1400,height:900}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(800);
 const S=await p.evaluate(()=>{
  const f=db.formulas.find(x=>!x.referenceOnly)||db.formulas[0];
  f.name='منتج دفتر';f.basis='kg';f.pricing={base:{retail:10,wholesale:10,distribution:10,lowest:1}};delete f.bonus;
  const mk=(lot,q)=>({id:uid(),fid:f.id,lot,name:f.name,basis:'kg',qty:q,sold:0,st:'released',date:'2025-01-01',cost:q,steps:[]});
  db.batches=[mk('LB-1',100)];db.sales=[];db.invoices=[];db.customerReceipts=[];db.deposits=[];db.creditNotes=[];
  db.customers=[{id:'k1',name:'عميل بسقف',type:'جملة',phone:'03123456',creditLimit:50},{id:'k2',name:'عميل قديم',type:'تجزئة'}];
  db.settings.rates.LBP=90000;saveDB();renderAll();showTab('invoice');icInvInit();return {fid:f.id,bid:db.batches[0].id};
 });
 // credit limit warning on invoice
 await p.selectOption('#invCust','k1');await p.selectOption('#invPayMode','credit').catch(()=>{});
 await p.evaluate(s=>{icInvLines.length=0;icInvLines.push({batchId:s.bid,unit:'base',qty:'10',price:'10',auto:false});icInvRenderLines();document.getElementById('invPayMode').value='credit';icInvRecalc()},S);
 ok(await p.evaluate(()=>!!document.getElementById('invCreditMsg')&&/تجاوز سقف/.test(document.getElementById('invCreditWarn').textContent)),'invoice shows credit-limit warning when credit sale > limit');
 // save invoice: stores currency + rate
 p.on('dialog',d=>d.accept());
 await p.evaluate(()=>{window.uiConfirm=async()=>true});
 const inv=await p.evaluate(()=>icInvSave());
 ok(inv&&inv.rateLL===90000&&!!inv.cur&&inv.rateCur>0,'invoice stores currency and exchange rate at issue');
 ok(await p.evaluate(()=>db.sales.every(s=>s.rateLL===90000)),'sale records store the rate');
 await p.evaluate(()=>{db.settings.rates.LBP=120000;saveDB()});
 const st=await p.evaluate(()=>icStatement('customer','k1','',''));
 ok(st.rows[0].rate===90000&&Math.round(st.llAtIssue)===9000000,'old debt keeps its issue rate after rate change (100$ => 9,000,000 L.L)');
 // ageing
 await p.evaluate(()=>{const d=new Date();d.setDate(d.getDate()-75);db.sales[0].date=d.toISOString().slice(0,10);db.invoices[0].date=db.sales[0].date;saveDB()});
 const ag=await p.evaluate(()=>icAgeing().find(r=>r.cid==='k1'));
 ok(ag&&Math.abs(ag.b90-100)<1e-6&&ag.limit===50&&ag.over,'ageing puts 75-day debt in 61-90 bucket and flags limit breach');
 await p.evaluate(()=>{showTab('sales');renderSales()});
 ok(await p.$$eval('#ageBody tr',r=>r.length)>=1,'ageing table rendered');
 // WhatsApp statement
 const wa=await p.evaluate(()=>icWaStatement('k1'));
 ok(/الرصيد السابق/.test(wa)&&/الرصيد النهائي/.test(wa)&&/الفواتير/.test(wa),'WhatsApp statement has previous balance, invoices, final balance');
 ok(await p.$('#icWaOpen')!==null,'statement dialog offers wa.me open + copy');
 await p.click('#icWaClose');
 // partial payment reduces ageing
 await p.evaluate(()=>{icCustReceive('k1',40,{});saveDB()});
 ok(await p.evaluate(()=>Math.abs(icAgeing().find(r=>r.cid==='k1').total-60)<1e-6),'receipt reduces open ageing total');
 // deposits ledger
 await p.evaluate(()=>{showTab('sales');renderSales()});
 await p.selectOption('#depCust','k1');await p.fill('#depItem','برميل 20L');await p.fill('#depQty','5');await p.fill('#depCash','3');
 await p.evaluate(()=>icDepositAdd('out'));
 let dep=await p.evaluate(()=>icDepositBalance('k1'));
 ok(dep.totalHeld===5&&Math.abs(dep.cashHeld-15)<1e-9,'deposit ledger: 5 drums out, $15 cash held');
 await p.fill('#depQty','2');await p.evaluate(()=>icDepositAdd('in'));
 dep=await p.evaluate(()=>icDepositBalance('k1'));
 ok(dep.totalHeld===3&&Math.abs(dep.cashHeld-9)<1e-9,'return of 2 drums leaves 3 held and $9 deposit');
 await p.fill('#depQty','9');ok(await p.evaluate(()=>icDepositAdd('in'))===null,'cannot return more drums than held');
 // returns -> stock
 await p.evaluate(()=>{showTab('returns');icRetInit()});await p.selectOption('#retCust','k1');
 await p.evaluate(()=>icRetRenderRows());await p.fill('#retBody tr[data-sid] input[data-f="retq"]','4');
 const bal0=await p.evaluate(()=>icCustBalance('k1').balance);
 const r1=await p.evaluate(()=>icRetSalesApply());
 const after=await p.evaluate(()=>({sold:db.batches[0].sold,bal:icCustBalance('k1').balance,cn:db.creditNotes.length}));
 ok(r1&&r1.dest==='stock'&&/^CN-/.test(r1.cnNo)&&after.sold===6,'return to stock: same batch sold 10->6, credit note issued');
 ok(Math.abs(bal0-after.bal-40)<1e-6,'credit note reduces customer debt automatically ($40)');
 // returns -> waste
 await p.selectOption('#retDest','waste');await p.evaluate(()=>icRetRenderRows());await p.fill('#retBody tr[data-sid] input[data-f="retq"]','2');
 const r2=await p.evaluate(()=>icRetSalesApply());
 const w=await p.evaluate(()=>({sold:db.batches[0].sold,ret:db.sales.filter(s=>s.isReturn&&s.dest==='waste').map(s=>s.cost)}));
 ok(r2&&r2.dest==='waste'&&w.sold===6&&w.ret[0]===0,'waste return: stock NOT restored, COGS not reversed, still credit note');
 // migration
 const mg=await p.evaluate(()=>{db.deposits=null;db.creditNotes=undefined;db.customers[0].creditLimit='abc';db.customers[1].creditLimit='25';migrate();return {d:Array.isArray(db.deposits),c:Array.isArray(db.creditNotes),bad:db.customers[0].creditLimit,good:db.customers[1].creditLimit}});
 ok(mg.d&&mg.c&&mg.bad===undefined&&mg.good===25,'migration normalises deposits, credit notes and credit limits');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 await b.close();console.log(`ledger: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
