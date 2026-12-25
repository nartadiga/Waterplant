// v1.4.0 phase 3: quote improvements — free line, sections with subtotals, owner-only editable margin, conversion with free lines.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1400,height:1000}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 await p.evaluate(()=>{window.uiConfirm=async()=>true;window.print=function(){window.__printed=document.getElementById('printArea').innerHTML};window.open=function(u){window.__wa=u};
  const f=db.formulas.find(x=>!x.referenceOnly);f.name='منظف عروض';f.basis='L';f.pricing={base:{retail:10,wholesale:8,distribution:6,lowest:5}};
  db.batches=[{id:'B1',fid:f.id,lot:'Q-1',name:f.name,basis:'L',qty:100,sold:0,custody:0,st:'released',date:'2026-12-01',cost:200,steps:[]}];   // $2 per liter
  db.customers=[{id:'c1',name:'محل',type:'تجزئة',phone:'71 123 456'}];db.sales=[];db.invoices=[];db.quotes=[];saveDB();renderAll();showTab('quotes')});
 await p.waitForTimeout(250);
 const add=async(q,pr)=>{await p.fill('#qtProd','منظف عروض');await p.dispatchEvent('#qtProd','input');await p.fill('#qtQty',String(q));await p.fill('#qtPrice',String(pr));await p.click('#qtAdd')};
 // ---- sections + lines + a free line
 await p.selectOption('#qtCust','c1');
 await p.fill('#qtSecName','منظفات الأرضيات');await p.click('#qtAddSec');
 await add(10,5);
 await p.fill('#qtSecName','خدمات');await p.click('#qtAddSec');
 await p.fill('#qtFreeName','أجور نقل');await p.fill('#qtFreeQty','1');await p.fill('#qtFreePrice','12');await p.click('#qtAddFree');
 const L=await p.evaluate(()=>icQuotesUI.state().lines.map(l=>l.kind+':'+l.name));
 ok(L.join('|')==='section:منظفات الأرضيات|product:منظف عروض|section:خدمات|free:أجور نقل','lines in order: section, product, section, free line');
 const R=await p.evaluate(()=>({rows:document.querySelectorAll('#qtLines tr').length,sub:[...document.querySelectorAll('#qtLines .ic-qt-sub')].map(t=>t.innerText.replace(/\s+/g,' ')),tot:document.getElementById('qtTotals').innerText}));
 ok(R.sub.length===2&&/50/.test(R.sub[0])&&/12/.test(R.sub[1]),'each section shows its own subtotal ($50 and $12)');
 ok(/62/.test(R.tot),'the quote total adds products and the free line ($62)');
 // ---- owner-only margin
 const M=await p.evaluate(()=>{const i=document.querySelector('#qtLines [data-mg]');return {has:!!i,v:i&&i.value,hdr:document.querySelector('#qtLines').closest('table').tHead.innerText.includes('هامش'),profit:/ربح العرض/.test(document.getElementById('qtTotals').innerText)}});
 ok(M.has&&M.hdr&&M.profit&&Number(M.v)===60,'owner: the margin column shows 60% (price $5, cost $2) and the expected profit line appears');
 await p.fill('#qtLines [data-mg]','50');await p.dispatchEvent('#qtLines [data-mg]','change');
 ok(await p.evaluate(()=>{const l=icQuotesUI.state().lines.find(x=>x.kind==='product');return near2(l.price,4)&&/54/.test(document.getElementById('qtTotals').innerText);function near2(a,b){return Math.abs(a-b)<1e-9}}),'editing the margin to 50% sets the price to $4 (cost ÷ (1 − margin)) and updates the totals');
 // ---- the saved quote keeps no cost / margin
 await p.fill('#qtDisc','10');await p.selectOption('#qtDiscType','pct');
 const Q=await p.evaluate(()=>{const q=icQuotesUI.save();return {no:q&&q.no,net:q&&q.netUSD,gross:q&&q.gross,json:JSON.stringify(q)}});
 ok(Q.no&&near(Q.gross,52)&&near(Q.net,46.8),'saved: gross $52 (40 + 12), 10% discount, net $46.80');
 ok(!/cost|margin|profit|هامش/i.test(Q.json),'the saved quote carries no cost or margin field (an employee receives it on sync)');
 // ---- print + WhatsApp show sections and subtotals
 const PR=await p.evaluate(()=>{const q=db.quotes[0];icQuotePrint(q.id);return {html:window.__printed,wa:icQuoteWaText(q)}});
 ok(/منظفات الأرضيات/.test(PR.html)&&/خدمات/.test(PR.html)&&/أجور نقل/.test(PR.html)&&/مجموع/.test(PR.html),'print: section headings, the free line and subtotals');
 ok(/\*منظفات الأرضيات\*/.test(PR.wa)&&/أجور نقل/.test(PR.wa)&&/مجموع خدمات/.test(PR.wa),'WhatsApp text: sections, free line and subtotals');
 // ---- no stock / sales effect, sections-only quote refused
 const NS=await p.evaluate(()=>({sold:db.batches[0].sold,sales:db.sales.length,rev:icPlData().revenue}));
 ok(NS.sold===0&&NS.sales===0&&NS.rev===0,'saving the quote moves no stock and no sales');
 await p.evaluate(()=>icQuotesUI.reset&&icQuotesUI.reset());
 const SO=await p.evaluate(()=>{const n=db.quotes.length;const w=document.getElementById('qtSecName');w.value='فقط قسم';document.getElementById('qtAddSec').click();const r=icQuotesUI.save();return {r:r,n:db.quotes.length-n}});
 ok(SO.r===null&&SO.n===0,'a quote with only a section heading cannot be saved');
 // ---- convert: free line -> charges, % discount -> the same $ amount, net identical
 const CV=await p.evaluate(async()=>{const q=db.quotes[0];showTab('invoice');const r=icQuoteToInvoice(q.id);document.getElementById('invCust').value='c1';icInvRecalc();
  const c=icInvCompute();const o={ship:document.getElementById('invShip').value,disc:document.getElementById('invDisc').value,dtype:document.getElementById('invDiscType').value,note:document.getElementById('invNote').value,net:c.net,lines:c.lines.length,ok:r&&r.ok};
  const inv=await icInvSave();o.saved=!!inv;o.invNet=inv&&inv.netUSD;o.sold=db.batches[0].sold;o.status=db.quotes[0].status;return o});
 ok(CV.ok&&CV.saved&&CV.lines===1&&near(CV.ship,12)&&CV.dtype==='usd'&&near(Number(CV.disc),5.2),'conversion: the product becomes the invoice line; the free line ($12) joins the charges; the 10% discount is carried as $5.20');
 ok(near(CV.invNet,46.8)&&near(CV.net,46.8),'the invoice total equals the quote total ($46.80)');
 ok(/أجور نقل/.test(CV.note)&&CV.sold===10&&CV.status==='converted','the note names the free line; 10 L left the stock only for the real product; the quote is marked converted');
 // ---- employee: no margin
 await p.evaluate(()=>{window.__icSyncCfg=()=>({ws:'w',role:'employee'});showTab('quotes');icQuotesUI.reset&&icQuotesUI.reset();document.getElementById('qtProd').value='منظف عروض';document.getElementById('qtProd').dispatchEvent(new Event('input'));document.getElementById('qtQty').value='1';document.getElementById('qtPrice').value='6';document.getElementById('qtAdd').click()});
 const EM=await p.evaluate(()=>({mg:document.querySelectorAll('#qtLines [data-mg]').length,hdr:document.querySelector('#qtLines').closest('table').tHead.innerText.includes('هامش'),profit:/ربح العرض/.test(document.getElementById('qtTotals').innerText),free:!!document.getElementById('qtAddFree')}));
 ok(EM.mg===0&&!EM.hdr&&!EM.profit&&EM.free,'employee: no margin column, no profit line (free lines and sections still available)');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`quotes2: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
