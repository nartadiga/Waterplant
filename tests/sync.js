// v1.1.0: cloud sync (offline-first) between two devices through a mock Supabase (tests/mock-supabase.js):
// owner creates a workspace, employee joins with an invite, offline invoices + concurrent sales from the same batch,
// LWW on edits, idempotent ledger retry, refused deletes, secrets never reach the employee, queue survives restart.
const {chromium}=require('playwright');const path=require('path');
const {createMockSupabase}=require('./mock-supabase');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const ANON='anon-test-key-0123456789abcdef';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

async function device(b,name){
  const ctx=await b.newContext({viewport:{width:1400,height:900}});const p=await ctx.newPage();
  p.__errs=[];p.on('pageerror',e=>p.__errs.push(name+': '+e.message));
  await p.goto('file://'+FILE);await p.waitForTimeout(900);
  await p.evaluate(()=>{window.uiConfirm=async()=>true;window.printDoc=function(){}});
  return {ctx,p};
}
async function login(p,url,email,pw){
  await p.evaluate(()=>showTab('settings'));await p.waitForTimeout(150);
  await p.fill('#icSyUrl',url);await p.fill('#icSyKey',ANON);await p.fill('#icSyEmail',email);await p.fill('#icSyPass',pw);
  await p.evaluate(()=>[...document.querySelectorAll('#icSyncPanel button')].find(x=>x.textContent==='تسجيل الدخول').click());
  await p.waitForFunction(()=>!!document.getElementById('icSyWsName'),null,{timeout:5000});
}
const sync=p=>p.evaluate(()=>icSyncNow());
async function sell(p,bid,qty,price){
  return p.evaluate(async a=>{showTab('invoice');icInvInit();document.getElementById('invCust').value='c1';
    icInvLines.length=0;icInvLines.push({batchId:a.bid,unit:'base',qty:String(a.qty),price:String(a.price),auto:false});icInvRenderLines();icInvRecalc();
    const inv=await icInvSave();showTab('dashboard');return inv&&{no:inv.no,id:inv.id}},{bid,qty,price});
}

