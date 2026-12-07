import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  createPapk,
  readStatus,
  patchAndroidManifest,
  patchApktoolYml,
  normalizeDevicePath,
  isAllowedPath,
  findGitignoredApks,
  patchAppName,
  patchAppIcon
} from '../scripts/papk.mjs';
import { addFileToApkZip } from '../scripts/apk-zip.mjs';
import { alignApk, verifyApkAlignment } from '../scripts/zipalign.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frevers-papk-'));
const statusPath = path.join(dir, 'status.json');
const logPath = path.join(dir, 'papk.log');

function run(opts) {
  return createPapk({ statusPath, logPath, out: path.join(dir, 'out'), ...opts });
}

test('papk stops at locate-original-apk when the APK is missing without candidates', () => {
  const s = run({ url: 'http://127.0.0.1:8080/', apkPath: path.join(dir, 'missing.apk') });
  assert.equal(s.state, 'failed');
  assert.equal(s.failedStep, 'locate-original-apk');
  assert.equal(readStatus(statusPath).failedStep, 'locate-original-apk');
  assert.ok(s.missingInstruction);
  assert.match(s.missingInstruction, /Copy your Frever APK into/);
});

test('papk detects candidate when file is missing', () => {
  const downloadsDir = path.join(os.homedir(), 'Downloads');
  fs.mkdirSync(downloadsDir, { recursive: true });
  const dummyCandidate = path.join(downloadsDir, 'Frever_4.0.5_test_candidate.apk');
  fs.writeFileSync(dummyCandidate, 'dummy apk content');

  try {
    const s = run({ url: 'http://127.0.0.1:8080/', apkPath: path.join(dir, 'nonexistent.apk') });
    assert.equal(s.state, 'failed');
    assert.equal(s.failedStep, 'locate-original-apk');
    assert.ok(s.candidates && s.candidates.includes(dummyCandidate));
    assert.ok(s.candidateFix && s.candidateFix.includes(dummyCandidate));
  } finally {
    fs.rmSync(dummyCandidate, { force: true });
  }
});

test('papk override env var pointing to missing or non-.apk file fails validation', () => {
  const origEnv = process.env.FREVERS_ORIGINAL_APK;
  try {
    process.env.FREVERS_ORIGINAL_APK = path.join(dir, 'invalid.txt');
    const s = run({ url: 'http://127.0.0.1:8080/' });
    assert.equal(s.state, 'failed');
    assert.equal(s.failedStep, 'locate-original-apk');
    assert.match(s.steps.find((x) => x.name === 'locate-original-apk').detail, /must end in \.apk/);
  } finally {
    if (origEnv !== undefined) process.env.FREVERS_ORIGINAL_APK = origEnv;
    else delete process.env.FREVERS_ORIGINAL_APK;
  }
});

test('papk override env var pointing to out-of-bounds path fails validation', () => {
  const origEnv = process.env.FREVERS_ORIGINAL_APK;
  try {
    process.env.FREVERS_ORIGINAL_APK = '/etc/outside.apk';
    const s = run({ url: 'http://127.0.0.1:8080/' });
    assert.equal(s.state, 'failed');
    assert.equal(s.failedStep, 'locate-original-apk');
    assert.match(s.steps.find((x) => x.name === 'locate-original-apk').detail, /outside allowed/);
  } finally {
    if (origEnv !== undefined) process.env.FREVERS_ORIGINAL_APK = origEnv;
    else delete process.env.FREVERS_ORIGINAL_APK;
  }
});

test('papk rejects a target URL longer than the 36-char literal', () => {
  const s = run({ url: 'http://this-phone-name-is-far-too-long:8080/' });
  assert.equal(s.state, 'failed');
  assert.equal(s.failedStep, 'check-target-url');
  assert.equal(s.steps.at(-1).state, 'failed');
});

test('papk rejects a malformed URL', () => {
  const s = run({ url: 'https://example.com' });
  assert.equal(s.failedStep, 'check-target-url');
});

