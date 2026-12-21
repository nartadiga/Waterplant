// v1.2.0 item 1 (b) — sales-rep commission on ordinary invoices + commission statement and payouts (owner only).
// Rates and statements never reach an employee device (reps.commissionPct/History are secret fields; the panel is owner-only).
(function(){
'use strict';
const g=id=>document.getElementById(id);
const E=s=>escapeHtml(s);
const D=v=>'<span dir="ltr">'+icDual(v)+'</span>';
const R2=x=>Math.round(x*100)/100;
const isOwner=()=>typeof icCurrentRole!=='function'||icCurrentRole()==='owner';
const repById=id=>(db.reps||[]).find(r=>r.id===id);
/* ---------- statement ---------- */
function statement(rep){
  const items=[],collected=rep.commissionBasis==='collected';
  if(rep.model==='A'){
    (db.vanLoads||[]).filter(v=>v.repId===rep.id&&v.status==='settled').forEach(v=>items.push({date:v.settledAt||v.date,desc:(collected?'تحصيل تصفية ':'تصفية (مباع) ')+v.no,base:num(collected?v.cashUSD:v.soldUSD)}));
    if(collected)(db.customerReceipts||[]).filter(r=>r.cid&&r.cid===rep.cid).forEach(r=>items.push({date:r.date,desc:'سند قبض '+(r.voucherNo||''),base:num(r.amountUSD)}));
    (db.invoices||[]).filter(i=>i.repId===rep.id&&!i.vanLoadId&&!i.cancelled).forEach(i=>{
      let base;
      if(collected){const ids=new Set((i.lines||[]).map(l=>l.saleId));base=(db.sales||[]).filter(s=>ids.has(s.id)).reduce((a,s)=>a+(s.paid!==undefined?num(s.paid):num(s.rev)),0)}
      else base=Math.max(0,num(i.netUSD)-(i.returns||[]).reduce((a,r)=>a+num(r.amountUSD),0));
      items.push({date:i.date,desc:'فاتورة '+i.no+' ('+(i.cn||'')+')',base:base});
    });
  }
  items.forEach(it=>{it.pct=icDistPctAt(rep,it.date);it.amt=R2(it.base*it.pct/100)});
  items.sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  const accrued=R2(items.reduce((a,i)=>a+i.amt,0));
  const pays=(db.repPayouts||[]).filter(p=>p.repId===rep.id&&!p.void);
  const paid=R2(pays.reduce((a,p)=>a+num(p.amountUSD),0));
  return {rep:rep,items:items,accrued:accrued,paid:paid,balance:R2(accrued-paid),payouts:pays};
}
window.icRepStatement=function(repId){if(!isOwner())return null;const r=repById(repId);return r?statement(r):null};
window.icRepPayout=function(repId,o){
  o=o||{};const rep=repById(repId);if(!rep){message('اختر المندوب.',false);return null}
  const cur=o.cur||'USD',usd=icToUSD(o.amount,cur);
  if(usd===null){message('أدخل مبلغاً صحيحاً وبعملة لها سعر صرف.',false);return null}
  const st=statement(rep);
  const rec={id:uid(),date:o.date||today(),repId:rep.id,repName:rep.name,amountOrig:num(o.amount),cur:cur,amountUSD:R2(usd),note:String(o.note||'').trim().slice(0,200),void:false,expId:uid()};
  (db.repPayouts=db.repPayouts||[]).push(rec);
  (db.expensesList=db.expensesList||[]).push({id:rec.expId,date:rec.date,title:'عمولة مندوب — '+rep.name+(rec.note?' ('+rec.note+')':''),cat:'عمولات المندوبين',amt:rec.amountUSD,ref:'repPayout:'+rec.id});
  try{recordAuditV19('صرف عمولة مندوب',rep.name,icDual(rec.amountUSD)+(rec.amountUSD>st.balance+0.005?' (أكبر من المستحق)':''))}catch(e){dbgWarn('ignored',e)}
  saveDB();renderAll();message('✔ صُرفت عمولة '+rep.name+': '+icDual(rec.amountUSD)+' وسُجّلت كمصروف');return rec;
};
window.icRepPayoutVoid=async function(id){
  const p=(db.repPayouts||[]).find(x=>x.id===id);if(!p||p.void)return false;
  if(!(await uiConfirm('إلغاء صرف العمولة هذا؟ يُحذف مصروفه من دفتر المصاريف ويبقى مشطوباً هنا.',{danger:true,okText:'إلغاء الصرف'})))return false;
  p.void=true;db.expensesList=(db.expensesList||[]).filter(x=>x.id!==p.expId);
  try{recordAuditV19('إلغاء صرف عمولة',p.repName,icDual(p.amountUSD))}catch(e){dbgWarn('ignored',e)}
  saveDB();renderAll();return true;
};
window.icGuardOwnerFns(['icRepPayout','icRepPayoutVoid']);
/* ---------- panel (distribution tab, owner only) ---------- */
let cur='';
function panel(){
  const sec=g('distribution');if(!sec||!g('dsLoad'))return;
  let p=g('dsComm');
  if(!isOwner()){if(p)p.remove();return}
  if(!p){
    p=document.createElement('div');p.className='panel';p.id='dsComm';p.setAttribute('data-v110-hide','');sec.appendChild(p);
    p.innerHTML='<h2>كشف عمولات المندوبين</h2><p class="hint">تتجمع تلقائياً من تصفيات الفان ومن الفواتير المربوطة بمندوب (حقل «مندوب المبيعات» في الفاتورة). صرف العمولة يُسجَّل كمصروف تشغيل.</p>'
      +'<div class="field" style="max-width:360px"><label for="cmRep">المندوب</label><select id="cmRep"></select></div><div id="cmBox"></div>';
    g('cmRep').addEventListener('change',()=>{cur=g('cmRep').value;box()});
    p.addEventListener('click',e=>{if(e.target.id==='cmPay'){window.icRepPayout(cur,{amount:g('cmAmt').value,cur:g('cmCur').value,note:g('cmNote').value})}
      const v=e.target.closest('[data-void]');if(v)window.icRepPayoutVoid(v.dataset.void)});
  }
  const sel=g('cmRep'),list=(db.reps||[]).filter(r=>r.model==='A');
  sel.innerHTML='<option value="">— اختر —</option>'+list.map(r=>'<option value="'+E(r.id)+'">'+E(r.name)+'</option>').join('');
  if(list.some(r=>r.id===cur))sel.value=cur;else cur='';
  box();
}
function box(){
  const b=g('cmBox');if(!b)return;const rep=repById(cur);
  if(!rep){b.innerHTML='<p class="hint">اختر مندوباً (نموذج أ) لعرض كشفه. الموزع المستقل (نموذج ب) لا عمولة له.</p>';return}
  const s=statement(rep);
  b.innerHTML='<p>النسبة الحالية: <b>'+fmt(num(rep.commissionPct),2)+'%</b> على '+(rep.commissionBasis==='collected'?'المبيعات المُحصَّلة':'الفواتير (المباع)')+'</p>'
   +'<div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>البيان</th><th>الأساس</th><th>النسبة</th><th>العمولة</th></tr></thead><tbody>'
   +(s.items.length?s.items.map(i=>'<tr><td>'+E(i.date)+'</td><td>'+E(i.desc)+'</td><td>'+D(i.base)+'</td><td>'+fmt(i.pct,2)+'%</td><td>'+D(i.amt)+'</td></tr>').join(''):'<tr><td colspan="5" class="empty">لا عمولات بعد.</td></tr>')+'</tbody></table></div>'
   +'<p style="margin-top:8px">المستحق: <b>'+D(s.accrued)+'</b> · المصروف: <b>'+D(s.paid)+'</b> · <b>الرصيد: '+D(s.balance)+'</b></p>'
   +'<div class="row" style="align-items:end;gap:8px;flex-wrap:wrap"><div class="field"><label for="cmAmt">مبلغ الصرف</label><input id="cmAmt" type="number" min="0" step="any" value="'+(s.balance>0?s.balance:'')+'" style="width:120px"></div>'
   +'<div class="field"><label for="cmCur">العملة</label><select id="cmCur">'+icPayCurrencies().map(o=>'<option value="'+o[0]+'">'+E(o[1])+'</option>').join('')+'</select></div>'
   +'<div class="field"><label for="cmNote">ملاحظة</label><input id="cmNote"></div><button class="primary" id="cmPay" type="button">صرف وتسجيل كمصروف</button></div>'
   +(s.payouts.length?'<div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>تاريخ الصرف</th><th>المبلغ</th><th>ملاحظة</th><th></th></tr></thead><tbody>'+s.payouts.map(p=>'<tr><td>'+E(p.date)+'</td><td>'+D(p.amountUSD)+'</td><td>'+E(p.note||'')+'</td><td><button class="soft small" data-void="'+E(p.id)+'" type="button">إلغاء</button></td></tr>').join('')+'</tbody></table></div>':'');
}
window.icDistExtra=panel;
/* ---------- invoice: «مندوب المبيعات» ---------- */
function invField(){
  const cust=g('invCust');if(!cust)return;
  let f=g('invRepField');
  if(!f){
    const host=cust.closest('.field')||cust.parentElement;
    f=document.createElement('div');f.className='field';f.id='invRepField';
    f.innerHTML='<label for="invRep">مندوب المبيعات (اختياري — لحساب عمولته)</label><select id="invRep"></select>';
    host.insertAdjacentElement('afterend',f);
  }
  const s=g('invRep'),keep=s.value,reps=(db.reps||[]).filter(r=>r.model==='A'&&!r.inactive);
  s.innerHTML='<option value="">— بدون —</option>'+reps.map(r=>'<option value="'+E(r.id)+'">'+E(r.name)+'</option>').join('');
  if(reps.some(r=>r.id===keep))s.value=keep;
  f.style.display=reps.length?'':'none';
}
const save0=window.icInvSave;
if(typeof save0==='function')window.icInvSave=async function(){
  const rid=window.__icDistBusy?'':(g('invRep')&&g('invRep').value)||'';
  const inv=await save0.apply(this,arguments);
  if(inv&&rid&&repById(rid)){inv.repId=rid;try{recordAuditV19('ربط فاتورة بمندوب',inv.no,(repById(rid)||{}).name)}catch(e){dbgWarn('ignored',e)}saveDB();if(g('invRep'))g('invRep').value=''}
  return inv;
};
const st=window.showTab;
if(typeof st==='function')window.showTab=function(id){const r=st.apply(this,arguments);if(id==='invoice')invField();return r};
const ra=window.renderAll;
if(typeof ra==='function')window.renderAll=function(){const r=ra.apply(this,arguments);invField();return r};
invField();
})();
