/**
 * SafePath 3D - SPZ v2 / splat32 Decoder & Analytic Surface Metadata Extractor
 * Re-exports SafePathStress and SafePathSplatShader on window.Py3sSpz for backward compatibility.
 */
(function (global) {
  'use strict';

  const SH_C0 = 0.28209479177387814;
  const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

  let spzModulePromise = null;

  function getSpzModule() {
    if (!spzModulePromise) {
      const spzUrl = new URL('./js/libs/spz.js', document.baseURI).href;
      spzModulePromise = import(spzUrl).then((m) => m.default());
    }
    return spzModulePromise;
  }

  function isGzipBytes(u8) {
    return Boolean(u8 && u8.byteLength >= 2 && u8[0] === 0x1f && u8[1] === 0x8b);
  }

  function clampByte(v) {
    return v <= 0 ? 0 : v >= 255 ? 255 : (v + 0.5) | 0;
  }

  function createPreallocatedG3dViews(G3D, count) {
    const { splatBuffer, splatBufferDataOffsetBytes } = G3D.SplatBuffer.preallocateUncompressed(count, 0);
    const buf = splatBuffer.bufferData;
    const f32 = IS_LITTLE_ENDIAN ? new Float32Array(buf, splatBufferDataOffsetBytes) : null;
    const dv = f32 ? null : new DataView(buf, splatBufferDataOffsetBytes);
    const u8 = new Uint8Array(buf, splatBufferDataOffsetBytes);
    return { splatBuffer, f32, dv, u8 };
  }

  function writeG3dSplatRecord(views, idx, px, py, pz, sx, sy, sz, qw, qx, qy, qz, r, g, b, a) {
    const fo = idx * 11;
    const bo = idx * 44;
    const { f32, dv, u8 } = views;
    const qLen = Math.hypot(qw, qx, qy, qz);
    let nqw = 1.0, nqx = 0.0, nqy = 0.0, nqz = 0.0;
    if (qLen > 1e-8) {
      const inv = 1.0 / qLen;
      nqw = qw * inv; nqx = qx * inv; nqy = qy * inv; nqz = qz * inv;
    }
    if (f32) {
      f32[fo] = px; f32[fo + 1] = py; f32[fo + 2] = pz;
      f32[fo + 3] = sx; f32[fo + 4] = sy; f32[fo + 5] = sz;
      f32[fo + 6] = nqw; f32[fo + 7] = nqx; f32[fo + 8] = nqy; f32[fo + 9] = nqz;
    } else {
      dv.setFloat32(bo, px, true); dv.setFloat32(bo + 4, py, true); dv.setFloat32(bo + 8, pz, true);
      dv.setFloat32(bo + 12, sx, true); dv.setFloat32(bo + 16, sy, true); dv.setFloat32(bo + 20, sz, true);
      dv.setFloat32(bo + 24, nqw, true); dv.setFloat32(bo + 28, nqx, true); dv.setFloat32(bo + 32, nqy, true); dv.setFloat32(bo + 36, nqz, true);
    }
    u8[bo + 40] = r; u8[bo + 41] = g; u8[bo + 42] = b; u8[bo + 43] = a;
  }

  function spzCloudToG3dBuffer(G3D, cloud, scaleMultiplier = 1.08, minAlpha = 34) {
    const n = (cloud && cloud.numPoints) ? cloud.numPoints : 0;
    const pos = cloud && cloud.positions;
    const sca = cloud && cloud.scales;
    const rot = cloud && cloud.rotations;
    const alp = cloud && cloud.alphas;
    const col = cloud && cloud.colors;
    let keep = 0;
    for (let i = 0; i < n; i++) {
      const aByte = clampByte((1 / (1 + Math.exp(-alp[i]))) * 255);
      if (aByte >= minAlpha) keep++;
    }
    const views = createPreallocatedG3dViews(G3D, keep);
    let w = 0;
    for (let i = 0; i < n; i++) {
      const aByte = clampByte((1 / (1 + Math.exp(-alp[i]))) * 255);
      if (aByte < minAlpha) continue;
      const p3 = i * 3;
      const p4 = i * 4;
      writeG3dSplatRecord(
        views, w++,
        pos[p3], pos[p3 + 1], pos[p3 + 2],
        Math.exp(sca[p3]) * scaleMultiplier,
        Math.exp(sca[p3 + 1]) * scaleMultiplier,
        Math.exp(sca[p3 + 2]) * scaleMultiplier,
        rot[p4 + 3], rot[p4], rot[p4 + 1], rot[p4 + 2],
        clampByte((0.5 + SH_C0 * col[p3]) * 255),
        clampByte((0.5 + SH_C0 * col[p3 + 1]) * 255),
        clampByte((0.5 + SH_C0 * col[p3 + 2]) * 255),
        aByte
      );
    }
    return views.splatBuffer;
  }

  function splat32ToG3dBuffer(G3D, splat32Bytes, minAlpha = 1) {
    const u8 = splat32Bytes instanceof Uint8Array ? splat32Bytes : new Uint8Array(splat32Bytes);
    const n = Math.floor(u8.byteLength / 32);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let keep = 0;
    for (let i = 0; i < n; i++) {
      if (u8[i * 32 + 27] >= minAlpha) keep++;
    }
    const views = createPreallocatedG3dViews(G3D, keep);
    let w = 0;
    for (let i = 0; i < n; i++) {
      const ib = i * 32;
      const a = u8[ib + 27];
      if (a < minAlpha) continue;
      writeG3dSplatRecord(
        views, w++,
        dv.getFloat32(ib, true), dv.getFloat32(ib + 4, true), dv.getFloat32(ib + 8, true),
        dv.getFloat32(ib + 12, true), dv.getFloat32(ib + 16, true), dv.getFloat32(ib + 20, true),
        (u8[ib + 28] - 128) / 128, (u8[ib + 29] - 128) / 128, (u8[ib + 30] - 128) / 128, (u8[ib + 31] - 128) / 128,
        u8[ib + 24], u8[ib + 25], u8[ib + 26], a
      );
    }
    return views.splatBuffer;
  }

  function extractAnalyticSurfaces(unpacked) {
    const raw = unpacked?.metadata?.rendering?.analyticSurfaces;
    if (raw && (Array.isArray(raw.obbs) || Array.isArray(raw.cyls))) {
      const obbs = Array.isArray(raw.obbs) ? raw.obbs : [];
      const cyls = Array.isArray(raw.cyls) ? raw.cyls : [];
      if (obbs.length > 0 || cyls.length > 0) return { obbs, cyls };
    }
    const script = unpacked?.metadata?.p3gScript;
    if (typeof script !== 'string' || !/nx\s*=\s*1\b/.test(script)) return null;
    const obbs = [];
    const cyls = [];
    const toRubPos = (p) => [p[0], p[2], -p[1]];
    const toRubDir = (d) => [d[0], d[2], -d[1]];
    const lines = script.split(/\r?\n/);
    for (const rawLine of lines) {
      const stmt = rawLine.split('#')[0].trim();
      if (!stmt || !/nx\s*=\s*1\b/.test(stmt) || !/ny\s*=\s*1\b/.test(stmt) || !/nz\s*=\s*1\b/.test(stmt)) continue;
      const boxM = stmt.match(/\bbox\(\s*([0-9.eE+-]+)\s*,\s*([0-9.eE+-]+)\s*,\s*([0-9.eE+-]+)\s*\)/);
      if (boxM && !/\b(?:rot|mirror|array|bevel|cut_cyl)\(/.test(stmt)) {
        const atM = stmt.match(/\bat\(\s*([0-9.eE+-]+)\s*,\s*([0-9.eE+-]+)\s*,\s*([0-9.eE+-]+)\s*\)/);
        const cx = atM ? parseFloat(atM[1]) : 0;
        const cy = atM ? parseFloat(atM[2]) : 0;
        const cz = atM ? parseFloat(atM[3]) : 0;
        obbs.push({
          c: toRubPos([cx, cy, cz]),
          u: toRubDir([1, 0, 0]),
          v: toRubDir([0, 1, 0]),
          w: toRubDir([0, 0, 1]),
          e: [parseFloat(boxM[1]) * 0.5, parseFloat(boxM[2]) * 0.5, parseFloat(boxM[3]) * 0.5],
        });
      }
      const cylM = stmt.match(/\bcyl\(\s*([0-9.eE+-]+)\s*,\s*([0-9.eE+-]+)/);
      if (cylM && !/\b(?:rot|mirror|array|bevel|cut_cyl)\(/.test(stmt)) {
        const atM = stmt.match(/\bat\(\s*([0-9.eE+-]+)\s*,\s*([0-9.eE+-]+)\s*,\s*([0-9.eE+-]+)\s*\)/);
        const cx = atM ? parseFloat(atM[1]) : 0;
        const cy = atM ? parseFloat(atM[2]) : 0;
        const cz = atM ? parseFloat(atM[3]) : 0;
        cyls.push({
          c: toRubPos([cx, cy, cz]),
          u: toRubDir([1, 0, 0]),
          v: toRubDir([0, 1, 0]),
          w: toRubDir([0, 0, 1]),
          r: parseFloat(cylM[1]),
          hh: parseFloat(cylM[2]) * 0.5,
        });
      }
    }
    return (obbs.length > 0 || cyls.length > 0) ? { obbs, cyls } : null;
  }

  async function decodeContainerToG3dBuffer(G3D, unpacked) {
    const spzBytes = unpacked.spzData;
    const encoding = unpacked.metadata?.splatEncoding || '';
    const analyticSurfaces = extractAnalyticSurfaces(unpacked);
    const scaleMult = analyticSurfaces ? 1.0 : 1.08;
    const assetBounds = unpacked.metadata?.asset?.bounds;
    const computeProfile = global.SafePathStress?.computeCloudStructuralProfile || (() => null);

    if (encoding === 'spz-v2' || isGzipBytes(spzBytes)) {
      const spz = await getSpzModule();
      const cloud = spz.loadSpzFromBuffer(spzBytes, { to: spz.CoordinateSystem.RUB });
      const splatBuffer = spzCloudToG3dBuffer(G3D, cloud, scaleMult, 34);
      const structProfile = computeProfile(cloud);
      if (structProfile && assetBounds && Array.isArray(assetBounds.min) && Array.isArray(assetBounds.max)) {
        structProfile.min = assetBounds.min.slice(0, 3);
        structProfile.max = assetBounds.max.slice(0, 3);
        structProfile.spanY = Math.max(0.06, structProfile.max[1] - structProfile.min[1]);
        const sx = Math.max(0.06, structProfile.max[0] - structProfile.min[0]);
        const sz = Math.max(0.06, structProfile.max[2] - structProfile.min[2]);
        structProfile.meanR = Math.max(0.04, 0.5 * Math.hypot(sx, sz) * 0.65);
      }
      return { splatBuffer, cloud, structProfile, analyticSurfaces, encoding: 'spz-v2', numPoints: cloud.numPoints || 0 };
    }
    const legacy = global.Py3sCodec.decodeSplat32Records(spzBytes);
    const splatBuffer = splat32ToG3dBuffer(G3D, spzBytes, 1);
    const structProfile = computeProfile({ numPoints: legacy.count, positions: legacy.positions });
    return { splatBuffer, cloud: { numPoints: legacy.count, positions: legacy.positions }, structProfile, analyticSurfaces: null, encoding: 'splat32', numPoints: legacy.count };
  }

  global.Py3sSpz = {
    getSpzModule,
    isGzipBytes,
    spzCloudToG3dBuffer,
    splat32ToG3dBuffer,
    decodeContainerToG3dBuffer,
    extractAnalyticSurfaces,
    computeCloudStructuralProfile: (...args) => global.SafePathStress.computeCloudStructuralProfile(...args),
    computeWheelchairLoadSafety: (...args) => global.SafePathStress.computeWheelchairLoadSafety(...args),
    applyCrispSplatShader: (...args) => global.SafePathSplatShader.applyCrispSplatShader(...args),
    installAnalyticSplatSurfaces: (...args) => global.SafePathSplatShader.installAnalyticSplatSurfaces(...args),
    syncAnalyticSplatLighting: (...args) => global.SafePathSplatShader.syncAnalyticSplatLighting(...args),
  };
})(window);
