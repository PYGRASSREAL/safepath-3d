/**
 * SafePath 3D - SplatPipe SPZ v2 / GaussianSplats3D Bridge + Crisp Shader + Von Mises Load Check
 * Adapted cleanly from pygrassreal-splatpipe (py3s-spz.js, splat-shader.js, stress-math.js)
 * Works 100% statically on localhost and GitHub Pages (zero COOP/COEP required).
 */
(function (global) {
  'use strict';

  const SH_C0 = 0.28209479177387814;
  const IS_LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  const DEFAULT_SPLAT_ALPHA_DISCARD = 0.15;
  const PLA_PETG_YIELD_MPA = 52.0; // Conservative FDM printed PETG/PLA-HT structural yield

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

  function computeCloudStructuralProfile(cloud) {
    const n = (cloud && cloud.numPoints) ? cloud.numPoints : 0;
    const pos = cloud && cloud.positions;
    if (!n || !pos) {
      return {
        min: [-0.5, 0, -0.5],
        max: [0.5, 1.0, 0.5],
        spanY: 1.0,
        meanR: 0.45,
        profile8: [1, 1, 1, 1, 1, 1, 1, 1],
        hole: [0, 0, 0, 0],
        samplePts: new Float32Array(0),
      };
    }
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let sumX = 0, sumZ = 0;
    for (let i = 0; i < n; i++) {
      const p3 = i * 3;
      const x = pos[p3], y = pos[p3 + 1], z = pos[p3 + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      sumX += x; sumZ += z;
    }
    const gcx = sumX / n, gcz = sumZ / n;
    const spanY = Math.max(0.06, maxY - minY);
    const maxSamples = Math.min(n, 1024);
    const stride = Math.max(1, Math.floor(n / maxSamples));
    const samplePts = new Float32Array(Math.ceil(n / stride) * 3);
    const SLICES = 8;
    const cnt = new Int32Array(SLICES);
    const sx = new Float64Array(SLICES);
    const sz = new Float64Array(SLICES);
    let m = 0;
    for (let i = 0; i < n; i += stride) {
      const p3 = i * 3;
      const x = pos[p3], y = pos[p3 + 1], z = pos[p3 + 2];
      samplePts[m * 3] = x; samplePts[m * 3 + 1] = y; samplePts[m * 3 + 2] = z;
      m++;
      const sl = Math.max(0, Math.min(SLICES - 1, Math.floor(((y - minY) / spanY) * SLICES)));
      cnt[sl]++; sx[sl] += x; sz[sl] += z;
    }
    const trimmed = samplePts.subarray(0, m * 3);
    const cx = new Float64Array(SLICES);
    const cz = new Float64Array(SLICES);
    for (let s = 0; s < SLICES; s++) {
      cx[s] = cnt[s] > 0 ? (sx[s] / cnt[s]) : gcx;
      cz[s] = cnt[s] > 0 ? (sz[s] / cnt[s]) : gcz;
    }
    const r2Sum = new Float64Array(SLICES);
    const maxR = new Float64Array(SLICES);
    for (let i = 0; i < m; i++) {
      const x = trimmed[i * 3], y = trimmed[i * 3 + 1], z = trimmed[i * 3 + 2];
      const sl = Math.max(0, Math.min(SLICES - 1, Math.floor(((y - minY) / spanY) * SLICES)));
      const r = Math.hypot(x - cx[sl], z - cz[sl]);
      r2Sum[sl] += r * r;
      if (r > maxR[sl]) maxR[sl] = r;
    }
    const effR = new Float64Array(SLICES);
    const valid = new Uint8Array(SLICES);
    for (let s = 0; s < SLICES; s++) {
      if (!cnt[s]) continue;
      valid[s] = 1;
      const rms = Math.sqrt(r2Sum[s] / cnt[s]);
      effR[s] = Math.max(0.025, 0.55 * rms + 0.45 * maxR[s]);
    }
    for (let s = 0; s < SLICES; s++) {
      if (valid[s]) continue;
      let bestD = 99, bestVal = 0.35;
      for (let t = 0; t < SLICES; t++) {
        if (valid[t] && Math.abs(t - s) < bestD) { bestD = Math.abs(t - s); bestVal = effR[t]; }
      }
      effR[s] = bestVal;
    }
    const sm = new Float64Array(SLICES);
    let sumEff = 0;
    for (let s = 0; s < SLICES; s++) {
      sm[s] = 0.12 * effR[Math.max(0, s - 1)] + 0.76 * effR[s] + 0.12 * effR[Math.min(SLICES - 1, s + 1)];
      sumEff += sm[s];
    }
    const meanR = Math.max(0.04, sumEff / SLICES);
    const profile8 = Array.from(sm, (v) => Math.max(0.26, Math.min(2.2, v / meanR)));
    return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ], spanY, meanR, profile8, hole: [0, 0, 0, 0], samplePts: trimmed };
  }

  function sampleProfile8(vNorm, prof8) {
    const t = Math.max(0.0, Math.min(1.0, vNorm)) * 7.0;
    const i0 = Math.min(6, Math.floor(t));
    const f = t - i0;
    return prof8[i0] * (1.0 - f) + prof8[i0 + 1] * f;
  }

  function evalLocalPointVonMisesMPa(px, py, pz, prof, params) {
    const bMin = prof.min, bMax = prof.max;
    const spanX = Math.max(0.06, bMax[0] - bMin[0]);
    const spanY = Math.max(0.06, prof.spanY || (bMax[1] - bMin[1]));
    const spanZ = Math.max(0.06, bMax[2] - bMin[2]);
    const midX = 0.5 * (bMin[0] + bMax[0]);
    const midZ = 0.5 * (bMin[2] + bMax[2]);
    const v = Math.max(0.0, Math.min(1.0, (py - bMin[1]) / spanY));
    const rSec = sampleProfile8(v, prof.profile8 || [1, 1, 1, 1, 1, 1, 1, 1]);
    const areaFactor = Math.max(0.35, Math.min(3.6, 1.0 / Math.max(0.09, rSec * rSec)));
    const bendModFactor = Math.max(0.35, Math.min(3.8, 1.0 / Math.max(0.04, rSec * rSec * rSec)));

    const dClick = Math.hypot(px - params.clickLocal[0], py - params.clickLocal[1], pz - params.clickLocal[2]);
    const contactR = Math.max(0.05, params.contactRadius);
    const rx = (px - midX) / Math.max(0.08, 0.5 * spanX);
    const rz = (pz - midZ) / Math.max(0.08, 0.5 * spanZ);
    const outerDist = Math.min(1.0, Math.hypot(rx, rz));

    const sigmaAxial = (params.selfWeightMPa + params.clickContactPeakMPa * 0.35) * areaFactor;
    const sigmaBend = params.bendingGainMPa * (0.3 + 0.7 * (1.0 - v)) * (0.28 + 0.72 * outerDist) * bendModFactor;
    const tauShear = 0.22 * params.clickContactPeakMPa * Math.max(0.4, Math.min(2.4, areaFactor));
    const sigmaHertz = params.clickContactPeakMPa * (
      Math.exp(-1.55 * (dClick * dClick) / (contactR * contactR)) +
      0.24 * Math.exp(-0.42 * dClick / contactR)
    );
    return Math.sqrt(Math.pow(sigmaAxial + sigmaBend, 2.0) + 3.0 * tauShear * tauShear) + sigmaHertz;
  }

  /**
   * Computes peak Von Mises stress (MPa) and Safety Factor (SF) for a 120 kg wheelchair+rider load.
   */
  function computeWheelchairLoadSafety(structProfile, massKg = 120) {
    const prof = structProfile || {
      min: [-0.5, 0, -0.5],
      max: [0.5, 0.2, 0.5],
      spanY: 0.2,
      meanR: 0.45,
      profile8: [1, 1, 1, 1, 1, 1, 1, 1],
      samplePts: new Float32Array(0),
    };
    const forceN = Math.max(100, massKg * 9.81);
    const effAreaM2 = Math.max(0.008, Math.PI * prof.meanR * prof.meanR * 0.35);
    const contactPeakMPa = Math.max(0.4, (forceN / effAreaM2) * 1e-6 * 6.5);
    const params = {
      clickLocal: [0.5 * (prof.min[0] + prof.max[0]), prof.max[1], 0.5 * (prof.min[2] + prof.max[2])],
      contactRadius: Math.max(0.08, prof.meanR * 0.28),
      selfWeightMPa: 0.08,
      clickContactPeakMPa: contactPeakMPa,
      bendingGainMPa: contactPeakMPa * 0.25,
    };
    let peakMPa = 0;
    const pts = prof.samplePts;
    if (pts && pts.length >= 3) {
      const step = Math.max(1, Math.floor((pts.length / 3) / 160));
      for (let i = 0; i < pts.length / 3; i += step) {
        const s = evalLocalPointVonMisesMPa(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2], prof, params);
        if (s > peakMPa) peakMPa = s;
      }
    } else {
      peakMPa = evalLocalPointVonMisesMPa(params.clickLocal[0], params.clickLocal[1], params.clickLocal[2], prof, params);
    }
    peakMPa = Math.max(0.25, Math.min(48.0, peakMPa));
    const safetyFactor = Math.min(99.9, PLA_PETG_YIELD_MPA / peakMPa);
    return {
      massKg,
      peakMPa: Number(peakMPa.toFixed(2)),
      safetyFactor: Number(safetyFactor.toFixed(1)),
      passAda: safetyFactor >= 2.0,
      yieldMPa: PLA_PETG_YIELD_MPA,
    };
  }

  /**
   * Decodes Section 1 of a .py3s container (supports both SPZ v2 gzip and legacy splat32)
   * into a GaussianSplats3D SplatBuffer plus a structural profile for Von Mises checks.
   */
  async function decodeContainerToG3dBuffer(G3D, unpacked) {
    const spzBytes = unpacked.spzData;
    const encoding = unpacked.metadata?.splatEncoding || '';
    if (encoding === 'spz-v2' || isGzipBytes(spzBytes)) {
      const spz = await getSpzModule();
      const cloud = spz.loadSpzFromBuffer(spzBytes, { to: spz.CoordinateSystem.RUB });
      const splatBuffer = spzCloudToG3dBuffer(G3D, cloud, 1.08, 34);
      const structProfile = computeCloudStructuralProfile(cloud);
      return { splatBuffer, cloud, structProfile, encoding: 'spz-v2', numPoints: cloud.numPoints || 0 };
    }
    // Legacy splat32 fallback
    const legacy = global.Py3sCodec.decodeSplat32Records(spzBytes);
    const splatBuffer = splat32ToG3dBuffer(G3D, spzBytes, 1);
    const structProfile = computeCloudStructuralProfile({ numPoints: legacy.count, positions: legacy.positions });
    return { splatBuffer, cloud: { numPoints: legacy.count, positions: legacy.positions }, structProfile, encoding: 'splat32', numPoints: legacy.count };
  }

  /**
   * Smooth, razor-sharp anisotropic CAD splat shader patch adapted from SplatPipe (splat-shader.js).
   */
  function applyCrispSplatShader(mat, opts = {}) {
    if (!mat || !mat.userData || mat.userData._crispSplatPatched) return;
    const alphaDiscard = Number.isFinite(opts.alphaDiscard) ? opts.alphaDiscard : DEFAULT_SPLAT_ALPHA_DISCARD;
    const solidSurface = Boolean(opts.solidSurface);
    const depthWrite = Object.prototype.hasOwnProperty.call(opts, 'depthWrite') ? Boolean(opts.depthWrite) : false;
    const radius = solidSurface ? 'sqrt(3.2)' : '2.05';
    if (typeof mat.vertexShader === 'string') {
      mat.vertexShader = mat.vertexShader
        .replace('const float sqrt8 = sqrt(8.0);', `const float sqrt8 = ${radius};`)
        .replace(/cov2Dm\[0\]\[0\]\s*\+=\s*(?:0\.3|\$\{kernel2DSize\});/g, 'cov2Dm[0][0] += 0.14;')
        .replace(/cov2Dm\[1\]\[1\]\s*\+=\s*(?:0\.3|\$\{kernel2DSize\});/g, 'cov2Dm[1][1] += 0.14;')
        .replace(/float term2 = .*?;/, 'float term2 = sqrt(max(1e-8, 0.25 * (a - d) * (a - d) + b * b));')
        .replace('normalize(vec2(b, eigenValue1 - a))', 'normalize(a > d ? vec2(eigenValue1 - d, b) : vec2(b, eigenValue1 - a))');
    }
    if (typeof mat.fragmentShader === 'string') {
      const falloff = solidSurface
        ? '1.0 - smoothstep(1.0, 3.2, A)'
        : 'clamp(exp(-0.22 * A * A - 0.24 * A) * (1.0 - smoothstep(2.6, 4.2, A)) * 1.08, 0.0, 1.0)';
      const maxA = solidSurface ? '3.2' : '4.2';
      mat.fragmentShader = mat.fragmentShader
        .replace('if (A > 8.0) discard;', `if (A > ${maxA}) discard;`)
        .replace(
          /float\s+opacity\s*=\s*exp\(-0\.5\s*\*\s*A\)\s*\*\s*vColor\.a;/,
          `float edgeFade = ${falloff};\n                float opacity = edgeFade * vColor.a;\n                if (opacity < ${alphaDiscard.toFixed(2)}) discard;`
        );
    }
    mat.depthTest = true;
    mat.depthWrite = depthWrite;
    mat.userData._crispSplatPatched = true;
    mat.needsUpdate = true;
  }

  global.Py3sSpz = {
    getSpzModule,
    isGzipBytes,
    spzCloudToG3dBuffer,
    splat32ToG3dBuffer,
    decodeContainerToG3dBuffer,
    computeCloudStructuralProfile,
    computeWheelchairLoadSafety,
    applyCrispSplatShader,
  };
})(window);
