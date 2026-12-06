// Run after `cap add android` / `cap sync`: permissions + version. Idempotent.
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const man = path.join(root, 'android/app/src/main/AndroidManifest.xml');
const gradle = path.join(root, 'android/app/build.gradle');
let x = fs.readFileSync(man, 'utf8');
const perm = (n) => { if (!x.includes('android:name="' + n + '"')) x = x.replace(/<\/manifest>\s*$/, '    <uses-permission android:name="' + n + '" />\n</manifest>'); };
perm('android.permission.INTERNET');
if (process.env.IC_APP !== 'vendor') { perm('android.permission.RECORD_AUDIO'); perm('android.permission.MODIFY_AUDIO_SETTINGS'); }
if (!x.includes('android:allowBackup')) x = x.replace('<application', '<application android:allowBackup="true"');
fs.writeFileSync(man, x);
let g = fs.readFileSync(gradle, 'utf8');
g = g.replace(/versionCode\s+\d+/, 'versionCode 3').replace(/versionName\s+"[^"]*"/, 'versionName "1.0.2"');
fs.writeFileSync(gradle, g);
console.log('AndroidManifest + build.gradle patched');
