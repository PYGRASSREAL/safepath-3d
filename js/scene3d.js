/**
 * SafePath 3D - Lean Scene Orchestrator
 * Coordinates SafePathSkyRoom, SafePathSplatStage, SafePathDragController, layer modes,
 * 1:1 GLB collider meshes, Inspector Pill, ResizeObserver, and window.SafePathScene3D API.
 */
(function (global) {
  'use strict';

  const G3D = window['Gaussian Splats 3D'] || window.GaussianSplats3D;
  const container = document.getElementById('threejs-viewport');
  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(
    50,
    Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
    0.1,
    240
  );
  camera.position.set(0.4, 7.2, 11.2);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  container.appendChild(renderer.domElement);

  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enabled = true;
  controls.enableRotate = true;
  controls.enableZoom = true;
  controls.enablePan = true;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minDistance = 1.5;
  controls.maxDistance = 32;
  controls.target.set(0, 0.7, -0.4);

  // Scene state declared before initializing sky/splat helpers (zero TDZ risk)
  let placedEntities = [];
  let physicsMode = 'solid'; // 'solid' | 'xray' | 'print3d'
  let appMode = 'design'; // 'design' | 'play'
  let selectedEntity = null;
  let currentAudit = { safetyScore: 100, status: 'ADA SAFE', barrierCount: 0, barriers: [], advisories: [] };
  let strobeLights = [];
  let splatStage = null;

  const skyRoom = global.SafePathSkyRoom.createSkyAndRoom(THREE, scene, renderer, {
    onSkyChanged: (sunDir, tint) => {
      if (splatStage) splatStage.syncLighting(sunDir, tint);
    },
  });

  splatStage = global.SafePathSplatStage.createSplatStage(THREE, G3D, scene, renderer, camera, {
    getSkyLighting: skyRoom.getSkyLighting,
    getPhysicsMode: () => physicsMode,
  });

  const placedObjectsGroup = new THREE.Group();
  placedObjectsGroup.name = 'placedPy3sObjects';
  scene.add(placedObjectsGroup);

  const sharedGltfLoader = new THREE.GLTFLoader();

  const invisiblePickMaterial = new THREE.MeshBasicMaterial({
    transparent: true, opacity: 0, colorWrite: false, depthWrite: false, side: THREE.DoubleSide,
  });
  const xrayDepthMat = new THREE.MeshBasicMaterial({
    transparent: true, colorWrite: false, depthWrite: true, depthTest: true, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: 2.0, polygonOffsetUnits: 2.0,
  });
  const print3dLayerMaterial = (() => {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#e2f4ee'; g.fillRect(0, 0, 64, 128);
    for (let y = 0; y < 128; y += 8) {
      g.fillStyle = y % 16 === 0 ? '#a7f3d0' : '#d1fae5'; g.fillRect(0, y, 64, 2);
      g.fillStyle = '#f8fafc'; g.fillRect(0, y + 3, 64, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
    return new THREE.MeshStandardMaterial({
      map: tex, color: 0xe6f9f2, roughness: 0.4, metalness: 0.08,
      emissive: new THREE.Color(0x064e3b), emissiveIntensity: 0.14, side: THREE.DoubleSide,
    });
  })();

  function ensurePlanarLayerUVs(geometry) {
    const pos = geometry.attributes.position;
    if (!pos) return;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = (pos.getX(i) + pos.getZ(i)) * 0.6;
      uvs[i * 2 + 1] = pos.getY(i) * 4.2;
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }

  function estimatePrintMetrics(info) {
    const dims = info.dimensions || [1, 1, 1];
    const volCm3 = Math.max(8, (dims[0] * 5.0) * (dims[1] * 5.0) * (dims[2] * 5.0) * 0.24);
    const estGrams = Math.round(volCm3 * 1.24);
    return { estGrams, estMinutes: Math.max(12, Math.round(estGrams * 1.45)) };
  }

  function exportEntity3mf(entity) {
    const bytes = entity?.info?.unpacked?.print3mfData;
    if (!bytes || !bytes.byteLength) return;
    const url = URL.createObjectURL(new Blob([bytes], { type: 'model/3mf' }));
    const a = document.createElement('a');
    a.href = url; a.download = `${entity.info.slug}.3mf`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function parseGlbBuffer(arrayBuffer) {
    return new Promise((resolve, reject) => {
      sharedGltfLoader.parse(arrayBuffer, '', (gltf) => resolve(gltf.scene), (err) => reject(err || new Error('GLTFLoader parse failure')));
    });
  }

  function computeWorldBoxes(subBoxes, baseBounds, px, py, pz, yaw) {
    const boxes = (subBoxes && subBoxes.length > 0)
      ? subBoxes
      : [{ min: baseBounds.min, max: baseBounds.max, walkable: false }];
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    return boxes.map((sb) => {
      const corners = [
        [sb.min[0], sb.min[1], sb.min[2]], [sb.max[0], sb.min[1], sb.min[2]],
        [sb.min[0], sb.max[1], sb.min[2]], [sb.max[0], sb.max[1], sb.min[2]],
        [sb.min[0], sb.min[1], sb.max[2]], [sb.max[0], sb.min[1], sb.max[2]],
        [sb.min[0], sb.max[1], sb.max[2]], [sb.max[0], sb.max[1], sb.max[2]],
      ];
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (const [cx, cy, cz] of corners) {
        const rx = cx * cosY + cz * sinY + px;
        const rz = -cx * sinY + cz * cosY + pz;
        const ry = cy + py;
        if (rx < minX) minX = rx; if (rx > maxX) maxX = rx;
        if (ry < minY) minY = ry; if (ry > maxY) maxY = ry;
        if (rz < minZ) minZ = rz; if (rz > maxZ) maxZ = rz;
      }
      return { minX, minY, minZ, maxX, maxY, maxZ, walkable: Boolean(sb.walkable) };
    });
  }

  function applyEntityVisualMode(entity) {
    const isPrint3d = physicsMode === 'print3d';
    const isXray = physicsMode === 'xray';
    const has3dgs = Boolean(entity.splatBuffer && splatStage.getActiveViewer());

    if (entity.solidMesh) {
      entity.solidMesh.visible = true;
      entity.solidMesh.traverse((child) => {
        if (!child.isMesh) return;
        if (isPrint3d) {
          child.material = print3dLayerMaterial;
          child.castShadow = true;
        } else if (has3dgs) {
          child.material = invisiblePickMaterial;
          child.castShadow = false;
        } else {
          const orig = child.userData.origMaterial || print3dLayerMaterial;
          child.material = orig;
          child.material.transparent = isXray;
          child.material.opacity = isXray ? 0.25 : 0.96;
          child.castShadow = true;
        }
      });
    }
    if (entity.edgeOverlayGroup) {
      entity.edgeOverlayGroup.visible = isXray || isPrint3d || entity.highlightTimer > 0 || entity === selectedEntity;
      entity.edgeOverlayGroup.traverse((c) => {
        if (!c.isLineSegments || !c.material) return;
        if (entity.highlightTimer > 0) {
          c.material.color.setHex(entity.info.walkableTop ? 0x34d399 : 0xf87171);
          c.material.opacity = 0.98;
        } else if (isXray || entity === selectedEntity) {
          c.material.color.setHex(0x00f0ff);
          c.material.opacity = 0.90;
        } else if (isPrint3d) {
          c.material.color.setHex(0x10b981);
          c.material.opacity = 0.55;
        } else {
          c.material.color.setHex(0x0f172a);
          c.material.opacity = 0.50;
        }
      });
    }
    if (entity.brimMesh) entity.brimMesh.visible = isPrint3d;
    if (entity.wireGroup) entity.wireGroup.visible = isXray && entity === selectedEntity;
  }

  function showPrintModeBanner() {
    const el = document.getElementById('collision-telemetry');
    if (!el) return;
    let totalGrams = 0;
    let mfCount = 0;
    for (const e of placedEntities) {
      if (e.info.hasPrint3mf || e.info.printableGear) totalGrams += estimatePrintMetrics(e.info).estGrams;
      if (e.info.hasPrint3mf) mfCount++;
    }
    el.innerHTML =
      `🖨️ <strong>PRINT 3D SLICER PREVIEW (.py3s Watertight Manifold):</strong> ` +
      `0.20mm Layer Height · ${mfCount} Embedded <code>.3MF</code> · Est. <b>${totalGrams}g PLA</b> (Click any assistive gear item to Export <code>.3MF</code>)`;
    el.className = 'collision-telemetry is-visible is-print3d';
    setTimeout(() => { if (physicsMode === 'print3d') el.className = 'collision-telemetry'; }, 3800);
  }

  function getRoomStateSnapshot() {
    return placedEntities.map((e) => ({
      slug: e.info.slug,
      name: e.info.name,
      nameTh: e.info.nameTh,
      icon: e.info.icon,
      category: e.info.category,
      printableGear: Boolean(e.info.printableGear),
      walkableTop: Boolean(e.info.walkableTop),
      hazardType: e.info.hazardType || null,
      dimensions: e.info.dimensions,
      fileSizeBytes: e.info.totalBytes || 0,
      estimatedRawPlyBytes: e.info.estimatedRawPlyBytes || 0,
      hasPrint3mf: Boolean(e.info.hasPrint3mf),
      print3mfBytes: e.info.print3mfBytes || 0,
      crc32Hex: e.info.crc32Hex || '',
      x: Number((e.group.position.x || 0).toFixed(2)),
      y: Number((e.group.position.y || 0).toFixed(2)),
      z: Number((e.group.position.z || 0).toFixed(2)),
      yaw: Number((e.group.rotation.y || 0).toFixed(3)),
    }));
  }

  function updateHudSceneStats() {
    const scoreBadge = document.getElementById('hud-safety-score');
    const el = document.getElementById('hud-scene-stats');
    const totalKB = placedEntities.reduce((s, e) => s + (e.info.totalBytes || 0), 0) / 1024;
    const totalSplats = placedEntities.reduce((s, e) => s + (e.info.splatCount || 0), 0);

    if (scoreBadge) {
      const sc = currentAudit?.safetyScore ?? 100;
      const bc = currentAudit?.barrierCount ?? 0;
      scoreBadge.textContent = sc >= 90
        ? `✅ ADA ${sc}/100 · SAFE`
        : (sc >= 60 ? `⚠️ ADA ${sc}/100 · ${bc} Issue${bc === 1 ? '' : 's'}` : `🚨 ADA ${sc}/100 · ${bc} Barrier${bc === 1 ? '' : 's'}`);
      scoreBadge.className = `safety-score-badge ${sc >= 90 ? 'is-safe' : (sc >= 60 ? 'is-warn' : 'is-hazard')}`;
    }
    if (el) {
      el.textContent = `${placedEntities.length} .py3s · ${totalKB.toFixed(1)} KB`;
      el.title = `SPZ v2 Analytic 3DGS · ${placedEntities.length} containers · ${totalKB.toFixed(1)} KB · ${totalSplats.toLocaleString()} splats`;
    }
  }

  function runLiveAudit(explicitAudit = null) {
    currentAudit = explicitAudit || global.Py3sWebMCP.auditAdaBarriers({ placements: getRoomStateSnapshot() });
    skyRoom.rebuildBarrierMarkers(currentAudit);
    updateHudSceneStats();
    return currentAudit;
  }

  async function spawnSingleEntity(placement, preloadedInfo = null) {
    const info = preloadedInfo || (await global.Py3sWebMCP.inspectPy3sBinary(placement.slug));
    const { unpacked } = info;
    const group = new THREE.Group();
    group.position.set(placement.x || 0, placement.y || 0, placement.z || 0);
    group.rotation.y = placement.yaw || 0;

    let splatBuffer = null;
    let structProfile = null;
    let analyticSurfaces = null;
    if (global.Py3sSpz && unpacked.spzData && unpacked.spzData.byteLength > 0) {
      const decoded = await global.Py3sSpz.decodeContainerToG3dBuffer(G3D, unpacked);
      splatBuffer = decoded.splatBuffer;
      structProfile = decoded.structProfile;
      analyticSurfaces = decoded.analyticSurfaces || null;
      info.splatEncoding = decoded.encoding;
    }

    let solidMesh = null;
    const edgeOverlayGroup = new THREE.Group();
    if (unpacked.colliderData && unpacked.colliderData.byteLength > 0) {
      const glbBuffer = unpacked.colliderData.buffer.slice(
        unpacked.colliderData.byteOffset, unpacked.colliderData.byteOffset + unpacked.colliderData.byteLength
      );
      solidMesh = await parseGlbBuffer(glbBuffer);
      solidMesh.traverse((child) => {
        if (!child.isMesh || !child.geometry) return;
        child.geometry.computeVertexNormals();
        ensurePlanarLayerUVs(child.geometry);
        child.castShadow = true; child.receiveShadow = true;
        if (child.material) {
          child.material = child.material.clone();
          child.userData.origMaterial = child.material;
        }
        const depthMesh = new THREE.Mesh(child.geometry, xrayDepthMat);
        depthMesh.renderOrder = 25;
        edgeOverlayGroup.add(depthMesh);
        const wire = new THREE.LineSegments(
          new THREE.EdgesGeometry(child.geometry, 28),
          new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.50, depthTest: true, depthWrite: false })
        );
        wire.renderOrder = 26;
        edgeOverlayGroup.add(wire);
      });
      group.add(solidMesh);
    }
    edgeOverlayGroup.visible = false;
    group.add(edgeOverlayGroup);

    const baseBounds = info.bounds || { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] };
    const bw = Math.max(0.35, (baseBounds.max[0] - baseBounds.min[0]) + 0.22);
    const bd = Math.max(0.35, (baseBounds.max[2] - baseBounds.min[2]) + 0.22);
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(bw * 1.06, bd * 1.06),
      new THREE.MeshBasicMaterial({ map: skyRoom.contactShadowTex, transparent: true, depthWrite: false })
    );
    shadowPlane.rotation.x = -Math.PI / 2; shadowPlane.position.y = 0.005;
    group.add(shadowPlane);

    const brimMesh = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-bw * 0.5, 0.02, -bd * 0.5), new THREE.Vector3(bw * 0.5, 0.02, -bd * 0.5),
        new THREE.Vector3(bw * 0.5, 0.02, bd * 0.5), new THREE.Vector3(-bw * 0.5, 0.02, bd * 0.5),
      ]),
      new THREE.LineBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.92 })
    );
    brimMesh.visible = false;
    group.add(brimMesh);

    const wireGroup = new THREE.Group();
    const subBoxes = info.subBoxes && info.subBoxes.length
      ? info.subBoxes
      : [{ min: baseBounds.min, max: baseBounds.max, walkable: false }];
    for (const sb of subBoxes) {
      const line = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(Math.max(0.04, sb.max[0] - sb.min[0]), Math.max(0.04, sb.max[1] - sb.min[1]), Math.max(0.04, sb.max[2] - sb.min[2]))),
        new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.72 })
      );
      line.position.set((sb.min[0] + sb.max[0]) * 0.5, (sb.min[1] + sb.max[1]) * 0.5, (sb.min[2] + sb.max[2]) * 0.5);
      wireGroup.add(line);
    }
    wireGroup.visible = false;
    group.add(wireGroup);

    if (info.emitsLight) {
      const light = new THREE.PointLight(0x38bdf8, 1.5, 6.0, 1.8);
      light.position.set(0, 1.68, 0);
      group.add(light);
      strobeLights.push(light);
    }

    const entity = {
      id: `${info.slug}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      placement, info, group, solidMesh, edgeOverlayGroup, wireGroup, brimMesh,
      splatBuffer, splatSceneIndex: -1, structProfile, analyticSurfaces,
      worldBoxes: computeWorldBoxes(subBoxes, baseBounds, placement.x || 0, placement.y || 0, placement.z || 0, placement.yaw || 0),
      highlightTimer: 0,
    };
    group.userData.entity = entity;
    placedObjectsGroup.add(group);
    placedEntities.push(entity);
    applyEntityVisualMode(entity);
    return entity;
  }

  async function removeEntity(entity) {
    if (!entity) return;
    placedObjectsGroup.remove(entity.group);
    placedEntities = placedEntities.filter((e) => e !== entity);
    strobeLights = strobeLights.filter((l) => l.parent !== entity.group);
    if (selectedEntity === entity) {
      selectedEntity = null;
      updateInspectorPanel(null);
    }
    await splatStage.rebuildDropInViewer(placedEntities);
    placedEntities.forEach(applyEntityVisualMode);
    runLiveAudit();
  }

  async function spawnPlacements(placements, { clearExisting = true, audit = null } = {}) {
    if (clearExisting) {
      while (placedObjectsGroup.children.length > 0) placedObjectsGroup.remove(placedObjectsGroup.children[0]);
      placedEntities = [];
      strobeLights = [];
      selectedEntity = null;
      updateInspectorPanel(null);
    }
    for (const p of placements) await spawnSingleEntity(p);
    await splatStage.rebuildDropInViewer(placedEntities);
    placedEntities.forEach(applyEntityVisualMode);
    return { count: placements.length, totalInScene: placedEntities.length, audit: runLiveAudit(audit) };
  }

  async function spawnCatalogItemInteractive(item) {
    let x = 0, z = 0;
    if (item.slug === '16_modular_threshold_ramp') {
      const thr = placedEntities.find((e) => e.info.slug === '01_raised_door_threshold');
      if (thr) { x = thr.group.position.x; z = thr.group.position.z + 0.77; }
    } else {
      const angle = placedEntities.length * 0.95;
      const radius = 1.8 + (placedEntities.length % 3) * 1.1;
      x = Math.max(-5.0, Math.min(5.0, Math.cos(angle) * radius));
      z = Math.max(-4.0, Math.min(3.0, Math.sin(angle) * radius * 0.75 - 0.5));
    }
    const entity = await spawnSingleEntity({
      slug: item.slug, name: item.name, nameTh: item.nameTh, icon: item.icon,
      x: Number(x.toFixed(2)), y: 0, z: Number(z.toFixed(2)), yaw: 0,
    });
    await splatStage.rebuildDropInViewer(placedEntities);
    selectedEntity = entity;
    placedEntities.forEach(applyEntityVisualMode);
    updateInspectorPanel(entity);
    return { entity, audit: runLiveAudit() };
  }

  function clearScene() {
    while (placedObjectsGroup.children.length > 0) placedObjectsGroup.remove(placedObjectsGroup.children[0]);
    placedEntities = [];
    strobeLights = [];
    selectedEntity = null;
    updateInspectorPanel(null);
    splatStage.rebuildDropInViewer(placedEntities);
    runLiveAudit();
  }

  function setPhysicsMode(mode) {
    physicsMode = mode === 'ghost' ? 'print3d' : mode;
    splatStage.setVisible(physicsMode !== 'print3d');
    placedEntities.forEach(applyEntityVisualMode);
    document.querySelectorAll('[data-physics-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.physicsMode === physicsMode);
    });
    if (physicsMode === 'print3d') showPrintModeBanner();
    else splatStage.triggerFrontSortNow();
    if (selectedEntity) updateInspectorPanel(selectedEntity);
  }

  function setAppMode(mode) {
    appMode = mode;
    controls.enabled = true;
    if (gumball) {
      gumball.setHidden(mode !== 'design');
      if (mode === 'design' && selectedEntity) gumball.attach(selectedEntity);
    }
    if (global.SafePathCharacter) global.SafePathCharacter.setPlayMode(mode === 'play', camera, controls);
  }

  function syncGumballModeButtons(mode) {
    document.querySelectorAll('[data-gumball-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.gumballMode === mode);
    });
  }

  function setGumballMode(mode) {
    if (mode !== 'move' && mode !== 'rotate') return;
    if (gumball) gumball.setMode(mode);
    syncGumballModeButtons(mode);
  }

  function getGumballMode() {
    return gumball ? gumball.getMode() : 'move';
  }

  function closeInspector() {
    const prev = selectedEntity;
    selectedEntity = null;
    if (prev) applyEntityVisualMode(prev);
    updateInspectorPanel(null);
  }

  function updateInspectorPanel(entity) {
    const panel = document.getElementById('py3s-inspector-pill');
    if (!panel) return;
    if (!entity) {
      if (gumball) gumball.attach(null);
      panel.classList.remove('is-open');
      return;
    }
    const { info } = entity;
    const { estGrams, estMinutes } = estimatePrintMetrics(info);
    const loadInfo = global.SafePathStress ? global.SafePathStress.computeWheelchairLoadSafety(entity.structProfile, 120) : null;
    const mfTag = info.hasPrint3mf ? ` · Embedded <code>.3MF</code>: <b style="color:#34d399;">${(info.print3mfBytes / 1024).toFixed(1)} KB</b>` : '';
    const loadTag = loadInfo ? `<br>🛡️ <b>120 kg Load Test:</b> ${loadInfo.peakMPa} MPa · SF <b>${loadInfo.safetyFactor}×</b> ${loadInfo.passAda ? '✅' : '⚠️'}` : '';
    const printMetaTag = (info.hasPrint3mf || info.printableGear) ? ` · 🖨️ <b>~${estGrams}g PLA · ${estMinutes}m</b>` : ' · 🛡️ <b>1:1 GLB Collider</b>';
    document.getElementById('insp-title').textContent = `${info.icon || '📦'} ${info.nameTh || info.name}`;
    document.getElementById('insp-meta').innerHTML =
      `<code>${info.slug}.py3s</code> · <b>${info.splatEncoding || 'spz-v2'}</b> · ` +
      `SPZ: <b>${(info.spzBytes / 1024).toFixed(1)} KB</b> · GLB: <b>${(info.colliderGlbBytes / 1024).toFixed(1)} KB</b>${mfTag}<br>` +
      `Dims: <b>${info.dimensions.map((d) => Number(d).toFixed(2)).join('×')}m</b>${printMetaTag} · CRC-32: <b>${info.crc32Hex} ✅</b>${loadTag}`;
    const dlBtn = document.getElementById('btn-insp-download');
    dlBtn.onclick = () => { const a = document.createElement('a'); a.href = info.py3sUrl; a.download = `${info.slug}.py3s`; a.click(); };
    const mfBtn = document.getElementById('btn-insp-3mf');
    if (mfBtn) { mfBtn.style.display = info.hasPrint3mf ? 'inline-block' : 'none'; mfBtn.onclick = () => exportEntity3mf(entity); }
    const delBtn = document.getElementById('btn-insp-delete');
    if (delBtn) delBtn.onclick = () => { removeEntity(entity); };
    syncGumballModeButtons(getGumballMode());
    if (gumball) {
      gumball.attach(entity);
      gumball.setHidden(appMode !== 'design');
    }
    panel.classList.add('is-open');
  }

  const gumball = global.SafePathGumball
    ? global.SafePathGumball.createGumball(THREE, {
        camera,
        controls,
        renderer,
        onTransformPose: (entity, x, z, yaw, showRing) => dragCtrl.updateEntityPoseLive(entity, x, z, yaw, showRing),
        onDragEnd: () => splatStage.triggerFrontSortNow(),
        onModeChange: (mode) => syncGumballModeButtons(mode),
      })
    : null;

  document.querySelectorAll('[data-gumball-mode]').forEach((btn) => {
    btn.addEventListener('click', () => setGumballMode(btn.dataset.gumballMode));
  });

  const dragCtrl = global.SafePathDragController.createDragController(THREE, {
    scene, camera, controls, renderer, placedObjectsGroup, computeWorldBoxes, splatStage,
    spawnSingleEntity, removeEntity, applyEntityVisualMode, updateInspectorPanel, runLiveAudit,
    getPlacedEntities: () => placedEntities,
    getSelectedEntity: () => selectedEntity,
    setSelectedEntity: (e) => { selectedEntity = e; },
    getAppMode: () => appMode,
    getCurrentAudit: () => currentAudit,
    gumball,
    onDeselect: closeInspector,
  });

  function exportAuditReport() {
    const html = global.Py3sWebMCP.generateAuditReportHtml(currentAudit, placedEntities);
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'SafePath3D_Home_Safety_Report.html'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function highlightCollision(entity) {
    if (!entity) return;
    entity.highlightTimer = 0.34;
    applyEntityVisualMode(entity);
  }

  function syncViewportSize() {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    splatStage.syncPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  }
  window.addEventListener('resize', syncViewportSize);
  if (typeof global.ResizeObserver === 'function' && container) {
    new global.ResizeObserver(() => syncViewportSize()).observe(container);
  }

  let prevTime = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - prevTime) / 1000);
    prevTime = now;
    skyRoom.updateEnvironment(now, dt, camera, strobeLights);
    for (const entity of placedEntities) {
      if (entity.highlightTimer > 0) {
        entity.highlightTimer = Math.max(0, entity.highlightTimer - dt);
        if (entity.highlightTimer === 0) applyEntityVisualMode(entity);
      }
    }
    if (global.SafePathCharacter) {
      global.SafePathCharacter.update(dt, placedEntities, physicsMode, camera, controls);
    }
    controls.update();
    splatStage.triggerFrontSortIfReady(now);
    if (typeof renderer.clear === 'function') renderer.clear();
    renderer.render(scene, camera);
    if (gumball) {
      gumball.updateScale(camera);
      if (gumball.isVisible()) {
        if (typeof renderer.clearDepth === 'function') renderer.clearDepth();
        renderer.render(gumball.overlayScene, camera);
      }
    }
  }
  requestAnimationFrame(animate);

  global.SafePathScene3D = {
    scene, camera, controls,
    spawnPlacements, spawnCatalogItemInteractive,
    beginCatalogLiveDrag: dragCtrl.beginCatalogLiveDrag,
    updateCatalogLiveDrag: dragCtrl.updateCatalogLiveDrag,
    endCatalogLiveDrag: dragCtrl.endCatalogLiveDrag,
    rotateSelectedEntity: (deltaRad = Math.PI / 4) => dragCtrl.rotateEntityLive(selectedEntity, deltaRad),
    deleteSelectedEntity: () => removeEntity(selectedEntity),
    setGumballMode,
    getGumballMode,
    clearScene, setPhysicsMode, setAppMode,
    applySkyPreset: skyRoom.applySkyPreset,
    cycleSkyPreset: skyRoom.cycleSkyPreset,
    exportAuditReport, resizeViewport: syncViewportSize, runLiveAudit,
    getRoomStateSnapshot,
    getCurrentAudit: () => currentAudit,
    getPhysicsMode: () => physicsMode,
    getAppMode: () => appMode,
    getPlacedEntities: () => placedEntities,
    highlightCollision,
    closeInspector,
  };
})(window);
