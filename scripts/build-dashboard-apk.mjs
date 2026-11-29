// Build standalone FreverS Dashboard APK (output/FreverS-Dashboard.apk).
//
// Uses the user's attached dashboard icon (public/icons/frevers-dashboard-icon.png)
// and packages public/dashboard.html inside a standalone Android WebView app
// (dashboard-app/) that connects to FreverS over http://127.0.0.1:3000 or LAN.
//
// Usage: node scripts/build-dashboard-apk.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { addFileToApkZip } from './apk-zip.mjs';
import { alignApk, verifyApkAlignment } from './zipalign.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(root, 'dashboard-app');
const analysisDir = path.join(root, 'analysis');
const outDir = path.join(root, 'output');
const workDir = path.join(analysisDir, 'dashboard-apk-work');
const logFile = path.join(root, 'data', 'logs', 'dashboard-apk.log');
const statusFile = path.join(root, 'data', 'dashboard-apk-status.json');
const keyDir = process.env.FREVERS_KEY_DIR || path.join(os.homedir(), '.frevers');
const OUTPUT_NAME = 'FreverS-Dashboard.apk';

function which(cmd) {
  for (const d of (process.env.PATH || '').split(path.delimiter)) {
    const p = path.join(d, cmd);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
  const out = `${r.stdout || ''}${r.stderr || ''}`.trim();
  if (r.error) throw new Error(`${cmd}: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${cmd} exited ${r.status}: ${out.split('\n').slice(-8).join(' | ')}`);
  return out;
}

function md5(file) {
  const hash = crypto.createHash('md5');
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(1 << 20);
  let n;
  while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) hash.update(buf.subarray(0, n));
  fs.closeSync(fd);
  return hash.digest('hex');
}

export function dashboardApkOutputPath(dir = outDir) {
  return path.join(dir, OUTPUT_NAME);
}

export function readDashboardApkStatus(file = statusFile) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return { state: 'never-run', steps: [] };
  }
}

export function syncDashboardAppAssets({ rootDir = root, targetAppDir = appDir } = {}) {
  const srcHtml = path.join(rootDir, 'public', 'dashboard.html');
  const destHtml = path.join(targetAppDir, 'assets', 'dashboard', 'index.html');
  if (!fs.existsSync(srcHtml)) {
    throw new Error(`Missing source dashboard HTML at ${srcHtml}`);
  }
  fs.mkdirSync(path.dirname(destHtml), { recursive: true });
  fs.copyFileSync(srcHtml, destHtml);

  const fallbackIcon = path.join(rootDir, 'public', 'icons', 'frevers-dashboard-icon.png');
  const mipmapDensities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
  let iconsSynced = 0;
  for (const d of mipmapDensities) {
    const destIcon = path.join(targetAppDir, 'res', `mipmap-${d}`, 'ic_launcher.png');
    if (fs.existsSync(destIcon)) {
      iconsSynced += 1;
    } else if (fs.existsSync(fallbackIcon)) {
      fs.mkdirSync(path.dirname(destIcon), { recursive: true });
      fs.copyFileSync(fallbackIcon, destIcon);
      iconsSynced += 1;
    }
  }
  return { htmlSynced: true, iconsSynced };
}

