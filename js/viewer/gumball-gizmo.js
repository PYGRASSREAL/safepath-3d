/**
 * SafePath 3D - Self-Contained 2-Mode 3D Gumball Gizmo (Move & Rotate ONLY — NO Scale)
 * Renders in a second-pass overlayScene after clearDepth() so handles never clip inside 3DGS.
 */
(function (global) {
  'use strict';

  const HANDLE_COLORS = {
    x: { base: 0xef4444, hover: 0xfca5a5, active: 0xfde047 },
    z: { base: 0x3b82f6, hover: 0x93c5fd, active: 0xfde047 },
    xz: { base: 0x22d3ee, hover: 0x67e8f9, active: 0xfde047, centerBase: 0xf8fafc, baseOp: 0.40, hoverOp: 0.72, activeOp: 0.80 },
    rotY: { base: 0x10b981, hover: 0x5eead4, active: 0xfacc15, knobBase: 0x2dd4bf },
  };

  function createGumball(THREE, ctx) {
    const {
      camera,
      controls,
      renderer,
      onTransformPose,
      onDragEnd,
      onModeChange,
    } = ctx || {};

    const overlayScene = new THREE.Scene();
    const rootGroup = new THREE.Group();
    rootGroup.name = 'safePathGumballRoot';
    rootGroup.visible = false;
    overlayScene.add(rootGroup);

    const makeMat = (color, opacity = 0.96, extra = {}) => new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthTest: false,
      depthWrite: false,
      fog: false,
      ...extra,
    });

    const hitMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      colorWrite: false,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const moveGroup = new THREE.Group();
    moveGroup.name = 'gumballMoveGroup';
    rootGroup.add(moveGroup);

    const rotateGroup = new THREE.Group();
    rotateGroup.name = 'gumballRotateGroup';
    rotateGroup.visible = false;
    rootGroup.add(rotateGroup);

    const moveHitTargets = [];
    const rotateHitTargets = [];
    const handleVisuals = { x: [], z: [], xz: [], rotY: [] };

    function tagHit(mesh, handle, bucket) {
      mesh.userData.gumballHandle = handle;
      mesh.renderOrder = 9992;
      bucket.push(mesh);
      return mesh;
    }

    function registerVisual(handle, mesh, kind = 'solid') {
      mesh.renderOrder = 9991;
      handleVisuals[handle].push({ mesh, kind });
      return mesh;
    }

    // --- Move Group (X, Z arrows + XZ floor pad ONLY; NO Y lift, NO Scale) ---
    const xMat = makeMat(HANDLE_COLORS.x.base, 0.96);
    const xShaft = registerVisual('x', new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.96, 12), xMat));
    xShaft.position.set(0.48, 0, 0);
    xShaft.rotation.z = -Math.PI / 2;
    const xCone = registerVisual('x', new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.26, 16), xMat));
    xCone.position.set(1.06, 0, 0);
    xCone.rotation.z = -Math.PI / 2;
    const xHit = tagHit(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.04, 10), hitMat), 'x', moveHitTargets);
    xHit.position.set(0.74, 0, 0);
    xHit.rotation.z = -Math.PI / 2;
    moveGroup.add(xShaft, xCone, xHit);

    const zMat = makeMat(HANDLE_COLORS.z.base, 0.96);
    const zShaft = registerVisual('z', new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.96, 12), zMat));
    zShaft.position.set(0, 0, 0.48);
    zShaft.rotation.x = Math.PI / 2;
    const zCone = registerVisual('z', new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.26, 16), zMat));
    zCone.position.set(0, 0, 1.06);
    zCone.rotation.x = Math.PI / 2;
    const zHit = tagHit(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.04, 10), hitMat), 'z', moveHitTargets);
    zHit.position.set(0, 0, 0.74);
    zHit.rotation.x = Math.PI / 2;
    moveGroup.add(zShaft, zCone, zHit);

    const xzPadMat = makeMat(HANDLE_COLORS.xz.base, HANDLE_COLORS.xz.baseOp, { side: THREE.DoubleSide });
    const xzPad = registerVisual('xz', new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), xzPadMat), 'pad');
    xzPad.position.set(0.38, 0, 0.38);
    xzPad.rotation.x = -Math.PI / 2;
    const xzOutline = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0.22, 0, 0.22),
        new THREE.Vector3(0.54, 0, 0.22),
        new THREE.Vector3(0.54, 0, 0.54),
        new THREE.Vector3(0.22, 0, 0.54),
      ]),
      new THREE.LineBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false })
    );
    xzOutline.renderOrder = 9992;
    const centerPivot = registerVisual('xz', new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 14), makeMat(HANDLE_COLORS.xz.centerBase, 0.98)), 'center');
    centerPivot.renderOrder = 9993;
    const xzPadHit = tagHit(new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), hitMat), 'xz', moveHitTargets);
    xzPadHit.position.set(0.38, 0, 0.38);
    xzPadHit.rotation.x = -Math.PI / 2;
    const centerHit = tagHit(new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 12), hitMat), 'xz', moveHitTargets);
    moveGroup.add(xzPad, xzOutline, centerPivot, xzPadHit, centerHit);

    // --- Rotate Group (Smooth 360° Y-Axis Ring ONLY) ---
    const rotMat = makeMat(HANDLE_COLORS.rotY.base, 0.96);
    const rotRing = registerVisual('rotY', new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.032, 12, 64), rotMat), 'ring');
    rotRing.rotation.x = Math.PI / 2;
    const rotRingHit = tagHit(new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.20, 10, 40), hitMat), 'rotY', rotateHitTargets);
    rotRingHit.rotation.x = Math.PI / 2;
    rotateGroup.add(rotRing, rotRingHit);

    const tickMat = new THREE.LineBasicMaterial({
      color: 0x94a3b8, transparent: true, opacity: 0.75, depthTest: false, depthWrite: false,
    });
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const sx = Math.sin(ang);
      const cz = Math.cos(ang);
      const tick = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(sx * 0.92, 0, cz * 0.92),
          new THREE.Vector3(sx * 1.08, 0, cz * 1.08),
        ]),
        tickMat
      );
      tick.renderOrder = 9991;
      rotateGroup.add(tick);
    }

    const yawIndicator = new THREE.Group();
    yawIndicator.name = 'gumballYawIndicator';
    const headingLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, 1.08),
      ]),
      new THREE.LineBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false })
    );
    headingLine.renderOrder = 9992;
    const knobMat = makeMat(HANDLE_COLORS.rotY.knobBase, 0.98);
    const knobMesh = registerVisual('rotY', new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 14), knobMat), 'knob');
    knobMesh.position.set(0, 0, 1.08);
    const knobHit = tagHit(new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), hitMat), 'rotY', rotateHitTargets);
    knobHit.position.set(0, 0, 1.08);
    yawIndicator.add(headingLine, knobMesh, knobHit);
    rotateGroup.add(yawIndicator);

    const rotCenterDot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 12), makeMat(0xf8fafc, 0.96));
    rotCenterDot.renderOrder = 9993;
    rotateGroup.add(rotCenterDot);

    let mode = 'move';
    let attachedEntity = null;
    let hidden = false;
    let hoveredHandle = null;
    let dragState = null;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const dragPlane = new THREE.Plane();
    const upVec = new THREE.Vector3(0, 1, 0);
    const tmpHit = new THREE.Vector3();

    function getCenterY(entity) {
      if (!entity) return 0.5;
      const dimH = entity.info?.dimensions?.[1];
      const bounds = entity.info?.bounds;
      const h = Number.isFinite(dimH)
        ? dimH
        : (bounds ? (bounds.max[1] - bounds.min[1]) : 1.0);
      return Math.max(0.28, Math.min(1.15, h * 0.52));
    }

    function applyVisualStates() {
      const activeHandle = dragState?.handle || null;
      ['x', 'z', 'xz', 'rotY'].forEach((handle) => {
        const cfg = HANDLE_COLORS[handle];
        const isActive = activeHandle === handle;
        const isHover = !isActive && hoveredHandle === handle;
        for (const { mesh, kind } of handleVisuals[handle]) {
          if (!mesh.material?.color?.setHex) continue;
          if (kind === 'pad') {
            mesh.material.color.setHex(isActive ? cfg.active : (isHover ? cfg.hover : cfg.base));
            mesh.material.opacity = isActive ? cfg.activeOp : (isHover ? cfg.hoverOp : cfg.baseOp);
          } else if (kind === 'center') {
            mesh.material.color.setHex(isActive ? cfg.active : (isHover ? cfg.hover : cfg.centerBase));
          } else if (kind === 'knob') {
            mesh.material.color.setHex(isActive ? cfg.active : (isHover ? cfg.hover : cfg.knobBase));
          } else {
            mesh.material.color.setHex(isActive ? cfg.active : (isHover ? cfg.hover : cfg.base));
          }
        }
      });
    }

    function setReadout(text) {
      const el = typeof document !== 'undefined' ? document.getElementById('gumball-readout') : null;
      if (!el) return;
      if (!text) {
        el.classList.remove('is-visible');
        return;
      }
      el.textContent = text;
      el.classList.add('is-visible');
    }

    function isVisible() {
      return Boolean(attachedEntity && !hidden && rootGroup.visible);
    }

    function syncVisibility() {
      rootGroup.visible = Boolean(attachedEntity && !hidden);
      moveGroup.visible = mode === 'move';
      rotateGroup.visible = mode === 'rotate';
    }

    function syncFromEntity() {
      if (!attachedEntity) return;
      const cy = getCenterY(attachedEntity);
      rootGroup.position.set(
        attachedEntity.group.position.x || 0,
        cy,
        attachedEntity.group.position.z || 0
      );
      yawIndicator.rotation.y = attachedEntity.group.rotation.y || 0;
      if (typeof rootGroup.updateMatrixWorld === 'function') rootGroup.updateMatrixWorld(true);
    }

    function setMode(nextMode) {
      if (nextMode !== 'move' && nextMode !== 'rotate') return;
      if (mode === nextMode) {
        syncVisibility();
        return;
      }
      mode = nextMode;
      hoveredHandle = null;
      if (renderer?.domElement?.style) renderer.domElement.style.cursor = '';
      syncVisibility();
      applyVisualStates();
      if (typeof onModeChange === 'function') onModeChange(mode);
    }

    function finishDrag() {
      if (!dragState) return;
      dragState = null;
      if (controls) controls.enabled = true;
      if (renderer?.domElement?.style) renderer.domElement.style.cursor = '';
      if (document.body?.classList?.remove) document.body.classList.remove('is-placing-3dgs');
      setReadout('');
      applyVisualStates();
      if (typeof onDragEnd === 'function') onDragEnd();
    }

    function attach(entity) {
      const sameEntity = entity && entity === attachedEntity;
      attachedEntity = entity || null;
      if (!sameEntity && dragState) finishDrag();
      syncVisibility();
      if (attachedEntity) {
        syncFromEntity();
        updateScale(camera);
      } else {
        hoveredHandle = null;
        if (renderer?.domElement?.style) renderer.domElement.style.cursor = '';
        setReadout('');
      }
      applyVisualStates();
    }

    function setHidden(nextHidden) {
      hidden = Boolean(nextHidden);
      if (hidden && dragState) finishDrag();
      syncVisibility();
      if (hidden) {
        hoveredHandle = null;
        if (renderer?.domElement?.style) renderer.domElement.style.cursor = '';
        setReadout('');
      } else if (attachedEntity) {
        syncFromEntity();
        updateScale(camera);
      }
    }

    function updateScale(activeCam) {
      if (!isVisible() || !activeCam) return;
      const dist = activeCam.position.distanceTo(rootGroup.position);
      const scaleVal = Math.max(0.55, Math.min(2.6, dist * 0.14));
      if (typeof rootGroup.scale.setScalar === 'function') {
        rootGroup.scale.setScalar(scaleVal);
      } else {
        rootGroup.scale.set(scaleVal, scaleVal, scaleVal);
      }
      if (typeof rootGroup.updateMatrixWorld === 'function') rootGroup.updateMatrixWorld(true);
    }

    function setPointerFromEvent(ev) {
      const rect = renderer?.domElement?.getBoundingClientRect?.();
      if (!rect || rect.width < 1 || rect.height < 1) return false;
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      return true;
    }

    function pickHandle(ev) {
      if (!isVisible() || !setPointerFromEvent(ev)) return null;
      if (typeof rootGroup.updateMatrixWorld === 'function') rootGroup.updateMatrixWorld(true);
      raycaster.setFromCamera(pointer, camera);
      const targets = mode === 'move' ? moveHitTargets : rotateHitTargets;
      const hits = raycaster.intersectObjects(targets, false);
      if (!hits.length) return null;
      return hits[0].object?.userData?.gumballHandle || null;
    }

    function intersectDragPlane(ev, planeY) {
      if (!setPointerFromEvent(ev)) return null;
      raycaster.setFromCamera(pointer, camera);
      dragPlane.set(upVec, -planeY);
      return raycaster.ray.intersectPlane(dragPlane, tmpHit);
    }

    function tryBeginDrag(ev) {
      if (!ev || ev.button !== 0 || !isVisible()) return false;
      const handle = pickHandle(ev);
      if (!handle) return false;

      const planeY = getCenterY(attachedEntity);
      const hit = intersectDragPlane(ev, planeY);
      if (!hit) return false;

      const startX = attachedEntity.group.position.x || 0;
      const startZ = attachedEntity.group.position.z || 0;
      const startYaw = attachedEntity.group.rotation.y || 0;

      dragState = {
        entity: attachedEntity,
        handle,
        planeY,
        startHitX: hit.x,
        startHitZ: hit.z,
        startEntityX: startX,
        startEntityZ: startZ,
        startYaw,
        startAngle: Math.atan2(hit.x - startX, hit.z - startZ),
      };
      hoveredHandle = handle;
      if (controls) controls.enabled = false;
      if (typeof ev.preventDefault === 'function') ev.preventDefault();
      if (document.body?.classList?.add) document.body.classList.add('is-placing-3dgs');
      if (renderer?.domElement?.style) renderer.domElement.style.cursor = 'grabbing';
      applyVisualStates();

      if (handle === 'rotY') {
        const deg = ((Math.round((startYaw * 180) / Math.PI) % 360) + 360) % 360;
        setReadout(`↻ Rotate · ${deg}° (กด Shift ล็อกทีละ 15°)`);
      } else {
        setReadout(`✥ Gumball · X: ${startX.toFixed(2)}m · Z: ${startZ.toFixed(2)}m`);
      }
      return true;
    }

    function updateHover(ev) {
      if (dragState || !isVisible()) {
        if (hoveredHandle) {
          hoveredHandle = null;
          applyVisualStates();
        }
        return false;
      }
      const nextHover = pickHandle(ev);
      if (nextHover !== hoveredHandle) {
        hoveredHandle = nextHover;
        applyVisualStates();
      }
      if (renderer?.domElement?.style) {
        renderer.domElement.style.cursor = hoveredHandle ? 'grab' : '';
      }
      return Boolean(hoveredHandle);
    }

    global.addEventListener('pointermove', (ev) => {
      if (!dragState) return;
      const hit = intersectDragPlane(ev, dragState.planeY);
      if (!hit) return;

      const { entity, handle, startHitX, startHitZ, startEntityX, startEntityZ, startYaw, startAngle } = dragState;
      let nextX = startEntityX;
      let nextZ = startEntityZ;
      let nextYaw = startYaw;

      if (handle === 'x') {
        nextX = startEntityX + (hit.x - startHitX);
      } else if (handle === 'z') {
        nextZ = startEntityZ + (hit.z - startHitZ);
      } else if (handle === 'xz') {
        nextX = startEntityX + (hit.x - startHitX);
        nextZ = startEntityZ + (hit.z - startHitZ);
      } else if (handle === 'rotY') {
        const curAngle = Math.atan2(hit.x - startEntityX, hit.z - startEntityZ);
        nextYaw = startYaw + (curAngle - startAngle);
        if (ev.shiftKey) {
          const step = Math.PI / 12;
          nextYaw = Math.round(nextYaw / step) * step;
        }
      }

      if (typeof onTransformPose === 'function') {
        onTransformPose(entity, nextX, nextZ, nextYaw, false);
      }
      syncFromEntity();

      if (handle === 'rotY') {
        const deg = ((Math.round((entity.group.rotation.y * 180) / Math.PI) % 360) + 360) % 360;
        setReadout(`↻ Rotate · ${deg}° (กด Shift ล็อกทีละ 15°)`);
      } else {
        setReadout(`✥ Gumball · X: ${entity.group.position.x.toFixed(2)}m · Z: ${entity.group.position.z.toFixed(2)}m`);
      }
    });

    global.addEventListener('pointerup', finishDrag);
    global.addEventListener('pointercancel', finishDrag);

    return {
      overlayScene,
      attach,
      syncFromEntity,
      setMode,
      getMode: () => mode,
      setHidden,
      isVisible,
      isDragging: () => Boolean(dragState),
      tryBeginDrag,
      updateHover,
      updateScale,
    };
  }

  global.SafePathGumball = { createGumball };
})(window);
