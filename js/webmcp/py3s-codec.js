/**
 * PyGrassReal 3D Splat (.py3s) Unified v2.0 Browser Codec (MIT License)
 * Zero-dependency browser reader/inspector for .py3s single-container assets:
 *   - 128-byte binary header ("PY3S" magic, v1/v2 flags, uint64 section table)
 *   - IEEE 802.3 CRC-32 container integrity verification (0x60..0x67)
 *   - Safe UTF-8 JSON metadata parsing (Section 3)
 *   - 3DGS payload extraction (Section 1) + 1:1 GLB physics collider extraction (Section 2)
 */
(function (global) {
  'use strict';

  const PY3S_HEADER_MAGIC = 'PY3S';
  const PY3S_HEADER_SIZE = 128;
  const PY3S_MAX_VERSION_MAJOR = 2;
  const PY3S_FLAG_PRINT_3MF = 0x8;
  const PY3S_FLAG_INTEGRITY_CRC32 = 0x20000;
  const PY3S_FLAG_SECURITY_HMAC = 0x80000;
  const CRC32_OFFSET = 0x60;
  const CRC32_LEN = 8;
  const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

  const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let b = 0; b < 8; b++) {
        c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function computeCrc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.byteLength; i++) {
      crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function computeContainerCrc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.byteLength; i++) {
      const val = (i >= CRC32_OFFSET && i < CRC32_OFFSET + CRC32_LEN) ? 0 : bytes[i];
      crc = CRC32_TABLE[(crc ^ val) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function sanitizeMetadata(val, depth = 0) {
    if (depth > 24) throw new Error('PY3S metadata exceeds maximum depth');
    if (val === null || typeof val !== 'object') return val;
    if (Array.isArray(val)) return val.map((item) => sanitizeMetadata(item, depth + 1));
    const clean = {};
    for (const key of Object.keys(val)) {
      if (DANGEROUS_KEYS.has(key)) continue;
      Object.defineProperty(clean, key, {
        value: sanitizeMetadata(val[key], depth + 1),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return clean;
  }

  function inspectHeader(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (bytes.byteLength < PY3S_HEADER_SIZE) {
      throw new Error(`Invalid PY3S buffer: ${bytes.byteLength} < ${PY3S_HEADER_SIZE} bytes`);
    }
    const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
    if (magic !== PY3S_HEADER_MAGIC) {
      throw new Error(`Invalid PY3S magic header "${magic}"`);
    }
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const versionMajor = dv.getUint16(4, true);
    const versionMinor = dv.getUint16(6, true);
    if (versionMajor > PY3S_MAX_VERSION_MAJOR) {
      throw new Error(`Unsupported PY3S version ${versionMajor}.${versionMinor}`);
    }
    const sectionCount = dv.getUint32(8, true);
    const flags = dv.getUint32(12, true);
    const hasPrint = (flags & PY3S_FLAG_PRINT_3MF) !== 0;
    const hasIntegrityChecksum = (flags & PY3S_FLAG_INTEGRITY_CRC32) !== 0;
    const hasSecuritySignature = (flags & PY3S_FLAG_SECURITY_HMAC) !== 0;

    return {
      magic,
      versionMajor,
      versionMinor,
      sectionCount,
      flags,
      totalBytes: bytes.byteLength,
      hasIntegrityChecksum,
      hasSecuritySignature,
      containerCrc32: hasIntegrityChecksum ? dv.getUint32(CRC32_OFFSET, true) : 0,
      print3mfCrc32: hasIntegrityChecksum ? dv.getUint32(CRC32_OFFSET + 4, true) : 0,
      sections: {
        spz: { offset: Number(dv.getBigUint64(16, true)), size: Number(dv.getBigUint64(24, true)) },
        collider: { offset: Number(dv.getBigUint64(32, true)), size: Number(dv.getBigUint64(40, true)) },
        metadata: { offset: Number(dv.getBigUint64(48, true)), size: Number(dv.getBigUint64(56, true)) },
        thumbnail: { offset: Number(dv.getBigUint64(64, true)), size: Number(dv.getBigUint64(72, true)) },
        print3mf: {
          offset: hasPrint ? Number(dv.getBigUint64(80, true)) : 0,
          size: hasPrint ? Number(dv.getBigUint64(88, true)) : 0,
        },
      },
    };
  }

  function unpack(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const header = inspectHeader(bytes);
    const { spz, collider, metadata: metaSec, thumbnail, print3mf } = header.sections;

    const pairs = [
      [spz.offset, spz.size],
      [collider.offset, collider.size],
      [metaSec.offset, metaSec.size],
      [thumbnail.offset, thumbnail.size],
      [print3mf.offset, print3mf.size],
    ];
    const occupied = [];
    for (const [off, sz] of pairs) {
      if (!Number.isSafeInteger(off) || !Number.isSafeInteger(sz) || sz < 0 ||
          (sz > 0 && (off < PY3S_HEADER_SIZE || off > bytes.byteLength - sz))) {
        throw new Error('Invalid PY3S section bounds');
      }
      if (sz > 0) occupied.push([off, off + sz]);
    }
    occupied.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < occupied.length; i++) {
      if (occupied[i][0] < occupied[i - 1][1]) {
        throw new Error('Overlapping PY3S sections detected');
      }
    }

    let crcVerified = false;
    if (header.hasIntegrityChecksum) {
      const actualCrc = computeContainerCrc32(bytes);
      if (actualCrc !== header.containerCrc32) {
        throw new Error(
          `PY3S CRC-32 mismatch (expected 0x${header.containerCrc32.toString(16)}, got 0x${actualCrc.toString(16)})`
        );
      }
      crcVerified = true;
    }

    const spzData = bytes.slice(spz.offset, spz.offset + spz.size);
    const colliderData = collider.size > 0
      ? bytes.slice(collider.offset, collider.offset + collider.size)
      : new Uint8Array(0);

    let metadata = { format: 'py3s', version: `${header.versionMajor}.${header.versionMinor}.0`, asset: { name: 'unnamed' } };
    if (metaSec.size > 0) {
      const metaBytes = bytes.slice(metaSec.offset, metaSec.offset + metaSec.size);
      const rawJson = new TextDecoder('utf-8').decode(metaBytes);
      metadata = sanitizeMetadata(JSON.parse(rawJson));
    }

    const thumbnailData = thumbnail.size > 0
      ? bytes.slice(thumbnail.offset, thumbnail.offset + thumbnail.size)
      : null;

    const print3mfData = (header.sections.print3mf.size > 0)
      ? bytes.slice(print3mf.offset, print3mf.offset + print3mf.size)
      : null;

    return {
      header,
      crcVerified,
      crc32Hex: `0x${header.containerCrc32.toString(16).toUpperCase().padStart(8, '0')}`,
      spzData,
      colliderData,
      metadata,
      thumbnailData,
      print3mfData,
      hasPrint3mf: Boolean(print3mfData && print3mfData.byteLength > 0),
      print3mfBytes: print3mfData ? print3mfData.byteLength : 0,
    };
  }

  /**
   * Parses 32-byte raw .splat records into typed Float32/Uint8 buffers for 60 FPS GPU rendering.
   */
  function decodeSplat32Records(splatBytes) {
    const count = Math.floor(splatBytes.byteLength / 32);
    const dv = new DataView(splatBytes.buffer, splatBytes.byteOffset, splatBytes.byteLength);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const scales = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const off = i * 32;
      positions[i * 3] = dv.getFloat32(off, true);
      positions[i * 3 + 1] = dv.getFloat32(off + 4, true);
      positions[i * 3 + 2] = dv.getFloat32(off + 8, true);

      const sx = dv.getFloat32(off + 12, true);
      const sy = dv.getFloat32(off + 16, true);
      const sz = dv.getFloat32(off + 20, true);
      scales[i] = (sx + sy + sz) / 3.0;

      colors[i * 3] = splatBytes[off + 24] / 255.0;
      colors[i * 3 + 1] = splatBytes[off + 25] / 255.0;
      colors[i * 3 + 2] = splatBytes[off + 26] / 255.0;
    }

    return { count, positions, colors, scales };
  }

  global.Py3sCodec = {
    PY3S_HEADER_MAGIC,
    PY3S_HEADER_SIZE,
    computeCrc32,
    inspectHeader,
    unpack,
    decodeSplat32Records,
  };
})(window);
