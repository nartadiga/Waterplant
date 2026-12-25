// v1.4.0 phase 8 — component substitution while running a batch (owner only): when a material of the formula is out of stock (or its
// lots are expired) you may replace it, FOR THIS BATCH ONLY, with another material at the same percentage. The formula itself is never
// changed; the batch records what was really used, the substitution and its reason, and starts in quarantine as always.
(function(){
'use strict';
const g=id=>document.getElementById(id);
const E=s=>escapeHtml(s);
const isOwner=()=>typeof icCurrentRole!=='function'||icCurrentRole()==='owner';
const mat=id=>(db.materials||[]).find(m=>m.id===id);
let subs={};            // {fromMaterialId: toMaterialId} for the formula currently selected
let subFid='';
const curF=()=>db.formulas.find(f=>f.id===(g('pdFormula')||{}).value)||null;
function baseQty(f){const q=num(g('pdQty')&&g('pdQty').value);if(!f||!(q>0))return null;const b=toBasis(q,(g('pdUnit')||{}).value||'kg',f.basis,num(g('pdDen')&&g('pdDen').value));return Number.isFinite(b)&&b>0?b:null}
/* quantity of `m` (in its own unit) for the percentage `pct` of a batch of base size b */
const qtyOf=(b,f,pct,m)=>ingredientQty(b*num(pct)/100,f.basis,m);
const ok=(m,n)=>!!m&&Number.isFinite(n)&&n>0&&!!planLotConsumption(m,n);
/* ingredients that cannot be covered: [{item, m, need, left}] */
window.icSubShortages=function(f,b){
  const out=[];if(!f||!(b>0))return out;
  (f.items||[]).forEach(it=>{const m=mat(it.materialId);if(!m)return;const n=qtyOf(b,f,it.pct,m);if(!Number.isFinite(n)||n<=0)return;
    if(!ok(m,n))out.push({it:it,m:m,need:n,left:num(m.stock)||0})});
  return out;
};
/* materials that could replace `from` (not already in the formula, enough usable stock for this batch) */
window.icSubCandidates=function(f,b,fromId){
  const it=(f.items||[]).find(i=>i.materialId===fromId);if(!it)return [];
  const used=new Set((f.items||[]).map(i=>i.materialId));
  return (db.materials||[]).filter(m=>!used.has(m.id)&&m.id!==fromId&&!m.alwaysAvail).filter(m=>{const n=qtyOf(b,f,it.pct,m);return ok(m,n)});
};
window.icSubSet=function(fromId,toId){
  if(!isOwner()){message('استبدال المكوّنات للمالك فقط.',false);return null}
  const f=curF();if(!f){message('اختر التركيبة أولاً.',false);return null}
  if(subFid!==f.id){subs={};subFid=f.id}
  if(!toId){delete subs[fromId];paint();return true}
  const b=baseQty(f);if(!b){message('أدخل حجم الدفعة أولاً.',false);return null}
  if(!window.icSubCandidates(f,b,fromId).some(m=>m.id===toId)){message('هذه المادة لا تصلح كبديل (موجودة في التركيبة أو رصيدها لا يكفي).',false);return null}
  subs[fromId]=toId;paint();return true;
};
window.icSubState=()=>({fid:subFid,subs:Object.assign({},subs),reason:(g('icSubReason')||{}).value||''});
window.icSubClear=function(){subs={};subFid='';if(g('icSubReason'))g('icSubReason').value='';paint()};
function shell(){
  if(g('icSubBox'))return;const run=g('pdInstant')||g('pdFillBox');if(!run)return;
  const box=document.createElement('div');box.id='icSubBox';box.className='panel';box.style.cssText='margin:8px 0;border:1px dashed #d97706';
  const anchor=g('pdFillBox')||run;anchor.parentNode.insertBefore(box,anchor);
  box.addEventListener('change',e=>{const s=e.target.closest('[data-subfrom]');if(s){if(!window.icSubSet(s.dataset.subfrom,s.value))paint()}});
  ['pdFormula','pdQty','pdUnit','pdDen'].forEach(i=>{const e=g(i);if(e){e.addEventListener('input',paint);e.addEventListener('change',paint)}});
}
function paint(){
  shell();const box=g('icSubBox');if(!box)return;
  const f=curF();
  if(!isOwner()||!f){box.classList.add('hidden');box.innerHTML='';return}
  if(subFid!==f.id){subs={};subFid=f.id}
  const b=baseQty(f),sh=b?window.icSubShortages(f,b):[];
  // keep only substitutions that are still meaningful
  Object.keys(subs).forEach(k=>{if(!sh.some(x=>x.m.id===k))delete subs[k]});
  if(!sh.length){box.classList.add('hidden');box.innerHTML='';return}
  box.classList.remove('hidden');const keep=(g('icSubReason')||{}).value||'';
  box.innerHTML='<h3 style="margin:0 0 6px">⚠ مواد ناقصة — استبدال لهذه الدفعة فقط</h3>'
   +'<p class="hint">التركيبة نفسها لا تتغير. يُستعمل البديل بنفس النسبة المئوية، ويُسجَّل في سجل الدفعة. تأكد من تكافؤ البديل كيميائياً قبل الإنتاج؛ تبقى التشغيلة في الحجر حتى فحص الجودة.</p>'
   +'<div class="table-wrap"><table><thead><tr><th>المادة الناقصة</th><th>المطلوب</th><th>المتاح</th><th>البديل</th></tr></thead><tbody>'
   +sh.map(x=>{const c=window.icSubCandidates(f,b,x.m.id);return '<tr><td><b>'+E(x.m.name)+'</b> <small class="hint">'+fmt(x.it.pct,3)+'%</small></td><td>'+fmt(x.need,3)+' '+E(unitLabel(x.m.unit))+'</td><td>'+fmt(x.left,3)+'</td><td>'
     +(c.length?'<select data-subfrom="'+E(x.m.id)+'"><option value="">— بلا استبدال —</option>'+c.map(m=>'<option value="'+E(m.id)+'"'+(subs[x.m.id]===m.id?' selected':'')+'>'+E(m.name)+' (متاح '+fmt(num(m.stock)||0,2)+')</option>').join('')+'</select>':'<small class="hint">لا يوجد بديل كافٍ في المخزون</small>')+'</td></tr>'}).join('')+'</tbody></table></div>'
   +'<div class="field"><label for="icSubReason">سبب الاستبدال (إجباري عند اختيار بديل)</label><input id="icSubReason" maxlength="200" autocomplete="off" value="'+E(keep)+'"></div>';
}
window.icSubRender=paint;
/* ---- run: outermost wrapper ---- */
const prev=window.runBatch;
window.runBatch=function(){
  const f=curF(),keys=Object.keys(subs);
  if(!f||subFid!==f.id||!keys.length||!isOwner())return prev.apply(this,arguments);
  const reason=((g('icSubReason')||{}).value||'').trim();
  if(!reason){message('اكتب سبب الاستبدال قبل التنفيذ.',false);return}
  const b=baseQty(f);if(!b){return prev.apply(this,arguments)}
  const plan=[];
  for(const from of keys){const it=(f.items||[]).find(i=>i.materialId===from),mf=mat(from),mt=mat(subs[from]);
    if(!it||!mf||!mt){message('تعذر الاستبدال: مادة غير موجودة.',false);return}
    const n=qtyOf(b,f,it.pct,mt);if(!ok(mt,n)){message('رصيد البديل «'+mt.name+'» لا يكفي لهذه الدفعة.',false);paint();return}
    plan.push({from:mf,to:mt,pct:num(it.pct),qty:n})}
  const orig=f.items,before=db.batches.length;let r;
  f.items=orig.map(i=>subs[i.materialId]?Object.assign({},i,{materialId:subs[i.materialId]}):i);
  try{r=prev.apply(this,arguments)}finally{f.items=orig}
  if(db.batches.length>before){
    const nb=db.batches[db.batches.length-1];
    nb.subs=plan.map(p=>({fromId:p.from.id,from:p.from.name,toId:p.to.id,to:p.to.name,pct:p.pct,qty:Math.round(p.qty*1e9)/1e9}));nb.subReason=reason.slice(0,200);
    try{recordAuditV19('استبدال مكوّن في الإنتاج',nb.lot,plan.map(p=>p.from.name+' ← '+p.to.name).join('، ')+' — '+reason)}catch(e){dbgWarn('ignored',e)}
    saveDB();window.icSubClear();renderAll();
  }
  return r;
};
/* what the batch shows */
const rm=window.renderMbr;
if(typeof rm==='function')window.renderMbr=function(){
  const r=rm.apply(this,arguments);
  try{const p=g('mbrPanel'),b=(db.batches||[]).find(x=>x.id===window.curB||x.id===(typeof curB!=='undefined'?curB:null));
    const old=p&&p.querySelector('#icSubInfo');if(old)old.remove();
    if(p&&b&&Array.isArray(b.subs)&&b.subs.length&&!p.classList.contains('hidden'))
      p.insertAdjacentHTML('beforeend','<div id="icSubInfo" class="notice"><b>⚠ استبدال مكوّن في هذه التشغيلة:</b><ul style="margin:4px 0">'+b.subs.map(s=>'<li>'+E(s.from)+' ← <b>'+E(s.to)+'</b> ('+fmt(s.pct,3)+'% — '+fmt(s.qty,3)+')</li>').join('')+'</ul><small>السبب: '+E(b.subReason||'')+'</small></div>')}catch(e){dbgWarn('sub mbr',e)}
  return r};
const rs=window.renderStock;
window.renderStock=function(){const r=rs.apply(this,arguments);
  try{const tb=g('batchBody'),bs=(db.batches||[]).slice().reverse();
    if(tb&&isOwner())tb.querySelectorAll('tr').forEach((tr,i)=>{const b=bs[i];if(b&&b.subs&&b.subs.length&&tr.cells.length>=6&&!tr.querySelector('.ic-sub'))tr.cells[0].insertAdjacentHTML('beforeend',' <span class="tag low ic-sub" title="'+E(b.subs.map(s=>s.from+' ← '+s.to).join('، '))+'">بديل</span>')})}catch(e){dbgWarn('sub log',e)}
  return r};
const ra=window.renderAll;
if(typeof ra==='function')window.renderAll=function(){const r=ra.apply(this,arguments);try{paint()}catch(e){dbgWarn('sub paint',e)}return r};
})();
