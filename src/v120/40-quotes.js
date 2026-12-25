// v1.2.0 item 2 — quotations: several lines, NO stock movement, NOT part of sales/profit. Print / WhatsApp / one-click "convert to invoice".
// Line shape is {kind, ref, name, unit, qty, price}: kind 'product' now; raw materials / packaging can be added later by registering
// another entry in window.icLineKinds (v1.3.0) without touching quotes or the invoice screen.
(function(){
'use strict';
const g=id=>document.getElementById(id);
const E=s=>escapeHtml(s);
const D=v=>'<span dir="ltr">'+icDual(v)+'</span>';
const R2=x=>Math.round(x*100)/100;
let editId=null,lines=[],link=null,saving=false;

/* ---------- line kinds (extension point) ---------- */
function formulaOf(l){return (db.formulas||[]).find(f=>f.id===l.ref)}
window.icLineKinds=window.icLineKinds||{};
window.icLineKinds.product={
  label:'منتج جاهز',
  // add the quoted line to the open invoice screen: FIFO batches (oldest first), price taken from the quote
  toInvoice(l){
    const f=formulaOf(l);if(!f)return {ok:false,why:'المنتج «'+l.name+'» لم يعد موجوداً'};
    const r=icInvAddProduct(f.id,l.unit||'base',num(l.qty),true);
    if(!r)return {ok:false,why:'تعذر إضافة «'+l.name+'»'};
    r.lines.forEach(L=>{L.price=String(l.price);L.auto=false});
    return {ok:true,short:r.short||0,name:l.name};
  }
};
/* v1.4.0 — a free line (a service such as transport, no registered product) and a section heading that groups the lines under it.
   Neither touches stock. On conversion a free line becomes part of the invoice shipping/charges (its amount is added to «الشحن» and named in the note). */
window.icLineKinds.free={label:'سطر حرّ (خدمة / نقل)',toInvoice(l){return {ok:true,short:0,name:l.name,freeUSD:R2(num(l.qty)*num(l.price))}}};
window.icLineKinds.section={label:'قسم',toInvoice(l){return {ok:true,short:0,name:l.name,skip:true}}};
/* ---------- helpers ---------- */
const isOwner=()=>typeof icCurrentRole!=='function'||icCurrentRole()==='owner';
/* approximate cost of one quoted unit (owner only): the latest released batch of the product, else the formula cost */
function unitCost(l){
  if((l.kind||'product')!=='product')return null;const f=formulaOf(l);if(!f)return null;
  let factor=1;try{factor=icUnitFactor(f,l.unit||'base')}catch(e){dbgWarn('ignored',e)}if(!(factor>0))return null;
  const bs=(db.batches||[]).filter(b=>b.fid===f.id&&b.st==='released'&&num(b.qty)>0&&b.cost!==null&&b.cost!==undefined).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  let per=null;if(bs.length)per=(num(bs[0].cost)+(num(bs[0].pkgCostUSD)||0))/num(bs[0].qty);
  if(per===null){try{const pc=icProductCosts(f);if(pc&&pc.baseCost!==null&&pc.baseCost!==undefined)per=pc.baseCost}catch(e){dbgWarn('ignored',e)}}
  return per===null?null:per*factor;
}
/* lines + a subtotal after each section */
function grouped(arr){
  const out=[];let sec=null,sub=0,n=0;
  const close=()=>{if(sec!==null&&n>0)out.push({t:'sub',name:sec,sub:R2(sub)});sub=0;n=0};
  arr.forEach((l,i)=>{if(l.kind==='section'){close();sec=l.name;out.push({t:'sec',l:l,i:i});return}out.push({t:'line',l:l,i:i});sub+=num(l.qty)*num(l.price);n++});
  close();return out;
}
const hasPrice=f=>!!(f&&f.pricing&&Object.keys(f.pricing).some(u=>f.pricing[u]&&Object.keys(f.pricing[u]).some(t=>f.pricing[u][t]!==null&&f.pricing[u][t]!==''&&f.pricing[u][t]!==undefined)));
function products(){
  const all=(db.formulas||[]).filter(f=>!f.referenceOnly);
  const sold=new Set((db.batches||[]).map(b=>b.fid));
  const list=all.filter(f=>hasPrice(f)||sold.has(f.id));
  return (list.length?list:all).slice().sort((a,b)=>String(a.name).localeCompare(String(b.name),'ar'));
}
function unitsOf(f){
  const u=[['base',icBaseLabel(f)]];
  try{if(icUnitsCfg(f).pscQty>0)u.push(['psc','قطعة']);if(icUnitFactor(f,'box')>0)u.push(['box','صندوق'])}catch(e){dbgWarn('ignored',e)}
  return u;
}
const unitLabel=(l)=>{if(l&&l.kind==='free')return l.unit||'';const f=formulaOf(l);const u=f?unitsOf(f).find(x=>x[0]===(l.unit||'base')):null;return u?u[1]:(l.unit==='psc'?'قطعة':l.unit==='box'?'صندوق':'وحدة')};
function curTier(){const c=(db.customers||[]).find(x=>x.id===g('qtCust').value);return c?icTierForCustomer(c):'retail'}
function suggest(){
  const f=byName(g('qtProd').value);if(!f)return;
  const us=g('qtUnit'),keep=us.value;us.innerHTML=unitsOf(f).map(u=>'<option value="'+u[0]+'">'+E(u[1])+'</option>').join('');
  if([...us.options].some(o=>o.value===keep))us.value=keep;
  const p=icPricingCell(f,us.value,curTier());const pr=p===null?icPricingCell(f,us.value,'retail'):p;
  g('qtPrice').value=pr===null?'':String(pr);
}
function byName(n){n=String(n||'').trim();return products().find(f=>f.name===n)}
function totals(){
  const gross=lines.reduce((a,l)=>a+num(l.qty)*num(l.price),0);
  const dv=num(g('qtDisc').value)||0,dt=g('qtDiscType').value;
  const disc=dt==='pct'?gross*Math.min(100,Math.max(0,dv))/100:Math.min(Math.max(0,dv),gross);
  const ship=Math.max(0,num(g('qtShip').value)||0);
  return {gross:gross,disc:disc,dv:dv,dt:dt,ship:ship,net:Math.max(0,gross-disc+ship)};
}
function nextNo(){
  const st=typeof icSyncState==='function'?icSyncState():{};const P=st.active&&st.prefix?String(st.prefix):'';
  const k=today().replace(/-/g,''),pre='QT-'+(P?P+'-':'')+k+'-';
  let n=0;(db.quotes||[]).forEach(q=>{if(q&&typeof q.no==='string'&&q.no.indexOf(pre)===0){const x=parseInt(q.no.slice(pre.length),10);if(Number.isFinite(x)&&x>n)n=x}});
  return pre+String(n+1).padStart(3,'0');
}
function validDate(days){const d=new Date();d.setDate(d.getDate()+Math.max(1,Math.round(days)||7));return localISO(d)}
function status(q){if(q.status==='converted')return {t:'حُوّل إلى فاتورة '+(q.invNo||''),c:'ok'};if(q.status==='void')return {t:'ملغى',c:'out'};if(q.valid&&q.valid<today())return {t:'منتهي الصلاحية',c:'low'};return {t:'مفتوح',c:'ok'}}
/* ---------- UI ---------- */
function shell(){
  const sec=g('quotes');if(!sec||g('qtForm'))return;
  sec.innerHTML='<div class="panel" id="qtForm"><h2>📝 عروض الأسعار</h2>'
  +'<p class="hint">عرض سعر لزبون بعدة أصناف وكميات وأسعار. <b>لا يخصم من المخزون ولا يدخل في المبيعات أو الأرباح</b> إلى أن يوافق الزبون فتحوّله إلى فاتورة.</p>'
  +'<div class="grid"><div class="field"><label for="qtCust">الزبون</label><select id="qtCust"></select></div>'
  +'<div class="field"><label for="qtName">اسم الزبون (إن لم يكن مسجلاً)</label><input id="qtName" placeholder="مثلاً: فندق ..."></div>'
  +'<div class="field"><label for="qtPhone">هاتف الزبون (واتساب)</label><input id="qtPhone" dir="ltr" placeholder="مثال: 71 123 456"></div>'
  +'<div class="field"><label for="qtDays">مدة الصلاحية (أيام)</label><input id="qtDays" type="number" min="1" value="7"></div></div>'
  +'<div class="row" style="margin-top:10px;align-items:end;gap:8px;flex-wrap:wrap"><div class="field" style="flex:2;min-width:200px"><label for="qtProd">المنتج</label><input id="qtProd" list="qtProdList" autocomplete="off" placeholder="ابدأ بكتابة اسم المنتج"><datalist id="qtProdList"></datalist></div>'
  +'<div class="field"><label for="qtUnit">الوحدة</label><select id="qtUnit"></select></div>'
  +'<div class="field"><label for="qtQty">الكمية</label><input id="qtQty" type="number" min="0" step="any" value="1" style="width:90px"></div>'
  +'<div class="field"><label for="qtPrice">السعر $</label><input id="qtPrice" type="number" min="0" step="any" style="width:100px"></div>'
  +'<button class="primary" id="qtAdd" type="button">+ إضافة سطر</button></div>'
  +'<div class="row" style="margin-top:8px;align-items:end;gap:8px;flex-wrap:wrap"><div class="field" style="flex:2;min-width:200px"><label for="qtFreeName">سطر حرّ بلا منتج مسجّل (نقل، خدمة…)</label><input id="qtFreeName" placeholder="مثلاً: أجور نقل"></div>'
  +'<div class="field"><label for="qtFreeQty">الكمية</label><input id="qtFreeQty" type="number" min="0" step="any" value="1" style="width:80px"></div>'
  +'<div class="field"><label for="qtFreePrice">السعر $</label><input id="qtFreePrice" type="number" min="0" step="any" style="width:100px"></div>'
  +'<button class="soft" id="qtAddFree" type="button">+ سطر حرّ</button>'
  +'<div class="field" style="min-width:170px"><label for="qtSecName">قسم يجمع الأسطر التالية</label><input id="qtSecName" placeholder="مثلاً: منظفات الأرضيات"></div><button class="soft" id="qtAddSec" type="button">+ قسم</button></div>'
  +'<div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th><th></th></tr></thead><tbody id="qtLines"></tbody></table></div>'
  +'<div class="grid" style="margin-top:10px"><div class="field"><label for="qtDisc">الخصم</label><div class="row"><input id="qtDisc" type="number" min="0" step="any" value="0"><select id="qtDiscType" style="width:70px"><option value="usd">$</option><option value="pct">%</option></select></div></div>'
  +'<div class="field"><label for="qtShip">الشحن $</label><input id="qtShip" type="number" min="0" step="any" value="0"></div>'
  +'<div class="field" style="grid-column:1/-1"><label for="qtNote">ملاحظات وشروط (تظهر في العرض)</label><input id="qtNote" placeholder="مثلاً: الأسعار لا تشمل التوصيل"></div></div>'
  +'<div id="qtTotals" class="result" style="margin-top:8px"></div>'
  +'<div class="row" style="margin-top:10px"><button class="primary" id="qtSave" type="button">حفظ عرض السعر</button><button class="soft" id="qtReset" type="button">عرض جديد</button><span id="qtEditing" class="tag" hidden></span></div></div>'
  +'<div class="panel"><h2>العروض المحفوظة</h2><div class="table-wrap"><table><thead><tr><th>الرقم</th><th>التاريخ</th><th>الزبون</th><th>الإجمالي</th><th>الصلاحية</th><th>الحالة</th><th></th></tr></thead><tbody id="qtList"></tbody></table></div></div>';
  g('qtCust').addEventListener('change',()=>{const c=(db.customers||[]).find(x=>x.id===g('qtCust').value);if(c){g('qtName').value=c.name||'';g('qtPhone').value=c.phone||''}suggest()});
  g('qtProd').addEventListener('input',suggest);g('qtProd').addEventListener('change',suggest);g('qtUnit').addEventListener('change',suggest);
  g('qtAdd').addEventListener('click',add);g('qtSave').addEventListener('click',save);g('qtReset').addEventListener('click',()=>reset());
  ['qtDisc','qtDiscType','qtShip'].forEach(i=>g(i).addEventListener('input',paint));
  g('qtAddFree').addEventListener('click',addFree);g('qtAddSec').addEventListener('click',addSec);
  g('qtList').addEventListener('click',onList);
  g('qtLines').addEventListener('click',e=>{
    const b=e.target.closest('[data-rm]');if(b){lines.splice(Number(b.dataset.rm),1);paint();return}
    const u=e.target.closest('[data-mv]');if(u){const i=Number(u.dataset.i),j=i+Number(u.dataset.mv);if(j>=0&&j<lines.length){const t=lines[i];lines[i]=lines[j];lines[j]=t;paint()}}});
  /* margin % is edited directly (owner): price = cost ÷ (1 − margin) */
  g('qtLines').addEventListener('change',e=>{const m=e.target.closest('[data-mg]');if(!m||!isOwner())return;const i=Number(m.dataset.mg),l=lines[i],c=l&&unitCost(l),v=num(m.value);
    if(!l||c===null||!(v<100)||!Number.isFinite(v)){message('هامش غير صالح (أقل من 100%).',false);paint();return}
    l.price=R2(c/(1-v/100));paint()});
}
function fillSelects(){
  const sel=g('qtCust');if(!sel)return;const keep=sel.value;
  sel.innerHTML='<option value="">— زبون غير مسجل / كتابة الاسم —</option>'+(db.customers||[]).map(c=>'<option value="'+E(c.id)+'">'+E(c.name)+'</option>').join('');
  if([...sel.options].some(o=>o.value===keep))sel.value=keep;
  g('qtProdList').innerHTML=products().map(f=>'<option value="'+E(f.name)+'"></option>').join('');
}
function add(){
  const f=byName(g('qtProd').value);if(!f){message('اختر المنتج من القائمة.',false);return}
  const qty=num(g('qtQty').value),price=num(g('qtPrice').value);
  if(!(qty>0)){message('أدخل كمية صحيحة.',false);return}
  if(!(g('qtPrice').value!=='')||!(price>=0)||!Number.isFinite(price)){message('أدخل سعراً صحيحاً.',false);return}
  lines.push({kind:'product',ref:f.id,name:f.name,unit:g('qtUnit').value||'base',qty:qty,price:price});
  g('qtProd').value='';g('qtQty').value='1';g('qtPrice').value='';paint();g('qtProd').focus();
}
function addFree(){
  const n=g('qtFreeName').value.trim(),q=num(g('qtFreeQty').value),p=num(g('qtFreePrice').value);
  if(!n){message('اكتب وصف السطر الحرّ.',false);return}
  if(!(q>0)){message('أدخل كمية صحيحة.',false);return}
  if(g('qtFreePrice').value===''||!(p>=0)||!Number.isFinite(p)){message('أدخل سعراً صحيحاً.',false);return}
  lines.push({kind:'free',ref:'',name:n.slice(0,120),unit:'',qty:q,price:p});g('qtFreeName').value='';g('qtFreeQty').value='1';g('qtFreePrice').value='';paint();
}
function addSec(){const n=g('qtSecName').value.trim();if(!n){message('اكتب اسم القسم.',false);return}lines.push({kind:'section',ref:'',name:n.slice(0,80),unit:'',qty:0,price:0});g('qtSecName').value='';paint()}
function paint(){
  const tb=g('qtLines');if(!tb)return;
  const own=isOwner(),n=own?6:5,table=tb.closest('table');
  if(table&&table.tHead)table.tHead.innerHTML='<tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th>'+(own?'<th>هامش % <small class="hint">(للمالك)</small></th>':'')+'<th></th></tr>';
  const btn=(i)=>'<button class="soft small" data-mv="-1" data-i="'+i+'" type="button" title="أعلى">▲</button><button class="soft small" data-mv="1" data-i="'+i+'" type="button" title="أسفل">▼</button><button class="soft small" data-rm="'+i+'" type="button">✕</button>';
  tb.innerHTML=lines.length?grouped(lines).map(x=>{
    if(x.t==='sec')return '<tr class="ic-qt-sec" style="background:var(--soft,#eef3f8)"><td colspan="'+(n-1)+'"><b>▸ '+E(x.l.name)+'</b> <small class="hint">قسم</small></td><td>'+btn(x.i)+'</td></tr>';
    if(x.t==='sub')return '<tr class="ic-qt-sub"><td colspan="'+(n-2)+'" style="text-align:end"><small>مجموع قسم «'+E(x.name)+'»</small></td><td colspan="2"><b>'+D(x.sub)+'</b></td></tr>';
    const l=x.l,c=own?unitCost(l):null,mg=(c!==null&&num(l.price)>0)?Math.round((num(l.price)-c)/num(l.price)*1000)/10:null;
    return '<tr><td><b>'+E(l.name)+'</b>'+(l.kind==='free'?' <span class="tag low">سطر حرّ</span>':'')+'</td><td>'+fmt(l.qty,2)+' '+E(unitLabel(l))+'</td><td>$'+fmt(l.price,2)+'</td><td>'+D(R2(num(l.qty)*num(l.price)))+'</td>'
      +(own?'<td>'+(c===null?'—':'<input type="number" step="0.1" data-mg="'+x.i+'" value="'+mg+'" style="width:72px" title="التكلفة التقريبية للوحدة $'+fmt(c,2)+'">')+'</td>':'')+'<td>'+btn(x.i)+'</td></tr>'}).join(''):'<tr><td colspan="'+n+'" class="empty">أضف صنفاً واحداً على الأقل.</td></tr>';
  const t=totals();
  let pf='';
  if(isOwner()){let cost=0,miss=0;lines.forEach(l=>{if((l.kind||'product')!=='product')return;const c=unitCost(l);if(c===null)miss++;else cost+=c*num(l.qty)});
    if(t.net>0&&lines.some(l=>(l.kind||'product')==='product')){const pr=t.net-cost;pf='<br><small>ربح العرض المتوقع (للمالك فقط، تقريبي): <b class="'+(pr<0?'ic-bad':'ic-ok')+'">'+D(R2(pr))+'</b> · '+fmt(pr/t.net*100,1)+'%'+(miss?' — '+miss+' صنف بلا تكلفة معروفة':'')+'</small>'}}
  g('qtTotals').innerHTML='الإجمالي: <b>'+D(t.gross)+'</b>'+(t.disc>0?' · الخصم: −'+D(t.disc):'')+(t.ship>0?' · الشحن: '+D(t.ship):'')+' · <b>الصافي: '+D(t.net)+'</b>'+pf;
}
function reset(){
  editId=null;lines=[];['qtName','qtPhone','qtNote','qtProd','qtPrice'].forEach(i=>g(i).value='');g('qtCust').value='';g('qtDisc').value='0';g('qtShip').value='0';g('qtDays').value='7';g('qtQty').value='1';
  g('qtEditing').hidden=true;g('qtSave').textContent='حفظ عرض السعر';paint();
}
function save(){
  if(!lines.some(l=>l.kind!=='section')){message('أضف صنفاً واحداً على الأقل.',false);return null}
  const c=(db.customers||[]).find(x=>x.id===g('qtCust').value);
  const name=(c?c.name:g('qtName').value).trim();
  if(!name){message('اختر الزبون أو اكتب اسمه.',false);return null}
  const t=totals();db.quotes=db.quotes||[];
  let q=editId?db.quotes.find(x=>x.id===editId):null;
  const body={cid:c?c.id:'',cn:name,phone:(g('qtPhone').value||(c&&c.phone)||'').trim(),valid:validDate(num(g('qtDays').value)||7),
    lines:lines.map(l=>({kind:l.kind||'product',ref:l.ref||'',name:l.name,unit:l.unit||'',qty:num(l.qty),price:num(l.price)})),
    discType:t.dt,disc:t.dv,ship:t.ship,gross:R2(t.gross),discUSD:R2(t.disc),netUSD:R2(t.net),note:g('qtNote').value.trim().slice(0,300),rate:icRateLL()};
  if(q){if(q.status==='converted'||q.status==='void'){message('لا يمكن تعديل عرض محوَّل أو ملغى.',false);return null}Object.assign(q,body)}
  else{q=Object.assign({id:uid(),no:nextNo(),date:today(),status:'open',invId:'',invNo:''},body);db.quotes.push(q)}
  try{recordAuditV19(editId?'تعديل عرض سعر':'عرض سعر',q.no,name+' — $'+fmt(q.netUSD,2))}catch(e){dbgWarn('ignored',e)}
  saveDB();const was=editId;reset();paintList();
  message('✔ '+(was?'حُدّث':'حُفظ')+' عرض السعر '+q.no+' — '+icDual(q.netUSD,q.rate));return q;
}
function paintList(){
  const tb=g('qtList');if(!tb)return;
  const all=(db.quotes||[]).slice().reverse();
  tb.innerHTML=all.length?all.map(q=>{const s=status(q),open=q.status!=='converted'&&q.status!=='void';
    const b=(a,t)=>'<button class="soft small" data-q="'+E(q.id)+'" data-a="'+a+'" type="button">'+t+'</button> ';
    return '<tr><td><b>'+E(q.no)+'</b></td><td>'+E(q.date)+'</td><td>'+E(q.cn)+'</td><td>'+D(q.netUSD)+'</td><td>'+E(q.valid||'—')+'</td><td><span class="tag '+s.c+'">'+E(s.t)+'</span></td><td>'
      +b('print','🖨 طباعة')+b('wa','📲 واتساب')+(open?b('convert','⇒ تحويل إلى فاتورة')+b('edit','تعديل')+b('void','إلغاء'):'')+'</td></tr>'}).join('')
    :'<tr><td colspan="7" class="empty">لا توجد عروض أسعار بعد.</td></tr>';
}
function onList(e){const b=e.target.closest('[data-a]');if(!b)return;const id=b.dataset.q,a=b.dataset.a;
  if(a==='print')window.icQuotePrint(id);else if(a==='wa')window.icQuoteWa(id);else if(a==='convert')window.icQuoteToInvoice(id);
  else if(a==='edit')edit(id);else if(a==='void')window.icQuoteVoid(id)}
function edit(id){
  const q=(db.quotes||[]).find(x=>x.id===id);if(!q||q.status==='converted'||q.status==='void')return;
  editId=id;lines=q.lines.map(l=>Object.assign({},l));
  g('qtCust').value=q.cid||'';g('qtName').value=q.cn||'';g('qtPhone').value=q.phone||'';g('qtNote').value=q.note||'';
  g('qtDisc').value=String(q.disc||0);g('qtDiscType').value=q.discType||'usd';g('qtShip').value=String(q.ship||0);
  const d=Math.round((new Date(q.valid)-new Date(today()))/864e5);g('qtDays').value=String(d>0?d:7);
  g('qtEditing').hidden=false;g('qtEditing').textContent='تعديل '+q.no;g('qtSave').textContent='حفظ التعديلات';paint();g('qtForm').scrollIntoView({block:'start'});
}
/* ---------- print / WhatsApp ---------- */
function quoteHtml(q){
  const r=q.rate>0?q.rate:icRateLL();const th='style="border:1px solid #000;padding:5px;background:#e8e8e8;font-weight:900"',td='style="border:1px solid #000;padding:5px;vertical-align:top"';
  let k=0;const rows=grouped(q.lines).map(x=>{
    if(x.t==='sec')return '<tr><td '+td+' colspan="5" style="border:1px solid #000;padding:5px;background:#f0f0f0"><b>'+E(x.l.name)+'</b></td></tr>';
    if(x.t==='sub')return '<tr><td '+td+' colspan="4" style="border:1px solid #000;padding:5px;text-align:left"><i>مجموع '+E(x.name)+'</i></td><td '+td+' dir="ltr"><b>$'+fmt(x.sub,2)+'</b></td></tr>';
    const l=x.l;k++;return '<tr><td '+td+'>'+k+'</td><td '+td+'>'+E(l.name)+'</td><td '+td+'>'+fmt(l.qty,2)+' '+E(unitLabel(l))+'</td><td '+td+' dir="ltr">$'+fmt(l.price,2)+'</td><td '+td+' dir="ltr">$'+fmt(num(l.qty)*num(l.price),2)+'</td></tr>'}).join('');
  const row=(k,v,b)=>'<tr><td style="padding:3px 6px;border:1px solid #000">'+(b?'<b>'+k+'</b>':k)+'</td><td style="padding:3px 6px;border:1px solid #000;text-align:left" dir="ltr">'+(b?'<b>'+v+'</b>':v)+'</td></tr>';
  const tot='<table style="width:55%;border-collapse:collapse;margin-top:8px;margin-inline-start:auto;font-size:12.5px">'+row('الإجمالي',icDual(q.gross,r))+(q.discUSD>0?row('الخصم'+(q.discType==='pct'?' ('+fmt(q.disc,1)+'%)':''),'− '+icDual(q.discUSD,r)):'')+(q.ship>0?row('الشحن',icDual(q.ship,r)):'')+row('الصافي',icDual(q.netUSD,r),true)+'</table>';
  return '<div dir="rtl" style="font-family:Tahoma,Arial;color:#000;font-size:12.5px">'+icBrandHead(false)+'<h2 style="text-align:center;margin:6px 0">عرض سعر</h2>'
   +'<table style="width:100%;border-collapse:collapse;margin:8px 0"><tr><td>رقم العرض: <b>'+E(q.no)+'</b></td><td>التاريخ: <b>'+E(q.date)+'</b></td></tr><tr><td>السيد/ة: <b>'+E(q.cn)+'</b></td><td>صالح حتى: <b>'+E(q.valid||'—')+'</b></td></tr></table>'
   +'<table style="width:100%;border-collapse:collapse"><thead><tr><th '+th+'>#</th><th '+th+'>الصنف</th><th '+th+'>الكمية</th><th '+th+'>السعر</th><th '+th+'>الإجمالي</th></tr></thead><tbody>'+rows+'</tbody></table>'+tot
   +(q.note?'<p style="margin-top:10px">ملاحظات: '+E(q.note)+'</p>':'')+'<p style="margin-top:14px;font-size:11px">هذا العرض غير ملزم بخصم من المخزون ويصبح فاتورة عند موافقتكم.</p></div>';
}
window.icQuotePrint=function(id){const q=(db.quotes||[]).find(x=>x.id===id);if(!q){message('العرض غير موجود.',false);return}icApplyPrintPage('a4');g('printArea').innerHTML=quoteHtml(q);window.print()};
function waText(q){
  const r=q.rate>0?q.rate:icRateLL();
  let k=0;const L=grouped(q.lines).map(x=>{if(x.t==='sec')return '*'+x.l.name+'*';if(x.t==='sub')return '   مجموع '+x.name+': $'+fmt(x.sub,2);const l=x.l;k++;return k+') '+l.name+' — '+fmt(l.qty,2)+' '+unitLabel(l)+' × $'+fmt(l.price,2)+' = $'+fmt(num(l.qty)*num(l.price),2)}).join('\n');
  const out=['*عرض سعر'+icBrandSfx()+'*','رقم: '+q.no+' · التاريخ: '+q.date,'صالح حتى: '+(q.valid||'—'),'السيد/ة: '+q.cn+' المحترم/ة','---------------------------',L,'---------------------------'];
  if(q.discUSD>0)out.push('الخصم: −'+icDual(q.discUSD,r));if(q.ship>0)out.push('الشحن: '+icDual(q.ship,r));
  out.push('*الصافي: '+icDual(q.netUSD,r)+'*');if(q.note)out.push('ملاحظات: '+q.note);out.push('---------------------------','بانتظار موافقتكم الكريمة 🌿');
  return out.join('\n');
}
window.icQuoteWaText=waText;
window.icQuoteWa=function(id){const q=(db.quotes||[]).find(x=>x.id===id);if(!q){message('العرض غير موجود.',false);return null}
  const c=(db.customers||[]).find(x=>x.id===q.cid);try{recordAuditV19('إرسال عرض سعر واتساب',q.no,q.cn)}catch(e){dbgWarn('ignored',e)}
  return icWaShow(waText(q),q.phone||(c&&c.phone),{title:'إرسال عرض السعر '+q.no+' عبر واتساب',print:()=>window.icQuotePrint(id)})};
window.icQuoteVoid=async function(id){const q=(db.quotes||[]).find(x=>x.id===id);if(!q||q.status==='converted'||q.status==='void')return false;
  if(!(await uiConfirm('إلغاء عرض السعر '+q.no+'؟',{danger:true,okText:'إلغاء العرض'})))return false;
  q.status='void';try{recordAuditV19('إلغاء عرض سعر',q.no,q.cn)}catch(e){dbgWarn('ignored',e)}saveDB();paintList();return true};
/* ---------- convert to invoice ---------- */
function banner(){
  let b=g('icQuoteBanner');const inv=g('invoice');
  if(!link){if(b)b.remove();return}
  if(!b&&inv){b=document.createElement('div');b.id='icQuoteBanner';b.className='ic-v110-warn';inv.insertBefore(b,inv.firstChild)}
  if(b){b.innerHTML='';const s=document.createElement('span');s.textContent='📝 هذه الفاتورة محوّلة من عرض السعر '+link.no+' (الأسعار من العرض، والتشغيلات بالأقدم أولاً). راجعها ثم احفظ.';const x=document.createElement('button');x.type='button';x.className='soft small';x.textContent='فصل عن العرض';x.addEventListener('click',()=>{link=null;banner()});b.append(s,' ',x)}
}
window.icQuoteToInvoice=function(id){
  const q=(db.quotes||[]).find(x=>x.id===id);if(!q){message('العرض غير موجود.',false);return null}
  if(q.status==='converted'||q.status==='void'){message('هذا العرض '+(q.status==='void'?'ملغى':'محوَّل مسبقاً')+'.',false);return null}
  showTab('invoice');icInvInit();icInvReset();
  const c=(db.customers||[]).find(x=>x.id===q.cid);
  if(c)g('invCust').value=c.id;
  const sh=[],bad=[],freeL=[];let freeAmt=0;
  q.lines.forEach(l=>{const k=window.icLineKinds[l.kind||'product'];if(!k){bad.push(l.name);return}const r=k.toInvoice(l);if(!r.ok)bad.push(r.why);else if(r.freeUSD>0){freeAmt+=r.freeUSD;freeL.push(l.name+' $'+fmt(r.freeUSD,2))}else if(r.short>0)sh.push(l.name+' (ينقص '+fmt(r.short,2)+')')});
  /* a free line has no stock: its amount joins the invoice charges («الشحن») and is named in the note; a % discount becomes the same $ amount */
  g('invDisc').value=String(freeAmt>0?R2(num(q.discUSD)):(q.disc||0));g('invDiscType').value=freeAmt>0?'usd':(q.discType||'usd');g('invShip').value=String(R2(num(q.ship)+freeAmt));
  if(freeL.length&&g('invNote'))g('invNote').value=('يشمل: '+freeL.join('، ')).slice(0,200);
  icInvRenderLines();icInvRecalc();
  link={id:q.id,no:q.no};banner();
  const notes=[];if(!c)notes.push('اختر الزبون «'+q.cn+'» أو أضفه');if(sh.length)notes.push('المخزون لا يكفي: '+sh.join('، '));if(bad.length)notes.push('تعذر: '+bad.join('، '));
  message(notes.length?'⚠ فاتورة من '+q.no+' — '+notes.join(' · '):'✔ فُتحت الفاتورة من '+q.no+' للمراجعة والحفظ.',!notes.length);
  return {ok:!notes.length,notes:notes};
};
const save0=window.icInvSave;
if(typeof save0==='function')window.icInvSave=async function(){
  const mine=link;saving=true;let inv;
  try{inv=await save0.apply(this,arguments)}finally{saving=false}
  if(inv&&mine){const q=(db.quotes||[]).find(x=>x.id===mine.id);
    if(q&&q.status==='open'){q.status='converted';q.invId=inv.id;q.invNo=inv.no;inv.fromQuote=q.no;
      try{recordAuditV19('تحويل عرض سعر إلى فاتورة',q.no,inv.no)}catch(e){dbgWarn('ignored',e)}saveDB();paintList()}
    if(link&&link.id===mine.id){link=null;banner()}}
  return inv;
};
const reset0=window.icInvReset;
if(typeof reset0==='function')window.icInvReset=function(){const r=reset0.apply(this,arguments);if(!saving&&link){/* manual reset keeps the banner until detached */}return r};
function init(){shell();fillSelects();paint();paintList();banner()}
const st=window.showTab;
if(typeof st==='function')window.showTab=function(id){const r=st.apply(this,arguments);if(id==='quotes')init();return r};
const ra=window.renderAll;
if(typeof ra==='function')window.renderAll=function(){const r=ra.apply(this,arguments);if(g('qtForm')){fillSelects();paintList()}return r};
['icQuotePrint','icQuoteWa','icQuoteToInvoice','icQuoteVoid'].forEach(n=>{try{IC_ACTS.add(n)}catch(e){dbgWarn('ignored',e)}});
window.icQuotesUI={save:save,add:add,reset:reset,render:init,state:()=>({editId:editId,lines:lines.slice(),link:link})};
})();
