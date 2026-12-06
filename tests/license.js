// Licence regression: owner copy opens freely; a client copy built by the vendor tool is locked until a valid
// signed key for THIS device is entered; forged / edited / other-device keys and storage tampering are rejected.
// Needs private/IdealClean-license-private-key.json (kept out of git); skipped if it is absent.
const {chromium}=require('playwright');const fs=require('fs');const path=require('path');const os=require('os');
const ROOT=path.join(__dirname,'..'),MASTER=path.join(ROOT,'IdealClean.html'),VENDOR=path.join(ROOT,'IdealClean-Vendor-Tool.html'),KEY=path.join(ROOT,'private','IdealClean-license-private-key.json');
if(!fs.existsSync(KEY)){console.log('SKIP  private key not present (expected on a fresh clone)');process.exit(0)}
let fail=0;const chk=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fail++};
(async()=>{
 const b=await chromium.launch();const ctx=await b.newContext({acceptDownloads:true});const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'iclic-'));
 let p=await ctx.newPage();await p.goto('file://'+MASTER);await p.waitForTimeout(1200);
 chk(!(await p.$('#v20LicenseLockOverlay')),'owner copy opens without a key');
 chk(await p.evaluate(()=>typeof generateClientActivationKey==='undefined'&&typeof verifyVendorMasterPin==='undefined'),'no key generator or owner PIN inside the program');
 await p.close();
 p=await ctx.newPage();await p.goto('file://'+VENDOR);await p.setInputFiles('#keyFile',KEY);await p.waitForTimeout(300);
 const dl=p.waitForEvent('download');await p.setInputFiles('#masterFile',MASTER);const d=await dl;const client=path.join(tmp,'client.html');await d.saveAs(client);
 const gen=async dev=>{await p.fill('#devId',dev);await p.click('#gen');await p.waitForTimeout(200);return (await p.textContent('#genOut .key')).trim()};
 const DEV='IC-ABCD-1234',kDev=await gen(DEV),kAll=await gen('ALL-DEVICES'),kOther=await gen('IC-FFFF-9999');await p.close();
 const fresh=async()=>{const c=await b.newContext();await c.addInitScript(x=>{if(!localStorage.getItem('ic_v20_device_id'))localStorage.setItem('ic_v20_device_id',x)},DEV);const pg=await c.newPage();await pg.goto('file://'+client);await pg.waitForTimeout(1300);return [c,pg]};
 let [c,pg]=await fresh();
 chk(!!(await pg.$('#v20LicenseLockOverlay'))&&await pg.$eval('main.wrap',m=>m.hasAttribute('inert')),'client copy is locked and the app is inert');
 const tryKey=async k=>{await pg.fill('#clientUnlockKeyInput',k);await pg.click('#v20LicenseLockOverlay button.primary');await pg.waitForTimeout(400);if(await pg.$('#icModalOk'))await pg.click('#icModalOk').catch(()=>{});await pg.waitForTimeout(100);return !(await pg.$('#v20LicenseLockOverlay'))};
 chk(!(await tryKey('IC20-20361201-MLLY-1W34')),'old forged IC20 key rejected');
 chk(!(await tryKey(kOther)),'key for another device rejected');
 chk(!(await tryKey(kDev.slice(0,-3)+(kDev.endsWith('A')?'BBB':'AAA'))),'tampered signature rejected');
 chk(!(await tryKey(kDev.replace(/^IC21-\d{8}/,'IC21-20991231'))),'edited expiry date rejected');
 chk(await tryKey(kDev),'valid key for this device accepted');
 await pg.reload();await pg.waitForTimeout(1300);chk(!(await pg.$('#v20LicenseLockOverlay')),'licence survives reload');
 await pg.evaluate(()=>{db.settings.commercialLicense={enabled:false,activeKey:''};saveDB()});await pg.reload();await pg.waitForTimeout(1300);
 chk(!!(await pg.$('#v20LicenseLockOverlay')),'clearing the stored licence flag does not unlock');
 chk(await tryKey(kAll),'ALL-DEVICES key accepted');
 await pg.evaluate(()=>{db.settings.licLastSeen='2100-01-01';saveDB()});await pg.reload();await pg.waitForTimeout(1300);
 chk(!!(await pg.$('#v20LicenseLockOverlay')),'clock rollback does not extend an expired licence');
 await c.close();await b.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
