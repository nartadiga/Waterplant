// v1.2.0 item 9: clean header (name + real version only), «about» card, stale backup text, white icon on the blue button.
const {chromium}=require('playwright');const path=require('path'),fs=require('fs');
const ROOT=path.join(__dirname,'..');const FILE=path.resolve(process.argv[2]||path.join(ROOT,'IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const pkg=JSON.parse(fs.readFileSync(path.join(ROOT,'package.json'),'utf8'));
const html=fs.readFileSync(FILE,'utf8'),cl=fs.readFileSync(path.join(ROOT,'CHANGELOG.md'),'utf8');
(async()=>{
 ok(!/v20 Commercial/.test(html),'the old «v20 Commercial · N تركيبة» badge is gone from the file');
 ok(!/لا توجد مزامنة سحابية أو حسابات مستخدمين|There is no cloud sync or user accounts/.test(html),'stale text «no cloud sync or user accounts» removed (Arabic and English)');
 ok(/اختيارية وغير مفعّلة افتراضياً/.test(html),'backup card text now says cloud sync is optional and off by default');
 const m=cl.match(new RegExp('^## '+pkg.version.replace(/\./g,'\\.')+' — (\\d{4}-\\d{2}-\\d{2})','m'));
 ok(!!m,'CHANGELOG.md has an entry for package.json version '+pkg.version);
 const b=await chromium.launch();
 for(const dark of [false,true]){
  const p=await (await b.newContext({viewport:{width:1400,height:900}})).newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto('file://'+FILE);await p.waitForTimeout(900);
  if(dark)await p.evaluate(()=>document.body.classList.add('dark-mode'));
  const t=dark?' (dark)':'';
  const h=await p.evaluate(()=>({h1:document.querySelector('.brand h1').innerText.replace(/\s+/g,' ').trim(),spans:document.querySelectorAll('.brand h1 span').length,ver:window.IC_BUILD}));
  ok(h.h1==='Ideal Clean v'+pkg.version&&h.spans===1,'header shows only «Ideal Clean» + the small version pill v'+pkg.version+t);
  ok(h.ver.version===pkg.version&&(!m||h.ver.date===m[1]),'IC_BUILD (stamped from package.json + CHANGELOG.md): version '+h.ver.version+', date '+h.ver.date+t);
  await p.evaluate(()=>showTab('settings'));await p.waitForTimeout(300);
  const a=await p.evaluate(()=>{const c=document.getElementById('icAboutCard');if(!c)return null;const r=c.getBoundingClientRect();return {t:c.innerText,first:document.getElementById('settings').firstElementChild===c,vis:r.width>0&&r.height>0,items:c.querySelectorAll('.ic-cl li').length,secs:c.querySelectorAll('.ic-cl h4').length}});
  ok(a&&a.vis&&a.first,'«حول البرنامج والإصدار» card is the first card in Settings'+t);
  ok(a&&a.t.includes('v'+pkg.version)&&a.t.includes(h.ver.date)&&/بيئة التشغيل/.test(a.t)&&/حالة المزامنة/.test(a.t)&&/مالك/.test(a.t),'card shows version, build date, environment, sync status and role'+t);
  ok(a&&/نسخة غير مبنية/.test(a.t)&&!/commit/.test(a.t),'development copy shows the release date and no commit'+t);
  if(!dark){const q=await b.newPage();await q.addInitScript(()=>{});const st=require('../scripts/stamp-version').stampBuiltHtml(html,new Date('2031-05-06T07:08:09Z'));const tmp=require('path').join(require('os').tmpdir(),'ic-built-'+process.pid+'.html');require('fs').writeFileSync(tmp,st.replace('"date":"'+h.ver.date+'"','"date":"2031-05-06"'));
    await q.goto('file://'+tmp);await q.waitForTimeout(900);await q.evaluate(()=>showTab('settings'));await q.waitForTimeout(300);
    const bt=await q.evaluate(()=>document.getElementById('icAboutCard').innerText);
    ok(/v\d+\.\d+\.\d+ · commit [0-9a-f]{7}/.test(bt)&&/2031-05-06 07:08 UTC/.test(bt),'a built copy shows «vX · commit hash» and the real build time');await q.close();require('fs').unlinkSync(tmp)}
  ok(a&&a.secs>=3&&a.items>=5,'card carries the changelog ('+(a&&a.secs)+' releases, '+(a&&a.items)+' items)'+t);
  const c=await p.evaluate(()=>{const e=document.getElementById('safeExitBtn'),cs=getComputedStyle(e);const rgb=s=>s.match(/\d+(\.\d+)?/g).slice(0,3).map(Number);const L=([r,g,b])=>{const f=x=>{x/=255;return x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4)};return .2126*f(r)+.7152*f(g)+.0722*f(b)};const a=L(rgb(cs.color)),bg=L(rgb(cs.backgroundColor));return {color:cs.color,ratio:(Math.max(a,bg)+.05)/(Math.min(a,bg)+.05)}});
  ok(c.color==='rgb(255, 255, 255)'&&c.ratio>=3,'icon of the blue button beside English is white, contrast '+c.ratio.toFixed(1)+':1'+t);
  ok(errs.length===0,'no page errors'+t+(errs.length?' '+errs[0]:''));
  await p.context().close();
 }
 await b.close();console.log(`about: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
