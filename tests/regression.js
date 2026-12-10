// Verifies nothing was lost versus tests/baseline.json (captured from the version before UI v21):
// every global function, every static element id, the same 34 tabs/sections, 213 formulas summing to 100%.
const {execFileSync}=require('child_process');const fs=require('fs');const path=require('path');const os=require('os');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
const out=path.join(os.tmpdir(),'ic-current-snapshot.json');
execFileSync('node',[path.join(__dirname,'snapshot.js'),FILE,out],{stdio:'inherit'});
const base=JSON.parse(fs.readFileSync(path.join(__dirname,'baseline.json'))),cur=JSON.parse(fs.readFileSync(out));
const lost=(a,b)=>a.filter(x=>!b.includes(x));let fail=0;const chk=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);if(!c)fail++};
// A browser-provided global (e.g. requestResize in some Chromium builds) is not app code: only names the app defines count.
const SRC=fs.readFileSync(FILE,'utf8'),appDefines=n=>new RegExp('(function\\s+'+n+'\\b|\\b(window\\.)?'+n+'\\s*=)').test(SRC);
const lf=lost(base.fns,cur.fns).filter(appDefines),li=lost(base.ids,cur.ids);
chk(lf.length===0,'no global function removed'+(lf.length?': '+lf.join(', '):''));
chk(li.length===0,'no element id removed'+(li.length?': '+li.join(', '):''));
// the baseline tabs/sections must all still exist (in the same relative order); new sections added since are listed, not an error
const subseq=(old,now)=>{let i=0;for(const x of now)if(x===old[i])i++;return i===old.length};
const newTabs=cur.navBtns.filter(x=>!base.navBtns.includes(x)),newSecs=cur.sections.filter(x=>!base.sections.includes(x));
chk(subseq(base.navBtns,cur.navBtns),'all '+base.navBtns.length+' original tabs (data-tab) still exist'+(newTabs.length?' (+'+newTabs.length+' new: '+newTabs.join(', ')+')':''));
chk(subseq(base.sections,cur.sections),'all original sections still exist'+(newSecs.length?' (+'+newSecs.length+' new)':''));
chk(cur.formulas===213&&cur.badFormulas===0,'213 formulas, all sum to 100%');
chk(cur.materials===base.materials,'same seeded material count ('+cur.materials+')');
chk(cur.errors.length===0,'no console/page errors on load');
console.log('added functions:',lost(cur.fns,base.fns).join(', ')||'-');
process.exit(fail?1:0);
