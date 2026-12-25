/* =====================================================================
   v1.1.0 — users & roles (owner / employee) + optional cloud sync (Supabase)
   Additive layer: wraps existing globals, removes nothing.
   ===================================================================== */
(function(){
'use strict';
const V110=(window.IC_BUILD&&window.IC_BUILD.version)||'';
function warn(w,e){try{dbgWarn('v110 '+w,e)}catch(x){dbgWarn('ignored',x)}}
const LS={
  get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},
  set(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){warn('ls '+k,e);return false}},
  del(k){try{localStorage.removeItem(k)}catch(e){dbgWarn('ignored',e)}}
};
const nowIso=()=>new Date().toISOString();
const r9=x=>Math.round(x*1e9)/1e9;
const numv=v=>{const n=Number(v);return Number.isFinite(n)?n:0};
function h(tag,props,kids){const e=document.createElement(tag);if(props)for(const k in props){if(k==='text')e.textContent=props[k];else if(k==='on')for(const ev in props.on)e.addEventListener(ev,props.on[ev]);else if(k==='class')e.className=props[k];else e.setAttribute(k,props[k])}(kids||[]).forEach(c=>{if(c!=null)e.appendChild(typeof c==='string'?document.createTextNode(c):c)});return e}
function msg(s,ok){try{message(s,ok!==false)}catch(e){dbgWarn('ignored',e)}}
function audit(action,entity,details){try{if(typeof window.recordAuditV19==='function')window.recordAuditV19(action,entity,details)}catch(e){warn('audit',e)}}

/* =====================================================================
   1. USERS & ROLES
   ===================================================================== */
// v1.2.0: 'settings' is open to employees but shows only the "about" card (CSS hides every other settings panel)
const EMP_TABS=new Set(['dashboard','invoice','sales','returns','stock','labels','quality','maintenance','vansales','b2bportal','v19ncr','v19oee','settings','quotes','distribution']);
const OWNER_FNS=['exportData','icDownloadBackup','importData','quickWhatsAppBackup','icSafeExit','seedAllMasterFormulas','restoreDeletedMasterFormulas',
  'deleteMaterial','deleteFormula','deleteQC','delCust','delSup','delPO','delRate','delExpenseItem','cancelBatch','icBomDelete',
  'togglePinLock','icInvToggleProfit','printFormula','editFormula','editMaterial','quickEditAnyMaterialPrice','updateMaterialPriceInline',
  'icPrApply','icSupVoucher','addPO','addSup','rcvPO','saveQuoteSettings','resetQuoteSettings','icOpenPalette','runBatch','clearData','icAddOwnerDraw','icVoidOwnerDraw','icRepSave','icRepSetActive','icRepPayout'];
const OWNER_FN_RX=new RegExp('\\b('+OWNER_FNS.join('|')+')\\b');
const SECRET_TEXT_RX=/تكلف|كلفة|ربح|أرباح|هامش|سعر الشراء|سعر شراء|\bcost|margin|profit/i;
const SECRET_ID_RX=/cost|margin|profit/i;
const SECRET_FIG_RX=/ربح|أرباح|هامش|profit|margin|تكلفة المواد|تكلفة الإنتاج|التكلفة|الكلفة|سعر الشراء|cogs/i;
let session=null;               // {id,name,role}
let lastActivity=Date.now();

function rolesCfg(){const r=db&&db.settings&&db.settings.roles;return r&&r.enabled&&Array.isArray(r.users)&&r.users.length?r:null}
function role(){if(!rolesCfg()){const c=window.__icSyncCfg&&window.__icSyncCfg();return c&&c.ws&&c.role==='employee'?'employee':'owner'}return session?session.role:'locked'}
window.icCurrentRole=role;
window.icIsOwner=function(){return role()==='owner'};
window.icCurrentUserName=function(){return session?session.name:''};

function pinHash(pin,salt,iter){return icPinDerive(String(pin).trim(),salt,iter)}
function makeUser(name,r,pin){const salt=icRandHex(16);return {id:uid(),name:String(name).trim().slice(0,40),role:r==='owner'?'owner':'employee',salt:salt,iter:IC_PIN_ITER,hash:pinHash(pin,salt,IC_PIN_ITER),createdAt:nowIso()}}
function checkPin(u,pin){return !!u&&pinHash(pin,u.salt,Number(u.iter)||IC_PIN_ITER)===u.hash}

function denied(what){
  msg('🔒 هذه العملية متاحة للمالك فقط'+(what?' ('+what+')':'')+'.',false);
  audit('محاولة مرفوضة',what||'-','دور: موظف');
}
window.icRoleDenied=denied;

// 1a. owner-only functions
function guardOwnerFns(names){names.forEach(function(name){
  const f=window[name];if(typeof f!=='function'||f.__v110)return;
  const w=function(){if(role()!=='owner'){denied(name);return undefined}return f.apply(this,arguments)};
  w.__v110=true;w.__orig=f;window[name]=w;
})}
guardOwnerFns(OWNER_FNS);
// later layers (v1.2.0) define their own owner-only functions after this block has run: they register them here
window.icGuardOwnerFns=guardOwnerFns;

// 1b. tab guard
(function(){
  const prev=window.showTab;
  window.showTab=function(id){
    const r=role();
    if(r==='locked'){showLock();return}
    if(r==='employee'&&!EMP_TABS.has(id)){denied('قسم '+id);if(id!=='dashboard')return prev.call(this,'dashboard');return}
    const out=prev.apply(this,arguments);
    if(r==='employee')scheduleMask();
    if(id==='settings')try{renderSettingsPanels()}catch(e){warn('settings panels',e)}
    if(id==='dashboard')scheduleNeg();
    return out;
  };
})();

// 1c. hide nav entries and mask cost/profit cells for employees
function applyRoleUi(){
  const r=role(),emp=r==='employee';
  document.body.classList.toggle('ic-role-employee',emp);
  document.body.classList.toggle('ic-role-owner',r==='owner'&&!!rolesCfg());
  document.querySelectorAll('.nav button[data-tab]').forEach(function(b){
    if(emp&&!EMP_TABS.has(b.dataset.tab))b.setAttribute('data-v110-hide','');else b.removeAttribute('data-v110-hide');
  });
  document.querySelectorAll('.nav .ic-grp').forEach(function(g){
    const all=g.querySelectorAll('.ic-grp-body button[data-tab]');
    const vis=Array.prototype.filter.call(all,b=>!b.hasAttribute('data-v110-hide'));
    if(emp&&all.length&&!vis.length)g.setAttribute('data-v110-hide','');else g.removeAttribute('data-v110-hide');
  });
  if(emp){
    const act=document.querySelector('.tab:not(.hidden)');
    if(act&&!EMP_TABS.has(act.id))window.showTab('dashboard');
    maskNow();
  }else{
    document.querySelectorAll('.ic-sec-hide').forEach(e=>e.classList.remove('ic-sec-hide'));
  }
  renderRoleBtn();
}
function maskNow(){
  if(role()!=='employee')return;
  const root=document.querySelector('main')||document.body;
  root.querySelectorAll('table').forEach(function(t){
    const hr=t.tHead&&t.tHead.rows.length?t.tHead.rows[t.tHead.rows.length-1]:null;if(!hr)return;
    const idx=[];Array.prototype.forEach.call(hr.cells,function(c,i){if(SECRET_TEXT_RX.test(c.textContent)){idx.push(i);c.classList.add('ic-sec-hide')}});
    if(!idx.length)return;
    const n=hr.cells.length;
    Array.prototype.forEach.call(t.rows,function(row){if(row===hr||row.cells.length!==n)return;idx.forEach(i=>row.cells[i]&&row.cells[i].classList.add('ic-sec-hide'))});
  });
  root.querySelectorAll('[id]').forEach(function(e){if(SECRET_ID_RX.test(e.id)&&!e.closest('#icRoleLock')){const f=e.closest('.field');(f||e).classList.add('ic-sec-hide')}});
  document.querySelectorAll('#icKpiPanel .ic-kpi').forEach(function(k){if(SECRET_TEXT_RX.test(k.textContent))k.classList.add('ic-sec-hide')});
  // shortcuts / buttons that lead to owner-only actions or hidden sections
  document.querySelectorAll('[onclick],[data-fn],[data-act],[data-go],[data-tab]').forEach(function(e){
    if(e.closest('#icRoleLock,nav'))return;
    const go=e.getAttribute('data-go')||(e.closest('nav')?null:e.getAttribute('data-tab'));
    const code=(e.getAttribute('onclick')||'')+' '+(e.getAttribute('data-fn')||'')+' '+(e.getAttribute('data-act')||'');
    if((go&&!EMP_TABS.has(go))||OWNER_FN_RX.test(code)||/showTab\(['"](\w+)/.test(code)&&!EMP_TABS.has(RegExp.$1))e.classList.add('ic-sec-hide');
  });
  const dirty=document.getElementById('icDirtyBar');if(dirty)dirty.classList.add('ic-sec-hide');
  // figures written in running text («الربح: $7.50», totals lines…)
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;const hide=[];
  while((n=w.nextNode())){
    const t=n.nodeValue;if(!t||!SECRET_FIG_RX.test(t))continue;
    const pe=n.parentElement;if(!pe||pe.classList.contains('ic-sec-hide')||/^(LABEL|OPTION|BUTTON|SCRIPT|STYLE|TEXTAREA|H1|H2|H3)$/.test(pe.tagName)||pe.closest('#icRoleLock,#icV110Panels,[id^="roi"],nav'))continue;
    const host=/^(B|STRONG|EM|I|U|SPAN)$/.test(pe.tagName)&&pe.parentElement&&pe.parentElement.children.length<=6?pe.parentElement:pe;
    if(host.tagName==='SECTION'||host.classList.contains('panel')||host.children.length>8)continue;
    if(/\d/.test(host.textContent))hide.push(host);
  }
  hide.forEach(e=>e.classList.add('ic-sec-hide'));
}
let maskPending=false;
function scheduleMask(){if(maskPending||role()!=='employee')return;maskPending=true;(window.requestAnimationFrame||setTimeout)(function(){maskPending=false;try{maskNow()}catch(e){warn('mask',e)}})}
new MutationObserver(function(){if(role()==='employee')scheduleMask()}).observe(document.body,{childList:true,subtree:true});
// command palette shortcut is owner-only (it lists formulas)
document.addEventListener('keydown',function(e){if(role()!=='owner'&&(e.ctrlKey||e.metaKey)&&String(e.key).toLowerCase()==='k'){e.preventDefault();e.stopImmediatePropagation()}},true);

// 1d. lock screen
let lockSel=null;
function showLock(){
  const cfg=rolesCfg();if(!cfg)return;
  let ov=document.getElementById('icRoleLock');
  if(ov){const i=ov.querySelector('input');if(i)i.focus();return}
  lockSel=null;
  const err=h('div',{class:'ic-rl-err',id:'icRoleErr'});
  const pin=h('input',{id:'icRolePin',type:'password',inputmode:'numeric',autocomplete:'off','aria-label':'رمز PIN',placeholder:'••••'});
  const users=h('div',{class:'ic-rl-users'});
  cfg.users.forEach(function(u){
    const b=h('button',{type:'button','data-uid':u.id},[u.name,h('small',{text:u.role==='owner'?'مالك':'موظف'})]);
    b.addEventListener('click',function(){lockSel=u.id;users.querySelectorAll('button').forEach(x=>x.classList.toggle('sel',x===b));pin.value='';err.textContent='';pin.focus()});
    users.appendChild(b);
  });
  if(cfg.users.length===1){lockSel=cfg.users[0].id;users.firstChild.classList.add('sel')}
  const go=h('button',{type:'button',class:'primary ic-rl-go',id:'icRoleGo',text:'دخول'});
  const submit=function(){
    const u=(rolesCfg()||{users:[]}).users.find(x=>x.id===lockSel);
    if(!u){err.textContent='اختر المستخدم أولاً.';return}
    if(!checkPin(u,pin.value)){err.textContent='رمز PIN غير صحيح.';pin.value='';pin.focus();audit('دخول فاشل',u.name,'');try{saveDB()}catch(e){dbgWarn('ignored',e)}return}
    login(u);
  };
  go.addEventListener('click',submit);
  pin.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();submit()}});
  ov=h('div',{id:'icRoleLock',role:'dialog','aria-modal':'true','aria-labelledby':'icRoleLockT'},[h('div',{class:'ic-rl-box'},[
    h('h2',{id:'icRoleLockT',text:'🔐 Ideal Clean — تسجيل الدخول'}),h('p',{text:'اختر اسمك وأدخل رمز PIN الخاص بك'}),users,pin,err,go])]);
  document.body.appendChild(ov);
  setTimeout(()=>pin.focus(),0);
  document.body.classList.remove('ic-role-employee');
}
function login(u){
  session={id:u.id,name:u.name,role:u.role};lastActivity=Date.now();
  db.currentUser={username:u.name,role:u.role};
  const ov=document.getElementById('icRoleLock');if(ov)ov.remove();
  audit('تسجيل دخول',u.name,u.role==='owner'?'مالك':'موظف');
  try{saveDB()}catch(e){warn('login save',e)}
  applyRoleUi();
  try{renderAll()}catch(e){warn('login render',e)}
  applyRoleUi();
  msg('مرحباً '+u.name+(u.role==='employee'?' — وضع الموظف':''));
}
function lockNow(){
  if(!rolesCfg())return;
  if(session)audit('قفل / تبديل مستخدم',session.name,'');
  session=null;db.currentUser={username:'—',role:'locked'};
  try{saveDB()}catch(e){dbgWarn('ignored',e)}
  showLock();renderRoleBtn();
}
window.icLockNow=lockNow;
window.icRoleLogin=function(name,pin){const c=rolesCfg();if(!c)return false;const u=c.users.find(x=>x.name===name);if(!u||!checkPin(u,pin))return false;login(u);return true};

