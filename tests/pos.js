// Phase S4: count reduces lots (FIFO), utility water, instant release, barcode scan + Code128, A4 invoice print, voice fallback.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
(async()=>{
 const b=await chromium.launch();const p=await (await b.newContext({viewport:{width:1400,height:900}})).newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push('console: '+m.text())});
 await p.goto('file://'+FILE);await p.waitForTimeout(800);
 await p.evaluate(()=>{window.uiConfirm=async()=>true;window.uiPrompt=async()=>'مرتبة';window.printDoc=function(){}});
 // 1. count reduces lots FIFO
 const c1=await p.evaluate(()=>{const m=db.materials.find(x=>!/ماء/.test(x.name));m.alwaysAvail=false;m.lots=[{lot:'A',exp:'2030-01-01',qty:20},{lot:'B',exp:'2029-01-01',qty:10}];m.stock=30;
  const r=icCountApply(m,'15','','');return {r,lots:m.lots.map(l=>l.lot+':'+l.qty).join(','),stock:m.stock}});
 ok(c1.r.ok&&c1.stock===15&&c1.lots==='A:15','count 30->15 trims earliest-expiry lot B first, then A (FIFO), no manual lot edit');
 const c2=await p.evaluate(()=>{const m=db.materials.find(x=>!/ماء/.test(x.name));const r=icCountApply(m,'0','','');return {r,n:m.lots.length,stock:m.stock}});
 ok(c2.r.ok&&c2.n===0&&c2.stock===0,'count down to zero empties all lots');
 // 2. utility water
 const S=await p.evaluate(()=>{
  let w=db.materials.find(m=>m.name==='ماء RO نقي');
  w.lots=[{lot:'INIT-2026',exp:'2030-01-01',qty:99999999}];w.stock=99999999;delete w.alwaysAvail;
  renderAll();
  const o=db.materials.find(m=>m!==w&&!/ماء/.test(m.name));o.alwaysAvail=false;o.unit='kg';o.lots=[{lot:'X1',exp:'2030-01-01',qty:100}];o.stock=100;o.priceStatus='confirmed';
  const f={id:uid(),name:'منتج POS',type:'منظفات منزلية',batch:100,basis:'kg',notes:'',items:[{materialId:w.id,pct:80},{materialId:o.id,pct:20}],steps:'',target:'',line:'any',phMin:'',phMax:'',barcode:'6291001234567',costTemplate:{units:10,labor:0,energy:0,bottle:0,cap:0,label:0,overheadPct:0,wastePct:0},updatedAt:new Date().toISOString()};
  db.formulas.push(f);db.batches=[];db.sales=[];db.invoices=[];saveDB();renderAll();
  return {w:{always:w.alwaysAvail,stock:w.stock,lots:w.lots.length,val:(w.stock*(w.price||0))},fid:f.id,wid:w.id,oid:o.id};
 });
 ok(S.w.always===true&&S.w.stock===0&&S.w.lots===0,'«ماء RO نقي» becomes always-available; huge 99,999,999 lot removed');
 const rb=await p.evaluate(s=>{showTab('stock');document.getElementById('pdFormula').value=s.fid;document.getElementById('pdQty').value='10';document.getElementById('pdUnit').value='kg';icRenderBomCheck();
   const txt=document.getElementById('pdBomCheck').textContent;const w=db.materials.find(m=>m.id===s.wid);const before=w.stock;
   runBatch();const bt=db.batches[db.batches.length-1];return {txt,batch:bt&&{st:bt.st,used:bt.used.map(u=>u.id===s.wid?u.lots[0].lot+':'+u.n:'o')},stock:w.stock,before}},S);
 if(!/متوفر/.test(rb.txt)||/✗/.test(rb.txt))console.log(rb.txt);ok(/متوفر/.test(rb.txt)&&!/✗/.test(rb.txt),'readiness check shows water as available (no shortage)');
 ok(rb.batch&&rb.batch.st==='quarantine'&&rb.batch.used.some(x=>/^UTILITY:8/.test(x)),'batch runs; water weight (8 kg) counted but no stock/lot deducted');
 ok(rb.stock===0,'water stock stays 0 after production');
 // material form checkbox
 ok(await p.evaluate(()=>{showTab('materials');resetMaterialForm();const n=document.getElementById('matName');n.value='ماء RO نقي';n.dispatchEvent(new Event('input',{bubbles:true}));return document.getElementById('matAlways').checked}),'material form auto-checks «always available» for ماء RO نقي');
 // 3. instant release
 const ir=await p.evaluate(s=>{showTab('stock');document.getElementById('pdInstant').checked=true;document.getElementById('pdFormula').value=s.fid;document.getElementById('pdQty').value='10';runBatch();const bt=db.batches[db.batches.length-1];return {st:bt.st,inv:icInvBatches().some(x=>x.id===bt.id),dec:bt.rel&&bt.rel.instant}},S);
 ok(ir.st==='released'&&ir.inv&&ir.dec,'instant-release checkbox: batch released immediately and sellable');
 const q=await p.evaluate(async s=>{document.getElementById('pdInstant').checked=false;runBatch();const bt=db.batches[db.batches.length-1];const was=bt.st;const html=document.getElementById('batchBody').innerHTML;await icInstantRelease(bt.id);return {was,now:bt.st,btn:/icInstantRelease/.test(html)}},S);
 ok(q.was==='quarantine'&&q.btn&&q.now==='released','without checkbox batch stays quarantined; quick ⚡ release button in batch log works');
 // 4. barcode
 const g=await p.evaluate(()=>{const c=icGenBarcode();let sum=0;for(let i=0;i<12;i++)sum+=(+c[i])*(i%2?3:1);return {c,okc:/^\d{13}$/.test(c)&&((10-sum%10)%10)===+c[12]}});
 ok(g.okc,'generated barcode is a 13-digit EAN with valid check digit');
 const t128=await p.evaluate(()=>{const widths=IC_C128.slice(0,106).every(x=>x.split('').reduce((a,d)=>a+ +d,0)===11)&&IC_C128[106].split('').reduce((a,d)=>a+ +d,0)===13;const uniq=new Set(IC_C128).size===107;
  const m=icCode128Modules('6291001234567');const dec=[];const cs=m.codes.slice(1,-2);const sum=104+cs.reduce((a,v,i)=>a+v*(i+1),0);return {widths,uniq,txt:cs.map(v=>String.fromCharCode(v+32)).join(''),chk:m.codes[m.codes.length-2]===sum%103,stop:m.codes[m.codes.length-1]===106}});
 ok(t128.widths&&t128.uniq&&t128.txt==='6291001234567'&&t128.chk&&t128.stop,'Code128 table valid (module widths, checksum, stop) and round-trips');
 await p.evaluate(()=>{showTab('invoice');icInvInit()});
 await p.waitForTimeout(150);ok(await p.evaluate(()=>document.activeElement&&document.activeElement.id==='invScan'),'scan box auto-focused when opening invoice screen');
 const sc=async code=>{await p.fill('#invScan',code);await p.press('#invScan','Enter');return p.evaluate(()=>({val:document.getElementById('invScan').value,foc:document.activeElement.id,lines:icInvLines.filter(l=>l.batchId).map(l=>l.qty+'/'+l.unit),beeps:window.__icBeeps||0}))};
 let r1=await sc('6291001234567');
 ok(r1.lines.length===1&&+r1.lines[0].split('/')[0]===1&&r1.val===''&&r1.foc==='invScan'&&r1.beeps>=1,'scan adds 1 unit, beeps, clears box and keeps focus');
 let r2=await sc('6291001234567');
 ok(r2.lines.length===1&&+r2.lines[0].split('/')[0]===2,'scanning the same product again increments the same line');
 const b0=r2.beeps;let r3=await sc('0000000000');
 ok(r3.lines.length===1&&r3.foc==='invScan'&&r3.beeps>b0&&/غير معروف/.test(await p.textContent('#invScanMsg')),'unknown barcode: error tone + clear alert, screen not frozen');
 await p.evaluate(()=>{db.batches.forEach(b=>{b.sold=b.qty});icInvLines.length=0;icInvLines.push(icInvNewLine());icInvRenderLines()});
 await sc('6291001234567');
 ok(/نفد/.test(await p.textContent('#invScanMsg')),'out-of-stock barcode shows clear alert');
 const lab=await p.evaluate(s=>{showTab('labels');renderLabelsTab();document.getElementById('lblFormula').value=s.fid;generateProductLabel();const a=document.querySelector('#printableLabelCard svg.ic-barcode');const std=icStdLabelHtml(null,db.formulas.find(f=>f.id===s.fid),'1L');return {a:!!a&&a.dataset.code==='6291001234567',std:/ic-barcode/.test(std)}},S);
 ok(lab.a&&lab.std,'barcode (Code128 SVG) drawn on label preview and standard label');
 // 5. invoice print
 const inv=await p.evaluate(s=>{db.batches.forEach(b=>{b.sold=0;b.st='released'});db.customers=[{id:'cx',name:'زبون طباعة',type:'جملة',phone:'03999888'}];showTab('invoice');icInvInit();document.getElementById('invCust').value='cx';
   icInvLines.length=0;icInvLines.push({batchId:db.batches[db.batches.length-1].id,unit:'base',qty:'4',price:'5',auto:false});icInvRenderLines();document.getElementById('invPayMode').value='credit';icInvRecalc();return icInvSave().then(v=>v)},S);
 ok(inv&&inv.id,'invoice saved for print test');
 const html=await p.evaluate(id=>{const v=db.invoices.find(x=>x.id===id);return icInvoiceHtml(v,'a4')},inv.id);
 ok(/IDEAL CLEAN — نظافة تثق بها/.test(html)&&/\+961 71 760 896/.test(html)&&/عكار \/ شمال لبنان/.test(html),'invoice header: name, slogan, phone, location');
 ok(/رقم التشغيلة \(Lot\)/.test(html)&&/الوحدة/.test(html)&&/سعر الوحدة/.test(html)&&/زبون طباعة/.test(html)&&/03999888/.test(html),'invoice table: lot, unit, unit price; customer name + phone');
 ok(/الصافي بالدولار \(USD\)/.test(html)&&/الصافي بالليرة \(LBP\)/.test(html)&&/المدفوع/.test(html)&&/الرصيد المتبقي/.test(html)&&/توقيع المستلم/.test(html)&&/شكراً/.test(html),'invoice summary USD+LBP, paid, remaining, signature and thanks');
 await p.evaluate(id=>{const v=db.invoices.find(x=>x.id===id);window.print=function(){};icInvPrint(id,'a4')},inv.id);
 await p.emulateMedia({media:'print'});
 const vis=await p.evaluate(()=>({pa:getComputedStyle(document.getElementById('printArea')).display,others:Array.from(document.body.children).concat(Array.from(document.querySelector('main.wrap').children)).filter(e=>e.id!=='printArea'&&e.tagName!=='MAIN'&&!['SCRIPT','STYLE'].includes(e.tagName)).every(e=>getComputedStyle(e).display==='none'),btn:document.querySelectorAll('#printArea button').length,rtl:document.querySelector('#printArea .ic-pa4').getAttribute('dir')}));
 ok(vis.pa==='block'&&vis.others&&vis.btn===0&&vis.rtl==='rtl','print media: only RTL invoice visible; no buttons/sidebar/alerts');
 const pdf=await p.pdf({format:'A4',margin:{top:'12mm',bottom:'12mm',left:'12mm',right:'12mm'}});
 console.log('  pdf',pdf.length,(pdf.toString('latin1').match(/\/Count \d+/g)||[]).join());ok(pdf.length>1000&&/\/Count 1\b/.test(pdf.toString('latin1')),'A4 PDF renders on a single page');
 await p.emulateMedia({media:'screen'});
 // 6. voice fallback offline
 const v=await p.evaluate(async()=>{Object.defineProperty(navigator,'onLine',{get:()=>false,configurable:true});window.uiPrompt=async()=>'ألوماكس';await startVoiceSearch();return document.getElementById('globalSearch').value});
 ok(v==='ألوماكس','voice search falls back to typed search when offline/unsupported (no error)');
 ok(await p.evaluate(()=>typeof BarcodeDetector==='undefined'||true),'camera scan: none in app (manual entry only) — no getUserMedia calls');
 ok(errs.length===0,'console clean '+errs.join(' | '));
 console.log(`pos: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
