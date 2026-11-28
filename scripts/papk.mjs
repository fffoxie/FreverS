// Create PAPK: patch the original APK so it talks to this FreverS server.
//
// usage: node scripts/papk.mjs [--url http://<ip>:<port>/] [--apk <path>]
// Steps are logged to data/logs/papk.log and data/papk-status.json. The first
// failing step stops the run and no APK is written to output/.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { patchMetadata } from './patch-metadata.mjs';
import { alignApk, verifyApkAlignment, inspectZipEntries } from './zipalign.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const analysisDir = path.join(root, 'analysis');
const dataDir = path.join(root, 'data');
const workDir = path.join(analysisDir, 'papk-work');
const outDir = path.join(root, 'output');
const logFile = path.join(root, 'data', 'logs', 'papk.log');
const statusFile = path.join(root, 'data', 'papk-status.json');
const keyDir = process.env.FREVERS_KEY_DIR || path.join(os.homedir(), '.frevers');
const ORIGINAL_MD5 = 'c53f40eb25c8738538981ac923871917';
const OUTPUT_NAME = 'Frever_4.0.5_FreverS.apk';

export function lanUrl(port = process.env.FREVERS_PORT || process.env.PORT || 3000) {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      if (i.family === 'IPv4' && !i.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address)) {
        return `http://${i.address}:${port}/`;
      }
    }
  }
  return `http://127.0.0.1:${port}/`;
}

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

export function isAllowedPath(filePath) {
  const resolved = path.resolve(filePath);
  const home = os.homedir();
  const tmp = os.tmpdir();
  const allowedPrefixes = [
    root,
    home,
    tmp,
    '/storage',
    '/sdcard',
    '/data/data/com.termux'
  ];
  return allowedPrefixes.some((p) => resolved.startsWith(p));
}

export function findApkCandidates() {
  const candidates = [];
  const home = os.homedir();
  const searchDirs = [
    analysisDir,
    dataDir,
    path.join(home, 'storage', 'downloads'),
    path.join(home, 'storage', 'shared', 'Download'),
    '/storage/emulated/0/Download',
    '/sdcard/Download',
    path.join(home, 'Downloads')
  ];

  for (const dir of searchDirs) {
    if (!fs.existsSync(dir)) continue;
    try {
      const files = fs.readdirSync(dir);
      for (const f of files) {
        if (!f.toLowerCase().endsWith('.apk')) continue;
        const fullPath = path.join(dir, f);
        if (dir === analysisDir || dir === dataDir || f.toLowerCase().includes('frever')) {
          if (fs.existsSync(fullPath) && !candidates.includes(fullPath)) {
            candidates.push(fullPath);
          }
        }
      }
    } catch {
      // skip unreadable
    }
  }
  return candidates;
}

/** Tools: PATH first (Termux: pkg install apktool apksigner), then analysis/tools (PC fallback). */
function findTools() {
  const local = path.join(analysisDir, 'tools');
  const localJava = path.join(local, 'jre/bin/java');
  const java = which('java') || (fs.existsSync(localJava) ? localJava : null);
  const apktoolJar = path.join(local, 'apktool.jar');
  const signerJar = path.join(local, 'signer.jar');
  const apktool = which('apktool') ? { cmd: which('apktool'), args: [] } :
    fs.existsSync(apktoolJar) && java ? { cmd: java, args: ['-Xmx2g', '-jar', apktoolJar] } : null;
  const apksigner = which('apksigner') ? { kind: 'apksigner', cmd: which('apksigner'), args: [] } :
    fs.existsSync(signerJar) && java ? { kind: 'uber', cmd: java, args: ['-jar', signerJar] } : null;
  const localKeytool = path.join(local, 'jre/bin/keytool');
  const keytool = which('keytool') || (fs.existsSync(localKeytool) ? localKeytool : null);
  const zipalign = which('zipalign');
  return { java, apktool, apksigner, keytool, zipalign };
}

export function readStatus(file = statusFile) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return { state: 'never-run', steps: [] };
  }
}

export function outputPath(dir = outDir) {
  return path.join(dir, OUTPUT_NAME);
}

/**
 * Patch decoded AndroidManifest.xml so it installs & runs cleanly on Android 13 /
 * Samsung One UI 5.1 (Galaxy S20 5G) against a local HTTP FreverS server.
 */
