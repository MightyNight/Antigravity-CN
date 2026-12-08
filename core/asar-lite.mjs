import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const BLOCK_SIZE = 4 * 1024 * 1024;
const MAX_HEADER_JSON_BYTES = 64 * 1024 * 1024;
const FORBIDDEN_SEGMENTS = new Set(['.', '..', '__proto__', 'constructor', 'prototype']);

export function uncacheAll() {
  // Zero-dependency stateless reader; kept for API compatibility.
}

export function readHeader(asarPath) {
  const fd = fs.openSync(asarPath, 'r');
  try {
    const fileSize = fs.fstatSync(fd).size;
    if (fileSize < 16) throw new Error(`Invalid ASAR file (too small): ${asarPath}`);
    const pre = Buffer.allocUnsafe(16);
    const readPre = fs.readSync(fd, pre, 0, 16, 0);
    if (readPre < 16) throw new Error(`Invalid ASAR file (too small): ${asarPath}`);
    const headerSize = pre.readUInt32LE(4);
    const jsonLen = pre.readUInt32LE(12);
    const dataOffset = 8 + headerSize;
    if (
      jsonLen <= 0 ||
      jsonLen > MAX_HEADER_JSON_BYTES ||
      headerSize < jsonLen + 8 ||
      16 + jsonLen > fileSize ||
      dataOffset > fileSize
    ) {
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

export function computeAsarHeaderSha256(asarPath) {
  const fd = fs.openSync(asarPath, 'r');
  try {
    const fileSize = fs.fstatSync(fd).size;
    if (fileSize < 16) throw new Error(`Invalid ASAR file: ${asarPath}`);
    const pre = Buffer.allocUnsafe(16);
    if (fs.readSync(fd, pre, 0, 16, 0) < 16) throw new Error(`Invalid ASAR header: ${asarPath}`);
    const jsonLen = pre.readUInt32LE(12);
    if (jsonLen <= 0 || jsonLen > MAX_HEADER_JSON_BYTES || 16 + jsonLen > fileSize) {
      throw new Error(`Corrupted ASAR header in ${asarPath}`);
    }
    const jsonBuf = Buffer.allocUnsafe(jsonLen);
    if (fs.readSync(fd, jsonBuf, 0, jsonLen, 16) !== jsonLen) {
      throw new Error(`Truncated ASAR header in ${asarPath}`);
    }
    return crypto.createHash('sha256').update(jsonBuf).digest('hex');
  } finally {
    fs.closeSync(fd);
  }
}

function normalizeRelPath(relPath) {
  const raw = String(relPath || '');
  if (raw.startsWith('/') || raw.startsWith('\\') || /^[A-Za-z]:/.test(raw) || raw.includes('\0')) {
    throw new Error(`Unsafe ASAR relative path: ${raw}`);
  }
  const normalized = raw.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length === 0) throw new Error(`Empty ASAR relative path: ${raw}`);
  for (const seg of parts) {
    if (FORBIDDEN_SEGMENTS.has(seg)) {
      throw new Error(`Unsafe ASAR path segment "${seg}" in "${raw}"`);
    }
  }
  return parts.join('/');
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
    const part = parts[i];
    if (!cur.files) cur.files = {};
    if (!Object.prototype.hasOwnProperty.call(cur.files, part) || !cur.files[part] || !cur.files[part].files) {
      cur.files[part] = { files: {} };
    }
    cur = cur.files[part];
  }
  if (!cur.files) cur.files = {};
  const leaf = parts[parts.length - 1];
  if (!Object.prototype.hasOwnProperty.call(cur.files, leaf) || !cur.files[leaf]) {
    cur.files[leaf] = {};
  }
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
  if (entry.link) {
    throw new Error(`Cannot extract symlink entry "${cleanRel}" from "${asarPath}"`);
  }
  if (entry.unpacked) {
    const unpackedRoot = path.resolve(`${asarPath}.unpacked`);
    const unpackedFile = path.resolve(unpackedRoot, ...cleanRel.split('/'));
    if (!unpackedFile.startsWith(unpackedRoot + path.sep) && unpackedFile !== unpackedRoot) {
      throw new Error(`Unsafe unpacked ASAR path: ${cleanRel}`);
    }
    return fs.readFileSync(unpackedFile);
  }
  const size = Number(entry.size ?? 0);
  const offset = Number(entry.offset ?? 0);
  if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(offset) || offset < 0) {
    throw new Error(`Invalid ASAR entry bounds for "${cleanRel}" in "${asarPath}"`);
  }
  if (size === 0) return Buffer.alloc(0);
  const fd = fs.openSync(asarPath, 'r');
  try {
    const fileSize = fs.fstatSync(fd).size;
    if (dataOffset + offset + size > fileSize) {
      throw new Error(`Out-of-bounds ASAR entry "${cleanRel}" in "${asarPath}"`);
    }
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

function writeFullSync(fd, buf, offset, len) {
  let written = 0;
  while (written < len) {
    const n = fs.writeSync(fd, buf, offset + written, len - written, null);
    if (n <= 0) throw new Error('Short write while writing ASAR file');
    written += n;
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
  let dstFd = -1;
  try {
    dstFd = fs.openSync(destAsarPath, 'w');
    writeFullSync(dstFd, headerBuf, 0, headerBuf.length);

    const chunkSize = 4 * 1024 * 1024;
    const copyBuf = Buffer.allocUnsafe(Math.min(chunkSize, Math.max(1, baseDataLength)));
    let readPos = srcDataOffset;
    let remaining = baseDataLength;
    while (remaining > 0) {
      const toRead = Math.min(copyBuf.length, remaining);
      const n = fs.readSync(srcFd, copyBuf, 0, toRead, readPos);
      if (n <= 0) {
        throw new Error(`Unexpected EOF while reading ASAR data from ${srcAsarPath}`);
      }
      writeFullSync(dstFd, copyBuf, 0, n);
      readPos += n;
      remaining -= n;
    }

    for (const buf of appendedBuffers) {
      if (buf.length > 0) {
        writeFullSync(dstFd, buf, 0, buf.length);
      }
    }
    fs.fsyncSync(dstFd);
  } finally {
    try { fs.closeSync(srcFd); } catch {}
    if (dstFd !== -1) {
      try { fs.closeSync(dstFd); } catch {}
    }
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
    if (entry.unpacked || entry.link) continue;
    const size = Number(entry.size ?? 0);
    const offset = Number(entry.offset ?? 0);
    if (!Number.isSafeInteger(size) || size < 0 || !Number.isSafeInteger(offset) || offset < 0 || dataOffset + offset + size > fileSize) {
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
