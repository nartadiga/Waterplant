// v1.4.0 phase 6 — supplier price comparison (owner only): enter the offers of 2–3 suppliers for the same material, see the cheapest
// (against the last price paid), then «اعتمد» fills the purchase-order form with that supplier. Stored in the owner-only collection `rfqs`.
(function(){
'use strict';
const g=id=>document.getElementById(id);
const E=s=>escapeHtml(s);
const R2=x=>Math.round(x*100)/100,R6=x=>Math.round(x*1e6)/1e6;
const D=v=>'<span dir="ltr">'+icDual(v)+'</span>';
const isOwner=()=>typeof icCurrentRole!=='function'||icCurrentRole()==='owner';
let draft={mid:'',qty:0,offers:[]};
const mat=id=>(db.materials||[]).find(m=>m.id===id);
const sup=id=>(db.suppliers||[]).find(s=>s.id===id);
/* last price actually paid for the material (received orders) */
window.icLastPaid=function(mid){const o=(db.pos||[]).filter(x=>x.mid===mid&&(x.st==='received'||x.st==='partial')).slice(-1)[0];return o?num(o.usd):null};
/* offers sorted cheapest first, with the difference to the cheapest and to the last price paid */
window.icRfqAnalyse=function(r){
  const offers=(r.offers||[]).slice().sort((a,b)=>num(a.usd)-num(b.usd));const best=offers.length?num(offers[0].usd):0,last=window.icLastPaid(r.mid);
  return offers.map((o,i)=>({sid:o.sid,sn:o.sn,usd:num(o.usd),note:o.note||'',total:R2(num(o.usd)*num(r.qty)),best:i===0,vsBest:best>0?R2((num(o.usd)-best)/best*100):0,
    vsLast:last>0?R2((num(o.usd)-last)/last*100):null,saving:R2((num(offers[offers.length-1].usd)-num(o.usd))*num(r.qty))}));
};
window.icRfqAdd=function(sid,priceDisp,note){
  if(!isOwner()){message('مقارنة العروض للمالك فقط.',false);return null}
  const s=sup(sid),fx=rate(disp()),p=num(priceDisp);
  if(!s){message('اختر المورد.',false);return null}
  if(!(p>0)||!Number.isFinite(p)){message('أدخل سعراً صحيحاً أكبر من صفر.',false);return null}
  if(!(fx>0)){message('سجّل سعر صرف عملة العرض أولاً أو اختر الدولار.',false);return null}
  const usd=R6(p/fx);const ex=draft.offers.find(o=>o.sid===sid);
  if(ex){ex.usd=usd;ex.note=String(note||'').slice(0,100)}else draft.offers.push({sid:sid,sn:s.name,usd:usd,note:String(note||'').slice(0,100)});
  paint();return draft.offers.length;
};
window.icRfqSave=function(decided){
  if(!isOwner()){message('مقارنة العروض للمالك فقط.',false);return null}
  const m=mat(draft.mid);if(!m){message('اختر المادة.',false);return null}
  if(!(num(draft.qty)>0)){message('أدخل الكمية المطلوبة.',false);return null}
  if(draft.offers.length<2){message('أدخل عرضين على الأقل للمقارنة.',false);return null}
  db.rfqs=db.rfqs||[];
  const r={id:uid(),date:today(),mid:m.id,mn:m.name,unit:m.unit,qty:num(draft.qty),offers:draft.offers.map(o=>Object.assign({},o)),status:decided?'decided':'open',choice:decided||'',void:false};
  db.rfqs.push(r);try{recordAuditV19('مقارنة عروض موردين',m.name,draft.offers.length+' عروض'+(decided?' — اعتُمد '+(sup(decided)||{}).name:''))}catch(e){dbgWarn('ignored',e)}
  saveDB();draft={mid:'',qty:0,offers:[]};paint();return r;
};
/* decide: fill the purchase-order form with the chosen supplier and its price (the order is saved by you) */
window.icRfqDecide=function(sid,rfqId){
  if(!isOwner()){message('أوامر الشراء للمالك فقط.',false);return null}
  let r=rfqId?(db.rfqs||[]).find(x=>x.id===rfqId):null;
  if(r){r.status='decided';r.choice=sid;saveDB()}else{r=window.icRfqSave(sid);if(!r)return null}
  const o=r.offers.find(x=>x.sid===sid);if(!o)return null;
  showTab('buy');
  const s=g('poSup'),m=g('poMat');if(m){m.value=r.mid;m.dispatchEvent(new Event('change',{bubbles:true}))}
  if(s){s.value=sid;s.dispatchEvent(new Event('change',{bubbles:true}))}
  g('poQty').value=String(r.qty);g('poPrice').value=String(R6(num(o.usd)*(rate(disp())||1)));
  message('عُبّئ أمر الشراء من «'+o.sn+'» بسعر '+icDual(o.usd)+'. راجعه ثم احفظ.');paint();return o;
};
window.icRfqVoid=function(id){const r=(db.rfqs||[]).find(x=>x.id===id);if(!r||!isOwner())return false;r.void=true;saveDB();paint();return true};
function shell(){
  if(g('icRfq'))return;const buy=g('buy');if(!buy)return;
  buy.insertAdjacentHTML('beforeend','<div class="panel" id="icRfq"><h2>📊 مقارنة عروض الموردين <small class="hint">(للمالك فقط)</small></h2>'
   +'<p class="hint">أدخل عرض كل مورد لنفس المادة والكمية، فيظهر الأرخص ومقارنته بآخر سعر دفعته. «اعتمد» يعبّئ أمر الشراء بذلك المورد.</p>'
   +'<div class="row" style="gap:8px;align-items:end;flex-wrap:wrap"><div class="field" style="min-width:200px"><label for="rfqMat">المادة</label><select id="rfqMat"></select></div>'
   +'<div class="field"><label for="rfqQty">الكمية المطلوبة</label><input id="rfqQty" type="number" min="0" step="any" style="width:110px"></div></div>'
   +'<div class="row" style="gap:8px;align-items:end;flex-wrap:wrap;margin-top:6px"><div class="field" style="min-width:180px"><label for="rfqSup">المورد</label><select id="rfqSup"></select></div>'
   +'<div class="field"><label for="rfqPrice">سعر الوحدة</label><input id="rfqPrice" type="number" min="0" step="any" style="width:110px"></div>'
   +'<div class="field" style="flex:1;min-width:150px"><label for="rfqNote">ملاحظة (شروط / تسليم)</label><input id="rfqNote" maxlength="100"></div>'
   +'<button class="primary" id="rfqAdd" type="button">+ أضف العرض</button></div>'
   +'<div id="rfqTable" class="table-wrap" style="margin-top:8px"></div>'
   +'<div class="row" style="margin-top:8px"><button class="soft" id="rfqSave" type="button">احفظ المقارنة</button><button class="soft" id="rfqReset" type="button">مقارنة جديدة</button></div>'
   +'<h3 style="margin-top:14px">المقارنات المحفوظة</h3><div id="rfqList" class="table-wrap"></div></div>');
  g('rfqMat').addEventListener('change',()=>{draft.mid=g('rfqMat').value;paint()});
  g('rfqQty').addEventListener('input',()=>{draft.qty=num(g('rfqQty').value);paintTable()});
  g('rfqAdd').addEventListener('click',()=>{if(window.icRfqAdd(g('rfqSup').value,g('rfqPrice').value,g('rfqNote').value)){g('rfqPrice').value='';g('rfqNote').value=''}});
  g('rfqSave').addEventListener('click',()=>window.icRfqSave());
  g('rfqReset').addEventListener('click',()=>{draft={mid:'',qty:0,offers:[]};g('rfqQty').value='';paint()});
  g('icRfq').addEventListener('click',e=>{const d=e.target.closest('[data-rfqd]');if(d){window.icRfqDecide(d.dataset.rfqd,d.dataset.rfq||'');return}
    const x=e.target.closest('[data-rfqx]');if(x){draft.offers=draft.offers.filter(o=>o.sid!==x.dataset.rfqx);paint();return}
    const v=e.target.closest('[data-rfqv]');if(v)window.icRfqVoid(v.dataset.rfqv)});
}
function paintTable(){
  const t=g('rfqTable');if(!t)return;
  if(!draft.offers.length){t.innerHTML='<p class="hint">أضف عرضين على الأقل.</p>';return}
  const rows=window.icRfqAnalyse(draft);
  t.innerHTML='<table><thead><tr><th>المورد</th><th>سعر الوحدة</th><th>الإجمالي</th><th>مقابل الأرخص</th><th>مقابل آخر سعر</th><th></th></tr></thead><tbody>'
   +rows.map(r=>'<tr'+(r.best?' style="background:rgba(22,163,74,.1)"':'')+'><td><b>'+E(r.sn)+'</b>'+(r.best?' <span class="tag">الأرخص</span>':'')+(r.note?'<br><small class="hint">'+E(r.note)+'</small>':'')+'</td><td>'+D(r.usd)+'</td><td>'+D(r.total)+'</td><td>'+(r.best?'—':'+'+fmt(r.vsBest,1)+'%')+'</td>'
     +'<td>'+(r.vsLast===null?'—':'<span class="'+(r.vsLast>0?'ic-bad':'ic-ok')+'">'+(r.vsLast>0?'+':'')+fmt(r.vsLast,1)+'%</span>')+'</td>'
     +'<td><button class="primary small" type="button" data-rfqd="'+E(r.sid)+'">اعتمد</button> <button class="soft small" type="button" data-rfqx="'+E(r.sid)+'">✕</button></td></tr>').join('')+'</tbody></table>'
   +(rows.length>1&&rows[0].saving>0?'<p class="hint">الفرق بين الأرخص والأغلى لهذه الكمية: <b>'+D(rows[0].saving)+'</b></p>':'');
}
function paint(){
  shell();const el=g('icRfq');if(!el)return;if(!isOwner()){el.classList.add('hidden');return}el.classList.remove('hidden');
  const ms=g('rfqMat'),ss=g('rfqSup'),keepM=draft.mid,keepS=ss.value;
  ms.innerHTML='<option value="">— اختر المادة —</option>'+(db.materials||[]).map(m=>'<option value="'+E(m.id)+'">'+E(m.name)+'</option>').join('');ms.value=keepM;
  ss.innerHTML=(db.suppliers||[]).map(s=>'<option value="'+E(s.id)+'">'+E(s.name)+'</option>').join('');if([...ss.options].some(o=>o.value===keepS))ss.value=keepS;
  paintTable();
  const L=(db.rfqs||[]).filter(r=>!r.void).slice(-10).reverse();
  g('rfqList').innerHTML=L.length?'<table><thead><tr><th>التاريخ</th><th>المادة</th><th>الكمية</th><th>الأرخص</th><th>الحالة</th><th></th></tr></thead><tbody>'+L.map(r=>{const a=window.icRfqAnalyse(r),b=a[0];
    return '<tr><td>'+E(r.date)+'</td><td>'+E(r.mn)+'</td><td>'+fmt(r.qty,3)+' '+E(unitLabel(r.unit))+'</td><td>'+(b?E(b.sn)+' — '+D(b.usd):'—')+'</td><td>'+(r.status==='decided'?'<span class="tag">اعتُمد: '+E((sup(r.choice)||{}).name||'؟')+'</span>':'<span class="tag low">مفتوحة</span>')+'</td>'
      +'<td>'+(r.status!=='decided'&&b?'<button class="soft small" type="button" data-rfqd="'+E(b.sid)+'" data-rfq="'+E(r.id)+'">اعتمد الأرخص</button> ':'')+'<button class="soft small" type="button" data-rfqv="'+E(r.id)+'">حذف</button></td></tr>'}).join('')+'</tbody></table>':'<p class="hint">لا توجد مقارنات محفوظة.</p>';
}
window.icRfqRender=paint;
window.icRfqDraft=()=>draft;
const ra=window.renderAll;
if(typeof ra==='function')window.renderAll=function(){const r=ra.apply(this,arguments);try{paint()}catch(e){dbgWarn('rfq',e)}return r};
})();