(async()=>{
 const mock=createMockSupabase();const url=await mock.listen();
 mock.addUser('owner@test.local','owner-pass-1');mock.addUser('emp@test.local','emp-pass-1');
 const b=await chromium.launch();
 const A=await device(b,'A'),B=await device(b,'B');
 // ---------- owner device A: data + workspace
 const S=await A.p.evaluate(()=>{const f=db.formulas.find(x=>!x.referenceOnly&&Array.isArray(x.items)&&x.items.length);
  f.pricing={base:{retail:10,wholesale:10,distribution:10,lowest:1}};
  db.customers.push({id:'c1',name:'زبون المزامنة',type:'تجزئة',phone:'000'});
  db.batches.push({id:'b1',lot:'SY-1',date:'2026-01-01',fid:f.id,name:f.name,qty:100,basis:f.basis||'kg',cost:250,used:[{id:'m-x',n:5}],rows:[],st:'released',steps:[],qc:null,rel:null,sold:0,exp:'2099-01-01',recalled:false});
  const m=db.materials.find(x=>!/ماء|water/i.test(x.name)&&!x.alwaysAvail);m.price=3.25;m.stock=40;
  db.suppliers.push({id:'sp1',name:'مورد سري',phone:'1'});
  db.rfqs=[{id:'rq1',date:today(),mid:'m-x',mn:'مادة',unit:'kg',qty:10,offers:[{sid:'sp1',sn:'مورد سري',usd:2.1},{sid:'sp2',sn:'مورد آخر',usd:2.4}],status:'open',choice:'',void:false}];
  db.ownerDraws=[{id:'od1',date:today(),amountOrig:100,cur:'EUR',amountUSD:108,fx:0.9259,note:'سحب شخصي سري',void:false}];
  saveDB();return {fid:f.id,mid:m.id,items:f.items.length}});
 ok(await A.p.evaluate(()=>icSyncPendingCount()===0&&!document.getElementById('icSyncBadge')),'sync is off until configured: nothing queued, no badge (local-only mode unchanged)');
 await login(A.p,url,'owner@test.local','owner-pass-1');
 await A.p.fill('#icSyWsName','مصنع الاختبار');await A.p.fill('#icSyPrefix','A');
 await A.p.evaluate(()=>[...document.querySelectorAll('#icSyncPanel button')].find(x=>/إنشاء ورفع/.test(x.textContent)).click());
 await A.p.waitForFunction(()=>icSyncState().status==='ok'&&icSyncPendingCount()===0,null,{timeout:20000});
 const ws=[...mock.st.workspaces.keys()][0];
 ok(!!ws&&mock.st.members.some(m=>m.workspace_id===ws&&m.role==='owner'),'owner created a workspace and became its owner');
 const b1=mock.rec('batches','b1'),b1s=mock.sec('batches','b1'),c1=mock.rec('customers','c1');
 ok(c1&&c1.data.name==='زبون المزامنة','customers uploaded');
 ok(b1&&b1.data.cost===undefined&&b1.data.used===undefined&&b1.data.sold===0,'shared batch row carries no cost / materials used');
 ok(b1s&&b1s.data.cost===250&&b1s.data.used.length===1,'batch cost and materials go to the owner-only secrets table');
 const mr=mock.rec('materials',S.mid),ms=mock.sec('materials',S.mid);
 ok(mr&&mr.data.price===undefined&&mr.data.stock===40&&ms&&ms.data.price===3.25,'material purchase price is secret; stock is shared');
 const fr=mock.rec('formulas',S.fid),fs=mock.sec('formulas',S.fid);
 ok(fr&&fr.data.items===undefined&&fr.data.steps===undefined&&fr.data.pricing&&fs&&fs.data.items.length===S.items,'formula composition only in secrets; shared copy has name + prices for invoicing');
 ok(!mock.rec('suppliers','sp1')&&!!mock.sec('suppliers','sp1'),'owner-only collections (suppliers) are stored only as secrets');
 ok(!mock.rec('ownerDraws','od1')&&!!mock.sec('ownerDraws','od1'),'owner draws are stored only as secrets (v1.2.0)');
 ok(!mock.rec('rfqs','rq1')&&!!mock.sec('rfqs','rq1'),'supplier price comparisons are stored only as secrets (v1.4.0)');
 // ---------- invite + employee device B
 await A.p.evaluate(()=>[...document.querySelectorAll('#icSyncPanel button')].find(x=>x.textContent==='رمز دعوة لموظف').click());
 await A.p.waitForFunction(()=>/inv-/.test((document.getElementById('icSyInviteOut')||{}).textContent||''),null,{timeout:5000});
 const code=(await A.p.textContent('#icSyInviteOut')).match(/(inv-\S+)/)[1];
 await B.p.evaluate(()=>{db.customers.push({id:'local-only',name:'بيانات قديمة على الجهاز',type:'تجزئة'});saveDB()});
 await B.p.evaluate(()=>{const ans=['مالك الجهاز','9999','9999'];window.uiPrompt=async()=>ans.shift();window.uiAlert=async()=>{}});
 await login(B.p,url,'emp@test.local','emp-pass-1');
 await B.p.fill('#icSyCode',code);await B.p.fill('#icSyPrefix2','B');
 await B.p.evaluate(()=>[...document.querySelectorAll('#icSyncPanel button')].find(x=>x.textContent==='انضمام').click());
 await B.p.waitForFunction(()=>icSyncState().role==='employee'&&icSyncState().status==='ok'&&db.batches.some(x=>x.id==='b1'),null,{timeout:20000});
 const eb=await B.p.evaluate(a=>{const bt=db.batches.find(x=>x.id==='b1'),f=db.formulas.find(x=>x.id===a.fid),m=db.materials.find(x=>x.id===a.mid);
   return {cost:bt.cost,used:bt.used,sold:bt.sold,fItems:f&&f.items,fPricing:!!(f&&f.pricing),mPrice:m&&m.price,mStock:m&&m.stock,sup:db.suppliers.length,od:(db.ownerDraws||[]).length,local:db.customers.some(c=>c.id==='local-only'),c1:db.customers.some(c=>c.id==='c1')}},S);
 ok(await B.p.evaluate(()=>!!(db.settings.roles&&db.settings.roles.enabled)&&db.settings.roles.users.some(u=>u.role==='owner')),'joining with an employee account first requires an owner PIN on that device (settings stay protected)');
 ok(eb.c1&&!eb.local,'employee device joined: workspace data replaced the device\'s old local data');
 ok(eb.cost===undefined&&Array.isArray(eb.used)&&eb.used.length===0,'employee device has no batch cost and no materials-used list');
 ok(Array.isArray(eb.fItems)&&eb.fItems.length===0&&eb.fPricing,'employee device gets formulas without composition (prices kept for invoicing)');
 ok(eb.mPrice===undefined&&eb.mStock===40,'employee device sees material stock but not purchase price');
 ok(eb.sup===0&&eb.od===0,'owner-only collections (suppliers, owner draws) never reach the employee device');
 // ---------- offline invoice on B, online sale on A, same batch
 await B.ctx.setOffline(true);
 const invB=await sell(B.p,'b1',10,10);
 ok(invB&&/^INV-B-\d{8}-001$/.test(invB.no),'offline invoice saved on the employee device with its own series ('+(invB&&invB.no)+')');
 ok(await B.p.evaluate(()=>icSyncPendingCount()>0),'change waits in the sync queue while offline ('+await B.p.evaluate(()=>icSyncPendingCount())+' items)');
 ok(await B.p.evaluate(async()=>{const r=await icSyncNow();return r===false&&icSyncState().status==='offline'}),'sync reports «offline» and keeps everything local');
 const invA=await sell(A.p,'b1',5,10);await sync(A.p);
 ok(invA&&/^INV-A-/.test(invA.no)&&mock.rec('batches','b1').data.sold===5,'owner sells 5 from the same batch online (server sold = 5)');
 await B.ctx.setOffline(false);await B.p.evaluate(()=>window.dispatchEvent(new Event('online')));await sleep(200);await sync(B.p);await sync(A.p);
 ok(mock.rec('batches','b1').data.sold===15,'back online: both sales counted on the server (sold = 15, nothing lost or overwritten)');
 ok(mock.all('invoices').length===2&&mock.all('sales').length===2,'both invoices and both sale lines are on the server');
 const sa=await A.p.evaluate(no=>({sold:db.batches.find(x=>x.id==='b1').sold,invs:db.invoices.map(i=>i.no),s:db.sales.find(s=>s.invoiceNo===no||db.invoices.some(i=>i.no===no&&i.lines.some(l=>l.saleId===s.id)))}),invB.no);
 ok(sa.sold===15&&sa.invs.length===2,'owner device: batch sold = 15 and both invoices listed');
 ok(sa.s&&Math.abs(sa.s.cost-25)<1e-9,'owner device fills in the cost of the employee\'s sale (10 × 2.5 = 25) for P&L');
 ok(await B.p.evaluate(()=>db.batches.find(x=>x.id==='b1').sold===15&&db.invoices.length===2),'employee device converges too (sold = 15, 2 invoices)');
 ok(!mock.sec('sales',sa.s&&sa.s.id)||mock.sec('sales',sa.s.id).data.cost===25,'backfilled cost is stored only in secrets');
 ok(mock.st.log.filter(l=>l.path==='record_secrets'&&l.uid===[...mock.st.users.values()].find(u=>u.email==='emp@test.local').id).length===0,'employee device never sends anything to the secrets table');
 // ---------- LWW: same customer edited on both devices while offline
 await A.ctx.setOffline(true);await B.ctx.setOffline(true);
 await A.p.evaluate(()=>{db.customers.find(c=>c.id==='c1').phone='111';saveDB()});await sleep(30);
 await B.p.evaluate(()=>{db.customers.find(c=>c.id==='c1').phone='222';saveDB()});
 await A.ctx.setOffline(false);await B.ctx.setOffline(false);
 await sync(B.p);await sync(A.p);await sync(B.p);
 const ph=await Promise.all([A.p.evaluate(()=>db.customers.find(c=>c.id==='c1').phone),B.p.evaluate(()=>db.customers.find(c=>c.id==='c1').phone)]);
 ok(ph[0]==='222'&&ph[1]==='222'&&mock.rec('customers','c1').data.phone==='222','conflicting edit: the later change wins on both devices (updated_at)');
 // stale edit arriving late does not win
 await A.ctx.setOffline(true);await A.p.evaluate(()=>{db.customers.find(c=>c.id==='c1').name='اسم قديم';saveDB()});
 const stale=await A.p.evaluate(()=>{const o=icSyncState();return o});
 await B.p.evaluate(()=>{db.customers.find(c=>c.id==='c1').name='اسم أحدث';saveDB()});await sync(B.p);
 await A.ctx.setOffline(false);await sync(A.p);
 ok(mock.rec('customers','c1').data.name==='اسم أحدث'&&await A.p.evaluate(()=>db.customers.find(c=>c.id==='c1').name==='اسم أحدث'),'an older offline edit uploaded later does not overwrite a newer one');
 // ---------- ledger retry is idempotent
 mock.st.faults.push({table:'ledger',mode:'after',status:500});
 await sell(B.p,'b1',1,10);
 const r1=await sync(B.p);
 ok(r1===false&&await B.p.evaluate(()=>icSyncState().status==='error'),'lost server reply: sync marks an error and keeps the queue');
 await sync(B.p);await sync(A.p);
 ok(mock.rec('batches','b1').data.sold===16,'retried upload is not counted twice (sold = 16, not 17)');
 ok(await A.p.evaluate(()=>db.batches.find(x=>x.id==='b1').sold===16),'owner device shows sold = 16');
 // ---------- employee cannot delete an invoice, even by editing data directly
 await B.p.evaluate(no=>{db.invoices=db.invoices.filter(i=>i.no!==no);saveDB()},invA.no);
 await sync(B.p);await sync(B.p);
 const inv=mock.all('invoices').find(r=>r.data.no===invA.no);
 ok(inv&&!inv.deleted,'server refuses the employee\'s invoice deletion');
 ok(await B.p.evaluate(no=>db.invoices.some(i=>i.no===no)&&icSyncState().rejected>0,invA.no),'refused change is listed and the invoice is restored on the employee device');
 // ---------- owner deletes are soft and propagate
 await A.p.evaluate(()=>{db.customers.push({id:'c-tmp',name:'مؤقت',type:'تجزئة'});saveDB()});await sync(A.p);await sync(B.p);
 ok(await B.p.evaluate(()=>db.customers.some(c=>c.id==='c-tmp')),'new customer from owner reaches employee');
 await A.p.evaluate(()=>{db.customers=db.customers.filter(c=>c.id!=='c-tmp');saveDB()});await sync(A.p);await sync(B.p);
 ok(mock.rec('customers','c-tmp').deleted===true&&await B.p.evaluate(()=>!db.customers.some(c=>c.id==='c-tmp')),'owner deletion is a tombstone on the server and removes the row on the employee device');
 // ---------- audit with role
 const aud=[...mock.st.audit.values()];
 ok(aud.some(a=>a.role==='employee'&&/فاتورة/.test(a.action))&&aud.some(a=>a.role==='owner'),'audit log reaches the server with role owner / employee');
 // ---------- queue survives a restart while offline
 await B.ctx.setOffline(true);
 await B.p.evaluate(()=>{db.customers.find(c=>c.id==='c1').notes='بعد إعادة التشغيل';saveDB()});
 await B.p.reload();await B.p.waitForTimeout(1000);
 ok(await B.p.evaluate(()=>icSyncPendingCount()>0),'pending changes are still queued after closing and reopening the app offline');
 await B.ctx.setOffline(false);await B.p.evaluate(()=>window.dispatchEvent(new Event('online')));
 await B.p.waitForFunction(()=>icSyncPendingCount()===0&&icSyncState().status==='ok',null,{timeout:15000});
 ok(mock.rec('customers','c1').data.notes==='بعد إعادة التشغيل','…and uploaded automatically when the connection returns');
 // ================= v1.1.1 =================
 await B.p.evaluate(()=>{window.uiConfirm=async()=>true;window.uiAlert=async()=>{};window.printDoc=function(){};icRoleLogin('مالك الجهاز','9999')});
 const empId=[...mock.st.users.values()].find(u=>u.email==='emp@test.local').id;
 // 1. negative stock after two offline sales of the same stock
 await A.p.evaluate(()=>{const b=db.batches.find(x=>x.id==='b1');db.batches.push(Object.assign(JSON.parse(JSON.stringify(b)),{id:'b2',lot:'SY-2',qty:100,sold:0}));saveDB()});
 await sync(A.p);await sync(B.p);
 ok(await B.p.evaluate(()=>db.batches.some(x=>x.id==='b2')),'new batch b2 (qty 100) reaches the employee device');
 await A.ctx.setOffline(true);await B.ctx.setOffline(true);
 const n1=await sell(A.p,'b2',60,10),n2=await sell(B.p,'b2',60,10);
 ok(n1&&n2,'both devices sell 60 of b2 while offline (each sees 100 available)');
 await A.ctx.setOffline(false);await B.ctx.setOffline(false);
 await sync(A.p);await sync(B.p);await sync(A.p);
 ok(mock.rec('batches','b2').data.sold===120,'server keeps both sales: sold = 120 of 100');
 const neg=await Promise.all([A,B].map(d=>d.p.evaluate(async()=>{showTab('dashboard');await new Promise(r=>setTimeout(r,400));const c=document.getElementById('icNegStockCard');
   return {list:icNegativeStock().map(x=>x.k+':'+x.qty),card:!!c&&c.getClientRects().length>0&&/SY-2/.test(c.textContent),aud:db.auditLog.some(a=>a.action==='مخزون بالسالب'&&/SY-2/.test(a.entity))}})));
 ok(neg.every(x=>x.list.includes('batches|b2:-20')),'both devices detect batch SY-2 at −20');
 ok(neg.every(x=>x.card),'a red «مخزون بالسالب» card is shown on the dashboard of both devices');
 ok(neg.every(x=>x.aud),'the negative stock is written to the audit log');
 // ================= v1.2.0: custody counter across devices, rep secrets =================
 const rp=await A.p.evaluate(()=>{const r=icRepSave({name:'مندوب المزامنة',phone:'72',model:'A',commissionPct:7,commissionBasis:'invoiced'});showTab('distribution');icDist.setDraftRep(r.id);icVanAddLine({fid:db.batches.find(x=>x.id==='b1').fid,unit:'base',qty:20});const v=icVanSaveLoad();return {rid:r.id,vid:v&&v.id,c:db.batches.find(x=>x.id==='b1').custody,lot:v&&v.lines.map(l=>l.lot)}});
 ok(rp.vid&&rp.c>=20,'device A (owner) creates a rep and a load card: custody goes up on the batch');
 await sync(A.p);await sync(B.p);
 const sr=mock.rec('reps',rp.rid);
 ok(sr&&sr.data.name==='مندوب المزامنة'&&sr.data.commissionPct===undefined&&!!mock.sec('reps',rp.rid)&&mock.sec('reps',rp.rid).data.commissionPct===7,'rep row is shared, but the commission rate lives only in secrets');
 const eb2=await B.p.evaluate(a=>{const r=db.reps.find(x=>x.id===a);const b=db.batches.find(x=>x.id==='b1');return {rep:!!r,pct:r&&r.commissionPct,hist:r&&r.commissionHistory,cust:b.custody,rem:icBatchRemaining(b),vl:db.vanLoads.length,car:db.vanLoads.some(v=>v.carExpUSD!==undefined)}},rp.rid);
 ok(eb2.rep&&eb2.pct===undefined&&eb2.hist===undefined,'employee device sees the rep but never his commission rate or history');
 ok(eb2.vl===1&&eb2.cust>=20,'employee device receives the load card and the custody counter');
 const bl=await B.p.evaluate(async a=>{showTab('distribution');icDist.setDraftRep(a);icVanAddLine({fid:db.batches.find(x=>x.id==='b1').fid,unit:'base',qty:10});const v=icVanSaveLoad();return v&&v.id},rp.rid);
 ok(!!bl,'employee device can create a load card for the rep');
 await sync(B.p);await sync(A.p);
 const total=await A.p.evaluate(()=>db.batches.find(x=>x.id==='b1').custody);
 ok(mock.rec('batches','b1').data.custody===total&&total>=30,'custody from both devices adds up on the server (+20 from A, +10 from B) instead of overwriting');
 const eg=await B.p.evaluate(()=>{const f=icRepStatement&&icRepStatement(db.reps[0].id);return {st:f}});
 ok(eg.st===null||eg.st===undefined||(eg.st.accrued===0&&eg.st.items.every(i=>i.pct===0)),'employee device cannot compute commissions (no rates on the device: everything is 0)');
 const own=await A.p.evaluate(async()=>{const r=db.reps[0];const vs=db.vanLoads.filter(v=>v.status==='loaded');const s=await icVanSettle(vs[0].id,{ret:{0:0},cash:0});return {s:!!s,inv:db.invoices.some(i=>i.vanLoadId===vs[0].id),st:icRepStatement(r.id).accrued}});
 ok(own.s&&own.inv&&own.st>0,'owner settles the load: ordinary invoice created and 7% commission accrues');
 await sync(A.p);await sync(B.p);
 ok(await B.p.evaluate(()=>db.invoices.some(i=>i.vanLoadId)&&!db.invoices.some(i=>i.repId&&i.commissionUSD)),'the settlement invoice reaches the employee device (no commission figure on it)');
 // v1.2.0: receive then cancel a purchase order on A — the stock counter converges to the same value on the server and on B
 const po=await A.p.evaluate(a=>{const m=db.materials.find(x=>x.id===a.mid);const s0=m.stock;
  db.pos.push({id:'pox',date:today(),sid:'sp1',sn:'مورد سري',mid:m.id,mn:m.name,unit:m.unit||'kg',qty:7,usd:m.price>0?m.price:1,st:'open'});renderAll();
  document.getElementById('pl_pox').value='SYNC-L';document.getElementById('pe_pox').value='2031-01-01';rcvPO('pox');const mid=m.stock;
  const r=icPoCancel('pox',{reason:'اختبار مزامنة'});return {s0,mid,end:m.stock,ok:!!r,st:db.pos.find(x=>x.id==='pox').st}},S);
 ok(po.ok&&po.st==='cancelled'&&Math.abs(po.end-po.s0)<1e-9&&Math.abs(po.mid-po.s0-7)<1e-9,'device A: receiving +7 then cancelling returns the material stock to its start value');
 await sync(A.p);await sync(B.p);
 const pm=await B.p.evaluate(a=>db.materials.find(x=>x.id===a).stock,S.mid);
 ok(Math.abs(mock.rec('materials',S.mid).data.stock-po.s0)<1e-9&&Math.abs(pm-po.s0)<1e-9,'after sync the server and the employee device show the same stock (the cancel did not double-apply)');
 // ================= v1.3.0: invoice edit / cancel, special rep prices, pictures and pack prices travel between devices =================
 const sold0=mock.rec('batches','b1').data.sold;
 const e1=await A.p.evaluate(async()=>{showTab('invoice');icInvInit();document.getElementById('invCust').value='c1';icInvLines.length=0;icInvLines.push({batchId:'b1',unit:'base',qty:'5',price:'10',auto:false});icInvRenderLines();icInvRecalc();
  const inv=await icInvSave();return inv&&{id:inv.id,no:inv.no}});
 await sync(A.p);await sync(B.p);
 const e2=await A.p.evaluate(async id=>{icInvEditOpen(id);icInvLines[0].qty='8';icInvRenderLines();icInvRecalc();const r=await icInvSave();showTab('dashboard');const v=db.invoices.find(x=>x.id===id);return {ok:!!r,net:v.netUSD,no:v.no,rev:(v.revisions||[]).length,sold:db.batches.find(x=>x.id==='b1').sold}},e1.id);
 await sync(A.p);await sync(B.p);
 const e3=await B.p.evaluate(id=>{const v=db.invoices.find(x=>x.id===id);return v&&{net:v.netUSD,no:v.no,rev:(v.revisions||[]).length,cancelled:!!v.cancelled}},e1.id);
 ok(e2.ok&&e2.net===80&&e2.no===e1.no&&e2.rev===1&&e3&&e3.net===80&&e3.no===e1.no&&e3.rev===1,'owner edits a saved invoice (5 L → 8 L): the other device receives the SAME invoice number with the new total and its revision');
 ok(mock.rec('batches','b1').data.sold-sold0===8,'the batch counter on the server moved by +8 only (the edit reversed 5 and re-sold 8: no double count)');
 const e4=await A.p.evaluate(async id=>{await icInvCancel(id,{reason:'مزامنة'});const v=db.invoices.find(x=>x.id===id);return {c:!!v.cancelled,sold:db.batches.find(x=>x.id==='b1').sold}},e1.id);
 await sync(A.p);await sync(B.p);
 const e5=await B.p.evaluate(id=>{const v=db.invoices.find(x=>x.id===id);return {c:v&&v.cancelled&&v.cancelled.reason,sold:db.batches.find(x=>x.id==='b1').sold,rem:icBatchRemaining(db.batches.find(x=>x.id==='b1'))}},e1.id);
 ok(e4.c&&e5.c==='مزامنة','the cancelled invoice (with its reason) reaches the other device and stays listed');
 ok(mock.rec('batches','b1').data.sold===sold0&&Math.abs(e5.sold-sold0)<1e-9,'after the cancel the batch stock is exactly where it started on the server and on the other device');
 ok(await B.p.evaluate(()=>{const r=db.settings.roles;db.settings.roles=null;try{icInvList();return icCurrentRole()==='employee'&&![...document.querySelectorAll('#invList button')].some(x=>/^(تعديل|إلغاء)$/.test(x.textContent.trim()))&&document.querySelectorAll('#invList tr').length>0}finally{db.settings.roles=r;icInvList()}}),'a device running under the employee account shows no «تعديل» / «إلغاء» buttons');
 const sp=await A.p.evaluate(a=>{const f=db.formulas.find(x=>x.id===a.fid);f.img='data:image/jpeg;base64,/9j/AAAA';f.packPricing={'mat:r':{retail:11,wholesale:10,distribution:9}};f.updatedAt=new Date().toISOString();
  const r=db.reps[0];icRepSetSpecial(r.id,a.fid,{base:'7.5'});return {rid:r.id}},S);
 await sync(A.p);await sync(B.p);
 const sp2=await B.p.evaluate(a=>{const f=db.formulas.find(x=>x.id===a.fid),r=db.reps.find(x=>x.id===a.rid);return {img:f.img,pk:f.packPricing&&f.packPricing['mat:r'].wholesale,sp:r&&r.sp&&r.sp[a.fid]&&r.sp[a.fid].base,price:icDist.priceFor(r,f,'base')}},{fid:S.fid,rid:sp.rid});
 ok(sp2.img==='data:image/jpeg;base64,/9j/AAAA'&&sp2.pk===10,'product picture and container-form prices reach the employee device');
 ok(sp2.sp===7.5&&sp2.price===7.5,'the rep\'s special price reaches the employee device and is used there for the load-card suggestion');
 // 2. owner: member list, e-mails, invites
 await A.p.evaluate(()=>showTab('settings'));
 await A.p.evaluate(()=>[...document.querySelectorAll('#icSyncPanel button')].find(x=>x.textContent==='رمز دعوة لموظف').click());await A.p.waitForTimeout(300);
 await A.p.evaluate(()=>window.icRenderV110Panels());
 await A.p.waitForFunction(()=>document.querySelectorAll('#icSyMembers tr[data-user]').length===2&&!!document.getElementById('icSyInvites'),null,{timeout:5000});
 const mem=await A.p.evaluate(()=>[...document.querySelectorAll('#icSyMembers tr[data-user]')].map(r=>r.textContent));
 ok(mem.some(t=>/owner@test\.local/.test(t)&&/أنت/.test(t))&&mem.some(t=>/emp@test\.local/.test(t)&&/موظف/.test(t)),'owner sees both members with e-mail and role');
 await A.p.locator('#icSyInvites').getByRole('button',{name:'إلغاء الرمز',exact:true}).click({timeout:8000});
 await A.p.waitForFunction(()=>!document.getElementById('icSyInvites'),null,{timeout:5000});
 ok([...mock.st.invites.values()].filter(i=>!i.used).length===0,'owner revokes an unused invite code');
 const clickMember=(label)=>A.p.locator('#icSyMembers tr[data-user="'+empId+'"]').getByRole('button',{name:label,exact:true}).click({timeout:8000});
 // 3. role change → the device reloads from the server with the new visibility
 await clickMember('جعله مالكاً');await A.p.waitForTimeout(400);
 ok(mock.st.members.find(m=>m.user_id===empId).role==='owner','owner promotes the employee account');
 await sync(B.p);await sync(B.p);
 ok(await B.p.evaluate(()=>icSyncState().role==='owner'&&db.batches.find(x=>x.id==='b1').cost===250&&db.suppliers.length===1),'promoted device reloads and now has costs and owner-only data');
 await A.p.evaluate(()=>window.icRenderV110Panels());await A.p.waitForFunction(()=>document.querySelectorAll('#icSyMembers tr[data-user]').length===2,null,{timeout:5000});
 await clickMember('جعله موظفاً');await A.p.waitForTimeout(400);
 await sync(B.p);await sync(B.p);
 ok(await B.p.evaluate(()=>icSyncState().role==='employee'&&db.batches.find(x=>x.id==='b1').cost===undefined&&db.suppliers.length===0&&db.invoices.length>=4),'demoted device drops costs / owner-only data but keeps the shared data');
 ok(mock.rec('batches','b1')&&mock.sec('batches','b1').data.cost===250,'role changes never overwrite the owner\'s secrets on the server');
 // 4. local backups: restore refused while connected
 const bks=await B.p.evaluate(()=>icLocalBackups());
 const bj=bks.find(x=>x.label==='before_join');
 ok(bj&&bj.customers>=1,'the copy saved before joining is listed ('+(bj&&bj.customers)+' customers)');
 ok(await B.p.evaluate(async k=>{const n=db.customers.length;const r=await icRestoreLocalBackup(k);return r===false&&db.customers.length===n},bj.key),'restore is refused while the device is connected to the workspace');
 // 5. revoke → wipe
 await A.p.evaluate(()=>window.icRenderV110Panels());await A.p.waitForFunction(()=>document.querySelectorAll('#icSyMembers tr[data-user]').length===2,null,{timeout:5000});
 await clickMember('إلغاء الصلاحية');await A.p.waitForTimeout(400);
 ok(!mock.st.members.some(m=>m.user_id===empId),'owner revokes the employee account');
 await sync(B.p);
 const w=await B.p.evaluate(()=>({cust:db.customers.length,inv:(db.invoices||[]).length,bat:db.batches.length,sales:db.sales.length,aud:db.auditLog.map(a=>a.action),act:icSyncState().active,pend:icSyncPendingCount(),cfg:localStorage.getItem('ic_sync_cfg')}));
 ok(w.cust===0&&w.inv===0&&w.bat===0&&w.sales===0,'revoked device: workspace data wiped (customers, invoices, batches, sales)');
 ok(w.aud.length===1&&w.aud[0]==='إلغاء صلاحية هذا الجهاز','revoked device: audit trail of the workspace removed, only the revocation note remains');
 ok(!w.act&&w.pend===0&&!/refresh_token|"ws"/.test(w.cfg||''),'revoked device: sync stopped, signed out, queue cleared');
 await B.p.evaluate(()=>showTab('settings'));await B.p.waitForTimeout(300);
 ok(await B.p.evaluate(()=>!!document.getElementById('icSyRevokedNote')),'settings explain that the access was revoked');
 ok(mock.all('invoices').length>=4&&!mock.all('invoices').some(r=>r.deleted),'the wipe on the device deletes nothing on the server');
 // 6. restore the device's own pre-join data (now disconnected)
 const rs=await B.p.evaluate(async k=>{const r=await icRestoreLocalBackup(k);return {r,local:db.customers.some(c=>c.id==='local-only'),list:(await icLocalBackups()).map(x=>x.label)}},bj.key);
 ok(rs.r&&rs.local,'after disconnecting, the pre-join copy is restored (old local customer is back)');
 ok(rs.list.includes('before_restore')&&rs.list.length<=3,'a safety copy is taken before restoring; at most 3 copies kept');
 ok(await B.p.evaluate(()=>!!(db.settings.roles&&db.settings.roles.enabled)),'restoring keeps the device\'s current users / PINs');
 // ---------- no secrets / credentials in exported backup or db
 const leak=await A.p.evaluate(()=>{const s=JSON.stringify(db);return /anon-test-key|tok-|ref-/.test(s)});
 ok(!leak,'Supabase key and session tokens are not stored inside the data / backup file');
 const errs=A.p.__errs.concat(B.p.__errs);ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`sync: ${pass} passed, ${fail} failed`);await b.close();await mock.close();process.exit(fail?1:0);
})().catch(async e=>{console.error(e);process.exit(1)});
