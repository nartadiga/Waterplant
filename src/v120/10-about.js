// v1.2.0 — header version pill + Settings → «حول البرنامج والإصدار» (owner and employee)
(function(){
'use strict';
const B=window.IC_BUILD||{version:'',date:'',changelog:[]};
const el=(t,a,k)=>{const e=document.createElement(t);if(a)for(const x in a){if(x==='text')e.textContent=a[x];else e.setAttribute(x,a[x])}(k||[]).forEach(c=>e.appendChild(c));return e};
function env(){
  const ua=navigator.userAgent||'';
  let name='تطبيق ويب (PWA)';
  if(/Electron\//.test(ua))name='تطبيق سطح المكتب (Electron)';
  else if((window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform())||/; wv\)|Android.*Version\/[\d.]+.*Chrome/.test(ua))name='تطبيق أندرويد';
  const os=/Windows/.test(ua)?'Windows':/Android/.test(ua)?'Android':/Mac OS X/.test(ua)?'macOS':/Linux/.test(ua)?'Linux':'';
  return name+(os?' · '+os:'')+' · '+(navigator.onLine?'متصل بالإنترنت':'بدون إنترنت');
}
function roleName(){const r=typeof window.icCurrentRole==='function'?window.icCurrentRole():'owner';return r==='employee'?'موظف':'مالك'}
function syncText(){try{return typeof window.icSyncStatusText==='function'?window.icSyncStatusText():'غير متاحة'}catch(e){return 'غير متاحة'}}
function render(){
  const sec=document.getElementById('settings');if(!sec)return;
  let card=document.getElementById('icAboutCard');
  if(!card){card=el('div',{class:'panel',id:'icAboutCard'});sec.insertBefore(card,sec.firstChild)}
  const built=!!B.commit,rows=[['الإصدار','v'+B.version+(B.commit?' · commit '+B.commit:'')],['تاريخ البناء',built?(B.builtAt||B.date):B.date+' (تاريخ الإصدار — نسخة غير مبنية)'],['بيئة التشغيل',env()],['حالة المزامنة',syncText()],['المستخدم الحالي',roleName()]];
  const dl=el('dl',{class:'ic-about-grid'});
  rows.forEach(r=>{dl.appendChild(el('dt',{text:r[0]}));dl.appendChild(el('dd',{text:r[1]}))});
  const cl=el('div',{class:'ic-cl'});
  (B.changelog||[]).forEach(e=>{cl.appendChild(el('h4',{text:'v'+e.v+' — '+e.date}));cl.appendChild(el('ul',null,e.items.map(t=>el('li',{text:t}))))});
  const det=el('details',null,[el('summary',{text:'سجل التغييرات'}),cl]);
  if(card.querySelector('details[open]'))det.open=true;
  card.replaceChildren(el('h2',{text:'ℹ️ حول البرنامج والإصدار'}),dl,det);
}
function pill(){const b=document.getElementById('icVerBadge');if(b)b.textContent=B.version?'v'+B.version:''}
pill();render();
const prev=window.showTab;
if(typeof prev==='function')window.showTab=function(id){const r=prev.apply(this,arguments);if(id==='settings')render();return r};
window.addEventListener('online',render);window.addEventListener('offline',render);
window.icRenderAbout=render;
})();
