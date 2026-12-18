// v1.2.1: partial purchase-order receipt (open -> partial -> received), supplier ledger by what really arrived, cancel/correct/returns on partial orders.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1500,height:1000}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 const S=await p.evaluate(()=>{
  db.suppliers=[{id:'s1',name:'مورد أ',phone:'1'}];db.pos=[];db.purchaseReturns=[];db.supplierPayments=[];db.supplierReceipts=[];
  db.materials=db.materials.slice(0,3);const m=db.materials[0];m.name='مادة تجربة';m.unit='kg';m.price=2;m.currency='USD';m.packQty=1;m.stock=10;m.lots=[{lot:'OLD-1',exp:'2030-01-01',qty:10}];m.priceStatus='confirmed';m.supplier='';
  db.pos.push({id:'po1',date:'2026-12-01',sid:'s1',sn:'مورد أ',mid:m.id,mn:m.name,unit:'kg',qty:100,usd:3,st:'open'});
  saveDB();renderAll();showTab('buy');return {mid:m.id}});
 const snap=()=>p.evaluate(a=>{const m=db.materials.find(x=>x.id===a);const o=db.pos.find(x=>x.id==='po1');return {stock:m.stock,price:m.price,lots:JSON.stringify(m.lots),bal:icSupBalance('s1').balance,rec:icSupBalance('s1').received,st:o.st,got:icPoRcvQty(o)}},S.mid);
 const recv=(lot,q,exp)=>p.evaluate(a=>{document.getElementById('pl_po1').value=a.lot;document.getElementById('pe_po1').value=a.exp||'';document.getElementById('pq_po1').value=a.q;rcvPO('po1')},{lot,q,exp});
 const before=await snap();
 // ---- the row shows ordered / received / remaining and a qty-now input
 let row=await p.evaluate(()=>{const r=[...document.querySelectorAll('#poBody tr')][0];return {t:r.innerText,q:r.querySelector('#pq_po1')&&r.querySelector('#pq_po1').value}});
 ok(/مطلوب:\s*100/.test(row.t)&&/مستلم سابقاً:\s*0/.test(row.t)&&/متبقٍ:\s*100/.test(row.t)&&row.q==='100','open order shows ordered 100 / received 0 / remaining 100, and «المستلم الآن» defaults to the remainder');
 // ---- validation
 await recv('L1','150');
 ok((await snap()).st==='open'&&(await snap()).stock===10,'receiving more than the remainder is refused (nothing changes)');
 await recv('L1','0');ok((await snap()).stock===10,'receiving zero is refused');
 await p.evaluate(()=>{document.getElementById('pl_po1').value='';document.getElementById('pq_po1').value='10';rcvPO('po1')});ok((await snap()).stock===10,'a lot number is still required');
 // ---- 1st partial receipt: 40 of 100
 await recv('L1','40','2031-01-01');
 let a=await snap();
 ok(a.st==='partial'&&a.got===40,'status becomes «partial» after receiving 40 of 100');
 ok(a.stock===50&&a.lots===JSON.stringify([{lot:'OLD-1',exp:'2030-01-01',qty:10},{lot:'L1',exp:'2031-01-01',qty:40}]),'only 40 added to raw-material stock, with its own lot ('+a.stock+')');
 ok(Math.abs(a.rec-120)<1e-9&&Math.abs(a.bal-120)<1e-9,'supplier balance = 40 × 3 = $120 (the value actually received)');
 ok(a.price===3,'material price updated from the received price');
 row=await p.evaluate(()=>{const r=[...document.querySelectorAll('#poBody tr')][0];return {t:r.innerText,b:[...r.querySelectorAll('button')].map(x=>x.textContent),q:r.querySelector('#pq_po1').value}});
 ok(/مستلم سابقاً:\s*40/.test(row.t)&&/متبقٍ:\s*60/.test(row.t)&&row.q==='60'&&/مستلم جزئياً/.test(row.t),'row now shows received 40 / remaining 60 and the label «مستلم جزئياً»');
 ok(row.b.includes('استلام دفعة')&&row.b.includes('إغلاق على المستلم')&&row.b.includes('إلغاء / تصحيح')&&!row.b.includes('حذف')&&!row.b.includes('تعديل'),'partial order: «استلام دفعة», «إغلاق على المستلم», «إلغاء / تصحيح»; no edit / delete');
 ok(await p.evaluate(()=>{const o=db.pos.find(x=>x.id==='po1');editPO('po1');return window.__poEditId!=='po1'&&o.st==='partial'}),'a partially received order cannot be edited');
 ok(await p.evaluate(async()=>{await delPO('po1');return db.pos.length===1}),'a partially received order cannot be deleted');
 // ---- statement + audit
 ok(await p.evaluate(()=>db.auditLog.some(x=>x.action==='استلام جزئي لأمر شراء'&&/40/.test(x.details||x.detail||''))),'partial receipt is written to the audit log');
 // ---- 2nd partial: 35 more, same lot name different expiry
 await recv('L2','35');a=await snap();
 ok(a.st==='partial'&&a.got===75&&a.stock===85&&Math.abs(a.bal-225)<1e-9,'second delivery: received 75, stock 85, balance $225, still partial');
 // ---- statement shows one line per delivery
 const stm=await p.evaluate(()=>{const r=icStatement('supplier','s1');return {n:r.rows.filter(x=>/دفعة/.test(x.desc)).length,closing:r.closing,bal:icSupBalance('s1').balance}});
 ok(stm.n===2&&Math.abs(stm.closing-stm.bal)<1e-9&&Math.abs(stm.closing-225)<1e-9,'supplier statement lists one line per delivery and closes at the supplier balance ($225)');
 // ---- return against a partial order uses the received quantity
 ok(await p.evaluate(()=>{icPrRender();return [...document.getElementById('prPo').options].some(o=>/متاح 75/.test(o.textContent))}),'purchase return lists the partial order with 75 available (what was received)');
 // ---- 3rd: finishing it
 await recv('L3','25');a=await snap();
 ok(a.st==='received'&&a.got===100&&a.stock===110&&Math.abs(a.bal-300)<1e-9,'last delivery completes the order: status «received» (مكتمل), stock 110, balance $300');
 row=await p.evaluate(()=>{const r=[...document.querySelectorAll('#poBody tr')][0];return {t:r.innerText,b:[...r.querySelectorAll('button')].map(x=>x.textContent)}});
 ok(/مكتمل/.test(row.t)&&/3 دفعات/.test(row.t)&&row.b.includes('إلغاء / تصحيح'),'complete order shows «مكتمل», 3 deliveries and the cancel/correct button');
 ok(await p.evaluate(()=>{rcvPO('po1');return db.pos[0].rcv.length===3}),'a complete order cannot be received again');
 // ---- cancel the complete order made of 3 deliveries -> everything back
 await p.evaluate(()=>icPoCancel('po1',{reason:'سعر خاطئ'}));a=await snap();
 ok(a.st==='cancelled'&&a.stock===10&&a.lots===JSON.stringify([{lot:'OLD-1',exp:'2030-01-01',qty:10}])&&Math.abs(a.bal)<1e-9,'cancelling reverses all 3 lots, the stock (10) and the supplier balance (0)');
 ok(a.price===before.price,'material price returns to what it was before the first delivery ('+a.price+')');
 // ---- cancel a PARTIAL order: only what arrived is reversed
 await p.evaluate(a=>{db.pos=[{id:'po1',date:'2026-12-02',sid:'s1',sn:'مورد أ',mid:a,mn:'مادة تجربة',unit:'kg',qty:100,usd:3,st:'open'}];saveDB();renderAll()},S.mid);
 await recv('P1','30');a=await snap();
 ok(a.st==='partial'&&a.stock===40&&Math.abs(a.bal-90)<1e-9,'new order: 30 received -> stock 40, balance $90');
 ok(await p.evaluate(()=>icPoCheck('po1').ok===true),'a partial order can be cancelled while its lots are intact');
 await p.evaluate(()=>{db.materials[0].lots.find(l=>l.lot==='P1').qty=20;db.materials[0].stock=30});
 ok(await p.evaluate(()=>{const c=icPoCheck('po1');return c.ok===false&&/المتاح حالياً 20/.test(c.msg)}),'if 10 of the received 30 were consumed, cancel is refused and states what is available (20)');
 await p.evaluate(()=>{db.materials[0].lots.find(l=>l.lot==='P1').qty=30;db.materials[0].stock=40});
 await p.evaluate(()=>icPoCancel('po1',{reason:'إلغاء جزئي'}));a=await snap();
 ok(a.st==='cancelled'&&a.stock===10&&Math.abs(a.bal)<1e-9,'cancelling a partial order reverses only the 30 that arrived (stock 10, balance 0)');
 const cs=await p.evaluate(()=>{const o=db.pos[0];return {q:o.cancel.qty,v:o.cancel.amountUSD}});ok(cs.q===30&&cs.v===90,'cancel record keeps the received quantity (30) and value ($90)');
 // ---- close short
 await p.evaluate(a=>{db.pos=[{id:'po1',date:'2026-12-03',sid:'s1',sn:'مورد أ',mid:a,mn:'مادة تجربة',unit:'kg',qty:100,usd:3,st:'open'}];saveDB();renderAll()},S.mid);
 await recv('C1','60');
 await p.evaluate(()=>{window.__r=icPoCloseShort('po1')});await p.waitForSelector('#icModalOverlay');await p.click('#icModalOk');await p.waitForTimeout(150);
 a=await snap();const o2=await p.evaluate(()=>{const o=db.pos[0];return {q:o.qty,oq:o.orderQty,st:o.st}});
 ok(o2.st==='received'&&o2.q===60&&o2.oq===100&&a.stock===70&&Math.abs(a.bal-180)<1e-9,'«إغلاق على المستلم»: order becomes complete at 60 (ordered 100 kept as orderQty); stock and balance unchanged');
 // ---- legacy order received before v1.2.1 (no rcv[]) is read as one full delivery
 const lg=await p.evaluate(a=>{db.pos=[{id:'po1',date:'2026-11-01',sid:'s1',sn:'مورد أ',mid:a,mn:'مادة تجربة',unit:'kg',qty:20,usd:2,st:'received',lot:'OLDX',exp:'',rcvDate:'2026-11-02'}];return {q:icPoRcvQty(db.pos[0]),n:icPoRcv(db.pos[0]).length,bal:icSupBalance('s1').balance}},S.mid);
 ok(lg.q===20&&lg.n===1&&lg.bal===40,'a legacy «received» order (saved before partial receipt existed) still counts as one complete delivery (balance $40)');
 await p.evaluate(()=>{renderAll()});
 ok(await p.evaluate(()=>/مكتمل/.test(document.querySelector('#poBody').innerText)),'legacy received order shows «مكتمل»');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`partial-po: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
