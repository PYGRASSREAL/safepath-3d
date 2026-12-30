# SafePath 3D — Open Agentic Home Safety & ADA Wheelchair Barrier Auditor

> **Open Agentic Web Challenge Submission**  
> Live Demo: **https://pygrassreal.github.io/safepath-3d/**  
> Manifest: **https://pygrassreal.github.io/safepath-3d/.well-known/agent-manifest.json**

SafePath 3D is a **privacy-first**, client-side multi-agent web app that helps families, caregivers, and occupational therapists audit elderly/wheelchair home safety using **20 lightweight `.py3s` containers** (`model/vnd.pygrassreal.py3s`) — each bundling 3D Gaussian Splatting visuals, a **1:1 watertight GLB physics collider**, and an IEEE CRC-32 checksum.

## Why SafePath 3D?
- **SplatPipe Smart 3-Layer `.py3s` v2.0:** Each asset bundles compressed **`SPZ v2` (`NGSP` gzip) anisotropic 3D Gaussian Splats** rendered with `GaussianSplats3D` + crisp CAD splat shader, a **welded 1:1 GLB collider**, an EWA-rendered **PNG thumbnail**, and real **embedded `.3mf` (`0x50`)** archives on all assistive 3D-printable gear (`13`, `16..20`).
- **Privacy by Default (Zero Cloud Uploads):** Every `.py3s` binary header check, CRC-32 verification, wheelchair clearance audit, **120 kg Von Mises structural load check** (`MPa` / Safety Factor), and safety report export runs 100% locally in the browser (plus procedural Daylight / Sunset / Studio / Night Sky Dome).
- **1:1 Solid Collisions (No "Ghost" Scans):** Unlike raw `.ply` point clouds (50–200 MB) that characters walk straight through, `.py3s` containers include embedded watertight GLB colliders so you can **drive a 0.76m ADA wheelchair** directly inside the room and test every barrier.
- **Human Consent Gate:** Before any agent mutates the 3D room, a **Visitor Consent Gate** displays the **Before → After ADA Safety Score**, barrier count, CRC-32 verified assets, and payload savings (`KB` vs `.ply` `MB`).
- **Real Physical Fixes (3D Print Embedded `.3MF`):** Switch to **Print 3D** slicer mode to inspect watertight 0.20mm layer previews and export ready-to-print embedded `.3MF` archives on assistive ramps (`16_modular_threshold_ramp`), grab bars, corner bumpers, door levers, and Deaf/HoH visual strobe beacons.
- **Printable Safety Report:** Export a self-contained HTML report (`SafePath3D_Home_Safety_Report.html`) ready to print or save as PDF.

## Multi-Agent Network (`safepath_home_safety_auditor`)
Declared in `agents/safepath.hocon` and `agents/safepath.network.json`:
1. **`care_coordinator_agent` (`front_man`)** — Orchestrates room safety audits, pauses at Visitor Consent Gate, and triggers scene hydration.
2. **`ada_barrier_auditor_agent`** — Verifies 128-byte `PY3S` headers & CRC-32 checksums, detects `< 0.90m` corridor gaps, unbridged door thresholds/stairs, and loose-rug trip hazards.
3. **`assistive_print3d_agent`** — Computes `>= 0.96m` ADA-safe layouts, pairs modular ramps with thresholds, and exposes Print 3D embedded `.3MF` export.

### 7 Registered WebMCP Tools (Full JSON Schema `inputSchema`)
- `website_list_py3s_catalog`
- `website_inspect_py3s_binary`
- `website_get_room_state` *(reads live manually dragged room positions & ADA score)*
- `website_audit_ada_barriers`
- `website_solve_safe_layout`
- `website_spawn_py3s_scene` *(Consent Gate required)*
- `website_toggle_view_mode` (`solid` | `xray` | `print3d`)

Agent discovery files: `/.well-known/agent-manifest.json`, `/llms.txt`, and `/AGENTS.md`.

## Quick 3-Step Demo (Before → After)
1. **Before (Hazard Room):** Starts on **Preset 1 (`35/100`, 3 red barriers)**. Switch to **Drive Wheelchair** (`WASD` / `Shift` / `Space`), drive straight forward, and feel the `0.62m` sofa–table gap, loose rug trip hazard, and unbridged door threshold block the `0.76m` wheelchair.
2. **After (Agent Fix + Consent):** Click **Preset 2 (`♿ 2. แก้เป็นบ้านปลอดภัย`)**, inspect the **Visitor Consent Gate** (`35 → 100/100`), approve, then drive straight up the teal `16_modular_threshold_ramp` and cleanly through the `1.06m` doorway.
3. **Export Deliverables:** Switch to **Print 3D** to preview `0.20mm` FDM layer lines and click **`.3MF`** on any assistive gear item, or click **Export Report** in the top bar for `SafePath3D_Home_Safety_Report.html`.

## License & BYOK
- Open-source code released under the **MIT License**.
- Works immediately in **Zero-Key Private** mode. Optional BYOK supports **Mozilla Otari** (`https://api.otari.ai/api/v1`, `alibaba/qwen3.8-flash`), Gemini, OpenRouter, or local Ollama — API keys stay strictly in browser `localStorage` (`safepath_byok_v1`).
- Zero API keys or private backend endpoints are stored in this repository.

## Validation
```bash
node scripts/validate_manifest.mjs
```
