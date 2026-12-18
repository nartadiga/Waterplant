// Usage:
//   node scripts/prepare-www.js                -> www/index.html        = IdealClean.html (owner copy, for local use)
//   node scripts/prepare-www.js client [none|all] -> www/index.html     = CUSTOMER copy (license lock ON)
//   node scripts/prepare-www.js vendor          -> www-vendor/index.html = IdealClean-Vendor-Tool.html
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const kind = process.argv[2] || 'owner', pack = process.argv[3] || 'none';
let html, dir;
if (kind === 'vendor') {
  html = fs.readFileSync(path.join(root, 'IdealClean-Vendor-Tool.html'), 'utf8'); dir = path.join(root, 'www-vendor');
  if (/"d"\s*:\s*"[A-Za-z0-9_-]{30,}"/.test(html)) { console.error('private key material found in vendor tool'); process.exit(1); }
} else if (kind === 'client') {
  const r = require('./build-client').buildClient(pack); html = r.html; dir = path.join(root, 'www');
  console.log('client copy: formulas kept ' + r.kept + ' / ' + r.total + ' (removed ' + r.removed + ')');
} else {
  html = fs.readFileSync(path.join(root, 'IdealClean.html'), 'utf8'); dir = path.join(root, 'www');
}
if (kind !== 'vendor') html = require('./stamp-version').stampBuiltHtml(html); // real build date + commit shown in Settings -> About
if (!/<html/i.test(html) || html.length < 15000) { console.error('output looks wrong'); process.exit(1); }
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'index.html'), html);
console.log(path.basename(dir) + '/index.html <- ' + kind + ' (' + html.length + ' bytes)');
