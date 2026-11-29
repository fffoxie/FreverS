import fs from 'node:fs';
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(buf, initial = 0) {
  let crc = (initial ^ 0xffffffff) >>> 0;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function readExactly(fd, buf, offset, length, position) {
  let total = 0;
  while (total < length) {
    const n = fs.readSync(fd, buf, offset + total, length - total, position + total);
    if (n === 0) throw new Error(`Unexpected EOF reading ZIP at position ${position + total}`);
    total += n;
  }
}

function writeAll(fd, buf) {
  let total = 0;
  while (total < buf.length) {
    total += fs.writeSync(fd, buf, total, buf.length - total);
  }
}

function findEocd(fd, fileSize) {
  if (fileSize < 22) throw new Error('File is too small to be a ZIP/APK archive');
  const tailSize = Math.min(fileSize, 65557);
  const tailPos = fileSize - tailSize;
  const tail = Buffer.allocUnsafe(tailSize);
  readExactly(fd, tail, 0, tailSize, tailPos);

  for (let i = tailSize - 22; i >= 0; i -= 1) {
    if (tail.readUInt32LE(i) === 0x06054b50) {
      const commentLen = tail.readUInt16LE(i + 20);
      if (tailPos + i + 22 + commentLen === fileSize) {
        return {
          eocdOffset: tailPos + i,
          diskNumber: tail.readUInt16LE(i + 4),
          cdDisk: tail.readUInt16LE(i + 6),
          entriesOnDisk: tail.readUInt16LE(i + 8),
          totalEntries: tail.readUInt16LE(i + 10),
          cdSize: tail.readUInt32LE(i + 12),
          cdOffset: tail.readUInt32LE(i + 16),
          comment: tail.subarray(i + 22, i + 22 + commentLen)
        };
      }
    }
  }
  throw new Error('ZIP End of Central Directory signature not found (not a valid APK/ZIP)');
}

function readZipEntries(fd, fileSize) {
  const eocd = findEocd(fd, fileSize);
  const cdBuf = Buffer.allocUnsafe(eocd.cdSize);
  readExactly(fd, cdBuf, 0, eocd.cdSize, eocd.cdOffset);

  const entries = [];
  let pos = 0;
  const lfhBuf = Buffer.allocUnsafe(30);
  while (pos + 46 <= cdBuf.length) {
    const sig = cdBuf.readUInt32LE(pos);
    if (sig !== 0x02014b50) {
      throw new Error(`Invalid Central Directory header signature at ${pos}`);
    }
    const versionMadeBy = cdBuf.readUInt16LE(pos + 4);
    const versionNeeded = cdBuf.readUInt16LE(pos + 6);
    const flags = cdBuf.readUInt16LE(pos + 8);
    const method = cdBuf.readUInt16LE(pos + 10);
    const modTime = cdBuf.readUInt16LE(pos + 12);
    const modDate = cdBuf.readUInt16LE(pos + 14);
    const crc = cdBuf.readUInt32LE(pos + 16);
    const compSize = cdBuf.readUInt32LE(pos + 20);
    const uncompSize = cdBuf.readUInt32LE(pos + 24);
    const nameLen = cdBuf.readUInt16LE(pos + 28);
    const cdExtraLen = cdBuf.readUInt16LE(pos + 30);
    const commentLen = cdBuf.readUInt16LE(pos + 32);
    const diskStart = cdBuf.readUInt16LE(pos + 34);
    const intAttrs = cdBuf.readUInt16LE(pos + 36);
    const extAttrs = cdBuf.readUInt32LE(pos + 38);
    const localHeaderOffset = cdBuf.readUInt32LE(pos + 42);

    const nameStart = pos + 46;
    const nameBuf = cdBuf.subarray(nameStart, nameStart + nameLen);
    const name = nameBuf.toString('utf8');
    const cdExtra = cdBuf.subarray(nameStart + nameLen, nameStart + nameLen + cdExtraLen);
    const comment = cdBuf.subarray(nameStart + nameLen + cdExtraLen, nameStart + nameLen + cdExtraLen + commentLen);

    readExactly(fd, lfhBuf, 0, 30, localHeaderOffset);
    if (lfhBuf.readUInt32LE(0) !== 0x04034b50) {
      throw new Error(`Invalid Local File Header for "${name}" at ${localHeaderOffset}`);
    }
    const lfhNameLen = lfhBuf.readUInt16LE(26);
    const lfhExtraLen = lfhBuf.readUInt16LE(28);
    const lfhExtra = lfhExtraLen > 0 ? Buffer.allocUnsafe(lfhExtraLen) : Buffer.alloc(0);
    if (lfhExtraLen > 0) {
      readExactly(fd, lfhExtra, 0, lfhExtraLen, localHeaderOffset + 30 + lfhNameLen);
    }
    const dataOffset = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;

    entries.push({
      versionMadeBy,
      versionNeeded,
      flags,
      method,
      modTime,
      modDate,
      crc,
      compSize,
      uncompSize,
      nameBuf,
      name,
      cdExtra,
      comment,
      diskStart,
      intAttrs,
      extAttrs,
      localHeaderOffset,
      lfhExtra,
      dataOffset
    });

    pos = nameStart + nameLen + cdExtraLen + commentLen;
  }

  return { eocd, entries };
}

export function inspectApkZip(filePath) {
  const stat = fs.statSync(filePath);
  const fd = fs.openSync(filePath, 'r');
  try {
    const magic = Buffer.allocUnsafe(4);
    if (stat.size < 4) throw new Error('File is empty or truncated');
    readExactly(fd, magic, 0, 4, 0);
    if (magic.readUInt32LE(0) !== 0x04034b50 && magic.readUInt32LE(0) !== 0x06054b50) {
      throw new Error('Not a valid ZIP/APK file (missing PK header)');
    }

    const { entries } = readZipEntries(fd, stat.size);
    const byName = new Map(entries.map((e) => [e.name, e]));
    const hasManifest = byName.has('AndroidManifest.xml');
    const hasMetadata = byName.has('assets/bin/Data/Managed/Metadata/global-metadata.dat');
    const soEntries = entries.filter((e) => /^lib\/[^/]+\/.+\.so$/i.test(e.name));
    const abis = [...new Set(soEntries.map((e) => e.name.split('/')[1]))].sort();
    const hasIl2cpp = soEntries.some((e) => e.name.endsWith('/libil2cpp.so'));
    const isXapk = !hasManifest && byName.has('manifest.json') && entries.some((e) => e.name.toLowerCase().endsWith('.apk'));

    const arscEntry = byName.get('resources.arsc');
    const arsc = arscEntry
      ? {
          exists: true,
          compressed: arscEntry.method !== 0,
          aligned: arscEntry.dataOffset % 4 === 0,
          dataOffset: arscEntry.dataOffset
        }
      : { exists: false, compressed: false, aligned: false, dataOffset: 0 };

    const compressedSo = soEntries.filter((e) => e.method !== 0).map((e) => e.name);
    const unalignedSo = soEntries.filter((e) => e.dataOffset % 4096 !== 0).map((e) => e.name);
    const signatureFiles = entries
      .filter((e) => /^META-INF\/(MANIFEST\.MF|.*\.(SF|RSA|DSA|EC))$/i.test(e.name))
      .map((e) => e.name);

    return {
      entryCount: entries.length,
      hasManifest,
      hasMetadata,
      hasIl2cpp,
      abis,
      isXapk,
      arsc,
      soCount: soEntries.length,
      compressedSo,
      unalignedSo,
      signatureFiles,
      okForAndroid13:
        hasManifest &&
        (!arsc.exists || (!arsc.compressed && arsc.aligned)) &&
        compressedSo.length === 0 &&
        unalignedSo.length === 0
    };
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Return all ZIP entry names from an APK/JAR/ZIP archive after validating its PK header.
 */
export function listZipEntryNames(filePath) {
  const stat = fs.statSync(filePath);
  if (stat.size < 22) throw new Error('File is too small to be a valid ZIP/JAR/APK');
  const fd = fs.openSync(filePath, 'r');
  try {
    const magic = Buffer.allocUnsafe(4);
    readExactly(fd, magic, 0, 4, 0);
    if (magic.readUInt32LE(0) !== 0x04034b50 && magic.readUInt32LE(0) !== 0x06054b50) {
      throw new Error('Not a valid ZIP/JAR/APK file (missing PK header)');
    }
    const { entries } = readZipEntries(fd, stat.size);
    return entries.map((e) => e.name);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Extract the first matching ZIP entry from an APK/JAR/ZIP using Node built-in zlib.
 * Returns `{ name, buffer }` or `null` if no entry matched.
 */
export function extractZipEntry(filePath, matcher, destPath = null) {
  const stat = fs.statSync(filePath);
  if (stat.size < 22) return null;
  const fd = fs.openSync(filePath, 'r');
  try {
    const magic = Buffer.allocUnsafe(4);
    readExactly(fd, magic, 0, 4, 0);
    if (magic.readUInt32LE(0) !== 0x04034b50 && magic.readUInt32LE(0) !== 0x06054b50) {
      return null;
    }
    const { entries } = readZipEntries(fd, stat.size);
    const matchFn = typeof matcher === 'function' ? matcher : (name) => name === matcher;
    const entry = entries.find((e) => matchFn(e.name));
    if (!entry) return null;

    const raw = entry.compSize > 0 ? Buffer.allocUnsafe(entry.compSize) : Buffer.alloc(0);
    if (entry.compSize > 0) {
      readExactly(fd, raw, 0, entry.compSize, entry.dataOffset);
    }
    let outBuf;
    if (entry.method === 0) {
      outBuf = raw;
    } else if (entry.method === 8) {
      outBuf = zlib.inflateRawSync(raw);
    } else {
      throw new Error(`Unsupported ZIP compression method ${entry.method} for ${entry.name}`);
    }
    if (destPath) {
      fs.writeFileSync(destPath, outBuf);
    }
    return { name: entry.name, buffer: outBuf };
  } finally {
    fs.closeSync(fd);
  }
}

function stripAlignmentExtra(extra) {
  if (!extra || extra.length === 0) return Buffer.alloc(0);
  // If extra consists strictly of valid sub-fields, drop old zipalign pad record (0xD935) or trailing zeros
  const kept = [];
  let i = 0;
  while (i + 4 <= extra.length) {
    const id = extra.readUInt16LE(i);
    const len = extra.readUInt16LE(i + 2);
    if (i + 4 + len > extra.length) {
      // Non-standard trailing padding (like zipalign nul bytes); drop trailing padding
      break;
    }
    if (id !== 0xd935 && id !== 0x0000) {
      kept.push(extra.subarray(i, i + 4 + len));
    }
    i += 4 + len;
  }
  return kept.length > 0 ? Buffer.concat(kept) : Buffer.alloc(0);
}

function buildPaddedExtra(baseExtra, padBytes) {
  if (padBytes <= 0) return baseExtra;
  if (padBytes >= 4) {
    // Standard Android zipalign extra sub-record (tag 0xD935) + zero payload
    const padBuf = Buffer.alloc(padBytes, 0);
    padBuf.writeUInt16LE(0xd935, 0);
    padBuf.writeUInt16LE(padBytes - 4, 2);
    return baseExtra.length > 0 ? Buffer.concat([baseExtra, padBuf]) : padBuf;
  }
  const padBuf = Buffer.alloc(padBytes, 0);
  return baseExtra.length > 0 ? Buffer.concat([baseExtra, padBuf]) : padBuf;
}

/**
 * Rewrites an APK/ZIP so:
 *  - stale JAR/v1 signature files under META-INF/ are stripped cleanly
 *  - resources.arsc is stored uncompressed (STORE) and 4-byte aligned
 *  - lib/*.so native libraries are stored uncompressed (STORE) and 4096-byte page aligned
 *  - all other STORED entries are 4-byte aligned
 * Matches `zipalign -p -f 4` behavior natively without requiring an external binary.
 */
export function alignApkZip(inputPath, outputPath) {
  const stat = fs.statSync(inputPath);
  const inFd = fs.openSync(inputPath, 'r');
  const tmpOut = `${outputPath}.tmp-${process.pid}`;
  let outFd = null;
  let storedConverted = 0;
  let alignedCount = 0;

  try {
    const { eocd, entries } = readZipEntries(inFd, stat.size);
    outFd = fs.openSync(tmpOut, 'w');
    let outPos = 0;
    const writtenCd = [];

    for (const entry of entries) {
      // Strip old v1 signature entries before signing
      if (/^META-INF\/(MANIFEST\.MF|.*\.(SF|RSA|DSA|EC))$/i.test(entry.name)) {
        continue;
      }

      const isArsc = entry.name === 'resources.arsc';
      const isSo = /^lib\/[^/]+\/.+\.so$/i.test(entry.name);
      const mustStore = isArsc || isSo;

      let outMethod = entry.method;
      let outCrc = entry.crc;
      let outCompSize = entry.compSize;
      let outUncompSize = entry.uncompSize;
      let payloadBuf = entry.compSize > 0 ? Buffer.allocUnsafe(entry.compSize) : Buffer.alloc(0);
      if (entry.compSize > 0) {
        readExactly(inFd, payloadBuf, 0, entry.compSize, entry.dataOffset);
      }

      if (mustStore && entry.method !== 0) {
        if (entry.method !== 8) {
          throw new Error(`Cannot decompress ${entry.name}: unsupported ZIP method ${entry.method}`);
        }
        payloadBuf = zlib.inflateRawSync(payloadBuf);
        outMethod = 0;
        outCrc = crc32(payloadBuf);
        outCompSize = payloadBuf.length;
        outUncompSize = payloadBuf.length;
        storedConverted += 1;
      }

      const align = isSo ? 4096 : outMethod === 0 ? 4 : 1;
      const baseExtra = outMethod === 0 ? stripAlignmentExtra(entry.lfhExtra) : entry.lfhExtra;
      const unalignedDataOffset = outPos + 30 + entry.nameBuf.length + baseExtra.length;
      const rem = align > 1 ? unalignedDataOffset % align : 0;
      const padBytes = rem === 0 ? 0 : align - rem;
      const finalExtra = buildPaddedExtra(baseExtra, padBytes);
      if (align > 1) alignedCount += 1;

      const cleanFlags = entry.flags & ~0x0008; // clear Data Descriptor bit; sizes are in headers
      const lfh = Buffer.allocUnsafe(30);
      lfh.writeUInt32LE(0x04034b50, 0);
      lfh.writeUInt16LE(outMethod === 0 ? Math.min(entry.versionNeeded || 20, 20) : entry.versionNeeded || 20, 4);
      lfh.writeUInt16LE(cleanFlags, 6);
      lfh.writeUInt16LE(outMethod, 8);
      lfh.writeUInt16LE(entry.modTime, 10);
      lfh.writeUInt16LE(entry.modDate, 12);
      lfh.writeUInt32LE(outCrc >>> 0, 14);
      lfh.writeUInt32LE(outCompSize >>> 0, 18);
      lfh.writeUInt32LE(outUncompSize >>> 0, 22);
      lfh.writeUInt16LE(entry.nameBuf.length, 26);
      lfh.writeUInt16LE(finalExtra.length, 28);

      const newLocalHeaderOffset = outPos;
      writeAll(outFd, lfh);
      if (entry.nameBuf.length > 0) writeAll(outFd, entry.nameBuf);
      if (finalExtra.length > 0) writeAll(outFd, finalExtra);
      if (payloadBuf.length > 0) writeAll(outFd, payloadBuf);
      outPos += 30 + entry.nameBuf.length + finalExtra.length + payloadBuf.length;

      const cdEntry = Buffer.allocUnsafe(46);
      cdEntry.writeUInt32LE(0x02014b50, 0);
      cdEntry.writeUInt16LE(entry.versionMadeBy, 4);
      cdEntry.writeUInt16LE(outMethod === 0 ? Math.min(entry.versionNeeded || 20, 20) : entry.versionNeeded || 20, 6);
      cdEntry.writeUInt16LE(cleanFlags, 8);
      cdEntry.writeUInt16LE(outMethod, 10);
      cdEntry.writeUInt16LE(entry.modTime, 12);
      cdEntry.writeUInt16LE(entry.modDate, 14);
      cdEntry.writeUInt32LE(outCrc >>> 0, 16);
      cdEntry.writeUInt32LE(outCompSize >>> 0, 20);
      cdEntry.writeUInt32LE(outUncompSize >>> 0, 24);
      cdEntry.writeUInt16LE(entry.nameBuf.length, 28);
      cdEntry.writeUInt16LE(entry.cdExtra.length, 30);
      cdEntry.writeUInt16LE(entry.comment.length, 32);
      cdEntry.writeUInt16LE(entry.diskStart, 34);
      cdEntry.writeUInt16LE(entry.intAttrs, 36);
      cdEntry.writeUInt32LE(entry.extAttrs >>> 0, 38);
      cdEntry.writeUInt32LE(newLocalHeaderOffset >>> 0, 42);
      writtenCd.push(cdEntry, entry.nameBuf, entry.cdExtra, entry.comment);
    }

    const cdOffset = outPos;
    const cdAll = Buffer.concat(writtenCd);
    writeAll(outFd, cdAll);
    const cdSize = cdAll.length;

    const entryCount = writtenCd.length / 4;
    const outEocd = Buffer.allocUnsafe(22);
    outEocd.writeUInt32LE(0x06054b50, 0);
    outEocd.writeUInt16LE(0, 4);
    outEocd.writeUInt16LE(0, 6);
    outEocd.writeUInt16LE(entryCount, 8);
    outEocd.writeUInt16LE(entryCount, 10);
    outEocd.writeUInt32LE(cdSize >>> 0, 12);
    outEocd.writeUInt32LE(cdOffset >>> 0, 16);
    outEocd.writeUInt16LE(eocd.comment.length, 20);
    writeAll(outFd, outEocd);
    if (eocd.comment.length > 0) writeAll(outFd, eocd.comment);

    fs.closeSync(outFd);
    outFd = null;
    fs.renameSync(tmpOut, outputPath);
    return { entries: entryCount, storedConverted, alignedCount };
  } catch (err) {
    if (outFd !== null) {
      try { fs.closeSync(outFd); } catch {}
    }
    try { fs.rmSync(tmpOut, { force: true }); } catch {}
    throw err;
  } finally {
    fs.closeSync(inFd);
  }
}

/**
 * Copy all entries from inputPath (replacing entryName if present) and append
 * entryName with payloadBuf (STORED), then write cleanly to outputPath.
 */
export function addFileToApkZip(inputPath, outputPath, entryName, payloadBuf) {
  const stat = fs.statSync(inputPath);
  const inFd = fs.openSync(inputPath, 'r');
  const tmpOut = `${outputPath}.tmp-${process.pid}`;
  let outFd = null;

  try {
    const { eocd, entries } = readZipEntries(inFd, stat.size);
    outFd = fs.openSync(tmpOut, 'w');
    let outPos = 0;
    const writtenCd = [];

    for (const entry of entries) {
      if (entry.name === entryName) continue;
      const payload = entry.compSize > 0 ? Buffer.allocUnsafe(entry.compSize) : Buffer.alloc(0);
      if (entry.compSize > 0) readExactly(inFd, payload, 0, entry.compSize, entry.dataOffset);

      const cleanFlags = entry.flags & ~0x0008;
      const lfh = Buffer.allocUnsafe(30);
      lfh.writeUInt32LE(0x04034b50, 0);
      lfh.writeUInt16LE(entry.versionNeeded || 20, 4);
      lfh.writeUInt16LE(cleanFlags, 6);
      lfh.writeUInt16LE(entry.method, 8);
      lfh.writeUInt16LE(entry.modTime, 10);
      lfh.writeUInt16LE(entry.modDate, 12);
      lfh.writeUInt32LE(entry.crc >>> 0, 14);
      lfh.writeUInt32LE(entry.compSize >>> 0, 18);
      lfh.writeUInt32LE(entry.uncompSize >>> 0, 22);
      lfh.writeUInt16LE(entry.nameBuf.length, 26);
      lfh.writeUInt16LE(entry.lfhExtra.length, 28);

      const newOffset = outPos;
      writeAll(outFd, lfh);
      if (entry.nameBuf.length > 0) writeAll(outFd, entry.nameBuf);
      if (entry.lfhExtra.length > 0) writeAll(outFd, entry.lfhExtra);
      if (payload.length > 0) writeAll(outFd, payload);
      outPos += 30 + entry.nameBuf.length + entry.lfhExtra.length + payload.length;

      const cdEntry = Buffer.allocUnsafe(46);
      cdEntry.writeUInt32LE(0x02014b50, 0);
      cdEntry.writeUInt16LE(entry.versionMadeBy, 4);
      cdEntry.writeUInt16LE(entry.versionNeeded || 20, 6);
      cdEntry.writeUInt16LE(cleanFlags, 8);
      cdEntry.writeUInt16LE(entry.method, 10);
      cdEntry.writeUInt16LE(entry.modTime, 12);
      cdEntry.writeUInt16LE(entry.modDate, 14);
      cdEntry.writeUInt32LE(entry.crc >>> 0, 16);
      cdEntry.writeUInt32LE(entry.compSize >>> 0, 20);
      cdEntry.writeUInt32LE(entry.uncompSize >>> 0, 24);
      cdEntry.writeUInt16LE(entry.nameBuf.length, 28);
      cdEntry.writeUInt16LE(entry.cdExtra.length, 30);
      cdEntry.writeUInt16LE(entry.comment.length, 32);
      cdEntry.writeUInt16LE(entry.diskStart, 34);
      cdEntry.writeUInt16LE(entry.intAttrs, 36);
      cdEntry.writeUInt32LE(entry.extAttrs >>> 0, 38);
      cdEntry.writeUInt32LE(newOffset >>> 0, 42);
      writtenCd.push(cdEntry, entry.nameBuf, entry.cdExtra, entry.comment);
    }

    const nameBuf = Buffer.from(entryName, 'utf8');
    const crc = crc32(payloadBuf);
    const lfh = Buffer.allocUnsafe(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(0, 8); // STORE
    lfh.writeUInt16LE(0, 10);
    lfh.writeUInt16LE(0, 12);
    lfh.writeUInt32LE(crc >>> 0, 14);
    lfh.writeUInt32LE(payloadBuf.length >>> 0, 18);
    lfh.writeUInt32LE(payloadBuf.length >>> 0, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    const newOffset = outPos;
    writeAll(outFd, lfh);
    writeAll(outFd, nameBuf);
    if (payloadBuf.length > 0) writeAll(outFd, payloadBuf);
    outPos += 30 + nameBuf.length + payloadBuf.length;

    const cdEntry = Buffer.allocUnsafe(46);
    cdEntry.writeUInt32LE(0x02014b50, 0);
    cdEntry.writeUInt16LE(20, 4);
    cdEntry.writeUInt16LE(20, 6);
    cdEntry.writeUInt16LE(0, 8);
    cdEntry.writeUInt16LE(0, 10);
    cdEntry.writeUInt16LE(0, 12);
    cdEntry.writeUInt16LE(0, 14);
    cdEntry.writeUInt32LE(crc >>> 0, 16);
    cdEntry.writeUInt32LE(payloadBuf.length >>> 0, 20);
    cdEntry.writeUInt32LE(payloadBuf.length >>> 0, 24);
    cdEntry.writeUInt16LE(nameBuf.length, 28);
    cdEntry.writeUInt16LE(0, 30);
    cdEntry.writeUInt16LE(0, 32);
    cdEntry.writeUInt16LE(0, 34);
    cdEntry.writeUInt16LE(0, 36);
    cdEntry.writeUInt32LE(0, 38);
    cdEntry.writeUInt32LE(newOffset >>> 0, 42);
    writtenCd.push(cdEntry, nameBuf, Buffer.alloc(0), Buffer.alloc(0));

    const cdOffset = outPos;
    const cdAll = Buffer.concat(writtenCd);
    writeAll(outFd, cdAll);

    const entryCount = writtenCd.length / 4;
    const outEocd = Buffer.allocUnsafe(22);
    outEocd.writeUInt32LE(0x06054b50, 0);
    outEocd.writeUInt16LE(0, 4);
    outEocd.writeUInt16LE(0, 6);
    outEocd.writeUInt16LE(entryCount, 8);
    outEocd.writeUInt16LE(entryCount, 10);
    outEocd.writeUInt32LE(cdAll.length >>> 0, 12);
    outEocd.writeUInt32LE(cdOffset >>> 0, 16);
    outEocd.writeUInt16LE(eocd.comment.length, 20);
    writeAll(outFd, outEocd);
    if (eocd.comment.length > 0) writeAll(outFd, eocd.comment);

    fs.closeSync(outFd);
    outFd = null;
    fs.renameSync(tmpOut, outputPath);
    return { entries: entryCount };
  } catch (err) {
    if (outFd !== null) {
      try { fs.closeSync(outFd); } catch {}
    }
    try { fs.rmSync(tmpOut, { force: true }); } catch {}
    throw err;
  } finally {
    fs.closeSync(inFd);
  }
}