test('a failed run records no output and no md5', () => {
  const s = run({ url: 'http://127.0.0.1:8080/', apkPath: path.join(dir, 'missing.apk') });
  assert.equal(s.state, 'failed');
  assert.equal(s.output, undefined);
  assert.equal(s.md5, undefined);
  assert.ok(s.finishedAt);
});

test('alignApk uncompresses resources.arsc, 4KB-aligns .so libs, and passes unzip -t', () => {
  const rawApk = path.join(dir, 'raw-unaligned.apk');
  const alignedApk = path.join(dir, 'aligned-out.apk');
  execFileSync('python3', [
    '-c',
    `
import zipfile, sys
with zipfile.ZipFile(sys.argv[1], 'w') as z:
    z.writestr('AndroidManifest.xml', b'manifest-bytes', compress_type=zipfile.ZIP_DEFLATED)
    z.writestr('resources.arsc', b'ARSC' * 256, compress_type=zipfile.ZIP_DEFLATED)
    z.writestr('lib/armeabi-v7a/libil2cpp.so', b'\\x7fELF' + b'A' * 200, compress_type=zipfile.ZIP_STORED)
    z.writestr('assets/bin/Data/test.bin', b'12345', compress_type=zipfile.ZIP_STORED)
`,
    rawApk
  ]);

  const before = verifyApkAlignment(rawApk);
  assert.equal(before.ok, false);
  assert.ok(before.issues.some((x) => x.includes('resources.arsc is compressed')));

  const result = alignApk(rawApk, alignedApk);
  assert.equal(result.uncompressedArsc, true);
  const after = verifyApkAlignment(alignedApk);
  assert.equal(after.ok, true, after.issues.join('; '));

  const unzipOut = execFileSync('unzip', ['-t', alignedApk], { encoding: 'utf8' });
  assert.match(unzipOut, /No errors detected/);
});

test('patchAndroidManifest and patchApktoolYml apply Android 13 / One UI 5.1 fixes', () => {
  const resDir = path.join(dir, 'res');
  fs.mkdirSync(path.join(resDir, 'xml'), { recursive: true });
  fs.writeFileSync(
    path.join(resDir, 'xml', 'network_security_config.xml'),
    '<network-security-config><base-config cleartextTrafficPermitted="false" /></network-security-config>'
  );
  const manifest = `<manifest package="com.FriendFactory.Frever">
  <application android:usesCleartextTraffic="false" android:extractNativeLibs="false" android:testOnly="true" android:isSplitRequired="true" android:networkSecurityConfig="@xml/network_security_config">
    <meta-data android:name="com.android.vending.splits.required" android:value="true"/>
    <activity android:name=".MainActivity"><intent-filter><action android:name="android.intent.action.MAIN"/></intent-filter></activity>
    <receiver android:name=".BootReceiver" android:exported="false"><intent-filter><action android:name="android.intent.action.BOOT_COMPLETED"/></intent-filter></receiver>
  </application>
</manifest>`;

  const patched = patchAndroidManifest(manifest, { resDir });
  assert.match(patched, /android:usesCleartextTraffic="true"/);
  assert.match(patched, /android:extractNativeLibs="false"/);
  assert.doesNotMatch(patched, /android:testOnly/);
  assert.doesNotMatch(patched, /android:isSplitRequired/);
  assert.doesNotMatch(patched, /com\.android\.vending\.splits\.required/);
  assert.match(patched, /<activity android:exported="true" android:name="\.MainActivity">/);
  assert.match(patched, /<receiver android:name="\.BootReceiver" android:exported="false">/);

  const nscAfter = fs.readFileSync(path.join(resDir, 'xml', 'network_security_config.xml'), 'utf8');
  assert.match(nscAfter, /cleartextTrafficPermitted="true"/);

  const yml = patchApktoolYml('version: 2.9.3\ndoNotCompress:\n- png\n');
  assert.match(yml, /- resources\.arsc/);
  assert.match(yml, /- so/);
});

