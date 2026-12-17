// v1.2.0 items 5 + 4: optional euro (top bar, settings, invoices, vouchers) and owner draws kept out of the profit.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const near=(a,b,e=1e-6)=>Math.abs(a-b)<=e;
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1400,height:900}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(900);
 const vis=sel=>p.evaluate(s=>{const e=document.querySelector(s);if(!e)return false;const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).display!=='none'},sel);
 // ---- euro off by default
 ok(!(await vis('#fxEurWrap'))&&await p.evaluate(()=>!icEuroOn()),'euro is off by default: no € field in the top bar');
 ok(await p.evaluate(()=>icPayCurrencies().map(o=>o[0]).join())==='USD,LBP','payment currencies without the euro: USD, LBP only');
 ok(await p.evaluate(()=>!/€/.test(icDual(100))),'amounts show «$ · L.L» only while the euro is off');
 // ---- enabling needs a rate
 await p.evaluate(()=>icEuro.setEnabled(true));
 ok(await p.evaluate(()=>!db.settings.euro.enabled)&&await p.evaluate(()=>/سعر اليورو/.test(document.getElementById('message').textContent)),'euro cannot be enabled before a rate is entered');
 for(const bad of ['0','abc','-1','10','0.01'])await p.evaluate(v=>icEuro.setRate(v),bad);
 ok(await p.evaluate(()=>!db.settings.rates.EUR),'invalid euro rates (0, text, negative, absurdly high/low) are refused');
 // ---- set rate, enable
 ok(await p.evaluate(()=>icEuro.setRate('1.08')),'euro rate saved: 1 € = 1.08 $');
 const r=await p.evaluate(()=>({eur:db.settings.rates.EUR,u:db.settings.euro.usdPerEur,d:db.settings.euro.updated,t:today(),back:rate('EUR')}));
 ok(near(r.eur,1/1.08)&&r.u===1.08&&r.d===r.t,'stored like every other currency (units per USD) + date of the update');
 await p.evaluate(()=>icEuro.setEnabled(true));await p.waitForTimeout(150);
 ok(await vis('#fxEurWrap')&&(await p.$eval('#fxEurTop',e=>e.value))==='1.08','euro enabled: «€ 1 = 1.08 $» appears in the top bar beside the lira');
 ok(await p.evaluate(()=>{const w=document.getElementById('fxEurWrap'),l=document.querySelector('header .fx-top');return l.nextElementSibling===w&&!w.classList.contains('stale')}),'it sits right next to the L.L field and is not marked stale (updated today)');
 await p.fill('#fxEurTop','1.1');await p.press('#fxEurTop','Tab');
 ok(near(await p.evaluate(()=>rate('EUR')),1/1.1,1e-9),'editing the top-bar field updates the rate');
 await p.evaluate(()=>icEuro.setRate('1.08'));
 // ---- settings panel
 await p.evaluate(()=>showTab('settings'));await p.waitForTimeout(250);
 ok(await vis('#icEuroPanel')&&await p.$eval('#icEuroOn',e=>e.checked)&&(await p.$eval('#icEuroRate',e=>e.value))==='1.08','Settings has the euro switch and rate (shows enabled, 1.08)');
 await p.click('#icEuroOn');await p.waitForTimeout(200);
 ok(await p.evaluate(()=>!icEuroOn())&&!(await vis('#fxEurWrap')),'switching it off hides the euro everywhere again');
 await p.click('#icEuroOn');await p.waitForTimeout(200);
 ok(await p.evaluate(()=>icEuroOn()),'and on again');
 // ---- display
 ok(await p.evaluate(()=>/€100(?!\d)/.test(icDual(108))&&/\$108(?!\d)/.test(icDual(108))),'«$ · L.L · €» amounts convert automatically (108 $ = 100 €)');
 ok(await p.evaluate(()=>icPayCurrencies().map(o=>o[0]).join())==='USD,LBP,EUR','payment currencies now include EUR');
 // ---- voucher in euro
 await p.evaluate(()=>{db.customers=[{id:'c1',name:'زبون يورو',type:'تجزئة'}];db.sales=[{id:'s1',date:today(),cid:'c1',cn:'زبون يورو',bid:'b0',lot:'L',name:'م',basis:'kg',qty:1,rev:216,cost:100,paid:0}];saveDB();renderAll()});
 await p.evaluate(()=>{window.__v=icQuickVoucher('custReceipt','c1')});await p.waitForTimeout(250);
 ok(await p.evaluate(()=>[...document.querySelectorAll('#icVdCur option')].map(o=>o.value).join())==='USD,LBP,EUR','receipt voucher offers USD / LBP / EUR');
 await p.selectOption('#icVdCur','EUR');await p.fill('#icVdAmount','100');
 await p.click('#icVdOk');await p.waitForTimeout(400);
 const rc=await p.evaluate(()=>{const x=(db.customerReceipts||[]).slice(-1)[0];return x&&{cur:x.cur,orig:x.amountOrig,usd:x.amountUSD,bal:icCustBalance('c1').balance}});
 ok(rc&&rc.cur==='EUR'&&rc.orig===100&&near(rc.usd,108,1e-6)&&near(rc.bal,108,1e-6),'100 € received = $108 recorded; customer balance 216 -> 108 (automatic conversion)');
 // ---- invoice paid in euro
 await p.evaluate(()=>{const f=db.formulas.find(x=>!x.referenceOnly)||db.formulas[0];f.name='منتج يورو';f.basis='kg';f.pricing={base:{retail:50,wholesale:50,distribution:50,lowest:10}};
  db.batches=[{id:'bx',fid:f.id,lot:'L-EUR',name:f.name,basis:'kg',qty:20,sold:0,st:'released',date:'2025-01-01',cost:20,steps:[]}];saveDB();renderAll();showTab('invoice');icInvInit()});
 ok(await p.evaluate(()=>[...document.querySelectorAll('#invPaidCur option')].map(o=>o.value).join())==='USD,LBP,EUR','invoice «first payment» currency offers EUR');
 await p.selectOption('#invCust','c1');
 const fid=await p.evaluate(()=>db.batches[0].fid);await p.selectOption('#invPickProd',fid);await p.fill('#invPickQty','2');await p.click('#invoice >> text=+ إضافة >> nth=0');
 await p.selectOption('#invPayMode','credit');await p.selectOption('#invPaidCur','EUR');await p.fill('#invPaid','50');await p.dispatchEvent('#invPaid','input');
 const iv=await p.evaluate(async()=>{const i=await icInvSave();return i&&{net:i.netUSD,paid:i.paidUSD!==undefined?i.paidUSD:i.paid}});
 ok(iv&&near(iv.net,100)&&near(iv.paid,54,1e-6),'invoice $100 with 50 € paid now: paid = $54, remaining $46 (euro converted automatically)');
 // ---- owner draws
 await p.evaluate(()=>{window.__pl0=icPlData();window.__ex0=(db.expensesList||[]).length});
 const d1=await p.evaluate(()=>icAddOwnerDraw({amount:'100',cur:'EUR',note:'سحب شخصي'}));
 const d2=await p.evaluate(()=>icAddOwnerDraw({amount:'8950000',cur:'LBP',note:'ليرة'}));
 const d3=await p.evaluate(()=>icAddOwnerDraw({amount:'20',cur:'USD',note:''}));
 ok(d1&&near(d1.amountUSD,108)&&d2&&near(d2.amountUSD,100)&&d3&&near(d3.amountUSD,20),'draws in EUR / LBP / USD are converted to USD (108 + 100 + 20)');
 const pl=await p.evaluate(()=>({a:window.__pl0,b:icPlData(),ex0:window.__ex0,ex1:(db.expensesList||[]).length,fe:db.factoryExpenses}));
 ok(near(pl.b.draws,228)&&near(pl.b.netCash,pl.a.netCash-228),'draws reduce the cash balance (net cash -228)');
 ok(near(pl.b.net,pl.a.net)&&near(pl.b.opex,pl.a.opex)&&near(pl.b.gross,pl.a.gross)&&pl.ex1===pl.ex0,'…but not the factory net profit, operating expenses or the expense ledger');
 await p.evaluate(()=>showTab('ownerdraws'));await p.waitForTimeout(250);
 ok(await vis('#ownerdraws #odAdd')&&await p.evaluate(()=>/228/.test(document.getElementById('ownerdraws').innerText)),'owner-draws section shows the form, totals and the cash balance');
 ok(await p.evaluate(()=>!/مسحوبات/.test(document.getElementById('plExtended')?document.getElementById('plExtended').innerText.split('المصاريف التشغيلية حسب البند')[0]:'')),'the income statement (profit part) does not list draws as an expense');
 await p.evaluate(()=>{window.uiConfirm=async()=>true});
 await p.click('#ownerdraws [data-void]');await p.waitForTimeout(300);
 const vd=await p.evaluate(()=>{const v=db.ownerDraws.find(x=>x.void);return {n:db.ownerDraws.length,v:db.ownerDraws.filter(x=>x.void).length,draws:icPlData().draws,voided:v?v.amountUSD:0}});
 ok(vd.n===3&&vd.v===1&&near(vd.draws,228-vd.voided),'voiding keeps the record (append-only, struck through) and removes it from the totals');
 ok(await p.evaluate(()=>(db.auditLog||[]).some(a=>/مسحوب مالك/.test(a.action||a.act||JSON.stringify(a)))),'draws are written to the audit log');
 ok(await p.evaluate(()=>icAddOwnerDraw({amount:'0',cur:'USD'}))===null&&await p.evaluate(()=>icAddOwnerDraw({amount:'5',cur:'GBP'}))===null,'zero amounts and currencies that are not enabled are refused');
 ok(errs.length===0,'no page errors'+(errs.length?': '+errs[0]:''));
 await b.close();console.log(`currency: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
