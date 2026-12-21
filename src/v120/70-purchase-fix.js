// v1.2.0 — correcting / cancelling purchase orders (owner only).
// A received order is never deleted: it is marked «ملغى», its stock is taken back from the lot it created, the supplier ledger gets a
// reversing entry, the material price is re-derived from the latest valid received order, and everything is written to the audit log.
(function(){
'use strict';
const g=id=>document.getElementById(id);
const E=s=>escapeHtml(s);
const R9=x=>Math.round(x*1e9)/1e9;
const poById=id=>(db.pos||[]).find(o=>o.id===id);
const matOf=o=>(db.materials||[]).find(m=>m.id===o.mid);
/* ---------- can this received order be cancelled? ---------- */
function check(id){
  const o=poById(id);
  if(!o)return {ok:false,msg:'أمر الشراء غير موجود.'};
  if(o.st==='cancelled')return {ok:false,msg:'هذا الأمر ملغى سابقاً.'};
  if(o.st!=='received'&&o.st!=='partial')return {ok:false,msg:'الأمر غير مستلم؛ استعمل «تعديل» أو «حذف».'};
  const q=icPoRcvQty(o),m=matOf(o);
  if(num(o.returned)>1e-9)return {ok:false,o:o,msg:'عليه مرتجع شراء ('+fmt(num(o.returned),3)+' '+unitLabel(o.unit)+')؛ لا يمكن إلغاؤه كاملاً. أبقِ المرتجع كما هو أو صحّح المبلغ بسند مع المورد.'};
  if(!m)return {ok:false,o:o,msg:'المادة محذوفة من النظام؛ لا يمكن عكس المخزون.'};
  const lots=m.lots||[];
  // every receipt of this order created (or topped up) a lot; the quantity of each must still be there
  const rc=icPoRcv(o),keyOf=l=>(l.lot||'')+'\u0000'+String(l.exp||'');
  const hasLots=rc.length>0&&rc.every(l=>l.lot);
  const need={};rc.forEach(l=>{need[keyOf(l)]=R9((need[keyOf(l)]||0)+num(l.qty))});
  let own=null,lotQty=0;
  if(hasLots){own=[];lotQty=0;
    Object.keys(need).forEach(k=>{const ls=lots.filter(l=>keyOf(l)===k),have=ls.reduce((a,l)=>a+(num(l.qty)||0),0);own.push({lots:ls,need:need[k],have:have});lotQty+=Math.min(have,need[k])});
    lotQty=R9(lotQty);
  }else lotQty=lots.reduce((a,l)=>a+(num(l.qty)||0),0);
  const stock=num(m.stock)||0,avail=Math.min(lotQty,stock);
  if(q>avail+1e-9)return {ok:false,o:o,m:m,avail:avail,msg:'لا يمكن الإلغاء: المتاح حالياً '+fmt(Math.max(0,avail),3)+' '+unitLabel(o.unit)+' من أصل '+fmt(q,3)+' مستلمة؛ استُهلك '+fmt(Math.max(0,q-avail),3)+' منها (في التصنيع أو غيره).'};
  return {ok:true,o:o,m:m,avail:avail,own:own};
}
/* ---------- latest valid received order for a material (excluding one) ---------- */
function latestValid(mid,exceptId){
  let best=null,bi=-1;
  (db.pos||[]).forEach((p,i)=>{if(p.id===exceptId||p.mid!==mid||(p.st!=='received'&&p.st!=='partial'))return;
    if(!best||String(p.date)>String(best.date)||(String(p.date)===String(best.date)&&i>bi)){best=p;bi=i}});
  return best;
}
/* ---------- the cancellation itself ---------- */
window.icPoCancel=function(id,opt){
  opt=opt||{};const reason=String(opt.reason||'').trim().slice(0,200);
  if(!reason){message('اكتب سبب الإلغاء.',false);return null}
  const c=check(id);if(!c.ok){message(c.msg,false);return null}
  const o=c.o,m=c.m,q=icPoRcvQty(o),val=R9(q*num(o.usd));
  // 1) stock: take the quantity back from the lot this order created (oldest-expiry fallback for orders received before lots were recorded)
  if(c.own){c.own.forEach(g=>{let rem=g.need;g.lots.forEach(l=>{if(rem<=1e-12)return;const t=Math.min(num(l.qty)||0,rem);l.qty=R9((num(l.qty)||0)-t);rem=R9(rem-t)})});m.lots=(m.lots||[]).filter(l=>(num(l.qty)||0)>1e-9);m.stock=R9(Math.max(0,(num(m.stock)||0)-q))}
  else icTakeFromLots(m,q);
  // 2) price: only re-derive when this order is what the material price currently comes from
  let priceNote='السعر لم يتأثر (لم يعد من هذا الأمر)';
  const cur=materialUnitCostUSD(m);
  if(cur!==null&&Math.abs(cur-num(o.usd))<1e-9){
    const prev=latestValid(o.mid,o.id);
    if(prev){m.price=prev.usd;m.currency='USD';m.packQty=1;m.priceStatus='confirmed';priceNote='أُعيد السعر إلى '+fmt(prev.usd,4)+'$ من آخر أمر مستلم ('+prev.date+')'}
    else if(o.prev&&o.prev.price!==undefined){m.price=o.prev.price;m.currency=o.prev.currency;m.packQty=o.prev.packQty;m.priceStatus=o.prev.priceStatus;if(o.prev.supplier===''&&m.supplier===o.sn)m.supplier='';priceNote='لا يوجد أمر مستلم آخر؛ أُعيد السعر السابق قبل هذا الأمر'}
    else{m.priceStatus='estimated';priceNote='لا يوجد أمر مستلم آخر ولا سعر سابق محفوظ؛ وُسم سعر المادة «تقديري» — راجعه يدوياً'}
  }
  // 3) the order stays in the table, flagged; the supplier ledger gets the reversing entry from this record
  o.st='cancelled';
  o.cancel={date:today(),reason:reason,qty:q,amountUSD:val,by:(typeof icCurrentRole==='function'?icCurrentRole():''),price:priceNote};
  const bal=icSupBalance(o.sid).balance;
  try{recordAuditV19('إلغاء أمر شراء مستلم',o.sn,o.mn+' × '+fmt(q,3)+' = $'+fmt(val,2)+' — السبب: '+reason+' — '+priceNote)}catch(e){dbgWarn('ignored',e)}
  saveDB();renderAll();
  message('✔ أُلغي أمر الشراء: خُصمت '+fmt(q,3)+' '+unitLabel(o.unit)+' من '+m.name+' وعُكس $'+fmt(val,2)+' من حساب '+o.sn+' (الرصيد الآن '+icDual(bal)+'). '+priceNote+'.');
  return {po:o,balance:bal,priceNote:priceNote};
};
/* ---------- cancel then re-enter with the right price ---------- */
function reenter(o){
  if(typeof showTab==='function')showTab('buy');
  setTimeout(()=>{
    const sup=g('poSup'),mat=g('poMat'),q=g('poQty'),pr=g('poPrice');if(!sup||!mat)return;
    sup.value=o.sid;mat.value=o.mid;q.value=String(o.qty);
    const fx=rate(disp())||1;pr.value=String(Math.round(num(o.usd)*fx*1e6)/1e6);
    window.__poEditId=null;paintForm();
    try{g('poSaveBtn').scrollIntoView({block:'center'})}catch(e){dbgWarn('ignored',e)}
    pr.focus();pr.select&&pr.select();
    message('عُدّل المخزون والحساب. صحّح السعر في النموذج ثم اضغط «إنشاء أمر الشراء».');
  },50);
}
/* ---------- dialog ---------- */
window.icPoCancelOpen=function(id){
  const c=check(id),o=c.o||poById(id);
  if(!o){message(c.msg,false);return}
  const old=g('icPoCnOv');if(old)old.remove();
  const ov=document.createElement('div');ov.className='ic-modal-ov';ov.id='icPoCnOv';
  const box=document.createElement('div');box.className='ic-modal';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.style.maxWidth='520px';
  const oq=icPoRcvQty(o),val=oq*num(o.usd);
  box.innerHTML='<h3 style="margin:0 0 8px">إلغاء / تصحيح أمر شراء مستلم</h3>'
   +'<table style="width:100%;margin-bottom:8px"><tbody>'
   +'<tr><th style="text-align:right">المادة</th><td>'+E(o.mn)+'</td></tr>'
   +'<tr><th style="text-align:right">المورد</th><td>'+E(o.sn)+'</td></tr>'
   +'<tr><th style="text-align:right">'+(o.st==='partial'?'المستلم فعلياً (من '+fmt(num(o.qty),3)+')':'الكمية')+'</th><td>'+fmt(oq,3)+' '+unitLabel(o.unit)+'</td></tr>'
   +'<tr><th style="text-align:right">سعر الوحدة</th><td dir="ltr">$'+fmt(num(o.usd),4)+'</td></tr>'
   +'<tr><th style="text-align:right">الإجمالي</th><td><b>'+icDual(val)+'</b></td></tr>'
   +(o.lot?'<tr><th style="text-align:right">التشغيلة</th><td dir="ltr">'+E(o.lot)+'</td></tr>':'')
   +'</tbody></table>'
   +(c.ok?'<p class="hint" style="margin:0 0 8px">سيُخصم '+fmt(oq,3)+' '+unitLabel(o.unit)+' من المخزون، ويُعكس المبلغ من حساب المورد بقيد عكسي، ويُعاد حساب سعر المادة. يبقى الأمر في الجدول بحالة «ملغى».</p>'
      :'<p class="notice" id="icPoCnErr" style="margin:0 0 8px;color:#b91c1c">'+E(c.msg)+'</p>')
   +'<div class="field"><label for="icPoCnReason">سبب الإلغاء (إجباري)</label><input id="icPoCnReason" maxlength="200" autocomplete="off"'+(c.ok?'':' disabled')+'></div>'
   +'<div class="ic-actions" style="flex-wrap:wrap"><button class="danger" id="icPoCnOk" type="button"'+(c.ok?'':' disabled')+'>تأكيد الإلغاء</button>'
   +'<button class="primary" id="icPoCnRe" type="button"'+(c.ok?'':' disabled')+'>إلغاء وإعادة إدخال بالسعر الصحيح</button>'
   +'<button class="soft" id="icPoCnBack" type="button">رجوع</button></div>';
  ov.appendChild(box);document.body.appendChild(ov);
  const close=()=>{document.removeEventListener('keydown',onKey,true);ov.remove()};
  const onKey=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}};
  document.addEventListener('keydown',onKey,true);
  const go=again=>{const r=g('icPoCnReason').value.trim();if(!r){message('اكتب سبب الإلغاء.',false);g('icPoCnReason').focus();return}
    const snap=Object.assign({},o);const res=window.icPoCancel(id,{reason:r});if(res){close();if(again)reenter(snap)}};
  g('icPoCnOk').addEventListener('click',()=>go(false));
  g('icPoCnRe').addEventListener('click',()=>go(true));
  g('icPoCnBack').addEventListener('click',close);
  ov.addEventListener('click',e=>{if(e.target===ov)close()});
  setTimeout(()=>{const f=g('icPoCnReason');if(f&&!f.disabled)f.focus();else g('icPoCnBack').focus()},0);
};
/* ---------- edit an open (unreceived) order ---------- */
window.editPO=function(id){
  const o=poById(id);if(!o||o.st!=='open'){message('لا يمكن تعديل أمر مستلم؛ استعمل «إلغاء / تصحيح».',false);return}
  window.__poEditId=id;
  const sup=g('poSup'),mat=g('poMat');if(!sup)return;
  sup.value=o.sid;mat.value=o.mid;g('poQty').value=String(o.qty);
  const fx=rate(disp())||1;g('poPrice').value=String(Math.round(num(o.usd)*fx*1e6)/1e6);
  paintForm();
  try{g('poSaveBtn').scrollIntoView({block:'center'})}catch(e){dbgWarn('ignored',e)}
  g('poQty').focus();
};
function paintForm(){
  const btn=g('poSaveBtn');if(!btn)return;
  const editing=!!(window.__poEditId&&poById(window.__poEditId)&&poById(window.__poEditId).st==='open');
  if(!editing)window.__poEditId=null;
  btn.textContent=editing?'حفظ تعديل أمر الشراء':'إنشاء أمر الشراء';
  let c=g('poEditCancel');
  if(editing&&!c){c=document.createElement('button');c.className='soft';c.id='poEditCancel';c.type='button';c.textContent='إلغاء التعديل';c.addEventListener('click',()=>{window.__poEditId=null;g('poQty').value='';g('poPrice').value='';paintForm()});btn.insertAdjacentElement('afterend',c)}
  if(!editing&&c)c.remove();
}
/* ---------- close a partially received order on what arrived ---------- */
window.icPoCloseShort=async function(id){
  const o=poById(id);if(!o||o.st!=='partial'){message('هذا الأمر ليس مستلماً جزئياً.',false);return}
  const got=icPoRcvQty(o),left=R9(num(o.qty)-got);
  if(!(await uiConfirm('إغلاق الأمر على ما استُلم؟\n'+o.mn+' — '+o.sn+'\nالمطلوب '+fmt(o.qty,3)+' · المستلم '+fmt(got,3)+' · المتبقي الذي لن يصل '+fmt(left,3)+' '+unitLabel(o.unit)+'\nيصبح الأمر «مكتمل» بالكمية المستلمة فقط ولا يتغيّر المخزون ولا حساب المورد.',{okText:'إغلاق على المستلم'})))return;
  o.orderQty=num(o.qty);o.qty=got;o.st='received';o.closedShort={date:today(),left:left};
  try{recordAuditV19('إغلاق أمر شراء على المستلم',o.sn,o.mn+' — المستلم '+fmt(got,3)+' من '+fmt(o.orderQty,3))}catch(e){dbgWarn('ignored',e)}
  saveDB();renderAll();message('أُغلق الأمر على '+fmt(got,3)+' '+unitLabel(o.unit)+' (لن يصل '+fmt(left,3)+').');
};
window.icGuardOwnerFns(['editPO','icPoCancel','icPoCancelOpen','icPoCloseShort']);
const rb=window.renderBuy;
if(typeof rb==='function')window.renderBuy=function(){const r=rb.apply(this,arguments);paintForm();return r};
window.icPoCheck=check;
})();
