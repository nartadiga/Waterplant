// v1.4.0 phase 5 — suggested reorder levels per raw material (owner only, offline). The daily consumption comes from the batches
// actually produced in the last 90 days; min = daily × (lead time + cover days), max = min + one cover period; the suggested order is
// what brings the stock (plus what is already on order) up to max. «أنشئ أمر شراء» only FILLS the purchase-order form — you still press save.
(function(){
'use strict';
const g=id=>document.getElementById(id);
const E=s=>escapeHtml(s);
const R3=x=>Math.round(x*1000)/1000;
const isOwner=()=>typeof icCurrentRole!=='function'||icCurrentRole()==='owner';
const cfg=()=>{db.settings=db.settings||{};const c=db.settings.reorder=db.settings.reorder||{};if(!(num(c.lead)>0))c.lead=7;if(!(num(c.cover)>0))c.cover=14;if(!(num(c.window)>0))c.window=90;return c};
const daysBetween=(a,b)=>Math.max(0,Math.floor((new Date(b)-new Date(a))/864e5));
/* average consumption per day of every material over the window (batches' own recorded usage) */
window.icConsumption=function(asOf){
  const c=cfg(),ref=asOf||today();const d=new Date(ref);d.setDate(d.getDate()-c.window);const from=localISO(d);
  const sums={};let first=null;
  (db.batches||[]).forEach(b=>{if(!b.date||b.date>ref)return;if(!first||b.date<first)first=b.date;
    if(b.date<from)return;(b.used||[]).forEach(u=>{sums[u.id]=(sums[u.id]||0)+(num(u.n)||0)})});
  const span=first?Math.min(c.window,Math.max(14,daysBetween(first,ref))):c.window;
  const out={};Object.keys(sums).forEach(k=>{out[k]=sums[k]/span});
  return {perDay:out,span:span,from:from};
};
const incoming=mid=>(db.pos||[]).reduce((a,o)=>{if(o.mid!==mid||o.st==='received'||o.st==='cancelled'||o.closedShort)return a;
  const got=typeof icPoRcvQty==='function'?icPoRcvQty(o):0;return a+Math.max(0,num(o.qty)-got)},0);
/* one row per material that is consumed */
window.icReorderRows=function(asOf){
  const c=cfg(),con=window.icConsumption(asOf),rows=[];
  (db.materials||[]).forEach(m=>{
    const daily=con.perDay[m.id];if(!(daily>0))return;if(m.alwaysAvail||m.unlimited)return;
    const lead=num(m.leadDays)>0?num(m.leadDays):c.lead,cover=num(m.coverDays)>0?num(m.coverDays):c.cover;
    const min=R3(daily*(lead+cover)),max=R3(min+daily*cover),stock=num(m.stock)||0,inc=R3(incoming(m.id));
    const need=Math.max(0,R3(max-stock-inc));
    const last=(db.pos||[]).filter(o=>o.mid===m.id).slice(-1)[0];
    rows.push({id:m.id,name:m.name,unit:m.unit,stock:stock,daily:R3(daily),days:daily>0?stock/daily:null,lead:lead,cover:cover,min:min,max:max,incoming:inc,need:need,
      below:stock+inc<=min+1e-9,sid:last?last.sid:'',curMin:num(m.min)||0,curMax:num(m.max)||0});
  });
  return rows.sort((a,b)=>(b.below-a.below)||((a.days||0)-(b.days||0)));
};
/* accept the suggested limits on the material (min is what the existing low-stock alert already uses) */
window.icReorderApply=function(mid){
  if(!isOwner()){message('الحدود للمالك فقط.',false);return null}
  const r=window.icReorderRows().find(x=>x.id===mid),m=(db.materials||[]).find(x=>x.id===mid);if(!r||!m){message('لا يوجد استهلاك مسجّل لهذه المادة.',false);return null}
  m.min=r.min;m.max=r.max;try{recordAuditV19('اعتماد حدود إعادة الطلب',m.name,'min '+r.min+' / max '+r.max)}catch(e){dbgWarn('ignored',e)}
  saveDB();renderAll();return r;
};
/* fill the purchase-order form with the usual supplier, the material, the missing quantity and the last price */
window.icReorderFill=function(mid){
  if(!isOwner()){message('أوامر الشراء للمالك فقط.',false);return null}
  const r=window.icReorderRows().find(x=>x.id===mid),m=(db.materials||[]).find(x=>x.id===mid);if(!r||!m)return null;
  showTab('buy');
  const sup=g('poSup'),mat=g('poMat');
  if(mat){mat.value=mid;mat.dispatchEvent(new Event('change',{bubbles:true}))}
  if(sup&&r.sid&&(db.suppliers||[]).some(s=>s.id===r.sid)){sup.value=r.sid;sup.dispatchEvent(new Event('change',{bubbles:true}))}
  const q=g('poQty');if(q)q.value=String(r.need>0?r.need:r.max);
  const pr=g('poPrice');if(pr&&num(m.price)>0){const fx=rate(disp())||1;pr.value=String(Math.round(num(m.price)*fx*1e6)/1e6)}
  try{recordAuditV19('تعبئة أمر شراء مقترح',m.name,'كمية '+(r.need>0?r.need:r.max))}catch(e){dbgWarn('ignored',e)}
  message('عُبّئ نموذج أمر الشراء لـ «'+m.name+'»'+(r.sid?'':' — اختر المورد')+'. راجع السعر ثم احفظ.');
  return r;
};
/* ---- paint (owner only) ---- */
function shell(){
  if(g('icReorder'))return;const buy=g('buy');if(!buy)return;
  buy.insertAdjacentHTML('beforeend','<div class="panel" id="icReorder"><h2>📦 إعادة الطلب المقترحة <small class="hint">(للمالك فقط)</small></h2>'
   +'<p class="hint">يحسب البرنامج استهلاك كل مادة اليومي من التشغيلات الفعلية في آخر 90 يوماً. الحد الأدنى = الاستهلاك × (مدة التوريد + أيام التغطية)، والأعلى = الأدنى + فترة تغطية. الاقتراح لا يغيّر شيئاً حتى تضغط «اعتمد» أو «أمر شراء».</p>'
   +'<div class="row" style="gap:8px;align-items:end;flex-wrap:wrap"><div class="field"><label for="icRoLead">مدة التوريد (أيام)</label><input id="icRoLead" type="number" min="1" style="width:90px"></div>'
   +'<div class="field"><label for="icRoCover">أيام التغطية</label><input id="icRoCover" type="number" min="1" style="width:90px"></div>'
   +'<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="icRoAll"> أظهر كل المواد المستهلكة</label></div>'
   +'<div id="icRoBody" class="table-wrap" style="margin-top:8px"></div></div>');
  g('icReorder').addEventListener('change',e=>{const t=e.target;
    if(t.id==='icRoLead'||t.id==='icRoCover'){const v=Math.round(num(t.value));if(!(v>=1&&v<=365)){message('أدخل عدد أيام صحيحاً.',false);render();return}cfg()[t.id==='icRoLead'?'lead':'cover']=v;saveDB();render();return}
    if(t.id==='icRoAll'){render();return}
    const k=t.dataset&&t.dataset.ro;if(k){const m=(db.materials||[]).find(x=>x.id===t.dataset.id),v=Math.round(num(t.value));if(m){if(v>=1&&v<=365)m[k]=v;else if(t.value==='')delete m[k];else message('أدخل عدد أيام صحيحاً.',false);saveDB();render()}}});
  g('icReorder').addEventListener('click',e=>{const a=e.target.closest('[data-roapply]');if(a){window.icReorderApply(a.dataset.roapply);return}const f=e.target.closest('[data-rofill]');if(f)window.icReorderFill(f.dataset.rofill)});
}
function render(){
  const box=g('icReorder');if(!box&&!g('buy'))return;shell();const el=g('icReorder');if(!el)return;
  if(!isOwner()){el.classList.add('hidden');return}el.classList.remove('hidden');
  const c=cfg();if(document.activeElement!==g('icRoLead'))g('icRoLead').value=c.lead;if(document.activeElement!==g('icRoCover'))g('icRoCover').value=c.cover;
  const all=g('icRoAll').checked,rows=window.icReorderRows().filter(r=>all||r.below);
  g('icRoBody').innerHTML=rows.length?'<table><thead><tr><th>المادة</th><th>المخزون</th><th>الاستهلاك/يوم</th><th>يكفي</th><th>توريد / تغطية (يوم)</th><th>أدنى / أعلى مقترح</th><th>قيد الوصول</th><th>الكمية المقترحة</th><th></th></tr></thead><tbody>'
   +rows.map(r=>'<tr'+(r.below?' style="background:rgba(220,38,38,.07)"':'')+'><td><b>'+E(r.name)+'</b>'+(r.below?' <span class="tag low">تحت الحد</span>':'')+'</td><td>'+fmt(r.stock,3)+' '+E(unitLabel(r.unit))+'</td><td>'+fmt(r.daily,3)+'</td><td>'+(r.days===null?'—':fmt(r.days,0)+' يوم')+'</td>'
     +'<td><input type="number" min="1" data-ro="leadDays" data-id="'+E(r.id)+'" value="'+r.lead+'" style="width:56px"> / <input type="number" min="1" data-ro="coverDays" data-id="'+E(r.id)+'" value="'+r.cover+'" style="width:56px"></td>'
     +'<td>'+fmt(r.min,2)+' / '+fmt(r.max,2)+(r.curMin?'<br><small class="hint">الحالي: '+fmt(r.curMin,2)+(r.curMax?' / '+fmt(r.curMax,2):'')+'</small>':'')+'</td><td>'+(r.incoming>0?fmt(r.incoming,2):'—')+'</td><td><b>'+(r.need>0?fmt(r.need,2):'—')+'</b></td>'
     +'<td><button class="soft small" type="button" data-roapply="'+E(r.id)+'">اعتمد الحدود</button> <button class="primary small" type="button" data-rofill="'+E(r.id)+'">أمر شراء</button></td></tr>').join('')+'</tbody></table>'
   :'<p class="hint">✔ لا توجد مادة تحت الحد المقترح'+(window.icReorderRows().length?' (فعّل «أظهر كل المواد المستهلكة» لرؤية الباقي)':' — لا توجد تشغيلات في آخر 90 يوماً')+'.</p>';
}
window.icReorderRender=render;
const ra=window.renderAll;
if(typeof ra==='function')window.renderAll=function(){const r=ra.apply(this,arguments);try{render()}catch(e){dbgWarn('reorder',e)}return r};
})();
