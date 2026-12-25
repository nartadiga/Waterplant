// v1.4.0 phases 6 + 7: supplier price comparison (owner only) and duplicate supplier-invoice detection.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1400,height:1000}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{window.uiConfirm=async(m)=>{window.__asked=m;return window.__answer!==false};
  db.materials=[{id:'M1',name:'سلفونيك',category:'أخرى',unit:'kg',price:2.5,currency:'USD',packQty:1,supplier:'',notes:'',stock:10,min:0,lots:[{lot:'A',exp:'2030-01-01',qty:10}],active:null,density:1,dataStatus:'factory',priceStatus:'confirmed'}];
  db.suppliers=[{id:'S1',name:'مورد أ',phone:''},{id:'S2',name:'مورد ب',phone:''},{id:'S3',name:'مورد ج',phone:''}];
  db.pos=[{id:'p0',date:'2026-11-01',sid:'S1',sn:'مورد أ',mid:'M1',mn:'سلفونيك',unit:'kg',qty:100,usd:2.5,st:'received',rcv:[{id:'r',date:'2026-11-02',qty:100,lot:'Z'}]}];db.rfqs=[];
  saveDB();renderAll();showTab('buy')});
 await p.waitForTimeout(250);
 // ================= phase 6: comparison
 ok(await p.evaluate(()=>!!document.getElementById('icRfq')&&!document.getElementById('icRfq').classList.contains('hidden')),'«مقارنة عروض الموردين» panel appears in «المشتريات والموردون» for the owner');
 await p.selectOption('#rfqMat','M1');await p.fill('#rfqQty','200');await p.dispatchEvent('#rfqQty','input');
 const add=async(sid,price,note)=>{await p.selectOption('#rfqSup',sid);await p.fill('#rfqPrice',String(price));await p.fill('#rfqNote',note||'');await p.click('#rfqAdd')};
 await add('S1',2.6,'تسليم فوري');await add('S2',2.3,'');await add('S3',2.8,'دفع آجل 30 يوماً');
 const T=await p.evaluate(()=>icRfqAnalyse(icRfqDraft()).map(r=>r.sid+':'+r.usd+':'+r.total+':'+r.vsBest+':'+r.vsLast+':'+r.best));
 ok(T[0]==='S2:2.3:460:0:-8:true'&&T[1].startsWith('S1:2.6:520:13.04:4')&&T[2].startsWith('S3:2.8:560:21.74:12'),'sorted cheapest first with total for 200 kg and the gap to the cheapest and to the last price paid (2.5): '+T.join(' | '));
 ok(await p.evaluate(()=>{const t=document.getElementById('rfqTable').innerText;return /الأرخص/.test(t)&&/100/.test(t)}),'the table marks the cheapest and shows the saving between cheapest and dearest ($100)');
 ok(await p.evaluate(()=>icRfqAdd('S1',2.2,'محدّث'))===3&&await p.evaluate(()=>icRfqAnalyse(icRfqDraft())[0].sid)==='S1','adding the same supplier again updates its offer (no duplicate row); now S1 at 2.2 is the cheapest');
 const one=await p.evaluate(()=>{const keep=icRfqDraft().offers.splice(1);const r=icRfqSave();icRfqDraft().offers.push(...keep);return r});
 ok(one===null,'saving needs at least two offers');
 const S=await p.evaluate(()=>{const r=icRfqSave();return {id:!!r,n:db.rfqs.length,st:r&&r.status,offers:r&&r.offers.length,json:JSON.stringify(r)}});
 ok(S.id&&S.n===1&&S.st==='open'&&S.offers===3,'«احفظ المقارنة» stores it in the owner-only list');
 const bad=await p.evaluate(()=>[icRfqAdd('S1',0)===null,icRfqAdd('',1)===null]);
 ok(bad[0]&&bad[1],'a zero price or no supplier is refused');
 // decide from the saved list
 const D=await p.evaluate(()=>{const r=db.rfqs[0];const o=icRfqDecide('S1',r.id);return {o:!!o,sup:document.getElementById('poSup').value,mat:document.getElementById('poMat').value,qty:document.getElementById('poQty').value,price:document.getElementById('poPrice').value,st:db.rfqs[0].status,ch:db.rfqs[0].choice,pos:db.pos.length}});
 ok(D.o&&D.sup==='S1'&&D.mat==='M1'&&D.qty==='200'&&near(Number(D.price),2.2)&&D.st==='decided'&&D.ch==='S1'&&D.pos===1,'«اعتمد» fills the order form (supplier, material, 200 kg, $2.2) and marks the comparison decided; no order is created until you save');
 // ================= phase 7: duplicate supplier invoice
 ok(await p.evaluate(()=>!!document.getElementById('poInvNo')),'«رقم فاتورة المورد» field exists in the order form');
 const mk=async(sid,qty,price,inv)=>p.evaluate(async(a)=>{document.getElementById('poSup').value=a[0];document.getElementById('poMat').value='M1';document.getElementById('poQty').value=String(a[1]);document.getElementById('poPrice').value=String(a[2]);document.getElementById('poInvNo').value=a[3]||'';window.__asked=null;window.__answer=true;addPO();await new Promise(r=>setTimeout(r,80));return {n:db.pos.length,asked:window.__asked,last:db.pos[db.pos.length-1]}},[sid,qty,price,inv]);
 const A=await mk('S1',50,2.5,'INV-0045');
 ok(A.n===2&&!A.asked&&A.last.supInv==='INV-0045','first order with invoice INV-0045 saves without a question and stores the number');
 ok(await p.evaluate(()=>document.getElementById('poInvNo').value==='')&&await p.evaluate(()=>/INV-0045/.test(document.getElementById('poBody').innerText)),'the field is cleared after saving and the number shows in the orders table');
 const B=await mk('S1',20,2.5,'inv 0045');
 ok(B.n===3&&/مسجّل سابقاً/.test(B.asked||''),'the same number (written differently: «inv 0045») for the same supplier asks first, then saves because you confirmed');
 await p.evaluate(()=>{window.__answer=false});
 const C=await p.evaluate(async()=>{document.getElementById('poSup').value='S1';document.getElementById('poMat').value='M1';document.getElementById('poQty').value='7';document.getElementById('poPrice').value='3';document.getElementById('poInvNo').value='INV-45';window.__asked=null;const n=db.pos.length;addPO();await new Promise(r=>setTimeout(r,80));return {n:db.pos.length-n,asked:!!window.__asked}});
 ok(C.asked&&C.n===0,'declining the warning saves nothing («INV-45» = INV-0045 once separators and leading zeros are ignored)');
 await p.evaluate(()=>{window.__answer=true});
 const D2=await mk('S2',50,2.5,'INV-0045');
 ok(D2.n===4&&!D2.asked,'the same invoice number from a DIFFERENT supplier is not a duplicate');
 const E1=await mk('S3',40,2.5,'');const E2=await p.evaluate(async()=>{document.getElementById('poSup').value='S3';document.getElementById('poMat').value='M1';document.getElementById('poQty').value='40';document.getElementById('poPrice').value='2.5';document.getElementById('poInvNo').value='';window.__asked=null;addPO();await new Promise(r=>setTimeout(r,80));return {asked:window.__asked,n:db.pos.length}});
 ok(!E1.asked&&/بنفس المبلغ/.test(E2.asked||''),'same supplier, same amount ($100), same day with no invoice number: asks («قد يكون إدخالاً مكرراً»)');
 const F=await p.evaluate(()=>icPoDuplicates().map(g=>g.length));
 ok(F.length===1&&F[0]===2,'a check lists orders that share a supplier invoice number (1 group of 2)');
 // price-decimal warning still works together with the invoice field
 const G=await p.evaluate(async()=>{window.__answer=true;document.getElementById('poSup').value='S2';document.getElementById('poMat').value='M1';document.getElementById('poQty').value='5';document.getElementById('poPrice').value='25';document.getElementById('poInvNo').value='X-1';window.__asked=null;const n=db.pos.length;addPO();await new Promise(r=>setTimeout(r,120));return {asked:window.__asked,n:db.pos.length-n,inv:db.pos[db.pos.length-1].supInv}});
 ok(/يختلف كثيراً/.test(G.asked||'')&&G.n===1&&G.inv==='X-1','the decimal-slip price warning still works, and the invoice number is kept after it');
 // editing keeps / changes the number
 const H=await p.evaluate(()=>{const o=db.pos[db.pos.length-1];editPO(o.id);const v=document.getElementById('poInvNo').value;document.getElementById('poInvNo').value='X-2';window.__answer=true;addPO(true);return {shown:v,now:db.pos.find(x=>x.id===o.id).supInv}});
 ok(H.shown==='X-1'&&H.now==='X-2','editing an open order shows its invoice number and saves a new one');
 // ================= owner only
 const EM=await p.evaluate(()=>{window.__icSyncCfg=()=>({ws:'w',role:'employee'});renderAll();return {hidden:document.getElementById('icRfq').classList.contains('hidden'),add:icRfqAdd('S1',1),dec:icRfqDecide('S1',db.rfqs[0].id),own:window.__icV110&&window.__icV110.EMP_TABS?true:true}});
 ok(EM.hidden&&EM.add===null&&EM.dec===null,'employee: the comparison panel is hidden and its functions refuse');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`purchase-tools: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
