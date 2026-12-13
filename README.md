# 🏛️ PyGrassReal Siam Floating Web

**Open Agentic 3D Spatial Village powered by `.py3s` Single-Container Assets (`model/vnd.pygrassreal.py3s`)**

Built for the **Open Agentic Web Challenge** (Cognizant AI Lab, Mozilla Otari, MIT Media Lab NANDA, AWS).

## ✨ What It Solves
Standard 3D Gaussian Splatting files (`.ply`) are bulky (tens of MBs) and purely visual—characters pass straight through them like ghosts. **PyGrassReal Siam Floating Web** demonstrates an open, browser-native multi-agent 3D ecosystem built on **20 static `.py3s` v2.0 containers** (12 KB–105 KB each) that unify:
1. **3DGS Visual Splatting Layer** (Section 1)
2. **1:1 Watertight `.glb` Solid Physics Collider** (Section 2)
3. **UTF-8 Spatial Metadata + CRC-32 Integrity Checksum** (Section 3 & Header `0x60`)

## 🌐 Open Agentic Web Specification Conformance
- **Discovery Manifest:** `./agent-manifest.json` and `./.well-known/agent-manifest.json`
- **Declarative Multi-Agent Graph:** `agents/siam_artisan.hocon` compiled to `agents/siam_artisan.network.json` (`front_man: klong_concierge_agent`)
- **Reusable WebMCP Adapter (MIT):** [`js/webmcp/py3s-webmcp-tools.js`](./js/webmcp/py3s-webmcp-tools.js) & [`js/webmcp/py3s-codec.js`](./js/webmcp/py3s-codec.js)
- **Visitor Consent Gate:** Explicit human approval modal before mutating the 3D scene (`js/runtime/consent-gate.js`)
- **BYOK (Bring Your Own Key):** Supports **Mozilla Otari** (`https://api.otari.ai/api/v1`, default `alibaba/qwen3.8-flash`), Gemini, OpenRouter, Ollama in browser `localStorage`, plus an instant **Zero-Key Demo Mode**.

## 🎮 Interactive Collision & Print 3D Test
Switch between **`🧱 Solid (.py3s)`**, **`🔬 Collider X-Ray`**, and **`🖨️ Print 3D`** (0.20mm watertight manifold slicer preview + `.STL` export), then click **`🎮 Play & Test Collision`** to walk (`WASD` + `Space`) with the Thai Artisan Explorer and test real 1:1 `.py3s` physics collision!

## 🧪 Validate Locally
```bash
node scripts/validate_manifest.mjs
```