function renderRoleBtn(){
  const hdr=document.querySelector('header');if(!hdr)return;
  let b=document.getElementById('icRoleBtn');
  if(!rolesCfg()){if(b)b.remove();return}
  if(!b){b=h('button',{type:'button',id:'icRoleBtn',title:'قفل الشاشة / تبديل المستخدم'});b.addEventListener('click',lockNow);hdr.appendChild(b)}
  b.textContent=session?('👤 '+session.name+' · '+(session.role==='owner'?'مالك':'موظف')+' · 🔒'):'🔒 مقفل';
}
// idle auto-lock
['mousedown','keydown','touchstart'].forEach(ev=>document.addEventListener(ev,()=>{lastActivity=Date.now()},true));
setInterval(function(){const c=rolesCfg();if(!c||!session)return;const m=Number(c.idleMin)||0;if(m>0&&Date.now()-lastActivity>m*60000)lockNow()},20000);

// 1e. roles settings (owner only)
async function rolesEnable(){
  if(role()!=='owner'){denied('المستخدمون');return}
  const name=await uiPrompt('اسم المالك (يظهر في شاشة الدخول وسجل التدقيق):');if(name===null)return;
  if(!String(name).trim()){msg('الاسم مطلوب.',false);return}
  const p1=await uiPrompt('رمز PIN للمالك (4 خانات أو أكثر):',{password:true});if(p1===null)return;
  if(String(p1).trim().length<4){msg('الرمز قصير: يلزم 4 خانات على الأقل.',false);return}
  const p2=await uiPrompt('أعد كتابة رمز PIN للتأكيد:',{password:true});if(p2===null)return;
  if(String(p1).trim()!==String(p2).trim()){msg('الرمزان غير متطابقين.',false);return}
  const u=makeUser(name,'owner',p1);
  db.settings.roles={enabled:true,idleMin:0,users:[u]};
  session={id:u.id,name:u.name,role:'owner'};db.currentUser={username:u.name,role:'owner'};
  audit('تفعيل نظام المستخدمين',u.name,'مالك');saveDB();applyRoleUi();renderSettingsPanels();
  msg('✔ فُعّل نظام المستخدمين. أضف الموظفين من هذه البطاقة.');
}
async function rolesAddUser(r){
  if(role()!=='owner'){denied('المستخدمون');return}
  const c=rolesCfg();if(!c)return;
  const name=await uiPrompt(r==='owner'?'اسم المالك الإضافي:':'اسم الموظف:');if(name===null||!String(name).trim())return;
  if(c.users.some(x=>x.name===String(name).trim())){msg('يوجد مستخدم بهذا الاسم.',false);return}
  const p1=await uiPrompt('رمز PIN لـ '+name+' (4 خانات أو أكثر):',{password:true});if(p1===null)return;
  if(String(p1).trim().length<4){msg('الرمز قصير: يلزم 4 خانات على الأقل.',false);return}
  c.users.push(makeUser(name,r,p1));audit('إضافة مستخدم',String(name).trim(),r==='owner'?'مالك':'موظف');saveDB();renderSettingsPanels();msg('✔ أُضيف '+name+'.');
}
async function rolesRemoveUser(id){
  if(role()!=='owner'){denied('المستخدمون');return}
  const c=rolesCfg();if(!c)return;const u=c.users.find(x=>x.id===id);if(!u)return;
  if(u.role==='owner'&&c.users.filter(x=>x.role==='owner').length<2){msg('لا يمكن حذف آخر مالك.',false);return}
  if(!(await uiConfirm('حذف المستخدم '+u.name+'؟',{danger:true})))return;
  c.users=c.users.filter(x=>x.id!==id);audit('حذف مستخدم',u.name,'');saveDB();renderSettingsPanels();
}
async function rolesResetPin(id){
  if(role()!=='owner'){denied('المستخدمون');return}
  const c=rolesCfg();if(!c)return;const u=c.users.find(x=>x.id===id);if(!u)return;
  const p1=await uiPrompt('رمز PIN جديد لـ '+u.name+':',{password:true});if(p1===null)return;
  if(String(p1).trim().length<4){msg('الرمز قصير: يلزم 4 خانات على الأقل.',false);return}
  u.salt=icRandHex(16);u.iter=IC_PIN_ITER;u.hash=pinHash(p1,u.salt,u.iter);audit('تغيير PIN',u.name,'');saveDB();msg('✔ تم تغيير الرمز.');
}
async function rolesDisable(){
  if(role()!=='owner'){denied('المستخدمون');return}
  if(!(await uiConfirm('إيقاف نظام المستخدمين؟ سيعمل البرنامج بعدها بصلاحيات كاملة دون شاشة دخول.',{danger:true})))return;
  audit('إيقاف نظام المستخدمين',session?session.name:'-','');db.settings.roles={enabled:false,users:[]};session=null;db.currentUser={username:'admin',role:'owner'};saveDB();applyRoleUi();renderSettingsPanels();
}
function rolesSetIdle(v){if(role()!=='owner')return;const c=rolesCfg();if(!c)return;const n=Math.max(0,Math.min(240,Math.round(Number(v)||0)));c.idleMin=n;saveDB();msg(n?'✔ قفل تلقائي بعد '+n+' دقيقة دون نشاط.':'✔ أُلغي القفل التلقائي.')}

/* =====================================================================
   2. CLOUD SYNC (Supabase, offline-first)
   ===================================================================== */
