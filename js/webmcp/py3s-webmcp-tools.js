/**
 * SafePath 3D - Open-Source WebMCP Adapter (7 Browser-Native Tools with Full JSON Schema)
 * Registers website_* tools via navigator.modelContext.registerTool (W3C/Chrome WebMCP).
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
        .catch((err) => { catalogPromise = null; throw err; });
    }
    return catalogPromise;
  }

  async function inspectPy3sBinary(slug) {
    if (inspectedCache.has(slug)) return inspectedCache.get(slug);
    const catalog = await loadCatalog();
    const entry = catalog.assets.find((a) => a.slug === slug || a.id === slug);
    if (!entry) throw new Error(`Asset "${slug}" not found in 20-item SafePath catalog`);
    const resp = await fetch(entry.py3sUrl);
    if (!resp.ok) throw new Error(`HTTP ${resp.status} loading ${entry.py3sUrl}`);
    const unpacked = global.Py3sCodec.unpack(await resp.arrayBuffer());
    const meta = unpacked.metadata;
    const summary = {
      slug: entry.slug, name: entry.name, nameTh: entry.nameTh, category: entry.category,
      icon: entry.icon, py3sUrl: entry.py3sUrl,
      magic: unpacked.header.magic, version: `${unpacked.header.versionMajor}.${unpacked.header.versionMinor}.0`,
      sectionCount: unpacked.header.sectionCount,
      crcVerified: unpacked.crcVerified, crc32Hex: unpacked.crc32Hex,
      totalBytes: unpacked.header.totalBytes,
      spzBytes: unpacked.spzData.byteLength,
      colliderGlbBytes: unpacked.colliderData.byteLength,
      hasPrint3mf: Boolean(unpacked.hasPrint3mf), print3mfBytes: unpacked.print3mfBytes || 0,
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

  const TOOL_SCHEMAS = {
    website_list_py3s_catalog: {
      description: 'Search the 20 pre-packed Home Safety & Assistive .py3s models by category or keyword tags.',
      inputSchema: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: ['all', 'room_barriers', 'furniture', 'bathroom_care', 'assistive_3dprint'] },
          query: { type: 'string' },
        },
      },
    },
    website_inspect_py3s_binary: {
      description: 'Fetch and unpack a .py3s container in-browser to verify magic PY3S, CRC-32 checksum, splat count, hazard metadata, and 1:1 GLB collider dimensions.',
      inputSchema: {
        type: 'object',
        required: ['slug'],
        properties: { slug: { type: 'string' } },
      },
    },
    website_get_room_state: {
      description: 'Read the live 3D room state currently placed on screen (exact x, z, yaw coordinates of user-dragged .py3s objects, view mode, and current ADA Safety Score).',
      inputSchema: { type: 'object', properties: {} },
    },
    website_audit_ada_barriers: {
      description: 'Run client-side ADA wheelchair compliance audit over placements: checks pairwise corridor gaps (<0.90m), unbridged step/stair barriers, and trip hazards, returning a 0-100 Safety Score and barrier coordinates.',
      inputSchema: {
        type: 'object',
        required: ['placements'],
        properties: {
          placements: { type: 'array', items: { type: 'object' } },
          wheelchairWidthM: { type: 'number' },
        },
      },
    },
    website_solve_safe_layout: {
      description: 'Compute room placements for either a realistic Before-Audit hazard scenario (presetMode: hazard_before) or ADA-safe accessible layouts (>=0.96m clear path).',
      inputSchema: {
        type: 'object',
        required: ['slugs'],
        properties: {
          slugs: { type: 'array', items: { type: 'string' } },
          theme: { type: 'string' },
          presetMode: { type: 'string', enum: ['safe_after', 'hazard_before', 'bathroom_care', 'elderly_bedroom', 'custom'] },
        },
      },
    },
    website_spawn_py3s_scene: {
      description: 'Hydrate verified .py3s 3DGS + 1:1 GLB colliders and ADA barrier markers into the Three.js scene after Visitor Consent Gate approval.',
      inputSchema: {
        type: 'object',
        required: ['placements'],
        properties: {
          placements: { type: 'array', items: { type: 'object' } },
          clearExisting: { type: 'boolean' },
        },
      },
    },
    website_toggle_view_mode: {
      description: 'Switch .py3s layer view between solid (.py3s), xray (1:1 collider wireframe), and print3d (0.20mm watertight 3D-print slicer preview for assistive gear).',
      inputSchema: {
        type: 'object',
        required: ['mode'],
        properties: { mode: { type: 'string', enum: ['solid', 'xray', 'print3d'] } },
      },
    },
  };

  const auditAdaBarriers = (args) => global.SafePathAdaAuditor.auditAdaBarriers(args);
  const generateAuditReportHtml = (audit, entities) => global.SafePathReportExporter.generateAuditReportHtml(audit, entities);

  const tools = {
    async website_list_py3s_catalog({ category = 'all', query = '' } = {}) {
      const catalog = await loadCatalog();
      const q = String(query || '').trim().toLowerCase();
      const items = catalog.assets.filter((item) => {
        if (category !== 'all' && item.category !== category) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) || item.nameTh.toLowerCase().includes(q) ||
          item.slug.toLowerCase().includes(q) || item.tags.some((t) => t.toLowerCase().includes(q))
        );
      });
      return {
        totalCatalog: catalog.totalAssets,
        matchedCount: items.length,
        items: items.map((i) => ({
          id: i.id, slug: i.slug, name: i.name, nameTh: i.nameTh, category: i.category, icon: i.icon,
          dimensions: i.dimensions, fileSizeKB: Number((i.fileSizeBytes / 1024).toFixed(1)),
          crc32Hex: i.containerCrc32Hex, walkableTop: i.walkableTop,
          printableGear: Boolean(i.printableGear), embedded3mf: Boolean(i.embedded3mf),
          splatEncoding: i.splatEncoding || 'spz-v2', hazardType: i.hazardType || null,
        })),
      };
    },

    async website_inspect_py3s_binary({ slug }) {
      const info = await inspectPy3sBinary(slug);
      return {
        slug: info.slug, magic: info.magic, version: info.version,
        crcVerified: info.crcVerified, crc32Hex: info.crc32Hex,
        totalBytes: info.totalBytes, spzBytes: info.spzBytes, colliderGlbBytes: info.colliderGlbBytes,
        hasPrint3mf: info.hasPrint3mf, print3mfBytes: info.print3mfBytes,
        splatEncoding: info.splatEncoding, splatCount: info.splatCount,
        dimensions: info.dimensions, walkableTop: info.walkableTop,
        printableGear: info.printableGear, hazardType: info.hazardType,
        subBoxCount: info.subBoxes.length,
      };
    },

    async website_get_room_state() {
      const s3 = global.SafePathScene3D;
      const placements = s3 && typeof s3.getRoomStateSnapshot === 'function' ? s3.getRoomStateSnapshot() : [];
      const viewMode = s3 && typeof s3.getPhysicsMode === 'function' ? s3.getPhysicsMode() : 'solid';
      const audit = s3 && typeof s3.getCurrentAudit === 'function'
        ? s3.getCurrentAudit()
        : auditAdaBarriers({ placements });
      return { placedCount: placements.length, viewMode, audit, placements };
    },

    async website_audit_ada_barriers({ placements, wheelchairWidthM } = {}) {
      return auditAdaBarriers({ placements, wheelchairWidthM });
    },

    async website_solve_safe_layout({ slugs = [], theme = 'custom', presetMode = 'custom' } = {}) {
      return global.SafePathAdaAuditor.solveSafeLayout({ slugs, theme, presetMode, inspectPy3sBinary });
    },

    async website_spawn_py3s_scene({
      placements, bypassConsent = false, agentName = 'care_coordinator_agent',
      clearExisting = true, beforeScore = null, afterAudit = null,
    } = {}) {
      const auditResult = afterAudit || auditAdaBarriers({ placements });
      if (!bypassConsent && global.ConsentGate) {
        const totalBytes = (placements || []).reduce((s, p) => s + (p.fileSizeBytes || 0), 0);
        const totalPlyBytes = (placements || []).reduce((s, p) => s + (p.estimatedRawPlyBytes || 0), 0);
        const approved = await global.ConsentGate.requestApproval({
          agentName, actionTitle: 'Approve SafePath 3D Room Update', targetOrigin: window.location.origin,
          items: placements, totalPy3sKB: (totalBytes / 1024).toFixed(1),
          estimatedPlyMB: (totalPlyBytes / (1024 * 1024)).toFixed(2),
          beforeScore, afterScore: auditResult.safetyScore, barrierCount: auditResult.barrierCount,
        });
        if (!approved) return { spawned: false, reason: 'Denied by visitor at Consent Gate', audit: auditResult };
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

  tools.website_toggle_collision_mode = tools.website_toggle_view_mode;

  // Register all 7 WebMCP tools with full JSON Schema inputSchema + parameters
  if (typeof navigator !== 'undefined' && navigator.modelContext && typeof navigator.modelContext.registerTool === 'function') {
    try {
      for (const [name, schema] of Object.entries(TOOL_SCHEMAS)) {
        if (typeof tools[name] !== 'function') continue;
        navigator.modelContext.registerTool({
          name,
          description: schema.description,
          inputSchema: schema.inputSchema,
          parameters: schema.inputSchema,
          execute: tools[name],
        });
      }
    } catch (_) {}
  }

  global.Py3sWebMCP = {
    loadCatalog,
    inspectPy3sBinary,
    auditAdaBarriers,
    generateAuditReportHtml,
    toolSchemas: TOOL_SCHEMAS,
    tools,
  };
})(window);
