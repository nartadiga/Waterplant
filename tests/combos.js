// v1.2.1 item 5: the searchable box («اكتب للبحث…») on the long lists of the invoice, purchase-order, production, cost, transfer and quote screens.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1500,height:1000}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{
  db.customers=['أحمد علي','إبراهيم خليل','آمنة سعيد','محمد حسن','سوبرماركت النور','دكان الأمل'].map((n,i)=>({id:'c'+i,name:n,type:'تجزئة'}));
  db.suppliers=['شركة الإيمان','مورد الأنوار','مؤسسة البركة'].map((n,i)=>({id:'s'+i,name:n,phone:''}));
  db.batches=[];saveDB();renderAll()});

 await p.evaluate(()=>{try{showTab('quotes')}catch(e){};renderAll()});
 const IDS=[['invoice','invCust'],['invoice','invPickProd'],['buy','poSup'],['buy','poMat'],['production','pdFormula'],['costing','costFormula'],['transfers','trFormula'],['quotes','qtFormula'],['quotes','qtCust'],['sales','slCust']];
 const have=await p.evaluate(()=>['invCust','invPickProd','poSup','poMat','pdFormula','costFormula','trFormula','qtCust','slCust'].map(id=>[id,!!document.getElementById(id),!!document.getElementById(id+'_q'),document.getElementById(id)&&document.getElementById(id).classList.contains('icc-native')]));
 for(const [id,exists,box,nat] of have){if(!exists){console.log('  --  '+id+' not present in this build (skipped)');continue}ok(box&&nat,id+': search box «اكتب للبحث…» is attached and the native list is visually hidden')}
 ok(await p.evaluate(()=>document.getElementById('invCust_q').placeholder==='اكتب للبحث…'),'the box says «اكتب للبحث…»');
 // ---- Arabic normalisation: type without the hamza / with ة ↔ ه
 await p.evaluate(()=>showTab('invoice'));
 await p.focus('#invCust_q');await p.fill('#invCust_q','احمد');
 const t1=await p.evaluate(()=>[...document.querySelectorAll('#invCust ~ .icc .icc-opt')].map(x=>x.textContent));
 ok(t1.length===1&&t1[0]==='أحمد علي','typing «احمد» finds «أحمد علي» (hamza ignored)');
 await p.fill('#invCust_q','ابراهيم');const t2=await p.evaluate(()=>[...document.querySelectorAll('#invCust ~ .icc .icc-opt')].map(x=>x.textContent));
 ok(t2.length===1&&t2[0]==='إبراهيم خليل','typing «ابراهيم» finds «إبراهيم خليل» (إ/أ/آ unified)');
 await p.fill('#invCust_q','امنه');const t3=await p.evaluate(()=>[...document.querySelectorAll('#invCust ~ .icc .icc-opt')].map(x=>x.textContent));
 ok(t3.length===1&&t3[0]==='آمنة سعيد','«امنه» finds «آمنة سعيد» (آ→ا and ة→ه)');
 await p.fill('#invCust_q','نور');ok(await p.evaluate(()=>document.querySelectorAll('#invCust ~ .icc .icc-opt').length)===1,'a part of a name is enough («نور»)');
 // ---- choosing updates the real select and fires change; Enter picks the first match
 await p.fill('#invCust_q','محمد');await p.keyboard.press('Enter');
 ok(await p.evaluate(()=>document.getElementById('invCust').value==='c3'&&document.getElementById('invCust_q').value==='محمد حسن'),'Enter picks the first match; the real select now holds that customer');
 await p.focus('#invCust_q');await p.fill('#invCust_q','دكان');await p.click('#invCust ~ .icc .icc-opt');
 ok(await p.evaluate(()=>document.getElementById('invCust').value==='c5'),'clicking a result selects it');
 // ---- Playwright / scripts can still drive the select (it is visually hidden, not display:none)
 await p.selectOption('#invCust','c1');
 ok(await p.evaluate(()=>document.getElementById('invCust').value==='c1'&&document.getElementById('invCust_q').value==='إبراهيم خليل'),'selectOption on the hidden list works and the box follows');
 // ---- the box has a real size in the row (not collapsed) and the list is not clipped
 const sz=await p.evaluate(()=>{const r=document.getElementById('invCust_q').getBoundingClientRect(),n=document.getElementById('invCust').getBoundingClientRect();return {w:r.width,h:r.height,nw:n.width}});
 ok(sz.w>=120&&sz.h>=24&&sz.nw<=2,'the box is a normal-sized field ('+Math.round(sz.w)+'×'+Math.round(sz.h)+'px) and the native select takes no room');
 // ---- supplier on the purchase screen
 await p.evaluate(()=>showTab('buy'));await p.fill('#poSup_q','ايمان');
 ok(await p.evaluate(()=>[...document.querySelectorAll('#poSup ~ .icc .icc-opt')].map(x=>x.textContent).join('|'))==='شركة الإيمان','supplier search: «ايمان» finds «شركة الإيمان»');
 await p.keyboard.press('Escape');
 // ---- re-render keeps the choice (new customers added later appear in the box)
 await p.evaluate(()=>{db.customers.push({id:'c9',name:'مغسلة الياسمين',type:'تجزئة'});renderAll();showTab('invoice')});
 await p.focus('#invCust_q');await p.fill('#invCust_q','ياسمين');
 ok(await p.evaluate(()=>document.querySelectorAll('#invCust ~ .icc .icc-opt').length)===1,'a customer added later is searchable after the screen refreshes');
 // ---- dark mode: readable list
 await p.evaluate(()=>document.body.classList.add('dark-mode'));
 const dk=await p.evaluate(()=>{const l=document.querySelector('#invCust ~ .icc .icc-list');return l?getComputedStyle(l).backgroundColor:''});
 ok(/rgb\(15, 23, 42\)/.test(dk),'dark mode: the list uses the dark background ('+dk+')');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`combos: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
