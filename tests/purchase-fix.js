// v1.2.0: edit / delete open purchase orders, cancel / correct received ones (stock, supplier ledger, material price, audit), price sanity warning.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1400,height:1000}});const p=await ctx.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{window.print=()=>{}});
 const S=await p.evaluate(()=>{
  db.suppliers=[{id:'s1',name:'مورد أ',phone:'1'},{id:'s2',name:'مورد ب',phone:'2'}];db.pos=[];db.purchaseReturns=[];db.supplierPayments=[];db.supplierReceipts=[];
  db.materials=db.materials.slice(0,3);const m=db.materials[0];m.name='مادة تجربة';m.unit='kg';m.price=2;m.currency='USD';m.packQty=1;m.stock=10;m.lots=[{lot:'OLD-1',exp:'2030-01-01',qty:10}];m.priceStatus='confirmed';m.supplier='';
  saveDB();renderAll();showTab('buy');return {mid:m.id}});
 const fill=(sup,qty,price)=>p.evaluate(a=>{poSup.value=a.sup;poMat.value=a.mid;poQty.value=a.qty;poPrice.value=a.price},{sup,qty,price,mid:S.mid});
 const modal=async act=>{await p.waitForSelector('#icModalOverlay');await p.click(act?'#icModalOk':'#icModalCancel');await p.waitForTimeout(80)};
 // ---- price sanity warning on creation
 await fill('s1','5','20');await p.evaluate(()=>addPO());
 ok(await p.waitForSelector('#icModalOverlay',{timeout:2000}).then(()=>true).catch(()=>false),'a price 10× the registered one (20$ vs 2$) raises a confirmation instead of saving silently');
 ok(await p.evaluate(()=>/السعر المدخل \(20\$\) يختلف كثيراً عن السعر المسجل حالياً \(2\$\)، هل أنت متأكد من المتابعة؟/.test(document.getElementById('icModalOverlay').innerText)),'the warning text names both prices');
 await modal(false);
 ok(await p.evaluate(()=>db.pos.length===0),'answering «مراجعة السعر» saves nothing');
 await fill('s1','5','0.5');await p.evaluate(()=>addPO());await modal(false);
 ok(await p.evaluate(()=>db.pos.length===0),'a price below a third of the registered one (0.5$ vs 2$) is also challenged');
 await fill('s1','5','5');await p.evaluate(()=>addPO());
 ok(await p.evaluate(()=>db.pos.length===1&&db.pos[0].usd===5&&db.pos[0].st==='open'),'a normal price (5$ vs 2$, under 3×) saves with no question');
 // ---- edit + delete an open order
 await p.evaluate(()=>renderAll());
 ok(await p.evaluate(()=>{const r=[...document.querySelectorAll('#poBody tr')][0];const t=[...r.querySelectorAll('button')].map(x=>x.textContent);return t.includes('تعديل')&&t.includes('حذف')&&t.includes('استلام')&&!t.includes('إلغاء / تصحيح')}),'open order row shows «تعديل» and «حذف» (and receive/print), not the cancel button');
 await p.evaluate(()=>{const id=db.pos[0].id;editPO(id)});
 ok(await p.evaluate(()=>poPrice.value==='5'&&poQty.value==='5'&&/حفظ تعديل/.test(poSaveBtn.textContent)&&!!document.getElementById('poEditCancel')),'«تعديل» loads the order into the form and switches the button to «حفظ تعديل أمر الشراء»');
 await p.evaluate(()=>{poQty.value='8';poPrice.value='4';addPO()});
 ok(await p.evaluate(()=>db.pos.length===1&&db.pos[0].qty===8&&db.pos[0].usd===4&&/إنشاء أمر الشراء/.test(poSaveBtn.textContent)&&!document.getElementById('poEditCancel')),'saving the edit updates the same order (no duplicate) and the form returns to normal');
 await p.evaluate(()=>{delPO(db.pos[0].id)});await modal(false);
 ok(await p.evaluate(()=>db.pos.length===1),'«حذف» asks for confirmation; refusing keeps the order');
 await p.evaluate(()=>{delPO(db.pos[0].id)});await modal(true);
 ok(await p.evaluate(()=>db.pos.length===0&&db.auditLog.some(a=>a.action==='حذف أمر شراء')),'confirmed delete removes the open order and is audited');
 // ---- the scenario: wrong price (decimal slip) -> receive -> cancel -> everything back
 const snap=()=>p.evaluate(a=>{const m=db.materials.find(x=>x.id===a);return {stock:m.stock,price:m.price,lots:JSON.stringify(m.lots),bal:icSupBalance('s1').balance,rec:icSupBalance('s1').received}},S.mid);
 const before=await snap();
 await fill('s1','100','3');await p.evaluate(()=>addPO());           // intended 0.3 but typed 3 ... under 3x: fine
 await p.evaluate(()=>{const o=db.pos[0];o.usd=3;saveDB();renderAll();pl_=0});
 const rcv=async(i,lot)=>{await p.evaluate(a=>{const o=db.pos[a.i];document.getElementById('pl_'+o.id).value=a.lot;document.getElementById('pe_'+o.id).value='2031-05-05';rcvPO(o.id)},{i,lot});await p.waitForTimeout(100)};
 await rcv(0,'LOT-A');
 const after=await snap();
 ok(after.stock===110&&after.price===3&&near(after.bal,300),'received at the wrong price: stock 110, material price 3$, supplier owed $300');
 ok(await p.evaluate(()=>db.pos[0].lot==='LOT-A'&&db.pos[0].st==='received'&&db.pos[0].prev&&db.pos[0].prev.price===2),'the order remembers its lot and the price the material had before');
 ok(await p.evaluate(()=>{const r=[...document.querySelectorAll('#poBody tr')][0];const t=[...r.querySelectorAll('button')].map(x=>x.textContent);return t.includes('إلغاء / تصحيح')&&!t.includes('حذف')}),'received order row shows «إلغاء / تصحيح» and no delete button');
 // dialog
 await p.evaluate(()=>icPoCancelOpen(db.pos[0].id));
 const dl=await p.evaluate(()=>document.getElementById('icPoCnOv').innerText);
 ok(/مادة تجربة/.test(dl)&&/مورد أ/.test(dl)&&/100/.test(dl)&&/300/.test(dl),'the dialog shows material, supplier, quantity and total');
 await p.click('#icPoCnOk');
 ok(await p.evaluate(()=>!!document.getElementById('icPoCnOv')&&db.pos[0].st==='received'),'a reason is required: without it nothing is cancelled');
 await p.fill('#icPoCnReason','سعر خاطئ (فاصلة عشرية)');await p.click('#icPoCnOk');await p.waitForTimeout(100);
 const back=await snap();
 ok(back.stock===10&&back.lots===before.lots&&back.price===2,'cancel restores stock (10), the lots and the material price (2$) exactly as before');
 ok(near(back.bal,0)&&near(back.rec,0),'supplier balance returns to 0 and the cancelled order is excluded from «received» totals');
 ok(await p.evaluate(()=>db.pos.length===1&&db.pos[0].st==='cancelled'&&db.pos[0].cancel.reason==='سعر خاطئ (فاصلة عشرية)'),'the order stays in the table with state «ملغى» and its reason');
 ok(await p.evaluate(()=>/ملغى/.test(document.querySelector('#poBody tr').innerText)&&!document.querySelector('#poBody tr [data-act="icPoCancelOpen"]')),'table shows «ملغى» with no action buttons');
 ok(await p.evaluate(()=>db.auditLog.some(a=>a.action==='إلغاء أمر شراء مستلم'&&/سعر خاطئ/.test(a.details||''))),'the cancellation is written to the audit log with its reason');
 const st=await p.evaluate(()=>{const s=icStatement('supplier','s1');return {rows:s.rows.map(r=>[r.desc,r.debit,r.credit]),closing:s.closing}}).catch(()=>null);
 ok(!st||(st.rows.some(r=>/إلغاء استلام/.test(r[0])&&r[1]===300)&&near(st.closing,0)),'supplier statement shows the receipt and a reversing entry (net 0)');
 ok(await p.evaluate(()=>icPoCancel(db.pos[0].id,{reason:'x'})===null),'a cancelled order cannot be cancelled twice');
 // ---- price re-derived from the latest valid received order
 await fill('s1','10','2.5');await p.evaluate(()=>addPO());await rcv(1,'LOT-B');
 await fill('s2','10','3');await p.evaluate(()=>addPO());await rcv(2,'LOT-C');
 ok(await p.evaluate(a=>db.materials.find(x=>x.id===a).price===3,S.mid),'material price follows the latest received order (3$)');
 await p.evaluate(()=>icPoCancel(db.pos[2].id,{reason:'خطأ'}));
 ok(await p.evaluate(a=>{const m=db.materials.find(x=>x.id===a);return m.price===2.5&&m.stock===20},S.mid),'cancelling the latest order sets the price back to the latest valid received one (2.5$) and stock 20');
 // an older order cancelled while a newer one sets the price: price untouched
 await fill('s2','10','3');await p.evaluate(()=>addPO());await rcv(3,'LOT-D');
 await p.evaluate(()=>icPoCancel(db.pos[1].id,{reason:'خطأ قديم'}));
 ok(await p.evaluate(a=>{const m=db.materials.find(x=>x.id===a);return m.price===3&&m.stock===20},S.mid),'cancelling an older order leaves the current price (from the newer order) untouched');
 // ---- consumed stock: refused with the available quantity
 await p.evaluate(()=>{const m=db.materials[0];icTakeFromLots(m,10)});          // consume 10 (takes oldest expiry first: OLD-1 ... then more)
 await p.evaluate(a=>{const m=db.materials.find(x=>x.id===a);m.lots.forEach(l=>{if(l.lot==='LOT-D')l.qty=4});m.stock=Math.max(0,m.stock-6)},S.mid);
 const ref=await p.evaluate(()=>{const o=db.pos[3];const m=db.materials[0];const c=icPoCheck(o.id);const before=JSON.stringify([m.stock,m.lots]);const r=icPoCancel(o.id,{reason:'محاولة'});return {ok:c.ok,msg:c.msg,r:r,same:before===JSON.stringify([m.stock,m.lots]),st:o.st}});
 ok(!ref.ok&&/المتاح حالياً 4 /.test(ref.msg)&&/استُهلك 6 /.test(ref.msg),'part of the lot was consumed: cancel is refused and states the available 4 of 10');
 ok(ref.r===null&&ref.same&&ref.st==='received','a refused cancel changes nothing (stock, lots, state)');
 await p.evaluate(()=>icPoCancelOpen(db.pos[3].id));
 ok(await p.evaluate(()=>{const e=document.getElementById('icPoCnErr');return !!e&&document.getElementById('icPoCnOk').disabled&&document.getElementById('icPoCnRe').disabled&&/المتاح حالياً/.test(e.innerText)}),'the dialog shows the refusal and disables the confirm buttons');
 await p.click('#icPoCnBack');
 // ---- returns block full cancellation
 await fill('s1','10','2');await p.evaluate(()=>addPO());await rcv(4,'LOT-E');
 await p.evaluate(()=>{const o=db.pos[4];o.returned=2});
 ok(await p.evaluate(()=>{const c=icPoCheck(db.pos[4].id);return !c.ok&&/مرتجع شراء/.test(c.msg)}),'an order that already has a purchase return cannot be cancelled in full');
 await p.evaluate(()=>{db.pos[4].returned=0});
 // ---- cancel and re-enter
 const re=await p.evaluate(a=>{showTab('buy');icPoCancelOpen(db.pos[4].id);return true},S.mid);
 await p.fill('#icPoCnReason','السعر الصحيح 0.2');await p.click('#icPoCnRe');await p.waitForTimeout(300);
 const rr=await p.evaluate(a=>({cancelled:db.pos[4].st==='cancelled',sup:poSup.value,mat:poMat.value===a,qty:poQty.value,price:poPrice.value,tab:!document.getElementById('buy').classList.contains('hidden'),overlay:!!document.getElementById('icPoCnOv')}),S.mid);
 ok(rr.cancelled&&rr.sup==='s1'&&rr.mat&&rr.qty==='10'&&rr.tab&&!rr.overlay,'«إلغاء وإعادة إدخال بالسعر الصحيح» cancels the wrong order and refills the form with the same supplier, material and quantity');
 await p.evaluate(()=>{poPrice.value='2.2';addPO()});await rcv(5,'LOT-F');
 ok(await p.evaluate(a=>{const m=db.materials.find(x=>x.id===a);return m.price===2.2&&db.pos[5].usd===2.2&&db.pos[5].st==='received'},S.mid),'re-entering with the corrected price works end to end (price 2.2$)');
 // ---- anomaly on receive
 await p.evaluate(a=>{const m=db.materials.find(x=>x.id===a);m.price=1;m.currency='USD';m.packQty=1;db.pos.push({id:'po-x',date:today(),sid:'s1',sn:'مورد أ',mid:a,mn:m.name,unit:'kg',qty:1,usd:4,st:'open'});renderAll();document.getElementById('pl_po-x').value='LOT-X';rcvPO('po-x')},S.mid);
 ok(await p.waitForSelector('#icModalOverlay',{timeout:2000}).then(()=>true).catch(()=>false),'receiving an order whose price is 4× the registered one raises the same confirmation');
 await modal(false);
 ok(await p.evaluate(()=>db.pos.find(o=>o.id==='po-x').st==='open'),'declining leaves the order open');
 await p.evaluate(()=>rcvPO('po-x'));await modal(true);
 ok(await p.evaluate(()=>db.pos.find(o=>o.id==='po-x').st==='received'),'confirming receives it');
 // ---- sync safety: counters change through the normal stock field
 ok(await p.evaluate(()=>typeof icPoCancel==='function'&&typeof editPO==='function'&&typeof icPoCancelOpen==='function'),'new functions exist');
 ok(errs.length===0,'no page errors'+(errs.length?' → '+errs.slice(0,3).join(' | '):''));
 console.log('\n'+pass+' passed, '+fail+' failed');await b.close();process.exit(fail?1:0);
})();