function findAndroidFramework(workTmpDir) {
  if (process.env.FREVERS_ANDROID_JAR && fs.existsSync(process.env.FREVERS_ANDROID_JAR)) {
    return { path: process.env.FREVERS_ANDROID_JAR, isRealJar: process.env.FREVERS_ANDROID_JAR.endsWith('.jar') };
  }
  const sdkHome = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '';
  if (sdkHome && fs.existsSync(path.join(sdkHome, 'platforms'))) {
    const platforms = fs.readdirSync(path.join(sdkHome, 'platforms')).sort().reverse();
    for (const p of platforms) {
      const jar = path.join(sdkHome, 'platforms', p, 'android.jar');
      if (fs.existsSync(jar)) return { path: jar, isRealJar: true };
    }
  }
  const frameworkCandidates = [
    path.join(os.homedir(), '.local', 'share', 'apktool', 'framework', '1.apk'),
    path.join(os.homedir(), 'apktool', 'framework', '1.apk'),
    process.env.PREFIX ? path.join(process.env.PREFIX, 'share', 'aapt2', 'android.jar') : '',
    '/usr/lib/android-sdk/platforms/android-34/android.jar',
    '/usr/lib/android-sdk/platforms/android-33/android.jar'
  ].filter(Boolean);

  for (const c of frameworkCandidates) {
    if (fs.existsSync(c)) {
      return { path: c, isRealJar: c.endsWith('android.jar') };
    }
  }

  // Fallback: extract embedded framework from apktool.jar if available
  const apktoolJarCandidates = [
    path.join(analysisDir, 'tools', 'apktool.jar'),
    process.env.PREFIX ? path.join(process.env.PREFIX, 'share', 'apktool', 'apktool.jar') : ''
  ].filter(Boolean);
  const unzipCmd = which('unzip');
  if (unzipCmd && workTmpDir) {
    for (const jar of apktoolJarCandidates) {
      if (!fs.existsSync(jar)) continue;
      const outFw = path.join(workTmpDir, 'framework-1.apk');
      const r = spawnSync('sh', ['-c', `"${unzipCmd}" -p "${jar}" brut/androlib/android-framework.jar > "${outFw}"`]);
      if (r.status === 0 && fs.existsSync(outFw) && fs.statSync(outFw).size > 1000) {
        return { path: outFw, isRealJar: false };
      }
    }
  }
  return null;
}

export function findDashboardBuildTools(workTmpDir) {
  const local = path.join(analysisDir, 'tools');
  const localJava = path.join(local, 'jre/bin/java');
  const localJavac = path.join(local, 'jre/bin/javac');
  const localKeytool = path.join(local, 'jre/bin/keytool');

  const java = which('java') || (fs.existsSync(localJava) ? localJava : null);
  const javac = which('javac') || (fs.existsSync(localJavac) ? localJavac : null);
  const keytool = which('keytool') || (fs.existsSync(localKeytool) ? localKeytool : null);

  let aapt2 = which('aapt2');
  let d8 = which('d8') ? { kind: 'd8', cmd: which('d8'), args: [] } : null;
  const dxCmd = which('dx');
  if (!d8 && dxCmd) d8 = { kind: 'dx', cmd: dxCmd, args: [] };

  const sdkHome = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '';
  if (sdkHome && fs.existsSync(path.join(sdkHome, 'build-tools'))) {
    const versions = fs.readdirSync(path.join(sdkHome, 'build-tools')).sort().reverse();
    for (const v of versions) {
      if (!aapt2) {
        const candidate = path.join(sdkHome, 'build-tools', v, 'aapt2');
        if (fs.existsSync(candidate)) aapt2 = candidate;
      }
      if (!d8) {
        const candidate = path.join(sdkHome, 'build-tools', v, 'd8');
        if (fs.existsSync(candidate)) d8 = { kind: 'd8', cmd: candidate, args: [] };
      }
    }
  }

  const d8Jar = path.join(local, 'd8.jar');
  if (!d8 && fs.existsSync(d8Jar) && java) {
    d8 = { kind: 'd8', cmd: java, args: ['-cp', d8Jar, 'com.android.tools.r8.D8'] };
  }

  const signerJar = path.join(local, 'signer.jar');
  const apksigner = which('apksigner')
    ? { kind: 'apksigner', cmd: which('apksigner'), args: [] }
    : fs.existsSync(signerJar) && java
      ? { kind: 'uber', cmd: java, args: ['-jar', signerJar] }
      : null;

  const framework = findAndroidFramework(workTmpDir);
  return { java, javac, keytool, aapt2, d8, apksigner, framework };
}

function collectFiles(dir, extFilter, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(full, extFilter, out);
    else if (!extFilter || entry.name.endsWith(extFilter)) out.push(full);
  }
  return out;
}

