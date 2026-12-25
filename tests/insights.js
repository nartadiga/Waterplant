// v1.4.0 phase 4: proactive alerts on the home page — late customers (+ WhatsApp reminder), slow stock, owner-only top 5.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1400,height:1000}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));const reqs=[];p.on('request',r=>{if(!r.url().startsWith('file:')&&!r.url().startsWith('data:'))reqs.push(r.url())});
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{window.uiConfirm=async()=>true;window.open=function(u){window.__wa=u};
  const ago=n=>{const d=new Date();d.setDate(d.getDate()-n);return localISO(d)};window.__ago=ago;
  const f=db.formulas.find(x=>!x.referenceOnly);
  db.customers=[{id:'A',name:'زبون قديم',type:'تجزئة',phone:'71 111 111'},{id:'B',name:'زبون متوسط',type:'تجزئة',phone:'03 222 222'},{id:'C',name:'زبون جديد',type:'تجزئة'},{id:'D',name:'زبون مسدد',type:'تجزئة'}];
  const sale=(cid,days,rev,paid,name,cost,qty,bid)=>({id:uid(),date:ago(days),cid:cid,cn:cid,bid:bid||'BX',lot:'L',name:name||'منتج أ',basis:'L',qty:qty||5,rev:rev,cost:cost||0,paid:paid,paid0:paid});
  db.sales=[sale('A',40,50,0),sale('A',5,20,0),sale('B',20,30,0),sale('C',5,10,0),sale('D',50,40,40,'منتج ب',10),
            sale('D',3,100,100,'منتج ج',20,10),sale('D',2,60,60,'منتج د',50,3),sale('D',45,500,500,'قديم جداً',0,1)];
  db.customerReceipts=[];db.customerPayouts=[];
  const mk=(id,lot,days,qty,sold)=>({id:id,fid:f.id,lot:lot,name:'منتج '+lot,basis:'L',qty:qty,sold:sold,custody:0,st:'released',date:ago(days),cost:qty,steps:[]});
  db.batches=[mk('S1','OLD',120,50,10),mk('S2','FRESH',10,50,0),mk('S3','SOLDNOW',200,50,10),mk('S4','EMPTY',300,10,10)];
  db.sales.push({id:uid(),date:ago(4),cid:'D',bid:'S3',lot:'SOLDNOW',name:'منتج ج',basis:'L',qty:1,rev:2,cost:1,paid:2,paid0:2});
  saveDB();renderAll();showTab('dashboard')});
 await p.waitForTimeout(300);
 // ---- overdue customers
 const O=await p.evaluate(()=>icOverdueCustomers(15).map(r=>({n:r.cid,over:r.over,total:r.total,days:r.days})));
 ok(O.length===2&&O[0].n==='A'&&O[1].n==='B','15 days: customers A and B, oldest first (C, 5 days, and the paid customer D are not listed)');
 ok(near(O[0].over,50)&&near(O[0].total,70)&&O[0].days===40,'A: $50 is late (40 days) out of $70 owed in total');
 ok(await p.evaluate(()=>icOverdueCustomers(30).map(r=>r.cid).join())==='A','30 days: only A');
 const UI=await p.evaluate(()=>({panel:!!document.getElementById('icInsights'),rows:document.querySelectorAll('#icInsBody [data-rem]').length,first:document.querySelector('#icInsBody tbody tr td b')?.textContent,before:!!document.getElementById('alerts')&&document.getElementById('icInsights').compareDocumentPosition(document.getElementById('alerts'))&4}));
 ok(UI.panel&&UI.rows===2&&UI.first==='زبون قديم'&&UI.before,'the panel sits above the factory alerts on the home page and lists A first with a reminder button each');
 await p.fill('#icOdDays','30');await p.dispatchEvent('#icOdDays','change');
 ok(await p.evaluate(()=>db.settings.insights.overdueDays===30&&document.querySelectorAll('#icInsBody [data-rem]').length===1),'changing the days to 30 is saved and the list shrinks to 1');
 await p.click('#icInsBody [data-od="15"]');
 ok(await p.evaluate(()=>db.settings.insights.overdueDays===15&&document.querySelectorAll('#icInsBody [data-rem]').length===2),'the quick «15» button restores 15 days');
 // ---- WhatsApp reminder
 await p.click('#icInsBody [data-rem="A"]');
 const W=await p.evaluate(()=>({text:document.getElementById('icWaText')?.value||'',info:document.getElementById('icWaInfo')?.textContent||'',audit:(db.auditLog||[]).some(a=>/تذكير دفع/.test(JSON.stringify(a)))}));
 ok(/زبون قديم/.test(W.text)&&/70/.test(W.text)&&/لطف|بلطف/.test(W.text)&&/\+?961/.test(W.info.replace(/\s/g,''))||/71111111/.test(W.info.replace(/\s/g,'')),'the reminder is polite, names the customer, the amount owed and goes to his number ('+W.info+')');
 ok(W.audit,'the reminder is written in the audit log');
 await p.click('#icWaOpen');
 const S=await p.evaluate(()=>({wa:window.__wa||'',rem:db.customers.find(c=>c.id==='A').remindedAt}));
 ok(/wa\.me\//.test(S.wa)&&S.rem===(await p.evaluate(()=>today())),'sending opens wa.me and stamps «آخر تذكير» on the customer');
 await p.click('#icWaClose');
 // ---- slow stock
 const SL=await p.evaluate(()=>icSlowStock(90).map(r=>r.id+':'+r.idle));
 ok(SL.length===1&&SL[0]==='S1:120','slow stock (90 days): only the 120-day batch; a fresh batch, a batch that sold 4 days ago and an empty one are not listed');
 ok(await p.evaluate(()=>icSlowStock(5).length)===2||await p.evaluate(()=>icSlowStock(5).length)>=2,'a smaller threshold lists more batches');
 await p.fill('#icSlowDays','30');await p.dispatchEvent('#icSlowDays','change');
 ok(await p.evaluate(()=>db.settings.insights.slowDays===30),'the slow-stock days setting is saved');
 // ---- owner top 5 (last 30 days only)
 const T=await p.evaluate(()=>{const t=icTopProducts(5);return {s:t.bySales.map(x=>x.name+':'+x.rev),p:t.byProfit.map(x=>x.name+':'+x.profit)}});
 ok(T.s[0]==='منتج ج:102'&&!T.s.some(x=>/قديم جداً|منتج ب/.test(x)),'top by sales: «منتج ج» first; the 45-day-old sales are outside the window');
 ok(T.p[0]==='منتج ج:81'&&T.p.includes('منتج د:10'),'top by profit uses revenue − cost ('+T.p.join(' | ')+')');
 ok(await p.evaluate(()=>/أكثر 5 أصناف ربحاً/.test(document.getElementById('icInsBody').innerText)),'owner: the performance summary is shown');
 // ---- employee: late customers + reminders yes, performance summary no
 const EM=await p.evaluate(()=>{window.__icSyncCfg=()=>({ws:'w',role:'employee'});renderAlerts();const t=document.getElementById('icInsBody').innerText;return {perf:/أكثر 5 أصناف/.test(t)||/ملخص الأداء/.test(t),rem:document.querySelectorAll('#icInsBody [data-rem]').length,slow:/بضاعة راكدة/.test(t)}});
 ok(!EM.perf&&EM.rem===2&&EM.slow,'employee: sees late customers (customer service) and slow stock, but no sales/profit ranking');
 ok(reqs.length===0,'no network requests (100% offline)');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`insights: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
