// v1.4.0 phase 1 — «تقديري» badges and the split of profit into CONFIRMED (every cost known and confirmed) and ESTIMATED
// (cost built on a material priced by default / not confirmed). The owner sees it on formulas, batches, invoices and in the income statement.
(function(){
'use strict';
const E=s=>escapeHtml(s);
const isOwner=()=>typeof icCurrentRole!=='function'||icCurrentRole()==='owner';
const TAG='<span class="tag out ic-est" title="يعتمد على سعر مادة أو رصيد تقديري لم يُؤكَّد من فاتورة شراء">تقديرية</span>';
const matOf=id=>(db.materials||[]).find(m=>m.id===id);
/* a formula is estimated when any ingredient has an estimated price (or none) */
window.icFormulaEstimated=function(f){
  if(!f||!Array.isArray(f.items))return false;
  return f.items.some(i=>{const m=matOf(i.materialId);return !m||m.priceStatus==='estimated'||!(Number(m.price)>0)&&!m.alwaysAvail});
};
function decorate(tbody,pick,flag){
  if(!tbody||!isOwner())return;
  tbody.querySelectorAll('tr').forEach(tr=>{if(tr.querySelector('.ic-est'))return;const id=pick(tr);if(id&&flag(id)){const c=tr.cells[0];if(c)c.insertAdjacentHTML('beforeend',' '+TAG)}});
}
/* formulas list */
const rf=window.renderFormulas;
window.renderFormulas=function(){const r=rf.apply(this,arguments);
  try{decorate(document.getElementById('formulasBody'),tr=>{const b=tr.querySelector('[data-act="editFormula"]');if(!b)return null;try{return JSON.parse(b.dataset.args)[0]}catch(e){dbgWarn('ignored',e);return null}},
    id=>window.icFormulaEstimated((db.formulas||[]).find(f=>f.id===id)))}catch(e){dbgWarn('est formulas',e)}
  return r};
/* batch log: «تقديرية» next to the cost */
const rs=window.renderStock;
window.renderStock=function(){const r=rs.apply(this,arguments);
  try{if(isOwner()){const tb=document.getElementById('batchBody'),bs=(db.batches||[]).slice().reverse();
    if(tb)tb.querySelectorAll('tr').forEach((tr,i)=>{const b=bs[i];if(b&&b.costEstimated&&tr.cells.length>=6&&!tr.querySelector('.ic-est'))tr.cells[4].insertAdjacentHTML('beforeend',' '+TAG)})}}catch(e){dbgWarn('est batches',e)}
  return r};
/* invoices list */
const il=window.icInvList;
if(typeof il==='function')window.icInvList=function(){const r=il.apply(this,arguments);
  try{if(isOwner()){const tb=document.getElementById('invList');
    if(tb)tb.querySelectorAll('tr').forEach(tr=>{if(tr.querySelector('.ic-est'))return;const b=tr.querySelector('[data-act="icInvPrint"]');if(!b)return;let id=null;try{id=JSON.parse(b.dataset.args)[0]}catch(e){dbgWarn('ignored',e)}
      const inv=(db.invoices||[]).find(v=>v.id===id);if(inv&&(db.sales||[]).some(s=>s.invoiceId===inv.id&&s.costEstimated&&!s.isReturn))tr.cells[0].insertAdjacentHTML('beforeend',' '+TAG)})}}catch(e){dbgWarn('est invoices',e)}
  return r};
/* profit split */
const pd=window.icPlData;
window.icPlData=function(){const d=pd.apply(this,arguments);
  try{let rc=0,cc=0,re=0,ce=0;(db.sales||[]).forEach(s=>{const rev=Number(s.rev)||0,cost=Number(s.cost)||0;if(s.costEstimated){re+=rev;ce+=cost}else{rc+=rev;cc+=cost}});
    d.revConfirmed=rc;d.revEstimated=re;d.grossConfirmed=rc-cc;d.grossEstimated=re-ce;d.cogsEstimated=ce}catch(e){dbgWarn('est split',e)}
  return d};
const pe=window.icPlExtended;
window.icPlExtended=function(){const r=pe.apply(this,arguments);
  try{const box=document.getElementById('plStatementBox');if(!box||!isOwner())return r;const old=box.querySelector('#icPlSplit');if(old)old.remove();
    const d=window.icPlData(),D=v=>icDual(v);
    if(d.revEstimated>0.005||d.grossEstimated!==0)box.insertAdjacentHTML('beforeend','<div id="icPlSplit" class="table-wrap" style="margin-top:10px"><table><thead><tr><th>فصل الربح حسب موثوقية التكلفة</th><th>الإيراد</th><th>مجمل الربح</th></tr></thead><tbody>'
      +'<tr><td><b>✔ مؤكد</b> (كل المواد بسعر مؤكد)</td><td>'+D(d.revConfirmed)+'</td><td><b class="ic-ok">'+D(d.grossConfirmed)+'</b></td></tr>'
      +'<tr><td><b>⚠ تقديري</b> (تكلفة فيها سعر لم يُؤكَّد)</td><td>'+D(d.revEstimated)+'</td><td><b class="ic-bad">'+D(d.grossEstimated)+'</b></td></tr></tbody></table><p class="hint">أكّد أسعار المواد من فاتورة شراء حقيقية لينتقل ربحها إلى «مؤكد».</p></div>')}catch(e){dbgWarn('est pl',e)}
  return r};
})();
