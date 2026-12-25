// v1.4.0 phase 9 — the quick command bar (Ctrl+K, or the «بحث وأوامر» button) now also finds customers, invoice numbers, products, quotes
// and (owner) suppliers / purchase orders, and offers one-key actions: new invoice, new quotation, new purchase order. 100% offline.
(function(){
'use strict';
const g=id=>document.getElementById(id);
const isOwner=()=>typeof icCurrentRole!=='function'||icCurrentRole()==='owner';
const digits=s=>String(s||'').replace(/\D/g,'');
function flash(row){if(!row)return;try{row.scrollIntoView({block:'center'})}catch(e){dbgWarn('ignored',e)}row.style.outline='3px solid #2563eb';setTimeout(()=>{row.style.outline=''},2500)}
/* find the table row whose action button carries this record id */
function rowFor(tbodyId,id){const tb=g(tbodyId);if(!tb)return null;let hit=null;
  tb.querySelectorAll('tr').forEach(tr=>{if(hit)return;tr.querySelectorAll('[data-args]').forEach(b=>{if(hit)return;try{if(JSON.parse(b.dataset.args)[0]===id)hit=tr}catch(e){dbgWarn('ignored',e)}});if(!hit&&tr.querySelector('[data-q="'+id+'"]'))hit=tr});
  return hit}
window.icPalExtra=function(nq,match,push,norm){
  const own=isOwner();
  /* quick actions: shown for an empty query and whenever they match */
  const acts=[
    {label:'فاتورة جديدة',run:()=>{showTab('invoice');if(typeof icInvReset==='function')icInvReset();const c=g('invCust');if(c)c.focus()}},
    {label:'عرض سعر جديد',run:()=>{showTab('quotes');if(window.icQuotesUI)window.icQuotesUI.reset()}},
    {label:'البيع السريع (بطاقات)',run:()=>{showTab('invoice');const p=g('icPos'),t=g('icPosToggle');if(t&&p&&p.hidden)t.click()}}
  ];
  if(own)acts.push({label:'أمر شراء جديد',run:()=>{showTab('buy');const s=g('poSup');if(s)s.focus()}});
  const aa=[];acts.forEach(a=>{const s=match(a.label);if(s)aa.push({label:a.label,score:s+1,run:a.run,hint:'إجراء سريع'})});
  push('إجراءات سريعة',aa,4);
  if(!nq)return;
  const nd=digits(nq);
  /* customers: name or phone */
  const cs=[];(db.customers||[]).forEach(c=>{let s=match(c.name||'');if(!s&&nd.length>=3&&digits(c.phone).indexOf(nd)>-1)s=1;if(!s)return;
    let bal='';try{const b=icCustBalance(c.id).balance;bal=b>0.005?'عليه $'+fmt(b,2):''}catch(e){dbgWarn('ignored',e)}
    cs.push({label:c.name,score:s,hint:'فاتورة لهذا الزبون'+(bal?' · '+bal:''),run:()=>{showTab('invoice');if(typeof icInvReset==='function')icInvReset();const e=g('invCust');if(e){e.value=c.id;e.dispatchEvent(new Event('change',{bubbles:true}));if(typeof icInvRecalc==='function')icInvRecalc()}}})});
  push('الزبائن',cs,6);
  /* invoices: number or customer */
  const is=[];(db.invoices||[]).slice().reverse().forEach(v=>{const s=Math.max(match(v.no||''),match((v.cn||'')+' '+(v.no||'')));if(!s)return;
    is.push({label:v.no+' — '+(v.cn||''),score:s,hint:v.date+' · $'+fmt(v.netUSD,2)+(v.cancelled?' · ملغاة':''),run:()=>{showTab('invoice');if(typeof icInvList==='function')icInvList();setTimeout(()=>flash(rowFor('invList',v.id)),60)}})});
  push('الفواتير',is,6);
  /* products */
  const ps=[];(db.formulas||[]).forEach(f=>{if(f.referenceOnly)return;const s=match(f.name||'');if(!s)return;
    const has=(db.batches||[]).some(b=>b.fid===f.id&&b.st==='released'&&icBatchRemaining(b)>1e-9);if(!has)return;
    ps.push({label:f.name,score:s,hint:'أضف إلى الفاتورة',run:()=>{showTab('invoice');if(typeof icInvInit==='function')icInvInit();if(typeof icInvAddProduct==='function')icInvAddProduct(f.id,'base',1)}})});
  push('منتجات جاهزة للبيع',ps,6);
  /* quotes */
  const qs=[];(db.quotes||[]).slice().reverse().forEach(q=>{if(q.status==='void')return;const s=Math.max(match(q.no||''),match((q.cn||'')+' '+(q.no||'')));if(!s)return;
    qs.push({label:q.no+' — '+(q.cn||''),score:s,hint:q.date+' · $'+fmt(q.netUSD,2),run:()=>{showTab('quotes');setTimeout(()=>flash(rowFor('qtList',q.id)),60)}})});
  push('عروض الأسعار',qs,5);
  if(own){
    const ss=[];(db.suppliers||[]).forEach(s0=>{const s=match(s0.name||'');if(s)ss.push({label:s0.name,score:s,hint:'مورد',run:()=>{showTab('buy');const e=g('poSup');if(e){e.value=s0.id;e.dispatchEvent(new Event('change',{bubbles:true}))}}})});
    push('الموردون',ss,5);
    const os=[];(db.pos||[]).slice().reverse().forEach(o=>{const s=Math.max(match((o.sn||'')+' '+(o.mn||'')),o.supInv?match(o.supInv):0);if(!s)return;
      os.push({label:(o.mn||'')+' — '+(o.sn||''),score:s,hint:o.date+(o.supInv?' · فاتورة '+o.supInv:'')+' · $'+fmt(num(o.qty)*num(o.usd),2),run:()=>{showTab('buy');setTimeout(()=>flash(rowFor('poBody',o.id)),60)}})});
    push('أوامر الشراء',os,5);
  }
};
})();
