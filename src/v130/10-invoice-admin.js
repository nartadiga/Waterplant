// v1.3.0 — cancel / edit a SAVED invoice (owner only).
// Nothing is deleted: the invoice stays in the table and the ledger. Cancelling (or editing) appends reversing sale rows (flagged cancelInv)
// that give back, line by line, the same batch and the same pack form, take the value off the customer's account and refund what he had paid.
// Editing = reverse the old lines, then save the corrected ones under the SAME invoice id / number / date (revision kept on the invoice).
(function(){
'use strict';
const g=id=>document.getElementById(id);
const E=s=>escapeHtml(s);
const R9=x=>Math.round(x*1e9)/1e9;
const isOwner=()=>typeof icCurrentRole!=='function'||icCurrentRole()==='owner';
const role=()=>typeof icCurrentRole==='function'?icCurrentRole():'owner';
const invById=id=>(db.invoices||[]).find(v=>v.id===id);
const salesOf=inv=>(inv.lines||[]).map(l=>(db.sales||[]).find(s=>s.id===l.saleId)).filter(Boolean);
let edit=null;   // {id,no,date,base:{batchId:qty},pk:{'batch|key':containers},saving}

/* why this invoice cannot be cancelled / edited ('' = it can) */
function blockers(inv){
  if(!inv)return 'الفاتورة غير موجودة.';
  if(inv.cancelled)return 'الفاتورة ملغاة سابقاً.';
  if(inv.vanLoadId)return 'هذه فاتورة تصفية الموزع '+(inv.vanNo||'')+' — تُعالَج من التوزيع ولا تُعدَّل من هنا.';
  const ss=salesOf(inv);
  if(ss.length!==(inv.lines||[]).length||!ss.length)return 'سجلات بيع هذه الفاتورة غير مكتملة؛ لا يمكن عكسها تلقائياً.';
  if((inv.returns||[]).length||ss.some(s=>num(s.returnedQty)>1e-9))return 'عليها مرتجعات سابقة — لا يمكن إلغاؤها أو تعديلها حتى لا يختلف حساب الزبون؛ عالج المرتجع أولاً بإشعار دائن.';
  return '';
}
const paidOf=inv=>R9(salesOf(inv).reduce((a,s)=>a+Math.max(0,num(s.paid)),0));
/* append the reversing rows; returns an undo() that restores stock and sales exactly */
function reverse(inv,forEdit){
  const rows=[],undo=[];
  salesOf(inv).forEach(s=>{
    const b=(db.batches||[]).find(x=>x.id===s.bid),cash=Math.max(0,num(s.paid));
    const r={id:uid(),date:today(),cid:s.cid,cn:s.cn,bid:s.bid,lot:s.lot,name:s.name,basis:s.basis,qty:-num(s.qty),rev:-num(s.rev),cost:s.cost===null||s.cost===undefined?null:-num(s.cost),costBasis:s.costBasis,paid:-cash,
      isReturn:true,dest:'stock',cancelInv:true,editInv:!!forEdit,rateLL:s.rateLL,refSaleId:s.id,invoiceId:inv.id,invoiceNo:inv.no,soldUnit:s.soldUnit,soldQty:s.soldUnit&&s.soldUnit!=='base'?-num(s.soldQty):undefined,
      costEstimated:!!s.costEstimated,isEstimatedCost:!!s.costEstimated,pkgCost:s.pkgCost?-num(s.pkgCost):undefined,note:forEdit?'تعديل فاتورة':'إلغاء فاتورة',mode:'cash'};
    if(s.packKey){r.packKey=s.packKey;r.packName=s.packName;r.packUnits=-num(s.packUnits)}
    undo.push({s:s,rq:s.returnedQty,b:b,sold:b?b.sold:undefined,id:r.id});
    if(b)b.sold=Math.max(0,R9((num(b.sold)||0)-num(s.qty)));
    s.returnedQty=num(s.qty);
    db.sales.push(r);rows.push(r);
  });
  return function(){const ids=new Set(undo.map(u=>u.id));db.sales=db.sales.filter(x=>!ids.has(x.id));undo.slice().reverse().forEach(u=>{if(u.rq===undefined)delete u.s.returnedQty;else u.s.returnedQty=u.rq;if(u.b)u.b.sold=u.sold})};
}
/* ---------- cancel ---------- */
window.icInvCancel=function(id,opt){
  opt=opt||{};const reason=String(opt.reason||'').trim().slice(0,200);
  const inv=invById(id),why=blockers(inv);if(why){message(why,false);return null}
  if(!reason){message('اكتب سبب الإلغاء.',false);return null}
  const refund=paidOf(inv);reverse(inv,false);
  inv.cancelled={date:today(),by:role(),reason:reason,refundUSD:refund,at:new Date().toISOString()};
  try{recordAuditV19('إلغاء فاتورة',inv.cn,inv.no+' — $'+fmt(inv.netUSD,2)+(refund>0?' — رُدّ $'+fmt(refund,2):'')+' — السبب: '+reason)}catch(e){dbgWarn('ignored',e)}
  saveDB();renderAll();
  message('✔ أُلغيت الفاتورة '+inv.no+': عادت الكميات لنفس التشغيلات وأشكال العبوات، وعُكس $'+fmt(inv.netUSD,2)+' من حساب '+inv.cn+(refund>0?' (رُدّ له $'+fmt(refund,2)+' نقداً)':'')+'.');
  return inv;
};
window.icInvCancelOpen=async function(id){
  const inv=invById(id),why=blockers(inv);if(why){message(why,false);return}
  const refund=paidOf(inv);
  const r=await uiPrompt('إلغاء الفاتورة '+inv.no+' — '+inv.cn+' — $'+fmt(inv.netUSD,2)+'\n• تعود كل الكميات إلى نفس التشغيلة ونفس شكل العبوة.\n• يُعكس المبلغ من حساب الزبون'+(refund>0?'، ويُردّ المدفوع ($'+fmt(refund,2)+') نقداً فيخرج من الصندوق':'')+'.\n• تبقى الفاتورة ظاهرة بحالة «ملغاة».\nاكتب سبب الإلغاء (إجباري):');
  if(r===null||r===undefined)return;
  if(!String(r).trim()){message('اكتب سبب الإلغاء.',false);return}
  if(!(await uiConfirm('تأكيد إلغاء الفاتورة '+inv.no+'؟',{danger:true,okText:'إلغاء الفاتورة'})))return;
  window.icInvCancel(id,{reason:r});
};
/* ---------- edit ---------- */
function bar(){
  let b=g('icInvEditBar');
  if(!edit){if(b)b.remove();return}
  if(!b){const host=g('invCust')&&g('invCust').closest('.panel');if(!host)return;b=document.createElement('div');b.id='icInvEditBar';b.className='notice';b.style.cssText='margin-bottom:10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap';host.insertBefore(b,host.firstChild)}
  b.innerHTML='<b>✏️ تعديل الفاتورة '+E(edit.no)+'</b> <span class="hint">— الرقم والتاريخ والزبون ثابتة. عدّل الأسطر أو الأسعار أو طريقة الدفع ثم احفظ.</span> <button type="button" class="soft small" id="icInvEditAbort">إلغاء التعديل</button>';
  g('icInvEditAbort').onclick=()=>window.icInvEditCancel();
}
function lock(on){['invCust','invDate'].forEach(i=>{const e=g(i);if(e)e.disabled=!!on})}
window.icInvEditOpen=function(id){
  const inv=invById(id),why=blockers(inv);if(why){message(why,false);return false}
  if(edit)window.icInvEditCancel(true);
  const base={},pk={};
  salesOf(inv).forEach(s=>{base[s.bid]=R9((base[s.bid]||0)+num(s.qty));if(s.packKey){const k=s.bid+'|'+s.packKey;pk[k]=R9((pk[k]||0)+num(s.packUnits))}});
  edit={id:inv.id,no:inv.no,date:inv.date,base:base,pk:pk,saving:false};
  showTab('invoice');
  const paid=paidOf(inv),v=(i,x)=>{const e=g(i);if(e)e.value=x};
  lock(false);v('invCust',inv.cid);v('invDate',inv.date);v('invTier',inv.tier||'retail');
  v('invDiscType',inv.discountType==='pct'?'pct':'usd');v('invDisc',String(inv.discountValue||0));v('invShip',String(inv.shipUSD||0));v('invNote',inv.note||'');
  v('invPayMode',paid>=num(inv.netUSD)-0.005?'cash':'credit');v('invPaidCur','USD');v('invPaid',String(R9(paid)));
  if(g('invRep'))v('invRep',inv.repId||'');
  const bo=g('invBonusOn');if(bo)bo.checked=(inv.lines||[]).some(l=>l.bonus);
  icInvLines=(inv.lines||[]).filter(l=>!l.bonus).map(l=>({batchId:l.bid,unit:l.unit||'base',qty:String(l.qty),price:String(l.priceUSD),auto:false}));
  if(!icInvLines.length)icInvLines.push(icInvNewLine());
  lock(true);bar();icInvSyncBonus();icInvRenderLines();icInvRecalc();
  try{g('invCust').closest('.panel').scrollIntoView({block:'start'})}catch(e){dbgWarn('ignored',e)}
  return true;
};
window.icInvEditCancel=function(silent){
  if(!edit)return;edit=null;window.__icInvReuse=null;lock(false);bar();
  if(typeof icInvReset==='function')icInvReset();
  if(!silent)message('أُلغي التعديل ولم يتغير شيء.');
};
/* while editing, the old quantities of THIS invoice count as available (they are given back at save time) */
const rem0=window.icBatchRemaining;
window.icBatchRemaining=function(b){let r=rem0.apply(this,arguments);if(edit&&!edit.saving&&b&&edit.base[b.id])r+=edit.base[b.id];return r};
const ps0=window.icPackStock;
if(typeof ps0==='function')window.icPackStock=function(b,key){let r=ps0.apply(this,arguments);if(edit&&!edit.saving&&b&&edit.pk[b.id+'|'+key])r+=edit.pk[b.id+'|'+key];return r};
const save0=window.icInvSave;
window.icInvSave=async function(){
  if(!edit)return save0.apply(this,arguments);
  const ed=edit,inv=invById(ed.id),why=blockers(inv);if(why){message(why,false);return null}
  const before={net:num(inv.netUSD),paid:paidOf(inv),lines:(inv.lines||[]).length};
  ed.saving=true;const undo=reverse(inv,true);
  window.__icInvReuse={id:inv.id,no:inv.no,date:inv.date,rev:{at:new Date().toISOString(),by:role(),netUSD:before.net,paidUSD:before.paid,lines:before.lines}};
  let res=null;
  try{res=await save0.apply(this,arguments)}finally{window.__icInvReuse=null;ed.saving=false}
  if(!res){undo();return null}   // validation failed: stock and ledger are exactly as before
  edit=null;lock(false);bar();
  try{recordAuditV19('تعديل فاتورة',res.cn,res.no+' — الصافي $'+fmt(before.net,2)+' ← $'+fmt(res.netUSD,2)+' · المدفوع $'+fmt(before.paid,2)+' ← $'+fmt(res.paidUSD,2))}catch(e){dbgWarn('ignored',e)}
  saveDB();renderAll();
  message('✔ عُدّلت الفاتورة '+res.no+' (نفس الرقم والتاريخ): الصافي $'+fmt(res.netUSD,2)+' بدل $'+fmt(before.net,2)+'.');
  return res;
};
/* ---------- the saved-invoices table ---------- */
function paint(){
  const tb=g('invList');if(!tb)return;
  tb.querySelectorAll('tr').forEach(tr=>{
    const pb=tr.querySelector('button[data-act="icInvPrint"]');if(!pb)return;
    let id;try{id=JSON.parse(pb.getAttribute('data-args'))[0]}catch(e){return}
    const inv=invById(id);if(!inv)return;const cell=tr.lastElementChild;
    if(inv.cancelled){tr.style.opacity='.6';const f=tr.cells[0];if(f&&!f.querySelector('.ic-cx'))f.insertAdjacentHTML('beforeend','<br><span class="tag out ic-cx" title="'+E(inv.cancelled.reason||'')+'">ملغاة — '+E(inv.cancelled.date||'')+'</span>');tr.cells[3]&&(tr.cells[3].style.textDecoration='line-through');return}
    if((inv.revisions||[]).length&&tr.cells[0]&&!tr.cells[0].querySelector('.ic-rv'))tr.cells[0].insertAdjacentHTML('beforeend','<br><span class="tag ic-rv" title="عُدّلت '+inv.revisions.length+' مرة">مُعدّلة</span>');
    if(isOwner()&&cell&&!cell.querySelector('[data-act="icInvEditOpen"]')){
      const a=E(JSON.stringify([inv.id]));
      cell.insertAdjacentHTML('beforeend',' <button class="soft small" data-ev="click" data-act="icInvEditOpen" data-args="'+a+'">تعديل</button> <button class="danger small" data-ev="click" data-act="icInvCancelOpen" data-args="'+a+'">إلغاء</button>');
    }
  });
}
const il=window.icInvList;
if(typeof il==='function')window.icInvList=function(){const r=il.apply(this,arguments);try{paint()}catch(e){dbgWarn('invoice admin',e)}return r};
/* a cancelled invoice says so on paper */
const ih=window.icInvoiceHtml;
if(typeof ih==='function')window.icInvoiceHtml=function(inv){const h=ih.apply(this,arguments);return inv&&inv.cancelled?'<div style="border:3px solid #b91c1c;color:#b91c1c;font-weight:900;text-align:center;padding:6px;margin-bottom:6px">فاتورة ملغاة — '+E(inv.cancelled.date||'')+'</div>'+h:h};
window.icGuardOwnerFns(['icInvCancel','icInvCancelOpen','icInvEditOpen']);
['icInvEditOpen','icInvCancelOpen','icInvEditCancel'].forEach(n=>{try{IC_ACTS.add(n)}catch(e){dbgWarn('ignored',e)}});
window.icInvAdmin={blockers:blockers,state:()=>edit};
})();
