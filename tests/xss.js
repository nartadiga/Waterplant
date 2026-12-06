const FILE=require('path').resolve(process.argv[2]||require('path').join(__dirname,'..','IdealClean.html'));
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage();let hit=[];await p.exposeFunction('__hit',x=>hit.push(x));
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+FILE);await p.waitForTimeout(1200);
await p.evaluate(async()=>{const x=seedAllMasterFormulas(true);if(x&&x.then)await x;
 const pl=n=>`<img src=x onerror="__hit('${n}')">`;
 db.materials[0].name=pl('mat');db.materials[0].supplier=pl('sup');db.formulas[0].name=pl('form');
 (db.customers||(db.customers=[])).push({id:'c1',name:pl('cust'),phone:pl('ph')});
 (db.suppliers||(db.suppliers=[])).push({id:'s1',name:pl('supp')});saveDB();renderAll();});
const tabs=await p.$$eval('nav [data-tab]',x=>x.map(e=>e.dataset.tab));
for(const t of tabs){try{await p.click(`nav [data-tab="${t}"]`,{timeout:1500});await p.waitForTimeout(120)}catch(e){}if(await p.$('#icModalInput'))await p.keyboard.press('Escape')}
await p.waitForTimeout(500);console.log('xss hits',JSON.stringify(hit),'errors',JSON.stringify(errs.slice(0,10)));await b.close();process.exit(hit.length||errs.length?1:0)})();