const SY_CFG='ic_sync_cfg',SY_OUT='ic_sync_outbox',SY_SHADOW='ic_sync_shadow';
const OWNER_ONLY=new Set(['pos','supplierReceipts','supplierPayments','purchaseReturns','suppliers','expensesList','factoryExpenses','employees','users','packProfiles','ownerDraws','repPayouts','rfqs']);
const SKIP=new Set(['auditLog']);
// employees never upload these (owner-managed); formulas still reach them without composition/costs
const OWNER_WRITE=new Set(Array.from(OWNER_ONLY).concat(['formulas','reps']));
const COUNTERS={materials:['stock'],packaging:['stock'],batches:['sold','custody']};
const SECRET_KEY_RX=/cost|margin|profit/i;
const SECRET_TOP={reps:['commissionPct','commissionBasis','commissionHistory'],vanLoads:['carExpUSD'],materials:['price','priceSource','priceHistory','lastPrice','supplier','supplierId','supplierCode','currency','packPrice'],batches:['used','rows','steps','am'],formulas:['items','steps','notes','target','phMin','phMax','ingredients','process']};
// placeholders for stripped fields so code that iterates them keeps working on an employee device
const STRIP_DEFAULTS={formulas:{items:[],steps:''},batches:{used:[],rows:[],steps:[]}};
function fillDefaults(c,rec){const d=STRIP_DEFAULTS[c];if(!d||!rec)return;for(const k in d)if(rec[k]===undefined)rec[k]=JSON.parse(JSON.stringify(d[k]))}
const SHARED_SETTINGS=['fxRate','displayCurrency','rates','euro'];
const SECRET_SETTINGS=['quote'];
const NAME_RX=/^[A-Za-z][A-Za-z0-9_]{0,40}$/;
const SEP='\u0001';
const PAGE=1000,CHUNK=200;

let cfg=LS.get(SY_CFG,null)||{};
let outbox=normOutbox(LS.get(SY_OUT,null));
let shadow=LS.get(SY_SHADOW,null)||{};
let applying=false,running=false,timer=null,backoff=0,lastErr='',lastOk=cfg.lastOk||null,statusS='off';

function normOutbox(o){o=o&&typeof o==='object'?o:{};o.recs=o.recs&&typeof o.recs==='object'?o.recs:{};o.led=Array.isArray(o.led)?o.led:[];o.aud=Array.isArray(o.aud)?o.aud:[];o.rej=Array.isArray(o.rej)?o.rej:[];return o}
function saveCfg(){LS.set(SY_CFG,cfg)}
function saveOut(){LS.set(SY_OUT,outbox)}
function saveShadow(){LS.set(SY_SHADOW,shadow)}
function active(){return !!(cfg.enabled&&cfg.url&&cfg.anon&&cfg.ws&&cfg.auth&&cfg.auth.refresh_token)}
function syncRole(){return cfg.role==='employee'?'employee':'owner'}
function pendingCount(){return Object.keys(outbox.recs).length+outbox.led.length+outbox.aud.length}
window.__icSyncCfg=function(){return {ws:cfg.ws,role:cfg.role}};
window.icSyncPendingCount=function(){return active()?pendingCount():0};
window.icSyncState=function(){return {active:active(),status:statusS,pending:pendingCount(),rejected:outbox.rej.length,lastOk:lastOk,lastErr:lastErr,role:cfg.role||null,ws:cfg.wsName||null,prefix:cfg.prefix||null}};

// ---- hashing / record helpers
function hash(str){let h1=0xdeadbeef,h2=0x41c6ce57;for(let i=0;i<str.length;i++){const ch=str.charCodeAt(i);h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677)}h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);return (4294967296*(2097151&h2)+(h1>>>0)).toString(36)}
function recHash(c,rec){const cs=COUNTERS[c];if(!cs)return hash(JSON.stringify(rec));const o={};for(const k in rec)if(cs.indexOf(k)<0)o[k]=rec[k];return hash(JSON.stringify(o))}
function pickCounters(c,rec){const o={};(COUNTERS[c]||[]).forEach(f=>{o[f]=numv(rec[f])});return o}
function K(c,id){return c+SEP+id}
function isSecretKey(c,k,top){return SECRET_KEY_RX.test(k)||(top&&(SECRET_TOP[c]||[]).indexOf(k)>=0)}
function stripSecrets(c,v,top){
  if(Array.isArray(v))return v.map(x=>stripSecrets(c,x,false));
  if(v&&typeof v==='object'){const o={};for(const k in v){if(isSecretKey(c,k,top))continue;o[k]=stripSecrets(c,v[k],false)}return o}
  return v;
}
function hasSecrets(c,v,top){
  if(Array.isArray(v))return v.some(x=>hasSecrets(c,x,false));
  if(v&&typeof v==='object'){for(const k in v){if(isSecretKey(c,k,top))return true;if(hasSecrets(c,v[k],false))return true}}
  return false;
}
// copy secret keys from `src` into `dst` (same shape); arrays matched by id/saleId or index
function mergeSecrets(c,dst,src,top){
  if(!dst||!src||typeof dst!=='object'||typeof src!=='object')return;
  if(Array.isArray(dst)&&Array.isArray(src)){
    dst.forEach(function(d,i){if(!d||typeof d!=='object')return;const key=d.id!=null?'id':(d.saleId!=null?'saleId':null);
      const s=key?src.find(x=>x&&x[key]===d[key]):src[i];if(s)mergeSecrets(c,d,s,false)});
    return;
  }
  for(const k in src){
    if(isSecretKey(c,k,top))dst[k]=JSON.parse(JSON.stringify(src[k]));
    else if(src[k]&&typeof src[k]==='object'&&dst[k]&&typeof dst[k]==='object')mergeSecrets(c,dst[k],src[k],false);
  }
}
function collections(all){
  const out=[];if(!db)return out;
  Object.keys(db).forEach(function(c){
    if(SKIP.has(c)||!NAME_RX.test(c)||!Array.isArray(db[c]))return;
    if(!all&&OWNER_WRITE.has(c)&&syncRole()!=='owner')return;
    if(!db[c].every(x=>x&&typeof x==='object'&&!Array.isArray(x)))return;
    out.push(c);
  });
  return out;
}
function settingsRecs(){
  const s=db.settings||{},pub={},sec={};
  SHARED_SETTINGS.forEach(k=>{if(s[k]!==undefined)pub[k]=s[k]});
  SECRET_SETTINGS.forEach(k=>{if(s[k]!==undefined)sec[k]=s[k]});
  const out=[{c:'settings',id:'shared',rec:pub}];
  if(syncRole()==='owner')out.push({c:'settings',id:'secret',rec:sec});
  return out;
}
function pendingDelta(c,id,f){let d=0;outbox.led.forEach(l=>{if(l.collection===c&&l.record_id===id&&l.field===f)d+=Number(l.delta)||0});return r9(d)}

// ---- change tracking (runs after every saveDB while sync is on)
function track(){
  if(!active()||applying||!db)return 0;
  const t=nowIso(),seen=new Set();let n=0;
  const mark=function(c,id,del){outbox.recs[K(c,id)]={c:c,id:String(id),u:t,del:!!del};n++};
  collections().forEach(function(c){
    db[c].forEach(function(rec){
      if(rec.id==null||rec.id==='')rec.id=uid();
      const id=String(rec.id),key=K(c,id);if(seen.has(key))return;seen.add(key);
      const hh=recHash(c,rec),sh=shadow[key];
      if(!sh){shadow[key]={h:hh,c:pickCounters(c,rec),u:t};mark(c,id);return}
      // always-available utilities (RO water): the app resets their stock itself on every device, so it is not a movement
      if(!(c==='materials'&&rec.alwaysAvail))(COUNTERS[c]||[]).forEach(function(f){
        const nv=numv(rec[f]),ov=numv(sh.c&&sh.c[f]);
        if(Math.abs(nv-ov)>1e-9){outbox.led.push({id:uid()+'-'+(cfg.device||'d'),collection:c,record_id:id,field:f,delta:r9(nv-ov),reason:'local',created_at:t,device_id:cfg.device||null});sh.c=sh.c||{};sh.c[f]=nv;n++}
      });
      if(c==='materials'&&rec.alwaysAvail){sh.c=pickCounters(c,rec)}
      if(sh.h!==hh){sh.h=hh;sh.u=t;mark(c,id)}
    });
  });
  settingsRecs().forEach(function(x){const key=K(x.c,x.id);seen.add(key);const hh=hash(JSON.stringify(x.rec)),sh=shadow[key];if(!sh||sh.h!==hh){shadow[key]={h:hh,c:{},u:t};mark(x.c,x.id)}});
  const tracked=new Set(collections().concat(['settings']));
  Object.keys(shadow).forEach(function(key){
    if(seen.has(key))return;const c=key.split(SEP)[0];if(!tracked.has(c))return;
    mark(c,key.slice(c.length+1),true);delete shadow[key];
  });
  if(n){saveOut();saveShadow();renderBadge();schedule(1500)}
  return n;
}
(function(){
  const prev=window.saveDB;
  window.saveDB=function(){const r=prev.apply(this,arguments);try{track()}catch(e){warn('track',e)}scheduleNeg();return r};
  const prevAudit=window.recordAuditV19;
  if(typeof prevAudit==='function')window.recordAuditV19=function(action,entity,details){
    const out=prevAudit.apply(this,arguments);
    try{
      const last=db.auditLog&&db.auditLog[db.auditLog.length-1];
      if(last){const r=role();last.role=(r==='employee'?'employee':(r==='owner'?'owner':last.role));if(session)last.user=session.name;}
      if(active()&&last){outbox.aud.push({id:last.id+'-'+(cfg.device||'d'),at:last.at,app_user:last.user||null,role:last.role==='employee'?'employee':'owner',action:String(action||'').slice(0,200),entity:entity==null?null:String(entity).slice(0,200),details:String(details||'').slice(0,2000),device_id:cfg.device||null});if(outbox.aud.length>5000)outbox.aud=outbox.aud.slice(-5000);saveOut()}
    }catch(e){warn('audit sync',e)}
    return out;
  };
})();

// ---- invoice numbers: one series per device (INV-A-YYYYMMDD-001)
(function(){
  const prev=window.icInvNextNo;if(typeof prev!=='function')return;
  window.icInvNextNo=function(){
    const P=active()&&cfg.prefix?String(cfg.prefix):'';
    if(!P)return prev.apply(this,arguments);
    const k=today().replace(/-/g,''),key=P+'-'+k,pre='INV-'+P+'-'+k+'-';
    db.settings.invSeq=db.settings.invSeq&&typeof db.settings.invSeq==='object'?db.settings.invSeq:{};
    let n=Number(db.settings.invSeq[key])||0;
    (db.invoices||[]).forEach(function(i){if(i&&typeof i.no==='string'&&i.no.indexOf(pre)===0){const x=parseInt(i.no.slice(pre.length),10);if(Number.isFinite(x)&&x>n)n=x}});
    return {key:key,n:n+1,no:pre+String(n+1).padStart(3,'0')};
  };
})();