test('papk rejects renamed XAPK split bundles cleanly', () => {
  const fakeXapk = path.join(dir, 'renamed_xapk.apk');
  execFileSync('python3', [
    '-c',
    `
import zipfile, sys
with zipfile.ZipFile(sys.argv[1], 'w') as z:
    z.writestr('manifest.json', b'{"package_name":"com.FriendFactory.Frever"}')
    z.writestr('com.FriendFactory.Frever.apk', b'dummy')
`,
    fakeXapk
  ]);
  const s = run({ url: 'http://127.0.0.1:8080/', apkPath: fakeXapk });
  assert.equal(s.state, 'failed');
  assert.equal(s.failedStep, 'locate-original-apk');
  assert.match(s.steps.find((x) => x.name === 'locate-original-apk').detail, /XAPK split bundle/);
});

test('normalizeDevicePath and isAllowedPath handle emulated/0 and storage paths', () => {
  assert.equal(
    normalizeDevicePath('emulated/0/Download/Frever_4.0.5_APKPure.apk'),
    '/storage/emulated/0/Download/Frever_4.0.5_APKPure.apk'
  );
  assert.equal(
    normalizeDevicePath('"/emulated/0/Download/Frever_4.0.5_APKPure.apk"'),
    '/storage/emulated/0/Download/Frever_4.0.5_APKPure.apk'
  );
  assert.equal(
    normalizeDevicePath('storage/emulated/0/Download/test.apk'),
    '/storage/emulated/0/Download/test.apk'
  );
  assert.equal(
    normalizeDevicePath('sdcard/Download/test.apk'),
    '/sdcard/Download/test.apk'
  );
  assert.equal(isAllowedPath('emulated/0/Download/Frever_4.0.5_APKPure.apk'), true);
  assert.equal(isAllowedPath('/storage/emulated/0/Download/Frever_4.0.5_APKPure.apk'), true);
});

test('findGitignoredApks finds APKPure APK and ignores output/dashboard APKs', () => {
  const extra = path.join(dir, 'gitignored-apks');
  fs.mkdirSync(extra, { recursive: true });
  const orig = path.join(extra, 'Frever_4.0.5_APKPure.apk');
  const outApk = path.join(extra, 'Frever_4.0.5_FreverS.apk');
  const dashApk = path.join(extra, 'FreverS-Dashboard.apk');
  fs.writeFileSync(orig, 'orig');
  fs.writeFileSync(outApk, 'out');
  fs.writeFileSync(dashApk, 'dash');

  const found = findGitignoredApks({ extraDirs: [extra] });
  assert.ok(found.includes(orig));
  assert.ok(!found.includes(outApk));
  assert.ok(!found.includes(dashApk));
});

