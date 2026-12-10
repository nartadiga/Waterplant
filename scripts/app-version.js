// Single source of the app version: package.json. Used by the Android patch and the CI workflow.
//   node scripts/app-version.js   -> prints e.g. 1.1.1
const pkg = require('../package.json');
const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(pkg.version);
if (!m) throw new Error('package.json version must be MAJOR.MINOR.PATCH, got ' + pkg.version);
const [maj, min, pat] = m.slice(1).map(Number);
if (min > 99 || pat > 99) throw new Error('minor/patch must be <= 99 for the Android versionCode');
const versionName = pkg.version;
const versionCode = maj * 10000 + min * 100 + pat; // 1.1.1 -> 10101 (always above the old 4/5)
module.exports = { versionName, versionCode };
if (require.main === module) console.log(versionName);
