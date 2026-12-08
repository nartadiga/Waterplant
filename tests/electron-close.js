// v1.1.0: Windows (Electron) close confirmation — runs the real close-guard against a fake window and dialog.
const path=require('path');const {EventEmitter}=require('events');const fs=require('fs');
const {attachCloseGuard,CLOSE_TEXT}=require(path.join(__dirname,'..','electron','close-guard.js'));
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const tick=()=>new Promise(r=>setTimeout(r,20));
function fakeWin(pending,slow){
  const w=new EventEmitter();w.webContents=new EventEmitter();w.closed=0;
  w.webContents.executeJavaScript=()=>slow?new Promise(()=>{}):Promise.resolve(pending);
  w.close=function(){const e={defaultPrevented:false,preventDefault(){this.defaultPrevented=true}};w.emit('close',e);if(!e.defaultPrevented)w.closed++};
  return w;
}
function fakeDialog(answer){const d={calls:[],showMessageBox:async(win,o)=>{d.calls.push(o);return {response:answer}}};return d}
(async()=>{
 // cancel
 let w=fakeWin(0),d=fakeDialog(1);attachCloseGuard(w,d);w.close();await tick();
 ok(d.calls.length===1&&w.closed===0,'pressing X asks first; «إلغاء» keeps the window open');
 const o=d.calls[0];
 ok(o.message==='هل أنت متأكد من إغلاق البرنامج؟','message is in Arabic: «هل أنت متأكد من إغلاق البرنامج؟»');
 ok(o.buttons[0]===CLOSE_TEXT.buttons[0]&&o.buttons[1]==='إلغاء'&&o.defaultId===1&&o.cancelId===1,'«إلغاء» is the default (Enter / Esc do not close by accident)');
 // confirm
 w=fakeWin(0);d=fakeDialog(0);attachCloseGuard(w,d);w.close();await tick();
 ok(w.closed===1,'«إغلاق البرنامج» closes the window');
 const e={defaultPrevented:false,preventDefault(){this.defaultPrevented=true}};w.webContents.emit('will-prevent-unload',e);
 ok(e.defaultPrevented,'after confirming, the page\'s own «unsaved changes» guard cannot silently block the close');
 const w2=fakeWin(0);attachCloseGuard(w2,fakeDialog(1));const e2={defaultPrevented:false,preventDefault(){this.defaultPrevented=true}};w2.webContents.emit('will-prevent-unload',e2);
 ok(!e2.defaultPrevented,'without confirmation the page guard is left alone');
 // pending sync count in detail
 w=fakeWin(7);d=fakeDialog(1);attachCloseGuard(w,d);w.close();await tick();
 ok(/7 تعديلات لم تُرفع/.test(d.calls[0].detail),'dialog mentions changes still waiting for upload (7)');
 // double click on X -> one dialog
 w=fakeWin(0);d=fakeDialog(1);attachCloseGuard(w,d);w.close();w.close();await tick();
 ok(d.calls.length===1,'repeated clicks on X open only one dialog');
 // page not answering -> still asks
 w=fakeWin(0,true);d=fakeDialog(0);attachCloseGuard(w,d,{timeoutMs:50});w.close();await new Promise(r=>setTimeout(r,120));
 ok(d.calls.length===1&&w.closed===1,'a frozen page does not prevent the dialog');
 // wired in main.js
 const main=fs.readFileSync(path.join(__dirname,'..','electron','main.js'),'utf8');
 ok(/require\('\.\/close-guard'\)/.test(main)&&/attachCloseGuard\(win, dialog\)/.test(main),'electron/main.js attaches the guard to the main window');
 const pkg=require('../package.json');ok(pkg.build.files.includes('electron/**/*'),'close-guard.js is packaged (electron/**/*)');
 console.log(`electron-close: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
})();
