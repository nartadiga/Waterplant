// node scripts/set-capacitor-app.js vendor  -> rewrites capacitor.config.json for the separate Vendor app.
const fs = require('fs'), path = require('path');
const f = path.resolve(__dirname, '..', 'capacitor.config.json');
const c = JSON.parse(fs.readFileSync(f, 'utf8'));
if (process.argv[2] === 'vendor') { c.appId = 'com.idealclean.vendor'; c.appName = 'Ideal Clean Vendor'; c.webDir = 'www-vendor'; }
fs.writeFileSync(f, JSON.stringify(c, null, 2) + '\n');
console.log(c.appId, c.appName, c.webDir);
