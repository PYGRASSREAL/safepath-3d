/**
 * SafePath 3D - Application Controller
 * Wires Mode Switching, 20-Item Home Safety Catalog Dock, Multi-Agent Audit Studio,
 * Printable Safety Report Export, Modals, and Initial Before-Audit Room Hydration.
 */
(function (global) {
  'use strict';

  let catalogItems = [];
  let activeCategory = 'all';

  function appendTraceCard({ agent, icon, status, detail }) {
    const stream = document.getElementById('agent-trace-stream');
    if (!stream) return;
    const card = document.createElement('div');
    card.className = `trace-card is-${status || 'info'}`;
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    card.innerHTML =
      `<div class="trace-head">` +
      `<span class="trace-agent">${icon || '🤖'} ${agent}</span>` +
      `<span class="trace-time">${time}</span>` +
      `</div>` +
      `<div class="trace-body">${detail}</div>`;
    stream.appendChild(card);
    stream.scrollTop = stream.scrollHeight;
  }

  function renderCatalogDock() {
    const grid = document.getElementById('catalog-dock-grid');
    if (!grid) return;
    const filtered = activeCategory === 'all'
      ? catalogItems
      : catalogItems.filter((i) => i.category === activeCategory);

    grid.innerHTML = filtered
      .map((item) => {
        const metaTag = item.printableGear
          ? '3D Print'
          : (item.walkableTop ? 'Walkable' : (item.hazardType ? 'Barrier' : 'Solid'));
        return (
          `<button type="button" class="catalog-card" data-slug="${item.slug}" title="Add ${item.name} (${(item.fileSizeBytes / 1024).toFixed(1)} KB .py3s)">` +
          `<img src="${item.thumbnailUrl}" alt="${item.name}" loading="lazy" />` +
          `<div class="catalog-card-title">${item.icon} ${item.nameTh}</div>` +
          `<div class="catalog-card-meta">${(item.fileSizeBytes / 1024).toFixed(1)} KB · ${metaTag}</div>` +
          `</button>`
        );
      })
      .join('');

    grid.querySelectorAll('.catalog-card').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const item = catalogItems.find((i) => i.slug === btn.dataset.slug);
        if (!item) return;
        const { audit } = await global.SafePathScene3D.spawnCatalogItemInteractive(item);
        appendTraceCard({
          agent: 'Direct .py3s Loader',
          icon: item.icon,
          status: audit.barrierCount === 0 ? 'done' : 'warn',
          detail:
            `Added <code>${item.slug}.py3s</code> (${(item.fileSizeBytes / 1024).toFixed(1)} KB, CRC32 ${item.containerCrc32Hex}). ` +
            `Live ADA Score: <strong>${audit.safetyScore}/100</strong> (${audit.barrierCount} barrier(s)).`,
        });
      });
    });
  }

  async function handleRunAgentPrompt(promptText) {
    const clean = String(promptText || '').trim();
    if (!clean) return;
    const input = document.getElementById('agent-prompt-input');
    const sendBtn = document.getElementById('btn-agent-send');
    if (sendBtn) sendBtn.disabled = true;

    appendTraceCard({
      agent: 'Resident / Caregiver',
      icon: '🧑',
      status: 'user',
      detail: clean,
    });

    try {
      await global.AgentRuntime.runPrompt(clean, appendTraceCard);
    } catch (err) {
      appendTraceCard({
        agent: 'Runtime Error',
        icon: '❌',
        status: 'warn',
        detail: err.message || String(err),
      });
    } finally {
      if (sendBtn) sendBtn.disabled = false;
      if (input) input.value = '';
    }
  }

  function setupModals() {
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.closeModal);
        if (target) target.classList.remove('is-open');
      });
    });

    const btnStory = document.getElementById('btn-open-story');
    if (btnStory) {
      btnStory.addEventListener('click', () => {
        document.getElementById('story-modal')?.classList.add('is-open');
      });
    }

    const btnManifest = document.getElementById('btn-open-manifest');
    if (btnManifest) {
      btnManifest.addEventListener('click', () => {
        const pre = document.getElementById('manifest-json-viewer');
        const netPre = document.getElementById('network-json-viewer');
        if (pre) pre.textContent = JSON.stringify(global.AgentRuntime.getManifest(), null, 2);
        if (netPre) netPre.textContent = JSON.stringify(global.AgentRuntime.getNetwork(), null, 2);
        document.getElementById('manifest-modal')?.classList.add('is-open');
      });
    }

    const btnGraph = document.getElementById('btn-open-graph');
    if (btnGraph) {
      btnGraph.addEventListener('click', () => {
        document.getElementById('graph-modal')?.classList.add('is-open');
      });
    }

    const btnCloseInsp = document.getElementById('btn-insp-close');
    if (btnCloseInsp) {
      btnCloseInsp.addEventListener('click', () => global.SafePathScene3D.closeInspector());
    }

    const btnExportReport = document.getElementById('btn-export-report');
    if (btnExportReport) {
      btnExportReport.addEventListener('click', () => {
        global.SafePathScene3D.exportAuditReport();
        appendTraceCard({
          agent: 'Report Exporter',
          icon: '📋',
          status: 'done',
          detail: 'Exported self-contained printable <code>SafePath3D_Home_Safety_Report.html</code> locally (zero data uploaded).',
        });
      });
    }

    const btnSkyToggle = document.getElementById('btn-sky-toggle');
    if (btnSkyToggle) {
      btnSkyToggle.addEventListener('click', () => {
        global.SafePathScene3D.cycleSkyPreset();
      });
    }
  }

  async function bootstrap() {
    global.ByokSettings.initUI();
    setupModals();

    await global.AgentRuntime.init();
    const catalog = await global.Py3sWebMCP.loadCatalog();
    catalogItems = catalog.assets || [];
    renderCatalogDock();

    // Category tabs
    document.querySelectorAll('[data-cat-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        activeCategory = tab.dataset.catTab;
        document.querySelectorAll('[data-cat-tab]').forEach((t) =>
          t.classList.toggle('active', t.dataset.catTab === activeCategory)
        );
        renderCatalogDock();
      });
    });

    // Dock collapse toggle
    const dockToggle = document.getElementById('btn-toggle-dock');
    const dockEl = document.getElementById('catalog-dock');
    const viewportWrap = document.querySelector('.viewport-wrap');
    const setDockCollapsed = (collapsed) => {
      if (!dockEl) return;
      dockEl.classList.toggle('is-collapsed', collapsed);
      if (viewportWrap) viewportWrap.classList.toggle('is-dock-collapsed', collapsed);
      if (dockToggle) {
        dockToggle.textContent = collapsed ? '🎒 Show 20 .py3s Catalog ▲' : '🎒 Hide Catalog ▼';
      }
    };
    if (dockToggle) {
      dockToggle.addEventListener('click', () => {
        setDockCollapsed(!dockEl.classList.contains('is-collapsed'));
      });
    }

    // Mode Switching (Room Audit vs Drive Wheelchair)
    document.querySelectorAll('[data-app-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.appMode;
        document.querySelectorAll('[data-app-mode]').forEach((b) =>
          b.classList.toggle('active', b.dataset.appMode === mode)
        );
        global.SafePathScene3D.setAppMode(mode);
      });
    });

    // Layer View Switch (Solid .py3s / Collider X-Ray / Print 3D)
    document.querySelectorAll('[data-physics-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        global.SafePathScene3D.setPhysicsMode(btn.dataset.physicsMode);
      });
    });

    // Prompt submission & Preset buttons
    const form = document.getElementById('agent-prompt-form');
    const input = document.getElementById('agent-prompt-input');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        handleRunAgentPrompt(input.value);
      });
    }
    document.querySelectorAll('[data-preset-prompt]').forEach((btn) => {
      btn.addEventListener('click', () => handleRunAgentPrompt(btn.dataset.presetPrompt));
    });

    const btnClearScene = document.getElementById('btn-clear-scene');
    if (btnClearScene) {
      btnClearScene.addEventListener('click', () => {
        global.SafePathScene3D.clearScene();
        appendTraceCard({
          agent: 'Scene Manager',
          icon: '🧹',
          status: 'info',
          detail: 'Cleared room layout. Choose a preset or click any <code>.py3s</code> item below to build.',
        });
      });
    }

    // Boot directly into Preset 1 (Before-Audit Hazard Room with 3 measurable barriers!)
    const initialLayout = await global.Py3sWebMCP.tools.website_solve_safe_layout({
      theme: 'Before-Audit Hazard Room (Startup)',
      presetMode: 'hazard_before',
    });
    await global.Py3sWebMCP.tools.website_spawn_py3s_scene({
      placements: initialLayout.placements,
      bypassConsent: true,
      clearExisting: true,
      afterAudit: initialLayout.audit,
    });

    const a = initialLayout.audit;
    appendTraceCard({
      agent: 'Open Agentic Web Runtime',
      icon: '🔒',
      status: 'warn',
      detail:
        `Loaded <code>safepath.network.json</code> &amp; SplatPipe <strong>SPZ v2</strong> 3DGS engine. ` +
        `Audited starter room privately in-browser: <strong>ADA Score ${a.safetyScore}/100 (${a.barrierCount} Barriers)</strong>.<br>` +
        `• Click <strong>👩‍🦽 Drive Wheelchair</strong> to hit the red barriers with 1:1 <code>.py3s</code> colliders.<br>` +
        `• Click <strong>♿ 2. แก้เป็นบ้านปลอดภัย</strong> to add the 3D-printable ramp (<code>.3MF</code> + <code>.STL</code>) and reach <strong>100/100</strong>!`,
    });
  }

  window.addEventListener('DOMContentLoaded', bootstrap);
})(window);
