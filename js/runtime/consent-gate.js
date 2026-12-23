/**
 * SafePath 3D - Visitor Consent Gate
 * Displays Before -> After ADA Safety Score, local-only privacy badge,
 * and CRC-32 verified .py3s containers before mutating the 3D home scene.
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
      const hasBefore = typeof payload.beforeScore === 'number';
      const afterScore = typeof payload.afterScore === 'number' ? payload.afterScore : 100;
      const scoreBadge = hasBefore
        ? `<span>♿ Safety Score: <strong>${payload.beforeScore}</strong> → <strong style="color:${afterScore >= 90 ? '#34d399' : '#fb923c'}">${afterScore}/100</strong></span>`
        : `<span>♿ Safety Score: <strong style="color:${afterScore >= 90 ? '#34d399' : '#fb923c'}">${afterScore}/100</strong></span>`;

      agentEl.textContent = payload.agentName || 'care_coordinator_agent';
      originEl.textContent = payload.targetOrigin || window.location.origin;
      statsEl.innerHTML =
        scoreBadge +
        `<span>📦 <strong>${items.length}</strong> verified <code>.py3s</code></span>` +
        `<span>⚡ <strong>${payload.totalPy3sKB || '0'} KB</strong> (vs ~${payload.estimatedPlyMB || '0'} MB <code>.ply</code>)</span>` +
        `<span>🚧 Barriers: <strong>${payload.barrierCount ?? 0}</strong></span>` +
        `<span>🔒 <strong>Local-Only Privacy</strong></span>`;

      listEl.innerHTML = items
        .map((it) => {
          const tag = it.hasPrint3mf
            ? '<em style="color:#34d399;font-style:normal;">[3MF+3D Print]</em>'
            : (it.printableGear
              ? '<em style="color:#34d399;font-style:normal;">[3D Print]</em>'
              : (it.hazardType ? '<em style="color:#fb923c;font-style:normal;">[Audit]</em>' : ''));
          return (
            `<div class="consent-item-row">` +
            `<span>${it.icon || '📦'} <strong>${it.nameTh || it.name}</strong> ${tag} <small>(${it.slug}.py3s)</small></span>` +
            `<span class="consent-crc">CRC32 ${it.crc32Hex || 'OK'} · ${(it.fileSizeBytes / 1024).toFixed(1)} KB</span>` +
            `</div>`
          );
        })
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
