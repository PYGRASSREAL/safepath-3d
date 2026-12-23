/**
 * SafePath 3D - 3D Home Safety Room & Dual-Layer .py3s Renderer (Three.js)
 * Features:
 *   - 12m x 10m warm oak interior floor + 1.0m ADA metric grid + cutaway N/W walls
 *   - Section 1 (3DGS Splat cloud) + Section 2 (1:1 GLB Solid Collider)
 *   - 3 Layer Modes: Solid (.py3s) / Collider X-Ray / Print 3D (0.20mm FDM + .STL Export)
 *   - Live pulsing red ADA barrier floor markers (updated automatically on audit)
 *   - Full 360° Orbit Rotate + Scroll Zoom + Pan, Drag & Drop .py3s, Click Inspection
 */
(function (global) {
  'use strict';

  const container = document.getElementById('threejs-viewport');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c1420);
  scene.fog = new THREE.FogExp2(0x0e1726, 0.015);

  const camera = new THREE.PerspectiveCamera(
    50,
    Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
    0.1,
    140
  );
  camera.position.set(0.4, 7.6, 11.4);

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
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minDistance = 1.6;
  controls.maxDistance = 32;
  controls.target.set(0, 0.7, -0.4);

  // Soft daylight architectural lighting
  const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x334155, 0.92);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff7ed, 1.38);
  sunLight.position.set(10, 16, 11);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 42;
  sunLight.shadow.camera.left = -10;
  sunLight.shadow.camera.right = 10;
  sunLight.shadow.camera.top = 10;
  sunLight.shadow.camera.bottom = -10;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(0x7dd3fc, 0.42);
  fillLight.position.set(-9, 8, -8);
  scene.add(fillLight);

  // 12m x 10m Warm Oak Hardwood Floor + Subtle 1.0m ADA Metric Grid
  const roomGroup = new THREE.Group();
  const oakTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d');
    const tones = ['#c89b6e', '#be8f60', '#b88859', '#cfa476', '#c29364'];
    const rowH = 32;
    for (let y = 0; y < 256; y += rowH) {
      g.fillStyle = tones[(y / rowH) % tones.length];
      g.fillRect(0, y, 256, rowH);
      g.fillStyle = 'rgba(72, 46, 22, 0.24)';
      g.fillRect(0, y, 256, 2);
      const seamX = ((y / rowH) * 97) % 256;
      g.fillRect(seamX, y, 2, rowH);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 3);
    return tex;
  })();

  const floorSlab = new THREE.Mesh(
    new THREE.BoxGeometry(12.2, 0.28, 10.2),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 })
  );
  floorSlab.position.y = -0.15;
  floorSlab.receiveShadow = true;
  roomGroup.add(floorSlab);

  const floorSurface = new THREE.Mesh(
    new THREE.PlaneGeometry(12.0, 10.0),
    new THREE.MeshStandardMaterial({ map: oakTex, roughness: 0.68, metalness: 0.04 })
  );
  floorSurface.rotation.x = -Math.PI / 2;
  floorSurface.position.y = 0.002;
  floorSurface.receiveShadow = true;
  roomGroup.add(floorSurface);

  // Subtle 1.0m metric grid for ADA aisle judgment
  const grid = new THREE.GridHelper(12, 12, 0x0d9488, 0x1e293b);
  grid.position.y = 0.008;
  grid.scale.set(1.0, 1.0, 10 / 12);
  grid.material.transparent = true;
  grid.material.opacity = 0.28;
  roomGroup.add(grid);

  // Perimeter trim rails (clean architectural cutaway)
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.45, metalness: 0.2 });
  const borderN = new THREE.Mesh(new THREE.BoxGeometry(12.24, 0.09, 0.14), trimMat);
  borderN.position.set(0, 0.04, -5.05);
  const borderS = borderN.clone();
  borderS.position.z = 5.05;
  const borderW = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 10.24), trimMat);
  borderW.position.set(-6.05, 0.04, 0);
  const borderE = borderW.clone();
  borderE.position.x = 6.05;
  roomGroup.add(borderN, borderS, borderW, borderE);

  // Cutaway North & West Walls (translucent from outside or low-profile interior backdrop so camera orbits freely!)
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xe7e5df,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  const northWall = new THREE.Mesh(new THREE.BoxGeometry(12.2, 2.2, 0.16), wallMat);
  northWall.position.set(0, 1.1, -5.08);
  northWall.receiveShadow = true;
  const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.2, 10.2), wallMat);
  westWall.position.set(-6.08, 1.1, 0);
  westWall.receiveShadow = true;
  // Baseboard accents
  const baseboardMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 });
  const bbN = new THREE.Mesh(new THREE.BoxGeometry(12.16, 0.16, 0.20), baseboardMat);
  bbN.position.set(0, 0.08, -5.04);
  const bbW = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.16, 10.16), baseboardMat);
  bbW.position.set(-6.04, 0.08, 0);
  roomGroup.add(northWall, westWall, bbN, bbW);

  // Subtle wheelchair spawn pad indicator at (0, 0, 3.8)
  const spawnRing = new THREE.Mesh(
    new THREE.RingGeometry(0.46, 0.62, 32),
    new THREE.MeshBasicMaterial({ color: 0x14b8a6, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
  );
  spawnRing.rotation.x = -Math.PI / 2;
  spawnRing.position.set(0, 0.018, 3.8);
  roomGroup.add(spawnRing);

  scene.add(roomGroup);

  // Live pulsing red ADA Barrier markers group
  const barrierMarkersGroup = new THREE.Group();
  barrierMarkersGroup.name = 'adaBarrierMarkers';
  scene.add(barrierMarkersGroup);
  let barrierMarkerMeshes = [];

  function rebuildBarrierMarkers(audit) {
    while (barrierMarkersGroup.children.length > 0) {
      const child = barrierMarkersGroup.children[0];
      barrierMarkersGroup.remove(child);
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    }
    barrierMarkerMeshes = [];

    const barriers = audit?.barriers || [];
    for (const b of barriers) {
      const rad = Math.max(0.45, Math.min(1.1, b.radius || 0.72));
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(rad, 32),
        new THREE.MeshBasicMaterial({
          color: 0xef4444,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(b.x || 0, 0.026, b.z || 0);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(rad * 0.84, rad, 32),
        new THREE.MeshBasicMaterial({
          color: 0xf87171,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(b.x || 0, 0.032, b.z || 0);

      // Vertical floating warning diamond beacon above hazard
      const diamond = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.14, 0),
        new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.92 })
      );
      diamond.position.set(b.x || 0, 0.95, b.z || 0);

      barrierMarkersGroup.add(disc, ring, diamond);
      barrierMarkerMeshes.push({ disc, ring, diamond, baseRad: rad });
    }
  }

  // Soft Gaussian Splat Sprite Texture
  const splatSpriteTex = (() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.72)');
    grad.addColorStop(0.76, 'rgba(255,255,255,0.18)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();

  const sharedGltfLoader = new THREE.GLTFLoader();
  const placedObjectsGroup = new THREE.Group();
  placedObjectsGroup.name = 'placedPy3sObjects';
  scene.add(placedObjectsGroup);

  // Procedural FDM 0.20mm 3D Print Slicer Filament Material (horizontal layer lines)
  const print3dLayerMaterial = (() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#e2f4ee';
    g.fillRect(0, 0, 64, 128);
    for (let y = 0; y < 128; y += 8) {
      g.fillStyle = y % 16 === 0 ? '#a7f3d0' : '#d1fae5';
      g.fillRect(0, y, 64, 2);
      g.fillStyle = '#f8fafc';
      g.fillRect(0, y + 3, 64, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return new THREE.MeshStandardMaterial({
      map: tex,
      color: 0xe6f9f2,
      roughness: 0.4,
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
      uvs[i * 2 + 1] = y * 4.2;
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }

  function estimatePrintMetrics(info) {
    const dims = info.dimensions || [1, 1, 1];
    const volCm3 = Math.max(8, (dims[0] * 5.0) * (dims[1] * 5.0) * (dims[2] * 5.0) * 0.24);
    const estGrams = Math.round(volCm3 * 1.24);
    const estMinutes = Math.max(12, Math.round(estGrams * 1.45));
    return { estGrams, estMinutes };
  }

  function exportEntityToStl(entity) {
    if (!entity || !entity.solidMesh) return;
    const slug = entity.info?.slug || 'safepath_model';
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
        // Standard Z-up slicer orientation (Bambu / Prusa / Creality)
        vA.fromBufferAttribute(pos, i0).multiplyScalar(100);
        vB.fromBufferAttribute(pos, i1).multiplyScalar(100);
        vC.fromBufferAttribute(pos, i2).multiplyScalar(100);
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

  let placedEntities = [];
  let physicsMode = 'solid'; // 'solid' | 'xray' | 'print3d'
  let appMode = 'design'; // 'design' | 'play'
  let selectedEntity = null;
  let currentAudit = { safetyScore: 100, status: 'ADA SAFE', barrierCount: 0, barriers: [], advisories: [] };
  let strobeLights = [];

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
        size: Math.max(0.06, Math.min(0.18, avgScale * 2.1)),
        map: splatSpriteTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.90,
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
            child.material.opacity = isXray ? 0.24 : 0.96;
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
        entity.splatPoints.material.opacity = isXray ? 0.34 : 0.90;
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
          const col = entity.highlightTimer > 0
            ? (entity.info.walkableTop ? 0x34d399 : 0xf87171)
            : (isPrint3d ? 0x10b981 : 0x22d3ee);
          c.material.color.setHex(col);
          c.material.opacity = entity.highlightTimer > 0 ? 0.96 : 0.72;
        }
      });
    }
  }

  function showPrintModeBanner() {
    const el = document.getElementById('collision-telemetry');
    if (!el) return;
    let totalGrams = 0;
    let printableCount = 0;
    for (const e of placedEntities) {
      totalGrams += estimatePrintMetrics(e.info).estGrams;
      if (e.info.printableGear) printableCount++;
    }
    el.innerHTML =
      `🖨️ <strong>PRINT 3D SLICER PREVIEW (.py3s Watertight Manifold):</strong> ` +
      `0.20mm Layer Height · ${printableCount} Assistive Gear · Est. <b>${totalGrams}g PLA</b> (Click any object to Export <code>.STL</code>)`;
    el.className = 'collision-telemetry is-visible is-print3d';
    setTimeout(() => {
      if (physicsMode === 'print3d') el.className = 'collision-telemetry';
    }, 3600);
  }

  function setPhysicsMode(mode) {
    physicsMode = mode === 'ghost' ? 'print3d' : mode;
    placedEntities.forEach(applyEntityVisualMode);
    document.querySelectorAll('[data-physics-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.physicsMode === physicsMode);
    });
    if (physicsMode === 'print3d') showPrintModeBanner();
    if (selectedEntity) updateInspectorPanel(selectedEntity);
  }

  function setAppMode(mode) {
    appMode = mode;
    controls.enabled = true;
    if (global.SafePathCharacter) {
      global.SafePathCharacter.setPlayMode(mode === 'play', camera, controls);
    }
  }

  function runLiveAudit(explicitAudit = null) {
    const placements = placedEntities.map((e) => ({
      slug: e.info.slug,
      name: e.info.name,
      nameTh: e.info.nameTh,
      category: e.info.category,
      printableGear: Boolean(e.info.printableGear),
      hazardType: e.info.hazardType || null,
      dimensions: e.info.dimensions,
      x: e.group.position.x,
      z: e.group.position.z,
      yaw: e.group.rotation.y,
    }));
    currentAudit = explicitAudit || global.Py3sWebMCP.auditAdaBarriers({ placements });
    rebuildBarrierMarkers(currentAudit);
    updateHudSceneStats();
    return currentAudit;
  }

  function clearScene() {
    while (placedObjectsGroup.children.length > 0) {
      placedObjectsGroup.remove(placedObjectsGroup.children[0]);
    }
    placedEntities = [];
    strobeLights = [];
    selectedEntity = null;
    updateInspectorPanel(null);
    runLiveAudit();
  }

  async function spawnSingleEntity(placement, preloadedInfo = null) {
    const info = preloadedInfo || (await global.Py3sWebMCP.inspectPy3sBinary(placement.slug));
    const { unpacked } = info;
    const group = new THREE.Group();
    group.position.set(placement.x || 0, placement.y || 0, placement.z || 0);
    group.rotation.y = placement.yaw || 0;

    // 1) Section 1: 3DGS Splat Layer
    const splatPoints = createSplatPoints(unpacked.spzData, unpacked.metadata);
    if (splatPoints) group.add(splatPoints);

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
          if (child.geometry) ensurePlanarLayerUVs(child.geometry);
          if (child.material) {
            child.material = child.material.clone();
            child.userData.origMaterial = child.material;
          }
        }
      });
      group.add(solidMesh);
    }

    // 2.5) 3D Print Build-Plate Slicer Brim Outline
    const baseBounds = info.bounds || { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] };
    const bw = Math.max(0.35, (baseBounds.max[0] - baseBounds.min[0]) + 0.22);
    const bd = Math.max(0.35, (baseBounds.max[2] - baseBounds.min[2]) + 0.22);
    const brimMesh = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-bw * 0.5, 0.02, -bd * 0.5),
        new THREE.Vector3(bw * 0.5, 0.02, -bd * 0.5),
        new THREE.Vector3(bw * 0.5, 0.02, bd * 0.5),
        new THREE.Vector3(-bw * 0.5, 0.02, bd * 0.5),
      ]),
      new THREE.LineBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.92 })
    );
    brimMesh.visible = false;
    group.add(brimMesh);

    // 3) 1:1 Collider Wireframe Overlay
    const wireGroup = new THREE.Group();
    const subBoxes = info.subBoxes && info.subBoxes.length
      ? info.subBoxes
      : [{ min: baseBounds.min, max: baseBounds.max, walkable: false }];

    for (const sb of subBoxes) {
      const sx = Math.max(0.04, sb.max[0] - sb.min[0]);
      const sy = Math.max(0.04, sb.max[1] - sb.min[1]);
      const sz = Math.max(0.04, sb.max[2] - sb.min[2]);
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

    // Optional Deaf/HoH visual alert beacon strobe light
    if (info.emitsLight) {
      const light = new THREE.PointLight(0x38bdf8, 1.5, 6.0, 1.8);
      light.position.set(0, 1.68, 0);
      group.add(light);
      strobeLights.push(light);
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

  async function spawnPlacements(placements, { clearExisting = true, audit = null } = {}) {
    if (clearExisting) {
      while (placedObjectsGroup.children.length > 0) {
        placedObjectsGroup.remove(placedObjectsGroup.children[0]);
      }
      placedEntities = [];
      strobeLights = [];
      selectedEntity = null;
      updateInspectorPanel(null);
    }
    for (const p of placements) {
      await spawnSingleEntity(p);
    }
    const finalAudit = runLiveAudit(audit);
    return { count: placements.length, totalInScene: placedEntities.length, audit: finalAudit };
  }

  async function spawnCatalogItemInteractive(item) {
    let x = 0;
    let z = 0;
    if (item.slug === '16_modular_threshold_ramp') {
      const thr = placedEntities.find((e) => e.info.slug === '01_raised_door_threshold');
      if (thr) {
        x = thr.group.position.x;
        z = thr.group.position.z + 0.77;
      }
    } else {
      const angle = placedEntities.length * 0.95;
      const radius = 1.8 + (placedEntities.length % 3) * 1.1;
      x = Math.max(-5.0, Math.min(5.0, Math.cos(angle) * radius));
      z = Math.max(-4.0, Math.min(3.0, Math.sin(angle) * radius * 0.75 - 0.5));
    }

    const entity = await spawnSingleEntity({
      slug: item.slug,
      name: item.name,
      nameTh: item.nameTh,
      icon: item.icon,
      x: Number(x.toFixed(2)),
      y: 0,
      z: Number(z.toFixed(2)),
      yaw: 0,
    });
    selectedEntity = entity;
    applyEntityVisualMode(entity);
    updateInspectorPanel(entity);
    const audit = runLiveAudit();
    return { entity, audit };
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
        ? `✅ ADA Score: ${sc}/100 · SAFE`
        : (sc >= 60 ? `⚠️ ADA Score: ${sc}/100 · ${bc} Issue(s)` : `🚨 ADA Score: ${sc}/100 · ${bc} Barrier(s)`);
      scoreBadge.className = `safety-score-badge ${sc >= 90 ? 'is-safe' : (sc >= 60 ? 'is-warn' : 'is-hazard')}`;
    }
    if (el) {
      el.textContent = `📦 ${placedEntities.length} .py3s · ${totalKB.toFixed(1)} KB · ${totalSplats.toLocaleString()} Splats`;
    }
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
    const roleTag = info.printableGear
      ? ' · <b style="color:#34d399;">♿ 3D-Printable Assistive Gear</b>'
      : (info.hazardType ? ` · <b style="color:#f87171;">🚧 ${info.hazardType}</b>` : '');
    document.getElementById('insp-title').textContent = `${info.icon || '📦'} ${info.nameTh || info.name}`;
    document.getElementById('insp-meta').innerHTML =
      `<code>${info.slug}.py3s</code> · Magic: <b>${info.magic} v${info.version}</b>${roleTag} · ` +
      `Size: <b>${(info.totalBytes / 1024).toFixed(1)} KB</b> · ` +
      `Dims: <b>${info.dimensions.map((d) => Number(d).toFixed(2)).join('×')}m</b> · ` +
      `🖨️ Slicer: <b>~${estGrams}g PLA · ${estMinutes}m</b> · ` +
      `CRC-32: <b>${info.crc32Hex} ✅</b>`;
    const dlBtn = document.getElementById('btn-insp-download');
    dlBtn.onclick = () => {
      const a = document.createElement('a');
      a.href = info.py3sUrl;
      a.download = `${info.slug}.py3s`;
      a.click();
    };
    const stlBtn = document.getElementById('btn-insp-stl');
    if (stlBtn) stlBtn.onclick = () => exportEntityToStl(entity);
    panel.classList.add('is-open');
  }

  function exportAuditReport() {
    const html = global.Py3sWebMCP.generateAuditReportHtml(currentAudit, placedEntities);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'SafePath3D_Home_Safety_Report.html';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Click picking (guarded by < 5px drag distance so OrbitControls rotation never pops inspector)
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

  // Drag & Drop external .py3s file directly onto the 3D room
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
        category: unpacked.metadata?.asset?.category || 'assistive_3dprint',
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
        printableGear: Boolean(unpacked.metadata?.asset?.printableGear),
        hazardType: unpacked.metadata?.asset?.hazardType || null,
        emitsLight: false,
        unpacked,
      };
      const entity = await spawnSingleEntity({ slug, x: 0, y: 0, z: 1.5, yaw: 0 }, info);
      selectedEntity = entity;
      applyEntityVisualMode(entity);
      updateInspectorPanel(entity);
      runLiveAudit();
    } catch (err) {
      alert(`Failed to unpack dropped .py3s: ${err.message}`);
    }
  });

  function highlightCollision(entity) {
    if (!entity) return;
    entity.highlightTimer = 0.34;
    applyEntityVisualMode(entity);
  }

  window.addEventListener('resize', () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });

  let prevTime = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - prevTime) / 1000);
    prevTime = now;

    // Gentle pulse on ADA barrier hazard markers & visual Deaf alert beacons
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.005);
    for (const m of barrierMarkerMeshes) {
      m.ring.scale.setScalar(0.96 + pulse * 0.14);
      m.ring.material.opacity = 0.55 + pulse * 0.4;
      m.disc.material.opacity = 0.18 + pulse * 0.14;
      m.diamond.position.y = 0.88 + pulse * 0.18;
      m.diamond.rotation.y += dt * 2.2;
    }
    for (const sl of strobeLights) {
      sl.intensity = 0.4 + Math.pow(0.5 + 0.5 * Math.sin(now * 0.0065), 3) * 2.2;
    }
    spawnRing.rotation.z += dt * 0.45;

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
    renderer.render(scene, camera);
  }
  requestAnimationFrame(animate);

  global.SafePathScene3D = {
    scene,
    camera,
    controls,
    spawnPlacements,
    spawnCatalogItemInteractive,
    clearScene,
    setPhysicsMode,
    setAppMode,
    exportAuditReport,
    runLiveAudit,
    getCurrentAudit: () => currentAudit,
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
