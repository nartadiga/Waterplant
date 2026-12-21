// v1.2.0 item 1 (c) — finished goods in the Stock screen: produced / sold / in distributors' custody / really left in the warehouse,
// with what each figure equals per pack size (piece / box) and who holds the custody. No costs here, so employees see it too.
(function(){
'use strict';
const g=id=>document.getElementById(id);
const E=s=>escapeHtml(s);
function unitsOf(f){const u=[];try{const c=icUnitsCfg(f);if(c.pscQty>0)u.push(['psc','قطعة',c.pscQty]);const bx=icUnitFactor(f,'box');if(bx>0)u.push(['box','صندوق',bx])}catch(e){dbgWarn('ignored',e)}return u}
function eq(f,x){return unitsOf(f).map(u=>'≈ '+fmt(x/u[2],1)+' '+u[1]).join(' · ')}
function cell(f,x,bad){return '<b'+(bad?' class="ic-bad"':'')+'>'+fmt(x,2)+' '+E(icBaseLabel(f))+'</b>'+(unitsOf(f).length?'<br><small class="hint">'+eq(f,x)+'</small>':'')}
function paint(){
  const sec=g('stock');if(!sec)return;
  let p=g('icFgStock');
  if(!p){p=document.createElement('div');p.className='panel';p.id='icFgStock';sec.insertBefore(p,sec.firstChild)}
  const held={};(db.vanLoads||[]).filter(v=>v.status==='loaded').forEach(v=>v.lines.forEach(l=>{const o=held[l.ref]=held[l.ref]||{};o[v.repName]=(o[v.repName]||0)+num(l.baseQty)}));
  const by=new Map();
  (db.batches||[]).filter(b=>b.st==='released').forEach(b=>{const e=by.get(b.fid)||{f:(db.formulas||[]).find(x=>x.id===b.fid),bs:[]};e.bs.push(b);by.set(b.fid,e)});
  const rows=[...by.values()].filter(e=>e.f).sort((a,b)=>String(a.f.name).localeCompare(String(b.f.name),'ar')).map(e=>{
    const q=e.bs.reduce((a,b)=>a+num(b.qty),0),s=e.bs.reduce((a,b)=>a+num(b.sold),0),c=e.bs.reduce((a,b)=>a+num(b.custody),0),r=q-s-c;
    const who=Object.entries(held[e.f.id]||{}).map(k=>E(k[0])+': '+fmt(k[1],2)).join(' · ');
    const det=e.bs.slice().sort((a,b)=>String(a.date).localeCompare(String(b.date))).map(b=>'<tr><td dir="ltr">'+E(b.lot)+'</td><td>'+E(b.date||'')+'</td><td>'+fmt(num(b.qty),2)+'</td><td>'+fmt(num(b.sold),2)+'</td><td>'+fmt(num(b.custody),2)+'</td><td><b>'+fmt(num(b.qty)-num(b.sold)-num(b.custody),2)+'</b></td></tr>').map(function(h,k){return h}).join('');
    const fills=e.bs.filter(b=>b.fillLines&&b.fillLines.length).map(b=>'<tr><td dir="ltr">'+E(b.lot)+'</td><td colspan="5">'+b.fillLines.map(x=>fmt(x.units,0)+' × '+E(x.packName)+(x.cartons?' (في '+fmt(x.cartons,0)+' كرتون)':' (فلت)')+' = '+fmt(x.qty,2)+' '+E(icBaseLabel(e.f))).join(' · ')+'</td></tr>').join('');
    const packs=typeof window.icPackStockHtml==='function'?window.icPackStockHtml(e.f,e.bs):'';
    return '<tr><td><b>'+E(e.f.name)+'</b>'+packs+'<details><summary>التشغيلات</summary><table><thead><tr><th>التشغيلة</th><th>التاريخ</th><th>المُنتَج</th><th>المباع</th><th>العهدة</th><th>المتبقي</th></tr></thead><tbody>'+det+fills+'</tbody></table></details></td>'
      +'<td>'+cell(e.f,q)+'</td><td>'+cell(e.f,s)+'</td><td>'+cell(e.f,c)+(who?'<br><small>'+who+'</small>':'')+'</td><td>'+cell(e.f,r,r<-1e-9)+'</td></tr>'});
  p.innerHTML='<h2>المنتجات الجاهزة — المخزون حسب الحجم</h2><p class="hint">المخزون الحقيقي بالتر/كغ لكل تشغيلة، وتحته ما يعادله بالقطعة والصندوق. <b>المتبقي الفعلي = المُنتَج − المباع − الموجود في عهدة الموزعين.</b></p>'
   +'<div class="table-wrap"><table><thead><tr><th>المنتج</th><th>المُنتَج</th><th>المباع</th><th>في عهدة الموزعين</th><th>المتبقي الفعلي في المستودع</th></tr></thead><tbody>'
   +(rows.length?rows.join(''):'<tr><td colspan="5" class="empty">لا توجد تشغيلات جاهزة بعد.</td></tr>')+'</tbody></table></div>';
}
const st=window.showTab;
if(typeof st==='function')window.showTab=function(id){const r=st.apply(this,arguments);if(id==='stock')paint();return r};
const ra=window.renderAll;
if(typeof ra==='function')window.renderAll=function(){const r=ra.apply(this,arguments);if(g('icFgStock'))paint();return r};
window.icFgStockRender=paint;
})();
