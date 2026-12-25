// v1.4.0 phase 10 — less hunting in the side menu: the last tabs you opened appear as chips at the top («الأخيرة»), and one button
// folds every group except the one you are in. The group order itself follows the working day (see GROUPS). Nothing is hidden or removed.
(function(){
'use strict';
const LS='ic_nav_recent_v14',MAX=5;
const nav=document.querySelector('nav.nav');if(!nav)return;
const allowed=tab=>{const r=typeof icCurrentRole==='function'?icCurrentRole():'owner';if(r==='owner')return true;const e=window.__icV110&&window.__icV110.EMP_TABS;return !e||e.has(tab)};
function read(){try{const a=JSON.parse(localStorage.getItem(LS)||'[]');return Array.isArray(a)?a.filter(x=>typeof x==='string'):[]}catch(e){return []}}
function write(a){try{localStorage.setItem(LS,JSON.stringify(a))}catch(e){dbgWarn('ignored',e)}}
const btnOf=tab=>nav.querySelector('button[data-tab="'+tab+'"]');
const label=b=>b.textContent.replace(/\s+/g,' ').trim();
window.icNavRecent=function(){return read().filter(t=>t!=='dashboard'&&btnOf(t)&&allowed(t)).slice(0,MAX)};
function build(){
  let box=document.getElementById('icNavRecent');
  if(!box){box=document.createElement('div');box.id='icNavRecent';box.className='ic-recent';nav.insertBefore(box,nav.firstChild);
    box.addEventListener('click',e=>{const c=e.target.closest('[data-rt]');if(c){showTab(c.dataset.rt);return}
      if(e.target.closest('#icNavFold')){const open=[...nav.querySelectorAll('.ic-grp.open')];const act=nav.querySelector('button[data-tab].active');const ag=act?act.closest('.ic-grp'):null;
        open.forEach(w=>{if(w!==ag){const h=w.querySelector('.ic-grp-h');if(h)h.click()}})}})}
  const list=window.icNavRecent();
  box.innerHTML=(list.length?'<small class="hint">الأخيرة</small>'+list.map(t=>'<button type="button" class="ic-rt" data-rt="'+escapeHtml(t)+'">'+escapeHtml(label(btnOf(t)).replace(/^[^\u0600-\u06FFA-Za-z0-9]+/,''))+'</button>').join(''):'')
    +'<button type="button" id="icNavFold" class="ic-rt" title="اطوِ كل المجموعات عدا الحالية">⇕ طيّ المجموعات</button>';
}
const st=window.showTab;
window.showTab=function(id){const r=st.apply(this,arguments);
  try{if(id&&id!=='dashboard'&&btnOf(id)){const a=read().filter(t=>t!==id);a.unshift(id);write(a.slice(0,12))}build()}catch(e){dbgWarn('nav recent',e)}return r};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',build);else build();
})();
