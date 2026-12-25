// v1.1.0: users & roles — PIN lock screen, owner vs employee, hidden secrets, blocked actions, audit role.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const pick=(p,name)=>p.evaluate(n=>[...document.querySelectorAll('#icRoleLock button[data-uid]')].find(b=>b.firstChild.textContent===n).click(),name);
const vis=(p,sel)=>p.evaluate(s=>{const e=document.querySelector(s);if(!e)return false;const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).display!=='none'},sel);
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1400,height:900},acceptDownloads:true});const p=await ctx.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 ok(await p.evaluate(()=>icCurrentRole()==='owner'&&!document.getElementById('icRoleLock')),'roles off by default: full access, no lock screen (unchanged behaviour)');
 // seed data: customer, released batch with cost, a sale with cost
 await p.evaluate(()=>{const f=db.formulas.find(x=>!x.referenceOnly);db.customers.push({id:'c1',name:'زبون تجربة',type:'تجزئة'});
  db.batches.push({id:'b1',lot:'L-1',date:today(),fid:f.id,name:f.name,qty:100,basis:f.basis||'kg',cost:250,used:[{id:db.materials[0].id,n:5}],rows:[],st:'released',steps:[],qc:null,rel:null,sold:0,exp:'2099-01-01',recalled:false});
  db.sales.push({id:'s1',date:today(),cid:'c1',cn:'زبون تجربة',bid:'b1',lot:'L-1',name:f.name,basis:'kg',qty:1,rev:10,cost:2.5,paid:10});saveDB()});
 // enable roles via the settings panel (prompts answered)
 await p.evaluate(()=>{const answers=['أبو سامي','2468','2468'];window.uiPrompt=async()=>answers.shift();window.uiConfirm=async()=>true});
 await p.evaluate(()=>showTab('settings'));await p.waitForTimeout(200);
 ok(await p.evaluate(()=>!!document.getElementById('icRolesPanel')&&!!document.getElementById('icSyncPanel')),'settings show «users & permissions» and «cloud sync» cards to the owner');
 await p.click('#icRolesPanel button.primary');await p.waitForTimeout(400);
 const st=await p.evaluate(()=>{const r=db.settings.roles;return {en:r.enabled,n:r.users.length,role:r.users[0].role,plain:JSON.stringify(r).includes('2468'),hash:/^[0-9a-f]{64}$/.test(r.users[0].hash)}});
 ok(st.en&&st.n===1&&st.role==='owner','roles enabled with the owner as first user');
 ok(!st.plain&&st.hash,'PIN stored only as salted hash (no plain text)');
 await p.evaluate(()=>{const answers=['سامي','1357'];window.uiPrompt=async()=>answers.shift()});
 await p.evaluate(()=>[...document.querySelectorAll('#icRolesPanel button')].find(x=>/إضافة موظف/.test(x.textContent)).click());await p.waitForTimeout(400);
 ok(await p.evaluate(()=>db.settings.roles.users.some(u=>u.name==='سامي'&&u.role==='employee')),'owner adds an employee with their own PIN');
 // restart: lock screen
 await p.reload();await p.waitForTimeout(900);
 ok(await vis(p,'#icRoleLock'),'after restart the app opens on the PIN lock screen');
 ok(await p.evaluate(()=>{const o=document.getElementById('icRoleLock').getBoundingClientRect();return o.width>=innerWidth-2&&o.height>=innerHeight-2}),'lock screen covers the whole window');
 ok(await p.evaluate(()=>icCurrentRole()==='locked'),'no role before login');
 await p.evaluate(()=>exportData());
 ok(await p.evaluate(()=>/للمالك فقط/.test(document.getElementById('message').textContent)),'while locked, backup export is refused');
 // wrong PIN
 await pick(p,'سامي');await p.fill('#icRolePin','0000');await p.click('#icRoleGo');await p.waitForTimeout(300);
 ok(await p.evaluate(()=>!!document.getElementById('icRoleLock')&&/غير صحيح/.test(document.getElementById('icRoleErr').textContent)),'wrong PIN is rejected');
 // employee login
 await p.fill('#icRolePin','1357');await p.click('#icRoleGo');await p.waitForTimeout(500);
 ok(await p.evaluate(()=>!document.getElementById('icRoleLock')&&icCurrentRole()==='employee'),'employee logs in with their PIN');
 const nav=await p.evaluate(()=>{const v=[...document.querySelectorAll('.nav button[data-tab]')].filter(b=>!b.hasAttribute('data-v110-hide')&&getComputedStyle(b).display!=='none').map(b=>b.dataset.tab);return v});
 const banned=['formulas','costs','plstatement','prodprice','materials','buy','suppliers','v20license','book','trial','quicktrial','englab','aiforecast','tolling','v19audit','invcount','v19mrp','v19compat'];
 ok(banned.every(t=>!nav.includes(t)),'employee menu hides formulas, costs, P&L, prices, purchases, licence, audit…');
 ok(['invoice','sales','stock','returns','dashboard'].every(t=>nav.includes(t)),'employee keeps invoices, sales, stock, returns, dashboard ('+nav.length+' sections)');
 for(const t of ['formulas','plstatement','v20license','costs']){await p.evaluate(t=>showTab(t),t);}
 ok(await p.evaluate(()=>['formulas','plstatement','v20license','costs'].every(t=>document.getElementById(t).classList.contains('hidden'))),'opening a hidden section directly (showTab) is refused');
 // v1.2.0: quotations are open to the employee (sale prices only — no cost / profit anywhere in the section)
 await p.evaluate(()=>showTab('quotes'));await p.waitForTimeout(250);
 const qt=await p.evaluate(()=>{const sec=document.getElementById('quotes');const f=db.formulas.find(x=>!x.referenceOnly);const open=!sec.classList.contains('hidden');
   document.getElementById('qtName').value='زبون موظف';document.getElementById('qtProd').value=f.name;document.getElementById('qtProd').dispatchEvent(new Event('input'));document.getElementById('qtPrice').value='5';document.getElementById('qtQty').value='2';icQuotesUI.add();
   const q=icQuotesUI.save();return {open:open,saved:!!q&&q.status==='open',text:sec.innerText}});
 ok(qt.open&&qt.saved,'employee can open «عروض الأسعار» and create a quote');
 ok(!/تكلف|ربح|هامش|سعر الشراء/.test(qt.text),'the employee quotations section shows no cost, profit or margin wording');
 // v1.2.0: Settings is open to the employee but shows ONLY the «about the program» card
 await p.evaluate(()=>showTab('settings'));await p.waitForTimeout(300);
 const stg=await p.evaluate(()=>{const sec=document.getElementById('settings');const shown=[...sec.children].filter(e=>getComputedStyle(e).display!=='none');return {open:!sec.classList.contains('hidden'),ids:shown.map(e=>e.id),text:sec.innerText}});
 ok(stg.open&&stg.ids.length===1&&stg.ids[0]==='icAboutCard','employee opens Settings and sees only the about card (no users, sync, backup, currency, company panels)');
 ok(/v\d+\.\d+\.\d+/.test(stg.text)&&/موظف/.test(stg.text),'the about card shows the version and the current role (employee)');
 ok(await p.evaluate(()=>!/Supabase|Anon|رمز دعوة|تصدير نسخة|ترخيص/.test(document.getElementById('settings').innerText)),'no sync, backup or licence text leaks into the employee Settings view');
 // blocked actions
 const blocked=await p.evaluate(async()=>{let dl=0;const o=URL.createObjectURL;URL.createObjectURL=function(){dl++;return o.apply(this,arguments)};
  const n0=db.customers.length,b0=db.batches.length;exportData();icDownloadBackup();delCust('c1');await cancelBatch('b1');togglePinLock();await clearData();URL.createObjectURL=o;
  return {dl,cust:db.customers.length===n0,bat:db.batches.length===b0}});
 ok(blocked.dl===0,'employee cannot export / download a full backup');
 ok(blocked.cust&&blocked.bat,'employee cannot delete customers, cancel batches or wipe all data');
 // v1.2.0: owner draws are owner-only (function refused, tab hidden, nothing recorded)
 const od=await p.evaluate(()=>{const n0=(db.ownerDraws||[]).length;const r=icAddOwnerDraw({amount:'50',cur:'USD',note:'x'});return {r:r,same:(db.ownerDraws||[]).length===n0,tab:[...document.querySelectorAll('.nav button[data-tab="ownerdraws"]')].every(b=>b.hasAttribute('data-v110-hide')||getComputedStyle(b).display==='none')}});
 ok(!od.r&&od.same&&od.tab,'employee cannot record owner draws and does not see the owner-draws section');
 // v1.2.0: purchase-order correction is owner-only
 const pc=await p.evaluate(()=>{db.pos=db.pos||[];db.pos.push({id:'pz',date:today(),sid:'x',sn:'x',mid:'x',mn:'x',unit:'kg',qty:1,usd:1,st:'received'});const a=icPoCancel('pz',{reason:'x'});const b=editPO('pz');const c=icPoCancelOpen('pz');const st=db.pos.find(o=>o.id==='pz').st;db.pos=db.pos.filter(o=>o.id!=='pz');return {a:a,b:b,c:c,st:st,ov:!!document.getElementById('icPoCnOv')}});
 ok(!pc.a&&pc.st==='received'&&!pc.ov,'employee cannot cancel or edit purchase orders');
 // v1.2.0: distribution — employee can load and settle, but sees no commission / cost, and cannot touch reps or payouts
 const ds=await p.evaluate(async()=>{
  const f=db.formulas.find(x=>!x.referenceOnly);f.pricing={base:{retail:10,wholesale:8,distribution:6,lowest:5}};
  window.__ownerRep=db.reps&&db.reps[0];
  const r=icRepSave({name:'x',model:'A',commissionPct:5});
  const pay=icRepPayout&&icRepPayout('none',{amount:5});
  showTab('distribution');await new Promise(r=>setTimeout(r,250));
  const sec=document.getElementById('distribution');
  const comm=document.getElementById('dsComm');
  return {rep:r,pay:pay,open:!sec.classList.contains('hidden'),comm:!!comm&&comm.getClientRects().length>0,txt:[...sec.children].filter(e=>e.id!=='dsHelp').map(e=>e.innerText).join(' '),load:!!document.getElementById('dsLoad')}});
 ok(ds.open&&ds.load,'employee can open the distribution section (load cards and settlement)');
 ok(!ds.rep&&!ds.pay,'employee cannot add reps or pay commissions');
 ok(!ds.comm&&!/عمولة|العمولة/.test(ds.txt.replace(/عمولات المندوبين/g,'')),'employee sees no commission statement and no commission figures or rates in the distribution cards (only the generic help text)');
 await p.evaluate(()=>showTab('stock'));await p.waitForTimeout(250);
 ok(await p.evaluate(()=>{const e=document.getElementById('icFgStock');return !!e&&e.getClientRects().length>0&&!/تكلفة|ربح/.test(e.innerText)}),'employee sees the finished-goods stock by size without cost wording');
 // secrets masked in allowed sections
 await p.evaluate(()=>showTab('sales'));await p.waitForTimeout(300);
 const m=await p.evaluate(()=>{const vis=e=>e&&e.getClientRects().length>0&&getComputedStyle(e).display!=='none';
  const sec=document.getElementById('sales');const leaks=[];const w=document.createTreeWalker(sec,NodeFilter.SHOW_TEXT);let n;
  while((n=w.nextNode())){if(/ربح|هامش|التكلفة/.test(n.nodeValue)&&/\d/.test(n.parentElement.textContent)&&vis(n.parentElement)&&n.parentElement.tagName!=='LABEL')leaks.push(n.nodeValue.trim().slice(0,40))}
  return {leaks,sumHidden:!vis(document.getElementById('salesSum'))||!/الربح/.test(document.getElementById('salesSum').textContent)}});
 ok(m.leaks.length===0&&m.sumHidden,'profit figures (row «الربح» and totals line) are hidden in the sales section '+m.leaks.join('|'));
 await p.evaluate(()=>showTab('invoice'));await p.waitForTimeout(300);
 ok(!(await vis(p,'#invProfitBtn')),'«show invoice profit» button hidden for the employee');
 await p.evaluate(()=>showTab('dashboard'));await p.waitForTimeout(300);
 ok(await p.evaluate(()=>[...document.querySelectorAll('#icKpiPanel .ic-kpi')].filter(k=>/هامش|ربح|margin/i.test(k.textContent)).every(k=>getComputedStyle(k).display==='none')),'margin KPI hidden on the dashboard');
 ok(await p.evaluate(()=>[...document.querySelectorAll('main [data-go],main [data-fn],main [onclick*="exportData"],#icDirtyBar')].filter(e=>e.getClientRects().length&&getComputedStyle(e).display!=='none').every(e=>{const g=e.getAttribute('data-go');return (!g||__icV110.EMP_TABS.has(g))&&!/exportData|icSafeExit/.test((e.getAttribute('data-fn')||'')+(e.getAttribute('onclick')||''))})),'dashboard shortcuts to hidden sections / backup / palette are not shown to the employee');
 await p.keyboard.press('Control+k');await p.waitForTimeout(200);
 ok(await vis(p,'#icPalette'),'v1.4.0: the command bar opens for the employee (customers, invoices, products, quotes)');
 {const items=await p.evaluate(()=>{const i=document.getElementById('icPaletteInput');i.value='';i.dispatchEvent(new Event('input'));return [...document.querySelectorAll('#icPaletteList .ic-pal-cat,#icPaletteList .ic-pal-opt')].map(e=>e.textContent)});
  ok(!items.some(x=>/نسخة احتياطية|قفل \/ فتح الأسرار|خروج آمن|أمر شراء جديد/.test(x)),'employee command bar: no backup / PIN lock / safe exit / purchase-order actions');
  const q=await p.evaluate(()=>{const i=document.getElementById('icPaletteInput');i.value='ALUMAX';i.dispatchEvent(new Event('input'));return [...document.querySelectorAll('#icPaletteList .ic-pal-cat')].map(e=>e.textContent)});
  ok(!q.includes('المواد الخام')&&!q.includes('التركيبات'),'employee command bar: formulas and raw materials are never listed');}
 await p.keyboard.press('Escape');
 // audit carries role
 const a=await p.evaluate(()=>{recordAuditV19('اختبار','x','');const l=db.auditLog;return {last:l[l.length-1],login:l.filter(e=>e.action==='تسجيل دخول').pop(),denied:l.some(e=>e.action==='محاولة مرفوضة'&&e.role==='employee')}});
 ok(a.last.role==='employee'&&a.last.user==='سامي','audit log entries carry the employee name and role');
 ok(a.login&&a.login.role==='employee'&&a.denied,'login and refused attempts are written to the audit log');
 // switch user -> owner
 await p.click('#icRoleBtn');await p.waitForTimeout(200);
 ok(await vis(p,'#icRoleLock'),'header button locks the screen / switches user');
 await pick(p,'أبو سامي');await p.fill('#icRolePin','2468');await p.click('#icRoleGo');await p.waitForTimeout(500);
 ok(await p.evaluate(()=>icCurrentRole()==='owner'&&!document.body.classList.contains('ic-role-employee')),'owner logs in: full access back');
 await p.evaluate(()=>showTab('formulas'));
 ok(await p.evaluate(()=>!document.getElementById('formulas').classList.contains('hidden')||!!document.getElementById('icModalInput')),'owner can open formulas again');
 await p.evaluate(()=>showTab('sales'));await p.waitForTimeout(300);
 ok(await p.evaluate(()=>[...document.querySelectorAll('#sales th')].every(t=>getComputedStyle(t).display!=='none')&&/الربح/.test(document.getElementById('salesSum').innerText)),'owner sees every column and the profit line');
 ok(await p.evaluate(()=>{recordAuditV19('اختبار2','x','');const l=db.auditLog;return l[l.length-1].role==='owner'}),'audit entries after switching carry role owner');
 // v1.1.1: dark mode contrast of the sync status chip and the settings cards
 const contrast=await p.evaluate(async()=>{
  if(!document.body.classList.contains('dark-mode'))toggleDarkMode();showTab('settings');await new Promise(r=>setTimeout(r,200));
  const lum=c=>{const m=c.match(/[\d.]+/g).map(Number);const f=v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};return 0.2126*f(m[0])+0.7152*f(m[1])+0.0722*f(m[2])};
  const bg=e=>{while(e){const c=getComputedStyle(e).backgroundColor;const m=c.match(/[\d.]+/g);if(m&&(m.length<4||Number(m[3])>0.5))return c;e=e.parentElement}return 'rgb(255,255,255)'};
  const ratio=e=>{const a=lum(getComputedStyle(e).color),b=lum(bg(e));return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)};
  const st=document.getElementById('icSyncStatusLine');const r={status:ratio(st),text:st.textContent};
  r.hint=ratio(document.querySelector('#icSyncPanel .hint'));r.h2=ratio(document.querySelector('#icSyncPanel h2'));
  toggleDarkMode();return r});
 ok(/غير مفعّلة/.test(contrast.text)&&contrast.status>=4.5,'dark mode: «المزامنة غير مفعّلة على هذا الجهاز» is readable (contrast '+contrast.status.toFixed(1)+':1 ≥ 4.5)');
 ok(contrast.hint>=4.5&&contrast.h2>=3,'dark mode: sync card text readable (hint '+contrast.hint.toFixed(1)+', title '+contrast.h2.toFixed(1)+')');
 // idle auto-lock setting exists, disable roles
 await p.evaluate(()=>{window.uiConfirm=async()=>true;showTab('settings')});await p.waitForTimeout(200);
 await p.evaluate(()=>[...document.querySelectorAll('#icRolesPanel button')].find(x=>/إيقاف نظام المستخدمين/.test(x.textContent)).click());await p.waitForTimeout(300);
 ok(await p.evaluate(()=>!db.settings.roles.enabled&&icCurrentRole()==='owner'&&!document.getElementById('icRoleBtn')),'owner can switch the user system off again');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`roles: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
