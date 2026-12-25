// v1.4.0 phase 10: side-menu order by working day, recent-tab chips, fold button; no screen removed.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:1400,height:1000}});const p=await ctx.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 // ---- group order and membership
 const G=await p.evaluate(()=>[...document.querySelectorAll('nav.nav .ic-grp')].map(w=>w.dataset.grp+':'+[...w.querySelectorAll('button[data-tab]')].map(b=>b.dataset.tab).join(',')));
 ok(G.map(x=>x.split(':')[0]).join()==='home,sales,stock,prod,lab,fin,set','groups follow the working day: home → sales → inventory & purchasing → production → lab → finance → settings');
 ok(G.find(x=>x.startsWith('sales:')).split(':')[1].startsWith('invoice,quotes,sales'),'sales group starts with the invoice, then quotations, then the sales log');
 ok(G.find(x=>x.startsWith('sales:')).includes('prodprice')&&!G.find(x=>x.startsWith('prod:')).includes('prodprice'),'«المنتجات والأسعار» now lives with sales (where prices are used)');
 ok(G.find(x=>x.startsWith('stock:')).split(':')[1].startsWith('stock,materials,buy'),'inventory group: stock first, then materials and purchasing');
 const all=await p.evaluate(()=>[...document.querySelectorAll('nav.nav button[data-tab]')].length);
 ok(all>=34&&await p.evaluate(()=>[...document.querySelectorAll('nav.nav button[data-tab]')].every(b=>b.closest('.ic-grp'))),'no screen removed ('+all+' tabs) and every tab is inside a group');
 // ---- recents
 await p.evaluate(()=>{showTab('invoice');showTab('quotes');showTab('buy');showTab('invoice');showTab('dashboard')});
 const R=await p.evaluate(()=>({list:icNavRecent(),chips:[...document.querySelectorAll('#icNavRecent [data-rt]')].map(c=>c.dataset.rt),stored:JSON.parse(localStorage.getItem('ic_nav_recent_v14'))}));
 ok(R.list.join()==='invoice,buy,quotes'&&R.chips.join()==='invoice,buy,quotes','recent chips: most recent first, no repeats, never the dashboard (invoice, buy, quotes)');
 ok(R.stored[0]==='invoice','the list is remembered on the device');
 await p.click('#icNavRecent [data-rt="quotes"]');
 ok(await p.evaluate(()=>!document.getElementById('quotes').classList.contains('hidden')),'clicking a chip opens that screen');
 await p.evaluate(()=>{['materials','formulas','stock','labels','settings','buy'].forEach(t=>showTab(t))});
 ok(await p.evaluate(()=>icNavRecent().length)===5,'at most 5 chips');
 // ---- fold
 await p.evaluate(()=>{showTab('invoice');document.querySelectorAll('nav.nav .ic-grp-h').forEach(h=>{if(!h.parentNode.classList.contains('open'))h.click()})});
 const O1=await p.evaluate(()=>document.querySelectorAll('nav.nav .ic-grp.open').length);
 await p.click('#icNavFold');
 const O2=await p.evaluate(()=>({n:document.querySelectorAll('nav.nav .ic-grp.open').length,g:[...document.querySelectorAll('nav.nav .ic-grp.open')].map(w=>w.dataset.grp).join()}));
 ok(O1>=5&&O2.n===1&&O2.g==='sales','«طيّ المجموعات» keeps only the group of the current screen open ('+O1+' → 1)');
 // ---- employee: only allowed tabs
 const EM=await p.evaluate(()=>{localStorage.setItem('ic_nav_recent_v14',JSON.stringify(['formulas','invoice','buy','quotes']));window.__icSyncCfg=()=>({ws:'w',role:'employee'});return icNavRecent()});
 ok(EM.join()==='invoice,quotes','employee: recent chips never include screens he cannot open (formulas, purchasing)');
 // ---- phone
 await p.setViewportSize({width:380,height:800});await p.waitForTimeout(150);
 const SW=async()=>p.evaluate(()=>document.documentElement.scrollWidth);
 await p.evaluate(()=>showTab('dashboard'));const withChips=await SW();
 await p.evaluate(()=>{document.getElementById('icNavRecent').style.display='none'});const without=await SW();
 ok(withChips===without&&withChips<=381,'the recent-tabs bar adds no horizontal scrolling on a 380 px phone ('+withChips+' vs '+without+')');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`nav: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
