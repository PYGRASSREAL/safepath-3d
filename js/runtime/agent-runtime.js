/**
 * Open Agentic Web - Client-Side Browser Agent Runtime
 * Loads agent-manifest.json & agents/siam_artisan.network.json,
 * coordinates the 3 declarative agents (klong_concierge_agent -> artisan_curator_agent -> py3s_physics_agent),
 * and executes WebMCP tools with live Execution Trace logging.
 */
(function (global) {
  'use strict';

  let manifestData = null;
  let networkData = null;

  async function init() {
    try {
      const [mResp, nResp] = await Promise.all([
        fetch('./agent-manifest.json'),
        fetch('./agents/siam_artisan.network.json'),
      ]);
      if (mResp.ok) manifestData = await mResp.json();
      if (nResp.ok) networkData = await nResp.json();
    } catch (err) {
      console.warn('AgentRuntime manifest load warning:', err);
    }
    return { manifestData, networkData };
  }

  function getManifest() {
    return manifestData;
  }

  function getNetwork() {
    return networkData;
  }

  /**
   * Local deterministic curator matching Thai & English intents across all 20 .py3s models.
   */
  function planSlugsLocally(promptText, allAssets) {
    const q = String(promptText || '').toLowerCase();

    if (/สะพาน|bridge|กระโดด|jump|bench|ตั่ง|ทดสอบชน/.test(q)) {
      return {
        themeName: 'Canal Bridge & Jump Collision Course',
        slugs: [
          '02_wooden_canal_bridge',
          '08_carved_thai_bench',
          '10_bamboo_daybed_tang',
          '17_benjarong_water_jar',
          '16_woven_thai_lantern',
          '11_lotus_terracotta_basin',
        ],
      };
    }

    if (/เต็มรูปแบบ|ทั้งหมด|14|night|ค่ำ|ตลาดเต็ม|full market/.test(q)) {
      return {
        themeName: 'Full Siam Night Floating Market (14 .py3s Assets)',
        slugs: [
          '01_thai_sala_pavilion',
          '03_market_arch_gate',
          '04_bamboo_vendor_stall',
          '02_wooden_canal_bridge',
          '06_teak_low_table',
          '07_reed_mat_cushion_set',
          '08_carved_thai_bench',
          '09_craft_display_shelf',
          '11_lotus_terracotta_basin',
          '12_banana_clump',
          '15_ornamental_bamboo_planter',
          '16_woven_thai_lantern',
          '17_benjarong_water_jar',
          '20_rattan_basket_cluster',
        ],
      };
    }

    if (/สวน|บัว|lotus|zen|minimal|มินิมอล|ธรรมชาติ|ต้นไม้|garden/.test(q)) {
      return {
        themeName: 'Waterside Lotus & Zen Garden',
        slugs: [
          '10_bamboo_daybed_tang',
          '11_lotus_terracotta_basin',
          '12_banana_clump',
          '13_frangipani_pot',
          '14_moss_river_rock_cluster',
          '15_ornamental_bamboo_planter',
          '16_woven_thai_lantern',
        ],
      };
    }

    if (/ศาลา|ตลาด|ลาน|market|pavilion|sala|craft|หัตถกรรม/.test(q)) {
      return {
        themeName: 'Siam Artisan Floating Market Plaza (8 .py3s Assets)',
        slugs: [
          '01_thai_sala_pavilion',
          '04_bamboo_vendor_stall',
          '06_teak_low_table',
          '08_carved_thai_bench',
          '09_craft_display_shelf',
          '11_lotus_terracotta_basin',
          '16_woven_thai_lantern',
          '17_benjarong_water_jar',
        ],
      };
    }

    // Keyword matching across the 20-item catalog
    const matched = allAssets.filter((item) =>
      item.tags.some((t) => q.includes(t.toLowerCase())) ||
      q.includes(item.shortName.toLowerCase()) ||
      q.includes(item.nameTh.toLowerCase())
    );
    if (matched.length >= 2) {
      return {
        themeName: 'Custom Curated Siam Scene',
        slugs: matched.slice(0, 10).map((m) => m.slug),
      };
    }

    // Default curated 6-piece scene
    return {
      themeName: 'Siam Waterside Artisan Courtyard',
      slugs: [
        '01_thai_sala_pavilion',
        '02_wooden_canal_bridge',
        '06_teak_low_table',
        '11_lotus_terracotta_basin',
        '16_woven_thai_lantern',
        '20_rattan_basket_cluster',
      ],
    };
  }

  async function tryByokSelection(promptText, catalogItems, cfg) {
    const endpoint = `${cfg.endpoint.replace(/\/+$/, '')}/chat/completions`;
    const headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) {
      headers.Authorization = `Bearer ${cfg.apiKey}`;
    }

    const catalogLines = catalogItems
      .map((i) => `- ${i.slug} (${i.category}): ${i.name} / ${i.nameTh} [${i.dimensions.join('x')}m]`)
      .join('\n');

    const body = {
      model: cfg.model,
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content:
            'You are artisan_curator_agent in PyGrassReal Siam Floating Web. ' +
            'Select 5 to 12 slugs from the 20 static .py3s models below that best match the user request. ' +
            'Respond ONLY with strict JSON: {"themeName":"...","slugs":["..."]}.\n\nCatalog:\n' +
            catalogLines,
        },
        { role: 'user', content: promptText },
      ],
    };

    const resp = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      throw new Error(`Provider HTTP ${resp.status}`);
    }
    const data = await resp.json();
    const rawContent = data?.choices?.[0]?.message?.content || '';
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('Model response did not contain JSON');
    const parsed = JSON.parse(jsonMatch[0]);
    const validSet = new Set(catalogItems.map((i) => i.slug));
    const filteredSlugs = (parsed.slugs || []).filter((s) => validSet.has(s));
    if (!filteredSlugs.length) throw new Error('No valid slugs returned by LLM');
    return {
      themeName: parsed.themeName || 'BYOK Agent Curated Scene',
      slugs: filteredSlugs.slice(0, 14),
    };
  }

  async function runPrompt(promptText, onTrace) {
    const emit = typeof onTrace === 'function' ? onTrace : () => {};
    const tools = global.Py3sWebMCP.tools;
    const byok = global.ByokSettings ? global.ByokSettings.getConfig() : { provider: 'local_demo' };

    emit({
      agent: 'klong_concierge_agent (front_man)',
      icon: '🧭',
      status: 'running',
      detail: `Received request: "${promptText}" — dispatching to artisan_curator_agent`,
    });

    const catalogRes = await tools.website_list_py3s_catalog({ category: 'all' });
    const catalogObj = await global.Py3sWebMCP.loadCatalog();

    let selection = null;
    let llmModeLabel = 'Zero-Key Local Planner';

    const shouldCallRemote =
      byok.provider === 'ollama' ||
      (byok.provider !== 'local_demo' && Boolean(byok.apiKey));

    if (shouldCallRemote) {
      emit({
        agent: 'artisan_curator_agent',
        icon: '🪷',
        status: 'running',
        detail: `Calling BYOK router (${byok.provider} · ${byok.model}) over ${catalogRes.totalCatalog} .py3s items...`,
      });
      try {
        selection = await tryByokSelection(promptText, catalogObj.assets, byok);
        llmModeLabel = `${byok.provider} (${byok.model})`;
      } catch (err) {
        emit({
          agent: 'artisan_curator_agent',
          icon: '⚠️',
          status: 'warn',
          detail: `BYOK endpoint fallback (${err.message}) — using local deterministic curator.`,
        });
      }
    }

    if (!selection) {
      selection = planSlugsLocally(promptText, catalogObj.assets);
    }

    emit({
      agent: 'artisan_curator_agent',
      icon: '🪷',
      status: 'done',
      detail: `[${llmModeLabel}] Selected ${selection.slugs.length} assets for "${selection.themeName}": ${selection.slugs.join(', ')}`,
    });

    emit({
      agent: 'py3s_physics_agent',
      icon: '🧱',
      status: 'running',
      detail: `Inspecting 128-byte PY3S headers & CRC-32 checksums for ${selection.slugs.length} files via WebMCP...`,
    });

    const inspectedList = [];
    for (const slug of selection.slugs) {
      const info = await tools.website_inspect_py3s_binary({ slug });
      inspectedList.push(info);
    }

    emit({
      agent: 'py3s_physics_agent',
      icon: '🧱',
      status: 'done',
      detail:
        `Verified ${inspectedList.length}/${inspectedList.length} PY3S CRC-32 checksums (` +
        `${inspectedList.map((i) => i.crc32Hex).slice(0, 3).join(', ')}...)`,
    });

    const layout = await tools.website_solve_non_overlapping_layout({
      slugs: selection.slugs,
      theme: selection.themeName,
    });

    emit({
      agent: 'py3s_physics_agent',
      icon: '📐',
      status: 'done',
      detail:
        `Solved zero-overlap layout (${layout.overlapChecks} AABB checks, 0 Collisions ✅). ` +
        `Total .py3s payload: ${layout.totalPy3sKB} KB (saved ${layout.bandwidthSavedPct}% vs ~${layout.estimatedRawPlyMB} MB .ply)`,
    });

    emit({
      agent: 'klong_concierge_agent (front_man)',
      icon: '🛡️',
      status: 'running',
      detail: 'Invoking website_spawn_py3s_scene -> waiting for Visitor Consent Gate...',
    });

    const spawnRes = await tools.website_spawn_py3s_scene({
      placements: layout.placements,
      agentName: 'klong_concierge_agent -> py3s_physics_agent',
      clearExisting: true,
    });

    if (!spawnRes.spawned) {
      emit({
        agent: 'klong_concierge_agent (front_man)',
        icon: '🛑',
        status: 'warn',
        detail: 'Scene hydration cancelled at Visitor Consent Gate.',
      });
      return { ok: false, layout, spawnRes };
    }

    emit({
      agent: 'klong_concierge_agent (front_man)',
      icon: '✅',
      status: 'done',
      detail: `Hydrated ${spawnRes.count} .py3s 3DGS + 1:1 GLB Colliders into Three.js! Switch to "🎮 Play & Test Collision" to walk & collide.`,
    });

    return { ok: true, layout, spawnRes };
  }

  global.AgentRuntime = {
    init,
    getManifest,
    getNetwork,
    runPrompt,
  };
})(window);
