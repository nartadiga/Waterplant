// Ideal Clean — confirm before the window closes (X button, Alt+F4, taskbar close).
// The page has its own `beforeunload` guard (unbacked changes). Electron would block the close silently
// because of it, so once the user confirms here, 'will-prevent-unload' is overridden and the window closes.
const CLOSE_TEXT = {
  title: 'تأكيد الإغلاق',
  message: 'هل أنت متأكد من إغلاق البرنامج؟',
  detail: 'تأكد من حفظ الفاتورة أو العمل الحالي قبل الإغلاق.',
  buttons: ['إغلاق البرنامج', 'إلغاء']
};

function pendingDetail(n) {
  return 'توجد ' + n + ' تعديلات لم تُرفع إلى السحابة بعد. هي محفوظة على هذا الجهاز وستُرفع تلقائياً عند فتح البرنامج مع اتصال بالإنترنت.';
}

function withTimeout(p, ms, fallback) {
  return Promise.race([Promise.resolve(p).catch(() => fallback), new Promise((r) => setTimeout(() => r(fallback), ms))]);
}

function attachCloseGuard(win, dialog, opts) {
  opts = opts || {};
  let allowClose = false, asking = false;
  win.on('close', (e) => {
    if (allowClose) return;
    e.preventDefault();
    if (asking) return;
    asking = true;
    (async () => {
      let pending = 0;
      try {
        pending = Number(await withTimeout(
          win.webContents.executeJavaScript('typeof icSyncPendingCount==="function"?icSyncPendingCount():0', true),
          opts.timeoutMs || 1500, 0)) || 0;
      } catch (_) { pending = 0; }
      const r = await dialog.showMessageBox(win, {
        type: 'question', title: CLOSE_TEXT.title, message: CLOSE_TEXT.message,
        detail: pending > 0 ? pendingDetail(pending) + '\n' + CLOSE_TEXT.detail : CLOSE_TEXT.detail,
        buttons: CLOSE_TEXT.buttons, defaultId: 1, cancelId: 1, noLink: true
      });
      asking = false;
      if (r && r.response === 0) { allowClose = true; win.close(); }
    })().catch(() => { asking = false; });
  });
  // after confirmation, ignore the page's own beforeunload guard
  win.webContents.on('will-prevent-unload', (e) => { if (allowClose) e.preventDefault(); });
  return { isAllowed: () => allowClose };
}

module.exports = { attachCloseGuard, CLOSE_TEXT, pendingDetail };
