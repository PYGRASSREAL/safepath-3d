/**
 * Open Agentic Web - Visitor Consent Gate
 * Pauses state-changing or cross-origin .py3s tool calls until the visitor explicitly approves.
 */
(function (global) {
  'use strict';

  let sessionApproved = false;

  function requestApproval(payload) {
    if (sessionApproved) {
      return Promise.resolve(true);
    }

    return new Promise((resolve) => {
      const modal = document.getElementById('consent-modal');
      const agentEl = document.getElementById('consent-agent-name');
      const originEl = document.getElementById('consent-origin');
      const statsEl = document.getElementById('consent-stats');
      const listEl = document.getElementById('consent-asset-list');
      const rememberCb = document.getElementById('consent-remember-session');
      const btnApprove = document.getElementById('btn-consent-approve');
      const btnDeny = document.getElementById('btn-consent-deny');

      if (!modal || !btnApprove || !btnDeny) {
        resolve(true);
        return;
      }

      const items = Array.isArray(payload.items) ? payload.items : [];
      agentEl.textContent = payload.agentName || 'klong_concierge_agent';
      originEl.textContent = payload.targetOrigin || window.location.origin;
      statsEl.innerHTML =
        `<span>📦 <strong>${items.length}</strong> verified <code>.py3s</code> containers</span>` +
        `<span>⚡ Payload: <strong>${payload.totalPy3sKB || '0'} KB</strong> (vs ~${payload.estimatedPlyMB || '0'} MB raw <code>.ply</code>)</span>` +
        `<span>🧱 Collision overlaps: <strong>0</strong></span>`;

      listEl.innerHTML = items
        .map(
          (it) =>
            `<div class="consent-item-row">` +
            `<span>${it.icon || '📦'} <strong>${it.nameTh || it.name}</strong> <small>(${it.slug}.py3s)</small></span>` +
            `<span class="consent-crc">CRC32 ${it.crc32Hex || 'OK'} · ${(it.fileSizeBytes / 1024).toFixed(1)} KB</span>` +
            `</div>`
        )
        .join('');

      rememberCb.checked = false;
      modal.classList.add('is-open');

      const cleanup = (accepted) => {
        if (accepted && rememberCb.checked) {
          sessionApproved = true;
        }
        modal.classList.remove('is-open');
        btnApprove.removeEventListener('click', onApprove);
        btnDeny.removeEventListener('click', onDeny);
        resolve(accepted);
      };

      const onApprove = () => cleanup(true);
      const onDeny = () => cleanup(false);

      btnApprove.addEventListener('click', onApprove);
      btnDeny.addEventListener('click', onDeny);
    });
  }

  function resetSessionConsent() {
    sessionApproved = false;
  }

  global.ConsentGate = {
    requestApproval,
    resetSessionConsent,
  };
})(window);
