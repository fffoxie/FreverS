import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createPapk, readStatus, patchAndroidManifest, patchApktoolYml } from '../scripts/papk.mjs';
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