export function buildDashboardApk({ statusPath = statusFile, logPath = logFile, out = outDir } = {}) {
  const status = { state: 'running', startedAt: new Date().toISOString(), steps: [] };
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  const save = () => fs.writeFileSync(statusPath, JSON.stringify(status, null, 2));
  const log = (m) => fs.appendFileSync(logPath, `${new Date().toISOString()} ${m}\n`);
  const step = (name, fn) => {
    const entry = { name, state: 'running' };
    status.steps.push(entry);
    log(`STEP ${name}: start`);
    save();
    try {
      entry.detail = fn() || '';
      entry.state = 'ok';
      log(`STEP ${name}: ok ${entry.detail}`);
      save();
    } catch (error) {
      entry.state = 'failed';
      entry.detail = error.message;
      status.state = 'failed';
      status.failedStep = name;
      status.finishedAt = new Date().toISOString();
      log(`STEP ${name}: FAILED ${error.message}`);
      save();
      throw error;
    }
  };

  fs.rmSync(dashboardApkOutputPath(out), { force: true });
  try {
    let tools;
    step('sync-assets', () => {
      const res = syncDashboardAppAssets();
      return `synced index.html and ${res.iconsSynced} mipmap icon(s)`;
    });

    step('check-tools', () => {
      fs.rmSync(workDir, { recursive: true, force: true });
      fs.mkdirSync(workDir, { recursive: true });
      tools = findDashboardBuildTools(workDir);
      const missing = [];
      if (!tools.java) missing.push('java');
      if (!tools.javac) missing.push('javac');
      if (!tools.keytool) missing.push('keytool');
      if (!tools.aapt2) missing.push('aapt2');
      if (!tools.d8) missing.push('d8 (or dx)');
      if (!tools.apksigner) missing.push('apksigner');
      if (!tools.framework) missing.push('android-framework (1.apk or android.jar)');
      if (missing.length) {
        throw new Error(
          `missing tools: ${missing.join(', ')}. Termux: pkg install openjdk-21 apktool apksigner d8`
        );
      }
      return `aapt2=${tools.aapt2} dex=${tools.d8.kind} framework=${path.basename(tools.framework.path)}`;
    });

    const resZip = path.join(workDir, 'compiled-res.zip');
    const resApk = path.join(workDir, 'res.apk');
    step('aapt2-compile-link', () => {
      run(tools.aapt2, ['compile', '--dir', path.join(appDir, 'res'), '-o', resZip]);
      run(tools.aapt2, [
        'link',
        '-o', resApk,
        '-I', tools.framework.path,
        '--manifest', path.join(appDir, 'AndroidManifest.xml'),
        '-A', path.join(appDir, 'assets'),
        '-R', resZip,
        '--auto-add-overlay'
      ]);
      return resApk;
    });

    const classesDir = path.join(workDir, 'classes');
    const dexDir = path.join(workDir, 'dex');
    step('compile-dex', () => {
      fs.mkdirSync(classesDir, { recursive: true });
      fs.mkdirSync(dexDir, { recursive: true });
      const javaSrc = path.join(appDir, 'src', 'com', 'frevers', 'dashboard', 'MainActivity.java');
      const javacArgs = ['-source', '1.8', '-target', '1.8', '-d', classesDir];
      if (tools.framework.isRealJar) {
        javacArgs.push('-classpath', tools.framework.path, javaSrc);
      } else {
        javacArgs.push('-sourcepath', `${path.join(appDir, 'src')}${path.delimiter}${path.join(appDir, 'stubs')}`, javaSrc);
      }
      run(tools.javac, javacArgs);
      // Never package compile-only android.* stubs into classes.dex
      fs.rmSync(path.join(classesDir, 'android'), { recursive: true, force: true });

      const appClasses = collectFiles(path.join(classesDir, 'com'), '.class');
      if (!appClasses.length) throw new Error('javac produced no com/frevers/dashboard/*.class files');

      if (tools.d8.kind === 'd8') {
        run(tools.d8.cmd, [...tools.d8.args, '--min-api', '21', '--output', dexDir, ...appClasses]);
      } else {
        run(tools.d8.cmd, ['--dex', `--output=${path.join(dexDir, 'classes.dex')}`, classesDir]);
      }
      const dexFile = path.join(dexDir, 'classes.dex');
      if (!fs.existsSync(dexFile)) throw new Error('DEX compiler produced no classes.dex');
      return `${fs.statSync(dexFile).size} bytes`;
    });

    const unsigned = path.join(workDir, 'unsigned.apk');
    const aligned = path.join(workDir, 'aligned.apk');
    step('package-align', () => {
      const dexBuf = fs.readFileSync(path.join(dexDir, 'classes.dex'));
      addFileToApkZip(resApk, unsigned, 'classes.dex', dexBuf);
      alignApk(unsigned, aligned);
      const check = verifyApkAlignment(aligned);
      if (!check.ok) {
        throw new Error(`Dashboard APK alignment failed: ${check.issues.join('; ')}`);
      }
      return `${check.checkedAligned} aligned entries`;
    });

    const keystore = path.join(keyDir, 'frevers.keystore');
    const passFile = path.join(keyDir, 'keystore.pass');
    step('sign', () => {
      fs.mkdirSync(keyDir, { recursive: true, mode: 0o700 });
      if (!fs.existsSync(keystore) || !fs.existsSync(passFile)) {
        const pass = crypto.randomBytes(18).toString('base64url');
        fs.writeFileSync(passFile, pass, { mode: 0o600 });
        run(tools.keytool, [
          '-genkeypair',
          '-keystore', keystore,
          '-storetype', 'PKCS12',
          '-storepass', pass,
          '-keypass', pass,
          '-alias', 'frevers',
          '-keyalg', 'RSA',
          '-sigalg', 'SHA256withRSA',
          '-keysize', '2048',
          '-validity', '10000',
          '-dname', 'CN=FreverS local'
        ]);
      }

      const pass = fs.readFileSync(passFile, 'utf8').trim();
      fs.mkdirSync(out, { recursive: true });
      const signedTmp = path.join(workDir, 'signed.apk');
      if (tools.apksigner.kind === 'apksigner') {
        run(tools.apksigner.cmd, [
          'sign',
          '--ks', keystore,
          '--ks-pass', `file:${passFile}`,
          '--ks-key-alias', 'frevers',
          '--v1-signing-enabled', 'true',
          '--v2-signing-enabled', 'true',
          '--v3-signing-enabled', 'true',
          '--out', signedTmp,
          aligned
        ]);
        run(tools.apksigner.cmd, ['verify', signedTmp]);
      } else {
        const dir = path.join(workDir, 'signed');
        run(tools.apksigner.cmd, [
          ...tools.apksigner.args,
          '-a', aligned,
          '--ks', keystore,
          '--ksAlias', 'frevers',
          '--ksPass', pass,
          '--ksKeyPass', pass,
          '--allowResign',
          '-o', dir
        ]);
        const f = fs.readdirSync(dir).find((n) => n.endsWith('.apk'));
        if (!f) throw new Error('signer produced no APK');
        fs.copyFileSync(path.join(dir, f), signedTmp);
      }
      fs.copyFileSync(signedTmp, dashboardApkOutputPath(out));
      status.output = OUTPUT_NAME;
      status.md5 = md5(dashboardApkOutputPath(out));
      status.size = fs.statSync(dashboardApkOutputPath(out)).size;
      return `${dashboardApkOutputPath(out)} (${status.size} bytes, md5=${status.md5})`;
    });

    status.state = 'ok';
    status.finishedAt = new Date().toISOString();
    save();
  } catch {
    fs.rmSync(dashboardApkOutputPath(out), { force: true });
  }
  return status;
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const result = buildDashboardApk();
  for (const s of result.steps) console.log(`${s.state.padEnd(7)} ${s.name} ${s.detail || ''}`);
  console.log(result.state === 'ok' ? `OK ${result.md5} output/${result.output}` : `FAILED at step ${result.failedStep}`);
  process.exit(result.state === 'ok' ? 0 : 1);
}
