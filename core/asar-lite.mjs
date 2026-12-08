import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const BLOCK_SIZE = 4 * 1024 * 1024;

export function uncacheAll() {
  // Zero-dependency stateless reader; kept for API compatibility.
}

export function readHeader(asarPath) {
  const fd = fs.openSync(asarPath, 'r');
  try {
    const pre = Buffer.allocUnsafe(16);
    const readPre = fs.readSync(fd, pre, 0, 16, 0);
    if (readPre < 16) throw new Error(`Invalid ASAR file (too small): ${asarPath}`);
    const headerSize = pre.readUInt32LE(4);
    const jsonLen = pre.readUInt32LE(12);
    const dataOffset = 8 + headerSize;
    if (jsonLen <= 0 || dataOffset > fs.fstatSync(fd).size) {
      throw new Error(`Corrupted ASAR header in ${asarPath}`);
    }
    const jsonBuf = Buffer.allocUnsafe(jsonLen);
    const readJson = fs.readSync(fd, jsonBuf, 0, jsonLen, 16);
    if (readJson !== jsonLen) throw new Error(`Truncated ASAR header in ${asarPath}`);
    const header = JSON.parse(jsonBuf.toString('utf8'));
    return { header, headerSize, dataOffset, jsonLen };
  } finally {
    fs.closeSync(fd);
  }
}

function normalizeRelPath(relPath) {
  return String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
}

function findEntry(header, relPath) {
  const parts = normalizeRelPath(relPath).split('/').filter(Boolean);
  let cur = header;
  for (let i = 0; i < parts.length; i++) {
    if (!cur || !cur.files || !Object.prototype.hasOwnProperty.call(cur.files, parts[i])) {
      return null;
    }
    cur = cur.files[parts[i]];
  }
  return cur;
}

function ensureEntry(header, relPath) {
  const parts = normalizeRelPath(relPath).split('/').filter(Boolean);
  let cur = header;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!cur.files) cur.files = {};
    if (!cur.files[parts[i]] || !cur.files[parts[i]].files) {
      cur.files[parts[i]] = { files: {} };
    }
    cur = cur.files[parts[i]];
  }
  if (!cur.files) cur.files = {};
  const leaf = parts[parts.length - 1];
  if (!cur.files[leaf]) cur.files[leaf] = {};
  return cur.files[leaf];
}

export function listFiles(asarPath) {
  const { header } = readHeader(asarPath);
  const out = [];
  function walk(node, prefix) {
    if (!node || !node.files) return;
    for (const [name, child] of Object.entries(node.files)) {
      const next = prefix ? `${prefix}/${name}` : name;
      if (child && child.files) {
        walk(child, next);
      } else {
        out.push(next);
      }
    }
  }
  walk(header, '');
  return out;
}

export function extractFile(asarPath, relPath) {
  const cleanRel = normalizeRelPath(relPath);
  const { header, dataOffset } = readHeader(asarPath);
  const entry = findEntry(header, cleanRel);
  if (!entry || entry.files) {
    throw new Error(`"${cleanRel}" was not found in "${asarPath}"`);
  }
  if (entry.unpacked) {
    const unpackedFile = path.join(`${asarPath}.unpacked`, ...cleanRel.split('/'));
    return fs.readFileSync(unpackedFile);
  }
  const size = Number(entry.size || 0);
  if (size === 0) return Buffer.alloc(0);
  const offset = Number(entry.offset || 0);
  const fd = fs.openSync(asarPath, 'r');
  try {
    const buf = Buffer.allocUnsafe(size);
    const bytesRead = fs.readSync(fd, buf, 0, size, dataOffset + offset);
    if (bytesRead !== size) {
      throw new Error(`Truncated read for "${cleanRel}": expected ${size}, got ${bytesRead}`);
    }
    return buf;
  } finally {
    fs.closeSync(fd);
  }
}

export function extractAll(asarPath, destDir) {
  const { header, dataOffset } = readHeader(asarPath);
  const fd = fs.openSync(asarPath, 'r');
  try {
    function walk(node, relDir) {
      if (!node || !node.files) return;
      const targetDir = relDir ? path.join(destDir, relDir) : destDir;
      fs.mkdirSync(targetDir, { recursive: true });
      for (const [name, child] of Object.entries(node.files)) {
        const nextRel = relDir ? path.join(relDir, name) : name;
        if (child && child.files) {
          walk(child, nextRel);
        } else if (!child.unpacked) {
          const outFile = path.join(destDir, nextRel);
          const size = Number(child.size || 0);
          if (size === 0) {
            fs.writeFileSync(outFile, Buffer.alloc(0));
          } else {
            const buf = Buffer.allocUnsafe(size);
            fs.readSync(fd, buf, 0, size, dataOffset + Number(child.offset || 0));
            fs.writeFileSync(outFile, buf);
          }
        }
      }
    }
    walk(header, '');
  } finally {
    fs.closeSync(fd);
  }
}

