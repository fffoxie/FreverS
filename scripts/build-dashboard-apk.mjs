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
import { addFileToApkZip, listZipEntryNames, extractZipEntry } from './apk-zip.mjs';
import { alignApk, verifyApkAlignment } from './zipalign.mjs';
import { normalizeDevicePath } from './papk.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(root, 'dashboard-app');
const analysisDir = path.join(root, 'analysis');
const outDir = path.join(root, 'output');
const workDir = path.join(analysisDir, 'dashboard-apk-work');
const logFile = path.join(root, 'data', 'logs', 'dashboard-apk.log');
const statusFile = path.join(root, 'data', 'dashboard-apk-status.json');
const keyDir = process.env.FREVERS_KEY_DIR || path.join(os.homedir(), '.frevers');
const OUTPUT_NAME = 'FreverS-Dashboard.apk';

function which(cmd, pathEnv = process.env.PATH) {
  for (const d of (pathEnv || '').split(path.delimiter)) {
    if (!d) continue;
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

export function validateFrameworkArchive(filePath, sourceLabel = 'Android framework') {
  const normalized = normalizeDevicePath(filePath);
  if (!normalized || !fs.existsSync(normalized)) {
    throw new Error(`${sourceLabel} file does not exist: ${normalized || filePath}`);
  }
  let stat;
  try {
    stat = fs.statSync(normalized);
  } catch (err) {
    throw new Error(`${sourceLabel} cannot be read (${normalized}): ${err.message}`);
  }
  if (!stat.isFile()) {
    throw new Error(`${sourceLabel} is not a regular file: ${normalized}`);
  }
  if (stat.size < 22) {
    throw new Error(`${sourceLabel} is too small to be a valid APK/JAR archive: ${normalized}`);
  }

  let entries;
  try {
    entries = listZipEntryNames(normalized);
  } catch (err) {
    throw new Error(`${sourceLabel} is not a valid ZIP/APK/JAR archive (${normalized}): ${err.message}`);
  }
  if (!entries.includes('resources.arsc')) {
    throw new Error(
      `${sourceLabel} is missing resources.arsc (${normalized}); supply Android SDK android.jar, apktool 1.apk, or /system/framework/framework-res.apk`
    );
  }

  const isRealJar =
    entries.includes('android/app/Activity.class') ||
    entries.some((name) => name.startsWith('android/') && name.endsWith('.class'));

  return {
    path: normalized,
    isRealJar,
    hasResourcesArsc: true,
    kind: isRealJar ? 'android.jar' : 'framework-apk',
    source: sourceLabel
  };
}

function parsePlatformApiLevel(name) {
  const m = String(name).match(/android-(\d+)/i);
  return m ? Number(m[1]) : -1;
}

function sortPlatformDirsDesc(dirs) {
  return [...dirs].sort((a, b) => {
    const diff = parsePlatformApiLevel(b) - parsePlatformApiLevel(a);
    return diff !== 0 ? diff : b.localeCompare(a);
  });
}

export function findApktoolJars({ pathEnv = process.env.PATH, prefix = process.env.PREFIX, home = os.homedir(), extraDirs = [] } = {}) {
  const jars = [];
  const addJar = (candidate) => {
    if (!candidate) return;
    const resolved = path.resolve(candidate);
    if (!jars.includes(resolved) && fs.existsSync(resolved)) {
      try {
        if (fs.statSync(resolved).isFile()) jars.push(resolved);
      } catch {
        // skip unreadable
      }
    }
  };

  const apktoolBin = which('apktool', pathEnv);
  if (apktoolBin) {
    try {
      const binStat = fs.statSync(apktoolBin);
      if (binStat.isFile() && binStat.size < 512 * 1024) {
        const script = fs.readFileSync(apktoolBin, 'utf8');
        const binDir = path.dirname(apktoolBin);
        const parentDir = path.dirname(binDir);
        const matches = script.match(/(?:[^\s"'`=:]+\.jar)/g) || [];
        for (const raw of matches) {
          let expanded = raw
            .replace(/\$\{?PREFIX\}?/g, prefix || parentDir)
            .replace(/\$\{?HOME\}?/g, home)
            .replace(/\$\{?(?:progdir|BINDIR|SCRIPT_DIR)\}?/gi, binDir)
            .replace(/^~\//, `${home}/`);
          if (!path.isAbsolute(expanded)) {
            expanded = path.resolve(binDir, expanded);
          }
          addJar(expanded);
        }
      }
    } catch {
      // ignore unreadable apktool launcher
    }
  }

  const scanDirs = [
    ...extraDirs,
    path.join(analysisDir, 'tools'),
    prefix ? path.join(prefix, 'share', 'apktool') : '',
    prefix ? path.join(prefix, 'share', 'java') : '',
    prefix ? path.join(prefix, 'libexec', 'apktool') : '',
    prefix ? path.join(prefix, 'lib', 'apktool') : '',
    '/usr/share/apktool',
    '/usr/share/java',
    '/usr/local/share/apktool',
    '/usr/local/share/java'
  ].filter(Boolean);

  for (const dir of scanDirs) {
    if (!fs.existsSync(dir)) continue;
    try {
      for (const name of fs.readdirSync(dir)) {
        if (/^apktool.*\.jar$/i.test(name)) {
          addJar(path.join(dir, name));
        }
      }
    } catch {
      // skip unreadable
    }
  }
  return jars;
}

export function findAndroidFramework(workTmpDir, opts = {}) {
  const env = opts.env || process.env;
  const home = opts.homedir || os.homedir();
  const searched = [];

  // 1. Explicit FREVERS_ANDROID_JAR override — strictly validated
  if (env.FREVERS_ANDROID_JAR && env.FREVERS_ANDROID_JAR.trim()) {
    const explicitPath = path.resolve(normalizeDevicePath(env.FREVERS_ANDROID_JAR));
    searched.push(`FREVERS_ANDROID_JAR=${explicitPath}`);
    try {
      const framework = validateFrameworkArchive(explicitPath, 'FREVERS_ANDROID_JAR');
      return { framework, error: null, searched };
    } catch (err) {
      return { framework: null, error: err.message, searched };
    }
  }

  const tryCandidate = (candidatePath, label) => {
    if (!candidatePath) return null;
    searched.push(candidatePath);
    if (!fs.existsSync(candidatePath)) return null;
    try {
      return validateFrameworkArchive(candidatePath, label);
    } catch {
      return null;
    }
  };

  // 2. Android SDK platforms/android-*/android.jar
  const sdkRoots = [
    env.ANDROID_HOME,
    env.ANDROID_SDK_ROOT,
    ...(opts.extraSdkDirs || []),
    path.join(home, 'Android', 'Sdk'),
    '/usr/lib/android-sdk',
    '/opt/android-sdk'
  ].filter(Boolean);

  for (const sdkRoot of [...new Set(sdkRoots)]) {
    const platformsDir = path.join(sdkRoot, 'platforms');
    if (!fs.existsSync(platformsDir)) continue;
    try {
      const platforms = sortPlatformDirsDesc(fs.readdirSync(platformsDir));
      for (const p of platforms) {
        const fw = tryCandidate(path.join(platformsDir, p, 'android.jar'), `Android SDK (${p})`);
        if (fw) return { framework: fw, error: null, searched };
      }
    } catch {
      // skip unreadable SDK directory
    }
  }

  // 3. Apktool installed framework cache (1.apk / 1-*.apk / framework-res.apk)
  const cacheDirs = [
    ...(opts.extraFrameworkDirs || []),
    env.XDG_DATA_HOME ? path.join(env.XDG_DATA_HOME, 'apktool', 'framework') : '',
    path.join(home, '.local', 'share', 'apktool', 'framework'),
    path.join(home, 'apktool', 'framework'),
    path.join(home, '.apktool', 'framework'),
    path.join(home, 'Library', 'apktool', 'framework'),
    env.PREFIX ? path.join(env.PREFIX, 'share', 'apktool', 'framework') : ''
  ].filter(Boolean);

  for (const dir of [...new Set(cacheDirs)]) {
    if (!fs.existsSync(dir)) continue;
    try {
      const entries = fs.readdirSync(dir).sort((a, b) => {
        if (a === '1.apk') return -1;
        if (b === '1.apk') return 1;
        return a.localeCompare(b);
      });
      for (const name of entries) {
        if (/^(?:1(?:[-.].*)?|framework-res)\.apk$/i.test(name)) {
          const fw = tryCandidate(path.join(dir, name), `Apktool framework cache (${name})`);
          if (fw) return { framework: fw, error: null, searched };
        }
      }
    } catch {
      // skip unreadable cache dir
    }
  }

  // 4. Android / Termux system framework APK & local tool locations
  const systemPaths = opts.systemFrameworkPaths || [
    '/system/framework/framework-res.apk',
    '/system_ext/framework/framework-res.apk'
  ];
  const fallbackFiles = [
    ...systemPaths,
    env.PREFIX ? path.join(env.PREFIX, 'share', 'aapt2', 'android.jar') : '',
    path.join(analysisDir, 'tools', 'android.jar'),
    path.join(analysisDir, 'tools', 'framework-1.apk'),
    path.join(root, 'data', 'android.jar'),
    ...(opts.extraFallbackPaths || [])
  ].filter(Boolean);

  for (const candidate of fallbackFiles) {
    const fw = tryCandidate(candidate, `system/local framework (${path.basename(candidate)})`);
    if (fw) return { framework: fw, error: null, searched };
  }

  // 5. Fallback: extract embedded framework from Apktool JAR across 2.x/3.x archive layouts
  const apktoolJars =
    opts.extraApktoolJars ||
    findApktoolJars({ pathEnv: env.PATH, prefix: env.PREFIX, home });

  if (workTmpDir && apktoolJars.length > 0) {
    const layoutMatchers = [
      (name) => name === 'brut/androlib/android-framework.jar',
      (name) => name === 'prebuilt/android-framework.jar',
      (name) => name === 'android-framework.jar',
      (name) => /(?:^|\/)(?:android-framework\.jar|framework-res\.apk|1\.apk)$/i.test(name)
    ];

    for (const jar of apktoolJars) {
      searched.push(`apktool-jar:${jar}`);
      try {
        for (const matcher of layoutMatchers) {
          const outFw = path.join(workTmpDir, 'framework-1.apk');
          fs.rmSync(outFw, { force: true });
          const extracted = extractZipEntry(jar, matcher, outFw);
          if (extracted && fs.existsSync(outFw) && fs.statSync(outFw).size > 1000) {
            try {
              const fw = validateFrameworkArchive(outFw, `embedded ${extracted.name} in ${path.basename(jar)}`);
              return { framework: fw, error: null, searched };
            } catch {
              // keep trying other matchers / jars
            }
          }
        }
      } catch {
        // unreadable or corrupted apktool jar
      }
    }
  }

  return { framework: null, error: null, searched };
}

export function findDashboardBuildTools(workTmpDir, opts = {}) {
  const env = opts.env || process.env;
  const prefix = env.PREFIX || '';
  const local = path.join(analysisDir, 'tools');
  const localJava = path.join(local, 'jre/bin/java');
  const localJavac = path.join(local, 'jre/bin/javac');
  const localKeytool = path.join(local, 'jre/bin/keytool');

  const java = which('java', env.PATH) || (fs.existsSync(localJava) ? localJava : null);
  const javac = which('javac', env.PATH) || (fs.existsSync(localJavac) ? localJavac : null);
  const keytool = which('keytool', env.PATH) || (fs.existsSync(localKeytool) ? localKeytool : null);

  let aapt2 = which('aapt2', env.PATH);
  let d8 = which('d8', env.PATH) ? { kind: 'd8', cmd: which('d8', env.PATH), args: [] } : null;
  const dxCmd = which('dx', env.PATH);
  if (!d8 && dxCmd) d8 = { kind: 'dx', cmd: dxCmd, args: [] };

  const sdkHome = env.ANDROID_HOME || env.ANDROID_SDK_ROOT || '';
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

  const d8JarCandidates = [
    path.join(local, 'd8.jar'),
    prefix ? path.join(prefix, 'share', 'java', 'd8.jar') : '',
    prefix ? path.join(prefix, 'share', 'java', 'r8.jar') : '',
    prefix ? path.join(prefix, 'share', 'dex', 'd8.jar') : ''
  ].filter(Boolean);
  for (const d8Jar of d8JarCandidates) {
    if (!d8 && fs.existsSync(d8Jar) && java) {
      d8 = { kind: 'd8', cmd: java, args: ['-cp', d8Jar, 'com.android.tools.r8.D8'] };
      break;
    }
  }

  const signerJar = path.join(local, 'signer.jar');
  const termuxApksignerJar = prefix ? path.join(prefix, 'share', 'java', 'apksigner.jar') : '';
  const apksigner = which('apksigner', env.PATH)
    ? { kind: 'apksigner', cmd: which('apksigner', env.PATH), args: [] }
    : termuxApksignerJar && fs.existsSync(termuxApksignerJar) && java
      ? { kind: 'apksigner', cmd: java, args: ['-jar', termuxApksignerJar] }
      : fs.existsSync(signerJar) && java
        ? { kind: 'uber', cmd: java, args: ['-jar', signerJar] }
        : null;

  const fwResult = findAndroidFramework(workTmpDir, opts);
  return {
    java,
    javac,
    keytool,
    aapt2,
    d8,
    apksigner,
    framework: fwResult.framework,
    frameworkError: fwResult.error,
    frameworkSearched: fwResult.searched
  };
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

export function buildDashboardApk({ statusPath = statusFile, logPath = logFile, out = outDir, workTmpDir = workDir } = {}) {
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
      fs.rmSync(workTmpDir, { recursive: true, force: true });
      fs.mkdirSync(workTmpDir, { recursive: true });
      tools = findDashboardBuildTools(workTmpDir);

      const missingBinaries = [];
      const missingPkgs = new Set();
      if (!tools.java) { missingBinaries.push('java'); missingPkgs.add('openjdk-21'); }
      if (!tools.javac) { missingBinaries.push('javac'); missingPkgs.add('openjdk-21'); }
      if (!tools.keytool) { missingBinaries.push('keytool'); missingPkgs.add('openjdk-21'); }
      if (!tools.aapt2) { missingBinaries.push('aapt2'); missingPkgs.add('aapt2'); }
      if (!tools.d8) { missingBinaries.push('d8 (or dx)'); missingPkgs.add('d8'); }
      if (!tools.apksigner) { missingBinaries.push('apksigner'); missingPkgs.add('apksigner'); }

      const issues = [];
      if (missingBinaries.length) {
        issues.push(
          `missing build binaries: ${missingBinaries.join(', ')} (Termux install: pkg install -y ${[...missingPkgs].join(' ')})`
        );
      }

      if (tools.frameworkError) {
        issues.push(`invalid FREVERS_ANDROID_JAR: ${tools.frameworkError}`);
      } else if (!tools.framework) {
        issues.push(
          [
            'missing Android framework (1.apk, framework-res.apk, or android.jar).',
            'Note: installing apktool on Termux does not automatically create or bundle a framework APK.',
            'Fix (pick one):',
            '  1) On Android/Termux: apktool if /system/framework/framework-res.apk  (or export FREVERS_ANDROID_JAR=/system/framework/framework-res.apk)',
            '  2) Or point FREVERS_ANDROID_JAR to an Android SDK android.jar: export FREVERS_ANDROID_JAR=/path/to/android.jar',
            '  3) Or set ANDROID_HOME/ANDROID_SDK_ROOT with platforms/android-XX/android.jar, or place 1.apk in ~/.local/share/apktool/framework/1.apk',
            tools.frameworkSearched.length ? `Searched: ${tools.frameworkSearched.slice(0, 8).join(', ')}` : ''
          ].filter(Boolean).join('\n')
        );
      }

      if (issues.length) {
        throw new Error(issues.join('\n'));
      }
      return `aapt2=${tools.aapt2} dex=${tools.d8.kind} framework=${tools.framework.path} (${tools.framework.kind})`;
    });

    const resZip = path.join(workTmpDir, 'compiled-res.zip');
    const resApk = path.join(workTmpDir, 'res.apk');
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

    const classesDir = path.join(workTmpDir, 'classes');
    const dexDir = path.join(workTmpDir, 'dex');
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

    const unsigned = path.join(workTmpDir, 'unsigned.apk');
    const aligned = path.join(workTmpDir, 'aligned.apk');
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
      const signedTmp = path.join(workTmpDir, 'signed.apk');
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
        const dir = path.join(workTmpDir, 'signed');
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
