/**
 * SafePath 3D - Procedural Atmospheric Sky Dome, 12m x 10m Oak Room & ADA Barrier Markers
 */
(function (global) {
  'use strict';

  const SKY_PRESETS = {
    daylight: {
      label: '☀️ Sky',
      zenith: 0x1e60a8, midSky: 0x5aa3db, horizon: 0xd4ecfc, groundTop: 0xbfd0dd, groundBot: 0x7b8ea1,
      sunCol: 0xfff7dc, sunDir: [0.58, 0.45, -0.68], cloudAmp: 0.65, cloudCol: 0xffffff,
      fogHex: 0xcbe4f6, fogDensity: 0.005, clearHex: 0x9ecae8,
      hemiSky: 0xbfdfff, hemiGround: 0x6c7c8e, hemiInt: 1.05,
      sunLightHex: 0xfff5dc, sunLightInt: 1.25, fillInt: 0.48,
      tint: [1.0, 0.99, 0.96],
    },
    sunset: {
      label: '🌅 Sunset',
      zenith: 0x1e2c5c, midSky: 0xb95f7a, horizon: 0xffb36b, groundTop: 0x7a6568, groundBot: 0x3c3442,
      sunCol: 0xffd28a, sunDir: [-0.66, 0.24, -0.71], cloudAmp: 0.60, cloudCol: 0xffd7b5,
      fogHex: 0xe6a17c, fogDensity: 0.007, clearHex: 0xc97b74,
      hemiSky: 0xffc69e, hemiGround: 0x4b4252, hemiInt: 0.92,
      sunLightHex: 0xffb76b, sunLightInt: 1.18, fillInt: 0.38,
      tint: [1.05, 0.88, 0.78],
    },
    studio: {
      label: '⬜ Studio',
      zenith: 0xc8daea, midSky: 0xdfe9f2, horizon: 0xf3f7fb, groundTop: 0xe2e8f0, groundBot: 0xcbd5e1,
      sunCol: 0xffffff, sunDir: [0.45, 0.72, 0.52], cloudAmp: 0.06, cloudCol: 0xffffff,
      fogHex: 0xedf3f8, fogDensity: 0.004, clearHex: 0xe2ebf3,
      hemiSky: 0xf8fafc, hemiGround: 0x94a3b8, hemiInt: 1.18,
      sunLightHex: 0xffffff, sunLightInt: 1.05, fillInt: 0.55,
      tint: [1.02, 1.02, 1.03],
    },
    night: {
      label: '🌙 Night',
      zenith: 0x030712, midSky: 0x091326, horizon: 0x152542, groundTop: 0x0b1220, groundBot: 0x04070e,
      sunCol: 0x7dd3fc, sunDir: [0.48, 0.45, -0.75], cloudAmp: 0.16, cloudCol: 0x334155,
      fogHex: 0x070c18, fogDensity: 0.018, clearHex: 0x070c18,
      hemiSky: 0x93c5fd, hemiGround: 0x0f172a, hemiInt: 0.72,
      sunLightHex: 0xfff4d6, sunLightInt: 0.98, fillInt: 0.30,
      tint: [0.76, 0.82, 0.94],
    },
  };
  const SKY_ORDER = ['daylight', 'sunset', 'studio', 'night'];

  function createSkyAndRoom(THREE, scene, renderer, { onSkyChanged } = {}) {
    let currentSkyKey = 'daylight';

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
        float fbm(vec2 p) { return 0.56 * n2(p) + 0.26 * n2(p * 2.13 + vec2(17.3, 9.1)); }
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
      if (typeof onSkyChanged === 'function') onSkyChanged(p.sunDir, p.tint);
    }

    function cycleSkyPreset() {
      const idx = SKY_ORDER.indexOf(currentSkyKey);
      applySkyPreset(SKY_ORDER[(idx + 1) % SKY_ORDER.length]);
      return currentSkyKey;
    }

    function getSkyLighting() {
      const p = SKY_PRESETS[currentSkyKey] || SKY_PRESETS.daylight;
      return { sunDir: p.sunDir, lightTint: p.tint };
    }

    applySkyPreset('daylight');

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

    function updateEnvironment(now, dt, camera, strobeLights = []) {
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
    }

    return {
      SKY_PRESETS,
      applySkyPreset,
      cycleSkyPreset,
      getCurrentSkyKey: () => currentSkyKey,
      getSkyLighting,
      contactShadowTex,
      rebuildBarrierMarkers,
      updateEnvironment,
    };
  }

  global.SafePathSkyRoom = { createSkyAndRoom };
})(window);
