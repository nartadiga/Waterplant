// v1.3.0 item 4: three price tiers (per product and per container form), pictures, tier bar + walk-in customer, quick POS cards.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1500,height:1100}});const p=await ctx.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{window.uiConfirm=async()=>true;window.print=()=>{}});
 await p.evaluate(()=>{
  const fs=db.formulas.filter(x=>!x.referenceOnly);const f=fs[0],f2=fs[1],f3=fs[2];
  f.name='منظف أرضيات';f.type='منظفات منزلية';f.basis='L';f.pricing={base:{retail:3,wholesale:2.5,distribution:2.2,lowest:1}};
  f2.name='مطهر ليموني';f2.type='مطهرات';f2.basis='L';f2.pricing={base:{retail:4,wholesale:3.5,distribution:3,lowest:1}};
  f3.name='منتج غير مفرج';f3.basis='L';f3.pricing={base:{retail:9}};
  db.batches=[];db.sales=[];db.invoices=[];db.customers=[{id:'cx',name:'زبون',type:'تجزئة'},{id:'cw',name:'تاجر جملة',type:'جملة'},{id:'cd',name:'موزع س',type:'موزع'}];db.reps=[];db.vanLoads=[];
  const fl=(key,name,cap,u)=>({packKey:key,packName:name,capMl:cap,qty:u*cap/1000,units:u,cartonKey:'',cartonName:'',perBox:0,cartons:0,baseUnit:cap/1000});
  const fc=(u,cap,bottle)=>({liquid:2*u*cap/1000,pack:bottle*u,bottle:bottle,cartonShare:0,liquidPerUnit:2*cap/1000,perUnit:2*cap/1000+bottle,total:2*u*cap/1000+bottle*u,refill:false,cartonWaste:0});
  db.batches.push({id:'B1',fid:f.id,lot:'LOT-1',name:f.name,basis:'L',qty:100,sold:0,custody:0,st:'released',date:'2026-12-01',cost:200,steps:[],
    fillLines:[fl('mat:r','غالون 3.5 لتر مبروم',3500,10),fl('mat:q','غالون 3.5 لتر مربع',3500,10)],fillCost:[fc(10,3500,0.8),fc(10,3500,1.2)],pkgCostUSD:20,unpackedQty:30,looseCost:60});
  db.batches.push({id:'B2',fid:f2.id,lot:'LOT-2',name:f2.name,basis:'L',qty:20,sold:0,custody:0,st:'released',date:'2026-12-02',cost:40,steps:[]});
  db.batches.push({id:'B3',fid:f3.id,lot:'LOT-3',name:f3.name,basis:'L',qty:50,sold:0,custody:0,st:'quarantine',date:'2026-12-03',cost:100,steps:[]});
  const A=icRepSave({name:'مندوب أ',model:'A',commissionPct:5,commissionBasis:'invoiced'});
  window.__f=f.id;window.__f2=f2.id;window.__A=A.id;saveDB();renderAll();showTab('invoice')});
 // ---- tier bar
 const T=await p.evaluate(()=>{const bar=document.getElementById('icTierBar');return bar?{btn:[...bar.querySelectorAll('button')].map(x=>x.textContent.trim()),sel:document.getElementById('invTier').value}:null});
 ok(T&&T.btn.includes('مفرق')&&T.btn.includes('جملة')&&T.btn.some(x=>/مندوب/.test(x))&&T.btn.some(x=>/زبون نقدي عابر/.test(x))&&T.btn.some(x=>/البيع السريع/.test(x)),'tier bar over the invoice: مفرق | جملة | مندوب / موزع + «زبون نقدي عابر» + «البيع السريع»: '+(T&&T.btn.join(' | ')));
 const T2=await p.evaluate(()=>{icInvReset();icInvAddProduct(__f,'base',2);const l=icInvLines[0];const r1=l.price;
  document.querySelector('#icTierBar [data-tier="wholesale"]').click();const w=icInvLines[0].price;const s1=document.getElementById('invTier').value;
  document.querySelector('#icTierBar [data-tier="distribution"]').click();const d=icInvLines[0].price;
  icInvLines[0].price='7.77';icInvLines[0].auto=false;document.querySelector('#icTierBar [data-tier="retail"]').click();const manual=icInvLines[0].price;
  return {r1,w,s1,d,manual,on:document.querySelector('#icTierBar [data-tier="retail"]').getAttribute('aria-pressed')}});
 ok(T2.r1==='3'&&T2.w==='2.5'&&T2.s1==='wholesale'&&T2.d==='2.2','one click re-prices the lines: retail 3 → wholesale 2.5 → rep/distributor 2.2');
 ok(T2.manual==='7.77'&&T2.on==='true','a price typed by hand on a line survives a tier switch; the active tier is marked');
 // ---- customer → tier
 const C=await p.evaluate(()=>{const s=document.getElementById('invCust');const out={};['cw','cd','cx'].forEach(id=>{s.value=id;s.dispatchEvent(new Event('change',{bubbles:true}));out[id]=document.getElementById('invTier').value});return out});
 ok(C.cw==='wholesale'&&C.cd==='distribution'&&C.cx==='retail','choosing a registered customer sets his tier automatically (جملة / موزع / مفرق)');
 // ---- walk-in
 const W=await p.evaluate(()=>{document.getElementById('invCust').value='cw';document.getElementById('invCust').dispatchEvent(new Event('change',{bubbles:true}));const bt=document.getElementById('icWalkin');bt.click();bt.click();
  return {n:db.customers.filter(c=>c.walkin).length,cust:document.getElementById('invCust').value,tier:document.getElementById('invTier').value,pay:document.getElementById('invPayMode').value,name:(db.customers.find(c=>c.walkin)||{}).name}});
 ok(W.n===1&&W.name==='زبون نقدي عابر'&&W.cust===(await p.evaluate(()=>db.customers.find(c=>c.walkin).id))&&W.tier==='retail'&&W.pay==='cash','«زبون نقدي عابر»: created once, selected, retail tier, cash payment');
 // ---- prices per container form
 const P=await p.evaluate(()=>{const f=db.formulas.find(x=>x.id===__f);const none=icPricingCell(f,'pk:mat:r','retail');
  const bad=icPkPricingSave(__f,{'mat:r':{retail:'-1'}});
  const set=icPkPricingSave(__f,{'mat:r':{retail:'11',wholesale:'10',distribution:'9'},'mat:q':{retail:'',wholesale:'',distribution:''}});
  const sug=icPkPricingSuggest(__f,{retail:50,wholesale:30,distribution:20});
  return {none,bad,set,r:icPricingCell(f,'pk:mat:r','retail'),w:icPricingCell(f,'pk:mat:r','wholesale'),d:icPricingCell(f,'pk:mat:r','distribution'),q:icPricingCell(f,'pk:mat:q','retail'),keys:Object.keys(f.packPricing||{}),sug}});
 ok(near(P.none,10.5)&&!P.bad,'before: a container form is priced litre × size (10.50); a negative price is refused');
 ok(P.set&&P.r===11&&P.w===10&&P.d===9&&P.q===10.5&&P.keys.join()==='mat:r','per-form prices saved (11 / 10 / 9); a form without its own price keeps the derived one');
 ok(near(P.sug['mat:r'].retail,7.8*1.5)&&near(P.sug['mat:r'].wholesale,7.8*1.3)&&near(P.sug['mat:q'].distribution,(2*3.5+1.2)*1.2),'profit % over the FULL cost: «مبروم» 7.80 → 11.70 / 10.14; «مربع» 8.20 → 9.84 (rep tier)');
 // ---- the editor panel
 const sec=await p.evaluate(()=>document.getElementById('ppEditor').closest('section').id);
 const U=await p.evaluate(s=>{showTab(s);icPpEdit(__f);const pn=document.getElementById('icPkPricing');return pn?{rows:[...pn.querySelectorAll('tr[data-key]')].map(t=>t.dataset.key+':'+[...t.querySelectorAll('input[data-pt]')].map(i=>i.value).join('/')),btn:[...pn.querySelectorAll('button')].map(x=>x.textContent.trim())}:null},sec);
 ok(U&&U.rows.includes('mat:r:11/10/9')&&U.rows.includes('mat:q://')&&U.btn.some(x=>/احسب الأسعار من التكلفة/.test(x)),'«المنتجات والأسعار» editor shows the container-form price table with the saved values');
 const U2=await p.evaluate(()=>{window.icProductCosts=(f)=>({base:2,psc:null,box:null});icPpEdit(__f);document.getElementById('pkPct_retail').value='100';document.querySelector('#icPkPricing [data-pkact="calc"]').click();const q=document.querySelector('#icPkPricing tr[data-key="mat:q"] input[data-pt="retail"]').value;
  const rr=document.querySelector('#icPkPricing tr[data-key="mat:r"] input[data-pt="retail"]').value;document.querySelector('#icPkPricing tr[data-key="mat:r"] input[data-pt="retail"]').value='11';document.querySelector('#icPkPricing tr[data-key="mat:q"] input[data-pt="retail"]').value='';
  document.querySelector('#icPkPricing tr[data-key="mat:q"] input[data-pt="wholesale"]').value='9.5';document.querySelector('#icPkPricing [data-pkact="save"]').click();
  const f=db.formulas.find(x=>x.id===__f);const bs=document.getElementById('ppP_base_retail').value;const bw=document.getElementById('ppP_base_wholesale').value;return {bs,bw,q,rr,saved:f.packPricing['mat:q'],r:f.packPricing['mat:r'].retail}});
 ok(near(Number(U2.bs),4)&&U2.bw==='2.5'&&near(Number(U2.q),16.4)&&near(Number(U2.rr),15.6)&&U2.saved&&U2.saved.wholesale===9.5&&U2.saved.retail===undefined&&U2.r===11,'«احسب من التكلفة الكاملة» fills the boxes (+100%: litre cost 2 → 4.00, «مربع» 8.20 → 16.40; boxes with no % stay as they were) and «حفظ» stores them');
 // ---- pictures
 const IMG=await p.evaluate(async()=>{const c=document.createElement('canvas');c.width=900;c.height=600;const x=c.getContext('2d');x.fillStyle='#3a7';x.fillRect(0,0,900,600);x.fillStyle='#fff';x.fillRect(100,100,300,200);
  const blob=await new Promise(r=>c.toBlob(r,'image/png'));const file=new File([blob],'big.png',{type:'image/png'});
  const url=await icImgCompress(file,160);const im=new Image();await new Promise(r=>{im.onload=r;im.src=url});
  let bad=false;try{await icImgCompress(new File(['x'],'a.txt',{type:'text/plain'}))}catch(e){bad=true}
  return {orig:blob.size,len:url.length,w:im.width,h:im.height,jpeg:/^data:image\/jpeg;base64,/.test(url),bad,dataUrl:c.toDataURL('image/png').split(',')[1]}});
 ok(IMG.w===160&&IMG.h===107&&IMG.jpeg&&IMG.len<IMG.orig&&IMG.len<20000&&IMG.bad,'a 900×600 picture is compressed to 160×107 JPEG ('+IMG.len+' chars); a non-image is refused');
 await p.setInputFiles('#icPkPricing input[data-pkimg=""]',{name:'p.png',mimeType:'image/png',buffer:Buffer.from(IMG.dataUrl,'base64')});await p.waitForTimeout(500);
 await p.setInputFiles('#icPkPricing tr[data-key="mat:r"] input[data-pkimg]',{name:'g.png',mimeType:'image/png',buffer:Buffer.from(IMG.dataUrl,'base64')});await p.waitForTimeout(500);
 const I2=await p.evaluate(()=>{const f=db.formulas.find(x=>x.id===__f);return {main:/^data:image\/jpeg/.test(f.img||''),pk:/^data:image\/jpeg/.test((f.packImg||{})['mat:r']||''),thumb:document.querySelectorAll('#icPkPricing .ic-thumb img').length,evil:icSetImage(__f,null,'javascript:alert(1)'),evil2:icSetImage(__f,null,'data:image/svg+xml;base64,AAAA')}});
 ok(I2.main&&I2.pk&&I2.thumb===2,'uploading from the editor stores the product picture and the «مبروم» picture, with previews');
 ok(!I2.evil&&!I2.evil2,'only JPEG/PNG/WEBP/GIF data URLs are accepted (no javascript: or SVG)');
 // ---- quick POS
 await p.evaluate(()=>{showTab('invoice');icInvReset();document.getElementById('invCust').value='cx';document.getElementById('invCust').dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('icPosToggle').click()});
 const K=await p.evaluate(()=>{const cards=[...document.querySelectorAll('#posGrid [data-card]')].map(c=>c.innerText.replace(/\s+/g,' ').trim());return {n:cards.length,cards,img:document.querySelectorAll('#posGrid img').length,hasCost:/تكلفة|cost/i.test(document.getElementById('icPos').innerText)}});
 ok(K.n===4&&K.cards.some(x=>/منظف أرضيات.*مبروم.*متوفر: 10.*\$11\.00/.test(x))&&K.cards.some(x=>/مربع.*\$10\.50/.test(x))&&K.cards.some(x=>/مطهر ليموني.*20/.test(x)),'POS shows 4 cards: «مبروم» (stock 10, $11), «مربع» (10.50), loose litres of the cleaner and the disinfectant: '+K.cards.join(' || '));
 ok(!K.cards.some(x=>/غير مفرج/.test(x)),'only RELEASED products appear (the quarantined batch has no card)');
 ok(K.img>=2&&!K.hasCost,'cards show the pictures that were uploaded and never show a cost');
 const A1=await p.evaluate(()=>{const k=document.querySelector('#posGrid [data-card] [data-pos="add"][data-k$="pk:mat:r"]');k.click();const l1=icInvLines.filter(x=>x.batchId).map(x=>x.unit+'|'+x.qty+'|'+x.price);
  document.querySelector('#posGrid [data-pos="inc"][data-k$="pk:mat:r"]').click();document.querySelector('#posGrid [data-pos="inc"][data-k$="pk:mat:r"]').click();const l3=icInvLines.filter(x=>x.batchId).map(x=>x.unit+'|'+x.qty);
  document.querySelector('#posGrid [data-pos="dec"][data-k$="pk:mat:r"]').click();const l2=icInvLines.filter(x=>x.batchId).map(x=>x.qty);const q=document.querySelector('#posGrid [data-k$="pk:mat:r"]').closest('[data-card]').querySelector('[data-qty]').textContent;
  return {l1,l3,l2,q,cart:document.getElementById('posCart').textContent}});
 ok(A1.l1.join()==='pk:mat:r|1|11'&&A1.l3.join()==='pk:mat:r|3'&&A1.l2.join()==='2'&&A1.q==='2','click a card = 1 container at the tier price; «+» «+» → 3; «−» → 2; one merged line, the card shows the count');
 const A2=await p.evaluate(()=>{document.querySelector('#posGrid [data-pos="add"][data-k="'+__f+'|base"]').click();
  const base=icInvLines.filter(x=>x.batchId&&x.unit==='base').map(x=>x.qty+'|'+x.price);
  icInvLines.find(x=>x.unit==='pk:mat:r').price='12.5';icInvLines.find(x=>x.unit==='pk:mat:r').auto=false;
  document.querySelector('#posGrid [data-pos="inc"][data-k$="pk:mat:r"]').click();const kept=icInvLines.filter(x=>x.unit==='pk:mat:r').map(x=>x.qty+'|'+x.price);
  return {base,kept}});
 ok(A2.base.join()==='1|3'&&A2.kept.join()==='3|12.5','loose litre card adds 1 L at $3; a hand-edited price ($12.50) is kept when «+» is pressed');
 const A3=await p.evaluate(()=>{for(let i=0;i<20;i++)document.querySelector('#posGrid [data-pos="inc"][data-k$="pk:mat:r"]').click();return {q:icInvLines.filter(x=>x.unit==='pk:mat:r').reduce((a,x)=>a+Number(x.qty),0),msg:document.getElementById('message').textContent}});
 ok(A3.q===10&&/أقل من المطلوب/.test(A3.msg),'pressing «+» past the stock stops at 10 containers with a warning');
 const A4=await p.evaluate(()=>{for(let i=0;i<12;i++)document.querySelector('#posGrid [data-pos="dec"][data-k$="pk:mat:r"]').click();return {has:icInvLines.some(x=>x.unit==='pk:mat:r'),n:icInvLines.length}});
 ok(!A4.has&&A4.n>=1,'«−» down to zero removes the line');
 // search / category / tier
 const F=await p.evaluate(()=>{const typ=v=>{const q=document.getElementById('posQ');q.value=v;q.dispatchEvent(new Event('input',{bubbles:true}))};typ('ارضيات');const a=document.querySelectorAll('#posGrid [data-card]').length;
  typ('مبروم');const b2=document.querySelectorAll('#posGrid [data-card]').length;
  typ('');
  const c=document.getElementById('posCat');c.value='مطهرات';c.dispatchEvent(new Event('input',{bubbles:true}));const d=[...document.querySelectorAll('#posGrid [data-card]')].map(x=>x.innerText).join('|');
  return {a,b2,d,cats:[...document.getElementById('posCat').options].map(o=>o.value)}});
 ok(F.a===3&&F.b2===1,'search ignores the hamza («ارضيات» finds «أرضيات»: 3 cards) and finds a container name (1 card)');
 ok(/مطهر ليموني/.test(F.d)&&!/أرضيات/.test(F.d)&&F.cats.includes('مطهرات')&&F.cats.includes('منظفات منزلية'),'the category filter narrows the cards to the chosen category');
 const TV=await p.evaluate(()=>{const c=document.getElementById('posCat');c.value='';c.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#icTierBar [data-tier="wholesale"]').click();
  return [...document.querySelectorAll('#posGrid [data-card]')].map(x=>x.innerText.replace(/\s+/g,' ')).filter(x=>/مبروم/.test(x))[0]});
 ok(/\$10\.00/.test(TV),'switching the tier on the bar re-prices the cards (wholesale «مبروم» = $10.00)');
 // sell from the POS
 const SV=await p.evaluate(async()=>{document.querySelector('#icTierBar [data-tier="retail"]').click();icInvReset();document.getElementById('invCust').value='cx';
  document.querySelector('#posGrid [data-pos="inc"][data-k$="pk:mat:r"]').click();document.querySelector('#posGrid [data-pos="inc"][data-k$="pk:mat:r"]').click();document.querySelector('#posGrid [data-pos="inc"][data-k$="pk:mat:q"]').click();
  document.getElementById('invPayMode').value='cash';const inv=await icInvSave();
  return {inv:inv&&{net:inv.netUSD,l:inv.lines.map(l=>l.packKey+'×'+l.packUnits)},r:icPackStock(db.batches[0],'mat:r'),q:icPackStock(db.batches[0],'mat:q'),sold:db.batches[0].sold}});
 ok(SV.inv&&near(SV.inv.net,11*2+10.5)&&SV.inv.l.join()==='mat:r×2,mat:q×1'&&SV.r===8&&SV.q===9&&near(SV.sold,10.5),'an invoice built from POS cards: 2 «مبروم» + 1 «مربع» = $32.50; only those two forms are reduced (8 / 9)');
 // phone
 await p.setViewportSize({width:390,height:800});await p.waitForTimeout(150);
 const M=await p.evaluate(()=>{showTab('invoice');const gr=document.getElementById('posGrid');const W=window.innerWidth,bad=[];document.querySelectorAll('#icPos *,#icTierBar *,#icPos,#icTierBar').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&(r.right>W+1||r.left<-1)&&getComputedStyle(e).position!=='fixed')bad.push(e.tagName+'#'+e.id+' '+Math.round(r.left)+'..'+Math.round(r.right))});return {cols:getComputedStyle(gr).gridTemplateColumns.split(' ').length,over:document.documentElement.scrollWidth-W,bad:bad.slice(0,6)}});
 ok(M.cols===2&&M.bad.length===0,'on a 390 px phone the cards use 2 columns and neither the cards nor the tier bar spill past the screen edge');
 await p.setViewportSize({width:1500,height:1100});
 // catalog
 const CT=await p.evaluate(()=>{icRepSetSpecial(__A,__f,{'pk:mat:r':'9.25'});showTab('distribution');const bx=document.getElementById('dsCatalog');return bx?[...bx.querySelectorAll('div[style*="border"]')].map(x=>x.innerText.replace(/\s+/g,' ')):null});
 ok(CT&&CT.some(x=>/مبروم.*\$9\.25/.test(x))&&CT.some(x=>/مربع.*\$9\.50|مربع.*\$8\.75/.test(x)),'the rep catalog shows cards with that rep\'s own prices (special $9.25; «مربع» at its wholesale price)');
 // employee
 const EM=await p.evaluate(()=>{window.__icSyncCfg=()=>({ws:'w',role:'employee'});const a=icPkPricingSave(__f,{'mat:r':{retail:'1'}});const b=icSetImage(__f,null,'data:image/png;base64,AAAA');showTab('invoice');
  const f=db.formulas.find(x=>x.id===__f);document.getElementById('icPosToggle').click();document.getElementById('icPosToggle').click();return {a,b,r:f.packPricing['mat:r'].retail,txt:/تكلفة/.test(document.getElementById('icPos').innerText)}});
 ok(!EM.a&&!EM.b&&EM.r===11&&!EM.txt,'employee: cannot change container prices or pictures, and the POS shows no cost');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`quickpos: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
