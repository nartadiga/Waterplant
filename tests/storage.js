// v1.0.1: storage safety (localStorage full -> IndexedDB, newest copy wins), render caps with large data, UI cleanup.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1400,height:900}});const p=await ctx.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(800);
 // UI cleanup
 ok(await p.evaluate(()=>!/تنبيه تشغيلي/.test(document.body.innerText)&&!document.querySelector('[onclick*="startVoiceSearch"]')),'operational banner and mic button removed');
 ok(await p.evaluate(()=>!/المتصفح/.test(document.documentElement.outerHTML.replace(/<script[\s\S]*?<\/script>/g,''))&&(document.documentElement.outerHTML.match(/المتصفح/g)||[]).length===0),'no remaining «المتصفح» wording');
 // quota simulation
 await p.evaluate(()=>{db.customers.push({id:'qq1',name:'عميل الحصة',type:'تجزئة'});saveDB()});
 await p.evaluate(()=>{const o=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===KEY)throw new DOMException('quota','QuotaExceededError');return o.call(this,k,v)}});
 const r=await p.evaluate(()=>{db.customers.push({id:'qq2',name:'بعد امتلاء التخزين',type:'تجزئة'});return saveDB()});
 ok(r===true,'saveDB succeeds via IndexedDB when localStorage is full');
 await p.waitForTimeout(600);
 const p2=await ctx.newPage();await p2.goto('file://'+FILE);await p2.waitForTimeout(1500);
 ok(await p2.evaluate(()=>db.customers.some(c=>c.id==='qq2')),'after restart the newest data (saved only to IndexedDB) is restored, not the stale localStorage copy');
 await p2.close();
 // large data: render caps
 const L=await p.evaluate(()=>{Storage.prototype.setItem=Object.getPrototypeOf(localStorage).setItem;
  const f=db.formulas.find(x=>!x.referenceOnly);db.batches=[{id:'b0',fid:f.id,lot:'L0',name:f.name,basis:'kg',qty:1e9,sold:0,st:'released',date:'2026-01-01',cost:1,steps:[],used:[],exp:'2030-01-01'}];db.sales=[];db.invoices=[];
  for(let i=0;i<2000;i++){const s={id:'s'+i,date:'2026-01-01',cid:'qq1',cn:'x',bid:'b0',lot:'L0',name:f.name,basis:'kg',qty:1,rev:10,cost:5,paid:10,invoiceId:'i'+i,invoiceNo:'I'+i};db.sales.push(s);db.invoices.push({id:'i'+i,no:'I'+i,date:'2026-01-01',cid:'qq1',cn:'x',rate:90000,gross:10,netUSD:10,paidUSD:10,remainingUSD:0,lines:[{saleId:s.id,bid:'b0',lot:'L0',name:f.name,basis:'kg',unit:'base',qty:1,priceUSD:10,lineGross:10}]})}
  const t0=performance.now();renderSales();icInvList();const ms=performance.now()-t0;
  return {rows:document.getElementById('salesBody').children.length,inv:document.getElementById('invList').children.length,sum:document.getElementById('salesSum').textContent,ms}});
 ok(L.rows===300&&L.inv===301,'large data: sales table and invoice list render only the latest 300 rows');
 ok(/20,000|\$20,000|20000/.test(L.sum)||/2000 /.test(L.sum)||/من 2000/.test(L.sum),'totals still cover all records ('+L.sum.slice(0,70)+')');
 ok(L.ms<1500,'2000-invoice render under 1.5s ('+Math.round(L.ms)+'ms)');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`storage: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
