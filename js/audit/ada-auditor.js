/**
 * SafePath 3D - ADA Wheelchair Clearance Auditor, Preset Layouts & Live Room Auto-Fixer
 */
(function (global) {
  'use strict';

  const WHEELCHAIR_WIDTH_M = 0.76;
  const ADA_CLEARANCE_MIN_M = 0.90;
  const ROOM_HALF_X = 5.6;
  const ROOM_HALF_Z = 4.6;

  function getWorldFootprint(p) {
    const dims = p.dimensions || [1.0, 1.0, 1.0];
    const yaw = p.yaw || 0;
    const c = Math.abs(Math.cos(yaw));
    const s = Math.abs(Math.sin(yaw));
    const w = dims[0] * c + dims[2] * s;
    const d = dims[0] * s + dims[2] * c;
    return {
      cx: p.x || 0, cz: p.z || 0, w, d,
      minX: (p.x || 0) - w * 0.5, maxX: (p.x || 0) + w * 0.5,
      minZ: (p.z || 0) - d * 0.5, maxZ: (p.z || 0) + d * 0.5,
    };
  }

  function boxesOverlapXZ(ax, az, aw, ad, bx, bz, bw, bd, pad = 0.50) {
    return (
      Math.abs(ax - bx) < (aw * 0.5 + bw * 0.5 + pad) &&
      Math.abs(az - bz) < (ad * 0.5 + bd * 0.5 + pad)
    );
  }

  function auditAdaBarriers({ placements = [], wheelchairWidthM = WHEELCHAIR_WIDTH_M } = {}) {
    const list = Array.isArray(placements) ? placements : [];
    const ramps = list.filter((p) => p.slug === '16_modular_threshold_ramp');
    const bumpers = list.filter((p) => p.slug === '18_corner_bumper_guard_set');
    const barriers = [];
    const advisories = [];

    for (const p of list) {
      if (p.slug === '01_raised_door_threshold' || p.slug === '02_entry_two_step_stairs') {
        const hasRamp = ramps.some((r) => Math.hypot((r.x || 0) - (p.x || 0), (r.z || 0) - (p.z || 0)) <= 1.45);
        if (!hasRamp) {
          barriers.push({
            type: 'unbridged_step', severity: 'high', penalty: 22, slug: p.slug,
            x: p.x || 0, z: p.z || 0, radius: 0.78,
            label: `${p.nameTh || p.name} (No Ramp)`,
            detail: `Unbridged ${p.slug === '01_raised_door_threshold' ? '9cm door threshold' : '2-step stairs'} blocks 0.76m wheelchair casters.`,
            recommendation: 'Add 16_modular_threshold_ramp (embedded .3MF 3D print) flush against barrier.',
          });
        }
      }
      if (p.slug === '05_loose_rug_edge_hazard') {
        barriers.push({
          type: 'trip_hazard', severity: 'high', penalty: 21, slug: p.slug,
          x: p.x || 0, z: p.z || 0, radius: 0.85,
          label: `${p.nameTh || p.name} (Trip Hazard)`,
          detail: 'Curled rug edge poses high fall risk for walkers and catches wheelchair front casters.',
          recommendation: 'Remove loose rug or replace with flush anti-slip floor tape.',
        });
      }
      if (p.slug === '08_sharp_coffee_table' && bumpers.length === 0) {
        advisories.push({
          type: 'sharp_corner', severity: 'advisory', slug: p.slug,
          x: p.x || 0, z: p.z || 0,
          label: `${p.nameTh || p.name} (Sharp Corners)`,
          recommendation: 'Print & snap 18_corner_bumper_guard_set (TPU filament) onto table corners.',
        });
      }
    }

    const solidItems = list.filter((p) =>
      p.slug !== '04_doorframe_archway' &&
      p.slug !== '01_raised_door_threshold' &&
      p.slug !== '05_loose_rug_edge_hazard' &&
      p.slug !== '16_modular_threshold_ramp' &&
      p.slug !== '18_corner_bumper_guard_set' &&
      p.slug !== '19_ergonomic_door_lever' &&
      p.slug !== '17_wall_grab_bar_mount'
    );

    const seenNarrow = new Set();
    for (let i = 0; i < solidItems.length; i++) {
      for (let j = i + 1; j < solidItems.length; j++) {
        const a = solidItems[i];
        const b = solidItems[j];
        const fa = getWorldFootprint(a);
        const fb = getWorldFootprint(b);
        const overlapZ = Math.min(fa.maxZ, fb.maxZ) - Math.max(fa.minZ, fb.minZ);
        const overlapX = Math.min(fa.maxX, fb.maxX) - Math.max(fa.minX, fb.minX);
        let gap = null, mx = 0, mz = 0;
        if (overlapZ > 0.25) {
          const gapX = Math.max(fa.minX - fb.maxX, fb.minX - fa.maxX);
          if (gapX > 0.05 && gapX < ADA_CLEARANCE_MIN_M) {
            gap = gapX;
            mx = fa.maxX <= fb.minX ? (fa.maxX + fb.minX) * 0.5 : (fb.maxX + fa.minX) * 0.5;
            mz = (Math.max(fa.minZ, fb.minZ) + Math.min(fa.maxZ, fb.maxZ)) * 0.5;
          }
        }
        if (gap === null && overlapX > 0.25) {
          const gapZ = Math.max(fa.minZ - fb.maxZ, fb.minZ - fa.maxZ);
          if (gapZ > 0.05 && gapZ < ADA_CLEARANCE_MIN_M) {
            gap = gapZ;
            mz = fa.maxZ <= fb.minZ ? (fa.maxZ + fb.minZ) * 0.5 : (fb.maxZ + fa.minZ) * 0.5;
            mx = (Math.max(fa.minX, fb.minX) + Math.min(fa.maxX, fb.maxX)) * 0.5;
          }
        }
        if (gap !== null) {
          const key = [a.slug, b.slug].sort().join('|');
          if (seenNarrow.has(key)) continue;
          seenNarrow.add(key);
          const isHigh = gap < wheelchairWidthM;
          barriers.push({
            type: 'narrow_corridor', severity: isHigh ? 'high' : 'medium', penalty: isHigh ? 22 : 12,
            slug: key, pair: [a.slug, b.slug], clearanceM: Number(gap.toFixed(2)),
            x: Number(mx.toFixed(2)), z: Number(mz.toFixed(2)), radius: 0.65,
            label: `Narrow Gap ${gap.toFixed(2)}m (< 0.90m ADA)`,
            detail: `Clearance between ${a.nameTh || a.name} and ${b.nameTh || b.name} is ${gap.toFixed(2)}m — wheelchair requires ${wheelchairWidthM.toFixed(2)}m min (0.90m ADA).`,
            recommendation: 'Widen aisle to ≥ 0.96m for safe wheelchair passage.',
          });
        }
      }
    }

    const totalPenalty = barriers.reduce((acc, b) => acc + (b.penalty || 15), 0);
    const safetyScore = Math.max(0, Math.min(100, 100 - totalPenalty));
    const status = safetyScore >= 90 ? 'ADA SAFE' : (safetyScore >= 60 ? 'NEEDS FIXES' : 'CRITICAL HAZARDS');

    return {
      safetyScore, status, wheelchairWidthM, adaMinClearanceM: ADA_CLEARANCE_MIN_M,
      barrierCount: barriers.length, advisoryCount: advisories.length, barriers, advisories,
      rampCount: ramps.length, printableCount: list.filter((p) => p.printableGear).length,
      auditedAt: new Date().toISOString(),
    };
  }

  function makePlacement(info, x, z, yaw = 0) {
    return {
      slug: info.slug, name: info.name, nameTh: info.nameTh, icon: info.icon, category: info.category,
      printableGear: Boolean(info.printableGear), hazardType: info.hazardType || null,
      x: Number(x.toFixed(2)), y: 0, z: Number(z.toFixed(2)), yaw: Number(yaw.toFixed(2)),
      dimensions: info.dimensions, fileSizeBytes: info.totalBytes,
      hasPrint3mf: Boolean(info.hasPrint3mf), print3mfBytes: info.print3mfBytes || 0,
      splatEncoding: info.splatEncoding || 'spz-v2',
      estimatedRawPlyBytes: info.estimatedRawPlyBytes, crc32Hex: info.crc32Hex,
    };
  }

  const PRESET_LAYOUTS = {
    hazard_before: [
      { slug: '04_doorframe_archway', x: 0.0, z: -2.0, yaw: 0 },
      { slug: '01_raised_door_threshold', x: 0.0, z: -1.55, yaw: 0 },
      { slug: '07_living_sofa_3seat', x: -1.90, z: 1.15, yaw: 0 },
      { slug: '08_sharp_coffee_table', x: 0.32, z: 1.15, yaw: 0 },
      { slug: '05_loose_rug_edge_hazard', x: 2.45, z: 0.85, yaw: 0 },
      { slug: '06_hospital_care_bed', x: -3.80, z: -3.10, yaw: 0 },
      { slug: '10_tall_wardrobe_cabinet', x: 4.30, z: -3.60, yaw: 0 },
    ],
    safe_after: [
      { slug: '04_doorframe_archway', x: 0.0, z: -2.0, yaw: 0 },
      { slug: '01_raised_door_threshold', x: 0.0, z: -1.55, yaw: 0 },
      { slug: '16_modular_threshold_ramp', x: 0.0, z: -0.78, yaw: 0 },
      { slug: '07_living_sofa_3seat', x: -3.10, z: 1.15, yaw: 0 },
      { slug: '08_sharp_coffee_table', x: 1.80, z: 1.15, yaw: 0 },
      { slug: '18_corner_bumper_guard_set', x: 1.80, z: 0.25, yaw: 0 },
      { slug: '17_wall_grab_bar_mount', x: -2.30, z: -4.45, yaw: 0 },
      { slug: '20_deaf_visual_strobe_beacon', x: 2.35, z: -2.10, yaw: 0 },
      { slug: '06_hospital_care_bed', x: -3.80, z: -3.10, yaw: 0 },
      { slug: '10_tall_wardrobe_cabinet', x: 4.30, z: -3.60, yaw: 0 },
    ],
    bathroom_care: [
      { slug: '11_accessible_toilet_unit', x: -2.35, z: -3.25, yaw: 0 },
      { slug: '12_roll_under_sink_vanity', x: 0.10, z: -3.45, yaw: 0 },
      { slug: '13_shower_transfer_bench', x: 2.55, z: -3.10, yaw: 0 },
      { slug: '17_wall_grab_bar_mount', x: -1.05, z: -4.45, yaw: 0 },
      { slug: '15_walker_storage_rack', x: 3.30, z: -0.20, yaw: 0 },
      { slug: '04_doorframe_archway', x: 0.0, z: 0.70, yaw: 0 },
      { slug: '01_raised_door_threshold', x: 0.0, z: 1.05, yaw: 0 },
      { slug: '16_modular_threshold_ramp', x: 0.0, z: 1.82, yaw: 0 },
      { slug: '20_deaf_visual_strobe_beacon', x: -3.40, z: 0.45, yaw: 0 },
    ],
    elderly_bedroom: [
      { slug: '06_hospital_care_bed', x: -2.30, z: -2.45, yaw: 0 },
      { slug: '14_bedside_medicine_stand', x: 0.25, z: -2.80, yaw: 0 },
      { slug: '10_tall_wardrobe_cabinet', x: 3.55, z: -3.15, yaw: 0 },
      { slug: '15_walker_storage_rack', x: 1.95, z: -1.90, yaw: 0 },
      { slug: '04_doorframe_archway', x: 0.0, z: -0.60, yaw: 0 },
      { slug: '01_raised_door_threshold', x: 0.0, z: -0.25, yaw: 0 },
      { slug: '16_modular_threshold_ramp', x: 0.0, z: 0.52, yaw: 0 },
      { slug: '19_ergonomic_door_lever', x: 1.55, z: 0.25, yaw: 0 },
      { slug: '20_deaf_visual_strobe_beacon', x: -3.70, z: 0.85, yaw: 0 },
    ],
  };

  function finalizeLayoutResult(placements, { theme, presetMode, overlapChecks = 0 }) {
    const totalPy3sBytes = placements.reduce((s, p) => s + (p.fileSizeBytes || 0), 0);
    const totalPlyBytes = placements.reduce((s, p) => s + (p.estimatedRawPlyBytes || 0), 0);
    const audit = auditAdaBarriers({ placements });
    return {
      theme, presetMode, placedCount: placements.length, collisionCount: audit.barrierCount,
      overlapChecks,
      totalPy3sKB: Number((totalPy3sBytes / 1024).toFixed(1)),
      estimatedRawPlyMB: Number((totalPlyBytes / (1024 * 1024)).toFixed(2)),
      bandwidthSavedPct: totalPlyBytes > 0 ? Number((((totalPlyBytes - totalPy3sBytes) / totalPlyBytes) * 100).toFixed(1)) : 97.0,
      audit, placements,
    };
  }

  async function solveSafeLayout({ slugs = [], theme = 'custom', presetMode = 'custom', inspectPy3sBinary } = {}) {
    const inspect = inspectPy3sBinary || global.Py3sWebMCP.inspectPy3sBinary;
    const placements = [];
    let overlapChecks = 0;

    if (presetMode && PRESET_LAYOUTS[presetMode]) {
      for (const slot of PRESET_LAYOUTS[presetMode]) {
        const info = await inspect(slot.slug);
        placements.push(makePlacement(info, slot.x, slot.z, slot.yaw));
        overlapChecks++;
      }
    } else {
      const inspected = [];
      for (const s of slugs) inspected.push(await inspect(s));
      const occupied = [{ x: 0, z: 3.8, w: 1.5, d: 1.5 }];
      const anchors = [
        { x: 0.0, z: -2.0, yaw: 0 }, { x: -3.2, z: -3.0, yaw: 0 }, { x: 3.2, z: -3.0, yaw: 0 },
        { x: -3.1, z: 1.1, yaw: 0 }, { x: 2.3, z: 1.1, yaw: 0 }, { x: 0.0, z: 0.5, yaw: 0 },
        { x: -3.5, z: -0.8, yaw: 0 }, { x: 3.5, z: -0.8, yaw: 0 },
      ];
      for (const item of inspected) {
        const [w, , d] = item.dimensions;
        if (item.slug === '16_modular_threshold_ramp') {
          const thr = placements.find((p) => p.slug === '01_raised_door_threshold');
          if (thr) {
            placements.push(makePlacement(item, thr.x, thr.z + 0.77, 0));
            occupied.push({ x: thr.x, z: thr.z + 0.77, w, d });
            continue;
          }
        }
        const candidates = [...anchors];
        for (let ring = 1; ring <= 6; ring++) {
          for (let k = 0; k < 8; k++) {
            const ang = (Math.PI * 2 * k) / 8 + ring * 0.35;
            const rx = Math.cos(ang) * ring * 1.15;
            const rz = Math.sin(ang) * ring * 0.9;
            if (Math.abs(rx) <= ROOM_HALF_X - w * 0.5 && rz >= -ROOM_HALF_Z + d * 0.5 && rz <= ROOM_HALF_Z - d * 0.5) {
              candidates.push({ x: rx, z: rz, yaw: 0 });
            }
          }
        }
        let chosen = null;
        for (const cand of candidates) {
          overlapChecks++;
          const inBounds = Math.abs(cand.x) <= ROOM_HALF_X - w * 0.5 && cand.z >= -ROOM_HALF_Z + d * 0.5 && cand.z <= ROOM_HALF_Z - d * 0.5;
          if (!inBounds) continue;
          const pad = item.printableGear ? 0.25 : 0.96;
          if (!occupied.some((o) => boxesOverlapXZ(cand.x, cand.z, w, d, o.x, o.z, o.w, o.d, pad * 0.5))) {
            chosen = cand;
            break;
          }
        }
        if (!chosen) chosen = { x: ((placements.length % 4) - 1.5) * 2.2, z: -1.5, yaw: 0 };
        occupied.push({ x: chosen.x, z: chosen.z, w, d });
        placements.push(makePlacement(item, chosen.x, chosen.z, chosen.yaw));
      }
    }

    return finalizeLayoutResult(placements, { theme, presetMode, overlapChecks });
  }

  /**
   * Fixes the user's current manually arranged room in place without replacing unrelated items.
   */
  async function fixCurrentRoomLayout({ placements = [], inspectPy3sBinary } = {}) {
    const inspect = inspectPy3sBinary || global.Py3sWebMCP.inspectPy3sBinary;
    if (!Array.isArray(placements) || placements.length === 0) {
      return solveSafeLayout({ theme: 'ADA-Safe Home (100/100)', presetMode: 'safe_after', inspectPy3sBinary: inspect });
    }

    const fixed = placements
      .filter((p) => p.slug !== '05_loose_rug_edge_hazard')
      .map((p) => ({ ...p, dimensions: Array.isArray(p.dimensions) ? p.dimensions.slice() : [1, 1, 1] }));

    const steps = fixed.filter((p) => p.slug === '01_raised_door_threshold' || p.slug === '02_entry_two_step_stairs');
    const rampInfo = steps.length > 0 ? await inspect('16_modular_threshold_ramp') : null;
    for (const step of steps) {
      const hasRamp = fixed.some((r) => r.slug === '16_modular_threshold_ramp' && Math.hypot((r.x || 0) - (step.x || 0), (r.z || 0) - (step.z || 0)) <= 1.45);
      if (!hasRamp && rampInfo) {
        fixed.push(makePlacement(rampInfo, step.x || 0, (step.z || 0) + 0.77, step.yaw || 0));
      }
    }

    const table = fixed.find((p) => p.slug === '08_sharp_coffee_table');
    if (table && !fixed.some((p) => p.slug === '18_corner_bumper_guard_set')) {
      const bumperInfo = await inspect('18_corner_bumper_guard_set');
      fixed.push(makePlacement(bumperInfo, table.x || 0, (table.z || 0) - 0.9, 0));
    }

    let checks = 0;
    for (let pass = 0; pass < 6; pass++) {
      const cur = auditAdaBarriers({ placements: fixed });
      const narrows = cur.barriers.filter((b) => b.type === 'narrow_corridor' && Array.isArray(b.pair));
      if (narrows.length === 0) break;
      for (const b of narrows) {
        checks++;
        const a = fixed.find((p) => p.slug === b.pair[0]);
        const c = fixed.find((p) => p.slug === b.pair[1]);
        if (!a || !c) continue;
        const fa = getWorldFootprint(a);
        const fc = getWorldFootprint(c);
        const mover = (fa.w * fa.d <= fc.w * fc.d) ? a : c;
        const anchor = mover === a ? c : a;
        const dx = (mover.x || 0) - (anchor.x || 0);
        const dz = (mover.z || 0) - (anchor.z || 0);
        const shift = Math.max(0.55, (ADA_CLEARANCE_MIN_M + 0.14) - (b.clearanceM || 0.5));
        if (Math.abs(dx) >= Math.abs(dz)) {
          mover.x = Number(Math.max(-5.1, Math.min(5.1, (mover.x || 0) + (dx >= 0 ? shift : -shift))).toFixed(2));
        } else {
          mover.z = Number(Math.max(-4.1, Math.min(4.1, (mover.z || 0) + (dz >= 0 ? shift : -shift))).toFixed(2));
        }
      }
    }

    return finalizeLayoutResult(fixed, { theme: 'Live Room ADA Auto-Fix', presetMode: 'live_fix', overlapChecks: checks });
  }

  global.SafePathAdaAuditor = {
    WHEELCHAIR_WIDTH_M,
    ADA_CLEARANCE_MIN_M,
    PRESET_LAYOUTS,
    getWorldFootprint,
    auditAdaBarriers,
    solveSafeLayout,
    fixCurrentRoomLayout,
  };
})(window);
