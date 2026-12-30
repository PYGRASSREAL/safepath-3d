#!/usr/bin/env node
/**
 * Conformance validator for SafePath 3D (Open Agentic Web Challenge).
 * Verifies .nojekyll, root + .well-known agent-manifest.json, safepath.network.json (3 agents, 7 WebMCP tools),
 * llms.txt, AGENTS.md, local CSS/JS tags in index.html, links.json, catalog_20.json, and all 20 .py3s CRC-32 checksums.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let b = 0; b < 8; b++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function computeContainerCrc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    const val = (i >= 0x60 && i < 0x68) ? 0 : bytes[i];
    crc = CRC32_TABLE[(crc ^ val) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function assert(cond, msg) {
  if (!cond) {
    console.error(`[FAIL] ${msg}`);
    process.exit(1);
  }
}

assert(fs.existsSync(path.join(rootDir, '.nojekyll')), 'Missing .nojekyll for GitHub Pages dotfiles');
for (const doc of ['llms.txt', 'AGENTS.md']) {
  const p = path.join(rootDir, doc);
  assert(fs.existsSync(p) && fs.readFileSync(p, 'utf8').trim().length > 80, `Missing or empty ${doc}`);
}

const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const localRefs = [...indexHtml.matchAll(/(?:href|src)="(\.\/(?:css|js)\/[^"?]+)(?:\?[^"]*)?"/g)].map((m) => m[1]);
assert(localRefs.length >= 16, `Expected >=16 local CSS/JS refs in index.html, got ${localRefs.length}`);
for (const ref of localRefs) {
  const target = path.join(rootDir, ref.replace(/^\.\//, ''));
  assert(fs.existsSync(target), `index.html references missing file: ${ref}`);
}

const rootManifestPath = path.join(rootDir, 'agent-manifest.json');
const wellKnownManifestPath = path.join(rootDir, '.well-known', 'agent-manifest.json');
assert(fs.existsSync(rootManifestPath), 'Missing root agent-manifest.json');
assert(fs.existsSync(wellKnownManifestPath), 'Missing .well-known/agent-manifest.json');

const rootManifest = JSON.parse(fs.readFileSync(rootManifestPath, 'utf8'));
const wkManifest = JSON.parse(fs.readFileSync(wellKnownManifestPath, 'utf8'));

for (const [label, manifest] of [['root', rootManifest], ['.well-known', wkManifest]]) {
  assert(Array.isArray(manifest.networks) && manifest.networks.length >= 1, `${label} manifest missing networks[]`);
  const net = manifest.networks[0];
  assert(net.name === 'safepath_home_safety_auditor', `${label} manifest unexpected network name: ${net.name}`);
  assert(net.front_man === 'care_coordinator_agent', `${label} manifest unexpected front_man: ${net.front_man}`);
  const resolvedNetworkPath = path.resolve(
    label === 'root' ? rootDir : path.join(rootDir, '.well-known'),
    net.hocon
  );
  assert(fs.existsSync(resolvedNetworkPath), `${label} manifest hocon target missing: ${resolvedNetworkPath}`);
}

const networkJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'agents', 'safepath.network.json'), 'utf8'));
assert(networkJson.networkName === 'safepath_home_safety_auditor', 'Network name mismatch');
assert(networkJson.front_man === 'care_coordinator_agent', 'Network front_man mismatch');
assert(Array.isArray(networkJson.agents) && networkJson.agents.length === 3, 'Expected 3 agents in network');
assert(networkJson.agents.some((a) => a.name === networkJson.front_man), 'front_man not present in agents[]');
for (const ag of networkJson.agents) {
  assert(ag.function && ag.function.parameters, `Agent ${ag.name} missing function.parameters schema`);
}
assert(Array.isArray(networkJson.webmcpTools) && networkJson.webmcpTools.length === 7, 'Expected 7 webmcpTools in network JSON');
assert(networkJson.webmcpTools.some((t) => t.name === 'website_get_room_state'), 'Missing website_get_room_state in network JSON');

const linksJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'agents', 'links.json'), 'utf8'));
assert(linksJson.network === networkJson.networkName, 'links.json network name mismatch');

const catalog = JSON.parse(fs.readFileSync(path.join(rootDir, 'agents', 'catalog_20.json'), 'utf8'));
assert(catalog.totalAssets === 20 && catalog.assets.length === 20, 'catalog_20.json must contain 20 assets');

for (const asset of catalog.assets) {
  const filePath = path.join(rootDir, asset.py3sUrl.replace(/^\.\//, ''));
  assert(fs.existsSync(filePath), `Missing .py3s file: ${filePath}`);
  const thumbPath = path.join(rootDir, asset.thumbnailUrl.replace(/^\.\//, ''));
  assert(fs.existsSync(thumbPath) && thumbPath.endsWith('.png'), `Missing .png thumbnail: ${thumbPath}`);

  const buf = new Uint8Array(fs.readFileSync(filePath));
  assert(buf.length >= 128, `Buffer < 128 bytes: ${asset.slug}`);
  const magic = String.fromCharCode(buf[0], buf[1], buf[2], buf[3]);
  assert(magic === 'PY3S', `Invalid PY3S magic on ${asset.slug}`);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const flags = dv.getUint32(12, true);
  const spzOff = Number(dv.getBigUint64(16, true));
  const spzSize = Number(dv.getBigUint64(24, true));
  assert(spzSize >= 2 && buf[spzOff] === 0x1f && buf[spzOff + 1] === 0x8b, `Expected SPZ v2 gzip magic in ${asset.slug}`);

  if (asset.category === 'assistive_3dprint') {
    assert((flags & 0x8) !== 0, `Expected FLAG_PRINT_3MF on assistive_3dprint asset ${asset.slug}`);
    const printSize = Number(dv.getBigUint64(88, true));
    assert(printSize > 0, `Expected embedded .3mf section > 0 on ${asset.slug}`);
  }

  const storedCrc = dv.getUint32(0x60, true);
  const actualCrc = computeContainerCrc32(buf);
  assert(storedCrc === actualCrc, `CRC-32 mismatch on ${asset.slug}`);
}

console.log('[PASS] SafePath 3D v2.5.0: llms.txt, AGENTS.md, all index.html assets, 3 agents, 7 WebMCP tools, 20 SPZ v2 .py3s, embedded .3mf (0x50), and CRC-32 verified!');
