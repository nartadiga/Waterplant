// Copies the single source file IdealClean.html to www/index.html (used by Electron and Capacitor).
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const src = path.join(root, 'IdealClean.html'), dir = path.join(root, 'www'), dst = path.join(dir, 'index.html');
if (!fs.existsSync(src)) { console.error('IdealClean.html not found'); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });
fs.copyFileSync(src, dst);
const html = fs.readFileSync(dst, 'utf8');
if (!/<html/i.test(html) || html.length < 100000) { console.error('www/index.html looks wrong'); process.exit(1); }
console.log('www/index.html <- IdealClean.html (' + html.length + ' bytes)');
