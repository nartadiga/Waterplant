// v1.4.0 phase 8: replace a missing ingredient for ONE batch (owner only) without touching the formula.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1400,height:1100}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{window.uiConfirm=async()=>true;window.print=()=>{};
  const mat=(id,name,stock,price)=>({id:id,name:name,category:'أخرى',unit:'kg',price:price,currency:'USD',packQty:1,supplier:'',notes:'',stock:stock,min:0,lots:stock>0?[{lot:'L-'+id,exp:'2030-01-01',qty:stock}]:[],active:null,density:1,dataStatus:'factory',priceStatus:'confirmed',alwaysAvail:false});
  db.materials=[mat('A','مادة أ ناقصة',0,10),mat('B','مادة ب',500,2),mat('S','بديل كافٍ',200,4),mat('C','بديل قليل',10,1),mat('W','ماء',0,0)];db.materials[4].alwaysAvail=true;db.materials[4].category='ماء';
  db.formulas=[{id:'F1',name:'منتج اختبار',type:'منظفات منزلية',batch:100,basis:'kg',notes:'',items:[{materialId:'A',pct:40},{materialId:'B',pct:60}],steps:'',target:'',line:'any',phMin:'',phMax:'',updatedAt:new Date().toISOString()}];
  db.batches=[];db.pos=[];saveDB();renderAll();showTab('stock');window.__fJson=JSON.stringify(db.formulas[0])});
 await p.waitForTimeout(250);
 const setForm=async()=>{await p.evaluate(()=>{const s=document.getElementById('pdFormula');s.value='F1';s.dispatchEvent(new Event('change',{bubbles:true}));const q=document.getElementById('pdQty');q.value='100';q.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('pdUnit').value='kg';const d=document.getElementById('pdDen');if(d)d.value='1';document.getElementById('pdUnit').dispatchEvent(new Event('change',{bubbles:true}))})};
 await setForm();
 // ---- without a substitute the run is refused (nothing deducted)
 const R0=await p.evaluate(()=>{const n=db.batches.length;runBatch();return {n:db.batches.length-n,bs:db.materials.find(m=>m.id==='B').stock,msg:document.getElementById('message').textContent}});
 ok(R0.n===0&&R0.bs===500&&/أُلغي التصنيع/.test(R0.msg),'a missing ingredient stops the run before any deduction (as before)');
 // ---- the panel
 const P=await p.evaluate(()=>{const box=document.getElementById('icSubBox');const sel=box&&box.querySelector('select[data-subfrom="A"]');return {vis:!!box&&!box.classList.contains('hidden'),rows:box?box.querySelectorAll('tbody tr').length:0,opts:sel?[...sel.options].map(o=>o.value).filter(Boolean):[],text:box?box.innerText:''}});
 ok(P.vis&&P.rows===1&&/مادة أ ناقصة/.test(P.text),'the owner sees a panel listing only the missing ingredient');
 ok(P.opts.join()==='S','candidates: only materials outside the formula with enough usable stock (the 10 kg one, the formula\'s own «ب» and water are not offered)');
 // ---- choose a substitute, but no reason
 await p.selectOption('#icSubBox select[data-subfrom="A"]','S');
 const R1=await p.evaluate(()=>{const n=db.batches.length;runBatch();return {n:db.batches.length-n,msg:document.getElementById('message').textContent,s:db.materials.find(m=>m.id==='S').stock}});
 ok(R1.n===0&&/سبب الاستبدال/.test(R1.msg)&&R1.s===200,'a substitute without a written reason is refused');
 // ---- run with the reason
 await p.fill('#icSubReason','المورد تأخر في التوريد');
 const R2=await p.evaluate(()=>{const n=db.batches.length;runBatch();const nb=db.batches[db.batches.length-1];return {n:db.batches.length-n,st:nb&&nb.st,used:nb&&nb.used.map(u=>u.id+':'+u.n),subs:nb&&nb.subs,reason:nb&&nb.subReason,cost:nb&&nb.cost,a:db.materials.find(m=>m.id==='A').stock,s:db.materials.find(m=>m.id==='S').stock,bs:db.materials.find(m=>m.id==='B').stock,rows:nb&&nb.rows.map(r=>r.name),f:JSON.stringify(db.formulas[0]),aud:(db.auditLog||[]).some(x=>/استبدال مكوّن/.test(JSON.stringify(x)))}});
 ok(R2.n===1&&R2.st==='quarantine','the batch is created and starts in quarantine as always');
 ok(R2.used.join()==='S:40,B:60'&&near(R2.s,160)&&near(R2.bs,440)&&R2.a===0,'the substitute (40 kg) and «ب» (60 kg) were consumed; the missing material was untouched');
 ok(near(R2.cost,40*4+60*2),'the batch cost uses the substitute price (40×$4 + 60×$2 = $280)');
 ok(R2.subs&&R2.subs.length===1&&R2.subs[0].from==='مادة أ ناقصة'&&R2.subs[0].to==='بديل كافٍ'&&near(R2.subs[0].qty,40)&&R2.reason==='المورد تأخر في التوريد','the batch records which material replaced which, the quantity and the reason');
 ok(R2.f===await p.evaluate(()=>window.__fJson),'the formula itself is exactly as before (substitution is for this batch only)');
 ok(R2.aud,'the substitution is written to the audit log');
 // ---- the record + log show it, and the state is cleared
 const V=await p.evaluate(()=>{showTab('stock');renderStock();const nb=db.batches[db.batches.length-1];openBatch(nb.id);return {tag:!!document.querySelector('#batchBody .ic-sub'),info:/استبدال مكوّن/.test(document.getElementById('mbrPanel').innerText),st:icSubState(),box:document.getElementById('icSubBox').classList.contains('hidden')||document.getElementById('icSubBox').querySelectorAll('select[data-subfrom]').length===0}});
 ok(V.tag&&V.info,'the batch log shows a «بديل» tag and the batch record lists the substitution');
 ok(Object.keys(V.st.subs).length===0,'after the run the chosen substitution is cleared (the next batch starts clean)');
 // ---- a second run without choosing a substitute is refused again (the substitution never silently repeats)
 await setForm();
 const R3=await p.evaluate(()=>{const n=db.batches.length;runBatch();return db.batches.length-n});
 ok(R3===0,'the next batch of the same formula is refused again until you choose a substitute');
 // ---- substitute stock vanishes between choosing and running -> refused, formula restored
 await p.selectOption('#icSubBox select[data-subfrom="A"]','S');await p.fill('#icSubReason','x');
 const R4=await p.evaluate(()=>{db.materials.find(m=>m.id==='S').lots=[];db.materials.find(m=>m.id==='S').stock=0;const n=db.batches.length;runBatch();return {n:db.batches.length-n,f:JSON.stringify(db.formulas[0])}});
 ok(R4.n===0&&R4.f===await p.evaluate(()=>window.__fJson),'if the substitute can no longer cover the batch the run is refused and the formula is untouched');
 // ---- direct API: not a candidate
 const R5=await p.evaluate(()=>{db.materials.find(m=>m.id==='S').stock=200;db.materials.find(m=>m.id==='S').lots=[{lot:'L2',exp:'2030-01-01',qty:200}];return {c:icSubSet('A','C'),b:icSubSet('A','B')}});
 ok(R5.c===null&&R5.b===null,'a material that cannot cover the batch, or is already in the formula, cannot be chosen');
 // ---- employee
 const EM=await p.evaluate(()=>{window.__icSyncCfg=()=>({ws:'w',role:'employee'});icSubRender();return {hidden:document.getElementById('icSubBox').classList.contains('hidden'),set:icSubSet('A','S')}});
 ok(EM.hidden&&EM.set===null,'employee: no substitution panel (it would reveal the formula) and the function refuses');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`substitute: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
