# SafePath 3D — Coding Agent Guide (`AGENTS.md`)

Static zero-build ES5/ES6 browser app for the **Open Agentic Web Challenge** (GitHub Pages compatible, zero COOP/COEP headers required).

## Directory & Module Map
- `index.html` — Entry HTML, `<link rel="agent-manifest">`, `<link rel="help" href="./llms.txt">`, JSON-LD, top nav, resizable chat panel, modals, and ordered `<script>` tags (`?v=2.6.1`).
- `llms.txt` — Concise AI/crawler discovery summary of agents, WebMCP tools, and `.py3s` v2.0 format.
- `.well-known/agent-manifest.json`, `agent-manifest.json` — Open Agentic Web discovery manifests.
- `agents/` — `safepath.hocon`, `safepath.network.json` (3 agents, 7 WebMCP tools), `links.json`, `catalog_20.json` (20 assets).
- `css/`
  - `layout.css` — Theme variables, top bar, workspace flex layout, resizable/collapsible chat panel, modals, responsive media queries.
  - `viewport-hud.css` — 3D viewport HUD badges, collision banner, Inspector pill, WASD wheelchair controls, 20-card catalog dock.
- `js/libs/` — Vendored `gaussian-splats-3d.umd.js` and `spz.js` (do not hand-edit).
- `js/py3s/`
  - `py3s-codec.js` (`window.Py3sCodec`) — 128-byte `PY3S` parser, CRC-32 verification, `.3MF` (`0x50`) extraction.
  - `stress-load.js` (`window.SafePathStress`) — 120 kg ADA wheelchair Von Mises load check (`MPa`, Safety Factor).
  - `spz-decoder.js` (`window.Py3sSpz`) — `SPZ v2` / `splat32` -> `G3D.SplatBuffer`, `analyticSurfaces` extractor, backward-compatible facade re-exporting `SafePathStress` & `SafePathSplatShader`.
- `js/viewer/`
  - `analytic-splat-shader.js` (`window.SafePathSplatShader`) — Crisp CAD shader & analytic OBB square-tile / ray-cast cylinder GLSL patches (`precision highp float;` + `#include <common>` ordering preserved).
  - `sky-room.js` (`window.SafePathSkyRoom`) — 4-preset procedural sky dome, 12m×10m oak floor/walls, pulsing ADA barrier markers.
  - `splat-stage.js` (`window.SafePathSplatStage`) — `DropInViewer` lifecycle (`renderOrder=0` group / `20` splatMesh, `halfPrecisionCovariancesOnGPU: false`), front sorting, Three.js r128-safe `syncEntitySplatTransform`.
  - `gumball-gizmo.js` (`window.SafePathGumball`) — Self-contained 2-mode 3D Gumball gizmo (`move` X/Z/XZ + `rotate` Y-axis ring only — no Scale), rendered in a second-pass `overlayScene` after `clearDepth()` so handles never clip inside Analytic 3DGS.
  - `drag-controller.js` (`window.SafePathDragController`) — Live 60 FPS catalog 3DGS drag-and-drop, click-to-select on placed 3DGS bodies (moving/rotating strictly via Gumball/Rotate handles), empty-floor click deselect, external `.py3s` file drop, `G`/`M`/`R`/`Del`/`Esc` shortcuts.
  - `character.js` (`window.SafePathCharacter`) — Playable 0.76m ADA wheelchair with 1:1 `.py3s` GLB collision & ramp climbing.
- `js/audit/`
  - `ada-auditor.js` (`window.SafePathAdaAuditor`) — ADA clearance checks (`< 0.90m`), presets, `solveSafeLayout`, and `fixCurrentRoomLayout`.
  - `report-exporter.js` (`window.SafePathReportExporter`) — Self-contained printable HTML audit report generator.
- `js/webmcp/py3s-webmcp-tools.js` (`window.Py3sWebMCP`) — Catalog loader, binary inspector cache, and 7 WebMCP tools registered with full JSON Schema `inputSchema`.
- `js/runtime/`
  - `consent-gate.js` (`window.ConsentGate`) — Human-in-the-loop approval modal showing Before -> After ADA score.
  - `byok-settings.js` (`window.ByokSettings`) — Client-side `localStorage` BYOK configuration.
  - `agent-runtime.js` (`window.AgentRuntime`) — Multi-agent orchestrator supporting live current-room audit/fix (`website_get_room_state`).
- `js/scene3d.js` (`window.SafePathScene3D`) — Lean scene orchestrator connecting viewer modules, Inspector pill, and `ResizeObserver`.
- `js/app.js` — UI bootstrap, dock drag gestures, modals, and resizable chat splitter.

## Security & Repo Rules
- Never commit API keys, `otari-key.txt`, `serve.py`, `scripts/generate_*.py`, `MASTER_PLAN*.md`, or private backend URLs.
- Preserve `window.*` API contracts when refactoring and bump `?v=X.Y.Z` on modified CSS/JS tags in `index.html`.
- Standardize 3D-print exports strictly on embedded `.3MF` (`FLAG_PRINT_3MF = 0x8`); do not reintroduce `.STL` export UI.

## Verification Commands
```bash
node scripts/validate_manifest.mjs
# Syntax check all app JS files (excluding js/libs/)
node --check js/scene3d.js
```
