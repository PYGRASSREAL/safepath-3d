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
          `<button type="button" class="catalog-card" draggable="false" data-slug="${item.slug}" title="Drag onto room or click to add ${item.name} (${(item.fileSizeBytes / 1024).toFixed(1)} KB .py3s)">` +
          `<img src="${item.thumbnailUrl}" alt="${item.name}" draggable="false" loading="lazy" />` +
          `<div class="catalog-card-title">${item.icon} ${item.nameTh}</div>` +
          `<div class="catalog-card-meta">${(item.fileSizeBytes / 1024).toFixed(1)} KB · ${metaTag}</div>` +
          `</button>`
        );
      })
      .join('');

    const dockEl = document.getElementById('catalog-dock');
    grid.querySelectorAll('.catalog-card').forEach((btn) => {
      btn.addEventListener('dragstart', (e) => e.preventDefault());
      btn.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const item = catalogItems.find((i) => i.slug === btn.dataset.slug);
        if (!item) return;

        // Warm-cache binary unpack so live 3DGS appears instantaneously when dragged upward
        if (global.Py3sWebMCP?.inspectPy3sBinary) {
          global.Py3sWebMCP.inspectPy3sBinary(item.slug).catch(() => {});
        }

        const startX = e.clientX;
        const startY = e.clientY;
        let dragStarted = false;
        let scrollLocked = false;

        const onMove = (ev) => {
          const dx = ev.clientX - startX;
          const dy = ev.clientY - startY;
          const dist = Math.hypot(dx, dy);
          if (!dragStarted && !scrollLocked) {
            if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              scrollLocked = true;
              return;
            }
            if (dy < -6 || (dist >= 8 && Math.abs(dy) >= Math.abs(dx))) {
              dragStarted = true;
              btn.classList.add('is-dragging-card');
              document.body?.classList?.add('is-placing-3dgs');
              global.SafePathScene3D?.beginCatalogLiveDrag?.(item, ev.clientX, ev.clientY);
            }
          }
          if (dragStarted) {
            global.SafePathScene3D?.updateCatalogLiveDrag?.(ev.clientX, ev.clientY);
          }
        };

        const onEnd = async (ev) => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onEnd);
          window.removeEventListener('pointercancel', onEnd);
          btn.classList.remove('is-dragging-card');
          document.body?.classList?.remove('is-placing-3dgs');

          const dist = Math.hypot((ev.clientX ?? startX) - startX, (ev.clientY ?? startY) - startY);
          if (dragStarted) {
            const dockRect = dockEl ? dockEl.getBoundingClientRect() : null;
            const droppedOnDock = Boolean(dockRect && ev.clientY >= dockRect.top + 10);
            const shouldCommit = ev.type !== 'pointercancel' && !droppedOnDock;
            const res = await global.SafePathScene3D?.endCatalogLiveDrag?.(shouldCommit);
            if (res?.committed && res.entity) {
              const px = res.entity.group.position.x.toFixed(2);
              const pz = res.entity.group.position.z.toFixed(2);
              appendTraceCard({
                agent: 'Live 3DGS Placer',
                icon: item.icon,
                status: res.audit.barrierCount === 0 ? 'done' : 'warn',
                detail:
                  `Placed <code>${item.slug}.py3s</code> live at (${px}m, ${pz}m) · CRC32 ${item.containerCrc32Hex}. ` +
                  `Live ADA Score: <strong>${res.audit.safetyScore}/100</strong> (${res.audit.barrierCount} barrier(s)).`,
              });
            }
          } else if (!scrollLocked && dist < 7 && ev.type === 'pointerup') {
            const { audit } = await global.SafePathScene3D.spawnCatalogItemInteractive(item);
            appendTraceCard({
              agent: 'Direct .py3s Loader',
              icon: item.icon,
              status: audit.barrierCount === 0 ? 'done' : 'warn',
              detail:
                `Added <code>${item.slug}.py3s</code> (${(item.fileSizeBytes / 1024).toFixed(1)} KB, CRC32 ${item.containerCrc32Hex}). ` +
                `Live ADA Score: <strong>${audit.safetyScore}/100</strong> (${audit.barrierCount} barrier(s)).`,
            });
          }
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onEnd);
        window.addEventListener('pointercancel', onEnd);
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

    const aboutModal = document.getElementById('about-modal');
    const byokModal = document.getElementById('byok-modal');
    const btnAbout = document.getElementById('btn-open-about');
    if (btnAbout && aboutModal) {
      btnAbout.addEventListener('click', () => {
        const pre = document.getElementById('manifest-json-viewer');
        const netPre = document.getElementById('network-json-viewer');
        if (pre) pre.textContent = JSON.stringify(global.AgentRuntime.getManifest(), null, 2);
        if (netPre) netPre.textContent = JSON.stringify(global.AgentRuntime.getNetwork(), null, 2);
        aboutModal.classList.add('is-open');
      });
    }

    document.querySelectorAll('[data-about-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.aboutTab;
        document.querySelectorAll('[data-about-tab]').forEach((t) =>
          t.classList.toggle('active', t.dataset.aboutTab === target)
        );
        document.querySelectorAll('[data-about-pane]').forEach((pane) =>
          pane.classList.toggle('is-active', pane.dataset.aboutPane === target)
        );
      });
    });

    [aboutModal, byokModal].forEach((modal) => {
      if (!modal) return;
      modal.addEventListener('click', (e) => {
        if (e.target === modal) modal.classList.remove('is-open');
      });
    });

    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      aboutModal?.classList.remove('is-open');
      byokModal?.classList.remove('is-open');
    });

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

  function setupAgentPanelResizer() {
    const workspace = document.querySelector('.workspace');
    const resizer = document.getElementById('agent-panel-resizer');
    const expandBtn = document.getElementById('btn-expand-chat');
    const collapseBtn = document.getElementById('btn-collapse-chat');
    const reopenBtn = document.getElementById('btn-reopen-chat');
    if (!workspace || !resizer) return;

    const STORAGE_KEY = 'safepath_chat_width_v1';
    const DEFAULT_W = 360;
    const WIDE_W = 520;
    const MIN_W = 280;
    const getMaxW = () => Math.max(MIN_W, Math.min(640, Math.floor((window.innerWidth || 1280) * 0.62)));
    const clampW = (px) => Math.max(MIN_W, Math.min(getMaxW(), Math.round(px)));

    let currentW = DEFAULT_W;
    try {
      const saved = Number(localStorage.getItem(STORAGE_KEY));
      if (Number.isFinite(saved) && saved >= MIN_W) currentW = clampW(saved);
    } catch (_) {}

    const syncExpandLabel = () => {
      if (!expandBtn) return;
      const isWide = currentW >= 460;
      expandBtn.textContent = isWide ? '⤡ Compact' : '⤢ Wide';
    };

    const applyWidth = (px, persist = true) => {
      currentW = clampW(px);
      document.documentElement.style.setProperty('--agent-panel-w', `${currentW}px`);
      syncExpandLabel();
      if (persist) {
        try { localStorage.setItem(STORAGE_KEY, String(currentW)); } catch (_) {}
      }
      global.SafePathScene3D?.resizeViewport?.();
    };

    const setCollapsed = (collapsed) => {
      workspace.classList.toggle('is-chat-collapsed', collapsed);
      global.SafePathScene3D?.resizeViewport?.();
    };

    applyWidth(currentW, false);

    let dragging = false;
    let startX = 0;
    let startW = currentW;

    resizer.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      dragging = true;
      startX = e.clientX;
      startW = currentW;
      resizer.classList.add('is-dragging');
      document.body.classList.add('is-resizing-panel');
      if (typeof resizer.setPointerCapture === 'function') {
        resizer.setPointerCapture(e.pointerId);
      }
      e.preventDefault();
    });

    resizer.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      applyWidth(startW + (startX - e.clientX), false);
    });

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      resizer.classList.remove('is-dragging');
      document.body.classList.remove('is-resizing-panel');
      if (e && typeof resizer.releasePointerCapture === 'function') {
        try { resizer.releasePointerCapture(e.pointerId); } catch (_) {}
      }
      applyWidth(currentW, true);
    };
    resizer.addEventListener('pointerup', endDrag);
    resizer.addEventListener('pointercancel', endDrag);
    resizer.addEventListener('dblclick', () => {
      setCollapsed(false);
      applyWidth(DEFAULT_W, true);
    });

    if (expandBtn) {
      expandBtn.addEventListener('click', () => {
        setCollapsed(false);
        applyWidth(currentW >= 460 ? DEFAULT_W : WIDE_W, true);
      });
    }
    if (collapseBtn) collapseBtn.addEventListener('click', () => setCollapsed(true));
    if (reopenBtn) reopenBtn.addEventListener('click', () => setCollapsed(false));

    window.addEventListener('resize', () => {
      if (currentW > getMaxW()) applyWidth(currentW, false);
    });
  }

  async function bootstrap() {
    global.ByokSettings.initUI();
    setupModals();
    setupAgentPanelResizer();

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
        `• Click <strong>♿ 2. แก้เป็นบ้านปลอดภัย</strong> to add the 3D-printable ramp (embedded <code>.3MF</code>) and reach <strong>100/100</strong>!`,
    });
  }

  window.addEventListener('DOMContentLoaded', bootstrap);
})(window);
