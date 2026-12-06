// Builds the CUSTOMER copy of IdealClean.html exactly like IdealClean-Vendor-Tool.html does:
// flips IC_REQUIRE_LICENSE to true and physically strips formulas (none = 2 demo formulas, all = everything).
// The formula filter is read from the vendor tool itself so there is a single source of truth.
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');

function loadVendorHelpers() {
  const v = fs.readFileSync(path.join(root, 'IdealClean-Vendor-Tool.html'), 'utf8');
  const flags = v.match(/const FLAG_OFF='[^']*', FLAG_ON='[^']*';/);
  const a = v.indexOf('const DEMO_KEEP=2;'), b = v.indexOf('let masterSrc=null');
  if (!flags || a < 0 || b < 0) throw new Error('vendor tool structure changed; cannot reuse its filter');
  const code = flags[0] + '\n' + v.slice(a, b) + '\nreturn {FLAG_OFF, FLAG_ON, filterFormulas, stripBrand};';
  return new Function(code)();
}

function buildClient(mode) {
  if (!['none', 'all'].includes(mode)) throw new Error('mode must be none or all');
  const { FLAG_OFF, FLAG_ON, filterFormulas, stripBrand } = loadVendorHelpers();
  const src = fs.readFileSync(path.join(root, 'IdealClean.html'), 'utf8');
  const n = src.split(FLAG_OFF).length - 1;
  if (n !== 1) throw new Error('license flag line found ' + n + ' times in IdealClean.html');
  if (!/const IC_LICENSE_PUBKEY = \{[^}]*\};/.test(src)) throw new Error('public key missing');
  const r = filterFormulas(src.replace(FLAG_OFF, FLAG_ON), mode, {});
  const out = stripBrand(r.src);
  if (out.split(FLAG_ON).length - 1 !== 1 || out.includes(FLAG_OFF)) throw new Error('license flag not switched');
  if (/"kty"\s*:\s*"EC"[^}]*"d"\s*:/.test(out)) throw new Error('private key material found in output');
  return { html: out, kept: r.kept, removed: r.removed, total: r.total };
}
module.exports = { buildClient, loadVendorHelpers };
