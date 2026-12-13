/**
 * PyGrassReal Siam Floating Web - Playable Thai Artisan Character & 1:1 .py3s Collision Tester
 * Features:
 *   - Stylized 3D Thai Artisan Explorer (wearing woven bamboo Ngob hat + indigo Mo Hom)
 *   - Uses event.code (works seamlessly on Thai or English keyboard layouts!)
 *   - Resolves 1:1 .py3s GLB subBox horizontal push-out & walkable surface step-up
 *   - Displays live Collision Telemetry (Solid .py3s contact vs Ghost .ply pass-through)
 */
(function (global) {
  'use strict';

  const charGroup = new THREE.Group();
  charGroup.name = 'thaiArtisanExplorer';

  // Build stylized Thai Artisan Explorer wearing traditional woven Ngob hat
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.6 });
  const tunicMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.7 }); // Indigo Mo Hom
  const sashMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55 }); // Crimson sash
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 });
  const ngobMat = new THREE.MeshStandardMaterial({ color: 0xd9a75a, roughness: 0.65 }); // Woven bamboo hat
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.3, metalness: 0.6 });

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 16), skinMat);
  head.position.set(0, 1.32, 0);
  head.castShadow = true;
  charGroup.add(head);

  // Traditional Thai Ngob Hat (conical woven bamboo)
  const ngobCone = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.24, 18), ngobMat);
  ngobCone.position.set(0, 1.50, 0);
  ngobCone.castShadow = true;
  charGroup.add(ngobCone);

  const ngobRim = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.41, 0.025, 18), goldMat);
  ngobRim.position.set(0, 1.39, 0);
  charGroup.add(ngobRim);

  // Torso + Crimson Waist Sash
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.50, 0.26), tunicMat);
  torso.position.set(0, 0.88, 0);
  torso.castShadow = true;
  charGroup.add(torso);

  const sash = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.11, 0.28), sashMat);
  sash.position.set(0, 0.68, 0);
  charGroup.add(sash);

  // Limbs with pivot points
  const armGeo = new THREE.CylinderGeometry(0.065, 0.06, 0.44, 10);
  armGeo.translate(0, -0.20, 0);
  const armL = new THREE.Mesh(armGeo, tunicMat);
  armL.position.set(-0.28, 1.10, 0);
  armL.castShadow = true;
  const armR = new THREE.Mesh(armGeo, tunicMat);
  armR.position.set(0.28, 1.10, 0);
  armR.castShadow = true;

  const legGeo = new THREE.CylinderGeometry(0.08, 0.07, 0.56, 10);
  legGeo.translate(0, -0.28, 0);
  const legL = new THREE.Mesh(legGeo, pantsMat);
  legL.position.set(-0.12, 0.60, 0);
  legL.castShadow = true;
  const legR = new THREE.Mesh(legGeo, pantsMat);
  legR.position.set(0.12, 0.60, 0);
  legR.castShadow = true;

  charGroup.add(armL, armR, legL, legR);

  const SPAWN_POS = new THREE.Vector3(0, 0, 4.4);
  const charPos = SPAWN_POS.clone();
  const charVel = new THREE.Vector3();
  let charYaw = Math.PI;
  let isPlayMode = false;
  let isFollowCam = true;
  let isGrounded = true;
  let jumpCount = 0;
  let walkCycle = 0;
  let bannerTimer = 0;

  const CHAR_RADIUS = 0.34;
  const CHAR_HEIGHT = 1.60;

  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;

  let attachedToScene = false;
  function ensureAttached() {
    if (!attachedToScene && global.SiamScene3D && global.SiamScene3D.scene) {
      global.SiamScene3D.scene.add(charGroup);
      attachedToScene = true;
    }
  }

  const keys = { w: false, a: false, s: false, d: false, shift: false };
  const activeParticleBursts = [];
  let stepDustCooldown = 0;
  let spaceFlashTimer = null;

  const sparkTexture = (() => {
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 48;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(24, 24, 1, 24, 24, 22);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(253,224,71,0.9)');
    grad.addColorStop(1, 'rgba(245,158,11,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 48, 48);
    return new THREE.CanvasTexture(c);
  })();

  function syncKeyVisual(keyName, isDown) {
    const el = document.querySelector(`[data-wasd-key="${keyName}"]`);
    if (el) el.classList.toggle('is-pressed', Boolean(isDown));
  }

  function clearAllKeys() {
    for (const k of Object.keys(keys)) {
      keys[k] = false;
      syncKeyVisual(k, false);
    }
    syncKeyVisual('space', false);
  }

  function spawnParticleBurst(x, y, z, count = 14, isJump = true) {
    const sc = global.SiamScene3D && global.SiamScene3D.scene;
    if (!sc) return;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const cGold = new THREE.Color(0xfbbf24);
    const cCream = new THREE.Color(0xfef08a);
    const cCyan = new THREE.Color(0x22d3ee);

    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const rad = 0.08 + Math.random() * 0.22;
      pos[i * 3] = x + Math.cos(ang) * rad;
      pos[i * 3 + 1] = y + (isJump ? 0.14 : 0.06);
      pos[i * 3 + 2] = z + Math.sin(ang) * rad;

      const spd = isJump ? (1.1 + Math.random() * 1.4) : (0.35 + Math.random() * 0.55);
      vel[i * 3] = Math.cos(ang) * spd;
      vel[i * 3 + 1] = isJump ? (1.6 + Math.random() * 1.9) : (0.55 + Math.random() * 0.7);
      vel[i * 3 + 2] = Math.sin(ang) * spd;

      const pick = isJump && i % 4 === 0 ? cCyan : (i % 2 === 0 ? cGold : cCream);
      col[i * 3] = pick.r;
      col[i * 3 + 1] = pick.g;
      col[i * 3 + 2] = pick.b;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: isJump ? 0.24 : 0.14,
      map: sparkTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geo, mat);
    sc.add(points);

    let ring = null;
    if (isJump) {
      ring = new THREE.Mesh(
        new THREE.RingGeometry(0.18, 0.30, 24),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, y + 0.04, z);
      sc.add(ring);
    }

    activeParticleBursts.push({
      points,
      geo,
      mat,
      vel,
      ring,
      count,
      life: 0,
      maxLife: isJump ? 0.62 : 0.36,
    });
  }

  function updateParticles(dt) {
    const sc = global.SiamScene3D && global.SiamScene3D.scene;
    for (let i = activeParticleBursts.length - 1; i >= 0; i--) {
      const b = activeParticleBursts[i];
      b.life += dt;
      const t = b.life / b.maxLife;
      if (t >= 1) {
        if (sc) {
          sc.remove(b.points);
          if (b.ring) sc.remove(b.ring);
        }
        b.geo.dispose();
        b.mat.dispose();
        if (b.ring) {
          b.ring.geometry.dispose();
          b.ring.material.dispose();
        }
        activeParticleBursts.splice(i, 1);
        continue;
      }
      const posAttr = b.geo.attributes.position;
      for (let k = 0; k < b.count; k++) {
        posAttr.array[k * 3] += b.vel[k * 3] * dt;
        posAttr.array[k * 3 + 1] += b.vel[k * 3 + 1] * dt;
        posAttr.array[k * 3 + 2] += b.vel[k * 3 + 2] * dt;
        b.vel[k * 3 + 1] -= 4.8 * dt;
      }
      posAttr.needsUpdate = true;
      b.mat.opacity = 1.0 - t;
      if (b.ring) {
        const s = 1 + t * 2.6;
        b.ring.scale.set(s, s, 1);
        b.ring.material.opacity = (1.0 - t) * 0.8;
      }
    }
  }

  function handleJump() {
    if (!isPlayMode || jumpCount >= 2) return;
    charVel.y = jumpCount === 0 ? 6.4 : 5.4;
    isGrounded = false;
    jumpCount++;
    spawnParticleBurst(charPos.x, charPos.y, charPos.z, 18, true);
    syncKeyVisual('space', true);
    clearTimeout(spaceFlashTimer);
    spaceFlashTimer = setTimeout(() => syncKeyVisual('space', false), 170);
  }

  function snapCameraToCharacter(camera, orbitControls) {
    if (!camera || !orbitControls) return;
    orbitControls.target.set(charPos.x, charPos.y + 1.05, charPos.z);
    camera.position.set(charPos.x, charPos.y + 3.4, charPos.z + 5.6);
    orbitControls.update();
  }

  function updateCamButtonLabel() {
    const btn = document.getElementById('btn-cam-toggle');
    if (btn) {
      btn.textContent = isFollowCam ? '📷 Follow (C)' : '📷 Free (C)';
    }
  }

  function warpHome() {
    charPos.copy(SPAWN_POS);
    charVel.set(0, 0, 0);
    charYaw = Math.PI;
    isGrounded = true;
    jumpCount = 0;
    charGroup.position.copy(charPos);
    charGroup.rotation.y = charYaw;
    spawnParticleBurst(charPos.x, charPos.y, charPos.z, 16, true);
    if (global.SiamScene3D) {
      snapCameraToCharacter(global.SiamScene3D.camera, global.SiamScene3D.controls);
    }
  }

  window.addEventListener('blur', clearAllKeys);

  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!isPlayMode) return;

    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        keys.w = true;
        syncKeyVisual('w', true);
        break;
      case 'KeyS':
      case 'ArrowDown':
        keys.s = true;
        syncKeyVisual('s', true);
        break;
      case 'KeyA':
      case 'ArrowLeft':
        keys.a = true;
        syncKeyVisual('a', true);
        break;
      case 'KeyD':
      case 'ArrowRight':
        keys.d = true;
        syncKeyVisual('d', true);
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        keys.shift = true;
        syncKeyVisual('shift', true);
        break;
      case 'Space':
        e.preventDefault();
        handleJump();
        break;
      case 'KeyC':
        isFollowCam = !isFollowCam;
        updateCamButtonLabel();
        break;
      case 'KeyH':
        warpHome();
        break;
      default:
        break;
    }
  });

  window.addEventListener('keyup', (e) => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        keys.w = false;
        syncKeyVisual('w', false);
        break;
      case 'KeyS':
      case 'ArrowDown':
        keys.s = false;
        syncKeyVisual('s', false);
        break;
      case 'KeyA':
      case 'ArrowLeft':
        keys.a = false;
        syncKeyVisual('a', false);
        break;
      case 'KeyD':
      case 'ArrowRight':
        keys.d = false;
        syncKeyVisual('d', false);
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        keys.shift = false;
        syncKeyVisual('shift', false);
        break;
      default:
        break;
    }
  });

  function setVirtualKey(k, pressed) {
    if (k === 'space') {
      if (pressed) handleJump();
      return;
    }
    if (k in keys) {
      keys[k] = pressed;
      syncKeyVisual(k, pressed);
    }
  }

  function showTelemetry(html, modeClass) {
    const el = document.getElementById('collision-telemetry');
    if (!el) return;
    el.innerHTML = html;
    el.className = `collision-telemetry is-visible ${modeClass}`;
    bannerTimer = 0.9;
  }

  function setPlayMode(enabled, camera, orbitControls) {
    ensureAttached();
    isPlayMode = enabled;
    charGroup.visible = true;
    const hud = document.getElementById('wasd-hud');
    if (hud) hud.classList.toggle('is-open', enabled);
    updateCamButtonLabel();
    if (enabled) {
      warpHome();
      snapCameraToCharacter(camera, orbitControls);
    } else {
      clearAllKeys();
    }
  }

  function update(dt, entities, physicsMode, camera, orbitControls) {
    ensureAttached();
    updateParticles(dt);

    if (bannerTimer > 0) {
      bannerTimer = Math.max(0, bannerTimer - dt);
      if (bannerTimer === 0) {
        const el = document.getElementById('collision-telemetry');
        if (el) el.className = 'collision-telemetry';
      }
    }

    if (!isPlayMode) {
      // Gentle idle breath in Design Mode
      const t = performance.now() * 0.002;
      armL.rotation.x = Math.sin(t) * 0.06;
      armR.rotation.x = -Math.sin(t) * 0.06;
      return;
    }

    // Movement input relative to camera azimuth
    let moveX = 0;
    let moveZ = 0;
    if (keys.w) moveZ -= 1;
    if (keys.s) moveZ += 1;
    if (keys.a) moveX -= 1;
    if (keys.d) moveX += 1;

    const speed = keys.shift ? 6.4 : 4.1;
    const isMoving = moveX !== 0 || moveZ !== 0;

    if (isMoving) {
      const len = Math.hypot(moveX, moveZ);
      moveX /= len;
      moveZ /= len;

      const camDir = new THREE.Vector3();
      camera.getWorldDirection(camDir);
      camDir.y = 0;
      camDir.normalize();
      const camRight = new THREE.Vector3(-camDir.z, 0, camDir.x);

      const worldMove = new THREE.Vector3()
        .addScaledVector(camRight, moveX)
        .addScaledVector(camDir, -moveZ)
        .normalize();

      charPos.x += worldMove.x * speed * dt;
      charPos.z += worldMove.z * speed * dt;

      const targetYaw = Math.atan2(worldMove.x, worldMove.z);
      let diff = targetYaw - charYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      charYaw += diff * Math.min(1, dt * 12);

      walkCycle += dt * (keys.shift ? 15 : 10);
      const swing = Math.sin(walkCycle) * 0.65;
      legL.rotation.x = swing;
      legR.rotation.x = -swing;
      armL.rotation.x = -swing * 0.8;
      armR.rotation.x = swing * 0.8;
      charGroup.rotation.x = keys.shift ? 0.12 : 0.04;

      stepDustCooldown -= dt;
      if (isGrounded && stepDustCooldown <= 0) {
        spawnParticleBurst(charPos.x, charPos.y, charPos.z, keys.shift ? 8 : 4, false);
        stepDustCooldown = keys.shift ? 0.09 : 0.15;
      }
    } else {
      legL.rotation.x *= 0.82;
      legR.rotation.x *= 0.82;
      armL.rotation.x *= 0.82;
      armR.rotation.x *= 0.82;
      charGroup.rotation.x *= 0.8;
      stepDustCooldown = 0;
    }

    // Gravity
    charVel.y -= 17.5 * dt;
    charPos.y += charVel.y * dt;

    // Pier Deck Floor & Boundaries (16m x 12m)
    let floorY = 0;
    charPos.x = Math.max(-7.7, Math.min(7.7, charPos.x));
    charPos.z = Math.max(-5.7, Math.min(5.7, charPos.z));

    const isPrint3d = physicsMode === 'print3d';
    let contactedEntity = null;

    for (const entity of entities) {
      for (const box of entity.worldBoxes) {
        const expMinX = box.minX - CHAR_RADIUS;
        const expMaxX = box.maxX + CHAR_RADIUS;
        const expMinZ = box.minZ - CHAR_RADIUS;
        const expMaxZ = box.maxZ + CHAR_RADIUS;

        const insideXZ =
          charPos.x > expMinX && charPos.x < expMaxX &&
          charPos.z > expMinZ && charPos.z < expMaxZ;
        if (!insideXZ) continue;

        const overlapY = charPos.y < box.maxY && (charPos.y + CHAR_HEIGHT) > box.minY;
        if (!overlapY) continue;

        contactedEntity = entity;

        // Check step-up / landing on walkable top surface (e.g., bridge, bench, daybed)
        const stepHeight = box.maxY - charPos.y;
        if (box.walkable && stepHeight <= 0.36 && charVel.y <= 0.6) {
          floorY = Math.max(floorY, box.maxY);
          continue;
        }
        if (charPos.y >= box.maxY - 0.16 && charVel.y <= 0) {
          floorY = Math.max(floorY, box.maxY);
          continue;
        }

        // Horizontal AABB push-out along minimum penetration axis
        const penLeft = charPos.x - expMinX;
        const penRight = expMaxX - charPos.x;
        const penFront = charPos.z - expMinZ;
        const penBack = expMaxZ - charPos.z;
        const minPen = Math.min(penLeft, penRight, penFront, penBack);

        if (minPen === penLeft) charPos.x = expMinX;
        else if (minPen === penRight) charPos.x = expMaxX;
        else if (minPen === penFront) charPos.z = expMinZ;
        else charPos.z = expMaxZ;
      }
    }

    if (charPos.y <= floorY) {
      charPos.y = floorY;
      charVel.y = 0;
      isGrounded = true;
      jumpCount = 0;
    }

    if (contactedEntity) {
      const info = contactedEntity.info;
      global.SiamScene3D.highlightCollision(contactedEntity);
      if (isPrint3d) {
        showTelemetry(
          `🖨️ <strong>PRINT 3D MANIFOLD (.py3s):</strong> Watertight Solid ${info.icon} ${info.nameTh} <code>${info.slug}.py3s</code> · 0.20mm PLA Ready (CRC32 ${info.crc32Hex})`,
          'is-print3d'
        );
      } else {
        showTelemetry(
          `🧱 <strong>SOLID CONTACT (.py3s 1:1 Collider):</strong> ${info.icon} ${info.nameTh} <code>${info.slug}.py3s</code> (${(info.totalBytes / 1024).toFixed(1)} KB · CRC32 ${info.crc32Hex})`,
          'is-solid'
        );
      }
    }

    charGroup.position.copy(charPos);
    charGroup.rotation.y = charYaw;

    // Delta-based Follow Camera: preserves user's 360° orbit rotation & scroll zoom!
    if (isFollowCam && orbitControls) {
      const desiredTarget = new THREE.Vector3(charPos.x, charPos.y + 1.05, charPos.z);
      const delta = desiredTarget.sub(orbitControls.target).multiplyScalar(Math.min(1, dt * 12));
      orbitControls.target.add(delta);
      camera.position.add(delta);
    }
  }

  global.SiamCharacter = {
    setPlayMode,
    setVirtualKey,
    warpHome,
    update,
    toggleCamera: () => {
      isFollowCam = !isFollowCam;
      updateCamButtonLabel();
      return isFollowCam;
    },
  };
})(window);
