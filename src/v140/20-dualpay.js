// v1.4.0 phase 2 — payment in two currencies (USD + L.L, or with EUR) on the invoice and the quick POS, with the change worked out
// automatically and recorded per currency. Accounting stays in USD (paidUSD / sale.paid); the invoice also keeps what really moved
// in the cash drawer per currency: payParts (received), change (given back) and cashByCur (net, signed).
(function(){
'use strict';
const g=i=>document.getElementById(i);
const R2=x=>Math.round(x*100)/100,R9=x=>Math.round(x*1e9)/1e9;
const lbl=c=>c==='LBP'?'L.L':c==='EUR'?'€':'$';
const fmtC=(a,c)=>(c==='LBP'?fmt(Math.round(a),0):fmt(R2(a),2))+' '+lbl(c);
const isOwner=()=>typeof icCurrentRole!=='function'||icCurrentRole()==='owner';
/* amount typed in currency `cur` → {cur,amount,usd}; null when empty / no rate */
function part(amtId,curId){const el=g(amtId),ce=g(curId);if(!el||!ce)return null;const a=num(el.value)||0;if(!(a>0))return null;const usd=icToUSD(a,ce.value);return usd===null?null:{cur:ce.value,amount:a,usd:usd}}
function fromUSD(usd,cur){const x=cur==='LBP'?usd*icRateLL():cur==='EUR'?usd*(rate('EUR')||1):usd;return cur==='LBP'?Math.round(x/1000)*1000:R2(x)}
/* what the customer handed over, the change and the shortfall for an invoice of `net` USD */
window.icTender=function(net){
  const parts=[part('invPaid','invPaidCur')];
  if(!window.__icDistBusy)parts.push(part('invPaid2','invPaidCur2'));
  const ps=parts.filter(Boolean);
  const usd=R9(ps.reduce((a,x)=>a+x.usd,0));
  const out={parts:ps,usd:usd,changeUSD:0,change:null,short:false};
  if(!ps.length||window.__icDistBusy)return out;
  if(usd>net+0.005){
    out.changeUSD=R9(usd-net);
    const sel=g('invChangeCur');let cur=sel&&sel.value;
    if(!cur||!icPayCurrencies().some(o=>o[0]===cur))cur=ps.some(x=>x.cur==='LBP')?'LBP':ps[ps.length-1].cur;
    const amt=fromUSD(out.changeUSD,cur);
    out.change=amt>0?{cur:cur,amount:amt,usd:out.changeUSD}:null;
  }else if(usd<net-0.005){
    /* cash mode with a left-over amount that nobody typed (e.g. filled by «edit invoice»): ignored, exactly as before v1.4.0 */
    const pm=g('invPayMode');
    if(pm&&pm.value==='cash'&&!window.__icTenderTouched)return {parts:[],usd:0,changeUSD:0,change:null,short:false,ignored:true};
    out.short=true;
  }
  return out;
};
/* net movement per currency of one tender: received − change */
function cashOf(t){const m={};t.parts.forEach(x=>{m[x.cur]=R9((m[x.cur]||0)+x.amount)});if(t.change)m[t.change.cur]=R9((m[t.change.cur]||0)-t.change.amount);return m}
/* ---- UI ---- */
function opts(sel,withAuto){
  const want=(withAuto?['']:[]).concat(icPayCurrencies().map(o=>o[0]));
  if(!sel||[...sel.options].map(o=>o.value).join()===want.join())return;
  const keep=sel.value;sel.innerHTML=want.map(k=>'<option value="'+k+'">'+(k===''?'تلقائي':lbl(k))+'</option>').join('');
  sel.value=want.includes(keep)?keep:(withAuto?'':sel.dataset.def||'USD');
}
function build(){
  const f=g('invPaid');if(!f||g('icTenderBox'))return;
  const fld=f.closest('.field');if(!fld)return;
  fld.insertAdjacentHTML('afterend','<div id="icTenderBox" style="grid-column:1/-1">'
   +'<div class="row" style="gap:8px;flex-wrap:wrap;align-items:end">'
   +'<div class="field" style="flex:1;min-width:190px"><label for="invPaid2">دفعة ثانية بعملة أخرى (اختياري)</label><div class="row"><input id="invPaid2" type="number" min="0" step="any" value="0"><select id="invPaidCur2" data-def="LBP" style="width:80px"></select></div></div>'
   +'<div class="field" style="min-width:150px"><label for="invChangeCur">عملة الباقي للزبون</label><select id="invChangeCur"></select></div></div>'
   +'<div id="icTenderInfo" class="notice hidden" style="margin-top:6px"></div></div>');
  ['invPaid','invPaid2'].forEach(i=>{const e=g(i);if(e)e.addEventListener('input',()=>{window.__icTenderTouched=true})});
  ['invPaid2','invPaidCur2','invChangeCur'].forEach(i=>{const e=g(i);['input','change'].forEach(ev=>e.addEventListener(ev,()=>{try{icInvRecalc()}catch(x){dbgWarn('dualpay',x)}}))});
  sync();
}
function sync(){opts(g('invPaidCur2'),false);opts(g('invChangeCur'),true);if(g('invPaidCur2')&&!g('invPaidCur2').dataset.set){g('invPaidCur2').value='LBP';g('invPaidCur2').dataset.set='1'}}
function info(c){
  const box=g('icTenderInfo');if(!box)return;
  const lab=document.querySelector('label[for="invPaid"]');
  if(lab)lab.textContent=c.payMode==='cash'?'المستلم من الزبون (اختياري — لحساب الباقي)':'الدفعة الأولى المدفوعة الآن';
  const t=c.tender;
  if(!t||!t.parts.length){box.classList.add('hidden');box.innerHTML='';return}
  const rec=t.parts.map(x=>fmtC(x.amount,x.cur)).join(' + ');
  let h='<b>المستلم:</b> '+rec+' = <b>$'+fmt(R2(t.usd),2)+'</b>';
  if(t.change)h+=' · <b>الباقي للزبون:</b> <span class="ic-ok">'+fmtC(t.change.amount,t.change.cur)+'</span> <small class="hint">(≈ $'+fmt(R2(t.change.usd),2)+')</small>';
  else if(t.short){const rest=R2(c.net-t.usd);h+=' · '+(c.payMode==='cash'?'<span class="ic-bad">أقل من إجمالي الفاتورة بـ $'+fmt(rest,2)+' — اختر «على الحساب» أو أكمل المبلغ</span>':'المتبقي على الزبون: <b>$'+fmt(rest,2)+'</b>')}
  box.classList.remove('hidden');box.innerHTML=h;
}
const rc=window.icInvRecalc;
window.icInvRecalc=function(){sync();const c=rc.apply(this,arguments);try{info(c)}catch(e){dbgWarn('dualpay info',e)}return c};
const rs=window.icInvReset;
window.icInvReset=function(){window.__icTenderTouched=false;const r=rs.apply(this,arguments);['invPaid2'].forEach(i=>{if(g(i))g(i).value='0'});if(g('invChangeCur'))g('invChangeCur').value='';try{info(icInvCompute())}catch(e){dbgWarn('dualpay reset',e)}return r};
/* ---- save: remember what really changed hands ---- */
const sv=window.icInvSave;
window.icInvSave=async function(){
  let t=null,mode='';
  try{const c=icInvCompute();t=c.tender;mode=c.payMode}catch(e){dbgWarn('dualpay pre',e)}
  if(t&&t.parts.length&&mode==='cash'&&t.short){message('المبلغ المستلم أقل من إجمالي الفاتورة. أكمل المبلغ أو اختر «على الحساب (آجل)».',false);return null}
  const inv=await sv.apply(this,arguments);
  if(inv&&t&&t.parts.length){
    inv.payParts=t.parts.map(x=>({cur:x.cur,amount:R9(x.amount),usd:R9(x.usd)}));
    inv.change=t.change?{cur:t.change.cur,amount:t.change.amount,usd:R9(t.change.usd)}:null;
    inv.cashByCur=cashOf(t);inv.fx={LBP:icRateLL(),EUR:rate('EUR')||0};
    saveDB();
  }
  return inv;
};
/* ---- editing a saved invoice shows the original tender again ---- */
const eo=window.icInvEditOpen;
if(typeof eo==='function')window.icInvEditOpen=function(id){
  const r=eo.apply(this,arguments);
  try{const inv=(db.invoices||[]).find(v=>v.id===id);
    if(r&&inv&&Array.isArray(inv.payParts)&&inv.payParts.length){const [a,b]=inv.payParts;
      g('invPaidCur').value=a.cur;g('invPaid').value=String(a.amount);
      g('invPaid2').value=b?String(b.amount):'0';if(b)g('invPaidCur2').value=b.cur;
      g('invChangeCur').value=inv.change?inv.change.cur:'';icInvRecalc()}}catch(e){dbgWarn('dualpay edit',e)}
  return r};
/* ---- the cash drawer per currency (owner) ---- */
window.icCashByCurrency=function(){
  const t={USD:0,LBP:0,EUR:0},add=(c,a)=>{c=c||'USD';t[c]=R9((t[c]||0)+a)};
  (db.invoices||[]).forEach(v=>{if(v.cancelled)return;if(v.cashByCur)Object.keys(v.cashByCur).forEach(c=>add(c,v.cashByCur[c]));else add('USD',num(v.paidUSD))});
  (db.customerReceipts||[]).forEach(r=>add(r.cur,r.amountOrig!==undefined?num(r.amountOrig):num(r.amountUSD)));
  (db.supplierReceipts||[]).forEach(r=>add(r.cur,r.amountOrig!==undefined?num(r.amountOrig):num(r.amountUSD)));
  (db.supplierPayments||[]).forEach(r=>add(r.cur,-(r.amountOrig!==undefined?num(r.amountOrig):num(r.amountUSD))));
  (db.customerPayouts||[]).forEach(r=>add(r.cur,-(r.amountOrig!==undefined?num(r.amountOrig):num(r.amountUSD))));
  (db.ownerDraws||[]).filter(d=>!d.void).forEach(d=>add(d.cur,-(d.amountOrig!==undefined?num(d.amountOrig):num(d.amountUSD))));
  (db.expensesList||[]).forEach(x=>add('USD',-(num(x.amt)||0)));
  return t;
};
const pe=window.icPlExtended;
window.icPlExtended=function(){const r=pe.apply(this,arguments);
  try{const box=document.getElementById('plStatementBox');if(!box||!isOwner())return r;const o=box.querySelector('#icCashCur');if(o)o.remove();
    const t=window.icCashByCurrency(),cs=icPayCurrencies().map(x=>x[0]);
    box.insertAdjacentHTML('beforeend','<div id="icCashCur" class="table-wrap" style="margin-top:10px"><table><thead><tr><th>الصندوق حسب العملة (ما دخل وخرج فعلاً)</th><th>الرصيد</th></tr></thead><tbody>'
      +cs.map(c=>'<tr><td>'+({USD:'دولار $',LBP:'ليرة لبنانية L.L',EUR:'يورو €'})[c]+'</td><td><b class="'+(t[c]<0?'ic-bad':'')+'">'+fmtC(t[c],c)+'</b></td></tr>').join('')
      +'</tbody></table><p class="hint">يُجمع من فواتير وسندات وسحوبات سُجّلت بعملتها. الفواتير القديمة بلا تفصيل تُحسب بالدولار، والمصاريف بالدولار.</p></div>')}catch(e){dbgWarn('cash by cur',e)}
  return r};
/* invoice list: how it was paid */
const il=window.icInvList;
if(typeof il==='function')window.icInvList=function(){const r=il.apply(this,arguments);
  try{const tb=g('invList');if(tb)tb.querySelectorAll('tr').forEach(tr=>{if(tr.querySelector('.ic-pp'))return;const b=tr.querySelector('[data-act="icInvPrint"]');if(!b)return;let id;try{id=JSON.parse(b.dataset.args)[0]}catch(e){return}
    const v=(db.invoices||[]).find(x=>x.id===id);if(!v||!v.payParts||!v.payParts.length||!tr.cells[0])return;
    tr.cells[0].insertAdjacentHTML('beforeend','<br><small class="hint ic-pp">دُفع: '+v.payParts.map(x=>fmtC(x.amount,x.cur)).join(' + ')+(v.change?' · الباقي '+fmtC(v.change.amount,v.change.cur):'')+'</small>')})}catch(e){dbgWarn('pp list',e)}
  return r};
function boot(){try{build();sync()}catch(e){dbgWarn('dualpay boot',e)}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
