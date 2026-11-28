// Pure-Node.js Android APK zipalign (-p 4) and alignment verifier.
//
// Ensures:
//   - resources.arsc is stored uncompressed (STORE, method 0) and 4-byte aligned
//   - every uncompressed .so library is 4096-byte page aligned (-p)
//   - every other uncompressed entry is 4-byte aligned
//
// Required for Android 11–13 (API 30–34) and Samsung One UI 5.1 PackageInstaller
// even when the external `zipalign` binary is not installed in Termux.
import fs from 'node:fs';
import zlib from 'node:zlib';

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;
const DD_SIG = 0x08074b50;
const ANDROID_ALIGN_EXTRA_ID = 0xd935;
const COPY_BUF_SIZE = 1024 * 1024;

function findEocd(fd, fileSize) {
  const minOffset = Math.max(0, fileSize - 65557);
  const scanLen = fileSize - minOffset;
  const buf = Buffer.alloc(scanLen);
  fs.readSync(fd, buf, 0, scanLen, minOffset);
  for (let i = scanLen - 22; i >= 0; i -= 1) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      const commentLen = buf.readUInt16LE(i + 20);
      if (minOffset + i + 22 + commentLen === fileSize) {
        return {
          offset: minOffset + i,
          diskNum: buf.readUInt16LE(i + 4),
          cdDisk: buf.readUInt16LE(i + 6),
          entriesOnDisk: buf.readUInt16LE(i + 8),
          totalEntries: buf.readUInt16LE(i + 10),
          cdSize: buf.readUInt32LE(i + 12),
          cdOffset: buf.readUInt32LE(i + 16),
          comment: buf.subarray(i + 22, i + 22 + commentLen)
        };
      }
    }
  }
  throw new Error('Not a valid ZIP/APK archive (EOCD record not found)');
}

function parseCentralDirectory(fd, eocd) {
  if (eocd.cdOffset === 0xffffffff || eocd.totalEntries === 0xffff) {
    throw new Error('ZIP64 APKs are not supported by built-in aligner');
  }
  const cdBuf = Buffer.alloc(eocd.cdSize);
  fs.readSync(fd, cdBuf, 0, eocd.cdSize, eocd.cdOffset);
  const entries = [];
  let pos = 0;
  for (let i = 0; i < eocd.totalEntries; i += 1) {
    if (pos + 46 > cdBuf.length || cdBuf.readUInt32LE(pos) !== CD_SIG) {
      throw new Error(`Corrupt Central Directory entry at index ${i}`);
    }
    const nameLen = cdBuf.readUInt16LE(pos + 28);
    const extraLen = cdBuf.readUInt16LE(pos + 30);
    const commentLen = cdBuf.readUInt16LE(pos + 32);
    const headerEnd = pos + 46 + nameLen + extraLen + commentLen;
    if (headerEnd > cdBuf.length) {
      throw new Error(`Truncated Central Directory entry at index ${i}`);
    }
    const nameBuf = cdBuf.subarray(pos + 46, pos + 46 + nameLen);
    const extraBuf = cdBuf.subarray(pos + 46 + nameLen, pos + 46 + nameLen + extraLen);
    const commentBuf = cdBuf.subarray(pos + 46 + nameLen + extraLen, headerEnd);
    entries.push({
      rawCdHeader: Buffer.from(cdBuf.subarray(pos, pos + 46)),
      flags: cdBuf.readUInt16LE(pos + 8),
      method: cdBuf.readUInt16LE(pos + 10),
      crc32: cdBuf.readUInt32LE(pos + 16),
      compSize: cdBuf.readUInt32LE(pos + 20),
      uncompSize: cdBuf.readUInt32LE(pos + 24),
      localHeaderOffset: cdBuf.readUInt32LE(pos + 42),
      name: nameBuf.toString('utf8'),
      nameBuf: Buffer.from(nameBuf),
      extraBuf: Buffer.from(extraBuf),
      commentBuf: Buffer.from(commentBuf)
    });
    pos = headerEnd;
  }
  return entries;
}

function stripAlignmentExtra(extraBuf) {
  if (!extraBuf || extraBuf.length === 0) return Buffer.alloc(0);
  const parts = [];
  let pos = 0;
  while (pos + 4 <= extraBuf.length) {
    const id = extraBuf.readUInt16LE(pos);
    const size = extraBuf.readUInt16LE(pos + 2);
    if (pos + 4 + size > extraBuf.length) {
      // Unstructured trailing padding bytes: stop preserving raw padding
      break;
    }
    if (id !== ANDROID_ALIGN_EXTRA_ID) {
      parts.push(extraBuf.subarray(pos, pos + 4 + size));
    }
    pos += 4 + size;
  }
  return parts.length > 0 ? Buffer.concat(parts) : Buffer.alloc(0);
}

