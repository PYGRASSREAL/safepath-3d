/**
 * PyGrassReal Siam Floating Web - Application Controller
 * Wires Mode Switching, 20-Item Catalog Dock, Multi-Agent Prompt Studio,
 * Manifest/Graph Inspection Modals, and Initial Curated Scene Hydration.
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
      .map(
        (item) =>
          `<button type="button" class="catalog-card" data-slug="${item.slug}" title="Click to add ${item.name} (${(item.fileSizeBytes / 1024).toFixed(1)} KB .py3s)">` +
          `<img src="${item.thumbnailUrl}" alt="${item.name}" loading="lazy" />` +
          `<div class="catalog-card-title">${item.icon} ${item.nameTh}</div>` +
          `<div class="catalog-card-meta">${(item.fileSizeBytes / 1024).toFixed(1)} KB · ${item.walkableTop ? 'Walkable' : 'Solid'}</div>` +
          `</button>`
      )
      .join('');

    grid.querySelectorAll('.catalog-card').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const item = catalogItems.find((i) => i.slug === btn.dataset.slug);
        if (!item) return;
        await global.SiamScene3D.spawnCatalogItemInteractive(item);
        appendTraceCard({
          agent: 'Direct .py3s Loader',
          icon: item.icon,
          status: 'done',
          detail: `Loaded <code>${item.slug}.py3s</code> (${(item.fileSizeBytes / 1024).toFixed(1)} KB, CRC32 ${item.containerCrc32Hex}) with 1:1 GLB Collider.`,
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
      agent: 'Visitor',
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
      btnManifest.addEventListener('click', async () => {
        const pre = document.getElementById('manifest-json-viewer');
        const netPre = document.getElementById('network-json-viewer');
        const m = global.AgentRuntime.getManifest();
        const n = global.AgentRuntime.getNetwork();
        if (pre) pre.textContent = JSON.stringify(m, null, 2);
        if (netPre) netPre.textContent = JSON.stringify(n, null, 2);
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
      btnCloseInsp.addEventListener('click', () => global.SiamScene3D.closeInspector());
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

    // Dock collapse helper & toggle
    const dockToggle = document.getElementById('btn-toggle-dock');
    const dockEl = document.getElementById('catalog-dock');
    const viewportWrap = document.querySelector('.viewport-wrap');
    const setDockCollapsed = (collapsed) => {
      if (!dockEl) return;
      dockEl.classList.toggle('is-collapsed', collapsed);
      if (viewportWrap) viewportWrap.classList.toggle('is-dock-collapsed', collapsed);
      if (dockToggle) {
        dockToggle.textContent = collapsed
          ? '🎒 Show 20 .py3s Catalog ▲'
          : '🎒 Hide Catalog ▼';
      }
    };
    if (dockToggle) {
      dockToggle.addEventListener('click', () => {
        setDockCollapsed(!dockEl.classList.contains('is-collapsed'));
      });
    }

    // Mode Switching (Agent Design vs Play & Collision Test)
    document.querySelectorAll('[data-app-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.appMode;
        document.querySelectorAll('[data-app-mode]').forEach((b) =>
          b.classList.toggle('active', b.dataset.appMode === mode)
        );
        global.SiamScene3D.setAppMode(mode);
      });
    });

    // Physics Comparison Switch (Solid .py3s / Collider X-Ray / Ghost .ply)
    document.querySelectorAll('[data-physics-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        global.SiamScene3D.setPhysicsMode(btn.dataset.physicsMode);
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
        global.SiamScene3D.clearScene();
        appendTraceCard({
          agent: 'Scene Manager',
          icon: '🧹',
          status: 'info',
          detail: 'Cleared pier scene. Choose a preset or enter a prompt to rebuild.',
        });
      });
    }

    // Load initial curated 6-piece floating market scene on startup
    const initialLayout = await global.Py3sWebMCP.tools.website_solve_non_overlapping_layout({
      theme: 'Siam Waterside Courtyard (Startup)',
      slugs: [
        '01_thai_sala_pavilion',
        '02_wooden_canal_bridge',
        '06_teak_low_table',
        '11_lotus_terracotta_basin',
        '16_woven_thai_lantern',
        '17_benjarong_water_jar',
      ],
    });
    await global.Py3sWebMCP.tools.website_spawn_py3s_scene({
      placements: initialLayout.placements,
      bypassConsent: true,
      clearExisting: true,
    });

    appendTraceCard({
      agent: 'Open Agentic Web Runtime',
      icon: '🌐',
      status: 'done',
      detail:
        `Loaded <code>agent-manifest.json</code> & <code>siam_artisan.network.json</code> (` +
        `<code>front_man: klong_concierge_agent</code>). Hydrated ${initialLayout.placedCount} starter .py3s models ` +
        `(${initialLayout.totalPy3sKB} KB, 0 Collisions ✅). Click any preset or switch to <strong>🎮 Play & Test Collision</strong>!`,
    });
  }

  window.addEventListener('DOMContentLoaded', bootstrap);
})(window);