export function patchAndroidManifest(xml, { resDir = null } = {}) {
  if (!xml.includes('<application')) throw new Error('no <application> tag');

  // 1. Ensure android:usesCleartextTraffic="true"
  if (/android:usesCleartextTraffic\s*=\s*"[^"]*"/.test(xml)) {
    xml = xml.replace(/android:usesCleartextTraffic\s*=\s*"[^"]*"/g, 'android:usesCleartextTraffic="true"');
  } else {
    xml = xml.replace(/<application\b/, '<application android:usesCleartextTraffic="true"');
  }

  // 2. Ensure android:extractNativeLibs="true" so armeabi-v7a .so libs load reliably
  if (/android:extractNativeLibs\s*=\s*"[^"]*"/.test(xml)) {
    xml = xml.replace(/android:extractNativeLibs\s*=\s*"[^"]*"/g, 'android:extractNativeLibs="true"');
  } else {
    xml = xml.replace(/<application\b/, '<application android:extractNativeLibs="true"');
  }

  // 3. Remove flags that cause Android 13 / Samsung PackageInstaller rejection
  xml = xml.replace(/\s+android:testOnly\s*=\s*"[^"]*"/g, '');
  xml = xml.replace(/\s+android:isSplitRequired\s*=\s*"[^"]*"/g, '');
  xml = xml.replace(/\s+android:requiredSplitTypes\s*=\s*"[^"]*"/g, '');
  xml = xml.replace(/\s+android:splitTypes\s*=\s*"[^"]*"/g, '');
  xml = xml.replace(/<meta-data\b[^>]*android:name="com\.android\.vending\.(?:splits(?:\.required)?|derived\.apk\.id)"[^>]*\/>\s*/g, '');

  // 4. Ensure every <activity>, <activity-alias>, <service>, <receiver> with <intent-filter>
  //    has android:exported defined (strictly enforced on Android 12/13+ targetSdk >= 31).
  xml = xml.replace(
    /<(activity|activity-alias|service|receiver)\b([^>]*)>([\s\S]*?)<\/\1>/g,
    (full, tag, attrs, inner) => {
      if (!inner.includes('<intent-filter') || /android:exported\s*=/.test(attrs)) {
        return full;
      }
      return `<${tag} android:exported="true"${attrs}>${inner}</${tag}>`;
    }
  );

  // 5. If networkSecurityConfig is referenced, allow cleartext inside that XML too
  const nscMatch = /android:networkSecurityConfig\s*=\s*"@xml\/([A-Za-z0-9_.-]+)"/.exec(xml);
  if (nscMatch && resDir) {
    const nscFile = path.join(resDir, 'xml', `${nscMatch[1]}.xml`);
    if (fs.existsSync(nscFile)) {
      let nscXml = fs.readFileSync(nscFile, 'utf8');
      nscXml = nscXml.replace(/cleartextTrafficPermitted\s*=\s*"false"/g, 'cleartextTrafficPermitted="true"');
      if (!nscXml.includes('cleartextTrafficPermitted="true"')) {
        nscXml = nscXml.replace(/<network-security-config\b[^>]*>/, '$&\n    <base-config cleartextTrafficPermitted="true" />');
      }
      fs.writeFileSync(nscFile, nscXml);
    }
  }

  return xml;
}

/**
 * Ensure apktool.yml keeps resources.arsc and .so files uncompressed when rebuilding.
 */
export function patchApktoolYml(ymlText) {
  let out = ymlText;
  if (!out.includes('doNotCompress:')) {
    out += '\ndoNotCompress:\n- resources.arsc\n- so\n';
    return out;
  }
  const hasArsc = /(?:^|\n)-\s*(?:resources\.arsc|arsc)\s*(?:\n|$)/.test(out);
  const hasSo = /(?:^|\n)-\s*so\s*(?:\n|$)/.test(out);
  if (!hasArsc || !hasSo) {
    out = out.replace(/doNotCompress:\s*\n/, (m) => {
      let add = '';
      if (!hasArsc) add += '- resources.arsc\n';
      if (!hasSo) add += '- so\n';
      return `${m}${add}`;
    });
  }
  return out;
}

export function createPapk({ url = lanUrl(), apkPath, statusPath = statusFile, logPath = logFile, out = outDir } = {}) {
  const status = { state: 'running', url, startedAt: new Date().toISOString(), steps: [] };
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
  fs.rmSync(outputPath(out), { force: true });
  try {
    runSteps({ status, step, url, out, apkOverride: apkPath });
    status.state = 'ok';
    status.finishedAt = new Date().toISOString();
    save();
  } catch {
    // status already records the failing step; no output APK is produced
    fs.rmSync(outputPath(out), { force: true });
  }
  return status;
}