function copyRange(inFd, inOffset, length, outFd, outOffset) {
  const buf = Buffer.alloc(Math.min(COPY_BUF_SIZE, Math.max(1, length)));
  let remaining = length;
  let readAt = inOffset;
  let writeAt = outOffset;
  while (remaining > 0) {
    const chunk = Math.min(buf.length, remaining);
    const n = fs.readSync(inFd, buf, 0, chunk, readAt);
    if (n <= 0) throw new Error('Unexpected EOF while copying ZIP payload');
    fs.writeSync(outFd, buf, 0, n, writeAt);
    readAt += n;
    writeAt += n;
    remaining -= n;
  }
  return writeAt;
}

export function alignApk(inputPath, outputPath) {
  const stat = fs.statSync(inputPath);
  const inFd = fs.openSync(inputPath, 'r');
  const tmpOut = `${outputPath}.tmp`;
  const outFd = fs.openSync(tmpOut, 'w');

  let alignedEntries = 0;
  let uncompressedArsc = false;
  try {
    const eocd = findEocd(inFd, stat.size);
    const entries = parseCentralDirectory(inFd, eocd);
    let outPos = 0;

    for (const entry of entries) {
      const lfhFixed = Buffer.alloc(30);
      fs.readSync(inFd, lfhFixed, 0, 30, entry.localHeaderOffset);
      if (lfhFixed.readUInt32LE(0) !== LFH_SIG) {
        throw new Error(`Invalid Local File Header for ${entry.name}`);
      }
      const lfNameLen = lfhFixed.readUInt16LE(26);
      const lfExtraLen = lfhFixed.readUInt16LE(28);
      const lfVar = Buffer.alloc(lfNameLen + lfExtraLen);
      if (lfVar.length > 0) {
        fs.readSync(inFd, lfVar, 0, lfVar.length, entry.localHeaderOffset + 30);
      }
      const lfName = lfVar.subarray(0, lfNameLen);
      const lfExtraClean = stripAlignmentExtra(lfVar.subarray(lfNameLen));
      const lfDataStart = entry.localHeaderOffset + 30 + lfNameLen + lfExtraLen;

      let inflatePayload = null;
      if (entry.name === 'resources.arsc' && entry.method === 8) {
        const compBuf = Buffer.alloc(entry.compSize);
        fs.readSync(inFd, compBuf, 0, entry.compSize, lfDataStart);
        inflatePayload = zlib.inflateRawSync(compBuf);
        entry.method = 0;
        entry.flags &= ~0x08;
        entry.compSize = inflatePayload.length;
        entry.uncompSize = inflatePayload.length;
        lfhFixed.writeUInt16LE(entry.flags, 6);
        lfhFixed.writeUInt16LE(0, 8);
        lfhFixed.writeUInt32LE(entry.crc32, 14);
        lfhFixed.writeUInt32LE(entry.compSize, 18);
        lfhFixed.writeUInt32LE(entry.uncompSize, 22);
        entry.rawCdHeader.writeUInt16LE(entry.flags, 8);
        entry.rawCdHeader.writeUInt16LE(0, 10);
        entry.rawCdHeader.writeUInt32LE(entry.compSize, 20);
        entry.rawCdHeader.writeUInt32LE(entry.uncompSize, 24);
        uncompressedArsc = true;
      }

      if (entry.method === 0 && (entry.flags & 0x08)) {
        // Clear Data Descriptor flag for STORE entries and ensure sizes are written in LFH
        entry.flags &= ~0x08;
        lfhFixed.writeUInt16LE(entry.flags, 6);
        lfhFixed.writeUInt32LE(entry.crc32, 14);
        lfhFixed.writeUInt32LE(entry.compSize, 18);
        lfhFixed.writeUInt32LE(entry.uncompSize, 22);
        entry.rawCdHeader.writeUInt16LE(entry.flags, 8);
      }

      let finalExtra = lfExtraClean;
      const isDir = entry.name.endsWith('/');
      if (entry.method === 0 && !isDir) {
        const align = entry.name.toLowerCase().endsWith('.so') ? 4096 : 4;
        const projectedDataOffset = outPos + 30 + lfNameLen + lfExtraClean.length;
        const rem = projectedDataOffset % align;
        if (rem !== 0) {
          let pad = align - rem;
          if (pad < 4) pad += align;
          const padBuf = Buffer.alloc(pad, 0);
          padBuf.writeUInt16LE(ANDROID_ALIGN_EXTRA_ID, 0);
          padBuf.writeUInt16LE(pad - 4, 2);
          finalExtra = Buffer.concat([lfExtraClean, padBuf]);
        }
        alignedEntries += 1;
      }

      lfhFixed.writeUInt16LE(finalExtra.length, 28);
      const newLocalHeaderOffset = outPos;
      entry.rawCdHeader.writeUInt32LE(newLocalHeaderOffset, 42);

      fs.writeSync(outFd, lfhFixed, 0, lfhFixed.length, outPos);
      outPos += lfhFixed.length;
      if (lfName.length > 0) {
        fs.writeSync(outFd, lfName, 0, lfName.length, outPos);
        outPos += lfName.length;
      }
      if (finalExtra.length > 0) {
        fs.writeSync(outFd, finalExtra, 0, finalExtra.length, outPos);
        outPos += finalExtra.length;
      }

      if (inflatePayload) {
        fs.writeSync(outFd, inflatePayload, 0, inflatePayload.length, outPos);
        outPos += inflatePayload.length;
      } else {
        let payloadPlusDd = entry.compSize;
        if (entry.method !== 0 && (entry.flags & 0x08)) {
          const ddSigBuf = Buffer.alloc(4);
          fs.readSync(inFd, ddSigBuf, 0, 4, lfDataStart + entry.compSize);
          payloadPlusDd += ddSigBuf.readUInt32LE(0) === DD_SIG ? 16 : 12;
        }
        outPos = copyRange(inFd, lfDataStart, payloadPlusDd, outFd, outPos);
      }
    }

    const newCdOffset = outPos;
    for (const entry of entries) {
      fs.writeSync(outFd, entry.rawCdHeader, 0, entry.rawCdHeader.length, outPos);
      outPos += entry.rawCdHeader.length;
      if (entry.nameBuf.length > 0) {
        fs.writeSync(outFd, entry.nameBuf, 0, entry.nameBuf.length, outPos);
        outPos += entry.nameBuf.length;
      }
      if (entry.extraBuf.length > 0) {
        fs.writeSync(outFd, entry.extraBuf, 0, entry.extraBuf.length, outPos);
        outPos += entry.extraBuf.length;
      }
      if (entry.commentBuf.length > 0) {
        fs.writeSync(outFd, entry.commentBuf, 0, entry.commentBuf.length, outPos);
        outPos += entry.commentBuf.length;
      }
    }
    const newCdSize = outPos - newCdOffset;

    const eocdOut = Buffer.alloc(22);
    eocdOut.writeUInt32LE(EOCD_SIG, 0);
    eocdOut.writeUInt16LE(eocd.diskNum, 4);
    eocdOut.writeUInt16LE(eocd.cdDisk, 6);
    eocdOut.writeUInt16LE(entries.length, 8);
    eocdOut.writeUInt16LE(entries.length, 10);
    eocdOut.writeUInt32LE(newCdSize, 12);
    eocdOut.writeUInt32LE(newCdOffset, 16);
    eocdOut.writeUInt16LE(eocd.comment.length, 20);
    fs.writeSync(outFd, eocdOut, 0, eocdOut.length, outPos);
    outPos += eocdOut.length;
    if (eocd.comment.length > 0) {
      fs.writeSync(outFd, eocd.comment, 0, eocd.comment.length, outPos);
      outPos += eocd.comment.length;
    }
  } finally {
    fs.closeSync(inFd);
    fs.closeSync(outFd);
  }

  fs.renameSync(tmpOut, outputPath);
  return { alignedEntries, uncompressedArsc };
}

