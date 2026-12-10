// v1.2.0 item 5 — optional euro: top-bar rate, Settings switch, euro in invoices / vouchers / owner draws.
// Rates are stored like every other currency in db.settings.rates (units per 1 USD); the euro field is shown as «1 € = x $».
(function(){
'use strict';
const g=id=>document.getElementById(id);
function cfg(){db.settings=db.settings||{};db.settings.euro=db.settings.euro||{enabled:false,usdPerEur:0,updated:''};return db.settings.euro}
function usdPerEur(){const r=rate('EUR');return r?1/r:0}
function setRate(v){
  const x=num(v);
  if(!(x>=0.2&&x<=5)||!Number.isFinite(x)){message('أدخل سعر اليورو بالدولار (مثلاً 1.08).',false);refresh();return false}
  db.settings.rates=db.settings.rates||{};db.settings.rates.EUR=1/x;
  const c=cfg();c.usdPerEur=x;c.updated=today();
  saveDB();renderAll();
  message('✔ سعر اليورو اليوم: 1 € = '+fmt(x,4)+' $');return true;
}
function setEnabled(on){
  const c=cfg();
  if(on&&!(usdPerEur()>0)){message('أدخل سعر اليورو بالدولار أولاً ثم فعّل اليورو.',false);refresh();return}
  c.enabled=!!on;saveDB();renderAll();
}
/* ---- top bar field ---- */
function topBar(){
  const on=typeof icEuroOn==='function'&&icEuroOn();
  let w=g('fxEurWrap');
  if(!w){
    const ll=document.querySelector('header .fx-top');if(!ll)return;
    w=document.createElement('label');w.className='fx-top';w.id='fxEurWrap';
    const a=document.createElement('span');a.textContent='€ 1 =';
    const i=document.createElement('input');i.id='fxEurTop';i.type='number';i.min='0.01';i.step='any';i.setAttribute('aria-label','سعر اليورو بالدولار');
    const b=document.createElement('span');b.textContent='$';
    w.append(a,i,b);ll.insertAdjacentElement('afterend',w);
    i.addEventListener('change',()=>setRate(i.value));
  }
  w.hidden=!on;w.style.display=on?'':'none';
  const i=g('fxEurTop');
  if(on&&document.activeElement!==i)i.value=String(Math.round(usdPerEur()*10000)/10000);
  const fresh=cfg().updated===today();
  w.classList.toggle('stale',on&&!fresh);
  w.title=fresh?'سعر اليورو محدّث اليوم':'⚠ لم يُحدَّث سعر اليورو اليوم';
}
/* ---- Settings panel ---- */
function panel(){
  const sec=g('settings');if(!sec)return;
  let p=g('icEuroPanel');
  if(!p){
    p=document.createElement('div');p.className='panel';p.id='icEuroPanel';
    const cur=[...sec.children].find(e=>e.classList.contains('panel')&&/العملات وأسعار الصرف/.test(e.textContent.slice(0,60)));
    if(cur)cur.insertAdjacentElement('afterend',p);else sec.appendChild(p);
    p.innerHTML='<h2>€ اليورو (EUR)</h2><p class="hint">اختياري. عند تفعيله يظهر سعره في الشريط العلوي بجانب الليرة، ويصبح متاحاً كعملة دفع في الفواتير وسندات القبض والدفع ومسحوبات المالك، مع تحويل تلقائي إلى الدولار.</p>'
     +'<div class="row" style="align-items:end;gap:14px"><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="icEuroOn"> تفعيل اليورو</label>'
     +'<div class="field" style="margin:0"><label for="icEuroRate">1 يورو = ؟ دولار</label><input id="icEuroRate" type="number" min="0.01" step="any" style="width:140px"></div>'
     +'<button class="primary small" id="icEuroSave" type="button">حفظ السعر</button></div><p class="hint" id="icEuroNote" style="margin-top:8px"></p>';
    g('icEuroOn').addEventListener('change',e=>setEnabled(e.target.checked));
    g('icEuroSave').addEventListener('click',()=>setRate(g('icEuroRate').value));
  }
  g('icEuroOn').checked=!!cfg().enabled;
  if(document.activeElement!==g('icEuroRate'))g('icEuroRate').value=usdPerEur()?String(Math.round(usdPerEur()*10000)/10000):'';
  const e=usdPerEur();
  g('icEuroNote').textContent=e?('1 € = '+fmt(e,4)+' $ ≈ '+fmt(Math.round(e*icRateLL()),0)+' L.L'+(cfg().updated?' · آخر تحديث: '+cfg().updated:'')):'لم يُدخل سعر اليورو بعد.';
}
/* ---- invoice first-payment currency ---- */
function paySelects(){
  const s=g('invPaidCur');if(!s)return;
  const want=icPayCurrencies().map(o=>o[0]);
  if([...s.options].map(o=>o.value).join()===want.join())return;
  const keep=s.value;s.innerHTML='';
  icPayCurrencies().forEach(o=>{const op=document.createElement('option');op.value=o[0];op.textContent=o[0]==='USD'?'$':o[0]==='LBP'?'L.L':'€';s.appendChild(op)});
  s.value=want.includes(keep)?keep:'USD';
}
function refresh(){try{topBar();panel();paySelects()}catch(e){console.warn('v120 currency',e)}}
/* every amount shown as «$ · L.L» also gets «· €» when the euro is on */
const dual=window.icDual;
if(typeof dual==='function')window.icDual=function(usd,r){let s=dual.apply(this,arguments);if(icEuroOn()&&Number.isFinite(usd))s+=' · €'+fmt(usd*rate('EUR'),2);return s};
const ra=window.renderAll;
if(typeof ra==='function')window.renderAll=function(){const r=ra.apply(this,arguments);refresh();return r};
const st=window.showTab;
if(typeof st==='function')window.showTab=function(id){const r=st.apply(this,arguments);if(id==='settings'||id==='invoice')refresh();return r};
window.icEuro={setRate:setRate,setEnabled:setEnabled,usdPerEur:usdPerEur,refresh:refresh};
refresh();
})();
