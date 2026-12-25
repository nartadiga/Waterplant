// The additive layers of IdealClean.html (sync/roles v1.1.x, sales & distribution v1.2.x) are written as separate
// source files under src/ and injected between marker comments just before </body></html>.
//   node scripts/inject-blocks.js          rewrite IdealClean.html
//   node scripts/inject-blocks.js --check  exit 1 if IdealClean.html differs from what the sources produce
// *.css -> <style>, *.js -> <script> (files are taken in name order). tests/release.js runs the --check form,
// so the shipped single file can never drift from src/.
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'IdealClean.html');
const BLOCKS = [
  { name: 'v1.1.0', dir: 'src/v110', ids: { 'style.css': 'icV110css', 'main.js': 'icV110js' } },
  { name: 'v1.2.0', dir: 'src/v120', ids: {} },
  { name: 'v1.3.0', dir: 'src/v130', ids: {} },
  { name: 'v1.4.0', dir: 'src/v140', ids: {} },
];
function render(b) {
  const dir = path.join(ROOT, b.dir);
  const files = fs.readdirSync(dir).filter(f => /\.(css|js)$/.test(f)).sort((x, y) => (x.endsWith('.css') ? 0 : 1) - (y.endsWith('.css') ? 0 : 1) || (x < y ? -1 : 1));
  const parts = files.map(f => {
    const body = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\s+$/, '');
    const id = b.ids[f] || 'ic_' + b.dir.split('/').pop() + '_' + f.replace(/\.(css|js)$/, '').replace(/[^A-Za-z0-9]/g, '_');
    if (/<\/(script|style)/i.test(body)) throw new Error(f + ': contains a closing script/style tag');
    return f.endsWith('.css') ? '<style id="' + id + '">\n' + body + '\n</style>' : '<script id="' + id + '">\n' + body + '\n</script>';
  });
  return '<!-- ===== ' + b.name + ' begin ===== -->\n' + parts.join('\n') + '\n<!-- ===== ' + b.name + ' end ===== -->\n';
}
function inject(html) {
  for (const b of BLOCKS) {
    if (!fs.existsSync(path.join(ROOT, b.dir))) continue;
    const A = '<!-- ===== ' + b.name + ' begin ===== -->', B = '<!-- ===== ' + b.name + ' end ===== -->';
    const block = render(b), i = html.indexOf(A);
    if (i >= 0) { const j = html.indexOf(B); if (j < 0) throw new Error('missing end marker ' + b.name); html = html.slice(0, i) + block + html.slice(j + B.length + 1); }
    else { const k = html.lastIndexOf('</body></html>'); if (k < 0) throw new Error('no </body></html>'); html = html.slice(0, k) + block + html.slice(k); }
  }
  return html;
}
if (require.main === module) {
  const cur = fs.readFileSync(FILE, 'utf8'), out = inject(cur);
  if (process.argv.includes('--check')) { if (out !== cur) { console.error('IdealClean.html differs from src/ — run: node scripts/inject-blocks.js'); process.exit(1); } console.log('src/ matches IdealClean.html'); }
  else { fs.writeFileSync(FILE, out); console.log('injected', BLOCKS.map(b => b.name).join(', ')); }
}
module.exports = { inject, render, BLOCKS };