// ---- HTTP
function base(){return String(cfg.url||'').replace(/\/+$/,'')}
async function authReq(path,body){
  const r=await fetch(base()+'/auth/v1/'+path,{method:'POST',headers:{apikey:cfg.anon,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(j.error_description||j.msg||j.message||j.error||('HTTP '+r.status));
  return j;
}
function keepAuth(j){if(!j||!j.access_token)throw new Error('رد غير متوقع من خادم الدخول');cfg.auth={access_token:j.access_token,refresh_token:j.refresh_token,expires_at:j.expires_at||Math.floor(Date.now()/1000)+(j.expires_in||3600),uid:j.user&&j.user.id||(cfg.auth&&cfg.auth.uid),email:j.user&&j.user.email||(cfg.auth&&cfg.auth.email)};saveCfg()}
async function refreshAuth(){const j=await authReq('token?grant_type=refresh_token',{refresh_token:cfg.auth.refresh_token});keepAuth(j)}
async function api(path,opt,retried){
  opt=opt||{};
  if(!cfg.auth||!cfg.auth.access_token)throw new Error('غير مسجّل الدخول');
  if(cfg.auth.expires_at&&cfg.auth.expires_at-60<Date.now()/1000)await refreshAuth();
  const headers=Object.assign({apikey:cfg.anon,Authorization:'Bearer '+cfg.auth.access_token,'Content-Type':'application/json'},opt.headers||{});
  const r=await fetch(base()+'/rest/v1/'+path,{method:opt.method||'GET',headers:headers,body:opt.body===undefined?undefined:JSON.stringify(opt.body)});
  if(r.status===401&&!retried){await refreshAuth();return api(path,opt,true)}
  const txt=await r.text();let j=null;try{j=txt?JSON.parse(txt):null}catch(e){j=txt}
  if(!r.ok){const e=new Error((j&&(j.message||j.hint||j.details))||('HTTP '+r.status));e.status=r.status;throw e}
  return j;
}
const rpc=(fn,args)=>api('rpc/'+fn,{method:'POST',body:args||{}});

// ---- push
function findRec(c,id){const a=db[c];if(!Array.isArray(a))return null;return a.find(x=>x&&String(x.id)===id)||null}
function buildRows(items){
  const pub=[],sec=[],own=syncRole()==='owner';
  items.forEach(function(it){
    const base={workspace_id:cfg.ws,collection:it.c,id:it.id,updated_at:it.u,device_id:cfg.device||null};
    if(it.c==='settings'){
      const x=settingsRecs().find(s=>s.id===it.id);const data=x?x.rec:{};
      if(it.id==='secret'){if(own)sec.push(Object.assign({},base,{data:data,deleted:!!it.del}))}
      else if(own)pub.push(Object.assign({},base,{data:data,deleted:!!it.del}));
      return;
    }
    const rec=it.del?null:findRec(it.c,it.id);
    if(OWNER_ONLY.has(it.c)){if(own)sec.push(Object.assign({},base,{data:rec?rec:{},deleted:!rec}));return}
    if(!rec){pub.push(Object.assign({},base,{data:{},deleted:true}));if(own)sec.push(Object.assign({},base,{data:{},deleted:true}));return}
    const data=stripSecrets(it.c,rec,true);
    (COUNTERS[it.c]||[]).forEach(f=>{data[f]=r9(numv(rec[f])-pendingDelta(it.c,it.id,f))});
    pub.push(Object.assign({},base,{data:data,deleted:false}));
    if(own&&hasSecrets(it.c,rec,true))sec.push(Object.assign({},base,{data:JSON.parse(JSON.stringify(rec)),deleted:false}));
  });
  return {pub:pub,sec:sec};
}
async function postRows(table,rows,prefer){
  if(!rows.length)return;
  await api(table+(table==='records'||table==='record_secrets'?'?on_conflict=workspace_id,collection,id':''),{method:'POST',body:rows,headers:{Prefer:prefer+',return=minimal'}});
}
// send in chunks; if a chunk is refused (4xx), send its rows one by one and park the refused ones
async function sendChunked(table,rows,prefer,label){
  for(let i=0;i<rows.length;i+=CHUNK){
    const part=rows.slice(i,i+CHUNK);
    try{await postRows(table,part,prefer)}
    catch(e){
      if(!(e.status>=400&&e.status<500)||e.status===401)throw e;
      for(const row of part){
        try{await postRows(table,[row],prefer)}
        catch(e2){if(!(e2.status>=400&&e2.status<500)||e2.status===401)throw e2;outbox.rej.push({at:nowIso(),table:table,what:label(row),err:String(e2.message||e2).slice(0,200)});row.__rejected=true;cfg.cursor=null;saveCfg()}
      }
    }
  }
}
async function push(){
  const items=Object.keys(outbox.recs).map(k=>Object.assign({key:k},outbox.recs[k]));
  if(items.length){
    const rows=buildRows(items);
    await sendChunked('records',rows.pub,'resolution=merge-duplicates',r=>r.collection+'/'+r.id);
    await sendChunked('record_secrets',rows.sec,'resolution=merge-duplicates',r=>r.collection+'/'+r.id);
    items.forEach(function(it){const cur=outbox.recs[it.key];if(cur&&cur.u===it.u&&cur.del===it.del)delete outbox.recs[it.key]});
    saveOut();
  }
  if(outbox.led.length){
    const led=outbox.led.slice(0,2000).map(l=>Object.assign({workspace_id:cfg.ws},l));
    await sendChunked('ledger',led,'resolution=ignore-duplicates',r=>'stock '+r.collection+'/'+r.record_id);
    const sent=new Set(led.map(l=>l.id));outbox.led=outbox.led.filter(l=>!sent.has(l.id));saveOut();
  }
  if(outbox.aud.length){
    const aud=outbox.aud.slice(0,2000).map(a=>Object.assign({workspace_id:cfg.ws},a));
    await sendChunked('audit_log',aud,'resolution=ignore-duplicates',r=>'audit '+r.action);
    const sent=new Set(aud.map(a=>a.id));outbox.aud=outbox.aud.filter(a=>!sent.has(a.id));saveOut();
  }
  if(outbox.rej.length>200)outbox.rej=outbox.rej.slice(-200);
}

// ---- pull
function tms(x){const t=Date.parse(x);return Number.isFinite(t)?t:0}
function applyRow(r){
  const c=r.collection,id=String(r.id),key=K(c,id);
  if(c==='settings'){
    const pend=outbox.recs[key];if(pend&&tms(pend.u)>tms(r.updated_at))return false;
    const keys=r.id==='secret'?SECRET_SETTINGS:SHARED_SETTINGS;
    if(r.deleted)return false;
    keys.forEach(k=>{if(r.data&&r.data[k]!==undefined)db.settings[k]=r.data[k]});
    shadow[key]={h:hash(JSON.stringify(settingsRecs().find(s=>s.id===r.id)?.rec||{})),c:{},u:r.updated_at};
    if(pend)delete outbox.recs[key];
    return true;
  }
  if(!NAME_RX.test(c)||SKIP.has(c))return false;
  if(OWNER_ONLY.has(c)&&syncRole()!=='owner')return false;
  if(!Array.isArray(db[c]))db[c]=[];
  const arr=db[c];let i=arr.findIndex(x=>x&&String(x.id)===id);let rec=i>=0?arr[i]:null;
  const pend=outbox.recs[key],sh=shadow[key];
  const localU=pend?pend.u:(sh?sh.u:null);
  const newer=!localU||tms(r.updated_at)>=tms(localU);
  if(r.deleted){
    if(!newer)return false;
    if(i>=0)arr.splice(i,1);delete shadow[key];if(pend)delete outbox.recs[key];return i>=0;
  }
  const data=r.data&&typeof r.data==='object'?r.data:{};
  if(r.src==='secrets'&&!OWNER_ONLY.has(c)){
    if(!rec){rec=JSON.parse(JSON.stringify(data));rec.id=rec.id==null?id:rec.id;arr.push(rec)}
    else if(newer||!pend)mergeSecrets(c,rec,data,true);
  }else{
    if(newer){
      const fresh=JSON.parse(JSON.stringify(data));if(fresh.id==null)fresh.id=id;
      if(rec&&!OWNER_ONLY.has(c))mergeSecrets(c,fresh,rec,true);
      if(!OWNER_ONLY.has(c))fillDefaults(c,fresh);
      if(i>=0)arr[i]=fresh;else arr.push(fresh);rec=fresh;
      if(pend&&tms(pend.u)<=tms(r.updated_at))delete outbox.recs[key];
    }
    if(rec&&r.src==='records')(COUNTERS[c]||[]).forEach(f=>{if(data[f]!==undefined)rec[f]=r9(numv(data[f])+pendingDelta(c,id,f))});
  }
  if(!rec)return false;
  const prevU=sh?sh.u:null;
  shadow[key]={h:recHash(c,rec),c:pickCounters(c,rec),u:newer?r.updated_at:(localU||prevU||r.updated_at)};
  return true;
}
async function pull(){
  let since=cfg.cursor?new Date(tms(cfg.cursor)-60000).toISOString():null,after='',maxAt=cfg.cursor||null,changed=0,guard=0;
  while(guard++<1000){
    const rows=await rpc('pull_changes',{p_ws:cfg.ws,p_since:since,p_after:after,p_limit:PAGE});
    if(!Array.isArray(rows)||!rows.length)break;
    applying=true;
    try{rows.forEach(function(r){try{if(applyRow(r))changed++}catch(e){warn('apply '+r.collection,e)}if(!maxAt||tms(r.server_at)>tms(maxAt))maxAt=r.server_at})}
    finally{applying=false}
    if(rows.length<PAGE)break;
    const last=rows[rows.length-1];since=last.server_at;after=last.k;
  }
  cfg.cursor=maxAt;saveCfg();
  if(changed){
    applying=true;try{saveDB()}finally{applying=false}
    saveShadow();saveOut();
    if(syncRole()==='owner')backfillCosts();
    refreshUi();
    try{renderNeg()}catch(e){warn('neg',e)}
  }
  return changed;
}
// ---- negative stock: two devices selling the same stock offline can overdraw it
const NEG_KEY='ic_neg_seen';
function negatives(){
  const out=[];if(!db)return out;
  (db.batches||[]).forEach(function(b){if(!b)return;const rem=r9(numv(b.qty)-numv(b.sold)-numv(b.custody));if(rem<-1e-9)out.push({k:'batches|'+b.id,kind:'تشغيلة',name:(b.lot||'')+' — '+(b.name||''),qty:rem,unit:b.basis||'',go:'stock'})});
  (db.materials||[]).forEach(function(m){if(!m||m.alwaysAvail)return;const q=numv(m.stock);if(q<-1e-9)out.push({k:'materials|'+m.id,kind:'مادة خام',name:m.name||'',qty:r9(q),unit:m.unit||'',go:'invcount'})});
  (db.packaging||[]).forEach(function(x){if(!x)return;const q=numv(x.stock);if(q<-1e-9)out.push({k:'packaging|'+x.id,kind:'مادة تعبئة',name:x.name||'',qty:r9(q),unit:'قطعة',go:'labels'})});
  return out;
}
function renderNeg(){
  const list=negatives(),dash=document.getElementById('dashboard');
  let card=document.getElementById('icNegStockCard');
  const seen=new Set(LS.get(NEG_KEY,[])),fresh=list.filter(x=>!seen.has(x.k));
  LS.set(NEG_KEY,list.map(x=>x.k));
  if(fresh.length){
    msg('⚠️ صار مخزون '+fresh.length+' عنصر بالسالب (غالباً بيع من جهازين دون إنترنت) — راجع التنبيه في الرئيسية.',false);
    fresh.forEach(x=>audit('مخزون بالسالب',x.kind+': '+x.name,'الكمية '+fmt(x.qty,3)+' '+x.unit));
    setTimeout(function(){try{saveDB()}catch(e){dbgWarn('ignored',e)}},0);
  }
  if(!dash)return list;
  if(!list.length){if(card)card.remove();return list}
  if(!card){card=h('div',{id:'icNegStockCard',class:'panel ic-v110 ic-neg',role:'alert'});const k=document.getElementById('icKpiPanel');dash.insertBefore(card,k?k.nextSibling:dash.firstChild)}
  card.innerHTML='';
  card.appendChild(h('h2',{text:'⚠️ مخزون بالسالب — يحتاج تسوية ('+list.length+')'}));
  card.appendChild(h('p',{class:'hint',text:'يحدث عادة عندما يبيع جهازان من نفس المخزون دون إنترنت. راجع الكمية الفعلية في المستودع ثم صحّحها بالجرد.'}));
  const tb=h('tbody');
  list.slice(0,50).forEach(function(x){const go=role()==='owner'?x.go:(EMP_TABS.has(x.go)?x.go:'stock');tb.appendChild(h('tr',null,[h('td',{text:x.kind}),h('td',null,[h('b',{text:x.name})]),h('td',{dir:'ltr',text:fmt(x.qty,3)+' '+x.unit}),h('td',null,[btn('فتح',()=>window.showTab(go))])]))});
  card.appendChild(h('div',{class:'table-wrap'},[h('table',null,[h('thead',null,[h('tr',null,[h('th',{text:'النوع'}),h('th',{text:'الصنف'}),h('th',{text:'الرصيد'}),h('th',{text:''})])]),tb])]));
  return list;
}
let negTimer=null;
function scheduleNeg(){clearTimeout(negTimer);negTimer=setTimeout(function(){try{renderNeg()}catch(e){warn('neg',e)}},250)}
window.icNegativeStock=negatives;
window.icRenderNegativeStock=renderNeg;

// ---- local backups kept on this device (IndexedDB), newest 3
const BK_DB='ic_sync_backup',BK_KEEP=3;
function bkOpen(){return new Promise(function(res,rej){try{const rq=indexedDB.open(BK_DB,1);rq.onupgradeneeded=()=>rq.result.createObjectStore('b');rq.onsuccess=()=>res(rq.result);rq.onerror=()=>rej(rq.error)}catch(e){rej(e)}})}
async function bkAll(){const d=await bkOpen();return new Promise(function(res){const out=[];try{const rq=d.transaction('b','readonly').objectStore('b').openCursor();rq.onsuccess=()=>{const c=rq.result;if(c){out.push({key:c.key,val:c.value});c.continue()}else res(out)};rq.onerror=()=>res(out)}catch(e){res(out)}})}
async function bkTx(fn){const d=await bkOpen();return new Promise(function(res){try{const tx=d.transaction('b','readwrite');fn(tx.objectStore('b'));tx.oncomplete=()=>res(true);tx.onerror=()=>res(false)}catch(e){res(false)}})}
async function bkList(){
  const all=await bkAll();
  return all.map(function(x){let o=null;try{o=JSON.parse(x.val)}catch(e){dbgWarn('ignored',e)}const d=o&&o.data||{};return {key:x.key,label:(o&&o.label)||String(x.key).replace(/_\d+$/,''),savedAt:(o&&o.savedAt)||null,inv:(d.invoices||[]).length,cust:(d.customers||[]).length,obj:o}})
    .filter(x=>x.obj&&x.obj.data).sort((a,b)=>tms(b.savedAt)-tms(a.savedAt));
}
async function backupLocal(label){
  label=label||'before_join';
  try{
    await bkTx(st=>st.put(JSON.stringify({savedAt:nowIso(),label:label,data:db}),label+'_'+Date.now()));
    const list=await bkList();const old=list.slice(BK_KEEP);
    if(old.length)await bkTx(st=>old.forEach(x=>st.delete(x.key)));
  }catch(e){warn('local backup',e)}
}
const BK_LABEL={before_join:'قبل الانضمام لمساحة عمل',before_restore:'قبل الاستعادة'};
async function bkDownload(key){
  if(!needOwner())return;
  const x=(await bkList()).find(b=>b.key===key);if(!x){msg('النسخة غير موجودة.',false);return}
  const blob=new Blob([JSON.stringify({app:'Ideal Clean | مختبر',version:2,exportedAt:nowIso(),data:x.obj.data},null,2)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='IdealClean-'+x.label+'-'+String(x.savedAt||'').slice(0,10)+'.json';document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  audit('تنزيل نسخة محلية محفوظة',BK_LABEL[x.label]||x.label,x.savedAt||'');
}
async function bkRestore(key){
  if(!needOwner())return false;
  if(cfg.ws){msg('افصل الجهاز عن السحابة أولاً («فصل الجهاز») ثم استعد النسخة — حتى لا تُرفع البيانات القديمة إلى مساحة العمل.',false);return false}
  const x=(await bkList()).find(b=>b.key===key);if(!x){msg('النسخة غير موجودة.',false);return false}
  const cand=x.obj.data;
  if(!cand||!Array.isArray(cand.materials)||!Array.isArray(cand.formulas)||!Array.isArray(cand.qc)||!cand.settings){msg('النسخة تالفة أو غير متوافقة.',false);return false}
  if(typeof findUnsafeIds==='function'){const bad=findUnsafeIds(cand);if(bad){msg('رُفضت الاستعادة: معرّف غير آمن في «'+bad+'».',false);return false}}
  if(!(await uiConfirm('استعادة النسخة المحفوظة '+(BK_LABEL[x.label]||x.label)+' ('+new Date(x.savedAt).toLocaleString('ar-LB')+')؟ ستُستبدل البيانات الحالية على هذا الجهاز (تُحفظ منها نسخة أولاً).',{danger:true,okText:'استعادة'})))return false;
  await backupLocal('before_restore');
  const roles=db.settings&&db.settings.roles;
  if(typeof icSanitizeImportedSettings==='function')icSanitizeImportedSettings(cand.settings,db&&db.settings);
  cand.settings.roles=roles||{enabled:false,users:[]};
  db=cand;
  try{migrate()}catch(e){warn('restore migrate',e)}
  saveDB();try{renderAll()}catch(e){dbgWarn('ignored',e)}
  if(typeof window.checkCommercialLicenseGate==='function')try{window.checkCommercialLicenseGate()}catch(e){dbgWarn('ignored',e)}
  audit('استعادة نسخة محلية محفوظة',BK_LABEL[x.label]||x.label,x.savedAt||'');saveDB();
  applyRoleUi();renderSettingsPanels();msg('✔ استُعيدت النسخة المحفوظة.');
  return true;
}
window.icLocalBackups=function(){return bkList().then(l=>l.map(x=>({key:x.key,label:x.label,savedAt:x.savedAt,invoices:x.inv,customers:x.cust})))};
window.icRestoreLocalBackup=bkRestore;

// ---- remove this workspace's data from the device (revoked access / role change)
function wipeWorkspaceData(){
  collections(true).forEach(function(c){if(Array.isArray(db[c]))db[c]=[]});
  OWNER_ONLY.forEach(function(c){if(Array.isArray(db[c]))db[c]=[]});
  db.auditLog=[];
  SECRET_SETTINGS.forEach(k=>{delete db.settings[k]});
  LS.set(NEG_KEY,[]);
}

// sales written by an employee device carry no cost (the device never had it): fill it in on the owner device
function backfillCosts(){
  if(typeof icSaleUnitCost!=='function')return 0;let n=0;
  (db.sales||[]).forEach(function(s){
    if(!s||s.cost!=null||s.costFilled)return;
    const b=(db.batches||[]).find(x=>x.id===s.bid);if(!b)return;const f=(db.formulas||[]).find(x=>x.id===b.fid);
    let cu=null;try{cu=icSaleUnitCost(f,b,s.soldUnit||'base')}catch(e){cu=null}
    if(cu===null||!Number.isFinite(cu))return;
    const q=s.soldQty!=null?numv(s.soldQty):numv(s.qty);
    s.unitCostUSD=cu;s.cost=cu*q;s.costBasis=s.costBasis||'materials';s.costFilled='sync';n++;
    const inv=(db.invoices||[]).find(v=>v.id===s.invoiceId||(v.lines||[]).some(l=>l.saleId===s.id));
    const ln=inv&&(inv.lines||[]).find(l=>l.saleId===s.id);if(ln&&ln.costUSD==null)ln.costUSD=s.cost;
  });
  if(n)saveDB();
  return n;
}
function refreshUi(){
  const ae=document.activeElement,busy=document.querySelector('#icModal,.ic-modal-ov')||(ae&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
  const tab=document.querySelector('.tab:not(.hidden)');
  if(busy||(tab&&tab.id==='invoice')){refreshUi.pending=true;return}
  refreshUi.pending=false;
  try{renderAll();applyRoleUi()}catch(e){warn('refresh',e)}
}
document.addEventListener('click',function(e){if(refreshUi.pending&&e.target&&e.target.closest&&e.target.closest('.nav button[data-tab]'))setTimeout(refreshUi,0)},true);

// ---- loop
function setStatus(s,e){statusS=s;if(e!==undefined)lastErr=e;renderBadge();const p=document.getElementById('icSyncStatusLine');if(p)p.textContent=statusText()}
function statusText(){
  if(!active())return 'المزامنة غير مفعّلة على هذا الجهاز.';
  const n=pendingCount();
  const t={ok:'✔ متزامن',busy:'⏳ جارٍ المزامنة…',offline:'📴 لا يوجد اتصال — التعديلات محفوظة على الجهاز وتُرفع تلقائياً',error:'⚠️ تعذّرت المزامنة، ستُعاد المحاولة تلقائياً'}[statusS]||'…';
  return t+(n?' · بانتظار الرفع: '+n:'')+(lastOk?' · آخر مزامنة: '+new Date(lastOk).toLocaleTimeString('ar-LB',{hour:'2-digit',minute:'2-digit'}):'')+(statusS==='error'&&lastErr?' ('+lastErr+')':'');
}
function schedule(ms){if(!active())return;clearTimeout(timer);timer=setTimeout(syncNow,Math.max(0,ms|0))}
async function syncNow(){
  if(!active())return false;
  if(running){schedule(1000);return false}
  if(typeof navigator!=='undefined'&&navigator.onLine===false){setStatus('offline');return false}
  running=true;setStatus('busy');
  try{
    track();
    if(!(await checkMembership()))return false;
    await push();
    await pull();
    lastOk=nowIso();cfg.lastOk=lastOk;saveCfg();backoff=0;setStatus('ok','');
    schedule(pendingCount()?2000:30000);
    return true;
  }catch(e){
    const off=(typeof navigator!=='undefined'&&navigator.onLine===false)||(e instanceof TypeError&&/fetch|network|load failed/i.test(String(e.message)));
    backoff=Math.min(300000,backoff?backoff*2:5000);
    setStatus(off?'offline':'error',String(e&&e.message||e).slice(0,160));
    schedule(backoff);
    return false;
  }finally{running=false}
}
window.icSyncNow=syncNow;
window.addEventListener('online',()=>{backoff=0;schedule(300)});
window.addEventListener('offline',()=>setStatus('offline'));

function renderBadge(){
  const hdr=document.querySelector('header');if(!hdr)return;
  let b=document.getElementById('icSyncBadge');
  if(!active()){if(b)b.remove();return}
  if(!b){b=h('button',{type:'button',id:'icSyncBadge',title:'المزامنة السحابية — اضغط للمزامنة الآن'});b.addEventListener('click',()=>{backoff=0;syncNow()});hdr.appendChild(b)}
  const n=pendingCount();b.dataset.s=statusS;
  b.textContent=({ok:'☁️ متزامن',busy:'☁️ …',offline:'📴 أوفلاين',error:'☁️ ⚠️'}[statusS]||'☁️')+(n?' · '+n:'');
}

// ---- connect / join / disconnect (owner only, from Settings)
function needOwner(){if(role()!=='owner'){denied('المزامنة');return false}return true}
function deviceId(){if(!cfg.device){cfg.device='dev-'+icRandHex(6);saveCfg()}return cfg.device}
async function syLogin(signup){
  if(!needOwner())return;
  const g=id=>(document.getElementById(id)||{}).value||'';
  const url=g('icSyUrl').trim(),anon=g('icSyKey').trim(),email=g('icSyEmail').trim(),pw=g('icSyPass');
  if(!/^https:\/\/[^\s/]+/i.test(url)&&!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(url)){msg('أدخل رابط مشروع Supabase الصحيح (https://xxxx.supabase.co).',false);return}
  if(anon.length<20){msg('أدخل مفتاح Anon Key الصحيح.',false);return}
  if(!email||!pw){msg('أدخل البريد الإلكتروني وكلمة المرور.',false);return}
  cfg.url=url;cfg.anon=anon;deviceId();
  try{
    const j=signup?await authReq('signup',{email:email,password:pw}):await authReq('token?grant_type=password',{email:email,password:pw});
    if(signup&&!j.access_token){saveCfg();msg('✔ أُنشئ الحساب. أكّد البريد الإلكتروني إن طُلب منك ثم سجّل الدخول.');return}
    keepAuth(j);const p=document.getElementById('icSyPass');if(p)p.value='';
    audit('تسجيل دخول للسحابة',email,'');msg('✔ تم تسجيل الدخول.');
  }catch(e){msg('تعذّر الدخول: '+(e.message||e),false)}
  renderSettingsPanels();
}
// ---- membership: revoked → wipe this workspace from the device; role changed → reload from the server
async function myMembership(){
  const rows=await api('workspace_members?select=role&workspace_id=eq.'+encodeURIComponent(cfg.ws)+'&user_id=eq.'+encodeURIComponent(cfg.auth.uid));
  return Array.isArray(rows)?rows:null;
}
async function checkMembership(){
  let rows=await myMembership();if(rows===null)return true;
  if(!rows.length){await refreshAuth();rows=await myMembership();if(rows===null||rows.length)return true;await revoked();return false}
  const r=rows[0].role==='owner'?'owner':'employee';
  if(r!==syncRole())await roleChanged(r);
  return true;
}
async function revoked(){
  const name=cfg.wsName||'';
  wipeWorkspaceData();
  cfg={url:cfg.url,anon:cfg.anon,device:cfg.device,revokedAt:nowIso(),revokedWs:name};
  saveCfg();resetTracking();clearTimeout(timer);statusS='off';
  applying=true;try{saveDB()}finally{applying=false}
  audit('إلغاء صلاحية هذا الجهاز','مساحة العمل '+name,'مُسحت بيانات مساحة العمل من الجهاز');
  applying=true;try{saveDB()}finally{applying=false}
  try{renderAll()}catch(e){dbgWarn('ignored',e)}
  applyRoleUi();renderBadge();renderSettingsPanels();scheduleNeg();
  setTimeout(function(){try{uiAlert('⚠️ ألغى المالك صلاحية هذا الجهاز في مساحة العمل «'+name+'». مُسحت بيانات مساحة العمل من هذا الجهاز وتوقفت المزامنة.')}catch(e){dbgWarn('ignored',e)}},0);
}
async function roleChanged(r){
  try{await push()}catch(e){warn('push before role change',e)}
  wipeWorkspaceData();
  cfg.role=r;resetTracking();
  settingsRecs().forEach(x=>{shadow[K(x.c,x.id)]={h:hash(JSON.stringify(x.rec)),c:{},u:'1970-01-01T00:00:00.000Z'}});saveShadow();
  applying=true;try{saveDB()}finally{applying=false}
  audit('تغيّر دور هذا الجهاز في السحابة',cfg.wsName||'',r==='owner'?'مالك':'موظف');
  msg('تغيّر دور هذا الجهاز في مساحة العمل إلى «'+(r==='owner'?'مالك':'موظف')+'» — أُعيد تحميل البيانات من السحابة.');
}
async function syMembers(){return await api('workspace_members?select=user_id,role,display_name,email,created_at&workspace_id=eq.'+encodeURIComponent(cfg.ws)+'&order=created_at')||[]}
async function syOpenInvites(){return await api('workspace_invites?select=code,role,expires_at&workspace_id=eq.'+encodeURIComponent(cfg.ws)+'&used_at=is.null&order=expires_at')||[]}
async function syRemoveMember(m){
  if(!needOwner())return;
  if(!(await uiConfirm('إلغاء صلاحية '+(m.display_name||m.email||'هذا العضو')+'؟ لن يستطيع حسابه قراءة أو تعديل أي بيانات، وستُمسح بيانات مساحة العمل من جهازه عند أول اتصال.',{danger:true,okText:'إلغاء الصلاحية'})))return;
  try{await rpc('remove_member',{p_ws:cfg.ws,p_user:m.user_id});audit('إلغاء صلاحية عضو',m.display_name||m.email||m.user_id,m.role==='owner'?'مالك':'موظف');saveDB();msg('✔ أُلغيت صلاحية العضو.')}
  catch(e){msg('تعذّر إلغاء الصلاحية: '+(e.message||e),false)}
  renderSettingsPanels();
}
async function sySetRole(m,r){
  if(!needOwner())return;
  if(!(await uiConfirm('تغيير دور '+(m.display_name||m.email||'العضو')+' إلى «'+(r==='owner'?'مالك':'موظف')+'»؟ سيُعاد تحميل بيانات جهازه من السحابة.')))return;
  try{await rpc('set_member_role',{p_ws:cfg.ws,p_user:m.user_id,p_role:r});audit('تغيير دور عضو',m.display_name||m.email||m.user_id,r==='owner'?'مالك':'موظف');saveDB();msg('✔ تم تغيير الدور.')}
  catch(e){msg('تعذّر تغيير الدور: '+(e.message||e),false)}
  renderSettingsPanels();
}
async function syRevokeInvite(code){
  if(!needOwner())return;
  try{await rpc('revoke_invite',{p_code:code});audit('إلغاء رمز دعوة',code.slice(0,6)+'…','');saveDB();msg('✔ أُلغي رمز الدعوة.')}
  catch(e){msg('تعذّر إلغاء الرمز: '+(e.message||e),false)}
  renderSettingsPanels();
}
window.icSyncMembers=function(){return syMembers()};
async function syMemberships(){
  if(!cfg.auth)return [];
  return await api('workspace_members?select=workspace_id,role,display_name,workspaces(name)&user_id=eq.'+encodeURIComponent(cfg.auth.uid))||[];
}
function resetTracking(){shadow={};outbox=normOutbox(null);cfg.cursor=null;saveShadow();saveOut();saveCfg()}
async function syCreate(){
  if(!needOwner())return;
  const name=((document.getElementById('icSyWsName')||{}).value||'').trim()||'Ideal Clean';
  const prefix=normPrefix((document.getElementById('icSyPrefix')||{}).value||'A');if(!prefix)return;
  if(!(await uiConfirm('سيتم إنشاء مساحة عمل جديدة «'+name+'» ورفع كل بيانات هذا الجهاز إليها. متابعة؟')))return;
  try{
    const ws=await rpc('create_workspace',{p_name:name,p_display_name:window.icCurrentUserName()||null});
    cfg.ws=ws;cfg.wsName=name;cfg.role='owner';cfg.prefix=prefix;cfg.enabled=true;resetTracking();
    audit('إنشاء مساحة عمل سحابية',name,'');track();saveCfg();
    msg('✔ أُنشئت مساحة العمل. جارٍ رفع البيانات…');renderSettingsPanels();await syncNow();renderSettingsPanels();
  }catch(e){msg('تعذّر إنشاء مساحة العمل: '+(e.message||e),false)}
}
function normPrefix(v){const p=String(v||'').trim().toUpperCase();if(!/^[A-Z]{1,2}$/.test(p)){msg('حرف الجهاز يجب أن يكون حرفاً إنجليزياً واحداً أو حرفين (A، B، C…).',false);return null}return p}
async function connectTo(ws,wsName,r,prefix,replace){
  // an employee-account device must keep its settings behind an owner PIN, otherwise nobody could reach them again
  if(r==='employee'&&!rolesCfg()){
    await uiAlert('هذا الحساب حساب «موظف». قبل ربط الجهاز فعّل نظام المستخدمين بإنشاء PIN للمالك على هذا الجهاز، ثم أضف الموظف — حتى تبقى الإعدادات والمزامنة محمية.');
    await rolesEnable();
    if(!rolesCfg()){msg('لم يُربط الجهاز: يلزم PIN للمالك على جهاز الموظف.',false);return false}
  }
  if(replace){
    await backupLocal('before_join');
    wipeWorkspaceData();
    if(r==='employee'){try{if(typeof MASTER_BULK_FORMULAS!=='undefined'){db.settings.seedTombstones={formulas:MASTER_BULK_FORMULAS.map(e=>String(e.line.split('|')[0]).trim().toLowerCase())}}}catch(e){warn('tombstones',e)}}
  }
  cfg.ws=ws;cfg.wsName=wsName;cfg.role=r==='employee'?'employee':'owner';cfg.prefix=prefix;cfg.enabled=true;resetTracking();
  // this device's own exchange-rate settings must not overwrite the workspace's
  if(replace){settingsRecs().forEach(x=>{shadow[K(x.c,x.id)]={h:hash(JSON.stringify(x.rec)),c:{},u:'1970-01-01T00:00:00.000Z'}});saveShadow()}
  applying=true;try{saveDB()}finally{applying=false}
  if(!replace)track();
  audit('ربط الجهاز بمساحة عمل',wsName||ws,'دور السحابة: '+(r==='employee'?'موظف':'مالك'));
  await syncNow();
  try{renderAll()}catch(e){dbgWarn('ignored',e)}
  applyRoleUi();renderSettingsPanels();
}
async function syJoin(){
  if(!needOwner())return;
  const code=((document.getElementById('icSyCode')||{}).value||'').trim();
  const prefix=normPrefix((document.getElementById('icSyPrefix2')||{}).value||'B');if(!prefix)return;
  if(!code){msg('أدخل رمز الدعوة.',false);return}
  if(!(await uiConfirm('عند الانضمام تُستبدل بيانات هذا الجهاز ببيانات مساحة العمل (تُحفظ نسخة من البيانات الحالية داخل الجهاز). متابعة؟',{danger:true})))return;
  try{
    const ws=await rpc('join_workspace',{p_code:code,p_display_name:window.icCurrentUserName()||null});
    const ms=await syMemberships();const m=(ms||[]).find(x=>x.workspace_id===ws)||{};
    await connectTo(ws,(m.workspaces&&m.workspaces.name)||'',m.role||'employee',prefix,true);
    msg('✔ انضم الجهاز إلى مساحة العمل.');
  }catch(e){msg('تعذّر الانضمام: '+(e.message||e),false)}
}
async function syReconnect(ws){
  if(!needOwner())return;
  try{
    const ms=await syMemberships();const m=(ms||[]).find(x=>x.workspace_id===ws);if(!m){msg('هذا الحساب ليس عضواً في مساحة العمل.',false);return}
    const same=cfg.ws===ws&&Object.keys(shadow).length>0;
    const prefix=normPrefix((document.getElementById('icSyPrefix2')||{}).value||cfg.prefix||'B');if(!prefix)return;
    if(!same&&!(await uiConfirm('ستُستبدل بيانات هذا الجهاز ببيانات مساحة العمل (تُحفظ نسخة داخل الجهاز). متابعة؟',{danger:true})))return;
    if(same){cfg.enabled=true;cfg.role=m.role;cfg.prefix=prefix;saveCfg();await syncNow();renderSettingsPanels();return}
    await connectTo(ws,(m.workspaces&&m.workspaces.name)||'',m.role,prefix,true);
  }catch(e){msg('تعذّر الاتصال: '+(e.message||e),false)}
}
async function syInvite(r){
  if(!needOwner())return;
  try{const code=await rpc('create_invite',{p_ws:cfg.ws,p_role:r});const o=document.getElementById('icSyInviteOut');if(o)o.textContent='رمز الدعوة ('+(r==='owner'?'مالك':'موظف')+'، صالح 7 أيام ولمرة واحدة): '+code;audit('إنشاء رمز دعوة',r,'');}
  catch(e){msg('تعذّر إنشاء الدعوة: '+(e.message||e),false)}
}
async function syPause(){if(!needOwner())return;cfg.enabled=false;saveCfg();clearTimeout(timer);audit('إيقاف المزامنة مؤقتاً','','');renderBadge();renderSettingsPanels()}
async function syResume(){if(!needOwner())return;cfg.enabled=true;saveCfg();renderSettingsPanels();await syncNow();renderSettingsPanels()}
async function syLogout(){
  if(!needOwner())return;
  const n=pendingCount();
  if(!(await uiConfirm((n?'⚠️ توجد '+n+' تعديلات لم تُرفع بعد وستضيع من السحابة. ':'')+'فصل هذا الجهاز عن السحابة وتسجيل الخروج؟ تبقى بياناتك المحلية كما هي.',{danger:true})))return;
  audit('فصل الجهاز عن السحابة',cfg.wsName||'','');
  const keep={url:cfg.url,anon:cfg.anon,device:cfg.device};cfg=keep;saveCfg();resetTracking();clearTimeout(timer);renderBadge();renderSettingsPanels();
}

/* =====================================================================
   3. SETTINGS PANELS
   ===================================================================== */
function btn(text,fn,cls){return h('button',{type:'button',class:cls||'soft',text:text,on:{click:fn}})}
function field(label,input){return h('div',{class:'field grow'},[h('label',{for:input.id,text:label}),input])}
function inp(id,type,val,ph){const i=h('input',{id:id,type:type||'text',autocomplete:'off'});if(val!=null)i.value=val;if(ph)i.placeholder=ph;return i}
async function renderSettingsPanels(){
  const sec=document.getElementById('settings');if(!sec)return;
  let host=document.getElementById('icV110Panels');
  if(!host){host=h('div',{id:'icV110Panels'});sec.appendChild(host)}
  host.innerHTML='';
  if(role()!=='owner'){host.appendChild(h('div',{class:'panel ic-v110'},[h('h2',{text:'🔒 إعدادات المالك'}),h('p',{class:'hint',text:'إعدادات المستخدمين والمزامنة والترخيص متاحة للمالك فقط.'})]));return}
  // users & roles
  const rc=rolesCfg(),up=h('div',{class:'panel ic-v110',id:'icRolesPanel'},[h('h2',{text:'👥 المستخدمون والصلاحيات'})]);
  if(!rc){
    up.appendChild(h('p',{class:'hint',text:'فعّل شاشة دخول برمز PIN لكل شخص. المالك: صلاحيات كاملة. الموظف: الفواتير والمبيعات والمخزون الأساسي وخدمة العملاء فقط — دون التكاليف وأسعار الشراء والأرباح والتركيبات والترخيص والمزامنة والنسخ الاحتياطي الكامل والحذف.'}));
    up.appendChild(btn('تفعيل نظام المستخدمين',rolesEnable,'primary'));
  }else{
    const tb=h('tbody');rc.users.forEach(function(u){tb.appendChild(h('tr',null,[h('td',null,[h('b',{text:u.name})]),h('td',{text:u.role==='owner'?'مالك':'موظف'}),h('td',null,[btn('تغيير PIN',()=>rolesResetPin(u.id)),' ',btn('حذف',()=>rolesRemoveUser(u.id),'danger small')])]))});
    up.appendChild(h('div',{class:'table-wrap'},[h('table',null,[h('thead',null,[h('tr',null,[h('th',{text:'الاسم'}),h('th',{text:'الدور'}),h('th',{text:''})])]),tb])]));
    const idle=inp('icRoleIdle','number',rc.idleMin||0);idle.min='0';idle.max='240';
    up.appendChild(h('div',{class:'row'},[btn('➕ إضافة موظف',()=>rolesAddUser('employee'),'primary'),btn('➕ إضافة مالك',()=>rolesAddUser('owner')),field('قفل تلقائي بعد (دقائق، 0 = بدون)',idle),btn('حفظ',()=>rolesSetIdle(idle.value)),btn('🔒 قفل الآن',lockNow),btn('إيقاف نظام المستخدمين',rolesDisable,'danger')]));
  }
  host.appendChild(up);
  // cloud sync
  const sp=h('div',{class:'panel ic-v110',id:'icSyncPanel'},[h('h2',{text:'☁️ المزامنة السحابية (Supabase) — اختيارية'}),
    h('p',{class:'hint',text:'البرنامج يعمل بالكامل دون إنترنت. عند التفعيل تُحفظ كل التعديلات على الجهاز أولاً ثم تُرفع تلقائياً عند توفر الاتصال، وتصل تعديلات الأجهزة الأخرى. جهاز الموظف يجب أن يُربط بحساب «موظف» حتى لا تصله التكاليف والتركيبات أصلاً.'}),
    h('p',null,[h('span',{class:'ic-v110-st',id:'icSyncStatusLine',text:statusText()})])]);
  if(!cfg.auth){
    sp.appendChild(h('div',{class:'row'},[field('رابط المشروع (Project URL)',inp('icSyUrl','url',cfg.url||'','https://xxxx.supabase.co')),field('Anon Key',inp('icSyKey','text',cfg.anon||''))]));
    sp.appendChild(h('div',{class:'row'},[field('البريد الإلكتروني',inp('icSyEmail','email','')),field('كلمة المرور',inp('icSyPass','password','')),btn('تسجيل الدخول',()=>syLogin(false),'primary'),btn('إنشاء حساب',()=>syLogin(true))]));
  }else if(!cfg.ws||!cfg.enabled&&!cfg.ws){
    sp.appendChild(h('p',null,['الحساب: ',h('code',{text:cfg.auth.email||''}),' ',btn('تسجيل الخروج',syLogout)]));
    const list=h('div',{id:'icSyMemberships',text:'…'});sp.appendChild(list);
    sp.appendChild(h('h3',{text:'مساحة عمل جديدة (الجهاز الأول للمالك)'}));
    sp.appendChild(h('div',{class:'row'},[field('اسم مساحة العمل',inp('icSyWsName','text','Ideal Clean')),field('حرف هذا الجهاز للفواتير',inp('icSyPrefix','text','A')),btn('إنشاء ورفع بيانات هذا الجهاز',syCreate,'primary')]));
    sp.appendChild(h('h3',{text:'الانضمام برمز دعوة (جهاز الموظف أو جهاز مالك آخر)'}));
    sp.appendChild(h('div',{class:'row'},[field('رمز الدعوة',inp('icSyCode','text','')),field('حرف هذا الجهاز للفواتير',inp('icSyPrefix2','text','B')),btn('انضمام',syJoin,'primary')]));
    syMemberships().then(function(ms){list.innerHTML='';if(!ms||!ms.length){list.textContent='لا توجد مساحات عمل لهذا الحساب بعد.';return}
      list.appendChild(h('p',{class:'hint',text:'مساحات العمل التي ينتمي إليها هذا الحساب:'}));
      ms.forEach(m=>list.appendChild(h('div',{class:'row'},[h('span',{text:((m.workspaces&&m.workspaces.name)||m.workspace_id)+' — '+(m.role==='owner'?'مالك':'موظف')}),btn('ربط هذا الجهاز',()=>syReconnect(m.workspace_id))])))}).catch(e=>{list.textContent='تعذّر جلب مساحات العمل: '+(e.message||e)});
  }else{
    sp.appendChild(h('p',null,['مساحة العمل: ',h('b',{text:cfg.wsName||cfg.ws}),' · دور هذا الجهاز في السحابة: ',h('b',{text:cfg.role==='employee'?'موظف':'مالك'}),' · حرف الفواتير: ',h('b',{text:cfg.prefix||'-'}),' · الحساب: ',h('code',{text:cfg.auth.email||''})]));
    const row=h('div',{class:'row'},[btn('🔄 مزامنة الآن',()=>{backoff=0;syncNow().then(renderSettingsPanels)},'primary'),cfg.enabled?btn('⏸ إيقاف مؤقت',syPause):btn('▶️ استئناف',syResume),btn('فصل الجهاز',syLogout,'danger')]);
    sp.appendChild(row);
    if(cfg.role==='owner'){
      sp.appendChild(h('div',{class:'row'},[btn('رمز دعوة لموظف',()=>syInvite('employee')),btn('رمز دعوة لمالك',()=>syInvite('owner'))]));sp.appendChild(h('p',{id:'icSyInviteOut',class:'hint'}));
      const mbox=h('div',{id:'icSyMembers',text:'…'});sp.appendChild(h('h3',{text:'👥 أعضاء مساحة العمل'}));sp.appendChild(mbox);
      Promise.all([syMembers(),syOpenInvites()]).then(function(res){
        const ms=res[0]||[],inv=res[1]||[];mbox.innerHTML='';
        const tb=h('tbody');
        ms.forEach(function(m){const me=cfg.auth&&m.user_id===cfg.auth.uid;
          tb.appendChild(h('tr',{'data-user':m.user_id},[h('td',null,[h('b',{text:(m.display_name||'—')+(me?' (أنت)':'')})]),h('td',null,[h('code',{text:m.email||''})]),h('td',{text:m.role==='owner'?'مالك':'موظف'}),h('td',{text:m.created_at?new Date(m.created_at).toLocaleDateString('ar-LB'):''}),
            h('td',null,me?[]:[btn(m.role==='owner'?'جعله موظفاً':'جعله مالكاً',()=>sySetRole(m,m.role==='owner'?'employee':'owner')),' ',btn('إلغاء الصلاحية',()=>syRemoveMember(m),'danger small')])]))});
        mbox.appendChild(h('div',{class:'table-wrap'},[h('table',null,[h('thead',null,[h('tr',null,[h('th',{text:'الاسم'}),h('th',{text:'البريد'}),h('th',{text:'الدور'}),h('th',{text:'منذ'}),h('th',{text:''})])]),tb])]));
        if(inv.length){const ti=h('tbody');inv.forEach(function(x){ti.appendChild(h('tr',null,[h('td',null,[h('code',{text:x.code.slice(0,6)+'…'})]),h('td',{text:x.role==='owner'?'مالك':'موظف'}),h('td',{text:'ينتهي '+new Date(x.expires_at).toLocaleDateString('ar-LB')}),h('td',null,[btn('إلغاء الرمز',()=>syRevokeInvite(x.code),'danger small')])]))});
          mbox.appendChild(h('p',{class:'hint',text:'رموز دعوة لم تُستخدم بعد:'}));mbox.appendChild(h('div',{class:'table-wrap'},[h('table',{id:'icSyInvites'},[ti])]))}
      }).catch(function(e){mbox.textContent='تعذّر جلب الأعضاء: '+(e.message||e)});
    }
    if(outbox.rej.length){const tb=h('tbody');outbox.rej.slice(-20).reverse().forEach(x=>tb.appendChild(h('tr',null,[h('td',{text:new Date(x.at).toLocaleString('ar-LB')}),h('td',{text:x.what}),h('td',{text:x.err})])));
      sp.appendChild(h('h3',{text:'⚠️ تعديلات رفضها الخادم (لم تُطبّق؛ أُعيدت البيانات من السحابة)'}));sp.appendChild(h('div',{class:'table-wrap'},[h('table',null,[tb])]));sp.appendChild(btn('مسح القائمة',()=>{outbox.rej=[];saveOut();renderSettingsPanels()}))}
  }
  if(cfg.revokedAt&&!cfg.ws)sp.insertBefore(h('p',{class:'ic-v110-st ic-v110-warn',id:'icSyRevokedNote',text:'⚠️ ألغى المالك صلاحية هذا الجهاز في «'+(cfg.revokedWs||'')+'» بتاريخ '+new Date(cfg.revokedAt).toLocaleString('ar-LB')+'، ومُسحت بيانات مساحة العمل منه.'}),sp.children[2]||null);
  // local copies saved before joining / restoring
  const bbox=h('div',{id:'icSyBackups'});sp.appendChild(bbox);
  bkList().then(function(list){
    bbox.innerHTML='';if(!list.length)return;
    bbox.appendChild(h('h3',{text:'💾 نسخ محفوظة على هذا الجهاز'}));
    bbox.appendChild(h('p',{class:'hint',text:cfg.ws?'للاستعادة افصل الجهاز عن السحابة أولاً. التنزيل متاح دائماً (ملف يمكن استيراده لاحقاً).':'استعادة النسخة تستبدل بيانات هذا الجهاز (تُحفظ نسخة من الحالية أولاً).'}));
    const tb=h('tbody');
    list.forEach(function(x){tb.appendChild(h('tr',{'data-key':x.key},[h('td',{text:BK_LABEL[x.label]||x.label}),h('td',{text:x.savedAt?new Date(x.savedAt).toLocaleString('ar-LB'):''}),h('td',{text:x.inv+' فاتورة · '+x.cust+' زبون'}),h('td',null,[btn('⬇ تنزيل',()=>bkDownload(x.key)),' ',btn('استعادة',()=>bkRestore(x.key),cfg.ws?'soft':'primary')])]))});
    bbox.appendChild(h('div',{class:'table-wrap'},[h('table',null,[tb])]));
  }).catch(e=>warn('backup list',e));
  host.appendChild(sp);
}
window.icRenderV110Panels=renderSettingsPanels;

/* =====================================================================
   4. BOOT
   ===================================================================== */
function boot(){
  if(!db.settings.roles)db.settings.roles={enabled:false,users:[]};
  if(rolesCfg()){session=null;showLock()}
  applyRoleUi();renderBadge();
  if(active()){track();schedule(800)}
  scheduleNeg();
  const s=document.getElementById('settings');if(s&&!s.classList.contains('hidden'))renderSettingsPanels();
}
window.icSyncStatusText=statusText;
window.__icV110={version:V110,track:track,applyRow:applyRow,stripSecrets:stripSecrets,mergeSecrets:mergeSecrets,state:()=>({cfg:cfg,outbox:outbox,shadow:shadow}),backfillCosts:backfillCosts,maskNow:maskNow,EMP_TABS:EMP_TABS,OWNER_ONLY:OWNER_ONLY};
try{boot()}catch(e){warn('boot',e)}
})();
