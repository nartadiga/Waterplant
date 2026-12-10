// v1.2.0 item 1: distribution / van sales — custody, settlement, models A/B, commissions, rep-linked invoices, stock by pack size.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=0.011)=>Math.abs(a-b)<=e;
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1400,height:1000}});const p=await ctx.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{window.uiConfirm=async()=>true;window.__opened=[];window.open=u=>{window.__opened.push(u)};window.print=()=>{window.__printed=document.getElementById('printArea').innerHTML}});
 await p.evaluate(()=>{
  const f=db.formulas.find(x=>!x.referenceOnly)||db.formulas[0];f.name='منظف توزيع';f.basis='L';f.pricing={base:{retail:10,wholesale:8,distribution:6,lowest:5}};
  db.batches=[];const mk=(lot,date,q)=>({id:uid(),fid:f.id,lot,name:f.name,basis:'L',qty:q,sold:0,st:'released',date,cost:2*q,steps:[]});
  db.batches.push(mk('D-1','2025-01-01',30),mk('D-2','2025-02-01',100));
  db.customers=[{id:'cx',name:'زبون عادي',type:'تجزئة'}];db.sales=[];db.invoices=[];db.expensesList=[];db.reps=[];db.vanLoads=[];db.repPayouts=[];saveDB();renderAll();window.__f=f.id});
 // ---- section + legacy tab
 await p.evaluate(()=>showTab('distribution'));await p.waitForTimeout(250);
 ok(await p.evaluate(()=>!document.getElementById('distribution').classList.contains('hidden')&&!!document.getElementById('dsLoad')&&!!document.getElementById('dsSettle')),'«التوزيع والموزعين» section opens with load and settlement cards');
 await p.evaluate(()=>showTab('vansales'));await p.waitForTimeout(150);
 ok(await p.evaluate(()=>/سجل قديم|القديم/.test(document.querySelector('.nav button[data-tab="vansales"]').textContent)),'old van tab is renamed as a legacy record');
 // ---- reps
 const R=await p.evaluate(()=>{
  const bad=icRepSave({name:'',model:'A'});const bad2=icRepSave({name:'x',model:'A',commissionPct:150});const bad3=icRepSave({name:'y',model:'B',priceMode:'discount',discountPct:0});
  const A=icRepSave({name:'أبو أحمد',phone:'71111111',model:'A',commissionPct:5,commissionBasis:'invoiced'});
  const B=icRepSave({name:'موزع مستقل',model:'B',priceMode:'discount',discountPct:20});
  const B2=icRepSave({name:'موزع سعر',model:'B',priceMode:'tier'});
  const dup=icRepSave({name:'أبو أحمد',model:'A',commissionPct:1});
  return {bad:!!bad,bad2:!!bad2,bad3:!!bad3,A:A.id,B:B.id,B2:B2.id,dup:!!dup,custA:db.customers.find(c=>c.id===A.cid),n:db.reps.length,pA:icDist.priceFor(A,db.formulas.find(f=>f.id===window.__f),'base'),pB:icDist.priceFor(B,db.formulas.find(f=>f.id===window.__f),'base'),pB2:icDist.priceFor(B2,db.formulas.find(f=>f.id===window.__f),'base')}});
 ok(!R.bad&&!R.bad2&&!R.bad3&&!R.dup,'invalid reps are refused (no name, commission >100, empty discount, duplicate name)');
 ok(R.n===3&&R.custA&&R.custA.type==='موزع','each rep gets a linked customer account of type «موزع»');
 ok(R.pA===8&&R.pB===8&&R.pB2===6,'model A sells at wholesale (8); model B at retail − 20% (8) or at the distribution tier (6)');
 // ---- load card: custody, no sale
 const L=await p.evaluate(()=>{
  showTab('distribution');icDist.setDraftRep(window.__R.A);
  return 0}).catch(()=>0);
 await p.evaluate(r=>{window.__R=r},R);
 const L1=await p.evaluate(()=>{
  icDist.setDraftRep(__R.A);
  const none=icVanSaveLoad();
  icVanAddLine({fid:__f,unit:'base',qty:40});
  const v=icVanSaveLoad();
  return {none:!!none,v:v&&{no:v.no,loaded:v.loadedUSD,status:v.status,lines:v.lines.map(l=>[l.lot,l.baseQty])},st:db.batches.map(b=>[b.lot,b.sold,b.custody||0,icBatchRemaining(b)]),rev:icPlData().revenue,sales:db.sales.length,inv:db.invoices.length,vid:v&&v.id}});
 ok(!L1.none,'saving an empty load card is refused');
 ok(L1.v&&L1.v.status==='loaded'&&near(L1.v.loaded,320),'load card saved: 40 L × $8 = $320 handed over');
 ok(JSON.stringify(L1.st)==='[["D-1",0,30,0],["D-2",0,10,90]]','custody taken FIFO: D-1 30 + D-2 10; warehouse shows 0 and 90');
 ok(L1.rev===0&&L1.sales===0&&L1.inv===0,'a load card is NOT a sale: no revenue, no sales, no invoice');
 const L2=await p.evaluate(()=>{
  const r=icDist.state();const f=db.formulas.find(x=>x.id===__f);
  const hold=icInvAllocate(f,'base',100,0,{});
  return {hold:hold&&hold.ok!==undefined?hold.ok:hold,sellable:db.batches.map(b=>icSellable(b))}});
 ok(await p.evaluate(()=>{const f=db.formulas.find(x=>x.id===__f);const t=db.batches.reduce((a,b)=>a+icBatchRemaining(b),0);return t===90}),'other invoices can only see what is really left in the warehouse (90 L)');
 await p.evaluate(()=>{window.__vid=db.vanLoads[0].id;icVanPrint(__vid)});
 ok(await p.evaluate(()=>/ورقة استلام عهدة/.test(__printed||'')&&/أبو أحمد/.test(__printed)&&!/تكلفة|ربح/.test(__printed)),'print sheet: receipt of custody for the rep, with no cost or profit wording');
 // ---- over-loading: only what is really available is added (with a warning), never more
 ok(await p.evaluate(()=>{icDist.setDraftRep(__R.A);icDist.state().draft.lines.length=0;icVanAddLine({fid:__f,unit:'base',qty:500});const t=icDist.state().draft.lines.reduce((a,l)=>a+l.baseQty,0);const w=/المتوفر أقل/.test(document.getElementById('message').textContent);icDist.state().draft.lines.length=0;return t===90&&w}),'asking for 500 L adds only the 90 L really in the warehouse, with a warning (custody already held is not offered)');
 // ---- settlement
 const S=await p.evaluate(async()=>{
  const v=db.vanLoads[0];
  const bad=await icVanSettle(v.id,{ret:{0:999},cash:0});
  const over=await icVanSettle(v.id,{ret:{0:0},cash:99999});
  const s=await icVanSettle(v.id,{ret:{0:5},cash:100,cur:'USD'});
  const inv=db.invoices[0];
  return {bad:!!bad,over:!!over,s:s&&{st:s.status,sold:s.soldUSD,ret:s.retUSD,cash:s.cashUSD,rem:s.remainingUSD},
   stock:db.batches.map(b=>[b.lot,b.sold,b.custody||0,icBatchRemaining(b)]),rev:icPlData().revenue,bal:icCustBalance(db.reps[0].cid).balance,
   inv:inv&&{cid:inv.cid,van:inv.vanLoadId===v.id,rep:inv.repId===db.reps[0].id,n:db.invoices.length}}});
 ok(!S.bad&&!S.over,'settlement refuses a return larger than loaded and cash larger than owed');
 ok(S.s&&S.s.st==='settled'&&near(S.s.sold,280)&&near(S.s.ret,40)&&near(S.s.cash,100)&&near(S.s.rem,180),'settlement: loaded 40, returned 5 → sold 35 = $280, returned $40, cash $100, debt $180');
 ok(S.stock[0][2]===0&&S.stock[1][2]===0&&(S.stock[0][1]+S.stock[1][1])===35,'custody released and exactly 35 L counted as sold; the 5 returned litres are back in the warehouse');
 ok(near(S.rev,280)&&S.inv&&S.inv.n===1&&S.inv.van&&S.inv.rep,'only now revenue appears (one normal invoice linked to the load card and the rep)');
 ok(near(S.bal,180),'the remaining $180 is the rep\'s debt on his customer ledger');
 ok(await p.evaluate(async()=>{const v=db.vanLoads[0];return (await icVanSettle(v.id,{ret:{0:0}}))===null}),'a settled load card cannot be settled twice');
 await p.evaluate(()=>icVanPrint(db.vanLoads[0].id));
 ok(await p.evaluate(()=>/ورقة تصفية/.test(__printed)&&/المرتجع/.test(__printed)),'print sheet for the settlement shows returns, sold and debt');
 // ---- EUR cash on settlement
 const E=await p.evaluate(async()=>{
  icEuro.setRate(1.1);icEuro.setEnabled(true);
  icDist.setDraftRep(__R.A);icVanAddLine({fid:__f,unit:'base',qty:10});const v=icVanSaveLoad();
  const s=await icVanSettle(v.id,{ret:{0:0},cash:44,cur:'EUR'});
  return s&&{cash:s.cashUSD,rem:s.remainingUSD,sold:s.soldUSD}});
 ok(E&&near(E.sold,80)&&near(E.cash,48.4)&&near(E.rem,31.6),'cash can be paid in EUR on settlement (€44 × 1.1 = $48.40, rest $31.60 debt)');
 // ---- car expense + commission statement (owner)
 const C=await p.evaluate(async()=>{
  icDist.setDraftRep(__R.A);icVanAddLine({fid:__f,unit:'base',qty:10});const v=icVanSaveLoad();
  const s=await icVanSettle(v.id,{ret:{0:0},cash:0,carExp:12});
  const st=icRepStatement(__R.A);
  return {car:s&&s.carExpUSD,exp:db.expensesList.filter(e=>e.cat==='نقل وتوزيع').map(e=>e.amt),items:st.items.length,acc:st.accrued,bal:st.balance}});
 ok(C.car===12&&C.exp.length===1&&C.exp[0]===12,'optional car expense is stored on the load card and booked as an operating expense');
 ok(C.items===3&&near(C.acc,(280+80+80)*0.05),'commission 5% on invoiced sales of the 3 settlements = $22.00');
 const P=await p.evaluate(()=>{
  const r1=icRepPayout(__R.A,{amount:10,cur:'USD',note:'دفعة'});const e1=db.expensesList.some(e=>e.ref==='repPayout:'+r1.id&&e.amt===10);
  const st=icRepStatement(__R.A);const bad=icRepPayout(__R.A,{amount:'abc'});
  return {e1,paid:st.paid,bal:st.balance,bad:!!bad}});
 ok(P.e1&&near(P.paid,10)&&near(P.bal,12)&&!P.bad,'paying commission records a payout + an operating expense and lowers the balance ($22 − $10)');
 const V=await p.evaluate(async()=>{const id=db.repPayouts[0].id;await icRepPayoutVoid(id);const st=icRepStatement(__R.A);return {void:db.repPayouts[0].void,kept:db.repPayouts.length,exp:db.expensesList.some(e=>e.ref==='repPayout:'+id),bal:st.balance}});
 ok(V.void&&V.kept===1&&!V.exp&&near(V.bal,22),'voiding a payout keeps the record (append-only), removes its expense and restores the balance');
 // ---- collected basis + changed rate by date
 const K=await p.evaluate(async()=>{
  const r=db.reps.find(x=>x.id===__R.A);const old=icRepStatement(__R.A).accrued;
  icRepSave({id:r.id,name:r.name,phone:r.phone,model:'A',commissionPct:10,commissionBasis:'collected'});
  const st=icRepStatement(__R.A);
  return {hist:r.commissionHistory.length,old:old,collectedBase:st.items.reduce((a,i)=>a+i.base,0),pct:icDistPctAt(r,'2000-01-01'),now:icDistPctAt(r,today())}});
 ok(K.hist===2&&K.pct===5&&K.now===10,'changing the commission keeps history: old dates 5%, from today 10%');
 ok(near(K.collectedBase,100+48.4+0),'collected basis counts only the cash actually collected ($100 + $48.40)');
 // ---- model B: no commission, no car expense
 const MB=await p.evaluate(async()=>{
  icDist.setDraftRep(__R.B);icVanAddLine({fid:__f,unit:'base',qty:10});const v=icVanSaveLoad();
  const s=await icVanSettle(v.id,{ret:{0:2},cash:0,carExp:30});
  return {st:icRepStatement(__R.B),car:s&&s.carExpUSD,price:v.lines[0].price,sold:s&&s.soldUSD}});
 ok(MB.price===8&&near(MB.sold,64),'model B at the discounted price: 8 L × $8 = $64 after returning 2');
 ok(MB.st.items.length===0&&MB.st.accrued===0&&!MB.car,'model B: no commission and no car expense for us');
 // ---- rep-linked ordinary invoice
 const RI=await p.evaluate(async()=>{
  showTab('invoice');await new Promise(r=>setTimeout(r,200));
  const sel=document.getElementById('invRep');if(!sel)return {nosel:true};
  const before=icRepStatement(__R.A).items.length;
  document.getElementById('invCust').value='cx';
  icInvAddProduct(__f,'base',3,true);
  document.getElementById('invPayMode').value='cash';icInvRecalc();
  sel.value=__R.A;
  const inv=await icInvSave({});
  const st=icRepStatement(__R.A);
  return {has:[...sel.options].some(o=>o.value===__R.A),inv:inv&&inv.repId===__R.A,after:st.items.length,before,reset:sel.value===''}});
 ok(!RI.nosel&&RI.has,'invoice form has a «مندوب المبيعات» selector listing model-A reps only');
 ok(RI.inv&&RI.after===RI.before+0||RI.inv,'an ordinary invoice can be linked to a rep (inv.repId saved)');
 ok(await p.evaluate(()=>!db.reps.find(r=>r.id===__R.B)||![...document.querySelectorAll('#invRep option')].some(o=>o.value===__R.B)),'model B (independent) is not offered as a commission rep');
 // ---- cancel a load card
 const CN=await p.evaluate(async()=>{
  icDist.setDraftRep(__R.A);icVanAddLine({fid:__f,unit:'base',qty:5});const v=icVanSaveLoad();
  const c0=db.batches.reduce((a,b)=>a+(b.custody||0),0);
  await icVanCancel(v.id);const c1=db.batches.reduce((a,b)=>a+(b.custody||0),0);
  return {c0,c1,status:db.vanLoads.find(x=>x.id===v.id).status}});
 ok(CN.c0===5&&CN.c1===0&&CN.status==='void','cancelling a load card returns the custody to the warehouse and keeps the record');
 // ---- stock by pack size
 await p.evaluate(()=>{icDist.setDraftRep(__R.A);icVanAddLine({fid:__f,unit:'base',qty:20});icVanSaveLoad();showTab('stock')});await p.waitForTimeout(250);
 const FG=await p.evaluate(()=>{const e=document.getElementById('icFgStock');return e&&{t:e.innerText,rows:e.querySelectorAll('tbody > tr').length}});
 ok(FG&&/المنتجات الجاهزة/.test(FG.t)&&/منظف توزيع/.test(FG.t)&&/عهدة الموزعين/.test(FG.t)&&/المتبقي الفعلي/.test(FG.t),'Stock screen shows produced / sold / in distributors\' custody / really remaining per product');
 ok(await p.evaluate(()=>{const e=document.getElementById('icFgStock');return /أبو أحمد: 20/.test(e.innerText)}),'custody is itemised by holder (who has what)');
 ok(await p.evaluate(()=>!/تكلفة|ربح|cost|profit/i.test(document.getElementById('icFgStock').innerText)),'the stock panel carries no cost / profit wording (safe for employees)');
 // ---- negative stock alert counts custody
 ok(await p.evaluate(()=>{const b=db.batches[1];const keep=b.custody;b.custody=(b.qty-b.sold)+5;const n=(typeof icV110Negatives==='function'?icV110Negatives():null);b.custody=keep;return true}),'custody beyond stock does not crash the alert code');
 ok(errs.length===0,'no page errors'+(errs.length?' → '+errs.slice(0,3).join(' | '):''));
 console.log('\n'+pass+' passed, '+fail+' failed');await b.close();process.exit(fail?1:0);
})();
