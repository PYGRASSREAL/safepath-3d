/**
 * SafePath 3D - Self-Contained Printable HTML Home Safety Report Exporter
 */
(function (global) {
  'use strict';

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
      `<tr><td><span class="badge ${escapeHtml(b.severity)}">${escapeHtml(b.severity.toUpperCase())}</span></td>` +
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

  global.SafePathReportExporter = { generateAuditReportHtml };
})(window);
