// v1.4.0 phase 4 — proactive alerts on the home page, 100% offline: late-paying customers (oldest first, with a polite WhatsApp
// reminder), slow-moving stock, and (owner only) the best 5 products by sales and by profit over the last 30 days.
(function(){
'use strict';
const g=id=>document.getElementById(id);
const E=s=>escapeHtml(s);
const R2=x=>Math.round(x*100)/100;
const isOwner=()=>typeof icCurrentRole!=='function'||icCurrentRole()==='owner';
const cfg=()=>{db.settings=db.settings||{};const c=db.settings.insights=db.settings.insights||{};
  if(!(num(c.overdueDays)>0))c.overdueDays=15;if(!(num(c.slowDays)>0))c.slowDays=90;return c};
const daysBetween=(a,b)=>Math.max(0,Math.floor((new Date(b)-new Date(a))/864e5));
/* customers whose unpaid invoices are older than `days`, oldest first */
window.icOverdueCustomers=function(days,asOf){
  days=num(days)>0?num(days):cfg().overdueDays;const ref=asOf||today();const out=[];
  (db.customers||[]).forEach(cu=>{
    try{icEnsurePaid0(cu.id)}catch(e){dbgWarn('ignored',e)}
    const items=(db.sales||[]).filter(s=>s.cid===cu.id).map(s=>({date:s.date,due:num(s.rev)-(s.paid!==undefined?num(s.paid):num(s.rev))})).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
    const b=icCustBalance(cu.id);let credit=b.unapplied-b.payouts;
    items.forEach(x=>{if(x.due<0){credit+=-x.due;x.due=0}});
    items.forEach(x=>{if(x.due>0&&credit>0){const t=Math.min(x.due,credit);x.due-=t;credit-=t}});
    let total=0,over=0,oldest='';
    items.forEach(x=>{if(!(x.due>1e-9))return;total+=x.due;if(!oldest)oldest=x.date;if(daysBetween(x.date,ref)>days)over+=x.due});
    if(over>0.005)out.push({cid:cu.id,name:cu.name,phone:cu.phone||'',total:R2(total),over:R2(over),oldest:oldest,days:daysBetween(oldest,ref),reminded:cu.remindedAt||''});
  });
  return out.sort((a,b)=>String(a.oldest).localeCompare(String(b.oldest)));
};
window.icOverdueText=function(r){
  const rr=icRateLL();
  return '*تذكير بالرصيد المستحق'+icBrandSfx()+'*\nالسيد/ة: '+r.name+' المحترم/ة\nتحية طيبة،\nنودّ تذكيركم بلطف بأن رصيدكم المستحق لدينا هو '+icDual(r.total,rr)+'، وأقدم فاتورة غير مسددة بتاريخ '+r.oldest+'.\nنرجو التكرم بالتسديد في أقرب فرصة، وإن سبق أن سددتم فنعتذر عن الإزعاج ونشكر لكم تعاملكم الكريم 🌿';
};
window.icOverdueRemind=function(cid){
  const r=window.icOverdueCustomers(cfg().overdueDays).find(x=>x.cid===cid);if(!r){message('لا يوجد رصيد متأخر لهذا الزبون.',false);return null}
  try{recordAuditV19('تذكير دفع واتساب',r.name,'$'+fmt(r.total,2))}catch(e){dbgWarn('ignored',e)}
  return icWaShow(window.icOverdueText(r),r.phone,{title:'تذكير '+r.name+' بالرصيد المستحق',onSent:()=>{const c=(db.customers||[]).find(x=>x.id===cid);if(c){c.remindedAt=today();saveDB();render()}}});
};
/* finished-goods batches that still hold stock but have not moved for `days` */
window.icSlowStock=function(days,asOf){
  days=num(days)>0?num(days):cfg().slowDays;const ref=asOf||today();
  const last={};(db.sales||[]).forEach(s=>{if(s.bid&&num(s.qty)>0&&(!last[s.bid]||s.date>last[s.bid]))last[s.bid]=s.date});
  const out=[];
  (db.batches||[]).forEach(b=>{if(b.st!=='released'&&b.st!==undefined)return;const rem=icBatchRemaining(b);if(!(rem>1e-9))return;
    const since=last[b.id]&&last[b.id]>(b.date||'')?last[b.id]:(b.date||'');if(!since)return;const d=daysBetween(since,ref);
    if(d>=days)out.push({id:b.id,name:b.name,lot:b.lot,rem:rem,basis:b.basis,idle:d,never:!last[b.id]})});
  return out.sort((a,b)=>b.idle-a.idle);
};
/* owner: best products of the last 30 days */
window.icTopProducts=function(n,asOf){
  n=n||5;const ref=asOf||today();const d=new Date(ref);d.setDate(d.getDate()-30);const from=localISO(d);const m={};
  (db.sales||[]).forEach(s=>{if(!s.date||s.date<from||s.date>ref)return;const k=s.name||'—';const o=m[k]=m[k]||{name:k,qty:0,rev:0,profit:0,est:false};
    o.qty+=num(s.qty);o.rev+=num(s.rev);o.profit+=num(s.rev)-(num(s.cost)||0);if(s.costEstimated)o.est=true});
  const all=Object.keys(m).map(k=>m[k]);
  return {from:from,bySales:all.slice().sort((a,b)=>b.rev-a.rev).slice(0,n),byProfit:all.slice().sort((a,b)=>b.profit-a.profit).slice(0,n)};
};
/* ---- paint ---- */
function shell(){
  if(g('icInsights'))return;const a=g('alerts');if(!a)return;const panel=a.closest('.panel');if(!panel)return;
  panel.insertAdjacentHTML('beforebegin','<div class="panel" id="icInsights"><h2>تنبيهات ذكية ومتابعة</h2><div id="icInsBody"></div></div>');
  const root=g('icInsights');
  root.addEventListener('click',e=>{const b=e.target.closest('[data-rem]');if(b){window.icOverdueRemind(b.dataset.rem);return}
    const p=e.target.closest('[data-od]');if(p){cfg().overdueDays=Number(p.dataset.od);saveDB();render()}});
  root.addEventListener('change',e=>{const t=e.target;if(t.id==='icOdDays'||t.id==='icSlowDays'){const v=Math.round(num(t.value));if(!(v>=1&&v<=3650)){message('أدخل عدد أيام صحيحاً.',false);render();return}
      if(t.id==='icOdDays')cfg().overdueDays=v;else cfg().slowDays=v;saveDB();render()}});
}
const top=(rows,key,fmtv)=>rows.length?'<ol style="margin:4px 0;padding-inline-start:20px">'+rows.map(r=>'<li>'+E(r.name)+' — <b>'+fmtv(r)+'</b>'+(r.est?' <span class="tag out" title="تكلفة تقديرية">تقديرية</span>':'')+'</li>').join('')+'</ol>':'<p class="hint">لا مبيعات في هذه الفترة.</p>';
function render(){
  shell();const box=g('icInsBody');if(!box)return;const c=cfg(),own=isOwner();
  const od=window.icOverdueCustomers(c.overdueDays),sl=window.icSlowStock(c.slowDays);
  let h='<div class="grid"><div><h3>⏰ الزبائن المتأخرون عن الدفع</h3>'
   +'<div class="row" style="gap:6px;align-items:center;flex-wrap:wrap"><small>أكثر من</small><input id="icOdDays" type="number" min="1" value="'+c.overdueDays+'" style="width:70px"><small>يوماً</small>'
   +[15,30].map(d=>'<button class="soft small" type="button" data-od="'+d+'">'+d+'</button>').join('')+'</div>';
  h+=od.length?'<div class="table-wrap"><table><thead><tr><th>الزبون</th><th>المتأخر</th><th>الأقدم</th><th></th></tr></thead><tbody>'+od.map(r=>'<tr><td><b>'+E(r.name)+'</b></td><td>$'+fmt(r.over,2)+(r.total-r.over>0.005?'<br><small class="hint">الإجمالي $'+fmt(r.total,2)+'</small>':'')+'</td><td>'+E(r.oldest)+'<br><small class="hint">منذ '+r.days+' يوماً</small></td>'
    +'<td><button class="soft small" type="button" data-rem="'+E(r.cid)+'">📲 تذكير</button>'+(r.reminded?'<br><small class="hint">آخر تذكير '+E(r.reminded)+'</small>':'')+'</td></tr>').join('')+'</tbody></table></div>'
    :'<p class="hint">✔ لا يوجد زبون متأخر أكثر من '+c.overdueDays+' يوماً.</p>';
  h+='</div><div><h3>🐢 بضاعة راكدة</h3><div class="row" style="gap:6px;align-items:center"><small>لم تتحرك منذ</small><input id="icSlowDays" type="number" min="1" value="'+c.slowDays+'" style="width:70px"><small>يوماً</small></div>';
  h+=sl.length?'<div class="table-wrap"><table><thead><tr><th>التشغيلة</th><th>المتبقي</th><th>راكدة منذ</th></tr></thead><tbody>'+sl.slice(0,10).map(r=>'<tr><td><b>'+E(r.name)+'</b><br><small class="hint">'+E(r.lot)+(r.never?' · لم تُبَع':'')+'</small></td><td>'+fmt(r.rem,2)+' '+(r.basis==='L'?'لتر':'كغ')+'</td><td>'+r.idle+' يوماً</td></tr>').join('')+'</tbody></table></div>'+(sl.length>10?'<p class="hint">و'+(sl.length-10)+' أخرى…</p>':''):'<p class="hint">✔ لا توجد بضاعة راكدة.</p>';
  h+='</div></div>';
  if(own){const t=window.icTopProducts(5);
    h+='<h3 style="margin-top:12px">🏆 ملخص الأداء — آخر 30 يوماً <small class="hint">(للمالك فقط)</small></h3><div class="grid"><div><b>أكثر 5 أصناف مبيعاً</b>'+top(t.bySales,'rev',r=>'$'+fmt(r.rev,2)+' · '+fmt(r.qty,1))+'</div><div><b>أكثر 5 أصناف ربحاً</b>'+top(t.byProfit,'profit',r=>'$'+fmt(r.profit,2))+'</div></div>'}
  box.innerHTML=h;
}
window.icInsightsRender=render;
const ra=window.renderAlerts;
if(typeof ra==='function')window.renderAlerts=function(){const r=ra.apply(this,arguments);try{render()}catch(e){dbgWarn('insights',e)}return r};
})();
