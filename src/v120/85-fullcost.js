// v1.2.1 — full cost of a batch and of every ready unit: (liquid + packaging = total) shown in «سجل الدفعات» and in the batch record.
// Unit cost of a filling line = liquid in the container + the empty container + (carton price ÷ containers per carton).
// Refill lines (container price 0) carry the liquid only. Batches saved before v1.2.1 simply show what they stored.
(function(){
'use strict';
const E=s=>escapeHtml(s);
const R9=x=>Math.round(x*1e9)/1e9;
const has=x=>x!==null&&x!==undefined&&Number.isFinite(Number(x));
window.icBatchCost=function(b){
  if(!b)return null;
  const mat=has(b.cost)?num(b.cost):null,fc=Array.isArray(b.fillCost)?b.fillCost:[],fl=Array.isArray(b.fillLines)?b.fillLines:[];
  if(mat===null&&!fc.length)return null;
  const pkg=has(b.pkgCostUSD)?num(b.pkgCostUSD):0;
  const lines=fl.map((l,i)=>{const c=fc[i]||{};return {name:l.packName||'',units:l.units,capMl:l.capMl,qty:l.qty,carton:l.cartonName||'',perBox:l.perBox||0,cartons:l.cartons||0,
    liquid:c.liquid,pack:c.pack,bottle:c.bottle,share:c.cartonShare,perUnit:c.perUnit,liqU:c.liquidPerUnit,total:c.total,refill:!!c.refill,waste:c.cartonWaste||0}});
  return {material:mat,pkg:pkg,total:mat===null?null:R9(mat+pkg),lines:lines,loose:has(b.unpackedQty)?num(b.unpackedQty):0,looseCost:has(b.looseCost)?num(b.looseCost):null};
};
const m4=v=>has(v)?money(num(v)):'—';
function linesTable(c){
  if(!c.lines.length)return '';
  return '<div class="table-wrap"><table class="ic-fc"><thead><tr><th>خط التعبئة</th><th>العبوات</th><th>سائل / وحدة</th><th>عبوة فارغة</th><th>حصة الكرتون</th><th>تكلفة الوحدة الكاملة</th><th>إجمالي الخط</th></tr></thead><tbody>'
   +c.lines.map(l=>'<tr><td>'+E(l.name)+(l.capMl?' <small class="hint">('+fmt(l.capMl,0)+' مل)</small>':'')+(l.carton?'<br><small class="hint">'+E(l.carton)+' · '+fmt(l.perBox,0)+' في الكرتون · '+fmt(l.cartons,0)+' كرتونة</small>':'')+(l.refill?'<br><small class="hint">إعادة تعبئة — السائل فقط</small>':'')+'</td>'
     +'<td>'+fmt(l.units,0)+'</td><td>'+m4(l.liqU)+'</td><td>'+(l.refill?'—':m4(l.bottle))+'</td><td>'+(l.carton?m4(l.share):'—')+'</td><td><b>'+m4(l.perUnit)+'</b></td>'
     +'<td>'+m4(l.total)+(l.waste>1e-9?'<br><small class="hint">منها كرتون غير مكتمل '+m4(l.waste)+'</small>':'')+'</td></tr>').join('')
   +(c.loose>1e-9?'<tr><td>سائب / فلت</td><td colspan="5">'+fmt(c.loose,3)+'</td><td>'+m4(c.looseCost)+'</td></tr>':'')
   +'</tbody></table></div>';
}
function summary(c){
  return 'مواد/سائل <b>'+m4(c.material)+'</b>'+(c.lines.length||c.pkg>0?' + تغليف <b>'+m4(c.pkg)+'</b> = إجمالي <b>'+m4(c.total)+'</b>':'');
}
/* «سجل الدفعات» — the cost column becomes the breakdown (the owner only: employees do not receive cost fields) */
function paintLog(){
  const tb=document.getElementById('batchBody');if(!tb||!Array.isArray(db.batches))return;
  const rows=tb.querySelectorAll('tr'),bs=db.batches.slice().reverse();
  rows.forEach((tr,i)=>{const b=bs[i];if(!b||tr.cells.length<6)return;const c=window.icBatchCost(b);if(!c||(!c.lines.length&&!(c.pkg>0)))return;
    tr.cells[4].innerHTML='<div class="ic-fcs">'+summary(c)+'</div>'+(c.lines.length?'<details><summary class="hint">تكلفة كل وحدة جاهزة</summary>'+linesTable(c)+'</details>':'')});
}
const rs=window.renderStock;
if(typeof rs==='function')window.renderStock=function(){const r=rs.apply(this,arguments);try{paintLog()}catch(e){dbgWarn('fullcost log',e)}return r};
/* the batch record («سجل التشغيلة») */
const rm=window.renderMbr;
if(typeof rm==='function')window.renderMbr=function(){
  const r=rm.apply(this,arguments);
  try{const p=document.getElementById('mbrPanel'),b=(db.batches||[]).find(x=>x.id===window.curB||x.id===(typeof curB!=='undefined'?curB:null));
    if(p&&b&&!p.classList.contains('hidden')&&!p.querySelector('#icBatchCostBox')){const c=window.icBatchCost(b);
      if(c&&(c.lines.length||c.pkg>0))p.insertAdjacentHTML('beforeend','<div id="icBatchCostBox"><h3>التكلفة الكاملة للدفعة</h3><p>'+summary(c)+'</p>'+linesTable(c)+'</div>')}}catch(e){dbgWarn('fullcost mbr',e)}
  return r};
})();
