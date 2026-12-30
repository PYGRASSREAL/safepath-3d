/**
 * SafePath 3D - Playable 0.76m ADA Wheelchair & 1:1 .py3s Barrier Collision Tester
 * Features:
 *   - Stylized 3D standard ADA wheelchair (width 0.76m, CHAR_RADIUS = 0.38m)
 *     with spinning spoked drive wheels, casters, cushioned seat, push handles, and rider
 *   - Uses event.code (works seamlessly on Thai or English keyboards)
 *   - 1:1 .py3s GLB subBox blocking + ramp step-up (dynamically bridges 01_raised_door_threshold
 *     when 16_modular_threshold_ramp is placed adjacent!)
 *   - Preserves full 360° OrbitControls rotate & scroll zoom in Play Mode
 */
(function (global) {
  'use strict';

  const charGroup = new THREE.Group();
  charGroup.name = 'adaWheelchairTester';

  const frameMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.72 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.82 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x14b8a6, roughness: 0.35, metalness: 0.55 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.65 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.6 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.58 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x3b2f2f, roughness: 0.85 });

  // Build spinning rear drive wheels (outer span = 0.76m exactly!)
  function createDriveWheel(sideSign) {
    const pivot = new THREE.Group();
    pivot.position.set(sideSign * 0.34, 0.30, -0.06);

    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 10, 24), tireMat);
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    pivot.add(tire);

    const pushRim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.014, 8, 22), rimMat);
    pushRim.rotation.y = Math.PI / 2;
    pushRim.position.x = sideSign * 0.035;
    pivot.add(pushRim);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 12), frameMat);
    hub.rotation.z = Math.PI / 2;
    pivot.add(hub);

    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.52, 6), frameMat);
      sp.rotation.x = (Math.PI * i) / 6;
      pivot.add(sp);
    }
    return pivot;
  }

  const wheelL = createDriveWheel(-1);
  const wheelR = createDriveWheel(1);
  charGroup.add(wheelL, wheelR);

  // Front caster wheels
  const casterGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.045, 14);
  casterGeo.rotateZ(Math.PI / 2);
  const casterL = new THREE.Mesh(casterGeo, tireMat);
  casterL.position.set(-0.24, 0.085, 0.36);
  const casterR = casterL.clone();
  casterR.position.x = 0.24;
  charGroup.add(casterL, casterR);

  // Seat, backrest, armrests, footrest, push handles
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.08, 0.48), seatMat);
  seat.position.set(0, 0.46, 0.05);
  seat.castShadow = true;
  charGroup.add(seat);

  const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.46, 0.08), seatMat);
  backrest.position.set(0, 0.72, -0.18);
  backrest.castShadow = true;
  charGroup.add(backrest);

  const footrest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.22), frameMat);
  footrest.position.set(0, 0.14, 0.40);
  charGroup.add(footrest);

  for (const sx of [-0.27, 0.27]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.38), tireMat);
    arm.position.set(sx, 0.67, 0.04);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8), frameMat);
    post.position.set(sx * 0.9, 0.74, -0.22);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 8), tireMat);
    grip.rotation.x = Math.PI / 2;
    grip.position.set(sx * 0.9, 1.01, -0.28);
    charGroup.add(arm, post, grip);
  }

  // Friendly seated rider
  const thighs = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.38), pantsMat);
  thighs.position.set(0, 0.56, 0.12);
  thighs.castShadow = true;
  const shins = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.12), pantsMat);
  shins.position.set(0, 0.34, 0.34);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.42, 0.24), shirtMat);
  torso.position.set(0, 0.80, -0.02);
  torso.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 16), skinMat);
  head.position.set(0, 1.18, 0.0);
  head.castShadow = true;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
  hair.position.set(0, 1.20, -0.02);
  charGroup.add(thighs, shins, torso, head, hair);

  // Subtle wheelchair clearance ring on floor (0.76m diameter indicator)
  const clearanceRing = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.40, 32),
    new THREE.MeshBasicMaterial({ color: 0x2dd4bf, side: THREE.DoubleSide, transparent: true, opacity: 0.5 })
  );
  clearanceRing.rotation.x = -Math.PI / 2;
  clearanceRing.position.y = 0.016;
  charGroup.add(clearanceRing);

  const SPAWN_POS = new THREE.Vector3(0, 0, 3.8);
  const charPos = SPAWN_POS.clone();
  const charVel = new THREE.Vector3();
  let charYaw = Math.PI; // Facing -Z straight into the room!
  let isPlayMode = false;
  let isFollowCam = true;
  let isGrounded = true;
  let bannerTimer = 0;

  const CHAR_RADIUS = 0.38; // 0.76m standard ADA wheelchair width!
  const CHAR_HEIGHT = 1.40;

  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;

  let attachedToScene = false;
  function ensureAttached() {
    if (!attachedToScene && global.SafePathScene3D && global.SafePathScene3D.scene) {
      global.SafePathScene3D.scene.add(charGroup);
      attachedToScene = true;
    }
  }

  const keys = { w: false, a: false, s: false, d: false, shift: false };
  const activeParticleBursts = [];
  let rollSparkCooldown = 0;
  let spaceFlashTimer = null;

  const sparkTexture = (() => {
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 48;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(24, 24, 1, 24, 24, 22);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(94,234,212,0.9)');
    grad.addColorStop(1, 'rgba(20,184,166,0)');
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

  function spawnParticleBurst(x, y, z, count = 10, isPulse = false) {
    const sc = global.SafePathScene3D && global.SafePathScene3D.scene;
    if (!sc) return;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const cTeal = new THREE.Color(0x2dd4bf);
    const cGold = new THREE.Color(0xfbbf24);

    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const rad = isPulse ? 0.35 : 0.25 + Math.random() * 0.14;
      pos[i * 3] = x + Math.cos(ang) * rad;
      pos[i * 3 + 1] = y + (isPulse ? 0.12 : 0.05);
      pos[i * 3 + 2] = z + Math.sin(ang) * rad;

      const spd = isPulse ? 1.15 : 0.42;
      vel[i * 3] = Math.cos(ang) * spd;
      vel[i * 3 + 1] = isPulse ? 1.35 : 0.48;
      vel[i * 3 + 2] = Math.sin(ang) * spd;

      const pick = i % 2 === 0 ? cTeal : cGold;
      col[i * 3] = pick.r;
      col[i * 3 + 1] = pick.g;
      col[i * 3 + 2] = pick.b;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: isPulse ? 0.20 : 0.11,
      map: sparkTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geo, mat);
    sc.add(points);

    let ring = null;
    if (isPulse) {
      ring = new THREE.Mesh(
        new THREE.RingGeometry(0.24, 0.36, 24),
        new THREE.MeshBasicMaterial({ color: 0x2dd4bf, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, y + 0.04, z);
      sc.add(ring);
    }

    activeParticleBursts.push({ points, geo, mat, vel, ring, count, life: 0, maxLife: isPulse ? 0.55 : 0.32 });
  }

  function updateParticles(dt) {
    const sc = global.SafePathScene3D && global.SafePathScene3D.scene;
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
        b.vel[k * 3 + 1] -= 3.8 * dt;
      }
      posAttr.needsUpdate = true;
      b.mat.opacity = 1.0 - t;
      if (b.ring) {
        const s = 1 + t * 2.2;
        b.ring.scale.set(s, s, 1);
        b.ring.material.opacity = (1.0 - t) * 0.78;
      }
    }
  }

  // Space triggers a quick hop/curb-pop test (realistic curb boost feedback)
  function handleCurbPop() {
    if (!isPlayMode || !isGrounded) return;
    charVel.y = 4.2;
    isGrounded = false;
    spawnParticleBurst(charPos.x, charPos.y, charPos.z, 14, true);
    syncKeyVisual('space', true);
    clearTimeout(spaceFlashTimer);
    spaceFlashTimer = setTimeout(() => syncKeyVisual('space', false), 170);
  }

  function snapCameraToChair(camera, orbitControls) {
    if (!camera || !orbitControls) return;
    orbitControls.target.set(charPos.x, charPos.y + 0.85, charPos.z);
    camera.position.set(charPos.x + 0.2, charPos.y + 3.4, charPos.z + 5.2);
    orbitControls.update();
  }

  function updateCamButtonLabel() {
    const btn = document.getElementById('btn-cam-toggle');
    if (btn) btn.textContent = isFollowCam ? '📷 Follow (C)' : '📷 Free (C)';
  }

  function warpHome() {
    charPos.copy(SPAWN_POS);
    charVel.set(0, 0, 0);
    charYaw = Math.PI;
    isGrounded = true;
    charGroup.position.copy(charPos);
    charGroup.rotation.y = charYaw;
    spawnParticleBurst(charPos.x, charPos.y, charPos.z, 12, true);
    if (global.SafePathScene3D) {
      snapCameraToChair(global.SafePathScene3D.camera, global.SafePathScene3D.controls);
    }
  }

  window.addEventListener('blur', clearAllKeys);

  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!isPlayMode) return;
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': keys.w = true; syncKeyVisual('w', true); break;
      case 'KeyS': case 'ArrowDown': keys.s = true; syncKeyVisual('s', true); break;
      case 'KeyA': case 'ArrowLeft': keys.a = true; syncKeyVisual('a', true); break;
      case 'KeyD': case 'ArrowRight': keys.d = true; syncKeyVisual('d', true); break;
      case 'ShiftLeft': case 'ShiftRight': keys.shift = true; syncKeyVisual('shift', true); break;
      case 'Space': e.preventDefault(); handleCurbPop(); break;
      case 'KeyC': isFollowCam = !isFollowCam; updateCamButtonLabel(); break;
      case 'KeyH': warpHome(); break;
      default: break;
    }
  });

  window.addEventListener('keyup', (e) => {
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': keys.w = false; syncKeyVisual('w', false); break;
      case 'KeyS': case 'ArrowDown': keys.s = false; syncKeyVisual('s', false); break;
      case 'KeyA': case 'ArrowLeft': keys.a = false; syncKeyVisual('a', false); break;
      case 'KeyD': case 'ArrowRight': keys.d = false; syncKeyVisual('d', false); break;
      case 'ShiftLeft': case 'ShiftRight': keys.shift = false; syncKeyVisual('shift', false); break;
      default: break;
    }
  });

  function setVirtualKey(k, pressed) {
    if (k === 'space') {
      if (pressed) handleCurbPop();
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
    bannerTimer = 1.05;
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
      snapCameraToChair(camera, orbitControls);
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

    if (!isPlayMode) return;

    let moveX = 0;
    let moveZ = 0;
    if (keys.w) moveZ -= 1;
    if (keys.s) moveZ += 1;
    if (keys.a) moveX -= 1;
    if (keys.d) moveX += 1;

    const speed = keys.shift ? 4.4 : 2.8;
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

      const stepDist = speed * dt;
      charPos.x += worldMove.x * stepDist;
      charPos.z += worldMove.z * stepDist;

      const targetYaw = Math.atan2(worldMove.x, worldMove.z);
      let diff = targetYaw - charYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      charYaw += diff * Math.min(1, dt * 11);

      // Spin rear wheels & casters physically matching travel distance
      const dTheta = stepDist / 0.28;
      wheelL.rotation.x += dTheta;
      wheelR.rotation.x += dTheta;
      casterL.rotation.x += stepDist / 0.085;
      casterR.rotation.x += stepDist / 0.085;

      rollSparkCooldown -= dt;
      if (isGrounded && rollSparkCooldown <= 0) {
        spawnParticleBurst(charPos.x, charPos.y, charPos.z, keys.shift ? 6 : 3, false);
        rollSparkCooldown = keys.shift ? 0.11 : 0.18;
      }
    } else {
      rollSparkCooldown = 0;
    }

    // Gravity
    charVel.y -= 16.5 * dt;
    charPos.y += charVel.y * dt;

    // Room floor boundaries (12m x 10m interior)
    let floorY = 0;
    charPos.x = Math.max(-5.55, Math.min(5.55, charPos.x));
    charPos.z = Math.max(-4.55, Math.min(4.55, charPos.z));

    const ramps = entities.filter((e) => e.info.slug === '16_modular_threshold_ramp');
    const isPrint3d = physicsMode === 'print3d';
    let blockedEntity = null;
    let rampEntity = null;

    for (const entity of entities) {
      const isThreshold = entity.info.slug === '01_raised_door_threshold';
      const bridgedByRamp = isThreshold && ramps.some(
        (r) => Math.hypot(r.group.position.x - entity.group.position.x, r.group.position.z - entity.group.position.z) <= 1.45
      );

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

        const stepHeight = box.maxY - charPos.y;
        const canRollOver = (box.walkable || bridgedByRamp) && stepHeight <= 0.18 && charVel.y <= 0.6;
        if (canRollOver) {
          floorY = Math.max(floorY, box.maxY);
          rampEntity = entity;
          continue;
        }
        if (charPos.y >= box.maxY - 0.14 && charVel.y <= 0) {
          floorY = Math.max(floorY, box.maxY);
          continue;
        }

        // Solid horizontal 1:1 AABB push-out
        blockedEntity = entity;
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
    }

    if (blockedEntity) {
      const info = blockedEntity.info;
      global.SafePathScene3D.highlightCollision(blockedEntity);
      if (isPrint3d) {
        showTelemetry(
          `🖨️ <strong>PRINT 3D MANIFOLD (.py3s):</strong> ${info.icon} ${info.nameTh} · 0.20mm PLA Ready (CRC32 ${info.crc32Hex})`,
          'is-print3d'
        );
      } else {
        showTelemetry(
          `🚧 <strong>BARRIER HIT (.py3s 1:1 Collider):</strong> ${info.icon} ${info.nameTh} blocks 0.76m wheelchair! <code>${info.slug}.py3s</code>`,
          'is-hazard'
        );
      }
    } else if (rampEntity) {
      const info = rampEntity.info;
      showTelemetry(
        `✅ <strong>RAMP / ACCESSIBLE SURFACE (.py3s):</strong> Rolling safely across ${info.icon} ${info.nameTh}!`,
        'is-safe'
      );
    }

    charGroup.position.copy(charPos);
    charGroup.rotation.y = charYaw;

    // Delta-based Follow Camera: preserves user's 360° orbit rotation & scroll zoom!
    if (isFollowCam && orbitControls) {
      const desiredTarget = new THREE.Vector3(charPos.x, charPos.y + 0.85, charPos.z);
      const delta = desiredTarget.sub(orbitControls.target).multiplyScalar(Math.min(1, dt * 11));
      orbitControls.target.add(delta);
      camera.position.add(delta);
    }
  }

  global.SafePathCharacter = {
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
