// v1.3.0 item 4 — three price tiers per product AND per container form, product / container pictures, the tier switch bar with a walk-in
// cash customer, and the QUICK POS: released products as cards (picture, name + container, stock, price of the chosen tier) that fill the invoice.
(function(){
'use strict';
const g=id=>document.getElementById(id);
const E=s=>escapeHtml(s);
const R6=x=>Math.round(x*1e6)/1e6;
const isOwner=()=>typeof icCurrentRole!=='function'||icCurrentRole()==='owner';
const isPk=u=>typeof u==='string'&&u.indexOf('pk:')===0;
const fOf=id=>(db.formulas||[]).find(f=>f.id===id);
const TIERS=[['retail','مفرق'],['wholesale','جملة'],['distribution','مندوب / موزع']];
const okImg=s=>typeof s==='string'&&/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+\/=]+$/.test(s)&&s.length<400000;

/* ---------- 1) prices per container form: f.packPricing[packKey][tier] ---------- */
const pc=window.icPricingCell;
window.icPricingCell=function(f,unit,tier){
  if(isPk(unit)&&f&&f.packPricing){const e=f.packPricing[unit.slice(3)];const v=e?e[tier]:undefined;
    if(v!==undefined&&v!==null&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0)return Number(v)}
  return pc.apply(this,arguments);
};
function formsOf(f){   // every container form this product was ever filled in (not only the ones in stock)
  const m=new Map();
  (db.batches||[]).filter(b=>b.fid===f.id).forEach(b=>(Array.isArray(b.fillLines)?b.fillLines:[]).forEach(l=>{if(l.packKey&&!m.has(l.packKey))m.set(l.packKey,l.packName||'عبوة')}));
  return [...m.entries()].map(([key,name])=>({key:key,name:name}));
}
function fullCost(f,unit){
  const bs=(db.batches||[]).filter(b=>b.fid===f.id).slice().reverse();
  for(const b of bs){let c=null;try{c=icSaleUnitCost(f,b,unit)}catch(e){dbgWarn('ignored',e)}if(c!==null&&c!==undefined&&Number.isFinite(c)&&c>=0)return c}
  return null;
}
window.icPkPricingSave=function(fid,map){
  if(!isOwner()){message('تعديل الأسعار للمالك فقط.',false);return false}
  const f=fOf(fid);if(!f){message('اختر المنتج.',false);return false}
  const out={};
  for(const key in (map||{})){const row={};let any=false;
    for(const [t] of TIERS){const v=map[key]?map[key][t]:'';if(v===''||v===null||v===undefined)continue;const n=Number(v);
      if(!Number.isFinite(n)||n<0){message('سعر غير صحيح لشكل العبوة «'+key+'».',false);return false}row[t]=R6(n);any=true}
    if(any)out[key]=row}
  if(Object.keys(out).length)f.packPricing=out;else delete f.packPricing;
  f.updatedAt=new Date().toISOString();
  try{recordAuditV19('أسعار أشكال العبوات',f.name,Object.keys(out).length+' شكل')}catch(e){dbgWarn('ignored',e)}
  saveDB();renderAll();return true;
};
/* suggest from the FULL cost with a profit % per tier (the screen fills the boxes; nothing is saved until «حفظ») */
window.icPkPricingSuggest=function(fid,pcts){
  const f=fOf(fid),out={};if(!f)return out;
  formsOf(f).forEach(e=>{const c=fullCost(f,'pk:'+e.key);if(c===null)return;const row={};
    TIERS.forEach(([t])=>{const p=pcts?pcts[t]:'';if(p!==''&&p!==undefined&&p!==null&&Number.isFinite(Number(p)))row[t]=R6(c*(1+Number(p)/100))});
    if(Object.keys(row).length)out[e.key]=row});
  return out;
};

/* ---------- 2) pictures ---------- */
window.icImgCompress=function(file,max){
  return new Promise((res,rej)=>{
    if(!file||!/^image\//.test(file.type||'')){rej(new Error('ليست صورة'));return}
    const fr=new FileReader();fr.onerror=()=>rej(new Error('تعذّرت قراءة الملف'));
    fr.onload=()=>{const im=new Image();im.onerror=()=>rej(new Error('صورة غير صالحة'));
      im.onload=()=>{const k=Math.min(1,(max||160)/Math.max(im.width,im.height,1)),w=Math.max(1,Math.round(im.width*k)),h=Math.max(1,Math.round(im.height*k));
        const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(im,0,0,w,h);
        res(c.toDataURL('image/jpeg',0.72))};
      im.src=fr.result};
    fr.readAsDataURL(file);
  });
};
window.icSetImage=function(fid,key,url){
  if(!isOwner()){message('الصور للمالك فقط.',false);return false}
  const f=fOf(fid);if(!f)return false;
  if(url&&!okImg(url)){message('صورة غير صالحة.',false);return false}
  if(key){f.packImg=f.packImg||{};if(url)f.packImg[key]=url;else delete f.packImg[key];if(!Object.keys(f.packImg).length)delete f.packImg}
  else{if(url)f.img=url;else delete f.img}
  f.updatedAt=new Date().toISOString();saveDB();return true;
};
const imgOf=(f,unit)=>{const u=isPk(unit)?(f.packImg&&f.packImg[unit.slice(3)]):null;const v=u||f.img;return okImg(v)?v:''};
window.icProductImage=imgOf;

/* ---------- the editor panel under «المنتجات والأسعار» ---------- */
function panelHtml(f){
  const forms=formsOf(f);
  const thumb=(url,id)=>'<span class="ic-thumb" id="'+id+'">'+(url?'<img alt="" src="'+E(url)+'">':'—')+'</span>';
  let rows='<tr><td><b>صورة المنتج</b></td><td colspan="4">'+thumb(okImg(f.img)?f.img:'','pkImgMain')+' <input type="file" accept="image/*" data-pkimg="" aria-label="صورة المنتج"> <button class="soft small" type="button" data-pkimgrm="">حذف الصورة</button></td></tr>';
  forms.forEach(e=>{const row=f.packPricing&&f.packPricing[e.key]||{},c=fullCost(f,'pk:'+e.key);
    rows+='<tr data-key="'+E(e.key)+'"><td><b>'+E(e.name)+'</b><div class="hint" data-v110-hide>التكلفة الكاملة: '+(c===null?'—':'$'+fmt(c,3))+'</div></td>'
      +TIERS.map(([t])=>'<td><input type="number" min="0" step="any" data-pt="'+t+'" value="'+E(row[t]===undefined?'':row[t])+'" style="width:100px" aria-label="'+E(e.name)+' '+t+'"></td>').join('')
      +'<td>'+thumb(okImg(f.packImg&&f.packImg[e.key])?f.packImg[e.key]:'','pkImg_'+e.key.replace(/[^A-Za-z0-9_-]/g,'_'))+' <input type="file" accept="image/*" data-pkimg="'+E(e.key)+'" aria-label="صورة '+E(e.name)+'"> <button class="soft small" type="button" data-pkimgrm="'+E(e.key)+'">حذف</button></td></tr>'});
  return '<div id="icPkPricing" style="margin-top:14px;border-top:1px dashed #94a3b8;padding-top:10px"><h3>🧴 أسعار أشكال العبوات (مفرق · جملة · مندوب/موزع) والصور</h3>'
   +'<p class="hint">للمنتج الواحد سعر مستقل لكل شكل عبوة. اتركه فارغاً ليُحسب من سعر اللتر × سعة العبوة. الصور تُضغط تلقائياً وتُحفظ داخل البرنامج.</p>'
   +'<div class="row" style="gap:8px;flex-wrap:wrap;align-items:end;margin:8px 0" data-v110-hide>'+TIERS.map(([t,n])=>'<div class="field"><label for="pkPct_'+t+'">نسبة الربح % ('+n+')</label><input id="pkPct_'+t+'" type="number" min="0" step="any" style="width:90px"></div>').join('')
   +'<button class="soft" type="button" data-pkact="calc">احسب الأسعار من التكلفة الكاملة</button><span class="hint">تملأ أسعار الوحدات أعلاه (لتر/قطعة/صندوق) وأسعار العبوات هنا؛ راجعها ثم احفظ.</span></div>'
   +(forms.length?'<div class="table-wrap"><table><thead><tr><th>الشكل</th>'+TIERS.map(t=>'<th>'+t[1]+' $</th>').join('')+'<th>الصورة</th></tr></thead><tbody>'+rows+'</tbody></table></div>'
   :'<div class="table-wrap"><table><tbody>'+rows+'</tbody></table></div><p class="hint">لا توجد أشكال عبوات لهذا المنتج بعد — تظهر بعد تنفيذ دفعة بخطوط تعبئة.</p>')
   +'<div class="row" style="margin-top:8px"><button class="primary" type="button" data-pkact="save">حفظ أسعار العبوات</button></div></div>';
}
function collect(){const m={};document.querySelectorAll('#icPkPricing tr[data-key]').forEach(tr=>{const row={};tr.querySelectorAll('input[data-pt]').forEach(i=>{row[i.dataset.pt]=i.value});m[tr.dataset.key]=row});return m}
function wirePanel(){
  const box=g('ppEditor');if(!box||box.dataset.pkWired)return;box.dataset.pkWired='1';
  box.addEventListener('click',e=>{
    const f=fOf(window.icPpEditingId&&window.icPpEditingId());if(!f)return;
    const a=e.target.closest('[data-pkact]');
    if(a&&a.dataset.pkact==='save'){if(window.icPkPricingSave(f.id,collect()))message('✔ حُفظت أسعار أشكال العبوات.')}
    else if(a&&a.dataset.pkact==='calc'){const p={};TIERS.forEach(([t])=>p[t]=g('pkPct_'+t).value);
      if(TIERS.every(([t])=>p[t]==='')){message('اكتب نسبة ربح واحدة على الأقل.',false);return}
      const m=window.icPkPricingSuggest(f.id,p);let n=0;
      document.querySelectorAll('#icPkPricing tr[data-key]').forEach(tr=>{const r=m[tr.dataset.key];if(r)tr.querySelectorAll('input[data-pt]').forEach(i=>{if(r[i.dataset.pt]!==undefined){i.value=String(r[i.dataset.pt]);n++}})});
      let costs={};try{costs=icProductCosts(f)||{}}catch(x){dbgWarn('ignored',x)}
      ['base','psc','box'].forEach(un=>{const c=costs[un];if(c===null||c===undefined||!Number.isFinite(c))return;
        TIERS.forEach(([t])=>{if(p[t]==='')return;const i=g('ppP_'+un+'_'+t);if(i&&!i.disabled){i.value=String(R6(c*(1+Number(p[t])/100)));i.dispatchEvent(new Event('input',{bubbles:true}));n++}})});
      if(!n){message('لا توجد تكلفة كاملة معروفة لهذا المنتج.',false);return}
      message('اقتُرحت '+n+' سعراً — راجعها ثم احفظ (حفظ أسعار العبوات + حفظ الوحدات).')}
    const r=e.target.closest('[data-pkimgrm]');
    if(r&&window.icSetImage(f.id,r.dataset.pkimgrm||null,'')){const tb=box.querySelector('#icPkPricing');if(tb)tb.outerHTML=panelHtml(f)}
  });
  box.addEventListener('change',async e=>{
    const inp=e.target.closest&&e.target.closest('input[type=file][data-pkimg]');if(!inp)return;
    const f=fOf(window.icPpEditingId&&window.icPpEditingId());if(!f||!inp.files||!inp.files[0])return;
    try{const url=await window.icImgCompress(inp.files[0],160);if(window.icSetImage(f.id,inp.dataset.pkimg||null,url)){const tb=box.querySelector('#icPkPricing');if(tb)tb.outerHTML=panelHtml(f);message('✔ حُفظت الصورة (مضغوطة).')}}
    catch(x){message('تعذّر حفظ الصورة: '+(x&&x.message||x),false)}
  });
}
let editing=null;window.icPpEditingId=()=>editing;
const pe=window.icPpEdit;
window.icPpEdit=function(id){const r=pe.apply(this,arguments);
  try{editing=id;const box=g('ppEditor'),f=fOf(id);if(box&&f&&isOwner()&&!box.hidden){wirePanel();const old=box.querySelector('#icPkPricing');if(old)old.remove();box.insertAdjacentHTML('beforeend',panelHtml(f))}}catch(x){dbgWarn('ignored',x)}
  return r};
window.icGuardOwnerFns(['icPkPricingSave','icSetImage']);

/* ---------- 3) tier bar + walk-in customer ---------- */
window.icWalkinCustomer=function(){
  db.customers=db.customers||[];let c=db.customers.find(x=>x.walkin);
  if(!c){c={id:'walkin-cash',name:'زبون نقدي عابر',type:'تجزئة',walkin:true};db.customers.push(c);saveDB()}
  return c;
};
const curTier=()=>(g('invTier')||{}).value||'retail';
function setTier(t){
  const s=g('invTier');if(!s)return;s.value=t;
  icInvLines.forEach(L=>{if(L.auto)icInvSuggest(L)});   // a price typed by hand on a line is kept
  icInvRenderLines();icInvRecalc();paintBar();if(posOpen)paintPos();
}
function paintBar(){
  const bar=g('icTierBar');if(!bar)return;const t=curTier(),cid=(g('invCust')||{}).value;
  bar.querySelectorAll('button[data-tier]').forEach(b=>{b.classList.toggle('primary',b.dataset.tier===t);b.classList.toggle('soft',b.dataset.tier!==t);b.setAttribute('aria-pressed',b.dataset.tier===t?'true':'false')});
  const w=g('icWalkin');if(w){const on=!!(db.customers||[]).find(c=>c.walkin&&c.id===cid);w.classList.toggle('primary',on);w.classList.toggle('soft',!on)}
}
function buildBar(){
  const panel=g('invPanel');if(!panel||g('icTierBar'))return;
  const grid=panel.querySelector('.grid');if(!grid)return;
  const bar=document.createElement('div');bar.id='icTierBar';bar.className='row';bar.style.cssText='margin:8px 0;gap:6px;flex-wrap:wrap;align-items:center';
  bar.innerHTML='<b>مستوى التسعير:</b>'+TIERS.map(([t,n])=>'<button type="button" class="soft" data-tier="'+t+'">'+n+'</button>').join('')
    +'<button type="button" class="soft" id="icWalkin">👤 زبون نقدي عابر</button><button type="button" class="soft" id="icPosToggle">🛒 البيع السريع (بطاقات)</button>';
  grid.insertAdjacentElement('afterend',bar);
  const pos=document.createElement('div');pos.id='icPos';pos.hidden=true;pos.style.cssText='margin:8px 0;padding:10px;border:2px solid var(--green);border-radius:12px';
  bar.insertAdjacentElement('afterend',pos);
  bar.addEventListener('click',e=>{
    const t=e.target.closest('button[data-tier]');if(t){setTier(t.dataset.tier);return}
    if(e.target.closest('#icWalkin')){const c=window.icWalkinCustomer();icInvRenderCustomers();const s=g('invCust');s.value=c.id;s.dispatchEvent(new Event('change',{bubbles:true}));
      g('invPayMode').value='cash';setTier('retail');return}
    if(e.target.closest('#icPosToggle')){posOpen=!posOpen;pos.hidden=!posOpen;if(posOpen)paintPos();else pos.innerHTML=''}
  });
  pos.addEventListener('click',onPos);pos.addEventListener('input',e=>{if(e.target.id==='posQ'||e.target.id==='posCat')paintPos(true)});
  paintBar();
}
document.addEventListener('change',e=>{const t=e.target;if(t&&(t.id==='invCust'||t.id==='invTier')){paintBar();if(posOpen)paintPos()}});

/* ---------- 4) the quick POS cards ---------- */
let posOpen=false;
const norm=s=>String(s||'').toLowerCase().replace(/[\u064B-\u0652\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/\s+/g,' ').trim();
function items(){
  const out=[];
  (db.formulas||[]).forEach(f=>{
    const bs=(db.batches||[]).filter(b=>b.fid===f.id&&icSellable(b)&&icBatchRemaining(b)>1e-9);if(!bs.length)return;
    const rem=bs.reduce((a,b)=>a+icBatchRemaining(b),0);
    let forms=[];try{forms=icPackForms(f).filter(e=>e.stock>0)}catch(x){dbgWarn('ignored',x)}
    const packBase=forms.reduce((a,e)=>a+e.stock*e.per,0),loose=Math.max(0,rem-packBase);
    const bl=icBaseLabel(f);
    if(loose>1e-9||!forms.length)out.push({f:f,unit:'base',title:f.name,sub:forms.length?'فلت / إعادة تعبئة':bl,stock:forms.length?loose:rem,stockTxt:fmt(forms.length?loose:rem,2)+' '+bl});
    try{window.icSalesUnitOptions(f).forEach(o=>{if(o[0]==='base'||isPk(o[0]))return;const fac=icUnitFactor(f,o[0]);if(!(fac>0))return;const st=Math.floor(rem/fac+1e-9);if(st>0)out.push({f:f,unit:o[0],title:f.name,sub:o[1].replace(/\s*\(.*$/,''),stock:st,stockTxt:fmt(st,0)+' '+o[1].replace(/\s*\(.*$/,'')})})}catch(x){dbgWarn('ignored',x)}
    forms.forEach(e=>out.push({f:f,unit:'pk:'+e.key,title:f.name,sub:e.name,stock:e.stock,stockTxt:fmt(e.stock,0)+' عبوة'}));
  });
  return out.sort((a,b)=>String(a.f.name).localeCompare(String(b.f.name),'ar'));
}
const inCart=(f,unit)=>icInvLines.filter(L=>!L.bonus&&L.batchId&&icInvFormula(L)&&icInvFormula(L).id===f.id&&L.unit===unit).reduce((a,L)=>a+num(L.qty),0);
function paintPos(keepFocus){
  const box=g('icPos');if(!box)return;
  const q0=g('posQ')?g('posQ').value:'',c0=g('posCat')?g('posCat').value:'';
  const all=items(),cats=[...new Set(all.map(i=>i.f.type).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
  const q=norm(q0),shown=all.filter(i=>(!c0||i.f.type===c0)&&(!q||norm(i.title+' '+i.sub).indexOf(q)>=0));
  const tier=curTier(),tn=(TIERS.find(t=>t[0]===tier)||[0,''])[1];
  let cartN=0,cartV=0;icInvLines.forEach(L=>{if(L.bonus)return;cartN+=num(L.qty)>0?1:0;cartV+=num(L.qty)*num(L.price)});
  box.innerHTML='<div class="row" style="gap:8px;flex-wrap:wrap;align-items:end;margin-bottom:8px"><b>🛒 البيع السريع</b><span class="tag">السعر: '+E(tn)+'</span>'
    +'<input id="posQ" type="search" placeholder="ابحث باسم المنتج أو العبوة…" value="'+E(q0)+'" style="flex:1;min-width:160px" aria-label="بحث">'
    +'<select id="posCat" aria-label="الفئة"><option value="">كل الفئات</option>'+cats.map(c=>'<option value="'+E(c)+'"'+(c===c0?' selected':'')+'>'+E(c)+'</option>').join('')+'</select>'
    +'<span class="tag" id="posCart">'+cartN+' سطر · '+E(icDual(cartV))+'</span></div>'
    +'<div id="posGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px">'
    +(shown.length?shown.map(i=>{const p=icPricingCell(i.f,i.unit,tier),n=inCart(i.f,i.unit),img=imgOf(i.f,i.unit),k=E(i.f.id+'|'+i.unit);
      return '<div class="ic-card" data-card="'+k+'" style="border:1px solid #cbd5e1;border-radius:12px;padding:8px;background:#fff;display:flex;flex-direction:column;gap:4px;'+(n>0?'outline:2px solid var(--green);':'')+'">'
       +'<button type="button" data-pos="add" data-k="'+k+'" style="all:unset;cursor:pointer;display:flex;flex-direction:column;gap:4px;align-items:center;text-align:center">'
       +(img?'<img alt="" src="'+E(img)+'" style="width:72px;height:72px;object-fit:cover;border-radius:8px">':'<span style="width:72px;height:72px;display:flex;align-items:center;justify-content:center;font-size:32px;background:#f1f5f9;border-radius:8px">🧴</span>')
       +'<b style="font-size:13px">'+E(i.title)+'</b><span class="hint">'+E(i.sub)+'</span><span class="hint">متوفر: '+E(i.stockTxt)+'</span>'
       +'<b dir="ltr" style="color:var(--green)">'+(p===null?'— بلا سعر —':'$'+p.toFixed(2))+'</b></button>'
       +'<div class="row" style="justify-content:center;gap:6px"><button type="button" class="soft small" data-pos="dec" data-k="'+k+'" aria-label="إنقاص">−</button><b data-qty>'+(n>0?fmt(n,n%1?2:0):'0')+'</b><button type="button" class="soft small" data-pos="inc" data-k="'+k+'" aria-label="زيادة">+</button></div></div>'}).join('')
      :'<p class="empty" style="grid-column:1/-1">لا توجد منتجات مفرج عنها مطابقة.</p>')+'</div>';
  if(keepFocus){const s=g('posQ');if(s){s.focus();try{s.setSelectionRange(s.value.length,s.value.length)}catch(x){dbgWarn('ignored',x)}}}
}
/* set the TOTAL quantity of (product, unit) on the invoice; the lines are re-allocated oldest batch first and a price typed by hand is kept */
window.icPosSet=function(fid,unit,total){
  const f=fOf(fid);if(!f)return null;total=Math.max(0,total);
  const mine=icInvLines.filter(L=>!L.bonus&&L.batchId&&icInvFormula(L)&&icInvFormula(L).id===f.id&&L.unit===unit);
  const keepPrice=mine.find(L=>!L.auto&&L.price!=='');
  icInvLines=icInvLines.filter(L=>L.bonus?false:!mine.includes(L)).filter(L=>L.batchId||num(L.qty)>0||L.price!=='');
  let r={lines:[],short:0};
  if(total>0){r=window.icInvAllocate(f,unit,total,false,icInvReserved(false));
    r.lines.forEach(L=>{if(keepPrice){L.price=keepPrice.price;L.auto=false}else icInvSuggest(L);icInvLines.push(L)})}
  if(!icInvLines.length)icInvLines.push(icInvNewLine());
  icInvSyncBonus();icInvRenderLines();icInvRecalc();
  if(r.short>0)message('⚠ المتوفر أقل من المطلوب بمقدار '+fmt(r.short,2)+'؛ أُضيف المتاح فقط.',false);
  return r;
};
function onPos(e){
  const b=e.target.closest('button[data-pos]');if(!b)return;
  const [fid,unit]=b.dataset.k.split('|').length>2?[b.dataset.k.split('|')[0],b.dataset.k.split('|').slice(1).join('|')]:b.dataset.k.split('|');
  const f=fOf(fid);if(!f)return;
  const cur=inCart(f,unit);
  window.icPosSet(fid,unit,b.dataset.pos==='dec'?Math.max(0,cur-1):cur+1);
  paintPos(true);
}
window.icPosPaint=paintPos;
['icPosSet','icWalkinCustomer'].forEach(n=>{try{IC_ACTS.add(n)}catch(x){dbgWarn('ignored',x)}});

/* ---------- 5) rep catalog (read-only cards with the rep's own prices) ---------- */
function catalog(){
  const sec=g('distribution');if(!sec||!g('dsLoad'))return;
  let box=g('dsCatalog');if(!box){box=document.createElement('div');box.id='dsCatalog';box.className='panel';sec.appendChild(box);
    box.addEventListener('change',e=>{if(e.target.id==='catRep')catalog()})}
  const reps=(db.reps||[]).filter(r=>!r.inactive),keep=g('catRep')?g('catRep').value:'';
  if(!reps.length){box.innerHTML='<h2>📒 كتالوج المندوب</h2><p class="hint">أضف موزعاً ليظهر الكتالوج.</p>';return}
  const rid=reps.some(r=>r.id===keep)?keep:reps[0].id,rep=reps.find(r=>r.id===rid);
  const cards=items().map(i=>{const p=icDist.priceFor(rep,i.f,i.unit),img=imgOf(i.f,i.unit);
    return '<div style="border:1px solid #cbd5e1;border-radius:12px;padding:8px;text-align:center;background:#fff">'+(img?'<img alt="" src="'+E(img)+'" style="width:64px;height:64px;object-fit:cover;border-radius:8px">':'<div style="font-size:28px">🧴</div>')
     +'<div><b style="font-size:13px">'+E(i.title)+'</b></div><div class="hint">'+E(i.sub)+'</div><div class="hint">متوفر: '+E(i.stockTxt)+'</div><b dir="ltr" style="color:var(--green)">'+(p===null?'—':'$'+p.toFixed(2))+'</b></div>'}).join('');
  box.innerHTML='<h2>📒 كتالوج المندوب</h2><div class="field" style="max-width:300px"><label for="catRep">الموزع / المندوب</label><select id="catRep">'+reps.map(r=>'<option value="'+E(r.id)+'"'+(r.id===rid?' selected':'')+'>'+E(r.name)+'</option>').join('')+'</select></div>'
   +'<p class="hint">أسعار هذا الموزع (بما فيها أسعاره الخاصة) والمتوفر في المستودع.</p><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px">'+(cards||'<p class="empty">لا توجد منتجات مفرج عنها.</p>')+'</div>';
}
const prevX=window.icDistExtra;window.icDistExtra=function(){try{if(typeof prevX==='function')prevX.apply(this,arguments)}catch(x){dbgWarn('ignored',x)}catalog()};

/* ---------- boot ---------- */
const st=window.showTab;
window.showTab=function(id){const r=st.apply(this,arguments);if(id==='invoice'){buildBar();paintBar();if(posOpen)paintPos()}return r};
const ra=window.renderAll;window.renderAll=function(){const r=ra.apply(this,arguments);try{buildBar();paintBar();if(posOpen&&g('icPos')&&!g('icPos').hidden){const q=g('posQ');if(!(q&&document.activeElement===q))paintPos()}}catch(x){dbgWarn('ignored',x)}return r};
buildBar();
const css=document.createElement('style');css.textContent='.ic-thumb img{width:40px;height:40px;object-fit:cover;border-radius:6px;vertical-align:middle}#icPos .ic-card:hover{box-shadow:0 2px 8px rgba(0,0,0,.15)}@media(max-width:560px){#posGrid{grid-template-columns:repeat(2,1fr)!important}}';
document.head.appendChild(css);
})();
