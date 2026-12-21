// v1.2.0 item 1 — «التوزيع والموزعين»: distributors / sales reps, morning load card (custody), evening settlement.
// Custody: loading moves units from the warehouse to batch.custody (a ledger-synced counter) — NOT a sale, no revenue, no profit.
// Settlement turns the SOLD part into a normal invoice to the rep's customer account (so revenue, profit, ledger, statements, receipts all
// work as usual) and sends the returned part back to the warehouse. Employees can load and settle; cost / commission / plant profit stay owner-only.
(function(){
'use strict';
const g=id=>document.getElementById(id);
const E=s=>escapeHtml(s);
const D=v=>'<span dir="ltr">'+icDual(v)+'</span>';
const R2=x=>Math.round(x*100)/100,R6=x=>Math.round(x*1e6)/1e6;
const isOwner=()=>typeof icCurrentRole!=='function'||icCurrentRole()==='owner';
const owner=(html)=>'<span data-v110-hide>'+html+'</span>';
let draft={repId:'',lines:[]},sel={id:null,ret:{}},timer=null;

/* ---------- reps ---------- */
const reps=()=>(db.reps=db.reps||[]);
const repById=id=>reps().find(r=>r.id===id);
const activeReps=()=>reps().filter(r=>!r.inactive);
function modelLabel(r){return r.model==='B'?'ب — موزع مستقل':'أ — مندوب بسيارة المعمل'}
window.icRepSave=function(x){
  x=x||{};const name=String(x.name||'').trim();
  if(!name){message('اكتب اسم الموزع / المندوب.',false);return null}
  const model=x.model==='B'?'B':'A';
  let r=x.id?repById(x.id):null;
  if(!r&&reps().some(o=>!o.inactive&&o.name===name)){message('يوجد موزع بنفس الاسم.',false);return null}
  const pct=num(x.commissionPct);
  if(model==='A'&&!(pct>=0&&pct<=100)){message('نسبة العمولة بين 0 و 100.',false);return null}
  const disc=num(x.discountPct);
  if(model==='B'&&x.priceMode==='discount'&&!(disc>0&&disc<=90)){message('نسبة خصم الموزع بين 1 و 90.',false);return null}
  const body={name:name,phone:String(x.phone||'').trim(),model:model,
    commissionPct:model==='A'?pct:0,commissionBasis:x.commissionBasis==='collected'?'collected':'invoiced',
    priceMode:model==='B'?(x.priceMode==='discount'?'discount':'tier'):'wholesale',discountPct:model==='B'&&x.priceMode==='discount'?disc:0};
  if(r){
    const old=num(r.commissionPct);Object.assign(r,body);
    if(old!==body.commissionPct||!Array.isArray(r.commissionHistory))(r.commissionHistory=r.commissionHistory||[]).push({from:today(),pct:body.commissionPct});
  }else{
    r={id:uid(),inactive:false,cid:'',date:today()};Object.assign(r,body);r.commissionHistory=[{from:'0000-00-00',pct:body.commissionPct}];reps().push(r);
  }
  // each rep has a customer account (type «موزع») so settlements, debts, receipts and statements use the normal customer machinery
  db.customers=db.customers||[];let c=db.customers.find(k=>k.id===r.cid);
  if(!c){c={id:uid(),name:name,type:'موزع',phone:body.phone};db.customers.push(c);r.cid=c.id}else{c.name=name;c.phone=body.phone}
  try{recordAuditV19(x.id?'تعديل موزع':'إضافة موزع',name,modelLabel(r))}catch(e){dbgWarn('ignored',e)}
  saveDB();renderAll();return r;
};
window.icRepSetActive=function(id,on){const r=repById(id);if(!r)return false;r.inactive=!on;try{recordAuditV19(on?'تفعيل موزع':'إيقاف موزع',r.name,'')}catch(e){dbgWarn('ignored',e)}saveDB();paint();return true};
function priceFor(rep,f,unit){
  let v=null;
  const sp=rep&&rep.sp&&f&&rep.sp[f.id]?rep.sp[f.id][unit]:undefined;   // v1.3.0: a price fixed for THIS distributor on this product + unit wins
  if(sp!==undefined&&sp!==null&&sp!==''&&Number.isFinite(Number(sp))&&Number(sp)>=0)return Number(sp);
  if(rep.model==='B'){
    if(rep.priceMode==='discount'){const rt=icPricingCell(f,unit,'retail');v=rt===null?null:R6(rt*(1-num(rep.discountPct)/100))}
    else v=icPricingCell(f,unit,'distribution');
  }else v=icPricingCell(f,unit,'wholesale');
  return v;
}
/* ---------- product helpers ---------- */
function stockProducts(){
  const ids=new Set((db.batches||[]).filter(b=>icSellable(b)&&icBatchRemaining(b)>1e-9).map(b=>b.fid));
  return (db.formulas||[]).filter(f=>ids.has(f.id)).sort((a,b)=>String(a.name).localeCompare(String(b.name),'ar'));
}
const prodByName=n=>stockProducts().find(f=>f.name===String(n||'').trim());
function unitsOf(f){const u=[['base',icBaseLabel(f)]];try{if(icUnitsCfg(f).pscQty>0)u.push(['psc','قطعة']);if(icUnitFactor(f,'box')>0)u.push(['box','صندوق'])}catch(e){dbgWarn('ignored',e)}
  try{if(typeof icPackForms==='function')icPackForms(f).forEach(e=>u.push(['pk:'+e.key,'عبوة: '+e.name]))}catch(e){dbgWarn('ignored',e)}return u}
const isPk=u=>typeof u==='string'&&u.indexOf('pk:')===0;
const factorOf=(f,u)=>u==='base'?1:icUnitFactor(f,u);
const unitName=(f,u,l)=>{if(isPk(u)&&l&&l.packName)return 'عبوة '+l.packName;const x=f?unitsOf(f).find(k=>k[0]===u):null;return x?x[1].replace(/^عبوة: /,'عبوة '):(u==='psc'?'قطعة':u==='box'?'صندوق':isPk(u)?'عبوة':'وحدة')};
function nextNo(){
  const st=typeof icSyncState==='function'?icSyncState():{};const P=st.active&&st.prefix?String(st.prefix):'';
  const pre='VL-'+(P?P+'-':'')+today().replace(/-/g,'')+'-';let n=0;
  (db.vanLoads||[]).forEach(v=>{if(v&&typeof v.no==='string'&&v.no.indexOf(pre)===0){const x=parseInt(v.no.slice(pre.length),10);if(Number.isFinite(x)&&x>n)n=x}});
  return pre+String(n+1).padStart(3,'0');
}
const reservedBase=()=>{const m={};draft.lines.forEach(l=>{m[l.batchId]=(m[l.batchId]||0)+l.baseQty});return m};
/* containers of each form already on the draft card (so the same container is not offered twice) */
const reservedPkMap=()=>{const m=new Map();draft.lines.forEach(l=>{if(isPk(l.unit)){const k=l.batchId+'|'+l.unit.slice(3);m.set(k,(m.get(k)||0)+num(l.qty))}});return m};

/* ---------- load card (custody) ---------- */
window.icVanAddLine=function(x){
  const rep=repById(draft.repId);if(!rep){message('اختر الموزع أولاً.',false);return null}
  const f=(db.formulas||[]).find(k=>k.id===x.fid)||prodByName(x.name);if(!f){message('اختر المنتج من القائمة.',false);return null}
  const unit=x.unit||'base',qty=num(x.qty);
  if(!(qty>0)){message('أدخل كمية صحيحة.',false);return null}
  let price=x.price===''||x.price===undefined||x.price===null?priceFor(rep,f,unit):num(x.price);
  if(price===null||!Number.isFinite(price)||price<0){message('لا يوجد سعر لهذا الموزع على «'+f.name+'» — أدخل السعر يدوياً.',false);return null}
  if(isPk(unit)&&Math.abs(qty-Math.round(qty))>1e-9){message('عدد العبوات يجب أن يكون رقماً صحيحاً.',false);return null}
  let r;window.__icVanMine=reservedPkMap();try{r=icInvAllocate(f,unit,qty,false,reservedBase())}finally{window.__icVanMine=null}
  if(!r.lines.length){message('لا يوجد مخزون جاهز متاح من «'+f.name+'».',false);return null}
  const fac=factorOf(f,unit);
  r.lines.forEach(L=>{const b=db.batches.find(k=>k.id===L.batchId);const ln={kind:'product',ref:f.id,name:f.name,unit:unit,qty:num(L.qty),factor:fac,baseQty:R6(num(L.qty)*fac),batchId:b.id,lot:b.lot,basis:b.basis||f.basis||'kg',price:price};
    if(isPk(unit)){ln.packKey=unit.slice(3);const fm=icPackForms(f).find(e=>e.key===ln.packKey);ln.packName=fm?fm.name:'عبوة'}   // legacy litre-based lines carry no packKey
    draft.lines.push(ln)});
  if(r.short>0)message('⚠ المتوفر أقل من المطلوب بمقدار '+fmt(r.short,2)+' '+unitName(f,unit)+'؛ أُضيف المتاح فقط.',false);
  paintLoad();return r;
};
const loadValue=lines=>lines.reduce((a,l)=>a+num(l.qty)*num(l.price),0);
window.icVanSaveLoad=function(){
  const rep=repById(draft.repId);if(!rep){message('اختر الموزع.',false);return null}
  if(!draft.lines.length){message('أضف صنفاً واحداً على الأقل.',false);return null}
  // re-check stock (another device may have sold meanwhile)
  const need={};draft.lines.forEach(l=>{need[l.batchId]=(need[l.batchId]||0)+l.baseQty});
  for(const id in need){const b=db.batches.find(k=>k.id===id);if(!b||!icSellable(b)||need[id]>icBatchRemaining(b)+1e-9){message('المخزون تغيّر: لا تكفي التشغيلة '+(b?b.lot:'')+'. أعد بناء البطاقة.',false);return null}}
  if(typeof icPackStock==='function'){const pn=new Map();draft.lines.forEach(l=>{if(isPk(l.unit)){const k=l.batchId+'|'+l.unit.slice(3);pn.set(k,(pn.get(k)||0)+num(l.qty))}});
    for(const [k,q] of pn){const [bid,key]=k.split('|'),b=db.batches.find(x=>x.id===bid),have=b?icPackStock(b,key):0;if(q>have+1e-9){message('المخزون تغيّر: لا تكفي العبوات من هذا الشكل في التشغيلة '+(b?b.lot:'')+' (المتوفر '+fmt(have,0)+').',false);return null}}}
  const v={id:uid(),no:nextNo(),date:g('vlDate')&&g('vlDate').value||today(),repId:rep.id,repName:rep.name,model:rep.model,cid:rep.cid,status:'loaded',
    lines:draft.lines.map(l=>Object.assign({},l)),loadedUSD:R2(loadValue(draft.lines)),note:(g('vlNote')&&g('vlNote').value||'').trim().slice(0,200)};
  for(const id in need){const b=db.batches.find(k=>k.id===id);b.custody=R6((num(b.custody)||0)+need[id])}
  (db.vanLoads=db.vanLoads||[]).push(v);
  try{recordAuditV19('بطاقة تحميل (عهدة)',v.no,rep.name+' — '+v.lines.length+' سطر — '+icDual(v.loadedUSD))}catch(e){dbgWarn('ignored',e)}
  saveDB();draft={repId:rep.id,lines:[]};renderAll();
  message('✔ حُمّلت العهدة '+v.no+' على '+rep.name+' (لا تُحسب مبيعات ولا أرباحاً بعد)');return v;
};
window.icVanCancel=async function(id){
  const v=(db.vanLoads||[]).find(k=>k.id===id);if(!v||v.status!=='loaded')return false;
  if(!(await uiConfirm('إلغاء بطاقة التحميل '+v.no+' وإرجاع كل الكميات للمستودع؟',{danger:true,okText:'إلغاء البطاقة'})))return false;
  v.lines.forEach(l=>{const b=db.batches.find(k=>k.id===l.batchId);if(b)b.custody=Math.max(0,R6((num(b.custody)||0)-l.baseQty))});
  v.status='void';v.voidAt=today();
  try{recordAuditV19('إلغاء بطاقة تحميل',v.no,v.repName)}catch(e){dbgWarn('ignored',e)}
  saveDB();renderAll();return true;
};
/* ---------- settlement ---------- */
function calc(v,ret,cashUSD,carExp){
  const rep=repById(v.repId)||{},lines=v.lines.map((l,i)=>{const r=Math.min(l.qty,Math.max(0,num(ret[i])||0));return {l:l,ret:r,sold:R6(l.qty-r)}});
  const soldUSD=R2(lines.reduce((a,x)=>a+x.sold*num(x.l.price),0)),retUSD=R2(lines.reduce((a,x)=>a+x.ret*num(x.l.price),0));
  const cash=Math.min(Math.max(0,cashUSD||0),soldUSD);
  const out={lines:lines,soldUSD:soldUSD,retUSD:retUSD,cash:cash,remaining:R2(soldUSD-cash)};
  if(isOwner()){
    const pct=rep.model==='A'?pctAt(rep,v.date):0;
    out.commission=rep.model==='A'?R2(pct*(rep.commissionBasis==='collected'?cash:soldUSD)/100):0;
    let cost=0,known=true;
    lines.forEach(x=>{if(!(x.sold>0))return;const f=(db.formulas||[]).find(k=>k.id===x.l.ref),b=(db.batches||[]).find(k=>k.id===x.l.batchId);let u=null;try{u=icSaleUnitCost(f,b,x.l.unit)}catch(e){dbgWarn('ignored',e)}if(u===null||u===undefined||!Number.isFinite(u))known=false;else cost+=u*x.sold});
    out.cost=known?R2(cost):null;out.carExp=rep.model==='A'?Math.max(0,num(carExp)||0):0;
    out.plantProfit=known?R2(soldUSD-cost-out.commission-out.carExp):null;
    if(rep.model==='B'){let m=0,ok=true;lines.forEach(x=>{if(!(x.sold>0))return;const f=(db.formulas||[]).find(k=>k.id===x.l.ref);const rt=f?icPricingCell(f,x.l.unit,'retail'):null;if(rt===null)ok=false;else m+=(rt-num(x.l.price))*x.sold});out.distProfit=ok?R2(m):null}
  }
  return out;
}
function pctAt(rep,date){const h=(rep.commissionHistory||[]).slice().sort((a,b)=>String(a.from).localeCompare(String(b.from)));let p=num(rep.commissionPct);if(h.length){p=num(h[0].pct);h.forEach(e=>{if(String(e.from)<=String(date||today()))p=num(e.pct)})}return p}
window.icDistPctAt=pctAt;window.icDistCalc=calc;
window.icVanSettle=async function(id,o){
  o=o||{};const v=(db.vanLoads||[]).find(k=>k.id===id);
  if(!v||v.status!=='loaded'){message('بطاقة التحميل غير موجودة أو مُصفّاة.',false);return null}
  const rep=repById(v.repId);if(!rep){message('الموزع غير موجود.',false);return null}
  const ret=o.ret||{};
  for(let i=0;i<v.lines.length;i++){const r=num(ret[i])||0;if(r<0||r>v.lines[i].qty+1e-9){message('مرتجع غير صحيح في السطر '+(i+1)+' (أكبر من المحمّل).',false);return null}
    if(isPk(v.lines[i].unit)&&Math.abs(r-Math.round(r))>1e-9){message('مرتجع العبوات في السطر '+(i+1)+' يجب أن يكون رقماً صحيحاً.',false);return null}}
  const cur=o.cur||'USD',cashOrig=num(o.cash)||0;
  const cashUSD=cashOrig>0?icToUSD(cashOrig,cur):0;
  if(cashOrig>0&&cashUSD===null){message('عملة الدفع غير مفعّلة أو بلا سعر صرف.',false);return null}
  const c=calc(v,ret,cashUSD,o.carExp);
  if(cashUSD>c.soldUSD+0.005){message('المدفوع ($'+fmt(cashUSD,2)+') أكبر من المطلوب من الموزع ($'+fmt(c.soldUSD,2)+').',false);return null}
  // 1) custody leaves the van: everything loaded goes back "into the warehouse"; the sold part is then sold by the invoice below
  const snap=v.lines.map(l=>{const b=db.batches.find(k=>k.id===l.batchId);return {b:b,c:b?num(b.custody)||0:0}});
  const restore=()=>{snap.forEach(s=>{if(s.b)s.b.custody=s.c});v.status='loaded';['soldUSD','retUSD','cashUSD','remainingUSD','invId','invNo','settledAt','carExpUSD'].forEach(k=>delete v[k]);v.lines.forEach(l=>{delete l.retQty;delete l.soldQty})};
  v.lines.forEach(l=>{const b=db.batches.find(k=>k.id===l.batchId);if(b)b.custody=Math.max(0,R6((num(b.custody)||0)-l.baseQty))});
  v.status='settled';v.settledAt=today();v.lines.forEach((l,i)=>{l.retQty=R6(num(ret[i])||0);l.soldQty=R6(l.qty-l.retQty)});
  v.soldUSD=c.soldUSD;v.retUSD=c.retUSD;
  let inv=null;
  if(c.soldUSD>0){
    inv=await sellToRep(v,rep,c,cur,cashOrig);
    if(!inv){restore();renderAll();return null}
    v.invId=inv.id;v.invNo=inv.no;v.cashUSD=R2(num(inv.paidUSD));v.remainingUSD=R2(num(inv.remainingUSD));
  }else{v.cashUSD=0;v.remainingUSD=0}
  if(isOwner()&&rep.model==='A'&&c.carExp>0){
    v.carExpUSD=R2(c.carExp);
    (db.expensesList=db.expensesList||[]).push({id:uid(),date:today(),title:'مصروف سيارة التوزيع — '+rep.name+' ('+v.no+')',cat:'نقل وتوزيع',amt:R2(c.carExp),ref:'van:'+v.id});
  }
  try{recordAuditV19('تصفية موزع',v.no,rep.name+' — مباع '+icDual(v.soldUSD)+' · مرتجع '+icDual(v.retUSD)+' · نقداً '+icDual(v.cashUSD))}catch(e){dbgWarn('ignored',e)}
  saveDB();sel={id:null,ret:{}};renderAll();
  message('✔ صُفّيت '+v.no+' — المطلوب '+icDual(v.soldUSD)+(v.remainingUSD>0.005?' · المتبقي ذمة '+icDual(v.remainingUSD):' · مسدّد بالكامل'));
  return v;
};
// the sold part becomes an ordinary invoice to the rep's customer account (draft invoice on screen is saved and restored)
async function sellToRep(v,rep,c,cur,cashOrig){
  const f0=id=>g(id);if(!f0('invCust')){message('شاشة الفواتير غير متاحة.',false);return null}
  const keep={lines:icInvLines.map(l=>Object.assign({},l)),vals:{}};
  ['invCust','invDate','invPayMode','invPaid','invPaidCur','invDisc','invDiscType','invShip','invNote','invRep'].forEach(i=>{if(f0(i))keep.vals[i]=f0(i).value});
  const bonus=f0('invBonusOn'),bonusWas=bonus?bonus.checked:null;
  try{
    if(bonus)bonus.checked=false;
    const merged=new Map();
    c.lines.forEach(x=>{if(!(x.sold>0))return;const k=x.l.batchId+'|'+x.l.unit+'|'+x.l.price;const e=merged.get(k)||{batchId:x.l.batchId,unit:x.l.unit,qty:0,price:x.l.price};e.qty=R6(e.qty+x.sold);merged.set(k,e)});
    icInvLines=Array.from(merged.values()).map(e=>({batchId:e.batchId,unit:e.unit,qty:String(e.qty),price:String(e.price),auto:false}));
    if(![...f0('invCust').options].some(o=>o.value===rep.cid)){const op=document.createElement('option');op.value=rep.cid;op.textContent=rep.name;f0('invCust').appendChild(op)}
    f0('invCust').value=rep.cid;
    if(f0('invDate'))f0('invDate').value=today();
    const full=c.cash>=c.soldUSD-0.005;
    f0('invPayMode').value=full?'cash':'credit';
    if(f0('invPaidCur')){const want=icPayCurrencies().map(o=>o[0]);f0('invPaidCur').innerHTML=want.map(k=>'<option value="'+k+'">'+k+'</option>').join('');f0('invPaidCur').value=cashOrig>0&&want.includes(cur)?cur:'USD'}
    f0('invPaid').value=cashOrig>0?String(cashOrig):'0';
    f0('invDisc').value='0';if(f0('invDiscType'))f0('invDiscType').value='usd';f0('invShip').value='0';if(f0('invNote'))f0('invNote').value='تصفية '+v.no;
    icInvRecalc();
    if(f0('invRep'))f0('invRep').value='';
    window.__icDistBusy=true;let inv;try{inv=await icInvSave({})}finally{window.__icDistBusy=false}
    if(inv){inv.vanLoadId=v.id;inv.vanNo=v.no;inv.repId=rep.id;inv.note=inv.note||('تصفية '+v.no)}
    return inv;
  }finally{
    icInvLines=keep.lines;for(const i in keep.vals)if(f0(i))f0(i).value=keep.vals[i];
    if(bonus&&bonusWas!==null)bonus.checked=bonusWas;
    try{icInvRenderLines();icInvRecalc();if(typeof icInvPickRender==='function')icInvPickRender()}catch(e){dbgWarn('ignored',e)}
  }
}
/* ---------- print ---------- */
function sheet(v,settled){
  const th='style="border:1px solid #000;padding:5px;background:#e8e8e8;font-weight:900"',td='style="border:1px solid #000;padding:5px"';
  const rows=v.lines.map((l,i)=>{const f=(db.formulas||[]).find(k=>k.id===l.ref);return '<tr><td '+td+'>'+(i+1)+'</td><td '+td+'>'+E(l.name)+'</td><td '+td+' dir="ltr">'+E(l.lot||'—')+'</td><td '+td+'>'+fmt(l.qty,2)+' '+E(unitName(f,l.unit,l))+'</td>'
    +(settled?'<td '+td+'>'+fmt(l.retQty||0,2)+'</td><td '+td+'>'+fmt(l.soldQty!==undefined?l.soldQty:l.qty,2)+'</td>':'')+'<td '+td+' dir="ltr">$'+fmt(l.price,2)+'</td><td '+td+' dir="ltr">$'+fmt(num(settled&&l.soldQty!==undefined?l.soldQty:l.qty)*num(l.price),2)+'</td></tr>'}).join('');
  const head='<th '+th+'>#</th><th '+th+'>الصنف</th><th '+th+'>التشغيلة</th><th '+th+'>'+(settled?'المحمّل':'الكمية')+'</th>'+(settled?'<th '+th+'>المرتجع</th><th '+th+'>المباع</th>':'')+'<th '+th+'>السعر</th><th '+th+'>القيمة</th>';
  const tot=settled?'<p style="margin-top:10px">المباع: <b>'+icDual(v.soldUSD)+'</b> · المرتجع: <b>'+icDual(v.retUSD)+'</b> · المدفوع نقداً: <b>'+icDual(v.cashUSD)+'</b> · المتبقي ذمة: <b>'+icDual(v.remainingUSD)+'</b></p>':'<p style="margin-top:10px">إجمالي قيمة العهدة: <b>'+icDual(v.loadedUSD)+'</b></p>';
  return '<div dir="rtl" style="font-family:Tahoma,Arial;color:#000;font-size:12.5px">'+icBrandHead(false)+'<h2 style="text-align:center;margin:6px 0">'+(settled?'ورقة تصفية موزع':'ورقة استلام عهدة (بطاقة تحميل)')+'</h2>'
   +'<table style="width:100%;margin:8px 0"><tr><td>الرقم: <b>'+E(v.no)+'</b></td><td>التاريخ: <b>'+E(settled&&v.settledAt?v.settledAt:v.date)+'</b></td></tr><tr><td>الموزع / المندوب: <b>'+E(v.repName)+'</b></td><td>'+(settled&&v.invNo?'الفاتورة: <b>'+E(v.invNo)+'</b>':'')+'</td></tr></table>'
   +'<table style="width:100%;border-collapse:collapse"><thead><tr>'+head+'</tr></thead><tbody>'+rows+'</tbody></table>'+tot
   +(v.note?'<p>ملاحظة: '+E(v.note)+'</p>':'')+'<table style="width:100%;margin-top:34px"><tr><td>المُسلِّم: ______________</td><td>المستلم (الموزع): ______________</td></tr></table></div>';
}
window.icVanPrint=function(id){const v=(db.vanLoads||[]).find(k=>k.id===id);if(!v){message('البطاقة غير موجودة.',false);return}icApplyPrintPage('a4');g('printArea').innerHTML=sheet(v,v.status==='settled');window.print()};
/* ---------- UI ---------- */
function shell(){
  const sec=g('distribution');if(!sec||g('dsLoad'))return;
  sec.innerHTML=
   '<div class="panel" id="dsHelp"><h2>🚐 التوزيع والموزعين</h2><p class="hint"><b>نموذج أ:</b> مندوب بسيارة المعمل يبيع بسعر الجملة الرسمي وله عمولة. <b>نموذج ب:</b> موزع مستقل بسيارته يأخذ البضاعة بسعر الموزع. '
   +'<b>بطاقة التحميل</b> تنقل الكمية من المستودع إلى «عهدة» دون احتسابها مبيعات أو ربحاً. <b>التصفية المسائية</b>: تُدخل المرتجع فقط فيُحسب المباع والمطلوب، ويعود المرتجع للمستودع.</p></div>'
   +'<div class="panel" id="dsLoad"><h2>1) بطاقة تحميل صباحية</h2><div class="grid"><div class="field"><label for="vlRep">الموزع / المندوب</label><select id="vlRep"></select></div>'
   +'<div class="field"><label for="vlDate">التاريخ</label><input id="vlDate" type="date"></div><div class="field"><label for="vlNote">ملاحظة</label><input id="vlNote" placeholder="خط السير أو أي ملاحظة"></div></div>'
   +'<div class="row" style="margin-top:10px;align-items:end;gap:8px;flex-wrap:wrap"><div class="field" style="flex:2;min-width:200px"><label for="vlProd">المنتج (من المخزون الجاهز)</label><input id="vlProd" list="vlProdList" autocomplete="off" placeholder="ابدأ بكتابة اسم المنتج"><datalist id="vlProdList"></datalist></div>'
   +'<div class="field"><label for="vlUnit">الحجم / الوحدة</label><select id="vlUnit"></select></div><div class="field"><label for="vlQty">الكمية</label><input id="vlQty" type="number" min="0" step="any" value="1" style="width:90px"></div>'
   +'<div class="field"><label for="vlPrice">السعر $</label><input id="vlPrice" type="number" min="0" step="any" style="width:100px"></div><button class="primary" id="vlAdd" type="button">+ إضافة</button></div>'
   +'<p class="hint" id="vlAvail"></p><div class="table-wrap"><table><thead><tr><th>الصنف</th><th>التشغيلة</th><th>الكمية</th><th>السعر</th><th>القيمة</th><th></th></tr></thead><tbody id="vlLines"></tbody></table></div>'
   +'<div id="vlTotal" class="result" style="margin-top:8px"></div><div class="row" style="margin-top:10px"><button class="primary" id="vlSave" type="button">حفظ وتحميل العهدة</button></div></div>'
   +'<div class="panel" id="dsOpen"><h2>العُهد المفتوحة (في عهدة الموزعين)</h2><div class="table-wrap"><table><thead><tr><th>الرقم</th><th>التاريخ</th><th>الموزع</th><th>المحتويات</th><th>القيمة</th><th></th></tr></thead><tbody id="dsOpenBody"></tbody></table></div></div>'
   +'<div class="panel" id="dsSettle"><h2>2) التصفية المسائية</h2><div class="field" style="max-width:420px"><label for="stSel">اختر بطاقة التحميل</label><select id="stSel"></select></div><div id="stBox"></div></div>'
   +'<div class="panel" id="dsReps"><h2>الموزعون والمندوبون</h2><div id="repForm"></div><div class="table-wrap"><table><thead><tr><th>الاسم</th><th>النموذج</th><th>التسعير</th><th data-v110-hide>العمولة</th><th></th></tr></thead><tbody id="repBody"></tbody></table></div></div>'
   +'<div class="panel" id="dsDone"><h2>آخر التصفيات</h2><div class="table-wrap"><table><thead><tr><th>الرقم</th><th>التصفية</th><th>الموزع</th><th>المباع</th><th>المرتجع</th><th>نقداً</th><th>المتبقي ذمة</th><th></th></tr></thead><tbody id="dsDoneBody"></tbody></table></div></div>';
  g('vlDate').value=today();
  g('vlRep').addEventListener('change',()=>{draft.repId=g('vlRep').value;draft.lines.length&&0;suggest()});
  g('vlProd').addEventListener('input',suggest);g('vlProd').addEventListener('change',suggest);g('vlUnit').addEventListener('change',suggest);
  g('vlAdd').addEventListener('click',()=>{const f=prodByName(g('vlProd').value);if(!f){message('اختر المنتج من القائمة.',false);return}
    if(window.icVanAddLine({fid:f.id,unit:g('vlUnit').value,qty:g('vlQty').value,price:g('vlPrice').value})){g('vlProd').value='';g('vlPrice').value='';g('vlQty').value='1';g('vlAvail').textContent='';g('vlProd').focus()}});
  g('vlSave').addEventListener('click',()=>window.icVanSaveLoad());
  g('vlLines').addEventListener('click',e=>{const b=e.target.closest('[data-rm]');if(b){draft.lines.splice(Number(b.dataset.rm),1);paintLoad()}});
  g('dsOpenBody').addEventListener('click',onOpen);g('dsDoneBody').addEventListener('click',onOpen);
  g('stSel').addEventListener('change',()=>{sel={id:g('stSel').value||null,ret:{}};paintSettle()});
  g('stBox').addEventListener('input',e=>{if(e.target.matches('[data-ret]'))sel.ret[e.target.dataset.ret]=e.target.value;if(e.target.closest('#stBox'))previewSettle()});
  g('stBox').addEventListener('click',e=>{if(e.target.id==='stGo')doSettle()});
  g('repBody').addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b)return;const r=repById(b.dataset.r);if(b.dataset.a==='edit')repEdit(r);else if(b.dataset.a==='toggle')window.icRepSetActive(r.id,!!r.inactive)});
  repForm();
}
function suggest(){
  const rep=repById(g('vlRep').value),f=prodByName(g('vlProd').value);if(!f){g('vlAvail').textContent='';return}
  const us=g('vlUnit'),keep=us.value;const fms=(()=>{try{return icPackForms(f)}catch(e){return []}})();us.innerHTML=unitsOf(f).map(u=>{const fm=isPk(u[0])?fms.find(e=>'pk:'+e.key===u[0]):null;return '<option value="'+u[0]+'">'+E(u[1]+(fm?' (متوفر '+fmt(fm.stock,0)+')':''))+'</option>'}).join('');if([...us.options].some(o=>o.value===keep))us.value=keep;
  const p=rep?priceFor(rep,f,us.value):null;g('vlPrice').value=p===null?'':String(p);
  const av=db.batches.filter(b=>b.fid===f.id&&icSellable(b)).reduce((a,b)=>a+icBatchRemaining(b),0)-Object.keys(reservedBase()).reduce((a,id)=>{const b=db.batches.find(k=>k.id===id);return a+(b&&b.fid===f.id?reservedBase()[id]:0)},0);
  const fac=factorOf(f,us.value)||1;g('vlAvail').textContent='المتاح في المستودع: '+fmt(av,2)+' '+icBaseLabel(f)+(fac!==1?' ≈ '+fmt(Math.floor(av/fac+1e-9),0)+' '+unitName(f,us.value):'');
}
function fillSelects(){
  const rs=g('vlRep');if(!rs)return;const keep=draft.repId||rs.value;
  rs.innerHTML='<option value="">— اختر —</option>'+activeReps().map(r=>'<option value="'+E(r.id)+'">'+E(r.name)+' ('+(r.model==='B'?'ب':'أ')+')</option>').join('');
  if(activeReps().some(r=>r.id===keep)){rs.value=keep;draft.repId=keep}else draft.repId='';
  g('vlProdList').innerHTML=stockProducts().map(f=>'<option value="'+E(f.name)+'"></option>').join('');
}
function paintLoad(){
  const tb=g('vlLines');if(!tb)return;
  tb.innerHTML=draft.lines.length?draft.lines.map((l,i)=>{const f=(db.formulas||[]).find(k=>k.id===l.ref);return '<tr><td><b>'+E(l.name)+'</b></td><td dir="ltr">'+E(l.lot)+'</td><td>'+fmt(l.qty,2)+' '+E(unitName(f,l.unit,l))+'</td><td>$'+fmt(l.price,2)+'</td><td>'+D(R2(l.qty*l.price))+'</td><td><button class="soft small" data-rm="'+i+'" type="button">✕</button></td></tr>'}).join(''):'<tr><td colspan="6" class="empty">أضف أصنافاً من المخزون الجاهز.</td></tr>';
  g('vlTotal').innerHTML='قيمة العهدة (بسعر الموزع): <b>'+D(R2(loadValue(draft.lines)))+'</b> <small class="hint">— تُسجَّل عهدة وليست مبيعات</small>';
}
const summary=v=>v.lines.map(l=>E(l.name)+' × '+fmt(l.qty,2)+' '+E(unitName((db.formulas||[]).find(k=>k.id===l.ref),l.unit,l))).join('، ');
function paintOpen(){
  const open=(db.vanLoads||[]).filter(v=>v.status==='loaded').slice().reverse();
  g('dsOpenBody').innerHTML=open.length?open.map(v=>'<tr><td><b>'+E(v.no)+'</b></td><td>'+E(v.date)+'</td><td>'+E(v.repName)+'</td><td>'+summary(v)+'</td><td>'+D(v.loadedUSD)+'</td><td>'
    +'<button class="soft small" data-a="print" data-v="'+E(v.id)+'" type="button">🖨 ورقة استلام</button> <button class="primary small" data-a="settle" data-v="'+E(v.id)+'" type="button">تصفية</button> <button class="soft small" data-a="cancel" data-v="'+E(v.id)+'" type="button">إلغاء</button></td></tr>').join('')
    :'<tr><td colspan="6" class="empty">لا توجد عُهد مفتوحة.</td></tr>';
  const done=(db.vanLoads||[]).filter(v=>v.status==='settled').slice().reverse().slice(0,20);
  g('dsDoneBody').innerHTML=done.length?done.map(v=>'<tr><td><b>'+E(v.no)+'</b></td><td>'+E(v.settledAt||'')+'</td><td>'+E(v.repName)+'</td><td>'+D(v.soldUSD)+'</td><td>'+D(v.retUSD)+'</td><td>'+D(v.cashUSD)+'</td><td>'+D(v.remainingUSD)+'</td><td><button class="soft small" data-a="printdone" data-v="'+E(v.id)+'" type="button">🖨 ورقة التصفية</button></td></tr>').join('')
    :'<tr><td colspan="8" class="empty">لا توجد تصفيات بعد.</td></tr>';
  const ss=g('stSel'),keep=sel.id;
  ss.innerHTML='<option value="">— اختر بطاقة —</option>'+open.map(v=>'<option value="'+E(v.id)+'">'+E(v.no)+' — '+E(v.repName)+' — '+E(v.date)+'</option>').join('');
  if(open.some(v=>v.id===keep))ss.value=keep;else sel={id:null,ret:{}};
}
function onOpen(e){const b=e.target.closest('[data-a]');if(!b)return;const id=b.dataset.v;
  if(b.dataset.a==='print'||b.dataset.a==='printdone')window.icVanPrint(id);
  else if(b.dataset.a==='cancel')window.icVanCancel(id);
  else if(b.dataset.a==='settle'){sel={id:id,ret:{}};g('stSel').value=id;paintSettle();g('dsSettle').scrollIntoView({block:'start'})}}
