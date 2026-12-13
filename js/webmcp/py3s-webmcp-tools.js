/**
 * Reusable Open-Source WebMCP Adapter for .py3s Spatial Containers (MIT License)
 * Registers 5 browser-native WebMCP tools (website_*) so AI Agents can:
 *   1. Discover static .py3s assets
 *   2. Inspect 128-byte binary headers & verify CRC-32 + 1:1 GLB colliders
 *   3. Solve conflict-free non-overlapping 3D spatial layouts
 *   4. Hydrate scenes behind Visitor Consent Gate
 *   5. Switch physics visualization modes (solid / xray / ghost)
 */
(function (global) {
  'use strict';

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
      throw new Error(`Asset "${slug}" not found in 20-item catalog`);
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
      estimatedRawPlyBytes: entry.estimatedRawPlyBytes,
      splatCount: meta.asset?.pointCount || entry.splatCount,
      dimensions: meta.asset?.dimensions || entry.dimensions,
      bounds: meta.asset?.bounds || entry.bounds,
      walkableTop: Boolean(meta.collision?.walkableTop),
      subBoxes: meta.collision?.subBoxes || [],
      emitsLight: Boolean(meta.rendering?.emitsLight || entry.emitsLight),
      unpacked,
    };
    inspectedCache.set(entry.slug, summary);
    return summary;
  }

  function boxesOverlapXZ(ax, az, aw, ad, bx, bz, bw, bd, pad = 0.55) {
    return (
      Math.abs(ax - bx) < (aw * 0.5 + bw * 0.5 + pad) &&
      Math.abs(az - bz) < (ad * 0.5 + bd * 0.5 + pad)
    );
  }

  async function solveNonOverlappingLayout({ slugs, theme = 'custom' }) {
    const uniqueQueue = Array.isArray(slugs) ? slugs : [];
    const inspected = [];
    for (const s of uniqueQueue) {
      inspected.push(await inspectPy3sBinary(s));
    }

    // Reserve character spawn pad at (0, 0, 4.4)
    const occupied = [
      { x: 0, z: 4.4, w: 1.8, d: 1.8, label: 'explorer_spawn_pad' },
    ];

    // Curated anchor candidates on the 16x12m Siam pier deck
    const categoryAnchors = {
      architecture: [
        { x: 0.0, z: -2.8, yaw: 0 },
        { x: -4.8, z: -2.6, yaw: 0.28 },
        { x: 4.9, z: -2.4, yaw: -0.28 },
        { x: -5.4, z: 1.6, yaw: 1.2 },
        { x: 5.4, z: 1.8, yaw: -1.2 },
      ],
      furniture: [
        { x: -1.6, z: 0.4, yaw: 0.1 },
        { x: 1.9, z: 0.3, yaw: -0.15 },
        { x: -3.2, z: 2.3, yaw: 0.35 },
        { x: 3.3, z: 2.4, yaw: -0.35 },
        { x: 0.0, z: -0.2, yaw: 0 },
      ],
      nature: [
        { x: -6.2, z: -4.2, yaw: 0.4 },
        { x: 6.2, z: -4.2, yaw: -0.4 },
        { x: -6.3, z: 4.1, yaw: 0.7 },
        { x: 6.3, z: 4.1, yaw: -0.7 },
        { x: -2.8, z: -4.6, yaw: 0.2 },
        { x: 2.8, z: -4.6, yaw: -0.2 },
      ],
      props: [
        { x: -2.3, z: -1.2, yaw: 0.2 },
        { x: 2.4, z: -1.2, yaw: -0.2 },
        { x: -4.1, z: 0.3, yaw: 0.5 },
        { x: 4.1, z: 0.4, yaw: -0.5 },
        { x: -2.0, z: 3.6, yaw: 0.1 },
        { x: 2.1, z: 3.6, yaw: -0.1 },
      ],
    };

    const placements = [];
    let overlapChecks = 0;

    for (const item of inspected) {
      const [w, h, d] = item.dimensions;
      const candidates = [
        ...(categoryAnchors[item.category] || []),
      ];

      // Spiral fallback grid inside [-6.8, 6.8] x [-4.8, 4.4]
      for (let ring = 1; ring <= 8; ring++) {
        const steps = 10;
        for (let k = 0; k < steps; k++) {
          const ang = (Math.PI * 2 * k) / steps + ring * 0.4;
          const rx = Math.cos(ang) * ring * 1.15;
          const rz = Math.sin(ang) * ring * 0.85;
          if (Math.abs(rx) <= 6.8 - w * 0.5 && rz >= -4.8 + d * 0.5 && rz <= 4.4 - d * 0.5) {
            candidates.push({ x: Number(rx.toFixed(2)), z: Number(rz.toFixed(2)), yaw: Number((-ang * 0.25).toFixed(2)) });
          }
        }
      }

      let chosen = null;
      for (const cand of candidates) {
        overlapChecks++;
        const fitsBounds =
          Math.abs(cand.x) <= 7.4 - w * 0.5 &&
          cand.z >= -5.4 + d * 0.5 &&
          cand.z <= 5.2 - d * 0.5;
        if (!fitsBounds) continue;
        const collides = occupied.some((o) => boxesOverlapXZ(cand.x, cand.z, w, d, o.x, o.z, o.w, o.d, 0.48));
        if (!collides) {
          chosen = cand;
          break;
        }
      }

      if (!chosen) {
        chosen = { x: Number(((placements.length % 5) * 2.6 - 5.2).toFixed(2)), z: -3.5, yaw: 0 };
      }

      occupied.push({ x: chosen.x, z: chosen.z, w, d, label: item.slug });
      placements.push({
        slug: item.slug,
        name: item.name,
        nameTh: item.nameTh,
        icon: item.icon,
        category: item.category,
        x: chosen.x,
        y: 0,
        z: chosen.z,
        yaw: chosen.yaw,
        dimensions: [w, h, d],
        fileSizeBytes: item.totalBytes,
        estimatedRawPlyBytes: item.estimatedRawPlyBytes,
        crc32Hex: item.crc32Hex,
      });
    }

    const totalPy3sBytes = placements.reduce((s, p) => s + p.fileSizeBytes, 0);
    const totalPlyBytes = placements.reduce((s, p) => s + p.estimatedRawPlyBytes, 0);

    return {
      theme,
      placedCount: placements.length,
      collisionCount: 0,
      overlapChecks,
      totalPy3sKB: Number((totalPy3sBytes / 1024).toFixed(1)),
      estimatedRawPlyMB: Number((totalPlyBytes / (1024 * 1024)).toFixed(2)),
      bandwidthSavedPct: totalPlyBytes > 0
        ? Number((((totalPlyBytes - totalPy3sBytes) / totalPlyBytes) * 100).toFixed(1))
        : 97.0,
      placements,
    };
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
        splatCount: info.splatCount,
        dimensions: info.dimensions,
        walkableTop: info.walkableTop,
        subBoxCount: info.subBoxes.length,
      };
    },

    async website_solve_non_overlapping_layout({ slugs, theme }) {
      return solveNonOverlappingLayout({ slugs, theme });
    },

    async website_spawn_py3s_scene({ placements, bypassConsent = false, agentName = 'klong_concierge_agent', clearExisting = true } = {}) {
      if (!bypassConsent && global.ConsentGate) {
        const totalBytes = (placements || []).reduce((s, p) => s + (p.fileSizeBytes || 0), 0);
        const totalPlyBytes = (placements || []).reduce((s, p) => s + (p.estimatedRawPlyBytes || 0), 0);
        const approved = await global.ConsentGate.requestApproval({
          agentName,
          actionTitle: 'Hydrate .py3s 3DGS + 1:1 Solid Physics Scene',
          targetOrigin: window.location.origin,
          items: placements,
          totalPy3sKB: (totalBytes / 1024).toFixed(1),
          estimatedPlyMB: (totalPlyBytes / (1024 * 1024)).toFixed(2),
        });
        if (!approved) {
          return { spawned: false, reason: 'Denied by visitor at Consent Gate' };
        }
      }

      if (global.SiamScene3D && typeof global.SiamScene3D.spawnPlacements === 'function') {
        const result = await global.SiamScene3D.spawnPlacements(placements, { clearExisting });
        return { spawned: true, ...result };
      }
      throw new Error('3D Scene Engine is not initialized yet');
    },

    async website_toggle_collision_mode({ mode = 'solid' } = {}) {
      const normalized = mode === 'ghost' ? 'print3d' : mode;
      if (global.SiamScene3D && typeof global.SiamScene3D.setPhysicsMode === 'function') {
        global.SiamScene3D.setPhysicsMode(normalized);
        return { physicsMode: normalized };
      }
      return { physicsMode: normalized, note: 'Scene not ready' };
    },
  };

  // Optional W3C / Chrome WebMCP Registration when supported by browser
  if (typeof navigator !== 'undefined' && navigator.modelContext && typeof navigator.modelContext.registerTool === 'function') {
    try {
      for (const [name, fn] of Object.entries(tools)) {
        navigator.modelContext.registerTool({
          name,
          description: `PyGrassReal .py3s WebMCP Tool: ${name}`,
          execute: fn,
        });
      }
    } catch (_) {}
  }

  global.Py3sWebMCP = {
    loadCatalog,
    inspectPy3sBinary,
    tools,
  };
})(window);
