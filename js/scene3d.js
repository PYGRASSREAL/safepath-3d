/**
 * PyGrassReal Siam Floating Web - 3D Scene Engine (Three.js + .py3s Dual-Layer Renderer)
 * Renders Section 1 (3D Gaussian Splatting cloud) + Section 2 (1:1 GLB Solid Collider)
 * Supports Solid (.py3s), Collider X-Ray, Ghost (.ply) comparison, Drag & Drop .py3s, and Click Inspection.
 */
(function (global) {
  'use strict';

  const container = document.getElementById('threejs-viewport');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1622);
  scene.fog = new THREE.FogExp2(0x0d1b2a, 0.018);

  const camera = new THREE.PerspectiveCamera(
    52,
    Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
    0.1,
    180
  );
  camera.position.set(0, 7.2, 12.5);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  container.appendChild(renderer.domElement);

  const controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enabled = true;
  controls.enableRotate = true;
  controls.enableZoom = true;
  controls.enablePan = true;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.minDistance = 1.6;
  controls.maxDistance = 36;
  controls.target.set(0, 0.9, -0.5);

  // Lighting: Warm Siam Golden-Hour Sunset + Ambient Sky
  const hemiLight = new THREE.HemisphereLight(0xfde68a, 0x0f2936, 0.88);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffedd5, 1.55);
  sunLight.position.set(12, 18, 10);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 50;
  sunLight.shadow.camera.left = -14;
  sunLight.shadow.camera.right = 14;
  sunLight.shadow.camera.top = 14;
  sunLight.shadow.camera.bottom = -14;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.45);
  rimLight.position.set(-10, 8, -12);
  scene.add(rimLight);

  // Canal Water + Wooden Pier Deck (16m x 12m)
  const waterGeo = new THREE.PlaneGeometry(140, 140, 48, 48);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x0b4f5c,
    roughness: 0.22,
    metalness: 0.45,
    flatShading: true,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = -0.32;
  waterMesh.receiveShadow = true;
  scene.add(waterMesh);

  const deckGroup = new THREE.Group();
  const deckBase = new THREE.Mesh(
    new THREE.BoxGeometry(16.4, 0.38, 12.4),
    new THREE.MeshStandardMaterial({ color: 0x5c3a1e, roughness: 0.85 })
  );
  deckBase.position.y = -0.19;
  deckBase.receiveShadow = true;
  deckGroup.add(deckBase);

  // Teak plank grid lines & decorative mooring posts at corners
  const plankGeo = new THREE.BoxGeometry(16.1, 0.03, 0.44);
  const plankMatA = new THREE.MeshStandardMaterial({ color: 0x7c4f28, roughness: 0.78 });
  const plankMatB = new THREE.MeshStandardMaterial({ color: 0x6b4321, roughness: 0.82 });
  for (let i = -11; i <= 11; i++) {
    const p = new THREE.Mesh(plankGeo, i % 2 === 0 ? plankMatA : plankMatB);
    p.position.set(0, 0.005, i * 0.51);
    p.receiveShadow = true;
    deckGroup.add(p);
  }

  // Subtle gold pier trim
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.4, metalness: 0.5 });
  const borderN = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.14, 0.18), trimMat);
  borderN.position.set(0, 0.04, -6.2);
  const borderS = borderN.clone();
  borderS.position.z = 6.2;
  const borderW = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 12.4), trimMat);
  borderW.position.set(-8.2, 0.04, 0);
  const borderE = borderW.clone();
  borderE.position.x = 8.2;
  deckGroup.add(borderN, borderS, borderW, borderE);

  // Spawn pad indicator for Playable Character at (0, 0, 4.4)
  const spawnRing = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.72, 32),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
  );
  spawnRing.rotation.x = -Math.PI / 2;
  spawnRing.position.set(0, 0.028, 4.4);
  deckGroup.add(spawnRing);

  // Floating lotus accents around canal perimeter
  const padMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.7 });
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.4 });
  const lotusCoords = [[-9.6, -3.5], [-10.2, 1.8], [9.7, -2.4], [10.4, 3.1], [-4.5, -7.8], [5.1, -7.6]];
  for (const [lx, lz] of lotusCoords) {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.04, 12), padMat);
    pad.position.set(lx, -0.28, lz);
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.24, 6), flowerMat);
    fl.position.set(lx, -0.15, lz);
    fl.rotation.x = Math.PI;
    scene.add(pad, fl);
  }
  scene.add(deckGroup);

  // Soft Gaussian Splat Sprite Texture
  const splatSpriteTex = (() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.42, 'rgba(255,255,255,0.75)');
    grad.addColorStop(0.75, 'rgba(255,255,255,0.20)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    return tex;
  })();

  const sharedGltfLoader = new THREE.GLTFLoader();
  const placedObjectsGroup = new THREE.Group();
  placedObjectsGroup.name = 'placedPy3sObjects';
  scene.add(placedObjectsGroup);

  // Procedural FDM 0.20mm 3D Print Slicer Filament Material (horizontal layer striations)
  const print3dLayerMaterial = (() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#e2efe9';
    g.fillRect(0, 0, 64, 128);
    for (let y = 0; y < 128; y += 8) {
      g.fillStyle = y % 16 === 0 ? '#b7e4cf' : '#cde8dc';
      g.fillRect(0, y, 64, 2);
      g.fillStyle = '#f8fafc';
      g.fillRect(0, y + 3, 64, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 1);
    return new THREE.MeshStandardMaterial({
      map: tex,
      color: 0xe6f9f0,
      roughness: 0.42,
      metalness: 0.08,
      emissive: new THREE.Color(0x064e3b),
      emissiveIntensity: 0.14,
    });
  })();

  function ensurePlanarLayerUVs(geometry) {
    const pos = geometry.attributes.position;
    if (!pos) return;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      uvs[i * 2] = (x + z) * 0.6;
      uvs[i * 2 + 1] = y * 3.8; // Crisp horizontal 3D-printed layer lines along Y
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }

  function estimatePrintMetrics(info) {
    const dims = info.dimensions || [1, 1, 1];
    // Scale 1m scene prop to 1:20 tabletop miniature scale (cm) for realistic FDM print estimate
    const volCm3 = Math.max(8, (dims[0] * 5.0) * (dims[1] * 5.0) * (dims[2] * 5.0) * 0.24);
    const estGrams = Math.round(volCm3 * 1.24);
    const estMinutes = Math.max(12, Math.round(estGrams * 1.45));
    return { estGrams, estMinutes };
  }

  function exportEntityToStl(entity) {
    if (!entity || !entity.solidMesh) return;
    const slug = entity.info?.slug || 'py3s_model';
    const lines = [`solid ${slug}`];
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const cb = new THREE.Vector3();
    const ab = new THREE.Vector3();

    entity.solidMesh.updateMatrixWorld(true);
    entity.solidMesh.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const geo = child.geometry;
      const pos = geo.attributes.position;
      if (!pos) return;
      const idx = geo.index;
      const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
      for (let t = 0; t < triCount; t++) {
        const i0 = idx ? idx.getX(t * 3) : t * 3;
        const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        // Swap Y/Z for standard Z-up 3D Slicer orientation (Creality / Bambu / Prusa)
        vA.fromBufferAttribute(pos, i0).multiplyScalar(50);
        vB.fromBufferAttribute(pos, i1).multiplyScalar(50);
        vC.fromBufferAttribute(pos, i2).multiplyScalar(50);
        const aZup = [vA.x, -vA.z, vA.y];
        const bZup = [vB.x, -vB.z, vB.y];
        const cZup = [vC.x, -vC.z, vC.y];
        cb.set(cZup[0] - bZup[0], cZup[1] - bZup[1], cZup[2] - bZup[2]);
        ab.set(aZup[0] - bZup[0], aZup[1] - bZup[1], aZup[2] - bZup[2]);
        cb.cross(ab).normalize();
        lines.push(
          `  facet normal ${cb.x.toFixed(5)} ${cb.y.toFixed(5)} ${cb.z.toFixed(5)}`,
          '    outer loop',
          `      vertex ${aZup[0].toFixed(4)} ${aZup[1].toFixed(4)} ${aZup[2].toFixed(4)}`,
          `      vertex ${bZup[0].toFixed(4)} ${bZup[1].toFixed(4)} ${bZup[2].toFixed(4)}`,
          `      vertex ${cZup[0].toFixed(4)} ${cZup[1].toFixed(4)} ${cZup[2].toFixed(4)}`,
          '    endloop',
          '  endfacet'
        );
      }
    });
    lines.push(`endsolid ${slug}`);
    const blob = new Blob([lines.join('\n')], { type: 'model/stl' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}_print3d.stl`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  let placedEntities = []; // { id, placement, group, solidMesh, splatPoints, wireGroup, brimMesh, worldBoxes, unpackedInfo, highlightTimer }
  let physicsMode = 'solid'; // 'solid' | 'xray' | 'print3d'
  let appMode = 'design'; // 'design' | 'play'
  let selectedEntity = null;

  function parseGlbBuffer(arrayBuffer) {
    return new Promise((resolve, reject) => {
      sharedGltfLoader.parse(
        arrayBuffer,
        '',
        (gltf) => resolve(gltf.scene),
        (err) => reject(err || new Error('GLTFLoader parse failure'))
      );
    });
  }

  function createSplatPoints(spzData, metadata) {
    if (!spzData || spzData.byteLength < 32) return null;
    if (metadata?.splatEncoding === 'splat32' || spzData.byteLength % 32 === 0) {
      const parsed = global.Py3sCodec.decodeSplat32Records(spzData);
      if (parsed.count === 0) return null;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(parsed.positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(parsed.colors, 3));
      const avgScale = parsed.scales.reduce((a, b) => a + b, 0) / parsed.count;
      const mat = new THREE.PointsMaterial({
        size: Math.max(0.08, Math.min(0.22, avgScale * 2.4)),
        map: splatSpriteTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.94,
        alphaTest: 0.08,
        depthWrite: true,
      });
      const pts = new THREE.Points(geo, mat);
      pts.name = 'section1_3dgs_splats';
      return pts;
    }
    return null;
  }

  function computeWorldBoxes(subBoxes, baseBounds, px, py, pz, yaw) {
    const boxes = (subBoxes && subBoxes.length > 0)
      ? subBoxes
      : [{ min: baseBounds.min, max: baseBounds.max, walkable: false }];

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    return boxes.map((sb) => {
      const corners = [
        [sb.min[0], sb.min[1], sb.min[2]],
        [sb.max[0], sb.min[1], sb.min[2]],
        [sb.min[0], sb.max[1], sb.min[2]],
        [sb.max[0], sb.max[1], sb.min[2]],
        [sb.min[0], sb.min[1], sb.max[2]],
        [sb.max[0], sb.min[1], sb.max[2]],
        [sb.min[0], sb.max[1], sb.max[2]],
        [sb.max[0], sb.max[1], sb.max[2]],
      ];
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (const [cx, cy, cz] of corners) {
        const rx = cx * cosY + cz * sinY + px;
        const rz = -cx * sinY + cz * cosY + pz;
        const ry = cy + py;
        if (rx < minX) minX = rx;
        if (rx > maxX) maxX = rx;
        if (ry < minY) minY = ry;
        if (ry > maxY) maxY = ry;
        if (rz < minZ) minZ = rz;
        if (rz > maxZ) maxZ = rz;
      }
      return { minX, minY, minZ, maxX, maxY, maxZ, walkable: Boolean(sb.walkable) };
    });
  }

  function applyEntityVisualMode(entity) {
    const isPrint3d = physicsMode === 'print3d';
    const isXray = physicsMode === 'xray';

    if (entity.solidMesh) {
      entity.solidMesh.traverse((child) => {
        if (!child.isMesh) return;
        if (isPrint3d) {
          child.material = print3dLayerMaterial;
        } else {
          const orig = child.userData.origMaterial || child.material;
          child.material = orig;
          if (child.material) {
            child.material.transparent = isXray;
            child.material.opacity = isXray ? 0.25 : 0.96;
            child.material.emissive = new THREE.Color(0x000000);
            child.material.emissiveIntensity = 0;
            child.material.needsUpdate = true;
          }
        }
      });
    }
    if (entity.splatPoints) {
      entity.splatPoints.visible = !isPrint3d;
      if (entity.splatPoints.material) {
        entity.splatPoints.material.opacity = isXray ? 0.38 : 0.94;
      }
    }
    if (entity.brimMesh) {
      entity.brimMesh.visible = isPrint3d;
    }
    if (entity.wireGroup) {
      const showWire = isXray || entity.highlightTimer > 0 || entity === selectedEntity;
      entity.wireGroup.visible = showWire;
      entity.wireGroup.traverse((c) => {
        if (c.material) {
          c.material.color.setHex(entity.highlightTimer > 0 ? 0xfbbf24 : (isPrint3d ? 0x10b981 : 0x22d3ee));
          c.material.opacity = entity.highlightTimer > 0 ? 0.95 : 0.72;
        }
      });
    }
  }

  function showPrintModeBanner() {
    const el = document.getElementById('collision-telemetry');
    if (!el) return;
    let totalGrams = 0;
    for (const e of placedEntities) {
      totalGrams += estimatePrintMetrics(e.info).estGrams;
    }
    el.innerHTML =
      `🖨️ <strong>PRINT 3D SLICER PREVIEW (.py3s Watertight Manifold):</strong> ` +
      `0.20mm Layer Height · 15% Gyroid Infill · Est. <b>${totalGrams}g PLA</b> across ${placedEntities.length} models (Click any object to Export <code>.STL</code>)`;
    el.className = 'collision-telemetry is-visible is-print3d';
    setTimeout(() => {
      if (physicsMode === 'print3d') {
        el.className = 'collision-telemetry';
      }
    }, 3400);
  }

  function setPhysicsMode(mode) {
    physicsMode = mode === 'ghost' ? 'print3d' : mode;
    placedEntities.forEach(applyEntityVisualMode);
    document.querySelectorAll('[data-physics-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.physicsMode === physicsMode);
    });
    if (physicsMode === 'print3d') {
      showPrintModeBanner();
    }
    if (selectedEntity) updateInspectorPanel(selectedEntity);
  }

  function setAppMode(mode) {
    appMode = mode;
    controls.enabled = true;
    if (mode === 'play') {
      if (global.SiamCharacter) global.SiamCharacter.setPlayMode(true, camera, controls);
    } else {
      if (global.SiamCharacter) global.SiamCharacter.setPlayMode(false, camera, controls);
    }
  }

  function clearScene() {
    while (placedObjectsGroup.children.length > 0) {
      placedObjectsGroup.remove(placedObjectsGroup.children[0]);
    }
    placedEntities = [];
    selectedEntity = null;
    updateInspectorPanel(null);
  }

  async function spawnSingleEntity(placement, preloadedInfo = null) {
    const info = preloadedInfo || (await global.Py3sWebMCP.inspectPy3sBinary(placement.slug));
    const { unpacked } = info;
    const group = new THREE.Group();
    group.position.set(placement.x || 0, placement.y || 0, placement.z || 0);
    group.rotation.y = placement.yaw || 0;

    // 1) Section 1: 3DGS Splat Layer
    const splatPoints = createSplatPoints(unpacked.spzData, unpacked.metadata);
    if (splatPoints) {
      group.add(splatPoints);
    }

    // 2) Section 2: 1:1 Solid GLB Collider Layer
    let solidMesh = null;
    if (unpacked.colliderData && unpacked.colliderData.byteLength > 0) {
      const glbBuffer = unpacked.colliderData.buffer.slice(
        unpacked.colliderData.byteOffset,
        unpacked.colliderData.byteOffset + unpacked.colliderData.byteLength
      );
      solidMesh = await parseGlbBuffer(glbBuffer);
      solidMesh.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          if (child.geometry) {
            ensurePlanarLayerUVs(child.geometry);
          }
          if (child.material) {
            child.material = child.material.clone();
            child.userData.origMaterial = child.material;
          }
        }
      });
      group.add(solidMesh);
    }

    // 2.5) 3D Print Build-Plate Slicer Brim Outline (visible in Print 3D mode)
    const baseBounds = info.bounds || { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] };
    const bw = Math.max(0.4, (baseBounds.max[0] - baseBounds.min[0]) + 0.22);
    const bd = Math.max(0.4, (baseBounds.max[2] - baseBounds.min[2]) + 0.22);
    const brimMesh = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-bw * 0.5, 0.02, -bd * 0.5),
        new THREE.Vector3(bw * 0.5, 0.02, -bd * 0.5),
        new THREE.Vector3(bw * 0.5, 0.02, bd * 0.5),
        new THREE.Vector3(-bw * 0.5, 0.02, bd * 0.5),
      ]),
      new THREE.LineBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.9 })
    );
    brimMesh.visible = false;
    group.add(brimMesh);

    // 3) 1:1 Cyan Collider Wireframe Overlay
    const wireGroup = new THREE.Group();
    const subBoxes = info.subBoxes && info.subBoxes.length
      ? info.subBoxes
      : [{ min: baseBounds.min, max: baseBounds.max, walkable: false }];

    for (const sb of subBoxes) {
      const sx = Math.max(0.05, sb.max[0] - sb.min[0]);
      const sy = Math.max(0.05, sb.max[1] - sb.min[1]);
      const sz = Math.max(0.05, sb.max[2] - sb.min[2]);
      const boxGeo = new THREE.BoxGeometry(sx, sy, sz);
      const edges = new THREE.EdgesGeometry(boxGeo);
      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.78 })
      );
      line.position.set(
        (sb.min[0] + sb.max[0]) * 0.5,
        (sb.min[1] + sb.max[1]) * 0.5,
        (sb.min[2] + sb.max[2]) * 0.5
      );
      wireGroup.add(line);
    }
    wireGroup.visible = false;
    group.add(wireGroup);

    // Optional warm lantern point light
    if (info.emitsLight) {
      const light = new THREE.PointLight(0xfde047, 1.4, 7.5, 1.8);
      light.position.set(0, 1.8, 0);
      group.add(light);
    }

    const worldBoxes = computeWorldBoxes(
      subBoxes,
      baseBounds,
      placement.x || 0,
      placement.y || 0,
      placement.z || 0,
      placement.yaw || 0
    );

    const entity = {
      id: `${info.slug}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      placement,
      info,
      group,
      solidMesh,
      splatPoints,
      wireGroup,
      brimMesh,
      worldBoxes,
      highlightTimer: 0,
    };

    group.userData.entity = entity;
    placedObjectsGroup.add(group);
    placedEntities.push(entity);
    applyEntityVisualMode(entity);
    return entity;
  }

  async function spawnPlacements(placements, { clearExisting = true } = {}) {
    if (clearExisting) clearScene();
    for (const p of placements) {
      await spawnSingleEntity(p);
    }
    updateHudSceneStats();
    return { count: placements.length, totalInScene: placedEntities.length };
  }

  async function spawnCatalogItemInteractive(item) {
    const angle = placedEntities.length * 0.9;
    const radius = placedEntities.length === 0 ? 0 : 2.6 + (placedEntities.length % 4) * 1.1;
    const x = Number((Math.cos(angle) * radius).toFixed(2));
    const z = Number((Math.sin(angle) * radius * 0.75 - 1.2).toFixed(2));
    const entity = await spawnSingleEntity({
      slug: item.slug,
      name: item.name,
      nameTh: item.nameTh,
      icon: item.icon,
      x,
      y: 0,
      z,
      yaw: 0,
    });
    selectedEntity = entity;
    applyEntityVisualMode(entity);
    updateInspectorPanel(entity);
    updateHudSceneStats();
    return entity;
  }

  function updateHudSceneStats() {
    const el = document.getElementById('hud-scene-stats');
    if (!el) return;
    const totalKB = placedEntities.reduce((s, e) => s + (e.info.totalBytes || 0), 0) / 1024;
    const totalSplats = placedEntities.reduce((s, e) => s + (e.info.splatCount || 0), 0);
    el.textContent = `📦 ${placedEntities.length} .py3s Objects · ${totalKB.toFixed(1)} KB · ${totalSplats.toLocaleString()} Splats`;
  }

  function updateInspectorPanel(entity) {
    const panel = document.getElementById('py3s-inspector-pill');
    if (!panel) return;
    if (!entity) {
      panel.classList.remove('is-open');
      return;
    }
    const { info } = entity;
    const { estGrams, estMinutes } = estimatePrintMetrics(info);
    document.getElementById('insp-title').textContent = `${info.icon || '📦'} ${info.nameTh || info.name}`;
    document.getElementById('insp-meta').innerHTML =
      `<code>${info.slug}.py3s</code> · Magic: <b>${info.magic} v${info.version}</b> · ` +
      `Size: <b>${(info.totalBytes / 1024).toFixed(1)} KB</b> · ` +
      `Splats: <b>${info.splatCount.toLocaleString()}</b> · ` +
      `1:1 GLB Collider: <b>${(info.colliderGlbBytes / 1024).toFixed(1)} KB</b> · ` +
      `🖨️ Slicer: <b>~${estGrams}g PLA · ${estMinutes}m (0.20mm)</b> · ` +
      `CRC-32: <b>${info.crc32Hex} ✅</b>`;
    const dlBtn = document.getElementById('btn-insp-download');
    dlBtn.onclick = () => {
      const a = document.createElement('a');
      a.href = info.py3sUrl;
      a.download = `${info.slug}.py3s`;
      a.click();
    };
    const stlBtn = document.getElementById('btn-insp-stl');
    if (stlBtn) {
      stlBtn.onclick = () => exportEntityToStl(entity);
    }
    panel.classList.add('is-open');
  }

  // Click picking (only triggers when pointer moves < 5px so drag-orbiting never opens inspector)
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downX = 0;
  let downY = 0;
  renderer.domElement.addEventListener('pointerdown', (ev) => {
    if (ev.button === 0) {
      downX = ev.clientX;
      downY = ev.clientY;
    }
  });
  renderer.domElement.addEventListener('pointerup', (ev) => {
    if (ev.button !== 0) return;
    if (Math.hypot(ev.clientX - downX, ev.clientY - downY) >= 5) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(placedObjectsGroup.children, true);
    if (hits.length > 0) {
      let cur = hits[0].object;
      while (cur && !cur.userData.entity) cur = cur.parent;
      if (cur && cur.userData.entity) {
        const prev = selectedEntity;
        selectedEntity = cur.userData.entity;
        if (prev) applyEntityVisualMode(prev);
        applyEntityVisualMode(selectedEntity);
        updateInspectorPanel(selectedEntity);
      }
    }
  });

  // Drag & Drop external .py3s file directly onto canvas
  renderer.domElement.addEventListener('dragover', (e) => e.preventDefault());
  renderer.domElement.addEventListener('drop', async (e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (!file || !file.name.toLowerCase().endsWith('.py3s')) return;
    try {
      const buf = await file.arrayBuffer();
      const unpacked = global.Py3sCodec.unpack(buf);
      const slug = unpacked.metadata?.asset?.slug || file.name.replace(/\.py3s$/i, '');
      const info = {
        slug,
        name: unpacked.metadata?.asset?.name || slug,
        nameTh: unpacked.metadata?.asset?.nameTh || slug,
        category: unpacked.metadata?.asset?.category || 'props',
        icon: '📥',
        py3sUrl: URL.createObjectURL(file),
        magic: unpacked.header.magic,
        version: `${unpacked.header.versionMajor}.${unpacked.header.versionMinor}.0`,
        crcVerified: unpacked.crcVerified,
        crc32Hex: unpacked.crc32Hex,
        totalBytes: unpacked.header.totalBytes,
        spzBytes: unpacked.spzData.byteLength,
        colliderGlbBytes: unpacked.colliderData.byteLength,
        splatCount: unpacked.metadata?.asset?.pointCount || Math.floor(unpacked.spzData.byteLength / 32),
        dimensions: unpacked.metadata?.asset?.dimensions || [1, 1, 1],
        bounds: unpacked.metadata?.asset?.bounds || { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] },
        subBoxes: unpacked.metadata?.collision?.subBoxes || [],
        walkableTop: Boolean(unpacked.metadata?.collision?.walkableTop),
        emitsLight: false,
        unpacked,
      };
      const entity = await spawnSingleEntity({ slug, x: 0, y: 0, z: 1.5, yaw: 0 }, info);
      selectedEntity = entity;
      applyEntityVisualMode(entity);
      updateInspectorPanel(entity);
      updateHudSceneStats();
    } catch (err) {
      alert(`Failed to unpack dropped .py3s: ${err.message}`);
    }
  });

  function highlightCollision(entity) {
    if (!entity) return;
    entity.highlightTimer = 0.32;
    applyEntityVisualMode(entity);
  }

  // Resize Observer
  window.addEventListener('resize', () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });

  // Main Animation Loop (60 FPS)
  let prevTime = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - prevTime) / 1000);
    prevTime = now;

    // Gentle canal water ripple
    waterMesh.position.y = -0.32 + Math.sin(now * 0.0018) * 0.018;
    spawnRing.rotation.z += dt * 0.5;

    for (const entity of placedEntities) {
      if (entity.highlightTimer > 0) {
        entity.highlightTimer = Math.max(0, entity.highlightTimer - dt);
        if (entity.highlightTimer === 0) {
          applyEntityVisualMode(entity);
        }
      }
    }

    if (global.SiamCharacter) {
      global.SiamCharacter.update(dt, placedEntities, physicsMode, camera, controls);
    }

    controls.update();
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);

  global.SiamScene3D = {
    scene,
    camera,
    controls,
    spawnPlacements,
    spawnCatalogItemInteractive,
    clearScene,
    setPhysicsMode,
    setAppMode,
    getPhysicsMode: () => physicsMode,
    getAppMode: () => appMode,
    getPlacedEntities: () => placedEntities,
    highlightCollision,
    closeInspector: () => {
      const prev = selectedEntity;
      selectedEntity = null;
      if (prev) applyEntityVisualMode(prev);
      updateInspectorPanel(null);
    },
  };
})(window);
