// v1.2.1 — finished stock and sales bound to the PACK FORM (product + container): «غالون 3.5 لتر مبروم» ≠ «غالون 3.5 لتر مربع» ≠ «فلت / إعادة تعبئة».
// The true stock stays in L/kg per batch. The stock of one pack form is DERIVED (made on the batch's filling lines − sold on invoices),
// so it needs no extra counter and stays correct when two devices sync. An invoice line may now be sold by the container:
// unit «pk:<packKey>» → qty = number of containers, price = per container, cost = the FULL unit cost (liquid + container + carton share).
(function(){
'use strict';
const g=id=>document.getElementById(id);
const E=s=>escapeHtml(s);
const R9=x=>Math.round(x*1e9)/1e9;
const isPk=u=>typeof u==='string'&&u.indexOf('pk:')===0;
const keyOf=u=>u.slice(3);
const fillsOf=(b,key)=>(b&&Array.isArray(b.fillLines)?b.fillLines:[]).map((l,i)=>({l:l,c:(Array.isArray(b.fillCost)?b.fillCost[i]:null)||null})).filter(x=>x.l.packKey===key);
/* base units (L or kg) in ONE container of this form */
function perOf(b,key){
  const fs=fillsOf(b,key);if(!fs.length)return 0;
  const withBase=fs.filter(x=>num(x.l.baseUnit)>0);if(withBase.length)return num(withBase[0].l.baseUnit);
  const u=fs.reduce((a,x)=>a+num(x.l.units),0),q=fs.reduce((a,x)=>a+num(x.l.qty),0);
  return u>0?q/u:0;   // batches filled before v1.2.1 carry no exact figure
}
/* v1.3.0: containers of this form sitting in distributors' custody (open load cards) — not yet sold, no longer in the warehouse */
function custodyOf(b,key){return (db.vanLoads||[]).reduce((a,v)=>v&&v.status==='loaded'?a+(v.lines||[]).reduce((x,l)=>l.batchId===b.id&&l.packKey===key?x+num(l.qty):x,0):a,0)}
window.icPackCustody=custodyOf;
function soldOf(b,key){return (db.sales||[]).reduce((a,s)=>s.bid===b.id&&s.packKey===key?a+num(s.packUnits):a,0)}
/* containers of this form still in stock on this batch */
window.icPackStock=function(b,key){
  const per=perOf(b,key);if(!(per>0))return 0;
  const made=fillsOf(b,key).reduce((a,x)=>a+num(x.l.units),0);
  const byBase=Math.floor(Math.max(0,icBatchRemaining(b))/per+1e-9);
  return Math.max(0,Math.min(Math.round(made-soldOf(b,key)-custodyOf(b,key)),byBase));
};
/* the pack forms of a product with their real stock, over the sellable batches */
window.icPackForms=function(f){
  const out=new Map();
  (db.batches||[]).filter(b=>b.fid===f.id&&typeof icSellable==='function'&&icSellable(b)).forEach(b=>{
    (Array.isArray(b.fillLines)?b.fillLines:[]).forEach(l=>{if(!l.packKey)return;
      const e=out.get(l.packKey)||{key:l.packKey,name:l.packName||'عبوة',per:0,stock:0,batches:[]};
      if(!e.batches.includes(b)){e.stock+=window.icPackStock(b,l.packKey);e.batches.push(b)}
      if(!(e.per>0))e.per=perOf(b,l.packKey);out.set(l.packKey,e)})});
  return [...out.values()].filter(e=>e.per>0);
};
const formOf=(f,key)=>f?window.icPackForms(f).find(e=>e.key===key)||null:null;
/* full unit cost (liquid + container + carton share) of one container of this form on this batch */
function fullUnit(b,key){
  const fs=fillsOf(b,key);if(!fs.length)return null;
  let u=0,t=0;
  for(const x of fs){if(!x.c||x.c.perUnit===null||x.c.perUnit===undefined)return null;u+=num(x.l.units);t+=num(x.c.perUnit)*num(x.l.units)}
  return u>0?t/u:null;
}
/* ---- plug the new unit into the existing invoice machinery ---- */
const uf=window.icUnitFactor;
window.icUnitFactor=function(f,unit){if(isPk(unit)){const e=formOf(f,keyOf(unit));if(e)return e.per;
    // a form with no stock left still has a factor (to show an old line): read it from any batch
    const b=(db.batches||[]).find(x=>x.fid===(f&&f.id)&&fillsOf(x,keyOf(unit)).length);return b?perOf(b,keyOf(unit)):0}
  return uf.apply(this,arguments)};
const uc=window.icSaleUnitCost;
window.icSaleUnitCost=function(f,b,unit){if(isPk(unit))return b?fullUnit(b,keyOf(unit)):null;return uc.apply(this,arguments)};
const pc=window.icPricingCell;
window.icPricingCell=function(f,unit,tier){
  if(isPk(unit)){const base=pc(f,'base',tier),per=window.icUnitFactor(f,unit);return base===null||!(per>0)?null:Math.round(base*per*1e6)/1e6}
  return pc.apply(this,arguments)};
// container units are offered only inside the invoice screen (its picker and its lines); the quick-sale and scan flows keep the old units
const so=window.icSalesUnitOptions;let pkOn=false;
const withPk=fn=>function(){const was=pkOn;pkOn=true;try{return fn.apply(this,arguments)}finally{pkOn=was}};
window.icSalesUnitOptions=function(f){
  const o=so.apply(this,arguments);if(!f||!pkOn)return o;
  try{window.icPackForms(f).forEach(e=>o.push(['pk:'+e.key,'عبوة: '+e.name+' (متوفر '+fmt(e.stock,0)+')']))}catch(x){dbgWarn('ignored',x)}
  return o};
/* allocation by container, oldest batch first, never more than the stock of that form */
const reservedPk=new WeakMap();
const ia=window.icInvAllocate;
window.icInvAllocate=function(f,unit,qty,bonus,reserved){
  if(!isPk(unit))return ia.apply(this,arguments);
  const key=keyOf(unit),out=[];if(!(qty>0))return {lines:out,short:0};
  let mine=window.__icVanMine||reservedPk.get(reserved);if(!mine){mine=new Map();icInvLines.forEach(L=>{if(L.bonus&&!bonus)return;if(isPk(L.unit)&&L.batchId){const k=L.batchId+'|'+keyOf(L.unit);mine.set(k,(mine.get(k)||0)+num(L.qty))}});reservedPk.set(reserved,mine)}
  let need=Math.floor(qty+1e-9);
  icFifoBatches(f.id).forEach(b=>{
    if(need<=0)return;const per=perOf(b,key);if(!(per>0))return;
    const k=b.id+'|'+key,avPack=window.icPackStock(b,key)-(mine.get(k)||0),avBase=Math.floor((icBatchRemaining(b)-(reserved[b.id]||0))/per+1e-9),av=Math.min(avPack,avBase);
    if(av<=0)return;const take=Math.min(av,need);
    reserved[b.id]=(reserved[b.id]||0)+take*per;mine.set(k,(mine.get(k)||0)+take);need-=take;
    out.push({batchId:b.id,unit:unit,qty:String(take),price:bonus?'0':'',auto:true,bonus:!!bonus});
  });
  return {lines:out,short:need>0?need:0};
};
window.icInvUnitOpts=withPk(window.icInvUnitOpts);
/* what a saved invoice line records (called from icInvSave) */
window.icPackSaleTag=function(sale,l){
  const u=l.L.unit;if(!isPk(u))return null;
  const key=keyOf(u),e=formOf(l.f,key),nm=e?e.name:(fillsOf(l.b,key)[0]||{l:{}}).l.packName||'عبوة';
  sale.packKey=key;sale.packName=nm;sale.packUnits=l.qty;sale.pkgCost=0;   // packaging is already inside the full unit cost: never counted twice
  return {packKey:key,packName:nm,packUnits:l.qty,name:l.b.name+' — '+fmt(l.qty,0)+' × '+nm};
};
/* refuse a line that asks for more containers than exist, or a fraction of a container */
window.icPackCheck=function(lines){
  const need=new Map();
  for(const l of lines){const u=l.L.unit;if(!isPk(u))continue;
    if(Math.abs(l.qty-Math.round(l.qty))>1e-9)return 'عدد العبوات يجب أن يكون رقماً صحيحاً ('+fmt(l.qty,3)+').';
    const k=l.b.id+'|'+keyOf(u);need.set(k,(need.get(k)||0)+l.qty)}
  for(const [k,q] of need){const [bid,key]=k.split('|');const b=db.batches.find(x=>x.id===bid),have=window.icPackStock(b,key),nm=(fillsOf(b,key)[0]||{l:{}}).l.packName||'عبوة';
    if(q>have+1e-9)return 'المطلوب '+fmt(q,0)+' من «'+nm+'» في التشغيلة '+b.lot+' والمتوفر من هذا الشكل '+fmt(have,0)+' فقط.'}
  return '';
};
/* live hint under a container line in the invoice */
const rc=window.icInvRecalc;
window.icInvRecalc=function(){
  const c=rc.apply(this,arguments);
  try{const tb=g('invLines');if(tb&&c&&c.lines)c.lines.forEach(l=>{if(!isPk(l.L.unit)||!l.b)return;const tr=tb.querySelector('tr[data-i="'+l.i+'"]');if(!tr)return;const h=tr.querySelector('[data-hint]');if(!h)return;
    const have=window.icPackStock(l.b,keyOf(l.L.unit)),bad=l.qty>have+1e-9||Math.abs(l.qty-Math.round(l.qty))>1e-9;
    h.insertAdjacentHTML('beforeend','<div class="'+(bad?'ic-bad':'hint')+'">متوفر من هذا الشكل: '+fmt(have,0)+(l.qty>0?' · طلب '+fmt(l.qty,3):'')+' · سعر العبوة الواحدة</div>')})}catch(e){dbgWarn('ignored',e)}
  return c};
/* ---- the finished-goods panel: stock per product + pack form ---- */
window.icPackStockHtml=function(f,bs){
  const forms=new Map();let loose=0;
  bs.forEach(b=>{let packBase=0;
    (Array.isArray(b.fillLines)?b.fillLines:[]).forEach(l=>{if(!l.packKey)return;const e=forms.get(l.packKey)||{name:l.packName||'عبوة',made:0,sold:0,left:0,cust:0};
      if(!e.__b)e.__b=new Set();if(!e.__b.has(b.id)){e.__b.add(b.id);e.made+=fillsOf(b,l.packKey).reduce((a,x)=>a+num(x.l.units),0);e.sold+=soldOf(b,l.packKey);e.cust+=custodyOf(b,l.packKey);const st=window.icPackStock(b,l.packKey);e.left+=st;packBase+=st*perOf(b,l.packKey)}
      forms.set(l.packKey,e)});
    loose+=Math.max(0,icBatchRemaining(b)-packBase)});
  if(!forms.size)return '';
  const rows=[...forms.values()].map(e=>'<tr><td>'+E(e.name)+'</td><td>'+fmt(e.made,0)+'</td><td>'+fmt(e.sold,0)+'</td><td>'+fmt(e.cust,0)+'</td><td><b>'+fmt(e.left,0)+'</b></td></tr>');
  rows.push('<tr><td>إعادة تعبئة / فلت ('+E(icBaseLabel(f))+')</td><td colspan="3">—</td><td><b>'+fmt(loose,2)+'</b></td></tr>');
  return '<table class="ic-packs"><thead><tr><th>شكل العبوة</th><th>المُنتَج</th><th>المباع</th><th>في عهدة الموزعين</th><th>المتبقي (عبوة)</th></tr></thead><tbody>'+rows.join('')+'</tbody></table>';
};
/* the product picker shows the pack stock too */
const rp=withPk(window.icInvRenderPicker);
window.icInvRenderPicker=function(){const r=rp.apply(this,arguments);
  try{const ps=g('invPickProd'),inf=g('invPickInfo');if(!ps||!inf)return r;const f=db.formulas.find(x=>x.id===ps.value);
    if(f){const fm=window.icPackForms(f);if(fm.length)inf.textContent=(inf.textContent?inf.textContent+' · ':'')+'الأشكال المتوفرة: '+fm.map(e=>e.name+' ×'+fmt(e.stock,0)).join(' | ')}}catch(e){dbgWarn('ignored',e)}
  return r};
})();
