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
 const banned=['formulas','costs','plstatement','prodprice','materials','buy','suppliers','settings','v20license','book','trial','quicktrial','englab','aiforecast','tolling','v19audit','invcount','v19mrp','v19compat'];
 ok(banned.every(t=>!nav.includes(t)),'employee menu hides formulas, costs, P&L, prices, purchases, settings, licence, audit…');
 ok(['invoice','sales','stock','returns','dashboard'].every(t=>nav.includes(t)),'employee keeps invoices, sales, stock, returns, dashboard ('+nav.length+' sections)');
 for(const t of ['formulas','plstatement','settings','v20license','costs']){await p.evaluate(t=>showTab(t),t);}
 ok(await p.evaluate(()=>['formulas','plstatement','settings','v20license','costs'].every(t=>document.getElementById(t).classList.contains('hidden'))),'opening a hidden section directly (showTab) is refused');
 // blocked actions
 const blocked=await p.evaluate(async()=>{let dl=0;const o=URL.createObjectURL;URL.createObjectURL=function(){dl++;return o.apply(this,arguments)};
  const n0=db.customers.length,b0=db.batches.length;exportData();icDownloadBackup();delCust('c1');await cancelBatch('b1');togglePinLock();URL.createObjectURL=o;
  return {dl,cust:db.customers.length===n0,bat:db.batches.length===b0}});
 ok(blocked.dl===0,'employee cannot export / download a full backup');
 ok(blocked.cust&&blocked.bat,'employee cannot delete customers or cancel batches');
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
 ok(await p.evaluate(()=>[...document.querySelectorAll('main [data-go],main [data-fn],main [onclick*="exportData"],#icDirtyBar')].filter(e=>e.getClientRects().length&&getComputedStyle(e).display!=='none').every(e=>{const g=e.getAttribute('data-go');return (!g||__icV110.EMP_TABS.has(g))&&!/exportData|icOpenPalette|icSafeExit/.test((e.getAttribute('data-fn')||'')+(e.getAttribute('onclick')||''))})),'dashboard shortcuts to hidden sections / backup / palette are not shown to the employee');
 await p.keyboard.press('Control+k');await p.waitForTimeout(200);
 ok(!(await vis(p,'#icPalette')),'command palette (lists formulas) is not available to the employee');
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
 // idle auto-lock setting exists, disable roles
 await p.evaluate(()=>{window.uiConfirm=async()=>true;showTab('settings')});await p.waitForTimeout(200);
 await p.evaluate(()=>[...document.querySelectorAll('#icRolesPanel button')].find(x=>/إيقاف نظام المستخدمين/.test(x.textContent)).click());await p.waitForTimeout(300);
 ok(await p.evaluate(()=>!db.settings.roles.enabled&&icCurrentRole()==='owner'&&!document.getElementById('icRoleBtn')),'owner can switch the user system off again');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`roles: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
