// v1.4.0 phase 7 — duplicate supplier-invoice detection on purchase orders. A field «رقم فاتورة المورد» is added to the order form;
// entering the same number again for the same supplier (or the same amount from the same supplier on the same day) asks for confirmation.
(function(){
'use strict';
const g=id=>document.getElementById(id);
const E=s=>escapeHtml(s);
const R2=x=>Math.round(x*100)/100;
const norm=v=>String(v||'').toLowerCase().replace(/[\s\-_./\\#]/g,'').replace(/(^|[^0-9])0+(?=[0-9])/g,'$1');
/* the typed number; with consume=true it is also cleared (the order was just saved) */
window.icPoInvNo=function(consume){const e=g('poInvNo');if(!e)return '';const v=String(e.value||'').trim().slice(0,60);if(consume)e.value='';return v};
/* a warning text when the order about to be saved looks like one already entered, else '' */
window.icPoDuplicate=function(sid,q,usd,editing){
  const inv=window.icPoInvNo(false),n=norm(inv),total=R2(num(q)*num(usd));
  const others=(db.pos||[]).filter(o=>o.sid===sid&&o.st!=='cancelled'&&!(editing&&o.id===editing.id));
  if(n){const d=others.find(o=>norm(o.supInv)===n);
    if(d)return 'رقم فاتورة المورد «'+inv+'» مسجّل سابقاً لنفس المورد (أمر '+d.date+' — '+d.mn+' × '+fmt(d.qty,3)+').\nقد تكون فاتورة مكررة. هل تريد المتابعة؟'}
  const d2=others.find(o=>o.date===today()&&Math.abs(R2(num(o.qty)*num(o.usd))-total)<0.005&&(!n||!norm(o.supInv)));
  if(d2&&total>0)return 'يوجد أمر لنفس المورد اليوم بنفس المبلغ ($'+fmt(total,2)+') — '+d2.mn+' × '+fmt(d2.qty,3)+'.\nقد يكون إدخالاً مكرراً. هل تريد المتابعة؟';
  return '';
};
/* every order that shares a supplier invoice number with another (a report / a check after the fact) */
window.icPoDuplicates=function(){
  const seen={},out=[];
  (db.pos||[]).forEach(o=>{if(o.st==='cancelled'||!norm(o.supInv))return;const k=o.sid+'|'+norm(o.supInv);(seen[k]=seen[k]||[]).push(o)});
  Object.keys(seen).forEach(k=>{if(seen[k].length>1)out.push(seen[k])});return out;
};
function build(){
  const b=g('poSaveBtn');if(!b||g('poInvNo'))return;
  b.insertAdjacentHTML('beforebegin','<input id="poInvNo" placeholder="رقم فاتورة المورد (اختياري)" autocomplete="off" maxlength="60" style="max-width:200px" title="لكشف تكرار نفس فاتورة المورد">');
}
function paint(){
  const tb=g('poBody');if(!tb)return;
  tb.querySelectorAll('tr').forEach(tr=>{if(tr.querySelector('.ic-sinv'))return;let o=null;
    tr.querySelectorAll('button[data-args]').forEach(bt=>{if(o)return;try{const id=JSON.parse(bt.dataset.args)[0];o=(db.pos||[]).find(x=>x.id===id)||null}catch(e){dbgWarn('ignored',e)}});
    if(o&&o.supInv&&tr.cells[0])tr.cells[0].insertAdjacentHTML('beforeend','<br><small class="hint ic-sinv">فاتورة المورد: '+E(o.supInv)+'</small>')});
}
/* editing an open order shows its invoice number again */
const eo=window.editPO;
if(typeof eo==='function')window.editPO=function(id){const r=eo.apply(this,arguments);try{const o=(db.pos||[]).find(x=>x.id===id);if(o&&g('poInvNo'))g('poInvNo').value=o.supInv||''}catch(e){dbgWarn('ignored',e)}return r};
const rb=window.renderBuy;
if(typeof rb==='function')window.renderBuy=function(){const r=rb.apply(this,arguments);try{build();paint()}catch(e){dbgWarn('dupinv',e)}return r};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',build);else build();
})();
