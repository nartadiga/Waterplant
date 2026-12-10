// UI regression tests for the grouped navigation, dashboard KPIs, command palette and mobile drawer.
// Usage: node tests/ui.js [path/to/IdealClean.html]
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
(async()=>{
 const b=await chromium.launch();
 const mk=async(w,h)=>{const ctx=await b.newContext({viewport:{width:w,height:h}});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,160))});await p.goto('file://'+FILE);await p.waitForTimeout(1200);return {ctx,p,errs}};
 const vis=(p,sel)=>p.$eval(sel,e=>{const r=e.getBoundingClientRect(),cs=getComputedStyle(e);return !!(r.width&&r.height)&&cs.visibility!=='hidden'&&cs.display!=='none'&&r.right>0&&r.left<innerWidth}).catch(()=>false);

 console.log('Desktop');
 let {ctx,p,errs}=await mk(1440,900);
 await p.evaluate(async()=>{const x=seedAllMasterFormulas(true);if(x&&x.then)await x});
 const tabs=await p.$$eval('nav.nav button[data-tab]',x=>x.map(e=>e.dataset.tab));
 ok(tabs.length>=34&&['dashboard','invoice','vansales','settings'].every(t=>tabs.includes(t)),'all 34 original nav buttons still exist, plus the new sections ('+tabs.length+' total)');
 ok(await p.$$eval('nav.nav button[data-tab]',x=>x.every(e=>e.closest('.ic-grp'))),'every tab is inside a group');
 ok(await p.$$eval('.ic-grp:not([hidden])',x=>x.length)===7,'7 visible groups');
 let allOk=true;
 for(const t of tabs){
   const gid=await p.$eval(`button[data-tab="${t}"]`,e=>e.closest('.ic-grp').dataset.grp);
   const open=await p.$eval(`.ic-grp[data-grp="${gid}"]`,e=>e.classList.contains('open'));
   if(!open)await p.click(`#icGrpH_${gid}`);
   await p.click(`button[data-tab="${t}"]`);await p.waitForTimeout(80);
   const secVisible=await p.$eval('#'+t,e=>!e.classList.contains('hidden')).catch(()=>false);
   const active=await p.$eval(`button[data-tab="${t}"]`,e=>e.classList.contains('active'));
   const onlyOne=await p.$$eval('section.tab:not(.hidden)',x=>x.length)===1;
   const grpOpen=await p.$eval(`.ic-grp[data-grp="${gid}"]`,e=>e.classList.contains('open'));
   if(await p.$('#icModalInput'))await p.keyboard.press('Escape');
   if(!(secVisible&&active&&onlyOne&&grpOpen)){allOk=false;console.log('   problem with',t,{secVisible,active,onlyOne,grpOpen})}
 }
 ok(allOk,'every tab: click shows exactly its section, marks active, group open');
 await p.click('button[data-tab="dashboard"]');
 const h=await p.$('#icGrpH_prod');
 const before=await h.getAttribute('aria-expanded');await h.click();
 ok(await h.getAttribute('aria-expanded')!==before,'group header toggles aria-expanded');
 await p.reload();await p.waitForTimeout(1000);
 ok((await (await p.$('#icGrpH_prod')).getAttribute('aria-expanded'))!==before,'group open/closed state persists after reload');

 console.log('Dashboard KPIs');
 await p.evaluate(()=>{const m=db.materials.find(x=>!icIsWaterRO(x)&&!x.alwaysAvail);m.min=100;m.stock=1;m.lots=[{lot:'L1',qty:5,exp:'2000-01-01'}];saveDB();renderAll()});
 const k=await p.evaluate(()=>({low:document.querySelectorAll('#icKpiPanel .ic-kpi')[0].querySelector('strong').textContent,exp:document.querySelectorAll('#icKpiPanel .ic-kpi')[1].querySelector('strong').textContent,items:document.querySelectorAll('#icKpiPanel .ic-todo li').length,badge:document.querySelector('.ic-grp[data-grp="stock"] .ic-badge').textContent}));
 ok(+k.low>=1&&+k.exp>=1&&k.items>=2,'KPIs reflect low stock + expired lot ('+JSON.stringify(k)+')');
 ok(k.badge==String(+k.low+ +k.exp),'inventory group badge = low + expiring');
 await p.click('#icKpiPanel .ic-todo li button');await p.waitForTimeout(150);
 ok(await p.$eval('#materials',e=>!e.classList.contains('hidden'))&&(await p.$eval('#materialId',e=>e.value))!=='','needs-action item opens the material editor');
 await p.click('#icGrpH_home').catch(()=>{});await p.click('button[data-tab="dashboard"]');
 await p.click('#icKpiPanel .ic-kpi[data-go="invcount"]');
 ok(await p.$eval('#invcount',e=>!e.classList.contains('hidden')),'KPI card navigates to its section');

 console.log('Command palette');
 await p.click('button[data-tab="dashboard"]');
 await p.keyboard.press('Control+k');
 ok(await vis(p,'#icPalette'),'Ctrl+K opens palette');
 ok(await p.$eval('#icPaletteInput',e=>document.activeElement===e),'palette input focused');
 await p.fill('#icPaletteInput',db0());function db0(){return 'ALUMAX'}
 ok(await p.$$eval('#icPaletteList [role=option]',x=>x.length)>0,'search finds ALUMAX');
 await p.keyboard.press('Enter');await p.waitForTimeout(200);
 ok(!(await vis(p,'#icPalette')),'Enter closes palette');
 ok(await p.$eval('#formulas',e=>!e.classList.contains('hidden'))&&(await p.$eval('#formulaId',e=>e.value))!=='','selecting a formula opens it in the editor');
 await p.keyboard.press('Control+k');await p.fill('#icPaletteInput','سلز');
 await p.fill('#icPaletteInput','المواد');
 ok(await p.$$eval('#icPaletteList [role=option]',x=>x.some(e=>e.textContent.includes('المواد'))),'Arabic search works');
 await p.keyboard.press('Escape');ok(!(await vis(p,'#icPalette')),'Esc closes palette');
 await p.keyboard.press('Control+k');await p.fill('#icPaletteInput','الوضع الليلي');
 const dm=await p.evaluate(()=>document.body.classList.contains('dark-mode'));
 await p.keyboard.press('Enter');await p.waitForTimeout(150);
 ok(await p.evaluate(()=>document.body.classList.contains('dark-mode'))!==dm,'palette action toggles dark mode');
 await p.keyboard.press('Control+k');await p.fill('#icPaletteInput','الوضع الليلي');await p.keyboard.press('Enter');
 await p.evaluate(()=>{pinLocked=true});
 await p.keyboard.press('Control+k');await p.fill('#icPaletteInput','ALUMAX');
 ok(await p.$$eval('#icPaletteList [role=option]',x=>x.length)===0,'formulas hidden from palette while PIN lock is on');
 await p.keyboard.press('Escape');await p.evaluate(()=>{pinLocked=false});
 await p.click('#icPaletteBtn');ok(await vis(p,'#icPalette'),'header Ctrl K button opens palette');await p.keyboard.press('Escape');

 console.log('Language');
 await p.evaluate(()=>toggleLang());await p.waitForTimeout(300);
 ok((await p.textContent('#icGrpH_prod .ic-grp-t'))==='Production','group titles switch to English');
 await p.evaluate(()=>toggleLang());await p.waitForTimeout(300);
 ok((await p.textContent('#icGrpH_prod .ic-grp-t'))==='الإنتاج','group titles switch back to Arabic');
 ok(errs.length===0,'no console/page errors on desktop '+(errs.length?JSON.stringify(errs.slice(0,3)):''));
 await ctx.close();

 console.log('Mobile (390px)');
 ({ctx,p,errs}=await mk(390,844));
 ok(!(await vis(p,'nav.nav')),'drawer closed by default');
 ok(await vis(p,'#icNavToggle'),'hamburger visible');
 await p.click('#icNavToggle');await p.waitForTimeout(300);
 ok(await vis(p,'nav.nav')&&(await p.getAttribute('#icNavToggle','aria-expanded'))==='true','hamburger opens drawer');
 await p.click('#icGrpH_stock');await p.click('button[data-tab="materials"]');await p.waitForTimeout(300);
 ok(await p.$eval('#materials',e=>!e.classList.contains('hidden')),'tab from drawer opens its section');
 ok(!(await vis(p,'nav.nav')),'drawer closes after choosing a tab');
 await p.click('#icNavToggle');await p.keyboard.press('Escape');await p.waitForTimeout(300);
 ok(!(await vis(p,'nav.nav')),'Esc closes drawer');
 const overflow=await p.evaluate(()=>{const de=document.documentElement;if(de.scrollWidth<=de.clientWidth+1)return '';
  const W=de.clientWidth,out=[];for(const e of document.querySelectorAll('body *')){const r=e.getBoundingClientRect();if(r.width&&(r.right>W+1||r.left<-1)&&getComputedStyle(e).position!=='fixed'){let a=e.parentElement,clipped=false;while(a&&a!==document.body){const o=getComputedStyle(a).overflowX;if(o!=='visible'){clipped=true;break}a=a.parentElement}if(!clipped)out.push((e.id?'#'+e.id:e.tagName.toLowerCase()+'.'+[...e.classList].join('.'))+'['+Math.round(r.left)+','+Math.round(r.right)+']')}}
  return de.scrollWidth+'>'+W+' '+out.slice(0,8).join(' ')});
 ok(!overflow,'no horizontal page overflow on mobile'+(overflow?': '+overflow:''));
 ok(errs.length===0,'no console/page errors on mobile '+(errs.length?JSON.stringify(errs.slice(0,3)):''));
 await ctx.close();
 // v1.1.1: narrow Android phones (340px) — the header title tag used to stick out past the screen edge
 ({ctx,p,errs}=await mk(340,780));
 ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),'no horizontal overflow at 340px (header title wraps)');
 await ctx.close();await b.close();
 console.log(`\n${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
