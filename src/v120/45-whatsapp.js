// v1.2.0 item 8 — one-click WhatsApp: shared dialog (editable text, wa.me link, copy, print / save as PDF, system share),
// invoice message text and the 📲 button in the saved-invoices list. wa.me carries text only; the PDF comes from the print dialog.
(function(){
'use strict';
const E=s=>escapeHtml(s);
const unitName=l=>l.packName?'عبوة':l.unit==='psc'?'قطعة':(l.unit==='box'?'صندوق':(l.basis==='L'?'لتر':'كغ'));
const dual=(usd,rate)=>icDual(usd,rate);
window.icWaShow=function(text,phone,opts){
  opts=opts||{};const old=document.getElementById('icWaOverlay');if(old)old.remove();
  const ph=icWaPhone(phone||'');
  const ov=document.createElement('div');ov.className='ic-modal-ov';ov.id='icWaOverlay';
  const box=document.createElement('div');box.className='ic-modal';box.setAttribute('role','dialog');
  const h=document.createElement('h3');h.textContent=opts.title||'إرسال عبر واتساب';box.appendChild(h);
  const ta=document.createElement('textarea');ta.id='icWaText';ta.rows=14;ta.style.width='100%';ta.value=text;box.appendChild(ta);
  const info=document.createElement('p');info.className='hint';info.id='icWaInfo';
  info.textContent=ph?('سيُرسل إلى: +'+ph):'لا يوجد رقم هاتف محفوظ — انسخ النص أو اكتب الرقم في واتساب.';box.appendChild(info);
  const act=document.createElement('div');act.className='ic-actions';
  const mk=(id,txt,cls)=>{const b=document.createElement('button');b.id=id;b.type='button';b.className=cls;b.textContent=txt;act.appendChild(b);return b};
  const open_=mk('icWaOpen','📲 فتح واتساب','primary'),copy=mk('icWaCopy','📋 نسخ','soft');
  if(typeof opts.print==='function')mk('icWaPrint','🖨 طباعة / حفظ PDF','soft').addEventListener('click',()=>opts.print());
  if(navigator.share)mk('icWaShare','↗ مشاركة','soft').addEventListener('click',()=>{navigator.share({text:ta.value}).catch(()=>{})});
  const close=mk('icWaClose','إغلاق','soft');
  box.appendChild(act);ov.appendChild(box);document.body.appendChild(ov);
  open_.addEventListener('click',()=>{window.open('https://wa.me/'+ph+'?text='+encodeURIComponent(ta.value),'_blank');if(typeof opts.onSent==='function')opts.onSent()});
  copy.addEventListener('click',()=>{try{if(navigator.clipboard)navigator.clipboard.writeText(ta.value)}catch(e){dbgWarn('ignored',e)}message('تم نسخ النص.')});
  close.addEventListener('click',()=>ov.remove());
  return ov;
};
window.icInvoiceWaText=function(inv){
  const r=inv.rate>0?inv.rate:icRateLL();
  const L=(inv.lines||[]).map(l=>'• '+l.name+(l.bonus?' [بونص مجاني]':'')+' — '+fmt(l.qty,2)+' '+unitName(l)+' × $'+fmt(l.priceUSD,2)+' = $'+fmt(l.lineGross,2)).join('\n');
  const out=['*فاتورة مبيعات'+icBrandSfx()+'*','رقم: '+inv.no+' · التاريخ: '+inv.date,'السيد/ة: '+inv.cn+' المحترم/ة','---------------------------',L,'---------------------------'];
  if(inv.discountUSD>0)out.push('الخصم: −'+dual(inv.discountUSD,r));
  if(inv.shipUSD>0)out.push('الشحن: '+dual(inv.shipUSD,r));
  out.push('*الصافي: '+dual(inv.netUSD,r)+'*');
  if(inv.paidUSD>0.005)out.push('المدفوع: '+dual(inv.paidUSD,r));
  if(inv.remainingUSD>0.005)out.push('*المتبقي: '+dual(inv.remainingUSD,r)+'*');
  out.push('---------------------------','شكراً لتعاملكم معنا 🌿');
  return out.join('\n');
};
window.icInvWa=function(id){
  const inv=(db.invoices||[]).find(v=>v.id===id);if(!inv){message('الفاتورة غير موجودة.',false);return null}
  const c=(db.customers||[]).find(x=>x.id===inv.cid);
  try{recordAuditV19('إرسال فاتورة واتساب',inv.no,inv.cn)}catch(e){dbgWarn('ignored',e)}
  return icWaShow(icInvoiceWaText(inv),c&&c.phone,{title:'إرسال الفاتورة '+inv.no+' عبر واتساب',print:()=>icInvPrint(id,'a4')});
};
IC_ACTS.add('icInvWa');
})();
