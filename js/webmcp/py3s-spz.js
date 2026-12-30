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

  function extractAnalyticSurfaces(unpacked) {
    const raw = unpacked?.metadata?.rendering?.analyticSurfaces;
    if (raw && (Array.isArray(raw.obbs) || Array.isArray(raw.cyls))) {
      const obbs = Array.isArray(raw.obbs) ? raw.obbs : [];
      const cyls = Array.isArray(raw.cyls) ? raw.cyls : [];
      if (obbs.length > 0 || cyls.length > 0) return { obbs, cyls };
    }
    // Lightweight fallback parser for external SplatPipe .py3s files containing pure nx=1, ny=1, nz=1 box/cyl statements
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

  /**
   * Decodes Section 1 of a .py3s container (supports both SPZ v2 gzip and legacy splat32)
   * into a GaussianSplats3D SplatBuffer plus structural profile & analytic surface metadata.
   */
  async function decodeContainerToG3dBuffer(G3D, unpacked) {
    const spzBytes = unpacked.spzData;
    const encoding = unpacked.metadata?.splatEncoding || '';
    const analyticSurfaces = extractAnalyticSurfaces(unpacked);
    const scaleMult = analyticSurfaces ? 1.0 : 1.08;
    const assetBounds = unpacked.metadata?.asset?.bounds;

    if (encoding === 'spz-v2' || isGzipBytes(spzBytes)) {
      const spz = await getSpzModule();
      const cloud = spz.loadSpzFromBuffer(spzBytes, { to: spz.CoordinateSystem.RUB });
      const splatBuffer = spzCloudToG3dBuffer(G3D, cloud, scaleMult, 34);
      const structProfile = computeCloudStructuralProfile(cloud);
      if (assetBounds && Array.isArray(assetBounds.min) && Array.isArray(assetBounds.max)) {
        structProfile.min = assetBounds.min.slice(0, 3);
        structProfile.max = assetBounds.max.slice(0, 3);
        structProfile.spanY = Math.max(0.06, structProfile.max[1] - structProfile.min[1]);
        const sx = Math.max(0.06, structProfile.max[0] - structProfile.min[0]);
        const sz = Math.max(0.06, structProfile.max[2] - structProfile.min[2]);
        structProfile.meanR = Math.max(0.04, 0.5 * Math.hypot(sx, sz) * 0.65);
      }
      return { splatBuffer, cloud, structProfile, analyticSurfaces, encoding: 'spz-v2', numPoints: cloud.numPoints || 0 };
    }
    // Legacy splat32 fallback
    const legacy = global.Py3sCodec.decodeSplat32Records(spzBytes);
    const splatBuffer = splat32ToG3dBuffer(G3D, spzBytes, 1);
    const structProfile = computeCloudStructuralProfile({ numPoints: legacy.count, positions: legacy.positions });
    return { splatBuffer, cloud: { numPoints: legacy.count, positions: legacy.positions }, structProfile, analyticSurfaces: null, encoding: 'splat32', numPoints: legacy.count };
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

  function syncAnalyticSplatLighting(viewer, sunDir, lightTint) {
    const u = viewer?.splatMesh?.material?.uniforms;
    if (!u) return;
    if (u.uStudioSunDir && Array.isArray(sunDir) && sunDir.length >= 3) {
      const len = Math.hypot(sunDir[0], sunDir[1], sunDir[2]) || 1;
      u.uStudioSunDir.value.set(sunDir[0] / len, sunDir[1] / len, sunDir[2] / len);
    }
    if (u.uStudioLightTint && Array.isArray(lightTint) && lightTint.length >= 3) {
      u.uStudioLightTint.value.set(lightTint[0], lightTint[1], lightTint[2]);
    }
  }

  /**
   * Ports PyGrassReal SplatPipe's Analytic Square-Tile Box Retopology (`box-splat-surface.js`)
   * and Analytic Ray-Cast Cylinder (`cyl-splat-surface.js`) shaders into GaussianSplats3D DropInViewer.
   * Renders 100% smooth, flat-plane / mathematically curved 3DGS with exact hardware depthWrite & gl_FragDepth.
   */
  function installAnalyticSplatSurfaces(THREE, viewer, entities, skyLighting = null) {
    const mat = viewer?.splatMesh?.material;
    if (!THREE || !mat || !mat.uniforms || mat.userData?._analyticSurfacesPatched) return false;
    const vHook = 'vPosition *= sqrt8;';
    const fHook = 'float opacity = edgeFade * vColor.a;';
    if (typeof mat.vertexShader !== 'string' || typeof mat.fragmentShader !== 'string') return false;
    if (!mat.vertexShader.includes(vHook) || !mat.fragmentShader.includes(fHook)) return false;

    const obbRanges = Array.from({ length: 32 }, () => new THREE.Vector2(0, 0));
    const cylRanges = Array.from({ length: 32 }, () => new THREE.Vector2(0, 0));
    const obbList = [];
    const cylList = [];

    for (let i = 0; i < Math.min(32, entities.length); i++) {
      const surf = entities[i]?.analyticSurfaces;
      if (!surf) continue;
      if (Array.isArray(surf.obbs) && surf.obbs.length > 0) {
        const cnt = Math.min(32, surf.obbs.length);
        obbRanges[i].set(obbList.length, cnt);
        for (let k = 0; k < cnt; k++) obbList.push(surf.obbs[k]);
      }
      if (Array.isArray(surf.cyls) && surf.cyls.length > 0) {
        const cnt = Math.min(32, surf.cyls.length);
        cylRanges[i].set(cylList.length, cnt);
        for (let k = 0; k < cnt; k++) cylList.push(surf.cyls[k]);
      }
    }

    if (obbList.length === 0 && cylList.length === 0) return false;

    const obbRows = Math.max(1, obbList.length);
    const obbData = new Float32Array(obbRows * 20);
    for (let r = 0; r < obbList.length; r++) {
      const b = obbList[r];
      const o = r * 20;
      obbData[o] = b.c[0]; obbData[o + 1] = b.c[1]; obbData[o + 2] = b.c[2];
      obbData[o + 4] = b.u[0]; obbData[o + 5] = b.u[1]; obbData[o + 6] = b.u[2]; obbData[o + 7] = b.e[0];
      obbData[o + 8] = b.v[0]; obbData[o + 9] = b.v[1]; obbData[o + 10] = b.v[2]; obbData[o + 11] = b.e[1];
      obbData[o + 12] = b.w[0]; obbData[o + 13] = b.w[1]; obbData[o + 14] = b.w[2]; obbData[o + 15] = b.e[2];
      obbData[o + 16] = b.e[0]; obbData[o + 17] = b.e[1]; obbData[o + 18] = b.e[2];
    }
    const obbTex = new THREE.DataTexture(obbData, 5, obbRows, THREE.RGBAFormat, THREE.FloatType);
    obbTex.minFilter = THREE.NearestFilter;
    obbTex.magFilter = THREE.NearestFilter;
    obbTex.generateMipmaps = false;
    obbTex.flipY = false;
    obbTex.needsUpdate = true;

    const cylRows = Math.max(1, cylList.length);
    const cylData = new Float32Array(cylRows * 16);
    for (let r = 0; r < cylList.length; r++) {
      const c = cylList[r];
      const o = r * 16;
      cylData[o] = c.c[0]; cylData[o + 1] = c.c[1]; cylData[o + 2] = c.c[2]; cylData[o + 3] = c.r;
      cylData[o + 4] = c.u[0]; cylData[o + 5] = c.u[1]; cylData[o + 6] = c.u[2]; cylData[o + 7] = c.hh;
      cylData[o + 8] = c.v[0]; cylData[o + 9] = c.v[1]; cylData[o + 10] = c.v[2];
      cylData[o + 12] = c.w[0]; cylData[o + 13] = c.w[1]; cylData[o + 14] = c.w[2];
    }
    const cylTex = new THREE.DataTexture(cylData, 4, cylRows, THREE.RGBAFormat, THREE.FloatType);
    cylTex.minFilter = THREE.NearestFilter;
    cylTex.magFilter = THREE.NearestFilter;
    cylTex.generateMipmaps = false;
    cylTex.flipY = false;
    cylTex.needsUpdate = true;

    const initSun = skyLighting?.sunDir ? new THREE.Vector3(...skyLighting.sunDir).normalize() : new THREE.Vector3(0.48, 0.68, 0.55).normalize();
    const initTint = skyLighting?.lightTint ? new THREE.Vector3(...skyLighting.lightTint) : new THREE.Vector3(1.0, 1.0, 1.0);

    mat.extensions = { ...(mat.extensions || {}), derivatives: true, fragDepth: true };
    mat.uniforms.uObbTex = { value: obbTex };
    mat.uniforms.uObbTexH = { value: obbRows };
    mat.uniforms.uObbRange = { value: obbRanges };
    mat.uniforms.uCylTex = { value: cylTex };
    mat.uniforms.uCylTexH = { value: cylRows };
    mat.uniforms.uCylRange = { value: cylRanges };
    mat.uniforms.uStudioSunDir = { value: initSun };
    mat.uniforms.uStudioLightTint = { value: initTint };

    const vDecls = [
      'uniform highp sampler2D uObbTex; uniform float uObbTexH; uniform vec2 uObbRange[32];',
      'uniform highp sampler2D uCylTex; uniform float uCylTexH; uniform vec2 uCylRange[32];',
      'varying float vBoxTile; varying vec2 vBoxTileUv; varying vec3 vBoxWorldPos; varying vec3 vBoxWorldNorm;',
      'varying vec4 vCylRayOrig; varying vec3 vCylRayDir; varying vec3 vCylViewRay; varying vec3 vCylWorldRay;',
      'varying vec3 vCylNorm0; varying vec3 vCylNorm1; varying vec3 vCylNorm2;\n',
    ].join('\n');

    let vShader = mat.vertexShader;
    const clipAnchor = 'vec4 clipCenter = projectionMatrix * viewCenter;';
    if (vShader.includes(clipAnchor)) {
      vShader = vShader
        .replace(
          clipAnchor,
          `bool bAnalytic = (int(sceneIndex) >= 0 && int(sceneIndex) < 32 && (uObbRange[int(sceneIndex)].y > 0.5 || uCylRange[int(sceneIndex)].y > 0.5));\n            ${clipAnchor}`
        )
        .replace(
          'if (clipCenter.z < -clip || clipCenter.x < -clip || clipCenter.x > clip || clipCenter.y < -clip || clipCenter.y > clip)',
          'if (!bAnalytic && (clipCenter.z < -clip || clipCenter.x < -clip || clipCenter.x > clip || clipCenter.y < -clip || clipCenter.y > clip))'
        )
        .replace(
          'if (eigenValue2 <= 0.0) return;',
          'if (!bAnalytic && eigenValue2 <= 0.0) return;'
        );
    }

    const patchedVert = vShader.replace(vHook, `
    vBoxTile = 0.0;
    vBoxTileUv = vec2(0.0);
    vBoxWorldPos = vec3(0.0);
    vBoxWorldNorm = vec3(0.0, 1.0, 0.0);
    vCylRayOrig = vec4(0.0);
    vCylRayDir = vec3(0.0);
    vCylViewRay = vec3(0.0, 0.0, -1.0);
    vCylWorldRay = vec3(0.0, 0.0, -1.0);
    vCylNorm0 = vec3(1.0, 0.0, 0.0);
    vCylNorm1 = vec3(0.0, 1.0, 0.0);
    vCylNorm2 = vec3(0.0, 0.0, 1.0);
    {
      int aScene = int(sceneIndex);
      vec2 bRange = (aScene >= 0 && aScene < 32) ? uObbRange[aScene] : vec2(0.0);
      vec2 cRange = (aScene >= 0 && aScene < 32) ? uCylRange[aScene] : vec2(0.0);
      int obbStart = int(bRange.x + 0.5);
      int obbCnt = int(bRange.y + 0.5);
      int cylStart = int(cRange.x + 0.5);
      int cylCnt = int(cRange.y + 0.5);
      if (obbCnt > 0 || cylCnt > 0) {
        vec3 bestC = vec3(0.0), bestCU = vec3(1.0, 0.0, 0.0), bestCV = vec3(0.0, 0.0, -1.0), bestCW = vec3(0.0, 1.0, 0.0);
        float bestCR = 0.0, bestCH = 0.0, bestCylErr = 1.0e20;
        for (int k = 0; k < 32; k++) {
          if (k >= cylCnt) break;
          float ry = (float(cylStart + k) + 0.5) / uCylTexH;
          vec4 c0 = textureLod(uCylTex, vec2(0.125, ry), 0.0);
          vec4 c1 = textureLod(uCylTex, vec2(0.375, ry), 0.0);
          vec4 c2 = textureLod(uCylTex, vec2(0.625, ry), 0.0);
          vec4 c3 = textureLod(uCylTex, vec2(0.875, ry), 0.0);
          float posD = length(splatCenter - c0.xyz);
          float su = sqrt(max(dot(c1.xyz, Vrk * c1.xyz), 0.0));
          float sv = sqrt(max(dot(c2.xyz, Vrk * c2.xyz), 0.0));
          float sw = sqrt(max(dot(c3.xyz, Vrk * c3.xyz), 0.0));
          float cErr = posD + 0.35 * (abs(su - c0.w) + abs(sv - c0.w) + abs(sw - c1.w));
          if (cErr < bestCylErr) {
            bestCylErr = cErr;
            bestC = c0.xyz; bestCR = c0.w;
            bestCU = c1.xyz; bestCH = c1.w;
            bestCV = c2.xyz; bestCW = c3.xyz;
          }
        }

        vec3 bestCenter = vec3(0.0), bestU = vec3(1.0, 0.0, 0.0), bestV = vec3(0.0, 1.0, 0.0), bestW = vec3(0.0, 0.0, 1.0);
        vec3 bestExt = vec3(0.0), bestCell = vec3(1.0), bestLp = vec3(0.0);
        float bestObbErr = 1.0e20;
        for (int k = 0; k < 32; k++) {
          if (k >= obbCnt) break;
          float ry = (float(obbStart + k) + 0.5) / uObbTexH;
          vec4 t0 = textureLod(uObbTex, vec2(0.1, ry), 0.0);
          vec4 t1 = textureLod(uObbTex, vec2(0.3, ry), 0.0);
          vec4 t2 = textureLod(uObbTex, vec2(0.5, ry), 0.0);
          vec4 t3 = textureLod(uObbTex, vec2(0.7, ry), 0.0);
          vec4 t4 = textureLod(uObbTex, vec2(0.9, ry), 0.0);
          vec3 rel = splatCenter - t0.xyz;
          vec3 lp = vec3(dot(rel, t1.xyz), dot(rel, t2.xyz), dot(rel, t3.xyz));
          vec3 ext = vec3(t1.w, t2.w, t3.w);
          vec3 q = abs(lp) - ext;
          float outside = length(max(q, vec3(0.0)));
          float posErr = outside > 0.0 ? outside : abs(max(q.x, max(q.y, q.z)));
          vec3 dd = abs(q);
          vec3 sAxis = vec3(
            sqrt(max(dot(t1.xyz, Vrk * t1.xyz), 0.0)),
            sqrt(max(dot(t2.xyz, Vrk * t2.xyz), 0.0)),
            sqrt(max(dot(t3.xyz, Vrk * t3.xyz), 0.0))
          );
          float sErr = (dd.x <= dd.y && dd.x <= dd.z)
            ? (abs(sAxis.y - t4.y) + abs(sAxis.z - t4.z) + 2.0 * sAxis.x)
            : (dd.y <= dd.z)
              ? (abs(sAxis.z - t4.z) + abs(sAxis.x - t4.x) + 2.0 * sAxis.y)
              : (abs(sAxis.x - t4.x) + abs(sAxis.y - t4.y) + 2.0 * sAxis.z);
          float err = posErr + 0.25 * sErr;
          if (err < bestObbErr) {
            bestObbErr = err;
            bestCenter = t0.xyz; bestU = t1.xyz; bestV = t2.xyz; bestW = t3.xyz;
            bestExt = ext; bestCell = t4.xyz; bestLp = lp;
          }
        }

        if (cylCnt > 0 && bestCylErr < 0.045 && (obbCnt == 0 || bestCylErr < bestObbErr)) {
          mat3 mv3 = mat3(transformModelViewMatrix);
          vec3 cView = (transformModelViewMatrix * vec4(bestC, 1.0)).xyz;
          vec3 a0 = mv3 * (bestCU * bestCR);
          vec3 a1 = mv3 * (bestCW * bestCH);
          vec3 a2 = mv3 * (bestCV * bestCR);
          vec3 r0 = cross(a1, a2);
          vec3 r1 = cross(a2, a0);
          vec3 r2 = cross(a0, a1);
          float detA = dot(a0, r0);
          float invDet = (detA >= 0.0 ? 1.0 : -1.0) / max(abs(detA), 1.0e-8);

          vec2 ndcMin = vec2(1.0e9);
          vec2 ndcMax = vec2(-1.0e9);
          bool anyInFront = false;
          bool nearClip = false;
          for (int s0 = -1; s0 <= 1; s0 += 2) {
            for (int s1 = -1; s1 <= 1; s1 += 2) {
              for (int s2 = -1; s2 <= 1; s2 += 2) {
                vec3 p = cView + float(s0) * a0 + float(s1) * a1 + float(s2) * a2;
                if (p.z < -0.05) {
                  anyInFront = true;
                  vec4 cp = projectionMatrix * vec4(p, 1.0);
                  vec2 sc = cp.xy / max(cp.w, 1.0e-5);
                  ndcMin = min(ndcMin, sc);
                  ndcMax = max(ndcMax, sc);
                } else {
                  nearClip = true;
                }
              }
            }
          }
          if (!anyInFront) {
            gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
            return;
          }
          if (nearClip) {
            ndcMin = vec2(-1.0);
            ndcMax = vec2(1.0);
          } else {
            ndcMin = max(ndcMin - 0.015, vec2(-1.05));
            ndcMax = min(ndcMax + 0.015, vec2(1.05));
            if (ndcMax.x < -1.0 || ndcMin.x > 1.0 || ndcMax.y < -1.0 || ndcMin.y > 1.0) {
              gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
              return;
            }
          }
          vec2 qCorner = clamp(vPosition.xy, -1.0, 1.0) * 0.5 + 0.5;
          vec2 ndc = mix(ndcMin, ndcMax, qCorner);
          vec3 viewRay = vec3(ndc / vec2(projectionMatrix[0][0], projectionMatrix[1][1]), -1.0);
          vec3 oCan = -vec3(dot(r0, cView), dot(r1, cView), dot(r2, cView)) * invDet;
          vec3 dCan = vec3(dot(r0, viewRay), dot(r1, viewRay), dot(r2, viewRay)) * invDet;
          mat3 eyeToWorld = transpose(mat3(viewMatrix));
          vCylRayOrig = vec4(oCan, 1.0);
          vCylRayDir = dCan;
          vCylViewRay = viewRay;
          vCylWorldRay = eyeToWorld * viewRay;
          vCylNorm0 = eyeToWorld * (r0 * invDet);
          vCylNorm1 = eyeToWorld * (r1 * invDet);
          vCylNorm2 = eyeToWorld * (r2 * invDet);
          vPosition = vec2(0.0);
          gl_Position = vec4(ndc, 0.0, 1.0);
        } else if (obbCnt > 0 && bestObbErr < 0.08) {
          vec3 obbDist = abs(abs(bestLp) - bestExt);
          vec3 nAxis, tU, tV;
          vec2 uv, edge, halfCell;
          float faceSign, extAxis;
          if (obbDist.x <= obbDist.y && obbDist.x <= obbDist.z) {
            faceSign = bestLp.x >= 0.0 ? 1.0 : -1.0;
            nAxis = bestU * faceSign; extAxis = bestExt.x;
            tU = bestV; tV = bestW; uv = vec2(bestLp.y, bestLp.z);
            edge = vec2(bestExt.y, bestExt.z); halfCell = max(vec2(bestCell.y, bestCell.z), vec2(1e-5));
          } else if (obbDist.y <= obbDist.z) {
            faceSign = bestLp.y >= 0.0 ? 1.0 : -1.0;
            nAxis = bestV * faceSign; extAxis = bestExt.y;
            tU = bestW; tV = bestU; uv = vec2(bestLp.z, bestLp.x);
            edge = vec2(bestExt.z, bestExt.x); halfCell = max(vec2(bestCell.z, bestCell.x), vec2(1e-5));
          } else {
            faceSign = bestLp.z >= 0.0 ? 1.0 : -1.0;
            nAxis = bestW * faceSign; extAxis = bestExt.z;
            tU = bestU; tV = bestV; uv = vec2(bestLp.x, bestLp.y);
            edge = vec2(bestExt.x, bestExt.y); halfCell = max(vec2(bestCell.x, bestCell.y), vec2(1e-5));
          }
          mat3 mv3 = mat3(transformModelViewMatrix);
          vec3 normalView = cross(mv3 * tU, mv3 * tV) * faceSign;
          vec3 facePointView = (transformModelViewMatrix * vec4(bestCenter + nAxis * extAxis, 1.0)).xyz;
          if (dot(normalView, facePointView) >= 0.0) {
            gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
            return;
          }
          vec2 corner = clamp(uv + vPosition.xy * (halfCell * 1.02), -edge, edge);
          vec3 boxLocalPos = bestCenter + nAxis * extAxis + tU * corner.x + tV * corner.y;
          vBoxTileUv = (corner - uv) / halfCell;
          vBoxTile = 1.0;
          vPosition = vec2(0.0);
          viewCenter = transformModelViewMatrix * vec4(boxLocalPos, 1.0);
          gl_Position = projectionMatrix * viewCenter;
          mat3 bEyeToWorld = transpose(mat3(viewMatrix));
          vBoxWorldNorm = normalize(bEyeToWorld * normalize(normalView));
          vBoxWorldPos = bEyeToWorld * viewCenter.xyz + cameraPosition;
        }
      }
    }
    ${vHook}`);
    mat.vertexShader = patchedVert.includes('#include <common>')
      ? patchedVert.replace('#include <common>', `#include <common>\n${vDecls}`)
      : (vDecls + patchedVert);

    const fDecls = [
      'uniform mat4 projectionMatrix;',
      'uniform vec3 uStudioSunDir;',
      'uniform vec3 uStudioLightTint;',
      'varying float vBoxTile; varying vec2 vBoxTileUv; varying vec3 vBoxWorldPos; varying vec3 vBoxWorldNorm;',
      'varying vec4 vCylRayOrig; varying vec3 vCylRayDir; varying vec3 vCylViewRay; varying vec3 vCylWorldRay;',
      'varying vec3 vCylNorm0; varying vec3 vCylNorm1; varying vec3 vCylNorm2;',
      `vec3 shadeAnalyticSurface(vec3 baseCol, vec3 nW, vec3 worldPos) {
        vec3 n = normalize(nW);
        vec3 keyDir = normalize(uStudioSunDir);
        vec3 fillDir = normalize(vec3(-0.62, 0.42, 0.66));
        vec3 viewDir = normalize(cameraPosition - worldPos);
        float nKey = max(0.0, dot(n, keyDir));
        float nFill = max(0.0, dot(n, fillDir));
        float hemi = 0.5 + 0.5 * n.y;
        vec3 hVec = normalize(keyDir + viewDir);
        float spec = pow(max(0.0, dot(n, hVec)), 28.0) * 0.08;
        float shade = clamp(0.46 + 0.42 * nKey + 0.14 * nFill + 0.12 * hemi, 0.42, 1.06);
        return clamp((baseCol * shade + vec3(spec)) * uStudioLightTint, 0.0, 1.0);
      }\n`,
    ].join('\n');

    const patchedFrag = mat.fragmentShader.replace(fHook, `float outFragDepth = gl_FragCoord.z;
    ${fHook}
    if (vBoxTile > 0.5) {
      if (max(abs(vBoxTileUv.x), abs(vBoxTileUv.y)) > 1.003) discard;
      color = shadeAnalyticSurface(vColor.rgb, vBoxWorldNorm, vBoxWorldPos);
      opacity = 1.0;
      outFragDepth = gl_FragCoord.z;
    } else if (vCylRayOrig.w > 0.5) {
      vec3 cOrig = vCylRayOrig.xyz;
      vec3 cDir = vCylRayDir;
      float tBest = 1.0e20;
      vec3 qNorm = vec3(0.0, 1.0, 0.0);
      float ca = dot(cDir.xz, cDir.xz);
      float cb = dot(cOrig.xz, cDir.xz);
      float cc = dot(cOrig.xz, cOrig.xz) - 1.0;
      if (ca > 1.0e-8) {
        float disc = cb * cb - ca * cc;
        if (disc >= 0.0) {
          float sq = sqrt(disc);
          float t0 = (-cb - sq) / ca;
          float t1 = (-cb + sq) / ca;
          if (t0 > 0.001 && abs(cOrig.y + t0 * cDir.y) <= 1.0) {
            tBest = t0;
            vec2 hx = cOrig.xz + t0 * cDir.xz;
            qNorm = vec3(hx.x, 0.0, hx.y);
          } else if (t1 > 0.001 && abs(cOrig.y + t1 * cDir.y) <= 1.0) {
            tBest = t1;
            vec2 hx = cOrig.xz + t1 * cDir.xz;
            qNorm = vec3(hx.x, 0.0, hx.y);
          }
        }
      }
      if (abs(cDir.y) > 1.0e-6) {
        for (int cap = 0; cap < 2; cap++) {
          float sy = cap == 0 ? 1.0 : -1.0;
          float tc = (sy - cOrig.y) / cDir.y;
          if (tc > 0.001 && tc < tBest) {
            vec2 pxz = cOrig.xz + tc * cDir.xz;
            if (dot(pxz, pxz) <= 1.0) {
              tBest = tc;
              qNorm = vec3(0.0, sy, 0.0);
            }
          }
        }
      }
      if (tBest > 1.0e19) discard;
      float clipZ = projectionMatrix[2][2] * (-tBest) + projectionMatrix[3][2];
      float clipW = projectionMatrix[2][3] * (-tBest) + projectionMatrix[3][3];
      float ndcZ = clipZ / max(clipW, 1.0e-5);
      if (ndcZ < -1.0 || ndcZ > 1.0) discard;
      outFragDepth = clamp(0.5 * ndcZ + 0.5, 0.0, 0.999999);
      if (dot(cDir, qNorm) > 0.0) qNorm = -qNorm;
      vec3 nWorld = normalize(vCylNorm0 * qNorm.x + vCylNorm1 * qNorm.y + vCylNorm2 * qNorm.z);
      vec3 worldPos = cameraPosition + tBest * vCylWorldRay;
      color = shadeAnalyticSurface(vColor.rgb, nWorld, worldPos);
      opacity = 1.0;
    }`).replace(/}\s*$/, `
    #if __VERSION__ >= 300
      gl_FragDepth = outFragDepth;
    #elif defined(GL_EXT_frag_depth)
      gl_FragDepthEXT = outFragDepth;
    #endif
  }`);
    mat.fragmentShader = patchedFrag.includes('#include <common>')
      ? patchedFrag.replace('#include <common>', `#include <common>\n${fDecls}`)
      : (fDecls + patchedFrag);

    mat.depthTest = true;
    mat.depthWrite = true;
    mat.userData._analyticSurfacesPatched = true;
    mat.needsUpdate = true;
    return true;
  }

  global.Py3sSpz = {
    getSpzModule,
    isGzipBytes,
    spzCloudToG3dBuffer,
    splat32ToG3dBuffer,
    decodeContainerToG3dBuffer,
    extractAnalyticSurfaces,
    computeCloudStructuralProfile,
    computeWheelchairLoadSafety,
    applyCrispSplatShader,
    installAnalyticSplatSurfaces,
    syncAnalyticSplatLighting,
  };
})(window);
