// Customer build: starts locked (license required), clean, identical to what the Vendor Tool produces; vendor bundle has no key.
const {chromium}=require('playwright');const path=require('path');const fs=require('fs');const os=require('os');
const ROOT=path.join(__dirname,'..');
const {buildClient}=require(path.join(ROOT,'scripts','build-client.js'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
(async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'icc-'));
 const none=buildClient('none'),all=buildClient('all');
 ok(none.kept===2&&none.removed===none.total-2,'client build (pack none): 2 demo formulas, the rest physically removed ('+none.removed+' removed)');
 ok(all.removed===0&&all.kept===all.total,'client build (pack all): every formula kept');
 ok(/const IC_REQUIRE_LICENSE = true;/.test(none.html)&&!/const IC_REQUIRE_LICENSE = false;/.test(none.html),'client build has license lock ON');
 ok(!/"kty"\s*:\s*"EC"[^}]*"d"\s*:/.test(none.html),'no private key material in client build');
 const f=path.join(tmp,'client.html');fs.writeFileSync(f,none.html);
 const b=await chromium.launch();const ctx=await b.newContext({acceptDownloads:true,viewport:{width:1400,height:900}});const p=await ctx.newPage();
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+f);await p.waitForTimeout(1500);
 const s=await p.evaluate(()=>({lock:!!document.getElementById('v20LicenseLockOverlay'),cust:db.customers.length,sales:db.sales.length,batches:db.batches.length,inv:(db.invoices||[]).length,sup:db.suppliers.length,forms:db.formulas.length,badge:(document.getElementById('icLicBadge')||{}).textContent||'',cov:(()=>{const o=document.getElementById('v20LicenseLockOverlay');if(!o)return false;const r=o.getBoundingClientRect();return r.width>=innerWidth-2&&r.height>=innerHeight-2&&getComputedStyle(o).position==='fixed'})(),dev:localStorage.getItem('ic_v20_device_id')}));
 ok(s.lock&&s.cov,'customer copy starts LOCKED with a full-screen activation screen');
 ok(/^IC-[0-9A-F]{4}-\d{4}$/.test(s.dev||''),'device ID generated for activation ('+s.dev+')');
 ok(s.cust===0&&s.sales===0&&s.batches===0&&s.inv===0&&s.sup===0,'fresh data: no customers, sales, batches, invoices or suppliers');
 ok(s.forms<=3,'only demo formulas present in client data ('+s.forms+')');
 await p.evaluate(()=>{document.getElementById('clientUnlockKeyInput')&&(document.getElementById('clientUnlockKeyInput').value='IC21-20991231-AAAA-BBBB');return submitClientActivationKey()});
 await p.waitForTimeout(300);
 ok(await p.evaluate(()=>!!document.getElementById('v20LicenseLockOverlay')),'a fake activation code does not unlock');
 // vendor tool produces the identical customer file
 const v=await ctx.newPage();await v.goto('file://'+path.join(ROOT,'IdealClean-Vendor-Tool.html'));
 await v.check('input[name="fpack"][value="none"]').catch(()=>{});
 const [dl]=await Promise.all([v.waitForEvent('download'),v.setInputFiles('#masterFile',path.join(ROOT,'IdealClean.html'))]);
 const out=fs.readFileSync(await dl.path(),'utf8');
 ok(out===none.html,'CI customer build is byte-identical to the Vendor Tool output (pack none)');
 // vendor bundle safe
 ok(!/"d"\s*:\s*"[A-Za-z0-9_-]{30,}"/.test(fs.readFileSync(path.join(ROOT,'IdealClean-Vendor-Tool.html'),'utf8')),'vendor tool contains no private key');
 const pk=JSON.parse(fs.readFileSync(path.join(ROOT,'capacitor.config.json'),'utf8'));ok(pk.appId==='com.idealclean.app','main app id com.idealclean.app (vendor id is set only inside its CI job)');
 // v1.1.0: roles + sync ship in the customer copy, but with no Supabase project, key or owner account baked in
 ok(/id="icV110js"/.test(none.html)&&!/[a-z0-9]{12,}\.supabase\.co|eyJhbGci|service_role/i.test(none.html),'customer copy contains the sync/roles module but no Supabase URL, key or token');
 const v11=await p.evaluate(()=>({role:typeof icCurrentRole==='function'&&icCurrentRole(),sync:typeof icSyncState==='function'&&icSyncState().active,cfg:localStorage.getItem('ic_sync_cfg')}));
 ok(v11.role==='owner'&&v11.sync===false&&v11.cfg===null,'customer copy starts with sync off and no user system (opt-in from settings)');
 ok(errs.length===0,'no page errors '+errs.join('|'));
 console.log(`client: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
