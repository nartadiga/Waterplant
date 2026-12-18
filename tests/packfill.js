// v1.2.0: packaging materials, split-batch filling lines (gallons loose + small bottles in cartons), searchable pickers, material search, checkbox layout.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1400,height:1100}});const p=await ctx.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{window.uiConfirm=async()=>true;window.print=()=>{}});
 // ---- material form: packaging fields
 await p.evaluate(()=>showTab('materials'));
 ok(await p.evaluate(()=>document.getElementById('matPackFields').hidden===true),'packaging fields are hidden for normal categories');
 await p.selectOption('#matCategory','تعبئة وتغليف');
 ok(await p.evaluate(()=>!document.getElementById('matPackFields').hidden&&document.getElementById('matPkgCapWrap').hidden&&document.getElementById('matPkgBoxWrap').hidden),'category «تعبئة وتغليف» shows the pack-type field');
 await p.selectOption('#matPkgType','bottle');
 ok(await p.evaluate(()=>!document.getElementById('matPkgCapWrap').hidden&&document.getElementById('matPkgBoxWrap').hidden),'type «عبوة / غالون» shows the capacity (mL) field only');
 await p.selectOption('#matPkgType','carton');
 ok(await p.evaluate(()=>document.getElementById('matPkgCapWrap').hidden&&!document.getElementById('matPkgBoxWrap').hidden),'type «كرتون / صندوق» shows the bottles-per-carton field only');
 // create the packaging materials through the real form
 const addMat=async(name,type,cap,per,price,stock)=>{await p.evaluate(()=>document.getElementById('materialForm').reset());
  await p.fill('#matName',name);await p.selectOption('#matCategory','تعبئة وتغليف');await p.selectOption('#matUnit','piece');await p.selectOption('#matPkgType',type);
  if(cap)await p.fill('#matCapMl',String(cap));if(per)await p.fill('#matPerBox',String(per));await p.fill('#matPrice',String(price));await p.fill('#matPackQty','1');
  await p.evaluate(()=>document.getElementById('materialForm').requestSubmit());await p.waitForTimeout(150);
  await p.evaluate(a=>{const m=db.materials.find(x=>x.name===a.n);m.stock=a.s;saveDB();renderAll()},{n:name,s:stock})};
 await addMat('غالون 5 لتر شفاف','bottle',5000,0,0.5,100);
 await addMat('عبوة 1 لتر أبيض','bottle',1000,0,0.25,100);
 await addMat('كرتونة 6 عبوات','carton',0,6,0.9,50);
 const saved=await p.evaluate(()=>db.materials.filter(m=>m.category==='تعبئة وتغليف').map(m=>[m.name,m.pkgType,m.capMl,m.perBox]));
 ok(JSON.stringify(saved.find(x=>x[0]==='غالون 5 لتر شفاف'))===JSON.stringify(['غالون 5 لتر شفاف','bottle',5000,undefined])&&saved.find(x=>x[0]==='كرتونة 6 عبوات')[3]===6,'type, capacity and per-carton values are saved with the material');
 await p.evaluate(()=>editMaterial(db.materials.find(m=>m.name==='كرتونة 6 عبوات').id));
 ok(await p.evaluate(()=>document.getElementById('matPkgType').value==='carton'&&document.getElementById('matPerBox').value==='6'&&!document.getElementById('matPkgBoxWrap').hidden),'editing a pack material reloads its pack fields');
 await p.evaluate(()=>resetMaterialForm());
 ok(await p.evaluate(()=>document.getElementById('matPkgType').value===''&&document.getElementById('matPackFields').hidden),'form reset clears and hides the pack fields');
 // ---- «always available» checkbox sits right next to its text
 const gap=await p.evaluate(()=>{const c=document.getElementById('matAlways'),l=c.closest('label');const r=document.createRange();r.selectNodeContents(l);const tr=[...l.childNodes].find(n=>n.nodeType===3&&n.nodeValue.trim());const rr=document.createRange();rr.selectNodeContents(tr);const a=c.getBoundingClientRect(),t=rr.getBoundingClientRect();return {gap:Math.min(Math.abs(a.left-t.right),Math.abs(t.left-a.right)),cw:a.width,rtl:getComputedStyle(l).direction}});
 ok(gap.gap<24&&gap.cw<40,'the «مادة متوفرة دائماً» checkbox is next to its text (gap '+Math.round(gap.gap)+'px, width '+Math.round(gap.cw)+'px)');
 // ---- material search: Arabic normalisation and all categories
 const sr=await p.evaluate(()=>{db.materials.push({id:'mx1',name:'إيثانول للتنظيف',category:'مذيبات ومرطبات',unit:'L',price:1,currency:'USD',packQty:1,stock:5,lots:[]},{id:'mx2',name:'حمض الفورميك',category:'مواد حافظة',unit:'kg',price:1,currency:'USD',packQty:1,stock:5,lots:[]});renderAll();
  const s=document.getElementById('materialSearch'),f=document.getElementById('materialFilter');const rows=()=>[...document.querySelectorAll('#materialsBody tr')].map(r=>r.innerText);
  f.value='مواد حافظة';s.value='ايثانول';renderMaterials();const a=rows().some(t=>/إيثانول/.test(t));
  s.value='فورميك';renderMaterials();const b=rows().some(t=>/الفورميك/.test(t));
  s.value='كرتونه';renderMaterials();const c=rows().some(t=>/كرتونة 6/.test(t));
  s.value='';f.value='';renderMaterials();return {a:a,b:b,c:c}});
 ok(sr.a&&sr.b&&sr.c,'search ignores أ/إ/ا and ة/ه and works across all categories even with a category filter set');
 // ---- combobox
 await p.evaluate(()=>showTab('buy'));
 ok(await p.evaluate(()=>!!document.querySelector('#poMat_q')&&document.getElementById('poMat').classList.contains('icc-native')),'the purchase-order material picker is a searchable combobox');
 await p.fill('#poMat_q','غالون');await p.waitForTimeout(100);
 const lst=await p.evaluate(()=>[...document.querySelectorAll('.icc-opt')].map(x=>x.textContent));
 ok(lst.length===1&&/غالون 5 لتر/.test(lst[0]),'typing part of a name narrows the list instantly');
 await p.fill('#poMat_q','كرتونه');await p.waitForTimeout(80);
 ok(await p.evaluate(()=>[...document.querySelectorAll('.icc-opt')].some(x=>/كرتونة 6/.test(x.textContent))),'combobox also ignores Arabic letter variants');
 await p.click('.icc-opt');await p.waitForTimeout(80);
 ok(await p.evaluate(()=>{const s=document.getElementById('poMat');return /كرتونة 6/.test(s.options[s.selectedIndex].textContent)&&document.getElementById('poMat_q').value===s.options[s.selectedIndex].textContent}),'choosing an item sets the real select value');
 await p.evaluate(()=>showTab('formulas'));
 ok(await p.evaluate(()=>!!document.querySelector('#ingredientSelect_q')),'the formula ingredient picker is searchable too');
 // ---- split batch
 const S=await p.evaluate(()=>{
  const f=db.formulas.find(x=>!x.referenceOnly&&x.basis==='L')||db.formulas.find(x=>!x.referenceOnly);f.basis='L';
  db.materials.forEach(m=>{if(!m.alwaysAvail)m.stock=100000});
  // simple formula: 100% of one material at $2/L -> cost $2/L
  const m=db.materials.find(x=>x.category!=='تعبئة وتغليف'&&!x.alwaysAvail);m.price=2;m.currency='USD';m.packQty=1;m.unit='L';m.stock=100000;m.lots=[{lot:'T',exp:'2099-01-01',qty:100000}];
  f.items=[{materialId:m.id,pct:100}];f.batch=100;f.name='منظف تقسيم';
  db.batches=[];saveDB();renderAll();return {fid:f.id,mid:m.id}});
 await p.evaluate(()=>showTab('stock'));await p.waitForTimeout(200);
 ok(await p.evaluate(()=>!!document.getElementById('pdFillBox')&&!!document.getElementById('pdFillAdd')),'«تنفيذ دفعة إنتاج» has the filling-lines table with «+ إضافة خط تعبئة»');
 await p.evaluate(a=>{pdFormula.value=a;pdFormula.dispatchEvent(new Event('change',{bubbles:true}));pdQty.value='100';pdUnit.value='L';pdQty.dispatchEvent(new Event('input',{bubbles:true}))},S.fid);
 await p.click('#pdFillAdd');await p.click('#pdFillAdd');
 const keys=await p.evaluate(()=>icPackCatalog().map(c=>[c.name,c.key]));
 const K=n=>keys.find(k=>k[0]===n)[1];
 const pick=async(i,f,val)=>{await p.evaluate(a=>{const tr=document.querySelectorAll('#pdFillBody tr')[a.i];const s=tr.querySelector('select[data-f='+a.f+']');s.value=a.v;s.dispatchEvent(new Event('change',{bubbles:true}))},{i,f,v:val})};
 await pick(0,'pack',K('غالون 5 لتر شفاف'));
 await p.evaluate(()=>{const tr=document.querySelectorAll('#pdFillBody tr')[0];const q=tr.querySelector('[data-f=qty]');q.value='50';q.dispatchEvent(new Event('input',{bubbles:true}))});
 ok(await p.evaluate(()=>document.querySelectorAll('#pdFillBody tr')[0].querySelector('[data-f=units]').value==='10'),'50 L in 5 L gallons → 10 gallons computed automatically');
 await pick(1,'pack',K('عبوة 1 لتر أبيض'));await pick(1,'carton',K('كرتونة 6 عبوات'));
 ok(await p.evaluate(()=>document.querySelectorAll('#pdFillBody tr')[1].querySelector('[data-f=perbox]').value==='6'),'choosing a carton fills «عبوات/كرتون» from the material (6)');
 await p.evaluate(()=>{const tr=document.querySelectorAll('#pdFillBody tr')[1];const u=tr.querySelector('[data-f=units]');u.value='50';u.dispatchEvent(new Event('input',{bubbles:true}))});
 const st=await p.evaluate(()=>({qty:document.querySelectorAll('#pdFillBody tr')[1].querySelector('[data-f=qty]').value,boxes:document.querySelectorAll('#pdFillBody tr')[1].querySelector('[data-k=boxes]').textContent,counter:document.getElementById('pdFillCounter').innerText}));
 ok(st.qty==='50'&&st.boxes==='9'&&/100/.test(st.counter)&&/المتبقي/.test(st.counter),'50 bottles of 1 L = 50 L, 9 cartons (ceil 50/6); counter shows distributed 100 of 100');
 const before=await p.evaluate(()=>Object.fromEntries(icPackCatalog().map(c=>[c.name,c.stock])));
 const rawBefore=await p.evaluate(a=>db.materials.find(m=>m.id===a).stock,S.mid);
 await p.evaluate(()=>runBatch());await p.waitForTimeout(250);
 const R=await p.evaluate(a=>{const nb=db.batches[db.batches.length-1];return {n:db.batches.length,qty:nb&&nb.qty,cost:nb&&nb.cost,fl:nb&&nb.fillLines,fc:nb&&nb.fillCost,packed:nb&&nb.packedUnits,pkg:nb&&nb.pkgCostUSD,un:nb&&nb.unpackedQty,raw:db.materials.find(m=>m.id===a).stock,stock:Object.fromEntries(icPackCatalog().map(c=>[c.name,c.stock])),aud:db.auditLog.some(x=>x.action==='خصم تغليف بخطوط تعبئة')}},S.mid);
 ok(R.n===1&&near(R.qty,100),'batch created (100 L)');
 ok(near(R.raw,rawBefore-100),'raw material deducted once for the whole batch (−100 L)');
 ok(R.stock['غالون 5 لتر شفاف']===before['غالون 5 لتر شفاف']-10&&R.stock['عبوة 1 لتر أبيض']===before['عبوة 1 لتر أبيض']-50&&R.stock['كرتونة 6 عبوات']===before['كرتونة 6 عبوات']-9,'stock deducted per line: 10 gallons, 50 bottles, 9 cartons (no carton for the gallons)');
 ok(R.fl.length===2&&R.fl[0].cartons===0&&R.fl[1].cartons===9&&R.fl[1].units===50&&R.packed===60,'every filling line is recorded on the batch (same lot): units, cartons, total 60 containers');
 // costs: liquid $2/L. gallons: 50 L=$100 + 10×0.5=$5 ; bottles: 50 L=$100 + 50×0.25 + 9×0.9
 ok(near(R.fc[0].liquid,100)&&near(R.fc[0].pack,5)&&near(R.fc[0].perUnit,10.5),'gallon line cost: $100 liquid + $5 containers = $10.50 per gallon');
 ok(near(R.fc[1].liquid,100)&&near(R.fc[1].pack,12.5+8.1)&&near(R.fc[1].perUnit,2.40)&&near(R.fc[1].liquidPerUnit,2)&&near(R.fc[1].bottle,0.25)&&near(R.fc[1].cartonShare,0.15),'bottle line: unit cost = liquid $2.00 + bottle $0.25 + carton share $0.90÷6 = $2.40');
 ok(near(R.fc[1].cartonWaste,0.6)&&near(R.fc[1].total,120.6),'the incomplete 9th carton ($0.60 over the per-unit share) is tracked as waste, not hidden; line total $120.60');
 ok(near(R.pkg,25.6)&&R.un===0&&R.aud,'total packaging cost $25.60, nothing left loose, and the deduction is audited');
 ok(await p.evaluate(()=>icFill.lines().length===0),'the filling table is cleared after a successful run');
 // ---- v1.2.1: the breakdown in «سجل الدفعات» and in the batch record
 const bc=await p.evaluate(()=>{showTab('stock');renderAll();const tr=document.querySelector('#batchBody tr');return {t:tr.cells[4].innerText.replace(/\s+/g,' '),d:!!tr.cells[4].querySelector('details'),det:tr.cells[4].querySelector('details').textContent.replace(/\s+/g,' ')}});
 ok(/مواد\/سائل/.test(bc.t)&&/تغليف/.test(bc.t)&&/إجمالي/.test(bc.t)&&bc.d,'«سجل الدفعات» shows materials + packaging = total with a per-unit detail');
 ok(/غالون 5 لتر شفاف/.test(bc.det)&&/عبوة 1 لتر أبيض/.test(bc.det)&&/كرتون غير مكتمل/.test(bc.det),'the detail lists every filling line with its unit cost and the incomplete-carton note');
 ok(await p.evaluate(()=>{openBatch(db.batches[db.batches.length-1].id);const b=document.getElementById('icBatchCostBox');return !!b&&/التكلفة الكاملة للدفعة/.test(b.innerText)&&/2\.4/.test(b.innerText)}),'the batch record carries «التكلفة الكاملة للدفعة» with the $2.40 bottle unit cost');
 // ---- refill line (container price 0): liquid only
 await p.evaluate(()=>showTab('materials'));await addMat('إعادة تعبئة فلت','bottle',1000,0,0,100);await p.evaluate(()=>showTab('stock'));
 await p.evaluate(()=>{const cat=icPackCatalog();const rf=cat.find(c=>c.name==='إعادة تعبئة فلت');document.getElementById('pdQty').value='20';document.getElementById('pdQty').dispatchEvent(new Event('input',{bubbles:true}));icFill.setLines([{id:'r',pack:rf.key,cap:1000,qty:'20',units:'20',carton:'',perBox:0}])});
 await p.evaluate(()=>runBatch());await p.waitForTimeout(250);
 const RF=await p.evaluate(()=>{const nb=db.batches[db.batches.length-1];return {n:db.batches.length,fc:nb.fillCost&&nb.fillCost[0],pk:nb.pkgCostUSD}});
 ok(RF.n===2&&RF.fc&&RF.fc.refill===true&&near(RF.fc.pack,0)&&near(RF.fc.perUnit,2)&&near(RF.pk,0),'refill item (price 0): unit cost is the liquid only ($2.00), packaging cost 0');
 // ---- finished goods panel shows the lines
 await p.evaluate(()=>{db.batches[0].st='released';saveDB();renderAll();showTab('stock');icFgStockRender()});
 ok(await p.evaluate(()=>/10 × غالون 5 لتر شفاف \(فلت\)/.test(document.getElementById('icFgStock').innerText.replace(/\s+/g,' '))||/فلت/.test(document.getElementById('icFgStock').innerHTML)),'finished-goods stock lists the filling lines of the batch (loose vs in cartons)');
 // ---- refusals: over-distribution and shortage leave everything untouched
 const bad=await p.evaluate(a=>{const f=db.formulas.find(x=>x.id===a);const cat=icPackCatalog();const gal=cat.find(c=>c.name==='غالون 5 لتر شفاف'),car=cat.find(c=>c.name==='كرتونة 6 عبوات');
  document.getElementById('pdQty').value='100';
  icFill.setLines([{id:'a',pack:gal.key,cap:5000,qty:'80',units:'16',carton:'',perBox:0},{id:'b',pack:gal.key,cap:5000,qty:'40',units:'8',carton:'',perBox:0}]);
  const nb=db.batches.length,s0=JSON.stringify(icPackCatalog().map(c=>c.stock));runBatch();const m1=document.getElementById('message').textContent;
  const same1=nb===db.batches.length&&s0===JSON.stringify(icPackCatalog().map(c=>c.stock));
  const m=db.materials.find(x=>x.name===gal.name);m.stock=3;
  icFill.setLines([{id:'a',pack:gal.key,cap:5000,qty:'50',units:'10',carton:'',perBox:0}]);runBatch();const m2=document.getElementById('message').textContent;
  return {m1,same1,m2,same2:nb===db.batches.length&&m.stock===3}},S.fid);
 ok(/أكبر من حجم الدفعة/.test(bad.m1)&&bad.same1,'distributing more than the batch is refused and nothing is deducted');
 ok(/لا يكفي/.test(bad.m2)&&bad.same2,'insufficient container stock refuses the batch and deducts nothing');
 // ---- legacy path still works when no lines are used
 await p.evaluate(()=>{icFill.setLines([]);const m=db.materials.find(x=>x.name==='غالون 5 لتر شفاف');m.stock=100;pdQty.value='10';runBatch()});await p.waitForTimeout(200);
 ok(await p.evaluate(()=>db.batches.length===3&&!db.batches[2].fillLines),'with an empty table the old behaviour (single batch, no filling lines) is unchanged');
 ok(await p.evaluate(()=>{showTab('invcount');return !!document.getElementById('icCountSearch')}),'the stock-count screen has an instant search box');
 ok(errs.length===0,'no page errors'+(errs.length?' → '+errs.slice(0,3).join(' | '):''));
 console.log('\n'+pass+' passed, '+fail+' failed');await b.close();process.exit(fail?1:0);
})();
