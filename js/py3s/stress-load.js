/**
 * SafePath 3D - Structural Profile & 120 kg ADA Wheelchair Von Mises Load Check
 * Extracted cleanly from SplatPipe stress-math.js for modular readability.
 */
(function (global) {
  'use strict';

  const PLA_PETG_YIELD_MPA = 52.0; // Conservative FDM printed PETG/PLA-HT structural yield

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

  global.SafePathStress = {
    PLA_PETG_YIELD_MPA,
    computeCloudStructuralProfile,
    computeWheelchairLoadSafety,
  };
})(window);
