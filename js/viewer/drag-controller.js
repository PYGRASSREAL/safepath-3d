/**
 * SafePath 3D - Live 60 FPS 3DGS Catalog Drag-and-Drop, Floor Repositioning & External .py3s Drop
 */
(function (global) {
  'use strict';

  function createDragController(THREE, ctx) {
    const {
      scene,
      camera,
      controls,
      renderer,
      placedObjectsGroup,
      computeWorldBoxes,
      splatStage,
      spawnSingleEntity,
      removeEntity,
      applyEntityVisualMode,
      updateInspectorPanel,
      runLiveAudit,
      getPlacedEntities,
      getSelectedEntity,
      setSelectedEntity,
      getAppMode,
      getCurrentAudit,
      gumball,
      onDeselect,
    } = ctx;

    const dragTargetRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.56, 36),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide, transparent: true, opacity: 0.88, depthWrite: false })
    );
    dragTargetRing.rotation.x = -Math.PI / 2;
    dragTargetRing.position.set(0, 0.036, 0);
    dragTargetRing.visible = false;
    scene.add(dragTargetRing);

    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const tmpFloorHit = new THREE.Vector3();
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let catalogDrag = null;
    let floorDrag = null;
    let emptyClick = null;
    let dragSeq = 0;

    function clampRoomPos(x, z) {
      return {
        x: Math.max(-5.35, Math.min(5.35, x)),
        z: Math.max(-4.35, Math.min(4.35, z)),
      };
    }

    function screenToFloor(clientX, clientY) {
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect || rect.width < 1 || rect.height < 1) return { x: 0, z: 0 };
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.ray.intersectPlane(floorPlane, tmpFloorHit);
      if (!hit) return clampRoomPos(controls.target.x, controls.target.z);
      return clampRoomPos(hit.x, hit.z);
    }

    function updateDragRingAt(x, z, entity = null) {
      dragTargetRing.position.set(x, 0.036, z);
      if (entity && entity.info?.dimensions) {
        const span = Math.max(0.75, Math.hypot(entity.info.dimensions[0], entity.info.dimensions[2]) * 0.56);
        dragTargetRing.scale.setScalar(span);
      } else {
        dragTargetRing.scale.setScalar(1.0);
      }
      const bc = getCurrentAudit()?.barrierCount ?? 0;
      if (dragTargetRing.material?.color?.setHex) {
        dragTargetRing.material.color.setHex(bc === 0 ? 0x10b981 : (entity?.info?.hazardType ? 0xf87171 : 0x22d3ee));
      }
      dragTargetRing.visible = true;
    }

    function updateEntityPoseLive(entity, rawX, rawZ, yaw = entity.group.rotation.y, showRing = true) {
      if (!entity) return;
      let { x, z } = clampRoomPos(rawX, rawZ);
      if (entity.info?.slug === '16_modular_threshold_ramp') {
        const thr = getPlacedEntities().find(
          (e) => e !== entity && (e.info.slug === '01_raised_door_threshold' || e.info.slug === '02_entry_two_step_stairs')
        );
        if (thr && Math.hypot(x - thr.group.position.x, z - (thr.group.position.z + 0.77)) < 0.92) {
          x = thr.group.position.x;
          z = thr.group.position.z + 0.77;
        }
      }
      x = Number(x.toFixed(2));
      z = Number(z.toFixed(2));
      yaw = Number(yaw.toFixed(3));
      entity.group.position.set(x, 0, z);
      entity.group.rotation.y = yaw;
      if (entity.placement) {
        entity.placement.x = x;
        entity.placement.z = z;
        entity.placement.yaw = yaw;
      }
      const baseBounds = entity.info.bounds || { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] };
      const subBoxes = (entity.info.subBoxes && entity.info.subBoxes.length)
        ? entity.info.subBoxes
        : [{ min: baseBounds.min, max: baseBounds.max, walkable: false }];
      entity.worldBoxes = computeWorldBoxes(subBoxes, baseBounds, x, 0, z, yaw);
      splatStage.syncEntitySplatTransform(entity);
      if (gumball) gumball.syncFromEntity();
      runLiveAudit();
      if (showRing) updateDragRingAt(x, z, entity);
      if (entity === getSelectedEntity()) updateInspectorPanel(entity);
    }

    function rotateEntityLive(entity, deltaRad = Math.PI / 4) {
      if (!entity) return;
      updateEntityPoseLive(
        entity,
        entity.group.position.x,
        entity.group.position.z,
        (entity.group.rotation.y || 0) + deltaRad,
        Boolean(catalogDrag || floorDrag)
      );
      splatStage.triggerFrontSortNow();
    }

    function beginCatalogLiveDrag(item, clientX, clientY) {
      if (catalogDrag) endCatalogLiveDrag(false);
      const hit = screenToFloor(clientX, clientY);
      const drag = {
        id: ++dragSeq,
        item,
        latestX: clientX,
        latestY: clientY,
        yaw: 0,
        entity: null,
        ended: false,
        commitOnEnd: false,
        resolveEnd: null,
      };
      catalogDrag = drag;
      if (gumball) gumball.setHidden(true);
      controls.enabled = false;
      updateDragRingAt(hit.x, hit.z, null);

      (async () => {
        let entity = null;
        try {
          entity = await spawnSingleEntity({
            slug: item.slug, name: item.name, nameTh: item.nameTh, icon: item.icon,
            x: Number(hit.x.toFixed(2)), y: 0, z: Number(hit.z.toFixed(2)), yaw: 0,
          });
        } catch (err) {
          console.warn('Live drag spawn warning:', err);
          if (catalogDrag === drag) {
            catalogDrag = null;
            controls.enabled = true;
            dragTargetRing.visible = false;
            if (gumball) gumball.setHidden(false);
          }
          if (drag.resolveEnd) drag.resolveEnd({ committed: false });
          return;
        }

        drag.entity = entity;
        if (catalogDrag !== drag || (drag.ended && !drag.commitOnEnd)) {
          await removeEntity(entity);
          if (gumball) gumball.setHidden(false);
          if (drag.resolveEnd) drag.resolveEnd({ committed: false });
          return;
        }

        await splatStage.rebuildDropInViewer(getPlacedEntities());
        if (catalogDrag !== drag || (drag.ended && !drag.commitOnEnd)) {
          await removeEntity(entity);
          if (gumball) gumball.setHidden(false);
          if (drag.resolveEnd) drag.resolveEnd({ committed: false });
          return;
        }

        const prevSel = getSelectedEntity();
        setSelectedEntity(entity);
        if (prevSel && prevSel !== entity) applyEntityVisualMode(prevSel);
        getPlacedEntities().forEach(applyEntityVisualMode);
        const latestHit = screenToFloor(drag.latestX, drag.latestY);
        updateEntityPoseLive(entity, latestHit.x, latestHit.z, drag.yaw, !drag.ended);

        if (drag.ended && drag.commitOnEnd) {
          catalogDrag = null;
          controls.enabled = true;
          dragTargetRing.visible = false;
          if (gumball) {
            gumball.setHidden(false);
            gumball.attach(entity);
          }
          updateInspectorPanel(entity);
          splatStage.triggerFrontSortNow();
          if (drag.resolveEnd) drag.resolveEnd({ committed: true, entity, audit: getCurrentAudit() });
        }
      })();
    }

    function updateCatalogLiveDrag(clientX, clientY) {
      if (!catalogDrag) return;
      catalogDrag.latestX = clientX;
      catalogDrag.latestY = clientY;
      const hit = screenToFloor(clientX, clientY);
      if (catalogDrag.entity) {
        updateEntityPoseLive(catalogDrag.entity, hit.x, hit.z, catalogDrag.yaw, true);
      } else {
        updateDragRingAt(hit.x, hit.z, null);
      }
    }

    function endCatalogLiveDrag(commit = true) {
      const drag = catalogDrag;
      if (!drag) return Promise.resolve({ committed: false });
      drag.ended = true;
      drag.commitOnEnd = Boolean(commit);
      controls.enabled = true;
      dragTargetRing.visible = false;

      if (!drag.entity) {
        if (!commit) {
          catalogDrag = null;
          if (gumball) gumball.setHidden(false);
          return Promise.resolve({ committed: false });
        }
        return new Promise((resolve) => { drag.resolveEnd = resolve; });
      }

      catalogDrag = null;
      if (!commit) {
        if (gumball) gumball.setHidden(false);
        return removeEntity(drag.entity).then(() => ({ committed: false }));
      }
      const finalHit = screenToFloor(drag.latestX, drag.latestY);
      updateEntityPoseLive(drag.entity, finalHit.x, finalHit.z, drag.yaw, false);
      if (gumball) {
        gumball.setHidden(false);
        gumball.attach(drag.entity);
      }
      updateInspectorPanel(drag.entity);
      splatStage.triggerFrontSortNow();
      return Promise.resolve({ committed: true, entity: drag.entity, audit: getCurrentAudit() });
    }

    // Capture-phase picking: Gumball handles always take priority over floor drag & OrbitControls
    renderer.domElement.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 || catalogDrag || getAppMode() !== 'design') return;
      if (gumball && gumball.tryBeginDrag(ev)) {
        ev.stopPropagation();
        return;
      }
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(placedObjectsGroup.children, true);
      if (hits.length === 0) {
        emptyClick = { x: ev.clientX, y: ev.clientY };
        return;
      }
      let cur = hits[0].object;
      while (cur && !cur.userData.entity) cur = cur.parent;
      const entity = cur?.userData?.entity;
      if (!entity) return;

      const hitFloor = screenToFloor(ev.clientX, ev.clientY);
      floorDrag = {
        entity,
        startX: ev.clientX,
        startY: ev.clientY,
        moved: false,
        offsetX: entity.group.position.x - hitFloor.x,
        offsetZ: entity.group.position.z - hitFloor.z,
      };
      controls.enabled = false;
    }, true);

    window.addEventListener('pointermove', (ev) => {
      if (!floorDrag) {
        if (!catalogDrag && gumball && !gumball.isDragging()) {
          gumball.updateHover(ev);
        }
        return;
      }
      const dist = Math.hypot(ev.clientX - floorDrag.startX, ev.clientY - floorDrag.startY);
      if (!floorDrag.moved && dist >= 5) {
        floorDrag.moved = true;
        const prev = getSelectedEntity();
        setSelectedEntity(floorDrag.entity);
        if (prev && prev !== floorDrag.entity) applyEntityVisualMode(prev);
        applyEntityVisualMode(floorDrag.entity);
        if (document.body?.classList?.add) document.body.classList.add('is-placing-3dgs');
      }
      if (floorDrag.moved) {
        const hitFloor = screenToFloor(ev.clientX, ev.clientY);
        updateEntityPoseLive(
          floorDrag.entity,
          hitFloor.x + floorDrag.offsetX,
          hitFloor.z + floorDrag.offsetZ,
          floorDrag.entity.group.rotation.y,
          true
        );
      }
    });

    const endFloorDrag = (ev) => {
      if (emptyClick) {
        const moved = Math.hypot((ev?.clientX ?? emptyClick.x) - emptyClick.x, (ev?.clientY ?? emptyClick.y) - emptyClick.y);
        emptyClick = null;
        if (moved < 4 && getSelectedEntity() && ev?.type === 'pointerup' && typeof onDeselect === 'function') {
          onDeselect();
        }
      }
      if (!floorDrag) return;
      const d = floorDrag;
      floorDrag = null;
      controls.enabled = true;
      dragTargetRing.visible = false;
      if (document.body?.classList?.remove) document.body.classList.remove('is-placing-3dgs');
      const prev = getSelectedEntity();
      setSelectedEntity(d.entity);
      if (prev && prev !== d.entity) applyEntityVisualMode(prev);
      applyEntityVisualMode(d.entity);
      updateInspectorPanel(d.entity);
      if (d.moved) splatStage.triggerFrontSortNow();
    };
    window.addEventListener('pointerup', endFloorDrag);
    window.addEventListener('pointercancel', endFloorDrag);

    window.addEventListener('keydown', (ev) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const sel = getSelectedEntity();
      if ((ev.key === 'g' || ev.key === 'G' || ev.key === 'm' || ev.key === 'M') && !catalogDrag && sel && getAppMode() === 'design') {
        if (gumball) gumball.setMode('move');
      } else if (ev.key === 'r' || ev.key === 'R') {
        if (catalogDrag) {
          catalogDrag.yaw += Math.PI / 4;
          if (catalogDrag.entity) rotateEntityLive(catalogDrag.entity, Math.PI / 4);
        } else if (sel && getAppMode() === 'design' && gumball) {
          gumball.setMode('rotate');
        }
      } else if (ev.key === 'Escape') {
        if (catalogDrag) {
          endCatalogLiveDrag(false);
        } else if (sel && typeof onDeselect === 'function') {
          onDeselect();
        }
      } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && sel && getAppMode() === 'design') {
        removeEntity(sel);
      }
    });

    // External .py3s file drag & drop onto exact cursor floor coordinate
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
        const dropPos = screenToFloor(e.clientX, e.clientY);
        const entity = await spawnSingleEntity({ slug, x: Number(dropPos.x.toFixed(2)), y: 0, z: Number(dropPos.z.toFixed(2)), yaw: 0 }, info);
        await splatStage.rebuildDropInViewer(getPlacedEntities());
        setSelectedEntity(entity);
        getPlacedEntities().forEach(applyEntityVisualMode);
        updateInspectorPanel(entity);
        runLiveAudit();
      } catch (err) {
        alert(`Failed to unpack dropped .py3s: ${err.message}`);
      }
    });

    return {
      screenToFloor,
      updateEntityPoseLive,
      rotateEntityLive,
      beginCatalogLiveDrag,
      updateCatalogLiveDrag,
      endCatalogLiveDrag,
    };
  }

  global.SafePathDragController = { createDragController };
})(window);
