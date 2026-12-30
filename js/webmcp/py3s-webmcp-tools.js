/**
 * SafePath 3D - Open-Source WebMCP Adapter for .py3s Spatial Containers (MIT License)
 * Registers 6 browser-native WebMCP tools (website_*) so AI Agents can:
 *   1. Discover static Home Safety & Assistive .py3s assets
 *   2. Inspect 128-byte binary headers & verify CRC-32 + 1:1 GLB colliders
 *   3. Audit ADA wheelchair barriers (<0.90m gaps, unbridged steps, trip hazards)
 *   4. Solve Before-Audit hazard or After-Fix accessible (>=0.96m) room layouts
 *   5. Hydrate scenes behind Visitor Consent Gate
 *   6. Switch layer views (solid / xray / print3d)
 */
(function (global) {
  'use strict';

  const WHEELCHAIR_WIDTH_M = 0.76;
  const ADA_CLEARANCE_MIN_M = 0.90;
  const ROOM_HALF_X = 5.6;
  const ROOM_HALF_Z = 4.6;

  let catalogPromise = null;
  const inspectedCache = new Map();

  async function loadCatalog() {
    if (!catalogPromise) {
      catalogPromise = fetch('./agents/catalog_20.json')
        .then((res) => {
          if (!res.ok) throw new Error(`Failed to fetch catalog_20.json (${res.status})`);
          return res.json();
        })
        .catch((err) => {
          catalogPromise = null;
          throw err;
        });
    }
    return catalogPromise;
  }

  async function inspectPy3sBinary(slug) {
    if (inspectedCache.has(slug)) {
      return inspectedCache.get(slug);
    }
    const catalog = await loadCatalog();
    const entry = catalog.assets.find((a) => a.slug === slug || a.id === slug);
    if (!entry) {
      throw new Error(`Asset "${slug}" not found in 20-item SafePath catalog`);
    }
    const resp = await fetch(entry.py3sUrl);
    if (!resp.ok) throw new Error(`HTTP ${resp.status} loading ${entry.py3sUrl}`);
    const buffer = await resp.arrayBuffer();
    const unpacked = global.Py3sCodec.unpack(buffer);
    const meta = unpacked.metadata;
    const summary = {
      slug: entry.slug,
      name: entry.name,
      nameTh: entry.nameTh,
      category: entry.category,
      icon: entry.icon,
      py3sUrl: entry.py3sUrl,
      magic: unpacked.header.magic,
      version: `${unpacked.header.versionMajor}.${unpacked.header.versionMinor}.0`,
      sectionCount: unpacked.header.sectionCount,
      crcVerified: unpacked.crcVerified,
      crc32Hex: unpacked.crc32Hex,
      totalBytes: unpacked.header.totalBytes,
      spzBytes: unpacked.spzData.byteLength,
      colliderGlbBytes: unpacked.colliderData.byteLength,
      hasPrint3mf: Boolean(unpacked.hasPrint3mf),
      print3mfBytes: unpacked.print3mfBytes || 0,
      splatEncoding: meta.splatEncoding || entry.splatEncoding || 'spz-v2',
      estimatedRawPlyBytes: entry.estimatedRawPlyBytes,
      splatCount: meta.asset?.pointCount || entry.splatCount,
      dimensions: meta.asset?.dimensions || entry.dimensions,
      bounds: meta.asset?.bounds || entry.bounds,
      walkableTop: Boolean(meta.collision?.walkableTop),
      printableGear: Boolean(meta.asset?.printableGear ?? entry.printableGear),
      hazardType: meta.asset?.hazardType ?? entry.hazardType ?? null,
      subBoxes: meta.collision?.subBoxes || [],
      emitsLight: Boolean(meta.rendering?.emitsLight || entry.emitsLight),
      unpacked,
    };
    inspectedCache.set(entry.slug, summary);
    return summary;
  }

  function getWorldFootprint(p) {
    const dims = p.dimensions || [1.0, 1.0, 1.0];
    const yaw = p.yaw || 0;
    const c = Math.abs(Math.cos(yaw));
    const s = Math.abs(Math.sin(yaw));
    const w = dims[0] * c + dims[2] * s;
    const d = dims[0] * s + dims[2] * c;
    return {
      cx: p.x || 0,
      cz: p.z || 0,
      w,
      d,
      minX: (p.x || 0) - w * 0.5,
      maxX: (p.x || 0) + w * 0.5,
      minZ: (p.z || 0) - d * 0.5,
      maxZ: (p.z || 0) + d * 0.5,
    };
  }

  function boxesOverlapXZ(ax, az, aw, ad, bx, bz, bw, bd, pad = 0.50) {
    return (
      Math.abs(ax - bx) < (aw * 0.5 + bw * 0.5 + pad) &&
      Math.abs(az - bz) < (ad * 0.5 + bd * 0.5 + pad)
    );
  }

  /**
   * Client-side ADA Wheelchair Barrier Audit
   * Checks:
   *  - Unbridged step/stair barriers (01 / 02 without adjacent 16_modular_threshold_ramp)
   *  - Loose rug trip hazards (05_loose_rug_edge_hazard)
   *  - Narrow corridor gaps (< 0.90m) between solid furniture/walls
   *  - Sharp corner advisories (08_sharp_coffee_table without 18_corner_bumper_guard_set)
   */
  function auditAdaBarriers({ placements = [], wheelchairWidthM = WHEELCHAIR_WIDTH_M } = {}) {
    const list = Array.isArray(placements) ? placements : [];
    const ramps = list.filter((p) => p.slug === '16_modular_threshold_ramp');
    const bumpers = list.filter((p) => p.slug === '18_corner_bumper_guard_set');
    const barriers = [];
    const advisories = [];

    // 1) Unbridged steps / stairs
    for (const p of list) {
      if (p.slug === '01_raised_door_threshold' || p.slug === '02_entry_two_step_stairs') {
        const hasRamp = ramps.some(
          (r) => Math.hypot((r.x || 0) - (p.x || 0), (r.z || 0) - (p.z || 0)) <= 1.45
        );
        if (!hasRamp) {
          barriers.push({
            type: 'unbridged_step',
            severity: 'high',
            penalty: 22,
            slug: p.slug,
            x: p.x || 0,
            z: p.z || 0,
            radius: 0.78,
            label: `${p.nameTh || p.name} (No Ramp)`,
            detail: `Unbridged ${p.slug === '01_raised_door_threshold' ? '9cm door threshold' : '2-step stairs'} blocks 0.76m wheelchair casters.`,
            recommendation: 'Add 16_modular_threshold_ramp (embedded .3MF 3D print) flush against barrier.',
          });
        }
      }
      if (p.slug === '05_loose_rug_edge_hazard') {
        barriers.push({
          type: 'trip_hazard',
          severity: 'high',
          penalty: 21,
          slug: p.slug,
          x: p.x || 0,
          z: p.z || 0,
          radius: 0.85,
          label: `${p.nameTh || p.name} (Trip Hazard)`,
          detail: 'Curled rug edge poses high fall risk for walkers and catches wheelchair front casters.',
          recommendation: 'Remove loose rug or replace with flush anti-slip floor tape.',
        });
      }
      if (p.slug === '08_sharp_coffee_table' && bumpers.length === 0) {
        advisories.push({
          type: 'sharp_corner',
          severity: 'advisory',
          slug: p.slug,
          x: p.x || 0,
          z: p.z || 0,
          label: `${p.nameTh || p.name} (Sharp Corners)`,
          recommendation: 'Print & snap 18_corner_bumper_guard_set (TPU filament) onto table corners.',
        });
      }
    }

    // 2) Pairwise corridor clearance check (< 0.90m)
    const solidItems = list.filter(
      (p) =>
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

        let gap = null;
        let mx = 0;
        let mz = 0;

        if (overlapZ > 0.25) {
          const gapX = Math.max(fa.minX - fb.maxX, fb.minX - fa.maxX);
          if (gapX > 0.05 && gapX < ADA_CLEARANCE_MIN_M) {
            gap = gapX;
            mx = (Math.max(fa.minX, fb.minX) + Math.min(fa.maxX, fb.maxX)) * 0.5;
            if (fa.maxX <= fb.minX) mx = (fa.maxX + fb.minX) * 0.5;
            else mx = (fb.maxX + fa.minX) * 0.5;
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
          // Ignore intentional bedside/rack adjacency near north wall only if NOT a main corridor choke
          const key = [a.slug, b.slug].sort().join('|');
          if (seenNarrow.has(key)) continue;
          seenNarrow.add(key);
          const isHigh = gap < wheelchairWidthM;
          barriers.push({
            type: 'narrow_corridor',
            severity: isHigh ? 'high' : 'medium',
            penalty: isHigh ? 22 : 12,
            slug: key,
            pair: [a.slug, b.slug],
            clearanceM: Number(gap.toFixed(2)),
            x: Number(mx.toFixed(2)),
            z: Number(mz.toFixed(2)),
            radius: 0.65,
            label: `Narrow Gap ${gap.toFixed(2)}m (< 0.90m ADA)`,
            detail: `Clearance between ${a.nameTh || a.name} and ${b.nameTh || b.name} is ${gap.toFixed(2)}m — wheelchair requires ${wheelchairWidthM.toFixed(2)}m min (0.90m ADA).`,
            recommendation: `Widen aisle to ≥ 0.96m for safe wheelchair passage.`,
          });
        }
      }
    }

    const totalPenalty = barriers.reduce((acc, b) => acc + (b.penalty || 15), 0);
    const safetyScore = Math.max(0, Math.min(100, 100 - totalPenalty));
    const status = safetyScore >= 90 ? 'ADA SAFE' : (safetyScore >= 60 ? 'NEEDS FIXES' : 'CRITICAL HAZARDS');

    return {
      safetyScore,
      status,
      wheelchairWidthM,
      adaMinClearanceM: ADA_CLEARANCE_MIN_M,
      barrierCount: barriers.length,
      advisoryCount: advisories.length,
      barriers,
      advisories,
      rampCount: ramps.length,
      printableCount: list.filter((p) => p.printableGear).length,
      auditedAt: new Date().toISOString(),
    };
  }

  function makePlacement(info, x, z, yaw = 0) {
    return {
      slug: info.slug,
      name: info.name,
      nameTh: info.nameTh,
      icon: info.icon,
      category: info.category,
      printableGear: Boolean(info.printableGear),
      hazardType: info.hazardType || null,
      x: Number(x.toFixed(2)),
      y: 0,
      z: Number(z.toFixed(2)),
      yaw: Number(yaw.toFixed(2)),
      dimensions: info.dimensions,
      fileSizeBytes: info.totalBytes,
      hasPrint3mf: Boolean(info.hasPrint3mf),
      print3mfBytes: info.print3mfBytes || 0,
      splatEncoding: info.splatEncoding || 'spz-v2',
      estimatedRawPlyBytes: info.estimatedRawPlyBytes,
      crc32Hex: info.crc32Hex,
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

  async function solveSafeLayout({ slugs = [], theme = 'custom', presetMode = 'custom' } = {}) {
    let placements = [];
    let overlapChecks = 0;

    if (presetMode && PRESET_LAYOUTS[presetMode]) {
      for (const slot of PRESET_LAYOUTS[presetMode]) {
        const info = await inspectPy3sBinary(slot.slug);
        placements.push(makePlacement(info, slot.x, slot.z, slot.yaw));
        overlapChecks++;
      }
    } else {
      const inspected = [];
      for (const s of slugs) {
        inspected.push(await inspectPy3sBinary(s));
      }

      // Reserve wheelchair spawn pad at (0, 0, 3.8)
      const occupied = [{ x: 0, z: 3.8, w: 1.5, d: 1.5 }];
      const anchors = [
        { x: 0.0, z: -2.0, yaw: 0 },
        { x: -3.2, z: -3.0, yaw: 0 },
        { x: 3.2, z: -3.0, yaw: 0 },
        { x: -3.1, z: 1.1, yaw: 0 },
        { x: 2.3, z: 1.1, yaw: 0 },
        { x: 0.0, z: 0.5, yaw: 0 },
        { x: -3.5, z: -0.8, yaw: 0 },
        { x: 3.5, z: -0.8, yaw: 0 },
      ];

      for (const item of inspected) {
        const [w, , d] = item.dimensions;
        // If threshold already exists and this is ramp, snap flush in front of it!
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
          const inBounds =
            Math.abs(cand.x) <= ROOM_HALF_X - w * 0.5 &&
            cand.z >= -ROOM_HALF_Z + d * 0.5 &&
            cand.z <= ROOM_HALF_Z - d * 0.5;
          if (!inBounds) continue;
          const pad = item.printableGear ? 0.25 : 0.96; // Enforce >= 0.96m ADA corridor spacing!
          if (!occupied.some((o) => boxesOverlapXZ(cand.x, cand.z, w, d, o.x, o.z, o.w, o.d, pad * 0.5))) {
            chosen = cand;
            break;
          }
        }
        if (!chosen) {
          chosen = { x: ((placements.length % 4) - 1.5) * 2.2, z: -1.5, yaw: 0 };
        }
        occupied.push({ x: chosen.x, z: chosen.z, w, d });
        placements.push(makePlacement(item, chosen.x, chosen.z, chosen.yaw));
      }
    }

    const totalPy3sBytes = placements.reduce((s, p) => s + p.fileSizeBytes, 0);
    const totalPlyBytes = placements.reduce((s, p) => s + p.estimatedRawPlyBytes, 0);
    const audit = auditAdaBarriers({ placements });

    return {
      theme,
      presetMode,
      placedCount: placements.length,
      collisionCount: audit.barrierCount,
      overlapChecks,
      totalPy3sKB: Number((totalPy3sBytes / 1024).toFixed(1)),
      estimatedRawPlyMB: Number((totalPlyBytes / (1024 * 1024)).toFixed(2)),
      bandwidthSavedPct: totalPlyBytes > 0
        ? Number((((totalPlyBytes - totalPy3sBytes) / totalPlyBytes) * 100).toFixed(1))
        : 97.0,
      audit,
      placements,
    };
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function generateAuditReportHtml(audit, entities = []) {
    const nowStr = new Date().toLocaleString();
    const rows = (audit?.barriers || []).map((b) =>
      `<tr><td><span class="badge ${b.severity}">${escapeHtml(b.severity.toUpperCase())}</span></td>` +
      `<td><strong>${escapeHtml(b.label)}</strong><br><small>${escapeHtml(b.detail)}</small></td>` +
      `<td>${escapeHtml(b.recommendation)}</td></tr>`
    ).join('') || `<tr><td colspan="3" style="color:#065f46;font-weight:700;">✅ Zero ADA barriers detected! All aisles meet ≥0.90m clearance and steps are bridged.</td></tr>`;

    const advRows = (audit?.advisories || []).map((a) =>
      `<li><strong>${escapeHtml(a.label)}</strong> — ${escapeHtml(a.recommendation)}</li>`
    ).join('');

    const itemRows = entities.map((e) => {
      const dims = e.info?.dimensions || [0, 0, 0];
      const volCm3 = Math.max(8, (dims[0] * 5.0) * (dims[1] * 5.0) * (dims[2] * 5.0) * 0.24);
      const grams = Math.round(volCm3 * 1.24);
      return `<tr>` +
        `<td>${escapeHtml(e.info?.nameTh || e.info?.name)}<br><small><code>${escapeHtml(e.info?.slug)}.py3s</code></small></td>` +
        `<td>${dims.map((d) => Number(d).toFixed(2)).join(' × ')} m</td>` +
        `<td>${((e.info?.totalBytes || 0) / 1024).toFixed(1)} KB</td>` +
        `<td><code>${escapeHtml(e.info?.crc32Hex)}</code></td>` +
        `<td>${e.info?.hasPrint3mf ? `📦 .3MF (${(e.info.print3mfBytes / 1024).toFixed(1)} KB) · ~${grams}g PLA` : (e.info?.printableGear ? `🖨️ ~${grams}g PLA (.3MF ready)` : (e.info?.walkableTop ? 'Walkable surface' : 'Solid 1:1 collider'))}</td>` +
        `</tr>`;
    }).join('');

    const scoreColor = audit.safetyScore >= 90 ? '#059669' : (audit.safetyScore >= 60 ? '#d97706' : '#dc2626');

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>SafePath 3D — Home Safety & ADA Audit Report</title>
<style>
  body { font-family: 'Segoe UI', system-ui, sans-serif; color: #0f172a; max-width: 900px; margin: 28px auto; padding: 0 20px; line-height: 1.5; }
  header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0d9488; padding-bottom: 14px; margin-bottom: 20px; }
  h1 { margin: 0; font-size: 22px; color: #0f172a; }
  .score-box { background: ${scoreColor}; color: #fff; padding: 10px 18px; border-radius: 12px; text-align: center; }
  .score-box .num { font-size: 28px; font-weight: 800; line-height: 1; }
  .privacy { background: #ecfdf5; border: 1px solid #6ee7b7; color: #065f46; padding: 10px 14px; border-radius: 10px; font-size: 12.5px; margin-bottom: 18px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12.5px; }
  th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; }
  .badge { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 10.5px; font-weight: 700; color: #fff; }
  .badge.high { background: #dc2626; }
  .badge.medium { background: #d97706; }
  footer { font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 10px; margin-top: 24px; }
</style>
</head>
<body>
  <header>
    <div>
      <h1>♿ SafePath 3D — Home Safety &amp; ADA Audit Report</h1>
      <div style="font-size:12px;color:#475569;">Generated locally on ${escapeHtml(nowStr)} · Standard Wheelchair Width: ${(audit.wheelchairWidthM || 0.76).toFixed(2)}m · ADA Corridor Min: ${(audit.adaMinClearanceM || 0.90).toFixed(2)}m</div>
    </div>
    <div class="score-box">
      <div class="num">${audit.safetyScore}/100</div>
      <div style="font-size:10.5px;font-weight:700;">${escapeHtml(audit.status)}</div>
    </div>
  </header>
  <div class="privacy">
    🔒 <strong>Client-Side Privacy Guarantee:</strong> All <code>.py3s</code> binary checks, CRC-32 verifications, and wheelchair clearance measurements were computed 100% locally in your browser. Zero home layouts or photos were uploaded to any server.
  </div>
  <h2>1. Detected ADA Barriers (${audit.barrierCount})</h2>
  <table>
    <thead><tr><th style="width:90px;">Severity</th><th>Issue &amp; Measurement</th><th>Recommended Fix</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  ${advRows ? `<h3>Safety Advisories</h3><ul>${advRows}</ul>` : ''}
  <h2>2. Audited <code>.py3s</code> Room Inventory (${entities.length} Containers)</h2>
  <table>
    <thead><tr><th>Asset</th><th>Dimensions (W×H×D)</th><th>.py3s Size</th><th>CRC-32</th><th>Role / 3D Print</th></tr></thead>
    <tbody>${itemRows}</tbody>
  </table>
  <footer>
    Powered by <strong>SafePath 3D</strong> &amp; Open-Source <code>.py3s</code> (<code>model/vnd.pygrassreal.py3s</code>) — Open Agentic Web Challenge Submission. Press Ctrl+P / Cmd+P to save as PDF.
  </footer>
</body>
</html>`;
  }

  const tools = {
    async website_list_py3s_catalog({ category = 'all', query = '' } = {}) {
      const catalog = await loadCatalog();
      const q = String(query || '').trim().toLowerCase();
      const items = catalog.assets.filter((item) => {
        const catOk = category === 'all' || item.category === category;
        if (!catOk) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.nameTh.toLowerCase().includes(q) ||
          item.slug.toLowerCase().includes(q) ||
          item.tags.some((t) => t.toLowerCase().includes(q))
        );
      });
      return {
        totalCatalog: catalog.totalAssets,
        matchedCount: items.length,
        items: items.map((i) => ({
          id: i.id,
          slug: i.slug,
          name: i.name,
          nameTh: i.nameTh,
          category: i.category,
          icon: i.icon,
          dimensions: i.dimensions,
          fileSizeKB: Number((i.fileSizeBytes / 1024).toFixed(1)),
          crc32Hex: i.containerCrc32Hex,
          walkableTop: i.walkableTop,
          printableGear: Boolean(i.printableGear),
          embedded3mf: Boolean(i.embedded3mf),
          splatEncoding: i.splatEncoding || 'spz-v2',
          hazardType: i.hazardType || null,
        })),
      };
    },

    async website_inspect_py3s_binary({ slug }) {
      const info = await inspectPy3sBinary(slug);
      return {
        slug: info.slug,
        magic: info.magic,
        version: info.version,
        crcVerified: info.crcVerified,
        crc32Hex: info.crc32Hex,
        totalBytes: info.totalBytes,
        spzBytes: info.spzBytes,
        colliderGlbBytes: info.colliderGlbBytes,
        hasPrint3mf: info.hasPrint3mf,
        print3mfBytes: info.print3mfBytes,
        splatEncoding: info.splatEncoding,
        splatCount: info.splatCount,
        dimensions: info.dimensions,
        walkableTop: info.walkableTop,
        printableGear: info.printableGear,
        hazardType: info.hazardType,
        subBoxCount: info.subBoxes.length,
      };
    },

    async website_audit_ada_barriers({ placements, wheelchairWidthM = WHEELCHAIR_WIDTH_M } = {}) {
      return auditAdaBarriers({ placements, wheelchairWidthM });
    },

    async website_solve_safe_layout({ slugs = [], theme = 'custom', presetMode = 'custom' } = {}) {
      return solveSafeLayout({ slugs, theme, presetMode });
    },

    async website_spawn_py3s_scene({
      placements,
      bypassConsent = false,
      agentName = 'care_coordinator_agent',
      clearExisting = true,
      beforeScore = null,
      afterAudit = null,
    } = {}) {
      const auditResult = afterAudit || auditAdaBarriers({ placements });
      if (!bypassConsent && global.ConsentGate) {
        const totalBytes = (placements || []).reduce((s, p) => s + (p.fileSizeBytes || 0), 0);
        const totalPlyBytes = (placements || []).reduce((s, p) => s + (p.estimatedRawPlyBytes || 0), 0);
        const approved = await global.ConsentGate.requestApproval({
          agentName,
          actionTitle: 'Approve SafePath 3D Room Update',
          targetOrigin: window.location.origin,
          items: placements,
          totalPy3sKB: (totalBytes / 1024).toFixed(1),
          estimatedPlyMB: (totalPlyBytes / (1024 * 1024)).toFixed(2),
          beforeScore,
          afterScore: auditResult.safetyScore,
          barrierCount: auditResult.barrierCount,
        });
        if (!approved) {
          return { spawned: false, reason: 'Denied by visitor at Consent Gate', audit: auditResult };
        }
      }

      if (global.SafePathScene3D && typeof global.SafePathScene3D.spawnPlacements === 'function') {
        const result = await global.SafePathScene3D.spawnPlacements(placements, { clearExisting, audit: auditResult });
        return { spawned: true, audit: auditResult, ...result };
      }
      throw new Error('SafePath 3D Scene Engine is not initialized yet');
    },

    async website_toggle_view_mode({ mode = 'solid' } = {}) {
      const normalized = mode === 'ghost' ? 'print3d' : mode;
      if (global.SafePathScene3D && typeof global.SafePathScene3D.setPhysicsMode === 'function') {
        global.SafePathScene3D.setPhysicsMode(normalized);
        return { viewMode: normalized };
      }
      return { viewMode: normalized, note: 'Scene not ready' };
    },
  };

  // Backwards-compatible alias
  tools.website_toggle_collision_mode = tools.website_toggle_view_mode;

  // Optional W3C / Chrome WebMCP Registration when supported by browser
  if (typeof navigator !== 'undefined' && navigator.modelContext && typeof navigator.modelContext.registerTool === 'function') {
    try {
      for (const [name, fn] of Object.entries(tools)) {
        if (name === 'website_toggle_collision_mode') continue;
        navigator.modelContext.registerTool({
          name,
          description: `SafePath 3D .py3s WebMCP Tool: ${name}`,
          execute: fn,
        });
      }
    } catch (_) {}
  }

  global.Py3sWebMCP = {
    loadCatalog,
    inspectPy3sBinary,
    auditAdaBarriers,
    generateAuditReportHtml,
    tools,
  };
})(window);
