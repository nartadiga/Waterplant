// v1.0.3: customer copy carries NO owner name/phone/address in invoices, labels, SDS, texts or defaults; owner copy unchanged.
const {chromium}=require('playwright');const path=require('path');const fs=require('fs');const os=require('os');
const ROOT=path.join(__dirname,'..');const {buildClient}=require(path.join(ROOT,'scripts','build-client.js'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const BAD=/Ideal Clean|IDEAL CLEAN|760\s*896|96171760896|نظافة تثق|عكار(?!ة)/i;
(async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'icb-'));const cf=path.join(tmp,'client.html');
 const built=buildClient('all');fs.writeFileSync(cf,built.html);
 const b=await chromium.launch();
 const open=async(file)=>{const ctx=await b.newContext({viewport:{width:1400,height:900}});const p=await ctx.newPage();p.__errs=[];p.on('pageerror',e=>p.__errs.push(e.message));await p.goto('file://'+file);await p.waitForTimeout(1200);
  await p.evaluate(()=>{window.__pd=[];window.print=function(){window.__pd.push(document.getElementById('printArea').innerHTML)};window.uiConfirm=async()=>true});return p};
 const inv=()=>({id:'i1',no:'INV-1',date:'2026-12-06',cid:'cx',cn:'زبون',rate:90000,gross:20,netUSD:20,paidUSD:5,remainingUSD:15,discountUSD:0,shipUSD:0,lines:[{name:'منتج',lot:'LOT-1',qty:4,unit:'base',basis:'kg',priceUSD:5,lineGross:20}]});
 // ---------- customer copy, no company set
 const p=await open(cf);
 const R=await p.evaluate(inv=>{showTab('settings');
  const f=db.formulas.find(x=>!x.referenceOnly);
  db.customers=[{id:'cx',name:'زبون',type:'جملة',phone:'03123456'}];
  const a4=icInvoiceHtml(inv,'a4'),r80=icInvoiceHtml(inv,'80');
  showTab('labels');renderLabelsTab();document.getElementById('lblFormula').value=f.id;generateProductLabel();
  const label=document.getElementById('labelPreviewArea').outerHTML;
  const std=icStdLabelHtml(null,f,'1L'),sds=icSdsHtml(null,f);
  generateAutoSDS();
  const wa=icWaStatementText('cx'),claim=icClaimText('customer','cx');
  const names=db.formulas.map(x=>x.name).join('|'),sup=db.materials.map(m=>m.supplier).join('|');
  return {a4,r80,label,std,sds,sdsPrint:window.__pd.join('\n'),wa,claim,names,sup,mats:db.materials.length,co:JSON.stringify(db.settings.company||null),
    ph:['icCoName','icCoPhone','icCoAddr'].map(i=>document.getElementById(i).placeholder),vals:['icCoName','icCoPhone','icCoAddr'].map(i=>document.getElementById(i).value)}},inv());
 ok(!BAD.test(R.a4)&&!BAD.test(R.r80),'customer invoice (A4 + 80mm): no owner name, slogan, phone or area');
 ok(!BAD.test(R.label),'customer label preview: no owner name/phone/QR of owner');
 ok(!BAD.test(R.std)&&!BAD.test(R.sds)&&!BAD.test(R.sdsPrint),'standard label, SDS summary and printed SDS: clean');
 ok(!BAD.test(R.wa)&&!BAD.test(R.claim),'WhatsApp statement/claim texts: clean');
 ok(!BAD.test(R.names)&&!BAD.test(R.sup),'seed formula names and default supplier label: clean');
 ok(R.mats>=300,'default raw-material list kept ('+R.mats+' materials)');
 ok(R.co==='null'&&R.vals.every(v=>v==='')&&/أدخل اسم معملك من الإعدادات/.test(R.ph[0]),'company fields empty by default with placeholder «'+R.ph[0]+'»');
 ok(!/\+961 71 760 896|عكار \/ شمال لبنان|نظافة تثق بها\s*<|IDEAL CLEAN — نظافة/.test(built.html),'customer file has no literal owner phone/slogan/address strings');
 // ---------- customer sets own identity
 const S=await p.evaluate(inv=>{document.getElementById('icCoName').value='معمل النور';document.getElementById('icCoPhone').value='+963 933 111 222';document.getElementById('icCoAddr').value='حلب - الحمدانية';icCompanySave();
  const f=db.formulas.find(x=>!x.referenceOnly);const a4=icInvoiceHtml(inv,'a4');showTab('labels');renderLabelsTab();document.getElementById('lblFormula').value=f.id;generateProductLabel();
  return {a4,label:document.getElementById('labelPreviewArea').innerText+document.getElementById('labelPreviewArea').innerHTML,std:icStdLabelHtml(null,f,'1L'),wa:icWaStatementText('cx')}},inv());
 ok(/معمل النور/.test(S.a4)&&/\+963 933 111 222/.test(S.a4)&&/الحمدانية/.test(S.a4)&&!BAD.test(S.a4),'invoice shows the customer\'s own name, phone and address only');
 ok(/معمل النور/.test(S.label)&&/963933111222/.test(S.label)&&!BAD.test(S.label),'label shows customer name + their own WhatsApp QR number');
 ok(/معمل النور/.test(S.std)&&/\+963/.test(S.std)&&!BAD.test(S.std)&&/معمل النور/.test(S.wa)&&!BAD.test(S.wa),'standard label and statement text use customer identity');
 ok(p.__errs.length===0,'customer copy: no page errors '+p.__errs.join('|'));
 // lock screen still offers the activation request to the vendor
 ok(await p.evaluate(()=>document.getElementById('v20LicenseLockOverlay')&&/wa\.me\/96171760896/.test(document.getElementById('v20LicenseLockOverlay').innerHTML)),'activation screen keeps the vendor contact (needed to request a code)');
 // ---------- owner copy unchanged
 const o=await open(path.join(ROOT,'IdealClean.html'));
 const O=await o.evaluate(inv=>({a4:icInvoiceHtml(inv,'a4'),co:db.settings.company||null,std:icStdLabelHtml(null,db.formulas.find(x=>!x.referenceOnly),'1L'),wa:icWaStatementText?1:0}),inv());
 ok(/Ideal Clean/.test(O.a4)&&/IDEAL CLEAN — نظافة تثق بها/.test(O.a4)&&/\+961 71 760 896/.test(O.a4)&&/عكار \/ شمال لبنان/.test(O.a4)&&O.co===null,'owner copy invoice header unchanged (name, slogan, phone, area)');
 ok(/\+961 71 760 896/.test(O.std)&&/Made in Lebanon/.test(O.std),'owner copy standard label unchanged');
 ok(o.__errs.length===0,'owner copy: no page errors');
 console.log(`brand: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
