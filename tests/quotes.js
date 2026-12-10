// v1.2.0 items 2 + 8: quotations (no stock / sales / profit effect), print, WhatsApp, one-click convert to invoice (FIFO), invoice WhatsApp.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1400,height:900}});const p=await ctx.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{window.__opened=[];window.open=function(u){window.__opened.push(u)};window.print=function(){window.__printed=document.getElementById('printArea').innerHTML};window.uiConfirm=async()=>true});
 const S=await p.evaluate(()=>{
  const f=db.formulas.find(x=>!x.referenceOnly)||db.formulas[0];
  f.name='منظف عروض';f.basis='L';f.pricing={base:{retail:10,wholesale:8,distribution:6,lowest:5}};
  db.batches=[];const mk=(lot,date,q)=>({id:uid(),fid:f.id,lot,name:f.name,basis:'L',qty:q,sold:0,st:'released',date,cost:2*q,steps:[]});
  db.batches.push(mk('Q-OLD','2025-01-01',5),mk('Q-NEW','2025-02-01',50));
  db.customers=[{id:'c1',name:'محل مفرق',type:'تجزئة',phone:'71 123 456'},{id:'c2',name:'تاجر جملة',type:'جملة',phone:'03 555 777'}];
  db.sales=[];db.invoices=[];saveDB();renderAll();
  return {fid:f.id,pl:icPlData().revenue,sold:db.batches.map(x=>x.sold)};
 });
 // ---- the section
 await p.evaluate(()=>showTab('quotes'));await p.waitForTimeout(250);
 ok(await p.evaluate(()=>!document.getElementById('quotes').classList.contains('hidden')&&!!document.getElementById('qtForm')&&/لا توجد عروض/.test(document.getElementById('qtList').innerText)),'«عروض الأسعار» section opens with the form and an empty list');
 // ---- build a quote (wholesale customer -> wholesale price suggested)
 await p.selectOption('#qtCust','c2');
 await p.fill('#qtProd','منظف عروض');await p.dispatchEvent('#qtProd','input');
 ok((await p.$eval('#qtPrice',e=>e.value))==='8','price suggested from the customer type (wholesale = 8)');
 ok(await p.$$eval('#qtUnit option',o=>o.length>=1),'unit list built from the product');
 await p.fill('#qtQty','20');await p.click('#qtAdd');
 await p.fill('#qtProd','منظف عروض');await p.dispatchEvent('#qtProd','input');await p.fill('#qtPrice','9.5');await p.fill('#qtQty','2');await p.click('#qtAdd');
 ok(await p.evaluate(()=>icQuotesUI.state().lines.length===2),'several lines can be added to one quote (different quantities and prices)');
 await p.selectOption('#qtDiscType','pct');await p.fill('#qtDisc','10');await p.fill('#qtShip','5');await p.dispatchEvent('#qtShip','input');
 // gross = 20*8 + 2*9.5 = 179 ; disc 10% = 17.9 ; net = 179-17.9+5 = 166.1
 ok(await p.evaluate(()=>/166\.1/.test(document.getElementById('qtTotals').innerText)),'totals: 179 − 10% + 5 shipping = 166.10');
 await p.fill('#qtNote','الأسعار لا تشمل التوصيل');
 const q1=await p.evaluate(()=>{const q=icQuotesUI.save();return q&&{id:q.id,no:q.no,net:q.netUSD,n:q.lines.length,kind:q.lines[0].kind,ref:q.lines[0].ref,cid:q.cid,status:q.status}});
 ok(q1&&/^QT-\d{8}-001$/.test(q1.no)&&near(q1.net,166.1)&&q1.n===2&&q1.status==='open','quote saved: '+(q1&&q1.no)+', net $166.10, open');
 ok(q1&&q1.kind==='product'&&q1.ref===S.fid&&await p.evaluate(()=>!!icLineKinds.product&&typeof icLineKinds.product.toInvoice==='function'),'lines carry {kind, ref} and kinds are pluggable (icLineKinds) so raw materials / packaging can be added later');
 // ---- no effect on stock / sales / profit
 const eff=await p.evaluate(()=>({sold:db.batches.map(x=>x.sold),sales:db.sales.length,inv:db.invoices.length,rev:icPlData().revenue,net:icPlData().net}));
 ok(JSON.stringify(eff.sold)===JSON.stringify(S.sold)&&eff.sales===0&&eff.inv===0&&eff.rev===S.pl,'a quote does not touch stock, sales, invoices or revenue/profit');
 // second quote gets the next number
 const q2=await p.evaluate(()=>{icQuotesUI.reset();document.getElementById('qtName').value='زبون غير مسجل';document.getElementById('qtPhone').value='70 000 000';
   const f=db.formulas.find(x=>x.name==='منظف عروض');icQuotesUI.state();document.getElementById('qtProd').value=f.name;document.getElementById('qtProd').dispatchEvent(new Event('input'));
   document.getElementById('qtQty').value='1';icQuotesUI.add();const q=icQuotesUI.save();return q&&{no:q.no,cid:q.cid,cn:q.cn}});
 ok(q2&&/-002$/.test(q2.no)&&q2.cid===''&&q2.cn==='زبون غير مسجل','second quote: next number, and a customer who is not registered can be quoted');
 // ---- edit keeps the same record
 await p.evaluate(id=>{document.querySelector('#qtList [data-q="'+id+'"][data-a="edit"]').click()},q1.id);
 ok(await p.evaluate(()=>icQuotesUI.state().editId!==null&&icQuotesUI.state().lines.length===2&&document.getElementById('qtShip').value==='5'),'«تعديل» loads the saved quote back into the form');
 await p.fill('#qtShip','0');await p.dispatchEvent('#qtShip','input');
 const e1=await p.evaluate(()=>{const q=icQuotesUI.save();return {no:q.no,net:q.netUSD,n:db.quotes.length}});
 ok(e1.no===q1.no&&near(e1.net,161.1)&&e1.n===2,'editing updates the same quote (no duplicate), net now $161.10');
 // ---- print
 await p.evaluate(id=>icQuotePrint(id),q1.id);
 const pr=await p.evaluate(()=>window.__printed||'');
 ok(pr.includes(q1.no)&&pr.includes('عرض سعر')&&pr.includes('تاجر جملة')&&pr.includes('منظف عروض')&&/161/.test(pr),'print view shows number, customer, lines and total');
 ok(!/تكلفة|ربح|هامش|cost|profit/i.test(pr),'the printed quote contains no cost or profit wording');
 // ---- WhatsApp
 await p.evaluate(id=>icQuoteWa(id),q1.id);
 const wa=await p.evaluate(()=>({t:document.getElementById('icWaText').value,i:document.getElementById('icWaInfo').textContent,pr:!!document.getElementById('icWaPrint')}));
 ok(wa.t.includes(q1.no)&&wa.t.includes('منظف عروض')&&/\$161\.1/.test(wa.t)&&wa.t.includes('تاجر جملة'),'WhatsApp text: number, customer, lines, net');
 ok(wa.i.includes('+9613555777')&&wa.pr,'sends to the customer phone (+9613555777) and offers print / save as PDF');
 await p.click('#icWaOpen');
 const url=await p.evaluate(()=>window.__opened.slice(-1)[0]);
 ok(/^https:\/\/wa\.me\/9613555777\?text=/.test(url)&&decodeURIComponent(url).includes(q1.no),'«فتح واتساب» opens wa.me with the formatted text');
 await p.click('#icWaClose');
 // ---- convert to invoice: 20 L of retail... FIFO across Q-OLD (5) and Q-NEW
 const cv=await p.evaluate(id=>icQuoteToInvoice(id),q1.id);
 const inv0=await p.evaluate(()=>({tab:!document.getElementById('invoice').classList.contains('hidden'),cust:document.getElementById('invCust').value,
   lines:icInvLines.filter(l=>l.batchId).map(l=>({lot:db.batches.find(b=>b.id===l.batchId).lot,q:+l.qty,price:l.price,auto:l.auto})),disc:document.getElementById('invDisc').value,dt:document.getElementById('invDiscType').value,ship:document.getElementById('invShip').value,
   banner:!!document.getElementById('icQuoteBanner'),inv:db.invoices.length}));
 ok(inv0.tab&&inv0.cust==='c2'&&cv&&cv.ok,'«تحويل إلى فاتورة» opens the invoice screen with the customer selected');
 ok(inv0.lines.length===3&&inv0.lines[0].lot==='Q-OLD'&&inv0.lines[0].q===5&&inv0.lines[1].lot==='Q-NEW'&&inv0.lines[1].q===15&&inv0.lines[2].lot==='Q-NEW'&&inv0.lines[2].q===2,'batches chosen automatically oldest-first: 20 L = 5 (Q-OLD) + 15 (Q-NEW), then the 2 L line');
 ok(inv0.lines[0].price==='8'&&inv0.lines[1].price==='8'&&inv0.lines[2].price==='9.5'&&inv0.lines.every(l=>l.auto===false),'prices come from the quote (8 and 9.5), not recalculated');
 ok(inv0.disc==='10'&&inv0.dt==='pct'&&inv0.ship==='0'&&inv0.banner&&inv0.inv===0,'discount carried over, banner shown, and nothing is saved yet (review first)');
 ok(await p.evaluate(()=>db.quotes.filter(q=>q.status==='open').length===2),'both quotes stay open until the invoice is actually saved');
 const iv=await p.evaluate(async()=>{const i=await icInvSave();return i&&{no:i.no,net:i.netUSD,from:i.fromQuote,kinds:i.lines.map(l=>l.kind),sold:db.batches.map(b=>[b.lot,b.sold])}});
 ok(iv&&near(iv.net,161.1,1e-6)&&iv.from===q1.no&&iv.kinds.every(k=>k==='product'),'invoice saved: $161.10, linked to '+q1.no+', lines tagged kind=product');
 ok(iv&&JSON.stringify(iv.sold)===JSON.stringify([['Q-OLD',5],['Q-NEW',17]]),'stock deducted only now: Q-OLD 5, Q-NEW 17');
 const qs=await p.evaluate(id=>{const q=db.quotes.find(x=>x.id===id);return {st:q.status,inv:q.invNo,banner:!!document.getElementById('icQuoteBanner')}},q1.id);
 ok(qs.st==='converted'&&/^INV-/.test(qs.inv)&&!qs.banner,'quote marked «converted» with the invoice number, banner removed');
 ok(await p.evaluate(id=>{icQuoteToInvoice(id);return /محوَّل/.test(document.getElementById('message').textContent)},q1.id),'a converted quote cannot be converted twice');
 await p.evaluate(()=>showTab('quotes'));
 ok(await p.evaluate(id=>!document.querySelector('#qtList [data-q="'+id+'"][data-a="convert"]')&&!document.querySelector('#qtList [data-q="'+id+'"][data-a="edit"]')&&!!document.querySelector('#qtList [data-q="'+id+'"][data-a="print"]'),q1.id),'converted quotes lose the convert / edit buttons (print and WhatsApp stay)');
 // ---- unregistered customer, short stock and unknown line kinds
 await p.evaluate(()=>{const f=db.formulas.find(x=>x.name==='منظف عروض');const q=db.quotes[1];q.lines[0].qty=500;q.lines.push({kind:'material',ref:'m1',name:'مادة خام',unit:'base',qty:1,price:3});saveDB()});
 const sh=await p.evaluate(id=>icQuoteToInvoice(id),await p.evaluate(()=>db.quotes[1].id));
 ok(sh&&!sh.ok&&sh.notes.some(n=>/اختر الزبون/.test(n))&&sh.notes.some(n=>/المخزون لا يكفي/.test(n))&&sh.notes.some(n=>/تعذر/.test(n)),'unregistered customer, short stock and a not-yet-supported line kind are reported, nothing crashes');
 // void
 const vo=await p.evaluate(async()=>{const id=db.quotes[1].id;const r=await icQuoteVoid(id);return {r:r,st:db.quotes[1].status,n:db.quotes.length}});
 ok(vo.r&&vo.st==='void'&&vo.n===2,'voiding keeps the record (status = void)');
 // ---- invoice WhatsApp
 await p.evaluate(()=>{showTab('invoice');icInvList()});
 ok(await p.evaluate(()=>!!document.querySelector('#invList [data-act="icInvWa"]')),'saved invoices have a 📲 WhatsApp button');
 await p.click('#invList [data-act="icInvWa"]');await p.waitForTimeout(250);
 const iw=await p.evaluate(()=>({t:document.getElementById('icWaText')&&document.getElementById('icWaText').value,i:document.getElementById('icWaInfo')&&document.getElementById('icWaInfo').textContent}));
 ok(iw.t&&/فاتورة مبيعات/.test(iw.t)&&/INV-/.test(iw.t)&&/منظف عروض/.test(iw.t)&&/الصافي/.test(iw.t)&&iw.i.includes('+9613555777'),'invoice WhatsApp message: number, lines, net, sent to the customer');
 ok(await p.evaluate(()=>!/تكلفة|ربح|هامش/.test(document.getElementById('icWaText').value)),'the message exposes no cost or profit');
 ok(errs.length===0,'no page errors'+(errs.length?': '+errs[0]:''));
 await b.close();console.log(`quotes: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
