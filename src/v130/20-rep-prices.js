// v1.3.0 item 3 — a SPECIAL PRICE per distributor / rep: for each product and unit (litre, piece, box, or a container form) the owner can fix a
// price, or let the program suggest one from a profit % over the FULL cost or a discount % off the retail price. The saved price is the one
// suggested on the load card (and used by the settlement); it can still be edited by hand on any line. Stored on the rep: rep.sp[formulaId][unit].
(function(){
'use strict';
const g=id=>document.getElementById(id);const E=s=>escapeHtml(s);
const R6=x=>Math.round(x*1e6)/1e6;
const isOwner=()=>typeof icCurrentRole!=='function'||icCurrentRole()==='owner';
const repOf=id=>(db.reps||[]).find(r=>r.id===id);
const fOf=id=>(db.formulas||[]).find(f=>f.id===id);
function unitList(f){
  const u=[['base',icBaseLabel(f)]];
  try{if(icUnitsCfg(f).pscQty>0)u.push(['psc','قطعة']);if(icUnitFactor(f,'box')>0)u.push(['box','صندوق'])}catch(e){dbgWarn('ignored',e)}
  try{icPackForms(f).forEach(e=>u.push(['pk:'+e.key,'عبوة: '+e.name]))}catch(e){dbgWarn('ignored',e)}
  return u;
}
/* full cost of one unit, read from the freshest batch that can tell it */
function costOf(f,unit){
  const bs=(db.batches||[]).filter(b=>b.fid===f.id).slice().reverse();
  for(const b of bs){let c=null;try{c=icSaleUnitCost(f,b,unit)}catch(e){dbgWarn('ignored',e)}if(c!==null&&c!==undefined&&Number.isFinite(c)&&c>=0)return c}
  return null;
}
const stdPrice=(rep,f,unit)=>icDist.priceFor(Object.assign({},rep,{sp:null}),f,unit);
window.icRepSpecialSuggest=function(repId,fid,o){
  const rep=repOf(repId),f=fOf(fid);if(!rep||!f)return {};
  o=o||{};const out={};
  unitList(f).forEach(([u])=>{
    let v=null;
    if(o.profitPct!==undefined&&o.profitPct!==''){const c=costOf(f,u);if(c!==null)v=R6(c*(1+num(o.profitPct)/100))}
    else if(o.discountPct!==undefined&&o.discountPct!==''){const rt=icPricingCell(f,u,'retail');if(rt!==null&&rt!==undefined)v=R6(rt*(1-num(o.discountPct)/100))}
    if(v!==null)out[u]=v;
  });
  return out;
};
window.icRepSetSpecial=function(repId,fid,map){
  if(!isOwner()){message('الأسعار الخاصة للمالك فقط.',false);return false}
  const rep=repOf(repId),f=fOf(fid);if(!rep||!f){message('اختر الموزع والمنتج.',false);return false}
  const clean={};
  for(const u in (map||{})){const v=map[u];if(v===''||v===null||v===undefined)continue;const n=Number(v);
    if(!Number.isFinite(n)||n<0){message('سعر غير صحيح لوحدة «'+u+'».',false);return false}
    clean[u]=R6(n)}
  rep.sp=rep.sp||{};
  if(Object.keys(clean).length)rep.sp[fid]=clean;else delete rep.sp[fid];
  rep.updatedAt=new Date().toISOString();
  try{recordAuditV19('سعر خاص لموزع',rep.name+' — '+f.name,Object.keys(clean).length+' وحدة')}catch(e){dbgWarn('ignored',e)}
  saveDB();renderAll();return true;
};
function panel(){
  const box=g('dsReps');if(!box)return null;
  let p=g('repSp');
  if(!isOwner()){if(p)p.remove();return null}
  if(!p){p=document.createElement('div');p.id='repSp';p.style.marginTop='14px';box.appendChild(p);
    p.addEventListener('change',e=>{if(e.target.id==='spRep'||e.target.id==='spProd')paint(true)});
    p.addEventListener('click',onClick)}
  return p;
}
function onClick(e){
  const b=e.target.closest('button[data-sp]');if(!b)return;
  const rid=g('spRep').value,fid=g('spProd').value;
  if(b.dataset.sp==='profit'||b.dataset.sp==='disc'){
    const v=g('spPct').value;if(v===''||!(num(v)>=0)){message('اكتب النسبة.',false);return}
    const m=window.icRepSpecialSuggest(rid,fid,b.dataset.sp==='profit'?{profitPct:v}:{discountPct:v});
    if(!Object.keys(m).length){message(b.dataset.sp==='profit'?'لا توجد تكلفة معروفة لهذا المنتج.':'لا يوجد سعر مفرق لهذا المنتج.',false);return}
    document.querySelectorAll('#repSp input[data-unit]').forEach(i=>{if(m[i.dataset.unit]!==undefined)i.value=String(m[i.dataset.unit])});
    message('اقتُرحت الأسعار — راجعها ثم اضغط «حفظ الأسعار الخاصة».');
  }else if(b.dataset.sp==='save'||b.dataset.sp==='clear'){
    const map={};if(b.dataset.sp==='save')document.querySelectorAll('#repSp input[data-unit]').forEach(i=>{map[i.dataset.unit]=i.value});
    if(window.icRepSetSpecial(rid,fid,map))message(b.dataset.sp==='save'?'✔ حُفظت الأسعار الخاصة.':'أُزيلت الأسعار الخاصة لهذا المنتج.');
  }
}
function paint(keep){
  const p=panel();if(!p)return;
  const reps=(db.reps||[]).filter(r=>!r.inactive),fs=(db.formulas||[]).filter(f=>!f.referenceOnly).slice().sort((a,b)=>String(a.name).localeCompare(String(b.name),'ar'));
  if(!reps.length){p.innerHTML='<h3>💲 أسعار خاصة بكل موزع</h3><p class="hint">أضف موزعاً أولاً.</p>';return}
  const kr=keep&&g('spRep')?g('spRep').value:(g('spRep')?g('spRep').value:''),kp=g('spProd')?g('spProd').value:'';
  const rid=reps.some(r=>r.id===kr)?kr:reps[0].id,fid=fs.some(f=>f.id===kp)?kp:(fs[0]?fs[0].id:'');
  const rep=repOf(rid),f=fOf(fid);
  let rows='';
  if(f)unitList(f).forEach(([u,nm])=>{const std=stdPrice(rep,f,u),cur=rep.sp&&rep.sp[fid]?rep.sp[fid][u]:'',cost=costOf(f,u);
    rows+='<tr><td>'+E(nm)+'</td><td>'+(std===null||std===undefined?'—':'$'+fmt(std,2))+'</td><td data-v110-hide>'+(cost===null?'—':'$'+fmt(cost,3))+'</td><td><input type="number" min="0" step="any" data-unit="'+E(u)+'" value="'+E(cur===undefined?'':cur)+'" style="width:110px" placeholder="—"></td></tr>'});
  p.innerHTML='<h3>💲 أسعار خاصة بكل موزع</h3><p class="hint">اترك الخانة فارغة ليُستعمل سعر النموذج العادي (الجملة للمندوب، أو سعر الموزع / الخصم). السعر الخاص يُقترح تلقائياً في بطاقة التحميل وتبقى قابلة للتعديل اليدوي.</p>'
   +'<div class="grid"><div class="field"><label for="spRep">الموزع</label><select id="spRep">'+reps.map(r=>'<option value="'+E(r.id)+'"'+(r.id===rid?' selected':'')+'>'+E(r.name)+'</option>').join('')+'</select></div>'
   +'<div class="field"><label for="spProd">المنتج</label><select id="spProd">'+fs.map(x=>'<option value="'+E(x.id)+'"'+(x.id===fid?' selected':'')+'>'+E(x.name)+'</option>').join('')+'</select></div></div>'
   +'<div class="table-wrap"><table><thead><tr><th>الوحدة</th><th>السعر العادي</th><th data-v110-hide>التكلفة الكاملة</th><th>السعر الخاص $</th></tr></thead><tbody>'+(rows||'<tr><td colspan="4" class="empty">لا توجد منتجات.</td></tr>')+'</tbody></table></div>'
   +'<div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap;align-items:end"><div class="field"><label for="spPct">نسبة %</label><input id="spPct" type="number" min="0" step="any" style="width:90px"></div>'
   +'<button class="soft" data-sp="profit" type="button">اقترح بربح % فوق التكلفة الكاملة</button><button class="soft" data-sp="disc" type="button">اقترح بخصم % عن سعر المفرق</button>'
   +'<button class="primary" data-sp="save" type="button">حفظ الأسعار الخاصة</button><button class="soft" data-sp="clear" type="button">إزالة الأسعار الخاصة</button></div>';
}
const prev=window.icDistExtra;window.icDistExtra=function(){try{if(typeof prev==='function')prev.apply(this,arguments)}catch(e){dbgWarn('ignored',e)}paint(true)};
window.icGuardOwnerFns(['icRepSetSpecial']);
})();
