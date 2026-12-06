// Vendor tool formula packages: "none" must physically delete the 213 formulas from the client copy's code,
// "selected" keeps only chosen categories/formulas, "all" keeps everything. The owner file must never change.
const {chromium}=require('playwright');const fs=require('fs');const path=require('path');const os=require('os');const crypto=require('crypto');
const ROOT=path.join(__dirname,'..'),MASTER=path.join(ROOT,'IdealClean.html'),VENDOR=path.join(ROOT,'IdealClean-Vendor-Tool.html');
let fail=0;const chk=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fail++};
const sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const entries=t=>t.split('\n').filter(l=>l.startsWith('  {line:"')).map(l=>l.slice(9).split('|')[0].trim());
(async()=>{
 const owner=fs.readFileSync(MASTER,'utf8'),h0=sha(MASTER),all=entries(owner);
 chk(all.length===213,'owner copy has 213 formula entries ('+all.length+')');
 const b=await chromium.launch(),ctx=await b.newContext({acceptDownloads:true}),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'icpack-'));
 const build=async(mode,pick)=>{
  const p=await ctx.newPage();await p.goto('file://'+VENDOR);
  await p.check('input[name=fpack][value='+mode+']');
  let dl;
  if(mode==='selected'){await p.setInputFiles('#masterFile',MASTER);await p.waitForSelector('#packPicker:not(.hidden)');await pick(p);dl=p.waitForEvent('download');await p.click('#buildClient')}
  else{dl=p.waitForEvent('download');await p.setInputFiles('#masterFile',MASTER)}
  const d=await dl,f=path.join(tmp,mode+'-'+Date.now()+'.html');await d.saveAs(f);const msg=await p.textContent('#buildOut');await p.close();return {f,text:fs.readFileSync(f,'utf8'),msg};
 };
 // 1) none (default)
 const n=await build('none');const kn=entries(n.text);
 chk(kn.length===2,'none: only 2 demo formulas remain in the code ('+kn.length+')');
 const leaked=all.filter(x=>!kn.includes(x)&&n.text.includes(x));
 chk(leaked.length===0,'none: the 211 removed formulas appear nowhere in the client file (leaked: '+leaked.length+')');
 chk(n.text.includes('const IC_REQUIRE_LICENSE = true;'),'none: licence flag is on');
 chk(/const IC_LICENSE_PUBKEY = \{/.test(n.text),'none: licence public key untouched');
 {const c=await b.newContext(),pg=await c.newPage(),errs=[];pg.on('pageerror',e=>errs.push(e.message));await pg.goto('file://'+n.f);await pg.waitForTimeout(1300);
  const r=await pg.evaluate(()=>({m:MASTER_BULK_FORMULAS.length,f:db.formulas.filter(x=>!x.referenceOnly).length}));
  chk(r.m===2&&r.f===2,'none: running client copy has 2 master formulas / 2 in db ('+JSON.stringify(r)+')');
  chk(errs.length===0,'none: no page errors ('+errs.join(';')+')');await c.close()}
 // 2) all
 const a=await build('all');
 chk(entries(a.text).length===213&&/const IC_REQUIRE_LICENSE = true;/.test(a.text)&&!/const IC_REQUIRE_LICENSE = false;/.test(a.text),'all: 213 kept, licence flag on (brand text stripped separately, see brand.js)');
 // 3) selected: whole category + one named formula
 const cat='مطهرات',cats=owner.split('\n').filter(l=>l.startsWith('  {line:"')).map(l=>l.slice(9).split('|').map(x=>x.trim()));
 const catNames=cats.filter(p=>/مطهر/.test(p[1])&&!/تجميل|صناعي/.test(p[1])).map(p=>p[0]),one=cats.find(p=>/صناعي/.test(p[1]))[0];
 const s=await build('selected',async p=>{await p.check('.pcat[value="'+cat+'"]');await p.check('.pname[value="'+one.replace(/"/g,'\\"')+'"]')});
 const ks=entries(s.text);
 chk(ks.length===catNames.length+1&&catNames.every(x=>ks.some(k=>k.replace(/Ideal Clean/gi,'').trim()===x.replace(/Ideal Clean/gi,'').trim()))&&ks.some(k=>k.replace(/Ideal Clean/gi,'').trim()===one.replace(/Ideal Clean/gi,'').trim()),'selected: category ('+catNames.length+') + 1 named formula kept, got '+ks.length);
 chk(all.filter(x=>!ks.includes(x)).every(x=>!s.text.includes(x)),'selected: every non-selected formula physically absent');
 chk(sha(MASTER)===h0,'owner file IdealClean.html unchanged');
 await b.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
