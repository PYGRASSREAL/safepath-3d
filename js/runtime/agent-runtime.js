/**
 * SafePath 3D - Client-Side Browser Agent Runtime
 * Loads agent-manifest.json & agents/safepath.network.json, coordinates the 3 declarative agents:
 *   care_coordinator_agent -> ada_barrier_auditor_agent -> assistive_print3d_agent
 * Supports auditing and auto-fixing the live user-dragged room via website_get_room_state.
 */
(function (global) {
  'use strict';

  let manifestData = null;
  let networkData = null;

  async function init() {
    try {
      const [mResp, nResp] = await Promise.all([
        fetch('./agent-manifest.json'),
        fetch('./agents/safepath.network.json'),
      ]);
      if (mResp.ok) manifestData = await mResp.json();
      if (nResp.ok) networkData = await nResp.json();
    } catch (err) {
      console.warn('AgentRuntime manifest load warning:', err);
    }
    return { manifestData, networkData };
  }

  const getManifest = () => manifestData;
  const getNetwork = () => networkData;

  function planLocally(promptText, allAssets) {
    const q = String(promptText || '').toLowerCase();
    if (/ซ่อมห้องนี้|แก้ห้องนี้|แก้จุดที่ติด|ซ่อมจุดที่ติด|fix current|fix my room/.test(q)) {
      return { intent: 'live_fix', themeName: 'Live Room ADA Auto-Fix', presetMode: 'live_fix', slugs: [] };
    }
    if (/ตรวจห้องนี้|ตรวจตอนนี้|ตรวจปัจจุบัน|เช็คห้องนี้|ห้องที่จัด|audit current|check current|audit my room/.test(q)) {
      return { intent: 'live_audit', themeName: 'Live Room ADA Audit', presetMode: 'live_audit', slugs: [] };
    }
    if (/ก่อน|อันตราย|before|hazard|barrier|3 จุด|ห้องเดิม/.test(q)) {
      return {
        intent: 'layout', themeName: 'Before-Audit Hazard Room (3 ADA Barriers)', presetMode: 'hazard_before',
        slugs: ['04_doorframe_archway', '01_raised_door_threshold', '07_living_sofa_3seat', '08_sharp_coffee_table', '05_loose_rug_edge_hazard', '06_hospital_care_bed', '10_tall_wardrobe_cabinet'],
      };
    }
    if (/ห้องน้ำ|อาบน้ำ|ส้วม|สุขภัณฑ์|bath|toilet|shower|sink/.test(q)) {
      return {
        intent: 'layout', themeName: 'Accessible Elderly Bathroom Suite', presetMode: 'bathroom_care',
        slugs: ['11_accessible_toilet_unit', '12_roll_under_sink_vanity', '13_shower_transfer_bench', '17_wall_grab_bar_mount', '15_walker_storage_rack', '04_doorframe_archway', '01_raised_door_threshold', '16_modular_threshold_ramp', '20_deaf_visual_strobe_beacon'],
      };
    }
    if (/ห้องนอน|ติดเตียง|bed|bedroom|ยา|walker|ไม้เท้า/.test(q)) {
      return {
        intent: 'layout', themeName: 'Elderly Care Bedroom + Ramp & Lever', presetMode: 'elderly_bedroom',
        slugs: ['06_hospital_care_bed', '14_bedside_medicine_stand', '10_tall_wardrobe_cabinet', '15_walker_storage_rack', '04_doorframe_archway', '01_raised_door_threshold', '16_modular_threshold_ramp', '19_ergonomic_door_lever', '20_deaf_visual_strobe_beacon'],
      };
    }
    if (/แก้|ปลอดภัย|after|safe|fix|ramp|ทางลาด|100|print|3mf|แก้ไข/.test(q)) {
      return {
        intent: 'layout', themeName: 'ADA-Safe Home + 3D-Printable Ramp (100/100)', presetMode: 'safe_after',
        slugs: ['04_doorframe_archway', '01_raised_door_threshold', '16_modular_threshold_ramp', '07_living_sofa_3seat', '08_sharp_coffee_table', '18_corner_bumper_guard_set', '17_wall_grab_bar_mount', '20_deaf_visual_strobe_beacon', '06_hospital_care_bed', '10_tall_wardrobe_cabinet'],
      };
    }
    const matched = allAssets.filter(
      (item) =>
        item.tags.some((t) => q.includes(t.toLowerCase())) ||
        q.includes(item.shortName.toLowerCase()) ||
        q.includes(item.nameTh.toLowerCase())
    );
    if (matched.length >= 2) {
      const slugs = matched.slice(0, 9).map((m) => m.slug);
      if (slugs.includes('01_raised_door_threshold') && !slugs.includes('16_modular_threshold_ramp')) slugs.push('16_modular_threshold_ramp');
      return { intent: 'layout', themeName: 'Custom SafePath Room Configuration', presetMode: 'custom', slugs };
    }
    return {
      intent: 'layout', themeName: 'ADA-Safe Home + 3D-Printable Ramp (100/100)', presetMode: 'safe_after',
      slugs: ['04_doorframe_archway', '01_raised_door_threshold', '16_modular_threshold_ramp', '07_living_sofa_3seat', '08_sharp_coffee_table', '18_corner_bumper_guard_set', '17_wall_grab_bar_mount', '20_deaf_visual_strobe_beacon', '06_hospital_care_bed', '10_tall_wardrobe_cabinet'],
    };
  }

  async function tryByokSelection(promptText, catalogItems, cfg) {
    const endpoint = `${cfg.endpoint.replace(/\/+$/, '')}/chat/completions`;
    const headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    const catalogLines = catalogItems.map((i) => `- ${i.slug} (${i.category}): ${i.name} / ${i.nameTh} [${i.dimensions.join('x')}m]`).join('\n');
    const resp = await fetch(endpoint, {
      method: 'POST', headers,
      body: JSON.stringify({
        model: cfg.model, temperature: 0.15,
        messages: [
          {
            role: 'system',
            content:
              'You are ada_barrier_auditor_agent in SafePath 3D. Select 5 to 11 slugs from the 20 static .py3s models below to answer the accessibility request. ' +
              'Respond ONLY with strict JSON: {"themeName":"...","presetMode":"custom|hazard_before|safe_after|bathroom_care|elderly_bedroom","slugs":["..."]}.\n\nCatalog:\n' + catalogLines,
          },
          { role: 'user', content: promptText },
        ],
      }),
    });
    if (!resp.ok) throw new Error(`Provider HTTP ${resp.status}`);
    const data = await resp.json();
    const jsonMatch = (data?.choices?.[0]?.message?.content || '').match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('Model response did not contain JSON');
    const parsed = JSON.parse(jsonMatch[0]);
    const validSet = new Set(catalogItems.map((i) => i.slug));
    const filteredSlugs = (parsed.slugs || []).filter((s) => validSet.has(s));
    if (!filteredSlugs.length) throw new Error('No valid slugs returned by LLM');
    const validModes = new Set(['custom', 'hazard_before', 'safe_after', 'bathroom_care', 'elderly_bedroom']);
    return {
      intent: 'layout',
      themeName: parsed.themeName || 'BYOK SafePath Room Plan',
      presetMode: validModes.has(parsed.presetMode) ? parsed.presetMode : 'custom',
      slugs: filteredSlugs.slice(0, 12),
    };
  }

  async function runPrompt(promptText, onTrace) {
    const emit = typeof onTrace === 'function' ? onTrace : () => {};
    const tools = global.Py3sWebMCP.tools;
    const byok = global.ByokSettings ? global.ByokSettings.getConfig() : { provider: 'local_demo' };
    const roomState = await tools.website_get_room_state({});
    const beforeScore = typeof roomState?.audit?.safetyScore === 'number' ? roomState.audit.safetyScore : null;

    emit({
      agent: 'care_coordinator_agent (front_man)', icon: '🧭', status: 'running',
      detail: `Received request: "${promptText}" — read live room (${roomState.placedCount} objects via <code>website_get_room_state</code>).`,
    });

    const catalogObj = await global.Py3sWebMCP.loadCatalog();
    const localPlan = planLocally(promptText, catalogObj.assets);

    // 1) Live Current-Room Audit (reads exact dragged positions without mutating scene)
    if (localPlan.intent === 'live_audit') {
      const audit = await tools.website_audit_ada_barriers({ placements: roomState.placements });
      emit({
        agent: 'ada_barrier_auditor_agent', icon: audit.barrierCount === 0 ? '✅' : '🚨',
        status: audit.barrierCount === 0 ? 'done' : 'warn',
        detail:
          `Live Room Audit: <strong>${audit.safetyScore}/100 (${audit.status})</strong> across ${roomState.placedCount} placed <code>.py3s</code> item(s).<br>` +
          (audit.barriers.length ? audit.barriers.map((b) => `• <strong>${b.label}</strong> at (${b.x}m, ${b.z}m): ${b.detail}`).join('<br>') : 'Zero ADA barriers detected!'),
      });
      return { ok: true, audit, roomState };
    }

    // 2) Live Current-Room Auto-Fix (repairs exact user-dragged room behind Consent Gate)
    if (localPlan.intent === 'live_fix') {
      const layout = await global.SafePathAdaAuditor.fixCurrentRoomLayout({
        placements: roomState.placements, inspectPy3sBinary: global.Py3sWebMCP.inspectPy3sBinary,
      });
      const audit = layout.audit;
      emit({
        agent: 'assistive_print3d_agent', icon: '🛠️', status: audit.barrierCount === 0 ? 'done' : 'warn',
        detail: `Auto-fix plan: <strong>${beforeScore ?? '--'} → ${audit.safetyScore}/100 (${audit.status})</strong> · ${audit.barrierCount} barrier(s) remaining.`,
      });
      const spawnRes = await tools.website_spawn_py3s_scene({
        placements: layout.placements, agentName: 'ada_barrier_auditor_agent -> assistive_print3d_agent',
        clearExisting: true, beforeScore, afterAudit: audit,
      });
      if (!spawnRes.spawned) {
        emit({ agent: 'care_coordinator_agent (front_man)', icon: '🛑', status: 'warn', detail: 'Live room fix cancelled at Visitor Consent Gate.' });
        return { ok: false, layout, spawnRes };
      }
      emit({ agent: 'care_coordinator_agent (front_man)', icon: '♿', status: 'done', detail: `Applied live fix (${audit.safetyScore}/100 ${audit.status}) across ${spawnRes.count} <code>.py3s</code> objects.` });
      return { ok: true, layout, spawnRes };
    }

    // 3) Standard Catalog / BYOK Layout Solver
    const catalogRes = await tools.website_list_py3s_catalog({ category: 'all' });
    let selection = null;
    let llmModeLabel = 'Zero-Key Local Engine';
    const shouldCallRemote = byok.provider === 'ollama' || (byok.provider !== 'local_demo' && Boolean(byok.apiKey));
    if (shouldCallRemote) {
      emit({
        agent: 'ada_barrier_auditor_agent', icon: '🚨', status: 'running',
        detail: `Calling BYOK router (${byok.provider} · ${byok.model}) over ${catalogRes.totalCatalog} .py3s catalog items (no room geometry leaves device)...`,
      });
      try {
        selection = await tryByokSelection(promptText, catalogObj.assets, byok);
        llmModeLabel = `${byok.provider} (${byok.model})`;
      } catch (err) {
        emit({ agent: 'ada_barrier_auditor_agent', icon: '⚠️', status: 'warn', detail: `BYOK fallback (${err.message}) — continuing privately with local ADA engine.` });
      }
    }
    if (!selection) selection = localPlan;

    emit({
      agent: 'ada_barrier_auditor_agent', icon: '🔍', status: 'running',
      detail: `[${llmModeLabel}] Inspecting 128-byte PY3S headers & CRC-32 checksums for ${selection.slugs.length} assets...`,
    });
    const inspectedList = [];
    for (const slug of selection.slugs) inspectedList.push(await tools.website_inspect_py3s_binary({ slug }));
    emit({
      agent: 'ada_barrier_auditor_agent', icon: '✅', status: 'done',
      detail: `Verified ${inspectedList.length}/${inspectedList.length} PY3S CRC-32 checksums (${inspectedList.map((i) => i.crc32Hex).slice(0, 3).join(', ')}...)`,
    });

    const layout = await tools.website_solve_safe_layout({ slugs: selection.slugs, theme: selection.themeName, presetMode: selection.presetMode });
    const audit = layout.audit;
    emit({
      agent: 'assistive_print3d_agent', icon: '🖨️', status: audit.barrierCount === 0 ? 'done' : 'warn',
      detail:
        `ADA Audit: <strong>${beforeScore !== null ? `${beforeScore} → ${audit.safetyScore}/100` : `${audit.safetyScore}/100`} (${audit.status})</strong> · ` +
        `${audit.barrierCount} barriers · ${audit.printableCount} 3D-printable gear item(s). ` +
        `Payload: ${layout.totalPy3sKB} KB (saved ${layout.bandwidthSavedPct}% vs ~${layout.estimatedRawPlyMB} MB .ply).`,
    });
    if (audit.barriers.length > 0) {
      emit({
        agent: 'ada_barrier_auditor_agent', icon: '🚧', status: 'warn',
        detail: audit.barriers.map((b) => `• <strong>${b.label}</strong>: ${b.detail}`).join('<br>'),
      });
    }
    emit({
      agent: 'care_coordinator_agent (front_man)', icon: '🛡️', status: 'running',
      detail: 'Invoking website_spawn_py3s_scene -> pausing at Visitor Consent Gate...',
    });
    const spawnRes = await tools.website_spawn_py3s_scene({
      placements: layout.placements, agentName: 'care_coordinator_agent -> assistive_print3d_agent',
      clearExisting: true, beforeScore, afterAudit: audit,
    });
    if (!spawnRes.spawned) {
      emit({ agent: 'care_coordinator_agent (front_man)', icon: '🛑', status: 'warn', detail: 'Room update cancelled at Visitor Consent Gate. Existing layout preserved.' });
      return { ok: false, layout, spawnRes };
    }
    emit({
      agent: 'care_coordinator_agent (front_man)', icon: '♿', status: 'done',
      detail: `Hydrated ${spawnRes.count} .py3s objects (${audit.safetyScore}/100 ${audit.status}). Switch to <strong>👩‍🦽 Drive Wheelchair</strong> to test 1:1 barrier collision or <strong>🖨️ Print 3D</strong> to export embedded <code>.3MF</code>!`,
    });
    return { ok: true, layout, spawnRes };
  }

  global.AgentRuntime = { init, getManifest, getNetwork, runPrompt };
})(window);
