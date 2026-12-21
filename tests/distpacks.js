// v1.3.0 item 3: custody by PACK FORM (load / settle / return) next to the old litre custody, and a special price per distributor.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1500,height:1100}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{window.uiConfirm=async()=>true;window.print=()=>{window.__printed=document.getElementById('printArea').innerHTML}});
 await p.evaluate(()=>{
  const f=db.formulas.find(x=>!x.referenceOnly)||db.formulas[0];f.name='منظف أرضيات';f.basis='L';f.pricing={base:{retail:3,wholesale:2.5,distribution:2.2,lowest:1}};
  db.batches=[];db.sales=[];db.invoices=[];db.customers=[{id:'cx',name:'زبون',type:'تجزئة'}];db.reps=[];db.vanLoads=[];db.expensesList=[];
  const fl=(key,name,cap,u)=>({packKey:key,packName:name,capMl:cap,qty:u*cap/1000,units:u,cartonKey:'',cartonName:'',perBox:0,cartons:0,baseUnit:cap/1000});
  const fc=(u,cap,bottle)=>({liquid:2*u*cap/1000,pack:bottle*u,bottle:bottle,cartonShare:0,liquidPerUnit:2*cap/1000,perUnit:2*cap/1000+bottle,total:2*u*cap/1000+bottle*u,refill:false,cartonWaste:0});
  db.batches.push({id:'B1',fid:f.id,lot:'LOT-1',name:f.name,basis:'L',qty:100,sold:0,custody:0,st:'released',date:'2026-12-01',cost:200,steps:[],
    fillLines:[fl('mat:r','غالون 3.5 لتر مبروم',3500,10),fl('mat:q','غالون 3.5 لتر مربع',3500,10)],fillCost:[fc(10,3500,0.8),fc(10,3500,1.2)],pkgCostUSD:20,unpackedQty:30,looseCost:60});
  const A=icRepSave({name:'مندوب أ',model:'A',commissionPct:5,commissionBasis:'invoiced'});const B=icRepSave({name:'موزع ب',model:'B',priceMode:'tier'});
  window.__f=f.id;window.__A=A.id;window.__B=B.id;saveDB();renderAll();showTab('distribution');
  window.__st=()=>({b:db.batches[0],r:icPackStock(db.batches[0],'mat:r'),q:icPackStock(db.batches[0],'mat:q'),rem:icBatchRemaining(db.batches[0]),cust:db.batches[0].custody||0,sold:db.batches[0].sold,rev:icPlData().revenue,n:db.invoices.length})});
 // ---- the units offered on a load card include the pack forms with their stock
 const U=await p.evaluate(()=>{icDist.setDraftRep(__A);const pr=document.getElementById('vlProd');pr.value='منظف أرضيات';pr.dispatchEvent(new Event('input'));return [...document.getElementById('vlUnit').options].map(o=>o.value+'|'+o.textContent)});
 ok(U.some(x=>/^pk:mat:r\|.*مبروم.*متوفر 10/.test(x))&&U.some(x=>/^pk:mat:q\|.*مربع.*متوفر 10/.test(x))&&U.some(x=>/^base\|/.test(x)),'load card units: litre + «مبروم» (10) + «مربع» (10): '+U.join(' ; '));
 // ---- load 4 «مبروم»
 const L=await p.evaluate(()=>{icDist.setDraftRep(__A);const r=icVanAddLine({fid:__f,unit:'pk:mat:r',qty:4});const ln=icDist.state().draft.lines[0];const v=icVanSaveLoad();return {ln:ln,v:v&&{no:v.no,val:v.loadedUSD,st:v.status},st:__st()}});
 ok(L.ln&&L.ln.packKey==='mat:r'&&L.ln.packName==='غالون 3.5 لتر مبروم'&&near(L.ln.baseQty,14)&&near(L.ln.price,8.75),'the load line is bound to the form: 4 containers = 14 L at $8.75 (wholesale 2.50 × 3.5)');
 ok(L.v&&L.v.st==='loaded'&&near(L.v.val,35),'load card saved: 4 × $8.75 = $35');
 ok(L.st.r===6&&L.st.q===10&&L.st.cust===14&&near(L.st.rem,86)&&L.st.sold===0&&L.st.rev===0&&L.st.n===0,'«مبروم» shows 6 in the warehouse (4 in custody); «مربع» untouched; no sale, no revenue');
 const H=await p.evaluate(()=>{const f=db.formulas.find(x=>x.id===__f);const html=icPackStockHtml(f,db.batches);return {h:html,sheet:icDist.sheet((db.vanLoads||[])[0],false)}});
 ok(/في عهدة الموزعين/.test(H.h)&&/<td>غالون 3.5 لتر مبروم<\/td><td>10<\/td><td>0<\/td><td>4<\/td><td><b>6<\/b>/.test(H.h),'the stock screen shows made 10 · sold 0 · in custody 4 · left 6 for the form');
 ok(/عبوة غالون 3.5 لتر مبروم/.test(H.sheet),'the receipt sheet names the container form');
 // ---- over-load / fraction / double offering
 const O=await p.evaluate(()=>{icDist.setDraftRep(__A);icDist.state().draft.lines.length=0;
  const frac=icVanAddLine({fid:__f,unit:'pk:mat:r',qty:1.5});const m1=document.getElementById('message').textContent;
  const r=icVanAddLine({fid:__f,unit:'pk:mat:r',qty:9});const m2=document.getElementById('message').textContent;const got=icDist.state().draft.lines.reduce((a,l)=>a+l.qty,0);
  const again=icVanAddLine({fid:__f,unit:'pk:mat:r',qty:1});icDist.state().draft.lines.length=0;return {frac:!!frac,m1,got,short:r&&r.short,m2,again:!!again}});
 ok(!O.frac&&/رقماً صحيحاً/.test(O.m1),'a fraction of a container is refused');
 ok(O.got===6&&O.short===3&&/أقل من المطلوب/.test(O.m2),'asking for 9 when 6 remain adds only 6 and warns about the shortage of 3');
 ok(!O.again,'the same containers are not offered twice on one card');
 // ---- legacy litre custody still works beside it
 const G=await p.evaluate(()=>{icDist.setDraftRep(__B);icVanAddLine({fid:__f,unit:'base',qty:10});const ln=icDist.state().draft.lines[0];const v=icVanSaveLoad();return {pk:ln.packKey,price:ln.price,v:!!v,st:__st()}});
 ok(G.v&&G.pk===undefined&&near(G.price,2.2)&&G.st.cust===24&&G.st.r===6&&near(G.st.rem,76),'old-style litre custody (10 L to rep B at the distribution price $2.20) works; the «مبروم» count stays 6');
 // ---- settlement: 1 container returned, 3 sold
 const S0=await p.evaluate(()=>{const id=db.vanLoads[0].id;return window.icVanSettle(id,{ret:{0:0.5},cash:0})});
 ok(S0===null,'a fractional container return is refused');
 const S=await p.evaluate(async()=>{const v=await icVanSettle(db.vanLoads[0].id,{ret:{0:1},cash:10,cur:'USD'});const inv=db.invoices[0];return {v:v&&{st:v.status,sold:v.soldUSD,ret:v.retUSD,rem:v.remainingUSD},inv:inv&&{net:inv.netUSD,u:inv.lines[0].unit,pu:inv.lines[0].packUnits,pn:inv.lines[0].packName,paid:inv.paidUSD},st:__st()}});
 ok(S.v&&S.v.st==='settled'&&near(S.v.sold,26.25)&&near(S.v.ret,8.75)&&near(S.v.rem,16.25),'settled: sold 3 × 8.75 = $26.25, returned $8.75, paid $10, debt $16.25');
 ok(S.inv&&S.inv.u==='pk:mat:r'&&S.inv.pu===3&&/مبروم/.test(S.inv.pn),'the settlement invoice sells 3 containers of the same form');
 ok(S.st.r===7&&S.st.q===10&&S.st.cust===10,'stock: the returned container is back (7 «مبروم» in the warehouse); only rep B\'s 10 L stay in custody');
 ok(near(S.st.sold,10.5)&&near(S.st.rev,26.25),'the batch counts 10.5 L sold (3 containers) and revenue appears only now');
 // ---- cancel a pack load puts the containers back
 const C=await p.evaluate(async()=>{icDist.setDraftRep(__A);icVanAddLine({fid:__f,unit:'pk:mat:q',qty:5});const v=icVanSaveLoad();const mid=__st();await icVanCancel(v.id);return {mid:mid.q,after:__st()}});
 ok(C.mid===5&&C.after.q===10&&C.after.cust===10,'cancelling a pack load returns the containers («مربع» 5 → 10) and clears the custody');
 // ---- special price per distributor
 const P=await p.evaluate(()=>{const f=db.formulas.find(x=>x.id===__f),A=icDist.repById(__A);
  const before={base:icDist.priceFor(A,f,'base'),pk:icDist.priceFor(A,f,'pk:mat:r')};
  const sug=icRepSpecialSuggest(__A,__f,{profitPct:20});const sug2=icRepSpecialSuggest(__A,__f,{discountPct:10});
  const set=icRepSetSpecial(__A,__f,{'base':'2.9','pk:mat:r':'9.5','psc':''});
  const after={base:icDist.priceFor(A,f,'base'),pk:icDist.priceFor(A,f,'pk:mat:r'),q:icDist.priceFor(A,f,'pk:mat:q')};
  icDist.setDraftRep(__A);icVanAddLine({fid:__f,unit:'pk:mat:r',qty:1});const l1=icDist.state().draft.lines[0].price;icDist.state().draft.lines.length=0;
  icVanAddLine({fid:__f,unit:'pk:mat:r',qty:1,price:'9.9'});const l2=icDist.state().draft.lines[0].price;icDist.state().draft.lines.length=0;
  const other=icDist.priceFor(icDist.repById(__B),f,'pk:mat:r');
  return {before,sug,sug2,set,after,l1,l2,other,sp:A.sp}});
 ok(near(P.before.base,2.5)&&near(P.before.pk,8.75),'before a special price: model A = wholesale ($2.50 / $8.75 per container)');
 ok(near(P.sug['pk:mat:r'],9.36)&&P.sug.base!==undefined,'profit % suggestion = full cost × (1 + %): «مبروم» 7.80 × 1.2 = $9.36');
 ok(near(P.sug2.base,2.7)&&near(P.sug2['pk:mat:r'],9.45),'discount % suggestion = retail × (1 − %): litre $2.70, «مبروم» $9.45');
 ok(P.set&&near(P.after.base,2.9)&&near(P.after.pk,9.5)&&near(P.after.q,8.75)&&P.sp&&P.sp[Object.keys(P.sp)[0]]['psc']===undefined,'saved special prices win (2.90 / 9.50); units without one keep the model price; empty boxes are not stored');
 ok(near(P.l1,9.5)&&near(P.l2,9.9),'the load card suggests the special price, and the price can still be edited by hand ($9.90)');
 ok(near(P.other,2.2*3.5),'another distributor is unaffected (rep B keeps the distribution price × container)');
 // ---- the owner panel
 const UI=await p.evaluate(()=>{showTab('distribution');const sp=document.getElementById('spProd');sp.value=__f;sp.dispatchEvent(new Event('change',{bubbles:true}));const pn=document.getElementById('repSp');return pn?{rows:[...pn.querySelectorAll('input[data-unit]')].map(i=>i.dataset.unit+'='+i.value),btns:[...pn.querySelectorAll('button')].map(x=>x.textContent.trim())}:null});
 ok(UI&&UI.rows.includes('pk:mat:r=9.5')&&UI.rows.includes('base=2.9')&&UI.btns.some(x=>/ربح/.test(x))&&UI.btns.some(x=>/خصم/.test(x)),'owner panel «أسعار خاصة بكل موزع» lists the units with the saved prices and the two suggest buttons');
 const UI2=await p.evaluate(()=>{const sr=document.getElementById('spRep');sr.value=__A;document.getElementById('spPct').value='10';document.querySelector('#repSp [data-sp="disc"]').click();const v=document.querySelector('#repSp input[data-unit="base"]').value;document.querySelector('#repSp [data-sp="clear"]').click();return {v:v,left:icDist.repById(__A).sp&&icDist.repById(__A).sp[__f]}});
 ok(UI2.v==='2.7'&&!UI2.left,'«اقترح بخصم %» fills the boxes; «إزالة الأسعار الخاصة» clears them');
 // ---- employee: no editing of special prices, panel hidden
 const EM=await p.evaluate(()=>{window.__icSyncCfg=()=>({ws:'w',role:'employee'});const r=icRepSetSpecial(__A,__f,{base:'1'});showTab('distribution');return {r:r,has:!!document.getElementById('repSp'),sp:icDist.repById(__A).sp}});
 ok(!EM.r&&!EM.has&&!(EM.sp&&EM.sp[Object.keys(EM.sp)[0]]),'employee cannot set special prices and the owner panel is not shown');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`distpacks: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
