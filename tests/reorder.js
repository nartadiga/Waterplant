// v1.4.0 phase 5: suggested reorder levels from real consumption; apply limits; fill a purchase order; owner only.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1400,height:1000}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{window.uiConfirm=async()=>true;
  const ago=n=>{const d=new Date();d.setDate(d.getDate()-n);return localISO(d)};
  const mat=(id,name,stock,price)=>({id:id,name:name,category:'أخرى',unit:'kg',price:price,currency:'USD',packQty:1,supplier:'',notes:'',stock:stock,min:0,lots:[{lot:'X-'+id,exp:'2030-01-01',qty:stock}],active:null,density:1,dataStatus:'factory',priceStatus:'confirmed'});
  db.materials=[mat('M1','سلفونيك',20,2.5),mat('M2','ملح',500,0.2),mat('M3','ماء مفلتر',5,0),mat('M4','مادة قديمة',1,3)];db.materials[2].alwaysAvail=true;
  db.suppliers=[{id:'S1',name:'مورد أ',phone:''},{id:'S2',name:'مورد ب',phone:''}];
  const f=db.formulas.find(x=>!x.referenceOnly);
  const bt=(id,days,used)=>({id:id,fid:f.id,lot:id,name:'x',basis:'kg',qty:10,sold:0,custody:0,st:'released',date:ago(days),cost:1,steps:[],used:used});
  db.batches=[bt('b1',30,[{id:'M1',n:30},{id:'M2',n:1},{id:'M3',n:100}]),bt('b2',15,[{id:'M1',n:30}]),bt('b3',2,[{id:'M1',n:30},{id:'M2',n:1}]),];
  db.pos=[{id:'p1',date:ago(10),sid:'S2',sn:'مورد ب',mid:'M1',mn:'سلفونيك',unit:'kg',qty:25,usd:2.5,st:'open'},
          {id:'p2',date:ago(40),sid:'S1',sn:'مورد أ',mid:'M1',mn:'سلفونيك',unit:'kg',qty:100,usd:2.4,st:'received'},
          {id:'p3',date:ago(5),sid:'S1',sn:'مورد أ',mid:'M1',mn:'سلفونيك',unit:'kg',qty:50,usd:2.4,st:'cancelled'}];
  saveDB();renderAll();showTab('buy')});
 await p.waitForTimeout(250);
 // ---- consumption (90-day window; the 200-day-old batch is ignored)
 const C=await p.evaluate(()=>{const c=icConsumption();return {m1:c.perDay.M1,m2:c.perDay.M2,m4:c.perDay.M4,span:c.span}});
 ok(near(C.m1,3)&&C.span===30,'daily consumption of «سلفونيك» = 90 kg over the 30 days of data = 3/day');
 const W=await p.evaluate(()=>{const f=db.formulas.find(x=>!x.referenceOnly);const d=new Date();d.setDate(d.getDate()-200);db.batches.push({id:'old',fid:f.id,lot:'old',name:'x',basis:'kg',qty:10,sold:0,custody:0,st:'released',date:localISO(d),cost:1,steps:[],used:[{id:'M4',n:900},{id:'M1',n:999}]});
  const c=icConsumption();const r={m1:c.perDay.M1,m4:c.perDay.M4,span:c.span};db.batches=db.batches.filter(b=>b.id!=='old');return r});
 ok(near(W.m1,1)&&W.m4===undefined&&W.span===90,'a 200-day-old batch is outside the 90-day window (its 999 kg are ignored) and the window length becomes 90 days');
 // ---- suggestion
 const R=await p.evaluate(()=>icReorderRows().map(r=>({id:r.id,min:r.min,max:r.max,need:r.need,inc:r.incoming,below:r.below})));
 const r1=R.find(x=>x.id==='M1');
 ok(near(r1.min,63)&&near(r1.max,105)&&near(r1.inc,25)&&near(r1.need,60)&&r1.below,'M1: min 3×(7+14)=63, max 63+3×14=105, on order 25 (received and cancelled orders do not count) → order 60');
 ok(!R.some(x=>x.id==='M3'),'a material marked «متوفرة دائماً» (water) never gets a suggestion');
 ok(R.find(x=>x.id==='M2')&&R.find(x=>x.id==='M2').below===false,'a material with plenty of stock is not flagged');
 // ---- table
 const T=await p.evaluate(()=>({panel:!!document.getElementById('icReorder')&&!document.getElementById('icReorder').classList.contains('hidden'),rows:[...document.querySelectorAll('#icRoBody tbody tr')].map(t=>t.cells[0].innerText.replace(/\s+/g,' ').trim())}));
 ok(T.panel&&T.rows.length===1&&/سلفونيك/.test(T.rows[0])&&/تحت الحد/.test(T.rows[0]),'the table (in «المشتريات والموردون») shows only the material under its limit');
 await p.check('#icRoAll');
 ok(await p.evaluate(()=>document.querySelectorAll('#icRoBody tbody tr').length)===2,'«أظهر كل المواد المستهلكة» lists the other consumed material too');
 // ---- editable lead / cover
 await p.fill('#icRoLead','14');await p.dispatchEvent('#icRoLead','change');
 const L14=await p.evaluate(()=>{const r=icReorderRows().find(x=>x.id==='M1');return {lead:db.settings.reorder.lead,min:r.min,max:r.max}});
 ok(L14.lead===14&&near(L14.min,84)&&near(L14.max,126),'changing the lead time to 14 days recomputes (min 84, max 126) and is saved');
 await p.evaluate(()=>{const i=document.querySelector('[data-ro="leadDays"][data-id="M1"]');i.value='3';i.dispatchEvent(new Event('change',{bubbles:true}))});
 const L3=await p.evaluate(()=>({lead:db.materials.find(m=>m.id==='M1').leadDays,min:icReorderRows().find(x=>x.id==='M1').min}));
 ok(L3.lead===3&&near(L3.min,51),'a per-material lead time (3 days) overrides the general one (min 3×(3+14)=51)');
 await p.evaluate(()=>{delete db.materials.find(m=>m.id==='M1').leadDays;db.settings.reorder.lead=7;saveDB();renderAll()});
 // ---- apply the limits
 const A=await p.evaluate(()=>{const r=icReorderApply('M1');const m=db.materials.find(x=>x.id==='M1');return {min:m.min,max:m.max,aud:(db.auditLog||[]).some(a=>/حدود إعادة الطلب/.test(JSON.stringify(a))),low:/مخزون منخفض/.test(document.getElementById('alerts').innerText)}});
 ok(A.min===63&&A.max===105&&A.aud,'«اعتمد الحدود» stores min 63 / max 105 on the material and audits it');
 ok(A.low,'the existing low-stock alert now uses the stored minimum');
 // ---- fill the PO form
 const F=await p.evaluate(()=>{const r=icReorderFill('M1');return {mat:document.getElementById('poMat').value,sup:document.getElementById('poSup').value,qty:document.getElementById('poQty').value,price:document.getElementById('poPrice').value,n:db.pos.length,tab:!document.getElementById('buy').classList.contains('hidden')}});
 ok(F.tab&&F.mat==='M1'&&F.sup==='S1'&&F.qty==='60'&&near(Number(F.price),2.5),'«أمر شراء» opens the purchase tab and fills: the material, the usual supplier (last non-cancelled order), quantity 60, last price');
 ok(F.n===3,'it only FILLS the form: no order is created until you save (protection against a wrong decimal still applies)');
 // ---- partial PO counts only what is still to come; closed short counts nothing
 const PA=await p.evaluate(()=>{db.pos.push({id:'p4',date:today(),sid:'S1',sn:'مورد أ',mid:'M1',mn:'سلفونيك',unit:'kg',qty:40,usd:2.4,st:'partial',rcv:[{id:'r1',date:today(),qty:15,lot:'Z'}]});const a=icReorderRows().find(x=>x.id==='M1').incoming;db.pos.find(o=>o.id==='p4').st='received';db.pos.find(o=>o.id==='p4').closedShort={date:today(),left:25};db.pos.find(o=>o.id==='p4').qty=15;const b=icReorderRows().find(x=>x.id==='M1').incoming;return {a:a,b:b}});
 ok(near(PA.a,25+25)&&near(PA.b,25),'a partly received order counts only its remaining quantity as incoming; one closed on what arrived counts nothing');
 // ---- employee
 const EM=await p.evaluate(()=>{window.__icSyncCfg=()=>({ws:'w',role:'employee'});renderAll();const hidden=document.getElementById('icReorder').classList.contains('hidden');const a=icReorderApply('M1');const f=icReorderFill('M1');return {hidden:hidden,a:a,f:f}});
 ok(EM.hidden&&EM.a===null&&EM.f===null,'employee: the panel is hidden and apply / fill are refused');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`reorder: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
