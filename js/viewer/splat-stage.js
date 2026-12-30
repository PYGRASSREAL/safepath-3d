/**
 * SafePath 3D - GaussianSplats3D DropInViewer Stage & Dynamic Per-Object Transform Sync
 * Preserves renderOrder=0 (group) / renderOrder=20 (splatMesh) and full float GPU covariances.
 */
(function (global) {
  'use strict';

  function createSplatStage(THREE, G3D, scene, renderer, camera, { getSkyLighting, getPhysicsMode } = {}) {
    const splatHolder = new THREE.Group();
    splatHolder.name = 'splatPipeDropInHolder';
    scene.add(splatHolder);

    let activeSplatViewer = null;
    let splatMountSeq = 0;

    const lastSortCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
    const lastSortCamDir = new THREE.Vector3(0, 0, -1);
    const curCamDir = new THREE.Vector3();
    const tmpDragEuler = new THREE.Euler();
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

    function syncEntitySplatTransform(entity) {
      if (!entity || !activeSplatViewer || entity.splatSceneIndex < 0) return;
      if (typeof activeSplatViewer.getSplatScene !== 'function') return;
      const sc = activeSplatViewer.getSplatScene(entity.splatSceneIndex);
      if (!sc) return;
      sc.position.copy(entity.group.position);
      sc.quaternion.setFromEuler(tmpDragEuler.set(0, entity.group.rotation.y || 0, 0));
      sc.scale.set(1, 1, 1);
      if (typeof sc.updateMatrix === 'function') sc.updateMatrix();
      if (typeof sc.updateMatrixWorld === 'function') sc.updateMatrixWorld(true);
      if (sc.transform && sc.matrixWorld && typeof sc.transform.copy === 'function') {
        sc.transform.copy(sc.matrixWorld);
      }
      const transformsUni = activeSplatViewer.splatMesh?.material?.uniforms?.transforms;
      if (transformsUni && Array.isArray(transformsUni.value) && transformsUni.value[entity.splatSceneIndex]) {
        transformsUni.value[entity.splatSceneIndex].copy(sc.transform);
        activeSplatViewer.splatMesh.material.uniformsNeedUpdate = true;
      }
    }

    async function rebuildDropInViewer(placedEntities) {
      if (!G3D || !global.Py3sSpz) return;
      const mySeq = ++splatMountSeq;
      const valid = placedEntities.filter((e) => e.splatBuffer).slice(0, 32);

      if (valid.length === 0) {
        if (activeSplatViewer) {
          splatHolder.remove(activeSplatViewer);
          try { if (typeof activeSplatViewer.dispose === 'function') activeSplatViewer.dispose(); } catch (_) {}
          activeSplatViewer = null;
        }
        placedEntities.forEach((e) => { e.splatSceneIndex = -1; });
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
              const sky = typeof getSkyLighting === 'function' ? getSkyLighting() : null;
              global.Py3sSpz.installAnalyticSplatSurfaces(THREE, nextViewer, valid, sky);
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
      placedEntities.forEach((e) => { e.splatSceneIndex = -1; });
      valid.forEach((e, idx) => {
        e.splatSceneIndex = idx;
        syncEntitySplatTransform(e);
      });
      const mode = typeof getPhysicsMode === 'function' ? getPhysicsMode() : 'solid';
      splatHolder.visible = mode !== 'print3d';
      lastSortCamPos.set(Infinity, Infinity, Infinity);
      triggerFrontSortNow();
    }

    function setVisible(visible) {
      splatHolder.visible = Boolean(visible);
    }

    function syncPixelRatio(dpr) {
      if (activeSplatViewer && activeSplatViewer.splatMesh) {
        activeSplatViewer.splatMesh.devicePixelRatio = dpr;
      }
    }

    function syncLighting(sunDir, tint) {
      if (activeSplatViewer && global.Py3sSpz?.syncAnalyticSplatLighting) {
        global.Py3sSpz.syncAnalyticSplatLighting(activeSplatViewer, sunDir, tint);
      }
    }

    return {
      rebuildDropInViewer,
      syncEntitySplatTransform,
      triggerFrontSortNow,
      triggerFrontSortIfReady,
      setVisible,
      syncPixelRatio,
      syncLighting,
      getActiveViewer: () => activeSplatViewer,
    };
  }

  global.SafePathSplatStage = { createSplatStage };
})(window);