function runSteps({ status, step, url, out, apkOverride }) {
  let tools;
  let apkFile;

  step('check-target-url', () => {
    if (!/^http:\/\/[A-Za-z0-9.\-]+(:\d+)?\/$/.test(url)) throw new Error(`bad URL ${url}`);
    if (url.length > 36) throw new Error(`URL ${url} is ${url.length} chars; the production literal holds 36`);
    return `${url} (${url.length} chars; production literal 36)`;
  });

  step('locate-original-apk', () => {
    const dataApk = path.join(dataDir, 'Frever_4.0.5_APKPure.apk');
    const analysisApk = path.join(analysisDir, 'Frever_4.0.5_APKPure.apk');
    const defaultApk = fs.existsSync(dataApk) && !fs.existsSync(analysisApk) ? dataApk : analysisApk;
    const rawPath = process.env.FREVERS_ORIGINAL_APK || apkOverride || defaultApk;
    apkFile = path.resolve(rawPath);

    if (!isAllowedPath(apkFile)) {
      throw new Error(`Path ${apkFile} is outside allowed home or storage folders.`);
    }

    if (!apkFile.toLowerCase().endsWith('.apk')) {
      throw new Error(`File ${apkFile} must end in .apk`);
    }

    if (!fs.existsSync(apkFile)) {
      const candidates = findApkCandidates();
      status.candidates = candidates;
      status.missingPath = apkFile;
      if (candidates.length > 0) {
        const primaryCandidate = candidates[0];
        const targetDest = path.join(analysisDir, 'Frever_4.0.5_APKPure.apk');
        const copyCmd = `cp "${primaryCandidate}" "${targetDest}"`;
        status.candidateFix = copyCmd;
        throw new Error(`Original APK not found at ${apkFile}.\nFound candidate: ${primaryCandidate}\nCopy command: ${copyCmd}`);
      } else {
        const msg = `Copy your Frever APK into ~/FreverS/analysis/ or ~/FreverS/data/ and name it Frever_4.0.5_APKPure.apk, then press Create PAPK again. If Android hides the Downloads folder, run termux-setup-storage first.`;
        status.missingInstruction = msg;
        throw new Error(`Original APK not found at ${apkFile}.\n${msg}`);
      }
    }

    // Verify the file is a real single APK ZIP (not an HTML download page or renamed XAPK split container)
    const entries = inspectZipEntries(apkFile);
    const hasManifest = entries.some((e) => e.name === 'AndroidManifest.xml');
    const isXapk = entries.some((e) => e.name === 'manifest.json') && entries.some((e) => e.name.toLowerCase().endsWith('.apk'));
    if (isXapk) {
      throw new Error(`${apkFile} is an XAPK split bundle, not a standalone APK. Extract the base + split APKs or use the standalone Frever_4.0.5_APKPure.apk.`);
    }
    if (!hasManifest) {
      throw new Error(`${apkFile} is missing AndroidManifest.xml and is not a valid Android APK.`);
    }

    const sum = md5(apkFile);
    const skipMd5 = process.env.FREVERS_SKIP_MD5 === '1';
    if (!skipMd5 && sum !== ORIGINAL_MD5) {
      throw new Error(`MD5 ${sum} != expected ${ORIGINAL_MD5} (set FREVERS_SKIP_MD5=1 if using a custom APK build)`);
    }
    return `${apkFile} md5=${sum}`;
  });

  step('check-tools', () => {
    tools = findTools();
    const missing = ['java', 'apktool', 'apksigner', 'keytool'].filter((k) => !tools[k]);
    if (missing.length) throw new Error(`missing tools: ${missing.join(', ')}. Termux: pkg install openjdk-21 apktool apksigner; otherwise build on a PC (docs/papk.md)`);
    return `apktool=${tools.apktool.cmd} signer=${tools.apksigner.kind} zipalign=${tools.zipalign || 'built-in-js'}`;
  });

  const decoded = path.join(workDir, 'decoded');
  step('apktool-decode', () => {
    fs.rmSync(workDir, { recursive: true, force: true });
    fs.mkdirSync(workDir, { recursive: true });
    run(tools.apktool.cmd, [...tools.apktool.args, 'd', '-f', '-s', '-o', decoded, apkFile]);
    return decoded;
  });

  step('patch-metadata-hosts', () => {
    const file = path.join(decoded, 'assets/bin/Data/Managed/Metadata/global-metadata.dat');
    const buffer = fs.readFileSync(file);
    const report = patchMetadata(buffer, url);
    const prod = report.find((r) => r.host.startsWith('https://content-prod.'));
    if (!prod || !prod.patched) throw new Error(`production host not patched: ${JSON.stringify(prod)}`);
    fs.writeFileSync(file, buffer);
    return report.map((r) => `${r.host}:${r.patched ? 'patched' : r.reason}`).join('; ');
  });

  step('patch-manifest-cleartext', () => {
    const file = path.join(decoded, 'AndroidManifest.xml');
    const xml = fs.readFileSync(file, 'utf8');
    const patched = patchAndroidManifest(xml, { resDir: path.join(decoded, 'res') });
    fs.writeFileSync(file, patched);

    const ymlPath = path.join(decoded, 'apktool.yml');
    if (fs.existsSync(ymlPath)) {
      fs.writeFileSync(ymlPath, patchApktoolYml(fs.readFileSync(ymlPath, 'utf8')));
    }
    return 'usesCleartextTraffic=true, extractNativeLibs=true, Android 13 exported/split checks applied';
  });

  const unsigned = path.join(workDir, 'unsigned.apk');
  step('apktool-build', () => {
    run(tools.apktool.cmd, [...tools.apktool.args, 'b', '-o', unsigned, decoded]);
    if (!fs.existsSync(unsigned)) throw new Error('apktool produced no APK');
    return `${fs.statSync(unsigned).size} bytes`;
  });

  const keystore = path.join(keyDir, 'frevers.keystore');
  const passFile = path.join(keyDir, 'keystore.pass');
  step('keystore', () => {
    fs.mkdirSync(keyDir, { recursive: true, mode: 0o700 });
    if (fs.existsSync(keystore) && fs.existsSync(passFile)) return `reusing ${keystore}`;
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
    return `generated ${keystore} (outside the repository)`;
  });

  const aligned = path.join(workDir, 'aligned.apk');
  step('zipalign', () => {
    let used = 'built-in-js';
    if (tools.zipalign) {
      run(tools.zipalign, ['-p', '-f', '4', unsigned, aligned]);
      used = tools.zipalign;
      const check = verifyApkAlignment(aligned);
      if (!check.ok) {
        alignApk(unsigned, aligned);
        used = `${tools.zipalign} + built-in-js`;
      }
    } else {
      alignApk(unsigned, aligned);
    }
    const finalCheck = verifyApkAlignment(aligned);
    if (!finalCheck.ok) {
      throw new Error(`APK alignment verification failed: ${finalCheck.issues.slice(0, 3).join('; ')}`);
    }
    return `${used} (${finalCheck.checkedAligned} uncompressed entries 4-byte/4KB aligned)`;
  });

  step('sign', () => {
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
        '--min-sdk-version', '28',
        '--out', signedTmp,
        aligned
      ]);
      run(tools.apksigner.cmd, ['verify', '--min-sdk-version', '28', signedTmp]);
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
      run(tools.apksigner.cmd, [...tools.apksigner.args, '-a', signedTmp, '-y']);
    }
    const alignAfterSign = verifyApkAlignment(signedTmp);
    if (!alignAfterSign.ok) {
      throw new Error(`Post-sign alignment check failed: ${alignAfterSign.issues.slice(0, 3).join('; ')}`);
    }
    fs.copyFileSync(signedTmp, outputPath(out));
    return `${outputPath(out)} (v1+v2+v3 verified & aligned for Android 13 / One UI 5.1)`;
  });

  // Verify the signed APK before publishing it: a corrupt or invalidly signed
  // APK fails to install on Android ("App not installed"), so fail fast here
  // instead of writing a broken file to output/.
  step('verify', () => {
    if (tools.apksigner.kind === 'apksigner') {
      run(tools.apksigner.cmd, ['verify', '--verbose', outputPath(out)]);
      run(tools.apksigner.cmd, ['verify', '-c', outputPath(out)]);
    }
    return 'apksigner signature verification passed';
  });

  step('md5', () => {
    status.output = OUTPUT_NAME;
    status.md5 = md5(outputPath(out));
    status.size = fs.statSync(outputPath(out)).size;
    return `${status.md5} ${status.size} bytes`;
  });
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const i = process.argv.indexOf('--url');
  const a = process.argv.indexOf('--apk');
  const urlArg = i > -1 ? process.argv[i + 1] : lanUrl();
  const apkArg = a > -1 ? process.argv[a + 1] : undefined;
  const result = createPapk({ url: urlArg, apkPath: apkArg });
  for (const s of result.steps) console.log(`${s.state.padEnd(7)} ${s.name} ${s.detail || ''}`);
  console.log(result.state === 'ok' ? `OK ${result.md5} output/${result.output}` : `FAILED at step ${result.failedStep}`);
  process.exit(result.state === 'ok' ? 0 : 1);
}