export function verifyApkAlignment(apkPath) {
  const stat = fs.statSync(apkPath);
  const fd = fs.openSync(apkPath, 'r');
  try {
    const eocd = findEocd(fd, stat.size);
    const entries = parseCentralDirectory(fd, eocd);
    const issues = [];
    let checkedAligned = 0;
    for (const entry of entries) {
      if (entry.name.endsWith('/')) continue;
      if (entry.name === 'resources.arsc' && entry.method !== 0) {
        issues.push('resources.arsc is compressed (Android 11+ requires uncompressed STORE)');
      }
      if (entry.method === 0) {
        const lfh = Buffer.alloc(30);
        fs.readSync(fd, lfh, 0, 30, entry.localHeaderOffset);
        if (lfh.readUInt32LE(0) !== LFH_SIG) {
          issues.push(`${entry.name}: invalid Local File Header`);
          continue;
        }
        const dataOffset = entry.localHeaderOffset + 30 + lfh.readUInt16LE(26) + lfh.readUInt16LE(28);
        const align = entry.name.toLowerCase().endsWith('.so') ? 4096 : 4;
        if (dataOffset % align !== 0) {
          issues.push(`${entry.name}: data offset ${dataOffset} not ${align}-byte aligned`);
        }
        checkedAligned += 1;
      }
    }
    return {
      ok: issues.length === 0,
      issues,
      totalEntries: entries.length,
      checkedAligned
    };
  } finally {
    fs.closeSync(fd);
  }
}

export function inspectZipEntries(zipPath) {
  const stat = fs.statSync(zipPath);
  const fd = fs.openSync(zipPath, 'r');
  try {
    const eocd = findEocd(fd, stat.size);
    const entries = parseCentralDirectory(fd, eocd);
    return entries.map((e) => ({ name: e.name, method: e.method, compSize: e.compSize, uncompSize: e.uncompSize }));
  } finally {
    fs.closeSync(fd);
  }
}
