// v1.2.0 item 4 — owner draws (owner only). They leave the cash box but are NOT an operating expense:
// icPlData() subtracts them from net cash only, never from the net profit. Records are never removed (void flag), so sync stays append-only.
(function(){
'use strict';
const g=id=>document.getElementById(id);
const E=s=>escapeHtml(s);
const D=v=>'<span dir="ltr">'+icDual(v)+'</span>'; // amounts are LTR text inside an RTL page
const live=()=>(db.ownerDraws||[]).filter(d=>!d.void);
function draw(){
  const sec=g('ownerdraws');if(!sec)return;
  const L=live(),mon=today().slice(0,7);
  const sum=a=>a.reduce((x,d)=>x+num(d.amountUSD),0);
  const byCur={};L.forEach(d=>{byCur[d.cur]=(byCur[d.cur]||0)+num(d.amountOrig)});
  const pl=typeof icPlData==='function'?icPlData():{cashIn:0,cashOut:0,draws:0,netCash:0};
  const curOpts=icPayCurrencies().map(o=>'<option value="'+o[0]+'">'+E(o[1])+'</option>').join('');
  const rows=(db.ownerDraws||[]).slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))||0).map(d=>
    '<tr'+(d.void?' style="opacity:.5;text-decoration:line-through"':'')+'><td>'+E(d.date)+'</td><td>'+E(d.note||'—')+'</td><td dir="ltr">'+fmt(num(d.amountOrig),d.cur==='LBP'?0:2)+' '+E(icCurLabel(d.cur))+'</td><td>'+D(num(d.amountUSD))+'</td><td>'+(d.void?'<span class="tag low">ملغى</span>':'<button class="soft small" data-void="'+E(d.id)+'">إلغاء</button>')+'</td></tr>').join('');
  sec.innerHTML='<div class="panel"><h2>💼 مسحوبات المالك (مصروف صاحب العمل)</h2>'
   +'<p class="hint">مبالغ يسحبها المالك لنفسه من الصندوق. تُخصم من رصيد النقدية، وتبقى <b>منفصلة تماماً</b> عن مصاريف تشغيل المصنع، فلا تقلّل صافي ربح المعمل الحقيقي. للمالك فقط.</p>'
   +'<div class="grid"><div class="field"><label for="odDate">التاريخ</label><input id="odDate" type="date" value="'+today()+'"></div>'
   +'<div class="field"><label for="odAmt">المبلغ</label><div class="row"><input id="odAmt" type="number" min="0" step="any"><select id="odCur" style="width:130px">'+curOpts+'</select></div></div>'
   +'<div class="field"><label for="odNote">البيان (اختياري)</label><input id="odNote" placeholder="مثلاً: مصروف شخصي"></div></div>'
   +'<div class="row" style="margin-top:10px"><button class="primary" id="odAdd" type="button">تسجيل مسحوب</button></div></div>'
   +'<div class="panel"><h2>الصندوق والمسحوبات</h2><div class="table-wrap"><table><tbody>'
   +'<tr><td>مسحوبات هذا الشهر</td><td><b>'+D(sum(L.filter(d=>String(d.date).slice(0,7)===mon)))+'</b></td></tr>'
   +'<tr><td>إجمالي المسحوبات</td><td><b>'+D(sum(L))+'</b><br><small class="hint">'+Object.keys(byCur).map(c=>fmt(byCur[c],c==='LBP'?0:2)+' '+E(icCurLabel(c))).join(' · ')+'</small></td></tr>'
   +'<tr><td>قبض (مبيعات وسندات)</td><td>'+D(pl.cashIn)+'</td></tr>'
   +'<tr><td>دفع ومصاريف تشغيل المصنع</td><td>'+D(pl.cashOut)+'</td></tr>'
   +'<tr><td>مسحوبات المالك</td><td>'+D(pl.draws)+'</td></tr>'
   +'<tr><td><b>صافي النقدية بعد المسحوبات</b> <small class="hint">(دون رصيد افتتاحي)</small></td><td><b class="'+(pl.netCash<0?'ic-bad':'ic-ok')+'">'+D(pl.netCash)+'</b></td></tr>'
   +'</tbody></table></div></div>'
   +'<div class="panel"><h2>سجل المسحوبات</h2><div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>البيان</th><th>المبلغ</th><th>بالدولار / الليرة</th><th></th></tr></thead><tbody>'
   +(rows||'<tr><td colspan="5" class="empty">لا توجد مسحوبات مسجلة.</td></tr>')+'</tbody></table></div></div>';
  g('odAdd').addEventListener('click',()=>window.icAddOwnerDraw({date:g('odDate').value,amount:g('odAmt').value,cur:g('odCur').value,note:g('odNote').value}));
  sec.querySelectorAll('[data-void]').forEach(b=>b.addEventListener('click',()=>window.icVoidOwnerDraw(b.dataset.void)));
}
window.icAddOwnerDraw=function(r){
  r=r||{};const cur=r.cur||'USD',usd=icToUSD(r.amount,cur);
  if(usd===null){message('أدخل مبلغاً صحيحاً أكبر من صفر وبعملة لها سعر صرف.',false);return null}
  if(!icPayCurrencies().some(o=>o[0]===cur)){message('هذه العملة غير مفعّلة.',false);return null}
  const rec={id:uid(),date:r.date||today(),amountOrig:num(r.amount),cur:cur,amountUSD:usd,fx:cur==='USD'?1:cur==='LBP'?icRateLL():rate(cur),note:String(r.note||'').trim().slice(0,200),void:false};
  db.ownerDraws=db.ownerDraws||[];db.ownerDraws.push(rec);
  try{recordAuditV19('مسحوب مالك',rec.note||'—',fmt(rec.amountOrig,2)+' '+cur+' ≈ $'+fmt(usd,2))}catch(e){dbgWarn('ignored',e)}
  saveDB();draw();message('✔ سُجّل مسحوب المالك: '+icDual(usd));return rec;
};
window.icVoidOwnerDraw=async function(id){
  const d=(db.ownerDraws||[]).find(x=>x.id===id);if(!d||d.void)return false;
  if(!(await uiConfirm('إلغاء هذا المسحوب؟ يبقى ظاهراً مشطوباً في السجل ولا يُحذف.',{danger:true,okText:'إلغاء المسحوب'})))return false;
  d.void=true;d.voidAt=today();
  try{recordAuditV19('إلغاء مسحوب مالك',d.note||'—',fmt(d.amountOrig,2)+' '+d.cur)}catch(e){dbgWarn('ignored',e)}
  saveDB();draw();return true;
};
const st=window.showTab;
if(typeof st==='function')window.showTab=function(id){const r=st.apply(this,arguments);if(id==='ownerdraws')draw();return r};
window.icRenderOwnerDraws=draw;
window.icGuardOwnerFns(['icAddOwnerDraw','icVoidOwnerDraw']);
})();
