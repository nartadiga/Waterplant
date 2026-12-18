// v1.1.1: one version number (package.json) drives the Android APK name/versionCode, the Windows file names and
// the in-app module version; CI runs the whole test suite before any build.
const fs=require('fs'),path=require('path'),os=require('os'),{execFileSync}=require('child_process');
const ROOT=path.join(__dirname,'..');
let pass=0,fail=0;const ok=(c,m)=>{if(c){pass++;console.log('  ok  '+m)}else{fail++;console.log('FAIL  '+m)}};
const pkg=JSON.parse(fs.readFileSync(path.join(ROOT,'package.json'),'utf8'));
const lock=JSON.parse(fs.readFileSync(path.join(ROOT,'package-lock.json'),'utf8'));
const yml=fs.readFileSync(path.join(ROOT,'.github','workflows','build.yml'),'utf8');
const patch=fs.readFileSync(path.join(ROOT,'scripts','patch-android.js'),'utf8');
const html=fs.readFileSync(path.join(ROOT,'IdealClean.html'),'utf8');
const {versionName,versionCode}=require(path.join(ROOT,'scripts','app-version.js'));

ok(/^\d+\.\d+\.\d+$/.test(pkg.version),'package.json version is MAJOR.MINOR.PATCH ('+pkg.version+')');
ok(lock.version===pkg.version&&lock.packages[''].version===pkg.version,'package-lock.json carries the same version');
ok(versionName===pkg.version,'scripts/app-version.js reads package.json');
const [a,b,c]=pkg.version.split('.').map(Number);
ok(versionCode===a*10000+b*100+c&&versionCode>5,'Android versionCode derived from the version ('+versionCode+', above the previous 5 so updates install)');
ok(execFileSync('node',[path.join(ROOT,'scripts','app-version.js')],{encoding:'utf8'}).trim()===pkg.version,'node scripts/app-version.js prints the version for CI');
// build.yml
ok(!/IdealClean(-Vendor)?-\d+\.\d+\.\d+\.apk/.test(yml),'build.yml has no hard-coded APK version');
ok(/VER=\$\(node scripts\/app-version\.js\)/.test(yml)&&/APK=\$\{\{ matrix\.apk_base \}\}-\$VER\.apk/.test(yml),'APK name = <app>-<package.json version>.apk');
ok(/path: \$\{\{ env\.APK \}\}/.test(yml),'the uploaded artifact is the versioned APK');
ok(/\n  test:\n[\s\S]*?bash tests\/run-all\.sh/.test(yml),'CI has a test job that runs tests/run-all.sh');
ok((yml.match(/needs: test/g)||[]).length===2,'Windows and Android builds both wait for the tests (needs: test)');
ok(/IC_REQUIRE_PG/.test(yml),'CI does not allow the SQL suite to be skipped');
ok(/playwright install --with-deps chromium/.test(yml)&&pkg.devDependencies&&pkg.devDependencies.playwright,'CI installs Playwright + Chromium (devDependency '+(pkg.devDependencies||{}).playwright+')');
const testJob=(yml.match(/\n  test:\n[\s\S]*?(?=\n  [a-z-]+:\n)/)||[''])[0];
ok(testJob&&!/private|secrets\./i.test(testJob),'test job does not use any private key');
// Windows names already follow package.json
ok(/\$\{version\}/.test(pkg.build.nsis.artifactName)&&/\$\{version\}/.test(pkg.build.portable.artifactName),'Windows EXE names use ${version}');
// patch-android: no literal version, and it really writes the version (run on a scratch copy)
const patchCode=patch.split('\n').filter(l=>!/^\s*\/\//.test(l)).join('\n');
ok(!/versionName "\d/.test(patchCode)&&!/versionCode \d/.test(patchCode)&&/require\('\.\/app-version'\)/.test(patch),'patch-android.js has no hard-coded version');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'icrel-'));
try{
  fs.mkdirSync(path.join(tmp,'scripts'));fs.mkdirSync(path.join(tmp,'android','app','src','main'),{recursive:true});
  for(const f of ['patch-android.js','app-version.js'])fs.copyFileSync(path.join(ROOT,'scripts',f),path.join(tmp,'scripts',f));
  fs.copyFileSync(path.join(ROOT,'package.json'),path.join(tmp,'package.json'));
  fs.writeFileSync(path.join(tmp,'android','app','src','main','AndroidManifest.xml'),'<manifest>\n<application android:label="x"></application>\n</manifest>\n');
  fs.writeFileSync(path.join(tmp,'android','app','build.gradle'),'android {\n  defaultConfig {\n    versionCode 1\n    versionName "1.0"\n  }\n}\n');
  execFileSync('node',[path.join(tmp,'scripts','patch-android.js')],{encoding:'utf8'});
  const g=fs.readFileSync(path.join(tmp,'android','app','build.gradle'),'utf8');
  ok(g.includes('versionCode '+versionCode)&&g.includes('versionName "'+pkg.version+'"'),'patch-android.js writes versionName "'+pkg.version+'" / versionCode '+versionCode);
  ok(/android\.permission\.INTERNET/.test(fs.readFileSync(path.join(tmp,'android','app','src','main','AndroidManifest.xml'),'utf8')),'INTERNET permission kept (needed for cloud sync)');
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
// the version shown in the app is stamped from package.json + CHANGELOG.md, and the single HTML file is exactly what src/ produces
const stamp=require(path.join(ROOT,'scripts','stamp-version.js'));
ok(fs.readFileSync(path.join(ROOT,'src','v110','build.js'),'utf8')===stamp.build(),'src/v110/build.js is stamped from the current package.json + CHANGELOG.md (run: npm run stamp)');
let injectOk=true;try{execFileSync('node',[path.join(ROOT,'scripts','inject-blocks.js'),'--check'],{stdio:'pipe'})}catch(e){injectOk=false}
ok(injectOk,'IdealClean.html is exactly what src/ produces (run: node scripts/inject-blocks.js)');
ok(!/^const V110='\d/m.test(fs.readFileSync(path.join(ROOT,'src','v110','main.js'),'utf8')),'no hard-coded version inside the sync/roles module');
// build-time stamp: real date + commit are injected into the shipped copy only; the committed file stays commit-free
const srcHtml=fs.readFileSync(path.join(ROOT,'IdealClean.html'),'utf8');
ok(!/"commit"\s*:/.test(srcHtml.match(/window\.IC_BUILD=Object\.freeze\(\{[^\n]*/)[0]),'the committed IdealClean.html carries no commit hash (only the release date)');
const st=stamp.stampBuiltHtml(srcHtml,new Date('2031-05-06T07:08:09Z'));
const sb=JSON.parse(st.match(/window\.IC_BUILD=Object\.freeze\((\{[^\n]*?\})\);/)[1]);
ok(sb.date==='2031-05-06'&&sb.builtAt==='2031-05-06 07:08 UTC'&&sb.version===require(path.join(ROOT,'package.json')).version,'stampBuiltHtml injects the build moment and keeps the version');
ok(Array.isArray(sb.changelog)&&sb.changelog.length>=3,'changelog survives the build stamp');
process.env.GITHUB_SHA='ABCDEF0123456789abcdef0123456789abcdef01';
ok(stamp.gitCommit()==='abcdef0','short commit comes from GITHUB_SHA in CI');
const sc=stamp.stampBuiltHtml(srcHtml,new Date());ok(/"commit":"abcdef0"/.test(sc),'the built copy carries the commit hash');
ok(st.length>srcHtml.length-2000&&st.replace(/window\.IC_BUILD=[^\n]*/,'')===srcHtml.replace(/window\.IC_BUILD=[^\n]*/,''),'stamping changes only the IC_BUILD line');
console.log(`release: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
