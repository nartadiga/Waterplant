// v1.4.0 phase 9: the command bar finds customers, invoices, products, quotes (and for the owner suppliers / orders) and runs quick actions.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1400,height:1000}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));const reqs=[];p.on('request',r=>{if(!r.url().startsWith('file:')&&!r.url().startsWith('data:'))reqs.push(r.url())});
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{window.uiConfirm=async()=>true;
  const f=db.formulas.find(x=>!x.referenceOnly);f.name='منظف أرضيات لافندر';f.basis='L';f.pricing={base:{retail:3,wholesale:2.5,lowest:1}};
  db.batches=[{id:'B1',fid:f.id,lot:'P-1',name:f.name,basis:'L',qty:100,sold:0,custody:0,st:'released',date:'2026-12-01',cost:100,steps:[]}];
  db.customers=[{id:'c1',name:'سوبرماركت الأمل',type:'تجزئة',phone:'71 234 567'},{id:'c2',name:'مطعم الأرز',type:'جملة',phone:'03 111 222'}];
  db.sales=[{id:'s1',date:'2026-12-02',cid:'c1',cn:'سوبرماركت الأمل',bid:'B1',lot:'P-1',name:f.name,basis:'L',qty:5,rev:50,cost:10,paid:0,paid0:0}];
  db.invoices=[{id:'iv1',no:'INV-20261202-007',date:'2026-12-02',cid:'c1',cn:'سوبرماركت الأمل',lines:[],netUSD:50,paidUSD:0,remainingUSD:50,gross:50}];
  db.quotes=[{id:'q1',no:'QT-20261203-001',date:'2026-12-03',cid:'c2',cn:'مطعم الأرز',lines:[],netUSD:80,status:'open',valid:'2027-01-01'}];
  db.suppliers=[{id:'s9',name:'شركة الكيماويات',phone:''}];db.pos=[{id:'p1',date:'2026-12-04',sid:'s9',sn:'شركة الكيماويات',mid:'m',mn:'سلفونيك',unit:'kg',qty:10,usd:3,st:'open',supInv:'AB-5521'}];
  saveDB();renderAll()});
 const search=async(q)=>{await p.evaluate(()=>icOpenPalette());await p.fill('#icPaletteInput',q);await p.waitForTimeout(80);
  return p.evaluate(()=>[...document.querySelectorAll('#icPaletteList .ic-pal-cat, #icPaletteList .ic-pal-opt')].map(e=>(e.classList.contains('ic-pal-cat')?'## ':'')+e.innerText.replace(/\s+/g,' ').trim()))};
 const first=async(cat)=>{await p.evaluate(c=>{const cats=[...document.querySelectorAll('#icPaletteList .ic-pal-cat')];const h=cats.find(x=>x.textContent===c);let n=h&&h.nextElementSibling;if(n&&n.classList.contains('ic-pal-opt'))n.click()},cat);await p.waitForTimeout(150)};
 // ---- empty query: quick actions at the top
 const E0=await search('');
 ok(E0.includes('## إجراءات سريعة')&&E0.some(x=>/^فاتورة جديدة/.test(x))&&E0.some(x=>/^أمر شراء جديد/.test(x)),'with an empty query the bar offers quick actions (new invoice, quotation, quick sale, new purchase order)');
 // ---- customer by name (hamza / ta marbuta tolerant) and by phone
 const C1=await search('الامل');
 ok(C1.includes('## الزبائن')&&C1.some(x=>/سوبرماركت الأمل/.test(x)&&/عليه \$50/.test(x)),'«الامل» finds «سوبرماركت الأمل» (hamza ignored) and shows what he owes');
 const C2=await search('234 5');
 ok(C2.some(x=>/سوبرماركت الأمل/.test(x)),'a phone fragment finds the customer');
 await first('الزبائن');
 ok(await p.evaluate(()=>!document.getElementById('invoice').classList.contains('hidden')&&document.getElementById('invCust').value==='c1'),'choosing the customer opens the invoice screen with that customer selected');
 // ---- invoice number
 const I1=await search('INV-20261202-007');
 ok(I1.includes('## الفواتير')&&I1.some(x=>/INV-20261202-007/.test(x)),'an invoice is found by its number');
 const I2=await search('007');
 ok(I2.some(x=>/INV-20261202-007/.test(x)),'a part of the invoice number is enough');
 // ---- product -> adds a line to the invoice
 const P1=await search('لافندر');
 ok(P1.includes('## منتجات جاهزة للبيع'),'a product with released stock is found by name');
 await first('منتجات جاهزة للبيع');
 ok(await p.evaluate(()=>icInvLines.some(l=>l.batchId==='B1'&&Number(l.qty)>=1)),'choosing the product adds it to the invoice (1 unit, FIFO batch)');
 // ---- quote
 const Q1=await search('QT-20261203');
 ok(Q1.includes('## عروض الأسعار')&&Q1.some(x=>/مطعم الأرز/.test(x)),'a quotation is found by its number');
 await first('عروض الأسعار');
 ok(await p.evaluate(()=>!document.getElementById('quotes').classList.contains('hidden')),'it opens the quotations screen');
 // ---- owner: suppliers and orders (also by the supplier invoice number)
 const S1=await search('الكيماويات');
 ok(S1.includes('## الموردون')&&S1.includes('## أوامر الشراء'),'owner: suppliers and purchase orders are searchable');
 const S2=await search('AB-5521');
 ok(S2.includes('## أوامر الشراء'),'an order is found by the supplier invoice number');
 // ---- quick action
 await search('فاتورة جديدة');await first('إجراءات سريعة');
 ok(await p.evaluate(()=>!document.getElementById('invoice').classList.contains('hidden')&&icInvLines.length===1&&!icInvLines[0].batchId),'«فاتورة جديدة» opens a clean invoice');
 // ---- keyboard
 await p.keyboard.press('Escape');
 await p.keyboard.press('Control+k');
 ok(await p.evaluate(()=>!document.getElementById('icPalette').hidden),'Ctrl+K opens the bar');
 await p.keyboard.press('Escape');
 // ---- employee: no suppliers / orders / purchase action
 const EM=await p.evaluate(()=>{window.__icSyncCfg=()=>({ws:'w',role:'employee'});return true});
 const E1=await search('الكيماويات');const E2=await search('');
 ok(!E1.includes('## الموردون')&&!E1.includes('## أوامر الشراء')&&!E2.some(x=>/أمر شراء جديد/.test(x)),'employee: no supplier / purchase-order results and no «أمر شراء جديد»');
 const E3=await search('الامل');
 ok(E3.includes('## الزبائن'),'employee: customers remain searchable (customer service)');
 ok(reqs.length===0,'no network requests');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`palette: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
