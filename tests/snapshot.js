// Captures a fingerprint of the app: global functions, element ids, tabs, nav buttons, formula integrity.
const {chromium}=require('playwright');
(async()=>{
  const file=process.argv[2], out=process.argv[3];
  const b=await chromium.launch();const p=await b.newPage({viewport:{width:1440,height:900}});
  const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,160))});
  await p.goto('file://'+file);await p.waitForTimeout(1500);
  const snap=await p.evaluate(async()=>{
    const fns=Object.getOwnPropertyNames(window).filter(k=>{try{return typeof window[k]==='function'&&!/^(webkit|on)/.test(k)&&!/^[A-Z]/.test(k)}catch(e){return false}}).sort();
    const ids=[...document.querySelectorAll('[id]')].map(e=>e.id).filter(i=>!/^[A-Za-z]+_[a-z0-9]{10,}$/.test(i)).sort();
    const navBtns=[...document.querySelectorAll('[data-tab]')].map(e=>e.dataset.tab).sort();
    const sections=[...document.querySelectorAll('section.tab')].map(e=>e.id).sort();
    const x=seedAllMasterFormulas(true);if(x&&x.then)await x;await new Promise(r=>setTimeout(r,400));
    const bad=db.formulas.filter(f=>Math.abs((f.ingredients||f.items||[]).reduce((a,i)=>a+(+i.pct||0),0)-100)>0.5).length;
    return {fns,ids,navBtns,sections,formulas:db.formulas.length,materials:db.materials.length,badFormulas:bad};
  });
  snap.errors=errs;
  require('fs').writeFileSync(out,JSON.stringify(snap,null,1));
  console.log('fns',snap.fns.length,'ids',snap.ids.length,'tabs',snap.navBtns.length,'sections',snap.sections.length,'formulas',snap.formulas,'bad',snap.badFormulas,'errors',snap.errors.length);
  await b.close();
})();
