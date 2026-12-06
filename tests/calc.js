// Calculation accuracy: currency conversion, unit conversion, material/formula cost, full cost, margins, and all 213 formulas.
const {chromium}=require('playwright');const path=require('path');
const FILE=path.resolve(process.argv[2]||path.join(__dirname,'..','IdealClean.html'));
let pass=0,fail=0;const near=(a,b,t=1e-9)=>Number.isFinite(a)&&Math.abs(a-b)<=t*Math.max(1,Math.abs(b));
const chk=(c,m)=>{console.log((c?'  ok  ':'FAIL  ')+m);c?pass++:fail++};
(async()=>{
 const b=await chromium.launch();const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file://'+FILE);await p.waitForTimeout(1500);
 const r=await p.evaluate(async()=>{
  const x=seedAllMasterFormulas(true);if(x&&x.then)await x;await new Promise(r=>setTimeout(r,400));
  const o={};
  db.settings.rates={LBP:89500,IQD:1310,EUR:0.92};
  // currency
  o.toUsdLbp=toUSD(89500,'LBP');o.fromUsdIqd=fromUSD(10,'IQD');o.usd=toUSD(7,'USD');o.noRate=toUSD(5,'XYZ');
  o.roundtrip=toUSD(fromUSD(123.456,'EUR'),'EUR');
  // units
  o.kgFromG=toBasis(500,'g','kg');o.lbToKg=toBasis(2,'lb','kg');o.mlToL=toBasis(250,'mL','L');
  o.kgToLDen=toBasis(1.2,'kg','L',1.2);o.lToKgDen=toBasis(2,'L','kg',1.5);o.noDen=toBasis(1,'kg','L',0);o.bad=toBasis(-1,'kg','kg');
  // material unit cost
  const mk=(id,price,cur,pack,unit,den)=>({id,name:id,category:'x',unit,price,currency:cur,packQty:pack,density:den??null});
  const mA=mk('tA',20,'USD',25,'kg'),mB=mk('tB',895000,'LBP',10,'kg'),mC=mk('tC',3,'USD',1,'L',1.1),mD=mk('tD','','USD',1,'kg');
  o.ucA=materialUnitCostUSD(mA);o.ucB=materialUnitCostUSD(mB);o.ucD=materialUnitCostUSD(mD);o.ucNoRate=materialUnitCostUSD(mk('z',5,'XYZ',1,'kg'));
  // formula cost: batch 200 kg; A 60%, B 30%, C(L, den 1.1) 10%
  const save=db.materials.slice();db.materials.push(mA,mB,mC,mD);
  const items=[{materialId:'tA',pct:60},{materialId:'tB',pct:30},{materialId:'tC',pct:10}];
  const c=formulaCalc(items,200,'kg');o.fc=c.total;o.fcSum=c.sumPct;o.fcMissing=c.missing.length;
  o.fcDouble=formulaCalc(items,400,'kg').total;
  o.fcMissingPrice=formulaCalc([{materialId:'tD',pct:100}],100,'kg').missing.length;
  // 20kg of C by mass -> volume = 20/1.1 L
  o.ingQty=ingredientQty(20,'kg',mC);
  // full cost
  const f={id:'tf',name:'t',batch:200,basis:'kg',items,costTemplate:{labor:10,energy:5,units:100,bottle:0.1,cap:0.02,label:0.01,overheadPct:10,wastePct:5}};
  const fc=formulaFullCost(f,200);o.full=fc;o.full2=formulaFullCost(f,400);
  o.noTpl=formulaFullCost({...f,costTemplate:null},200);
  // margin
  o.m1=icMarginInfo(10,6);o.m2=icMarginInfo(0,5);o.m3=icMarginInfo(8,null);o.m4=icMarginInfo(5,6);
  // all formulas
  let bad=0,noCost=0,nonLin=0,neg=0,tot=0,throws=0;
  for(const f of db.formulas){tot++;try{
    const s=(f.items||[]).reduce((a,i)=>a+i.pct,0);if(Math.abs(s-100)>0.5)bad++;
    const c1=formulaCalc(f.items,f.batch,f.basis),c2=formulaCalc(f.items,f.batch*2,f.basis);
    if(c1.total<0||!Number.isFinite(c1.total))neg++;
    if(!c1.missing.length){if(Math.abs(c2.total-2*c1.total)>1e-6*Math.max(1,c1.total))nonLin++}else noCost++;
  }catch(e){throws++}}
  o.all={tot,bad,noCost,nonLin,neg,throws};
  return o;
 });
 chk(near(r.toUsdLbp,1),'89,500 LBP = 1 USD');chk(near(r.fromUsdIqd,13100),'10 USD = 13,100 IQD');chk(r.usd===7,'USD→USD identity');chk(r.noRate===null,'missing rate → null (never guessed)');chk(near(r.roundtrip,123.456),'EUR round-trip lossless');
 chk(near(r.kgFromG,0.5),'500 g = 0.5 kg');chk(near(r.lbToKg,0.90718474),'2 lb = 0.90718474 kg');chk(near(r.mlToL,0.25),'250 mL = 0.25 L');
 chk(near(r.kgToLDen,1),'1.2 kg @1.2 g/mL = 1 L');chk(near(r.lToKgDen,3),'2 L @1.5 g/mL = 3 kg');chk(Number.isNaN(r.noDen),'mass↔volume without density → NaN');chk(Number.isNaN(r.bad),'negative qty → NaN');
 chk(near(r.ucA,0.8),'material A: 20 USD / 25 kg = 0.8');chk(near(r.ucB,1),'material B: 895,000 LBP / 10 kg = 1 USD/kg');chk(r.ucD===null,'blank price → null');chk(r.ucNoRate===null,'unknown currency → null');
 // 200kg: A 120kg*0.8=96, B 60*1=60, C 20kg/1.1 = 18.1818L*3=54.5454...
 chk(near(r.fc,96+60+20/1.1*3,1e-9),'formula cost 200 kg = '+r.fc.toFixed(4));chk(near(r.fcSum,100),'sum of % = 100');chk(r.fcMissing===0,'no missing materials');chk(near(r.fcDouble,2*r.fc,1e-9),'cost scales linearly with batch');chk(r.fcMissingPrice===1,'missing price is reported');chk(near(r.ingQty,20/1.1),'20 kg @1.1 → 18.18 L');
 const raw=r.fc;const base=raw+10+5+100*(0.13)+raw*0.1,tw=base/0.95;
 chk(r.full&&near(r.full.totalCost,tw,1e-9),'full cost incl. labour/energy/packaging/overhead/waste = '+(r.full&&r.full.totalCost.toFixed(4)));chk(r.full&&near(r.full.perUnit,tw/100,1e-9),'cost per unit = total / units');chk(r.full2&&near(r.full2.perUnit,r.full.perUnit,1e-9),'per-unit cost stable when batch doubles');chk(r.noTpl===null,'no cost template → null');
 chk(near(r.m1.profit,4)&&near(r.m1.pct,40),'margin 10 vs cost 6 → profit 4, 40%');chk(r.m2===null&&r.m3===null,'margin guards (price 0 / cost null)');chk(near(r.m4.profit,-1)&&near(r.m4.pct,-20),'negative margin −20%');
 chk(r.all.tot===213,'213 formulas present ('+r.all.tot+')');chk(r.all.bad===0,'all 213 sum to 100%');chk(r.all.throws===0,'no formula throws in calc');chk(r.all.neg===0,'no negative / NaN cost');chk(r.all.nonLin===0,'all priced formulas scale linearly ('+r.all.noCost+' unpriced, skipped)');
 chk(errs.length===0,'no page errors');
 console.log(`calc: ${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
