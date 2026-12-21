// v1.2.0 — packaging materials in the raw-material base, split-batch filling lines (per-line bottle + carton), searchable pickers.
(function(){
'use strict';
const g=id=>document.getElementById(id);
const E=s=>escapeHtml(s);
const R9=x=>Math.round(x*1e9)/1e9;
const PACK_CAT='تعبئة وتغليف';
const TYPES=[['bottle','عبوة / غالون'],['carton','كرتون / صندوق'],['acc','غطاء / ستيكر / ملحقات']];
const typeLabel=t=>(TYPES.find(x=>x[0]===t)||['','—'])[1];
/* ---------------- pack catalog: old packaging items + raw materials of category «تعبئة وتغليف» ---------------- */
const isPackMat=m=>!!m&&(m.category===PACK_CAT||/^packaging$/i.test(String(m.category||'')));
function parseCap(name){const m=String(name||'').match(/(\d+(?:[.,]\d+)?)\s*(ml|مل|ملل|l\b|ل\b|لتر|ليتر|liter|litre)/i);if(!m)return 0;const v=parseFloat(m[1].replace(',','.'));return /^(ml|مل|ملل)$/i.test(m[2])?v:v*1000}
function parsePerBox(name){const m=String(name||'').match(/(\d+)\s*(عبو|قطع|حبة|pcs|x\b)/i);return m?parseInt(m[1],10):0}
const typeOfName=n=>{const s=icPackSub(n);return s==='carton'?'carton':(s==='sticker'||s==='cap')?'acc':'bottle'};
function catalog(){
  const out=[];
  (db.packaging||[]).forEach(p=>out.push({key:'pkg:'+p.id,src:'pkg',id:p.id,name:p.name,stock:num(p.stock)||0,cost:num(p.cost)||0,type:p.pkgType||typeOfName(p.name),capMl:num(p.capMl)||parseCap(p.name),perBox:num(p.perBox)||parsePerBox(p.name),inf:false}));
  (db.materials||[]).filter(isPackMat).forEach(m=>{const c=materialUnitCostUSD(m);
    out.push({key:'mat:'+m.id,src:'mat',id:m.id,name:m.name,stock:num(m.stock)||0,cost:c===null?0:c,costKnown:c!==null,type:m.pkgType||typeOfName(m.name),capMl:num(m.capMl)||parseCap(m.name),perBox:num(m.perBox)||parsePerBox(m.name),inf:!!m.alwaysAvail})});
  return out;
}
const byKey=k=>catalog().find(x=>x.key===k)||null;
window.icPackCatalog=catalog;
/* ---------------- material form: packaging fields ---------------- */
function matFields(){
  const cat=g('matCategory');if(!cat||g('matPackFields'))return;
  const host=cat.closest('.field')||cat.parentElement;
  const box=document.createElement('div');box.className='field';box.id='matPackFields';box.style.gridColumn='1/-1';box.hidden=true;
  box.innerHTML='<label for="matPkgType">نوع التغليف (اختياري)</label><select id="matPkgType"><option value="">— غير محدد —</option>'+TYPES.map(t=>'<option value="'+t[0]+'">'+t[1]+'</option>').join('')+'</select>'
   +'<div id="matPkgCapWrap" hidden style="margin-top:8px"><label for="matCapMl">سعة العبوة بالمل (mL) — مثل 750 أو 1000 أو 3500 أو 5000</label><input id="matCapMl" type="number" min="0" step="any" placeholder="1000"></div>'
   +'<div id="matPkgBoxWrap" hidden style="margin-top:8px"><label for="matPerBox">السعة الافتراضية (عدد العبوات في الكرتون) — مثل 4 أو 6 أو 12</label><input id="matPerBox" type="number" min="0" step="1" placeholder="6"></div>'
   +'<p class="hint">تظهر هذه المادة تلقائياً في قوائم التعبئة داخل «تنفيذ دفعة إنتاج» برصيدها الحالي. وحدة المخزون المناسبة: قطعة.</p>';
  host.insertAdjacentElement('afterend',box);
  const upd=()=>{const on=isPackMat({category:cat.value}),t=g('matPkgType').value;box.hidden=!on;g('matPkgCapWrap').hidden=!(on&&t==='bottle');g('matPkgBoxWrap').hidden=!(on&&t==='carton')};
  cat.addEventListener('change',()=>{upd();if(isPackMat({category:cat.value})&&g('matUnit')&&['kg','L'].includes(g('matUnit').value)&&!g('materialId').value)g('matUnit').value='piece'});
  g('matPkgType').addEventListener('change',upd);
  g('materialForm').addEventListener('reset',()=>setTimeout(()=>{g('matPkgType').value='';g('matCapMl').value='';g('matPerBox').value='';upd()},0));
  window.__icPackUpd=upd;upd();
}
window.icPackFieldsRead=function(obj){
  if(!g('matPkgType'))return;
  if(!isPackMat(obj)){delete obj.pkgType;delete obj.capMl;delete obj.perBox;return}
  const t=g('matPkgType').value;if(t)obj.pkgType=t;else delete obj.pkgType;
  const c=num(g('matCapMl').value),p=Math.floor(num(g('matPerBox').value));
  if(t==='bottle'&&c>0)obj.capMl=c;else delete obj.capMl;
  if(t==='carton'&&p>0)obj.perBox=p;else delete obj.perBox;
};
window.icPackFieldsLoad=function(m){
  if(!g('matPkgType'))return;
  g('matPkgType').value=m.pkgType||'';g('matCapMl').value=m.capMl||'';g('matPerBox').value=m.perBox||'';
  if(window.__icPackUpd)window.__icPackUpd();
};
/* ---------------- searchable combobox (wraps an existing <select>; the select stays the source of truth) ---------------- */
function enhance(sel){
  if(!sel||sel.__icc)return;sel.__icc=1;
  const wrap=document.createElement('div');wrap.className='icc';
  const inp=document.createElement('input');inp.type='text';inp.className='icc-in';inp.autocomplete='off';inp.setAttribute('role','combobox');inp.setAttribute('aria-expanded','false');inp.placeholder='اكتب للبحث…';
  if(sel.id)inp.id=sel.id+'_q';
  const list=document.createElement('div');list.className='icc-list';list.hidden=true;list.setAttribute('role','listbox');
  sel.insertAdjacentElement('afterend',wrap);wrap.appendChild(inp);wrap.appendChild(list);
  // the select stays in the page (visually hidden, not display:none) so scripts and tests can still drive it; the box replaces it for people
  sel.classList.add('icc-native');sel.tabIndex=-1;sel.setAttribute('aria-hidden','true');
  if(sel.classList.contains('grow'))wrap.classList.add('grow');
  if(sel.style.width)wrap.style.width=sel.style.width;if(sel.style.maxWidth)wrap.style.maxWidth=sel.style.maxWidth;if(sel.style.minWidth)wrap.style.minWidth=sel.style.minWidth;
  if(sel.getAttribute('aria-label'))inp.setAttribute('aria-label',sel.getAttribute('aria-label'));
  let hi=-1;
  const opts=()=>[...sel.options];
  const label=()=>{const o=sel.options[sel.selectedIndex];return o&&o.value!==''?o.textContent:''};
  const sync=()=>{if(document.activeElement!==inp)inp.value=label()};
  const paint=q=>{
    const n=icSearchNorm(q||'');let shown=0;list.innerHTML='';hi=-1;
    opts().forEach((o,i)=>{if(shown>=200)return;if(n&&!icSearchNorm(o.textContent+' '+(o.dataset.code||'')).includes(n))return;if(o.value===''&&n)return;
      const d=document.createElement('div');d.className='icc-opt';d.setAttribute('role','option');d.dataset.i=i;d.textContent=o.value===''?'— بدون —':o.textContent;list.appendChild(d);shown++});
    if(!shown){const d=document.createElement('div');d.className='icc-none';d.textContent='لا نتائج';list.appendChild(d)}
  };
  const open=()=>{paint(inp.value===label()?'':inp.value);list.hidden=false;inp.setAttribute('aria-expanded','true')};
  const close=()=>{list.hidden=true;inp.setAttribute('aria-expanded','false');inp.value=label()};
  const pick=i=>{sel.selectedIndex=i;sel.dispatchEvent(new Event('change',{bubbles:true}));close()};
  inp.addEventListener('focus',()=>{inp.select();open()});
  inp.addEventListener('input',()=>{paint(inp.value);list.hidden=false});
  inp.addEventListener('keydown',e=>{const items=[...list.querySelectorAll('.icc-opt')];
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(list.hidden)open();hi=Math.max(0,Math.min(items.length-1,hi+(e.key==='ArrowDown'?1:-1)));items.forEach((x,k)=>x.classList.toggle('on',k===hi));if(items[hi])items[hi].scrollIntoView({block:'nearest'})}
    else if(e.key==='Enter'){if(!list.hidden){e.preventDefault();const t=items[hi>=0?hi:0];if(t)pick(+t.dataset.i)}}
    else if(e.key==='Escape'){if(!list.hidden){e.preventDefault();e.stopPropagation();close()}}});
  list.addEventListener('mousedown',e=>{const t=e.target.closest('.icc-opt');if(t){e.preventDefault();pick(+t.dataset.i)}});
  inp.addEventListener('blur',()=>setTimeout(close,120));
  new MutationObserver(sync).observe(sel,{childList:true,subtree:true,attributes:true});
  sel.addEventListener('change',()=>{inp.value=label()});
  const desc=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value');
  try{Object.defineProperty(sel,'value',{get(){return desc.get.call(this)},set(v){desc.set.call(this,v);sync()},configurable:true})}catch(e){dbgWarn('ignored',e)}
  sync();
  sel.__iccSync=sync;
}
window.icEnhanceSelect=enhance;
const PICKERS=['ingredientSelect','poMat','subMissingMat','bpBottle','bpCap','bpSticker','bpBox','pdPkgItemSelect',
  // v1.2.1: the long customer / product / supplier / formula lists
  'invCust','invPickProd','poSup','pdFormula','costFormula','trFormula','qtFormula','qtCust','slCust','lblFormula','mrpSelF'];
function enhanceAll(){PICKERS.forEach(id=>{const s=g(id);if(s)enhance(s)});document.querySelectorAll('#pdFillBox select[data-f]').forEach(enhance)}
/* ---------------- split-batch filling lines ---------------- */
let lines=[];
const den=()=>num(g('pdDen')&&g('pdDen').value)||1;
const curF=()=>db.formulas.find(f=>f.id===(g('pdFormula')||{}).value)||null;
function batchBase(){const f=curF(),q=num(g('pdQty')&&g('pdQty').value);if(!f||!(q>0))return null;const b=toBasis(q,(g('pdUnit')||{}).value||'kg',f.basis,num(g('pdDen')&&g('pdDen').value));return Number.isFinite(b)&&b>0?b:null}
const basisL=()=>{const f=curF();return f&&f.basis==='L'};
const toLiters=q=>basisL()?q:q/den();
const fromLiters=l=>basisL()?l:l*den();
const baseWord=()=>basisL()?'لتر':'كغ';
function panel(){
  const run=g('pdInstant');if(!run||g('pdFillBox'))return;
  const row=run.closest('.row')||run.parentElement;
  const box=document.createElement('div');box.id='pdFillBox';
  box.innerHTML='<h3 style="margin:0 0 6px">خطوط التعبئة (تقسيم الدفعة على عدة عبوات)</h3>'
   +'<p class="hint">قسّم الدفعة على أحجام عبوات مختلفة، أو على نفس الحجم «في كراتين» و«فلت». أدخل الكمية أو عدد العبوات ويحسب البرنامج الآخر. عند وجود خطوط تُستعمل بدل «ملف التعبئة» و«خصم العبوات الفارغة».</p>'
   +'<div id="pdFillCounter" class="result"></div>'
   +'<div class="table-wrap"><table><thead><tr><th>العبوة</th><th>السعة mL</th><th id="flQtyHead">الكمية</th><th>عدد العبوات</th><th>الكرتون</th><th>عبوات/كرتون</th><th>عدد الكراتين</th><th></th></tr></thead><tbody id="pdFillBody"></tbody></table></div>'
   +'<div class="row" style="margin-top:8px"><button type="button" class="soft" id="pdFillAdd">+ إضافة خط تعبئة</button></div><div id="pdFillCheck" style="margin-top:8px"></div>';
  row.insertAdjacentElement('beforebegin',box);
  g('pdFillAdd').addEventListener('click',()=>{lines.push({id:uid(),pack:'',cap:0,qty:'',units:'',carton:'',perBox:0});paintRows()});
  const body=g('pdFillBody');
  body.addEventListener('click',e=>{const d=e.target.closest('[data-del]');if(d){lines=lines.filter(l=>l.id!==d.dataset.del);paintRows()}});
  body.addEventListener('change',e=>{const t=e.target,tr=t.closest('tr');if(!tr)return;const l=lines.find(x=>x.id===tr.dataset.id);if(!l)return;
    if(t.dataset.f==='pack'){l.pack=t.value;const c=byKey(l.pack);l.cap=c?c.capMl:0;calcFromQty(l);paintRows()}
    else if(t.dataset.f==='carton'){l.carton=t.value;const c=byKey(l.carton);l.perBox=c&&c.perBox?c.perBox:(l.carton?l.perBox:0);paintRows()}});
  body.addEventListener('input',e=>{const t=e.target,tr=t.closest('tr');if(!tr||t.tagName!=='INPUT')return;const l=lines.find(x=>x.id===tr.dataset.id);if(!l)return;
    const f=t.dataset.f;
    if(f==='cap'){l.cap=num(t.value);calcFromQty(l)}
    else if(f==='qty'){l.qty=t.value;calcFromQty(l)}
    else if(f==='units'){l.units=t.value;calcFromUnits(l)}
    else if(f==='perbox'){l.perBox=Math.floor(num(t.value))}
    refreshCalc(tr,l)});
  paintRows();
}
function calcFromQty(l){const q=num(l.qty);if(q>0&&l.cap>0)l.units=String(Math.round(toLiters(q)*1000/l.cap));else if(!(q>0))l.units=''}
function calcFromUnits(l){const u=num(l.units);if(u>0&&l.cap>0)l.qty=String(Math.round(fromLiters(u*l.cap/1000)*1e6)/1e6);else if(!(u>0))l.qty=''}
const boxesOf=l=>{const u=num(l.units);return l.carton&&l.perBox>0&&u>0?Math.ceil(u/l.perBox-1e-9):0};
function paintRows(){
  const body=g('pdFillBody');if(!body)return;
  const cat=catalog();
  const opt=(c,sel)=>'<option value="'+E(c.key)+'"'+(c.key===sel?' selected':'')+'>'+E(c.name)+(c.capMl?' — '+fmt(c.capMl,0)+' mL':'')+' — رصيد '+(c.inf?'∞':fmt(c.stock,0))+'</option>';
  body.innerHTML=lines.length?lines.map(l=>{
    const bottles=cat.filter(c=>c.type==='bottle'),cartons=cat.filter(c=>c.type==='carton');
    return '<tr data-id="'+E(l.id)+'"><td><select data-f="pack"><option value="">— اختر العبوة —</option>'+bottles.map(c=>opt(c,l.pack)).join('')+'</select></td>'
     +'<td><input data-f="cap" type="number" min="0" step="any" value="'+(l.cap||'')+'"></td>'
     +'<td><input data-f="qty" type="number" min="0" step="any" value="'+E(l.qty)+'"></td>'
     +'<td><input data-f="units" type="number" min="0" step="1" value="'+E(l.units)+'"></td>'
     +'<td><select data-f="carton"><option value="">— بدون كرتون —</option>'+cartons.map(c=>opt(c,l.carton)).join('')+'</select></td>'
     +'<td><input data-f="perbox" type="number" min="0" step="1" value="'+(l.perBox||'')+'"'+(l.carton?'':' disabled')+'></td>'
     +'<td data-k="boxes">'+(boxesOf(l)||'—')+'</td><td><button type="button" class="danger small" data-del="'+E(l.id)+'">✕</button></td></tr>'}).join('')
    :'<tr><td colspan="8" class="empty">لا خطوط تعبئة. اضغط «+ إضافة خط تعبئة»، أو اترك الجدول فارغاً لاستعمال «ملف التعبئة» القديم.</td></tr>';
  const h=g('flQtyHead');if(h)h.textContent='الكمية ('+baseWord()+')';
  enhanceAll();refreshCalc();
}
function refreshCalc(tr,l){
  if(tr&&l){const ub=tr.querySelector('[data-f=units]'),qb=tr.querySelector('[data-f=qty]'),bx=tr.querySelector('[data-k=boxes]'),pb=tr.querySelector('[data-f=perbox]');
    if(document.activeElement!==ub)ub.value=l.units;if(document.activeElement!==qb)qb.value=l.qty;if(bx)bx.textContent=boxesOf(l)||'—';if(pb&&document.activeElement!==pb&&l.perBox)pb.value=l.perBox}
  const total=baseTotal(),B=batchBase(),c=g('pdFillCounter'),chk=g('pdFillCheck');if(!c)return;
  if(B===null){c.className='result';c.textContent='اختر التركيبة وحجم الدفعة لعرض عدّاد التوزيع.';if(chk)chk.innerHTML='';return}
  const rem=R9(B-total);
  c.className='result'+(rem<-1e-6?' bad':'');
  c.innerHTML='الموزّع من الدفعة: <b>'+fmt(total,3)+'</b> من <b>'+fmt(B,3)+'</b> '+baseWord()+' · المتبقي: <b>'+fmt(rem,3)+'</b>'+(rem<-1e-6?' — <span class="ic-bad">أكثر من حجم الدفعة!</span>':rem>1e-6&&lines.length?' (يبقى سائباً دون تعبئة)':'');
  if(chk){const p=plan(false);chk.innerHTML=p&&p.problems.length?'<p class="notice">'+p.problems.map(E).join('<br>')+'</p>':(p&&lines.length?'<p class="hint">المطلوب: '+p.needs.map(n=>E(n.name)+' × '+fmt(n.need,0)+' (رصيد '+(n.inf?'∞':fmt(n.stock,0))+')').join(' · ')+'</p>':'')}
}
const baseTotal=()=>lines.reduce((a,l)=>a+(num(l.qty)||0),0);
/* what the lines need from stock + validation */
function plan(strict){
  const B=batchBase(),problems=[],need=new Map();
  lines.forEach((l,i)=>{const n='خط '+(i+1)+': ';const c=byKey(l.pack),u=num(l.units),q=num(l.qty);
    if(!c){if(strict)problems.push(n+'اختر العبوة.');return}
    if(!(l.cap>0)){problems.push(n+'أدخل سعة العبوة بالمل.');return}
    if(!(q>0)||!(u>0)){if(strict)problems.push(n+'أدخل الكمية أو عدد العبوات.');return}
    need.set(c.key,(need.get(c.key)||0)+u);
    if(l.carton){const k=byKey(l.carton);if(!k)problems.push(n+'صنف الكرتون غير موجود.');else if(!(l.perBox>0))problems.push(n+'حدّد عدد العبوات في الكرتون.');else need.set(k.key,(need.get(k.key)||0)+boxesOf(l))}});
  const needs=[...need.entries()].map(([k,v])=>{const c=byKey(k);return {key:k,name:c.name,need:v,stock:c.stock,inf:c.inf,c:c}});
  needs.forEach(n=>{if(!n.inf&&n.need>n.stock+1e-9)problems.push('رصيد «'+n.name+'» ('+fmt(n.stock,0)+') لا يكفي؛ المطلوب '+fmt(n.need,0)+'.')});
  if(B!==null&&baseTotal()>B+1e-6)problems.push('مجموع خطوط التعبئة ('+fmt(baseTotal(),3)+') أكبر من حجم الدفعة ('+fmt(B,3)+').');
  return {problems:problems,needs:needs,B:B};
}
/* ---------------- run: wrap runBatch (outermost) ---------------- */
const prevRun=window.runBatch;
window.runBatch=function(){
  const used=lines.filter(l=>l.pack||num(l.qty)>0||num(l.units)>0);
  if(!used.length)return prevRun.apply(this,arguments);
  const p=plan(true);
  if(!p.problems.length&&p.B===null)p.problems.push('اختر التركيبة وحجم الدفعة.');
  if(p.problems.length){message('🛑 لا يمكن بدء الإنتاج: '+p.problems.join(' | '),false);refreshCalc();return}
  const f=curF();
  const snapshot=used.map(l=>({l:l,c:byKey(l.pack),k:l.carton?byKey(l.carton):null,qty:num(l.qty),units:Math.round(num(l.units)),boxes:boxesOf(l),perBox:l.perBox,cap:l.cap}));
  const prof=g('pdPackProfile'),profV=prof?prof.value:'',leg=g('pdPkgItemSelect'),legV=leg?leg.value:'';
  if(prof)prof.value='';if(leg)leg.value='';
  const before=db.batches.length;let r;
  try{r=prevRun.apply(this,arguments)}finally{if(prof)prof.value=profV;if(leg)leg.value=legV}
  if(db.batches.length<=before)return r;
  const nb=db.batches[db.batches.length-1],rawCost=nb.cost===null||nb.cost===undefined?null:num(nb.cost),nq=num(nb.qty)||p.B;
  // deduct every container / carton from its own stock (old packaging items or raw-material packs)
  p.needs.forEach(n=>{const c=n.c;if(c.src==='pkg'){const o=(db.packaging||[]).find(x=>x.id===c.id);if(o)o.stock=R9(Math.max(0,num(o.stock)-n.need))}
    else{const m=db.materials.find(x=>x.id===c.id);if(m&&!m.alwaysAvail)icTakeFromLots(m,n.need)}});
  const fl=[],fc=[];
  snapshot.forEach(s=>{
    const liquid=rawCost===null?null:rawCost*(s.qty/nq),pack=s.units*s.c.cost+(s.k&&s.boxes?s.boxes*s.k.cost:0);
    fl.push({packKey:s.c.key,packName:s.c.name,capMl:s.cap,qty:s.qty,units:s.units,cartonKey:s.k?s.k.key:'',cartonName:s.k?s.k.name:'',perBox:s.k?s.perBox:0,cartons:s.boxes,baseUnit:R9(fromLiters(s.cap/1000))});
    // full cost of ONE ready unit = its liquid + the empty container + its share of a carton (carton price ÷ units per carton)
    const share=s.k&&s.perBox>0?s.k.cost/s.perBox:0,liqU=liquid===null||!(s.units>0)?null:liquid/s.units,bottle=num(s.c.cost)||0;
    const unitFull=liqU===null?null:liqU+bottle+share;
    fc.push({liquid:liquid===null?null:R9(liquid),pack:R9(pack),bottle:R9(bottle),cartonShare:R9(share),liquidPerUnit:liqU===null?null:R9(liqU),perUnit:unitFull===null?null:R9(unitFull),
      total:liquid===null?null:R9(liquid+pack),refill:bottle===0&&!s.k,
      // an incomplete last carton costs a whole carton: the difference from the per-unit share is tracked, not hidden
      cartonWaste:R9(Math.max(0,pack-s.units*(bottle+share)))});
  });
  nb.fillLines=fl;nb.fillCost=fc;nb.packedUnits=fl.reduce((a,x)=>a+x.units,0);nb.pkgCostUSD=R9(fc.reduce((a,x)=>a+x.pack,0));
  nb.unpackedQty=R9(Math.max(0,nq-baseTotal()));nb.looseCost=rawCost===null?null:R9(rawCost*nb.unpackedQty/nq);
  nb.deductedPackaging=fl.map(x=>x.units+' × '+x.packName+(x.cartons?' + '+x.cartons+' × '+x.cartonName:'')).join('، ');
  try{recordAuditV19('خصم تغليف بخطوط تعبئة',nb.lot,nb.deductedPackaging)}catch(e){dbgWarn('ignored',e)}
  saveDB();lines=[];paintRows();renderAll();
  message('📦 خُصم التغليف لخطوط التعبئة: '+nb.deductedPackaging+(nb.unpackedQty>1e-6?' — يبقى '+fmt(nb.unpackedQty,3)+' '+baseWord()+' سائباً':'')+'.');
  return r;
};
window.icGuardOwnerFns(['runBatch']);
/* ---------------- hooks ---------------- */
document.addEventListener('input',e=>{const t=e.target;if(t&&t.id&&/^(pdFormula|pdQty|pdUnit|pdDen)$/.test(t.id)){lines.forEach(calcFromQty);paintRows()}});
document.addEventListener('change',e=>{const t=e.target;if(t&&t.id&&/^(pdFormula|pdQty|pdUnit|pdDen)$/.test(t.id)){lines.forEach(calcFromQty);paintRows()}});
const ra=window.renderAll;
if(typeof ra==='function')window.renderAll=function(){const r=ra.apply(this,arguments);try{matFields();panel();enhanceAll();const b=g('pdFillBody');if(b&&!b.contains(document.activeElement))paintRows()}catch(e){dbgWarn('ignored',e)}return r};
/* instant filter above the stock-count table (الجرد) */
function countFilter(){
  const body=g('icCountBody');if(!body)return;
  let f=g('icCountSearch');
  if(!f){const wrap=body.closest('.table-wrap')||body.parentElement;f=document.createElement('input');f.id='icCountSearch';f.placeholder='ابحث في الجرد (اسم الصنف)…';f.setAttribute('aria-label','بحث في الجرد');f.style.maxWidth='320px';f.style.marginBottom='8px';wrap.insertAdjacentElement('beforebegin',f);f.addEventListener('input',applyCountFilter)}
  applyCountFilter();
}
function applyCountFilter(){const f=g('icCountSearch'),body=g('icCountBody');if(!f||!body)return;const q=f.value;[...body.rows].forEach(tr=>{tr.style.display=!q||icSearchMatch(tr.textContent,q)?'':'none'})}
const st2=window.showTab;
if(typeof st2==='function')window.showTab=function(id){const r=st2.apply(this,arguments);try{if(id==='invcount')countFilter();if(id==='stock'){panel();paintRows()}}catch(e){dbgWarn('ignored',e)}return r};
window.icFill={lines:()=>lines,setLines:a=>{lines=a;paintRows()},plan:plan,render:paintRows};
matFields();panel();enhanceAll();countFilter();
})();