test('patchAppIcon replaces decoded launcher icons across densities and strips adaptive XML', () => {
  const decoded = path.join(dir, 'decoded-icon-test');
  fs.mkdirSync(path.join(decoded, 'res', 'mipmap-xxxhdpi'), { recursive: true });
  fs.mkdirSync(path.join(decoded, 'res', 'mipmap-xxhdpi'), { recursive: true });
  fs.mkdirSync(path.join(decoded, 'res', 'mipmap-anydpi-v26'), { recursive: true });
  fs.writeFileSync(
    path.join(decoded, 'AndroidManifest.xml'),
    '<manifest><application android:icon="@mipmap/app_icon" android:roundIcon="@mipmap/app_icon_round"></application></manifest>'
  );
  fs.writeFileSync(path.join(decoded, 'res', 'mipmap-xxxhdpi', 'app_icon.png'), 'old-png');
  fs.writeFileSync(path.join(decoded, 'res', 'mipmap-xxhdpi', 'app_icon.webp'), 'old-webp');
  fs.writeFileSync(path.join(decoded, 'res', 'mipmap-anydpi-v26', 'app_icon.xml'), '<adaptive-icon/>');

  const res = patchAppIcon(decoded);
  assert.equal(res.patched, true);
  assert.equal(res.replaced, 2);
  assert.equal(res.removedAdaptiveXml, 1);
  assert.equal(fs.existsSync(path.join(decoded, 'res', 'mipmap-anydpi-v26', 'app_icon.xml')), false);
  assert.equal(fs.existsSync(path.join(decoded, 'res', 'mipmap-xxhdpi', 'app_icon.webp')), false);
  assert.equal(fs.existsSync(path.join(decoded, 'res', 'mipmap-xxhdpi', 'app_icon.png')), true);
  const pngSig = fs.readFileSync(path.join(decoded, 'res', 'mipmap-xxxhdpi', 'app_icon.png')).subarray(0, 4);
  assert.deepEqual(pngSig, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
});

test('addFileToApkZip inserts classes.dex cleanly and passes alignApk + unzip -t', () => {
  const baseApk = path.join(dir, 'base-res.apk');
  const withDexApk = path.join(dir, 'with-dex.apk');
  const alignedApk = path.join(dir, 'with-dex-aligned.apk');
  execFileSync('python3', [
    '-c',
    `
import zipfile, sys
with zipfile.ZipFile(sys.argv[1], 'w') as z:
    z.writestr('AndroidManifest.xml', b'manifest', compress_type=zipfile.ZIP_DEFLATED)
    z.writestr('resources.arsc', b'ARSC' * 64, compress_type=zipfile.ZIP_STORED)
`,
    baseApk
  ]);

  addFileToApkZip(baseApk, withDexApk, 'classes.dex', Buffer.from('dex\n035\0test-dex'));
  alignApk(withDexApk, alignedApk);
  const verify = verifyApkAlignment(alignedApk);
  assert.equal(verify.ok, true, verify.issues.join('; '));
  const unzipOut = execFileSync('unzip', ['-t', alignedApk], { encoding: 'utf8' });
  assert.match(unzipOut, /classes\.dex/);
  assert.match(unzipOut, /No errors detected/);
});

test('patchAndroidManifest creates network_security_config.xml when absent', () => {
  const nscDir = path.join(dir, 'decoded-no-nsc');
  const resDir = path.join(nscDir, 'res');
  fs.mkdirSync(resDir, { recursive: true });
  const patched = patchAndroidManifest('<manifest><application android:label="Frever"></application></manifest>', { resDir });
  assert.match(patched, /android:networkSecurityConfig="@xml\/network_security_config"/);
  const nscXml = fs.readFileSync(path.join(resDir, 'xml', 'network_security_config.xml'), 'utf8');
  assert.match(nscXml, /cleartextTrafficPermitted="true"/);
  assert.match(nscXml, /certificates src="user"/);
});

test('patchAppName updates AndroidManifest.xml and strings.xml to FreverS', () => {
  const decoded = path.join(dir, 'decoded-name-test');
  fs.mkdirSync(path.join(decoded, 'res', 'values'), { recursive: true });
  fs.mkdirSync(path.join(decoded, 'res', 'values-es'), { recursive: true });
  fs.writeFileSync(
    path.join(decoded, 'AndroidManifest.xml'),
    '<manifest><application android:label="@string/app_name"><activity android:name=".Main" android:label="Frever"/></application></manifest>'
  );
  fs.writeFileSync(
    path.join(decoded, 'res', 'values', 'strings.xml'),
    '<resources><string name="app_name">Frever</string></resources>'
  );
  fs.writeFileSync(
    path.join(decoded, 'res', 'values-es', 'strings.xml'),
    '<resources><string name="app_name">Frever</string></resources>'
  );

  const res = patchAppName(decoded, 'FreverS');
  assert.equal(res.patched, true);
  assert.equal(res.updatedStrings, 2);
  const xml = fs.readFileSync(path.join(decoded, 'AndroidManifest.xml'), 'utf8');
  assert.match(xml, /<application android:label="FreverS">/);
  assert.match(xml, /<activity android:name="\.Main" android:label="FreverS"\/>/);
  const sEn = fs.readFileSync(path.join(decoded, 'res', 'values', 'strings.xml'), 'utf8');
  assert.match(sEn, /<string name="app_name">FreverS<\/string>/);
});