export function computeAsarIntegrity(buf, blockSize = BLOCK_SIZE) {
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  const blocks = [];
  if (buf.length === 0) {
    blocks.push(hash);
  } else {
    for (let pos = 0; pos < buf.length; pos += blockSize) {
      const slice = buf.subarray(pos, Math.min(pos + blockSize, buf.length));
      blocks.push(crypto.createHash('sha256').update(slice).digest('hex'));
    }
  }
  return {
    algorithm: 'SHA256',
    hash,
    blockSize,
    blocks,
  };
}

function serializePickleHeader(headerObj) {
  const jsonBuf = Buffer.from(JSON.stringify(headerObj), 'utf8');
  const alignedLen = (jsonBuf.length + 3) & ~3;
  const headerSize = alignedLen + 8;
  const headerPayloadSize = alignedLen + 4;
  const out = Buffer.alloc(8 + headerSize, 0);
  out.writeUInt32LE(4, 0);
  out.writeUInt32LE(headerSize, 4);
  out.writeUInt32LE(headerPayloadSize, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  jsonBuf.copy(out, 16);
  return out;
}

export function patchAsarFiles(srcAsarPath, updatesMap, destAsarPath) {
  const { header, dataOffset: srcDataOffset } = readHeader(srcAsarPath);
  const srcStat = fs.statSync(srcAsarPath);
  const baseDataLength = srcStat.size - srcDataOffset;
  if (baseDataLength < 0) {
    throw new Error(`Invalid ASAR data length in ${srcAsarPath}`);
  }

  let cursor = baseDataLength;
  const appendedBuffers = [];

  for (const [rawRel, rawData] of Object.entries(updatesMap || {})) {
    const rel = normalizeRelPath(rawRel);
    const buf = Buffer.isBuffer(rawData) ? rawData : Buffer.from(String(rawData), 'utf8');
    const entry = ensureEntry(header, rel);
    delete entry.unpacked;
    entry.size = buf.length;
    entry.offset = String(cursor);
    entry.integrity = computeAsarIntegrity(buf);
    cursor += buf.length;
    appendedBuffers.push(buf);
  }

  const headerBuf = serializePickleHeader(header);
  const srcFd = fs.openSync(srcAsarPath, 'r');
  const dstFd = fs.openSync(destAsarPath, 'w');
  try {
    fs.writeSync(dstFd, headerBuf, 0, headerBuf.length, null);

    const chunkSize = 4 * 1024 * 1024;
    const copyBuf = Buffer.allocUnsafe(Math.min(chunkSize, Math.max(1, baseDataLength)));
    let readPos = srcDataOffset;
    let remaining = baseDataLength;
    while (remaining > 0) {
      const toRead = Math.min(copyBuf.length, remaining);
      const n = fs.readSync(srcFd, copyBuf, 0, toRead, readPos);
      if (n <= 0) break;
      fs.writeSync(dstFd, copyBuf, 0, n, null);
      readPos += n;
      remaining -= n;
    }

    for (const buf of appendedBuffers) {
      if (buf.length > 0) {
        fs.writeSync(dstFd, buf, 0, buf.length, null);
      }
    }
  } finally {
    fs.closeSync(srcFd);
    fs.closeSync(dstFd);
  }
}

export function verifyAsarIntegrity(asarPath, relPaths = []) {
  const { header, dataOffset } = readHeader(asarPath);
  const fileSize = fs.statSync(asarPath).size;
  const targets = relPaths.length > 0 ? relPaths : listFiles(asarPath);
  for (const rel of targets) {
    const cleanRel = normalizeRelPath(rel);
    const entry = findEntry(header, cleanRel);
    if (!entry || entry.files) return { ok: false, failed: cleanRel, reason: 'missing_entry' };
    if (entry.unpacked) continue;
    const size = Number(entry.size || 0);
    const offset = Number(entry.offset || 0);
    if (dataOffset + offset + size > fileSize) {
      return { ok: false, failed: cleanRel, reason: 'out_of_bounds' };
    }
    if (entry.integrity && entry.integrity.algorithm === 'SHA256') {
      const buf = extractFile(asarPath, cleanRel);
      const actual = computeAsarIntegrity(buf, entry.integrity.blockSize || BLOCK_SIZE);
      if (actual.hash !== entry.integrity.hash) {
        return { ok: false, failed: cleanRel, reason: 'hash_mismatch' };
      }
      if (Array.isArray(entry.integrity.blocks)) {
        if (actual.blocks.length !== entry.integrity.blocks.length) {
          return { ok: false, failed: cleanRel, reason: 'block_count_mismatch' };
        }
        for (let i = 0; i < actual.blocks.length; i++) {
          if (actual.blocks[i] !== entry.integrity.blocks[i]) {
            return { ok: false, failed: cleanRel, reason: `block_${i}_mismatch` };
          }
        }
      }
    }
  }
  return { ok: true, checkedCount: targets.length };
}