function paintSettle(){
  const box=g('stBox');if(!box)return;const v=(db.vanLoads||[]).find(k=>k.id===sel.id&&k.status==='loaded');
  if(!v){box.innerHTML='<p class="hint">اختر بطاقة تحميل مفتوحة لتصفيتها.</p>';return}
  const rep=repById(v.repId)||{};
  const rows=v.lines.map((l,i)=>{const f=(db.formulas||[]).find(k=>k.id===l.ref);return '<tr><td><b>'+E(l.name)+'</b></td><td dir="ltr">'+E(l.lot)+'</td><td>'+fmt(l.qty,2)+' '+E(unitName(f,l.unit,l))+'</td><td><input type="number" min="0" max="'+l.qty+'" step="any" value="'+E(sel.ret[i]===undefined?'':sel.ret[i])+'" data-ret="'+i+'" placeholder="0" style="width:90px"></td><td id="stSold'+i+'"></td><td>$'+fmt(l.price,2)+'</td></tr>'}).join('');
  box.innerHTML='<div class="table-wrap"><table><thead><tr><th>الصنف</th><th>التشغيلة</th><th>المحمّل</th><th>المرتجع (أدخله فقط)</th><th>المباع (تلقائي)</th><th>السعر</th></tr></thead><tbody>'+rows+'</tbody></table></div>'
   +'<div class="grid" style="margin-top:10px"><div class="field"><label for="stCash">المدفوع نقداً الآن</label><div class="row"><input id="stCash" type="number" min="0" step="any" value="0"><select id="stCur" style="width:120px">'+icPayCurrencies().map(o=>'<option value="'+o[0]+'">'+E(o[1])+'</option>').join('')+'</select></div></div>'
   +(rep.model==='A'?'<div class="field" data-v110-hide><label for="stCar">مصروف السيارة اليوم $ (اختياري — بنزين / صيانة)</label><input id="stCar" type="number" min="0" step="any" value="0"></div>':'')+'</div>'
   +'<div id="stPrev" class="result" style="margin-top:8px"></div><div class="row" style="margin-top:10px"><button class="primary" id="stGo" type="button">تأكيد التصفية</button></div>';
  previewSettle();
}
function previewSettle(){
  const v=(db.vanLoads||[]).find(k=>k.id===sel.id&&k.status==='loaded');if(!v||!g('stPrev'))return;
  const rep=repById(v.repId)||{};
  const cur=g('stCur')?g('stCur').value:'USD',cashUSD=icToUSD(g('stCash')?g('stCash').value:0,cur)||0;
  const c=calc(v,sel.ret,cashUSD,g('stCar')?g('stCar').value:0);
  c.lines.forEach((x,i)=>{const e=g('stSold'+i);if(e)e.textContent=fmt(x.sold,2)});
  let h='المباع: <b>'+D(c.soldUSD)+'</b> · المرتجع (يعود للمستودع): <b>'+D(c.retUSD)+'</b><br>المطلوب من الموزع: <b>'+D(c.soldUSD)+'</b> · المدفوع نقداً: <b>'+D(c.cash)+'</b> · المتبقي ذمة: <b>'+D(c.remaining)+'</b>';
  if(isOwner()){
    h+='<div data-v110-hide style="margin-top:6px;border-top:1px dashed #94a3b8;padding-top:6px">'
     +(rep.model==='A'?'عمولة المندوب ('+fmt(pctAt(rep,v.date),2)+'% على '+(rep.commissionBasis==='collected'?'المُحصَّل':'الفواتير')+'): <b>'+D(c.commission)+'</b> · ':'ربح الموزع (فرق السعر عن سعر الدكان): <b>'+(c.distProfit===null||c.distProfit===undefined?'—':D(c.distProfit))+'</b> · ')
     +'صافي ربح المعمل: <b>'+(c.plantProfit===null?'— (تكلفة غير معروفة)':D(c.plantProfit))+'</b></div>';
  }
  g('stPrev').innerHTML=h;
}
async function doSettle(){
  const v=(db.vanLoads||[]).find(k=>k.id===sel.id);if(!v)return;
  const btn=g('stGo');if(btn)btn.disabled=true;
  try{await window.icVanSettle(v.id,{ret:sel.ret,cash:g('stCash').value,cur:g('stCur').value,carExp:g('stCar')?g('stCar').value:0})}finally{if(btn)btn.disabled=false}
}
/* ---------- reps UI ---------- */
function repForm(edit){
  const box=g('repForm');if(!box)return;
  if(!isOwner()){box.innerHTML='<p class="hint">إضافة الموزعين وتعديل نسبهم للمالك فقط.</p>';return}
  const r=edit||{model:'A',commissionBasis:'invoiced',priceMode:'tier'};
  box.innerHTML='<div class="grid"><div class="field"><label for="rpName">الاسم</label><input id="rpName" value="'+E(r.name||'')+'"></div><div class="field"><label for="rpPhone">الهاتف</label><input id="rpPhone" dir="ltr" value="'+E(r.phone||'')+'"></div>'
   +'<div class="field"><label for="rpModel">النموذج</label><select id="rpModel"><option value="A"'+(r.model!=='B'?' selected':'')+'>أ — مندوب بسيارة المعمل (سعر الجملة + عمولة)</option><option value="B"'+(r.model==='B'?' selected':'')+'>ب — موزع مستقل بسيارته (سعر الموزع)</option></select></div>'
   +'<div class="field" id="rpA"><label for="rpPct">نسبة العمولة %</label><div class="row"><input id="rpPct" type="number" min="0" max="100" step="any" value="'+E(r.commissionPct||0)+'" style="width:90px"><select id="rpBasis"><option value="invoiced"'+(r.commissionBasis!=='collected'?' selected':'')+'>على الفواتير (المباع)</option><option value="collected"'+(r.commissionBasis==='collected'?' selected':'')+'>على المبيعات المُحصَّلة</option></select></div></div>'
   +'<div class="field" id="rpB"><label for="rpMode">تسعير الموزع</label><div class="row"><select id="rpMode"><option value="tier"'+(r.priceMode!=='discount'?' selected':'')+'>سعر «الموزع» من قائمة الأسعار</option><option value="discount"'+(r.priceMode==='discount'?' selected':'')+'>خصم % عن سعر الدكان</option></select><input id="rpDisc" type="number" min="0" max="90" step="any" value="'+E(r.discountPct||0)+'" style="width:80px" title="نسبة الخصم %"></div></div></div>'
   +'<div class="row" style="margin-top:8px"><button class="primary" id="rpSave" type="button">'+(edit?'حفظ التعديل':'+ إضافة موزع')+'</button>'+(edit?'<button class="soft" id="rpCancel" type="button">إلغاء</button>':'')+'</div>';
  const tog=()=>{const b=g('rpModel').value==='B';g('rpA').style.display=b?'none':'';g('rpB').style.display=b?'':'none'};
  g('rpModel').addEventListener('change',tog);tog();
  g('rpSave').addEventListener('click',()=>{const x=window.icRepSave({id:edit&&edit.id,name:g('rpName').value,phone:g('rpPhone').value,model:g('rpModel').value,commissionPct:g('rpPct').value,commissionBasis:g('rpBasis').value,priceMode:g('rpMode').value,discountPct:g('rpDisc').value});if(x)repForm()});
  if(edit)g('rpCancel').addEventListener('click',()=>repForm());
}
function repEdit(r){if(r){repForm(r);g('repForm').scrollIntoView({block:'center'})}}
function paintReps(){
  const tb=g('repBody');if(!tb)return;
  tb.innerHTML=reps().length?reps().map(r=>'<tr'+(r.inactive?' style="opacity:.55"':'')+'><td><b>'+E(r.name)+'</b><br><small>'+E(r.phone||'')+'</small></td><td>'+E(modelLabel(r))+'</td><td>'+(r.model==='B'?(r.priceMode==='discount'?'خصم '+fmt(r.discountPct,1)+'% عن سعر الدكان':'سعر الموزع'):'سعر الجملة الرسمي')+'</td>'
    +'<td data-v110-hide>'+(r.model==='A'?fmt(num(r.commissionPct),2)+'% '+(r.commissionBasis==='collected'?'على المُحصَّل':'على الفواتير'):'—')+'</td>'
    +'<td>'+(isOwner()?'<button class="soft small" data-a="edit" data-r="'+E(r.id)+'" type="button">تعديل</button> <button class="soft small" data-a="toggle" data-r="'+E(r.id)+'" type="button">'+(r.inactive?'تفعيل':'إيقاف')+'</button>':'')+'</td></tr>').join('')
    :'<tr><td colspan="5" class="empty">لا يوجد موزعون بعد'+(isOwner()?' — أضف أول موزع من الأعلى.':'.')+'</td></tr>';
}
function paint(){if(!g('dsLoad'))return;fillSelects();paintLoad();paintOpen();paintSettle();paintReps();if(typeof window.icDistExtra==='function')window.icDistExtra()}
/* ---------- legacy van tab: read only ---------- */
function legacy(){
  const form=g('vanRoute');if(!form)return;const panel=form.closest('.panel');if(!panel||panel.dataset.v120)return;panel.dataset.v120='1';
  const h=panel.querySelector('h2');if(h)h.textContent='🚚 سجل رحلات الفان القديمة (للقراءة فقط)';
  const hint=panel.querySelector('.hint');if(hint)hint.textContent='هذا السجل لتسويات الفان اليدوية القديمة وهو للقراءة فقط. للتحميل والتصفية الجديدة بربطها بالمخزون استخدم «المبيعات ← التوزيع والموزعين».';
  panel.querySelectorAll('.grid,.row').forEach(e=>{if(!e.closest('.table-wrap'))e.style.display='none'});
}
window.addVanDispatch=function(){message('سجل الفان القديم للقراءة فقط — استخدم «التوزيع والموزعين».',false)};
function init(){shell();paint()}
const st=window.showTab;
if(typeof st==='function')window.showTab=function(id){const r=st.apply(this,arguments);if(id==='distribution')init();if(id==='vansales')legacy();return r};
const ra=window.renderAll;
if(typeof ra==='function')window.renderAll=function(){const r=ra.apply(this,arguments);if(g('dsLoad'))paint();return r};
window.icGuardOwnerFns(['icRepSave','icRepSetActive']);
['icVanPrint','icVanCancel'].forEach(n=>{try{IC_ACTS.add(n)}catch(e){dbgWarn('ignored',e)}});
legacy();
window.icDist={reps:reps,repById:repById,priceFor:priceFor,state:()=>({draft:draft,sel:sel}),setDraftRep:id=>{draft.repId=id;if(g('vlRep'))g('vlRep').value=id},render:init,paint:paint,sheet:sheet};
})();
