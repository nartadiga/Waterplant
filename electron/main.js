// Ideal Clean — Electron shell: loads the single offline HTML file in a clean desktop window.
const { app, BrowserWindow, Menu, session, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { attachCloseGuard } = require('./close-guard');
// The packaged app contains exactly one of these bundles (customer app or vendor tool).
const ENTRY = ['www', 'www-vendor'].map((d) => path.join(__dirname, '..', d, 'index.html')).find((f) => fs.existsSync(f));
const TITLE = (app.getName && app.getName() === 'ideal-clean-vendor') ? 'Ideal Clean Vendor' : 'Ideal Clean';

if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null;
function createWindow() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 900, minHeight: 600,
    title: TITLE, autoHideMenuBar: true, backgroundColor: '#f2f6fb',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  win.removeMenu();
  win.loadFile(ENTRY);
  win.on('page-title-updated', (e) => { e.preventDefault(); win.setTitle(TITLE); });
  // External links open in the default browser, never inside the app window.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  // Backups (JSON/PDF) downloaded from the app: ask where to save, then confirm.
  win.webContents.session.on('will-download', (event, item) => {
    item.once('done', (_e, state) => {
      if (state === 'completed' && win) dialog.showMessageBox(win, { type: 'info', message: 'تم حفظ الملف', detail: item.getSavePath(), buttons: ['OK'] });
    });
  });
  // Ask before closing so an invoice being typed is not lost by a stray click on X.
  attachCloseGuard(win, dialog);
  win.on('closed', () => { win = null; });
}

app.whenReady().then(() => {
  // Microphone (voice search) allowed; everything else denied.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'media' || permission === 'clipboard-sanitized-write'));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'media' || permission === 'clipboard-sanitized-write');
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
