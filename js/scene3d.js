/**
 * SafePath 3D - 3D Home Safety Room & SplatPipe Anisotropic 3DGS Engine
 * Features:
 *   - Procedural Atmospheric Sky Dome (daylight / sunset / studio / night)
 *   - True Anisotropic 3DGS via GaussianSplats3D DropInViewer + SPZ v2 (NGSP gzip)
 *   - Crisp CAD splat shader (depthWrite=true, alphaDiscard=0.45)
 *   - 3 Layer Modes: Solid (Pure 3DGS) / Collider X-Ray (#00f0ff depth-occluded GLB edges) / Print 3D (.STL + .3MF)
 *   - 120 kg ADA Wheelchair Von Mises Load Check in Inspector Pill
 *   - 12m x 10m warm oak room, red pulsing ADA barrier markers, 360° Orbit Rotate + Zoom, Drag & Drop .py3s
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

  // --- Procedural Atmospheric Sky Dome (adapted from SplatPipe sky-dome.js) ---
  const SKY_PRESETS = {
    daylight: {
      label: '☀️ Sky',
      zenith: 0x1e60a8, midSky: 0x5aa3db, horizon: 0xd4ecfc, groundTop: 0xbfd0dd, groundBot: 0x7b8ea1,
      sunCol: 0xfff7dc, sunDir: [0.58, 0.45, -0.68], cloudAmp: 0.65, cloudCol: 0xffffff,
      fogHex: 0xcbe4f6, fogDensity: 0.005, clearHex: 0x9ecae8,
      hemiSky: 0xbfdfff, hemiGround: 0x6c7c8e, hemiInt: 1.05,
      sunLightHex: 0xfff5dc, sunLightInt: 1.25, fillInt: 0.48,
    },
    sunset: {
      label: '🌅 Sunset',
      zenith: 0x1e2c5c, midSky: 0xb95f7a, horizon: 0xffb36b, groundTop: 0x7a6568, groundBot: 0x3c3442,
      sunCol: 0xffd28a, sunDir: [-0.66, 0.24, -0.71], cloudAmp: 0.60, cloudCol: 0xffd7b5,
      fogHex: 0xe6a17c, fogDensity: 0.007, clearHex: 0xc97b74,
      hemiSky: 0xffc69e, hemiGround: 0x4b4252, hemiInt: 0.92,
      sunLightHex: 0xffb76b, sunLightInt: 1.18, fillInt: 0.38,
    },
    studio: {
      label: '⬜ Studio',
      zenith: 0xc8daea, midSky: 0xdfe9f2, horizon: 0xf3f7fb, groundTop: 0xe2e8f0, groundBot: 0xcbd5e1,
      sunCol: 0xffffff, sunDir: [0.45, 0.72, 0.52], cloudAmp: 0.06, cloudCol: 0xffffff,
      fogHex: 0xedf3f8, fogDensity: 0.004, clearHex: 0xe2ebf3,
      hemiSky: 0xf8fafc, hemiGround: 0x94a3b8, hemiInt: 1.18,
      sunLightHex: 0xffffff, sunLightInt: 1.05, fillInt: 0.55,
    },
    night: {
      label: '🌙 Night',
      zenith: 0x030712, midSky: 0x091326, horizon: 0x152542, groundTop: 0x0b1220, groundBot: 0x04070e,
      sunCol: 0x7dd3fc, sunDir: [0.48, 0.45, -0.75], cloudAmp: 0.16, cloudCol: 0x334155,
      fogHex: 0x070c18, fogDensity: 0.018, clearHex: 0x070c18,
      hemiSky: 0x93c5fd, hemiGround: 0x0f172a, hemiInt: 0.72,
      sunLightHex: 0xfff4d6, sunLightInt: 0.98, fillInt: 0.30,
    },
  };
  const SKY_ORDER = ['daylight', 'sunset', 'studio', 'night'];
  let currentSkyKey = 'daylight';

  // --- Scene State ---
  let placedEntities = [];
  let activeSplatViewer = null;
  let splatMountSeq = 0;
  let physicsMode = 'solid'; // 'solid' | 'xray' | 'print3d'
  let appMode = 'design'; // 'design' | 'play'
  let selectedEntity = null;
  let currentAudit = { safetyScore: 100, status: 'ADA SAFE', barrierCount: 0, barriers: [], advisories: [] };
  let strobeLights = [];

  const skyDomeMat = new THREE.ShaderMaterial({
    uniforms: {
      uZenith: { value: new THREE.Color(0x1e60a8) },
      uMidSky: { value: new THREE.Color(0x5aa3db) },
      uHorizon: { value: new THREE.Color(0xd4ecfc) },
      uGroundTop: { value: new THREE.Color(0xbfd0dd) },
      uGroundBot: { value: new THREE.Color(0x7b8ea1) },
      uSunCol: { value: new THREE.Color(0xfff7dc) },
      uSunDir: { value: new THREE.Vector3(0.58, 0.45, -0.68).normalize() },
      uCloudCol: { value: new THREE.Color(0xffffff) },
      uCloudAmp: { value: 0.65 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith, uMidSky, uHorizon, uGroundTop, uGroundBot, uSunCol, uSunDir, uCloudCol;
      uniform float uCloudAmp, uTime;
      varying vec3 vWorldDir;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) {
        vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), u.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbm(vec2 p) {
        return 0.56 * n2(p) + 0.26 * n2(p * 2.13 + vec2(17.3, 9.1));
      }
      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;
        vec3 col;
        if (h >= 0.0) {
          col = mix(mix(uHorizon, uMidSky, smoothstep(0.0, 0.28, h)), uZenith, smoothstep(0.22, 0.88, h));
          float sc = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunCol * (pow(sc, 12.0) * 0.26 + pow(sc, 220.0) * 1.1);
          if (uCloudAmp > 0.02) {
            vec2 uv = dir.xz / (h + 0.18) * 1.35 + vec2(uTime * 0.012, uTime * 0.006);
            col = mix(col, uCloudCol, smoothstep(0.42, 0.74, fbm(uv)) * smoothstep(0.02, 0.24, h) * uCloudAmp);
          }
        } else {
          col = mix(uGroundTop, uGroundBot, smoothstep(0.0, 0.55, -h));
        }
        col = mix(col, uHorizon, exp(-abs(h) * 11.0) * 0.26);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  const skyDomeMesh = new THREE.Mesh(new THREE.SphereGeometry(165, 24, 14), skyDomeMat);
  skyDomeMesh.renderOrder = -100;
  skyDomeMesh.frustumCulled = false;
  scene.add(skyDomeMesh);

  // Lights
  const hemiLight = new THREE.HemisphereLight(0xbfdfff, 0x6c7c8e, 1.05);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff5dc, 1.25);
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

  const fillLight = new THREE.DirectionalLight(0xbae6fd, 0.48);
  fillLight.position.set(-9, 8, -8);
  scene.add(fillLight);

  function applySkyPreset(key) {
    const k = SKY_PRESETS[key] ? key : 'daylight';
    currentSkyKey = k;
    const p = SKY_PRESETS[k];
    skyDomeMat.uniforms.uZenith.value.setHex(p.zenith);
    skyDomeMat.uniforms.uMidSky.value.setHex(p.midSky);
    skyDomeMat.uniforms.uHorizon.value.setHex(p.horizon);
    skyDomeMat.uniforms.uGroundTop.value.setHex(p.groundTop);
    skyDomeMat.uniforms.uGroundBot.value.setHex(p.groundBot);
    skyDomeMat.uniforms.uSunCol.value.setHex(p.sunCol);
    skyDomeMat.uniforms.uSunDir.value.set(p.sunDir[0], p.sunDir[1], p.sunDir[2]).normalize();
    skyDomeMat.uniforms.uCloudCol.value.setHex(p.cloudCol);
    skyDomeMat.uniforms.uCloudAmp.value = p.cloudAmp;
    renderer.setClearColor(p.clearHex, 1);
    scene.background = new THREE.Color(p.clearHex);
    scene.fog = new THREE.FogExp2(p.fogHex, p.fogDensity);
    hemiLight.color.setHex(p.hemiSky);
    hemiLight.groundColor.setHex(p.hemiGround);
    hemiLight.intensity = p.hemiInt;
    sunLight.color.setHex(p.sunLightHex);
    sunLight.intensity = p.sunLightInt;
    fillLight.intensity = p.fillInt;
    const btn = document.getElementById('btn-sky-toggle');
    if (btn) btn.textContent = p.label;
    if (global.Py3sSpz && typeof global.Py3sSpz.syncAnalyticSplatLighting === 'function' && activeSplatViewer) {
      const tintMap = {
        daylight: [1.0, 0.99, 0.96],
        sunset: [1.05, 0.88, 0.78],
        studio: [1.02, 1.02, 1.03],
        night: [0.76, 0.82, 0.94],
      };
      global.Py3sSpz.syncAnalyticSplatLighting(activeSplatViewer, p.sunDir, tintMap[k] || tintMap.daylight);
    }
  }

  function cycleSkyPreset() {
    const idx = SKY_ORDER.indexOf(currentSkyKey);
    applySkyPreset(SKY_ORDER[(idx + 1) % SKY_ORDER.length]);
    return currentSkyKey;
  }

  applySkyPreset('daylight');

  // --- 12m x 10m Warm Oak Hardwood Floor + Subtle 1.0m ADA Metric Grid ---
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
      g.fillStyle = 'rgba(72, 46, 22, 0.22)';
      g.fillRect(0, y, 256, 2);
      g.fillRect(((y / rowH) * 97) % 256, y, 2, rowH);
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

  const floorSurface = new THREE.Mesh(
    new THREE.PlaneGeometry(12.0, 10.0),
    new THREE.MeshStandardMaterial({ map: oakTex, roughness: 0.68, metalness: 0.04 })
  );
  floorSurface.rotation.x = -Math.PI / 2;
  floorSurface.position.y = 0.002;
  floorSurface.receiveShadow = true;

  const grid = new THREE.GridHelper(12, 12, 0x0d9488, 0x334155);
  grid.position.y = 0.008;
  grid.scale.set(1.0, 1.0, 10 / 12);
  grid.material.transparent = true;
  grid.material.opacity = 0.24;
  roomGroup.add(grid);

  const trimMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.45, metalness: 0.2 });
  const borderN = new THREE.Mesh(new THREE.BoxGeometry(12.24, 0.09, 0.14), trimMat);
  borderN.position.set(0, 0.04, -5.05);
  const borderS = borderN.clone();
  borderS.position.z = 5.05;
  const borderW = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 10.24), trimMat);
  borderW.position.set(-6.05, 0.04, 0);
  const borderE = borderW.clone();
  borderE.position.x = 6.05;

  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe7e5df, roughness: 0.88, side: THREE.DoubleSide });
  const northWall = new THREE.Mesh(new THREE.BoxGeometry(12.2, 2.2, 0.16), wallMat);
  northWall.position.set(0, 1.1, -5.08);
  northWall.receiveShadow = true;
  const westWall = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.2, 10.2), wallMat);
  westWall.position.set(-6.08, 1.1, 0);
  westWall.receiveShadow = true;
  const baseboardMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 });
  const bbN = new THREE.Mesh(new THREE.BoxGeometry(12.16, 0.16, 0.20), baseboardMat);
  bbN.position.set(0, 0.08, -5.04);
  const bbW = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.16, 10.16), baseboardMat);
  bbW.position.set(-6.04, 0.08, 0);

  const spawnRing = new THREE.Mesh(
    new THREE.RingGeometry(0.46, 0.62, 32),
    new THREE.MeshBasicMaterial({ color: 0x14b8a6, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
  );
  spawnRing.rotation.x = -Math.PI / 2;
  spawnRing.position.set(0, 0.018, 3.8);
  roomGroup.add(spawnRing);

  roomGroup.add(floorSlab, floorSurface, borderN, borderS, borderW, borderE, northWall, westWall, bbN, bbW);
  scene.add(roomGroup);

  // Soft ground contact shadow texture so every 3DGS model sits crisply grounded on the oak floor
  const contactShadowTex = (() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 31);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.34)');
    grad.addColorStop(0.65, 'rgba(15, 23, 42, 0.14)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0.0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();

  // Live pulsing red ADA Barrier markers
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
    for (const b of (audit?.barriers || [])) {
      const rad = Math.max(0.45, Math.min(1.1, b.radius || 0.72));
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(rad, 32),
        new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(b.x || 0, 0.026, b.z || 0);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(rad * 0.84, rad, 32),
        new THREE.MeshBasicMaterial({ color: 0xf87171, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(b.x || 0, 0.032, b.z || 0);
      const diamond = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.14, 0),
        new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.94 })
      );
      diamond.position.set(b.x || 0, 0.95, b.z || 0);
      barrierMarkersGroup.add(disc, ring, diamond);
      barrierMarkerMeshes.push({ disc, ring, diamond });
    }
  }

  // Holders for SplatPipe 3DGS DropInViewer + 1:1 GLB Collider Meshes / X-Ray Overlays
  const splatHolder = new THREE.Group();
  splatHolder.name = 'splatPipeDropInHolder';
  scene.add(splatHolder);

  const placedObjectsGroup = new THREE.Group();
  placedObjectsGroup.name = 'placedPy3sObjects';
  scene.add(placedObjectsGroup);

  const sharedGltfLoader = new THREE.GLTFLoader();

  // Materials for the 3 layer modes
  const invisiblePickMaterial = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    colorWrite: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const xrayDepthMat = new THREE.MeshBasicMaterial({
    transparent: true,
    colorWrite: false,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 2.0,
    polygonOffsetUnits: 2.0,
  });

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
      side: THREE.DoubleSide,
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
        vA.fromBufferAttribute(pos, i0).multiplyScalar(100);
        vB.fromBufferAttribute(pos, i1).multiplyScalar(100);
        vC.fromBufferAttribute(pos, i2).multiplyScalar(100);
        const aZ = [vA.x, -vA.z, vA.y];
        const bZ = [vB.x, -vB.z, vB.y];
        const cZ = [vC.x, -vC.z, vC.y];
        cb.set(cZ[0] - bZ[0], cZ[1] - bZ[1], cZ[2] - bZ[2]);
        ab.set(aZ[0] - bZ[0], aZ[1] - bZ[1], aZ[2] - bZ[2]);
        cb.cross(ab).normalize();
        lines.push(
          `  facet normal ${cb.x.toFixed(5)} ${cb.y.toFixed(5)} ${cb.z.toFixed(5)}`,
          '    outer loop',
          `      vertex ${aZ[0].toFixed(4)} ${aZ[1].toFixed(4)} ${aZ[2].toFixed(4)}`,
          `      vertex ${bZ[0].toFixed(4)} ${bZ[1].toFixed(4)} ${bZ[2].toFixed(4)}`,
          `      vertex ${cZ[0].toFixed(4)} ${cZ[1].toFixed(4)} ${cZ[2].toFixed(4)}`,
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

  function exportEntity3mf(entity) {
    const bytes = entity?.info?.unpacked?.print3mfData;
    if (!bytes || !bytes.byteLength) return;
    const blob = new Blob([bytes], { type: 'model/3mf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${entity.info.slug}.3mf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Splat sorting tracker (from SplatPipe splat-viewer.js)
  const lastSortCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  const lastSortCamDir = new THREE.Vector3(0, 0, -1);
  const curCamDir = new THREE.Vector3();
  let lastForcedSortAt = 0;

  function triggerFrontSortNow() {
    if (activeSplatViewer && activeSplatViewer.viewer && !activeSplatViewer.viewer.sortRunning) {
      const ce = camera.matrixWorld.elements;
      lastSortCamPos.copy(camera.position);
      lastSortCamDir.set(-ce[8], -ce[9], -ce[10]).normalize();
      lastForcedSortAt = performance.now();
      try { activeSplatViewer.viewer.runSplatSort(true); } catch (_) {}
    }
  }

  function triggerFrontSortIfReady(now) {
    if (!activeSplatViewer || !activeSplatViewer.viewer || !splatHolder.visible) return;
    const ce = camera.matrixWorld.elements;
    curCamDir.set(-ce[8], -ce[9], -ce[10]).normalize();
    const moved = camera.position.distanceTo(lastSortCamPos) > 0.14;
    const rotated = (1.0 - curCamDir.dot(lastSortCamDir)) > 0.002;
    if ((moved || rotated) && !activeSplatViewer.viewer.sortRunning && now - lastForcedSortAt >= 120) {
      lastSortCamPos.copy(camera.position);
      lastSortCamDir.copy(curCamDir);
      lastForcedSortAt = now;
      try { activeSplatViewer.viewer.runSplatSort(true); } catch (_) {}
    }
  }

  async function rebuildDropInViewer() {
    if (!G3D || !global.Py3sSpz) return;
    const mySeq = ++splatMountSeq;
    const valid = placedEntities.filter((e) => e.splatBuffer).slice(0, 32);

    if (valid.length === 0) {
      if (activeSplatViewer) {
        splatHolder.remove(activeSplatViewer);
        try { if (typeof activeSplatViewer.dispose === 'function') activeSplatViewer.dispose(); } catch (_) {}
        activeSplatViewer = null;
      }
      return;
    }

    const nextViewer = new G3D.DropInViewer({
      dynamicScene: true,
      sceneRevealMode: G3D.SceneRevealMode.Instant,
      sharedMemoryForWorkers: false,
      gpuAcceleratedSort: false,
      integerBasedSort: true,
      halfPrecisionCovariancesOnGPU: false,
      sphericalHarmonicsDegree: 0,
      antialiased: false,
      optimizeSplatData: false,
      maxScreenSpaceSplatSize: 384,
      focalAdjustment: 1.0,
    });
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    nextViewer.renderOrder = 0;
    nextViewer.viewer.devicePixelRatio = dpr;
    nextViewer.viewer.updateForDropInMode(renderer, camera);

    const buffers = [];
    const options = [];
    const tmpQuat = new THREE.Quaternion();
    const tmpEuler = new THREE.Euler();
    for (const e of valid) {
      tmpEuler.set(0, e.group.rotation.y || 0, 0);
      tmpQuat.setFromEuler(tmpEuler);
      buffers.push(e.splatBuffer);
      options.push({
        splatAlphaRemovalThreshold: 34,
        position: [e.group.position.x, e.group.position.y, e.group.position.z],
        rotation: [tmpQuat.x, tmpQuat.y, tmpQuat.z, tmpQuat.w],
        scale: [1, 1, 1],
      });
    }

    try {
      await nextViewer.viewer.addSplatBuffers(buffers, options, true, false, false, false, false);
    } catch (err) {
      try { if (typeof nextViewer.dispose === 'function') nextViewer.dispose(); } catch (_) {}
      console.warn('DropInViewer mount warning:', err);
      return;
    }

    if (mySeq !== splatMountSeq) {
      try { if (typeof nextViewer.dispose === 'function') nextViewer.dispose(); } catch (_) {}
      return;
    }

    if (typeof nextViewer.updateSplatMesh === 'function') nextViewer.updateSplatMesh();
    if (nextViewer.splatMesh) {
      nextViewer.splatMesh.renderOrder = 20;
      nextViewer.splatMesh.devicePixelRatio = dpr;
      if (nextViewer.splatMesh.material) {
        try {
          const hasAnalytic = valid.some((e) => Boolean(e.analyticSurfaces));
          global.Py3sSpz.applyCrispSplatShader(nextViewer.splatMesh.material, {
            solidSurface: true,
            alphaDiscard: 0.15,
            depthWrite: hasAnalytic,
          });
          if (hasAnalytic && typeof global.Py3sSpz.installAnalyticSplatSurfaces === 'function') {
            const p = SKY_PRESETS[currentSkyKey] || SKY_PRESETS.daylight;
            const tintMap = {
              daylight: [1.0, 0.99, 0.96],
              sunset: [1.05, 0.88, 0.78],
              studio: [1.02, 1.02, 1.03],
              night: [0.76, 0.82, 0.94],
            };
            global.Py3sSpz.installAnalyticSplatSurfaces(THREE, nextViewer, valid, {
              sunDir: p.sunDir,
              lightTint: tintMap[currentSkyKey] || tintMap.daylight,
            });
          }
        } catch (shaderErr) {
          console.warn('Analytic splat shader patch warning:', shaderErr);
        }
      }
    }
    if (typeof nextViewer.viewer.updateSplatMesh === 'function') nextViewer.viewer.updateSplatMesh();

    const prev = activeSplatViewer;
    splatHolder.add(nextViewer);
    if (prev && prev !== nextViewer) {
      splatHolder.remove(prev);
      try { if (typeof prev.dispose === 'function') prev.dispose(); } catch (_) {}
    }
    activeSplatViewer = nextViewer;
    splatHolder.visible = physicsMode !== 'print3d';
    lastSortCamPos.set(Infinity, Infinity, Infinity);
    triggerFrontSortNow();
  }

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
    const has3dgs = Boolean(entity.splatBuffer && activeSplatViewer);

    if (entity.solidMesh) {
      entity.solidMesh.visible = true; // Keep true so raycast picking works across all modes
      entity.solidMesh.traverse((child) => {
        if (!child.isMesh) return;
        if (isPrint3d) {
          child.material = print3dLayerMaterial;
          child.castShadow = true;
        } else if (has3dgs) {
          // Invisible raycast-pick shell so Pure Anisotropic 3DGS shines cleanly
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
      const showEdges = isXray || isPrint3d || entity.highlightTimer > 0 || entity === selectedEntity;
      entity.edgeOverlayGroup.visible = showEdges;
      entity.edgeOverlayGroup.traverse((c) => {
        if (c.isLineSegments && c.material) {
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
        }
      });
    }
    if (entity.brimMesh) {
      entity.brimMesh.visible = isPrint3d;
    }
    if (entity.wireGroup) {
      entity.wireGroup.visible = isXray && entity === selectedEntity;
    }
  }

  function showPrintModeBanner() {
    const el = document.getElementById('collision-telemetry');
    if (!el) return;
    let totalGrams = 0;
    let mfCount = 0;
    for (const e of placedEntities) {
      totalGrams += estimatePrintMetrics(e.info).estGrams;
      if (e.info.hasPrint3mf) mfCount++;
    }
    el.innerHTML =
      `🖨️ <strong>PRINT 3D SLICER PREVIEW (.py3s Watertight Manifold):</strong> ` +
      `0.20mm Layer Height · ${mfCount} Embedded <code>.3MF</code> · Est. <b>${totalGrams}g PLA</b> (Click any object to Export <code>.3MF</code> / <code>.STL</code>)`;
    el.className = 'collision-telemetry is-visible is-print3d';
    setTimeout(() => {
      if (physicsMode === 'print3d') el.className = 'collision-telemetry';
    }, 3800);
  }

  function setPhysicsMode(mode) {
    physicsMode = mode === 'ghost' ? 'print3d' : mode;
    splatHolder.visible = physicsMode !== 'print3d';
    placedEntities.forEach(applyEntityVisualMode);
    document.querySelectorAll('[data-physics-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.physicsMode === physicsMode);
    });
    if (physicsMode === 'print3d') showPrintModeBanner();
    else triggerFrontSortNow();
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
    rebuildDropInViewer();
    runLiveAudit();
  }

  async function spawnSingleEntity(placement, preloadedInfo = null) {
    const info = preloadedInfo || (await global.Py3sWebMCP.inspectPy3sBinary(placement.slug));
    const { unpacked } = info;
    const group = new THREE.Group();
    group.position.set(placement.x || 0, placement.y || 0, placement.z || 0);
    group.rotation.y = placement.yaw || 0;

    // 1) Decode Section 1 (SPZ v2 gzip or splat32) into SplatBuffer + structural profile + analytic surfaces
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

    // 2) Section 2: Welded 1:1 Solid GLB Collider Mesh + depth-occluded #00f0ff edge overlay
    let solidMesh = null;
    const edgeOverlayGroup = new THREE.Group();
    if (unpacked.colliderData && unpacked.colliderData.byteLength > 0) {
      const glbBuffer = unpacked.colliderData.buffer.slice(
        unpacked.colliderData.byteOffset,
        unpacked.colliderData.byteOffset + unpacked.colliderData.byteLength
      );
      solidMesh = await parseGlbBuffer(glbBuffer);
      solidMesh.traverse((child) => {
        if (!child.isMesh || !child.geometry) return;
        child.geometry.computeVertexNormals();
        ensurePlanarLayerUVs(child.geometry);
        child.castShadow = true;
        child.receiveShadow = true;
        if (child.material) {
          child.material = child.material.clone();
          child.userData.origMaterial = child.material;
        }
        // SplatPipe crisp depth-occluded #00f0ff collider wireframe edges
        const depthMesh = new THREE.Mesh(child.geometry, xrayDepthMat);
        depthMesh.renderOrder = 25;
        edgeOverlayGroup.add(depthMesh);
        const edgeGeo = new THREE.EdgesGeometry(child.geometry, 28);
        const wire = new THREE.LineSegments(
          edgeGeo,
          new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.50, depthTest: true, depthWrite: false })
        );
        wire.renderOrder = 26;
        edgeOverlayGroup.add(wire);
      });
      group.add(solidMesh);
    }
    edgeOverlayGroup.visible = false;
    group.add(edgeOverlayGroup);

    // 2.5) Soft ground contact shadow + 3D Print Build-Plate Slicer Brim Outline
    const baseBounds = info.bounds || { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] };
    const bw = Math.max(0.35, (baseBounds.max[0] - baseBounds.min[0]) + 0.22);
    const bd = Math.max(0.35, (baseBounds.max[2] - baseBounds.min[2]) + 0.22);
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(bw * 1.06, bd * 1.06),
      new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, depthWrite: false })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.005;
    group.add(shadowPlane);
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

    // 3) Optional subBox wireframe (shown when selected in X-Ray)
    const wireGroup = new THREE.Group();
    const subBoxes = info.subBoxes && info.subBoxes.length
      ? info.subBoxes
      : [{ min: baseBounds.min, max: baseBounds.max, walkable: false }];
    for (const sb of subBoxes) {
      const sx = Math.max(0.04, sb.max[0] - sb.min[0]);
      const sy = Math.max(0.04, sb.max[1] - sb.min[1]);
      const sz = Math.max(0.04, sb.max[2] - sb.min[2]);
      const line = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(sx, sy, sz)),
        new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.72 })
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

    if (info.emitsLight) {
      const light = new THREE.PointLight(0x38bdf8, 1.5, 6.0, 1.8);
      light.position.set(0, 1.68, 0);
      group.add(light);
      strobeLights.push(light);
    }

    const worldBoxes = computeWorldBoxes(
      subBoxes, baseBounds,
      placement.x || 0, placement.y || 0, placement.z || 0, placement.yaw || 0
    );

    const entity = {
      id: `${info.slug}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      placement,
      info,
      group,
      solidMesh,
      edgeOverlayGroup,
      wireGroup,
      brimMesh,
      splatBuffer,
      structProfile,
      analyticSurfaces,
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
    await rebuildDropInViewer();
    placedEntities.forEach(applyEntityVisualMode);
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
      slug: item.slug, name: item.name, nameTh: item.nameTh, icon: item.icon,
      x: Number(x.toFixed(2)), y: 0, z: Number(z.toFixed(2)), yaw: 0,
    });
    await rebuildDropInViewer();
    selectedEntity = entity;
    placedEntities.forEach(applyEntityVisualMode);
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
      el.textContent = `📦 ${placedEntities.length} .py3s (SPZ v2) · ${totalKB.toFixed(1)} KB · ${totalSplats.toLocaleString()} Splats`;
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
    const loadInfo = global.Py3sSpz
      ? global.Py3sSpz.computeWheelchairLoadSafety(entity.structProfile, 120)
      : null;
    const mfTag = info.hasPrint3mf
      ? ` · Embedded <code>.3MF</code>: <b style="color:#34d399;">${(info.print3mfBytes / 1024).toFixed(1)} KB</b>`
      : '';
    const loadTag = loadInfo
      ? `<br>🛡️ <b>120 kg Load Test:</b> ${loadInfo.peakMPa} MPa · SF <b>${loadInfo.safetyFactor}×</b> ${loadInfo.passAda ? '✅' : '⚠️'}`
      : '';
    document.getElementById('insp-title').textContent = `${info.icon || '📦'} ${info.nameTh || info.name}`;
    document.getElementById('insp-meta').innerHTML =
      `<code>${info.slug}.py3s</code> · <b>${info.splatEncoding || 'spz-v2'}</b> · ` +
      `SPZ: <b>${(info.spzBytes / 1024).toFixed(1)} KB</b> · GLB: <b>${(info.colliderGlbBytes / 1024).toFixed(1)} KB</b>${mfTag}<br>` +
      `Dims: <b>${info.dimensions.map((d) => Number(d).toFixed(2)).join('×')}m</b> · ` +
      `🖨️ <b>~${estGrams}g PLA · ${estMinutes}m</b> · CRC-32: <b>${info.crc32Hex} ✅</b>` +
      loadTag;

    const dlBtn = document.getElementById('btn-insp-download');
    dlBtn.onclick = () => {
      const a = document.createElement('a');
      a.href = info.py3sUrl;
      a.download = `${info.slug}.py3s`;
      a.click();
    };
    const mfBtn = document.getElementById('btn-insp-3mf');
    if (mfBtn) {
      mfBtn.style.display = info.hasPrint3mf ? 'inline-block' : 'none';
      mfBtn.onclick = () => exportEntity3mf(entity);
    }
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

  // Click picking (guarded by < 5px drag distance)
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downX = 0;
  let downY = 0;
  renderer.domElement.addEventListener('pointerdown', (ev) => {
    if (ev.button === 0) { downX = ev.clientX; downY = ev.clientY; }
  });
  renderer.domElement.addEventListener('pointerup', (ev) => {
    if (ev.button !== 0 || Math.hypot(ev.clientX - downX, ev.clientY - downY) >= 5) return;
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

  // Drag & Drop external .py3s file (SPZ v2 or legacy splat32)
  renderer.domElement.addEventListener('dragover', (e) => e.preventDefault());
  renderer.domElement.addEventListener('drop', async (e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (!file || !file.name.toLowerCase().endsWith('.py3s')) return;
    try {
      const buf = await file.arrayBuffer();
      const unpacked = global.Py3sCodec.unpack(buf);
      const slug = unpacked.metadata?.asset?.slug || unpacked.metadata?.asset?.name || file.name.replace(/\.py3s$/i, '');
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
        hasPrint3mf: Boolean(unpacked.hasPrint3mf),
        print3mfBytes: unpacked.print3mfBytes || 0,
        splatEncoding: unpacked.metadata?.splatEncoding || 'spz-v2',
        splatCount: unpacked.metadata?.asset?.pointCount || 0,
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
      await rebuildDropInViewer();
      selectedEntity = entity;
      placedEntities.forEach(applyEntityVisualMode);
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

    skyDomeMesh.position.copy(camera.position);
    skyDomeMat.uniforms.uTime.value = now * 0.001;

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
    triggerFrontSortIfReady(now);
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
    applySkyPreset,
    cycleSkyPreset,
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
