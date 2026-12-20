import * as THREE from 'three';
import type { PinataPresetId } from '../../../shared/types';
import { createPinataModel } from './PinataFactory';
import { computeBodyBoundingBox } from './pinataHelpers';

const thumbnailCache = new Map<PinataPresetId, string>();

export function getCachedThumbnail(id: PinataPresetId): string | undefined {
  return thumbnailCache.get(id);
}

/**
 * Renders offscreen 3D PNG thumbnails for the given preset IDs in small animation-frame batches
 * using ONE temporary WebGLRenderer, then immediately disposes and releases the WebGL context.
 */
export function generatePresetThumbnails(
  ids: PinataPresetId[],
  onThumbnail: (id: PinataPresetId, dataUrl: string) => void,
): () => void {
  const pending: PinataPresetId[] = [];
  for (const id of ids) {
    const cached = thumbnailCache.get(id);
    if (cached) {
      onThumbnail(id, cached);
    } else {
      pending.push(id);
    }
  }

  if (pending.length === 0) {
    return () => {};
  }

  let cancelled = false;
  let rafId: number | null = null;
  let renderer: THREE.WebGLRenderer | null = null;

  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(220, 220);
    renderer.setPixelRatio(1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
  } catch {
    return () => {};
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 40);

  const hemi = new THREE.HemisphereLight('#fff0d8', '#36231e', 1.15);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight('#ffefd1', 2.4);
  keyLight.position.set(2.8, 4.2, 4.8);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight('#ffdcb0', 1.0);
  fillLight.position.set(-3.2, 1.8, 3.6);
  scene.add(fillLight);

  const rimGold = new THREE.PointLight('#ffb14f', 12, 14, 1.4);
  rimGold.position.set(3.4, 2.2, -2.5);
  scene.add(rimGold);

  const rimWarm = new THREE.PointLight('#e83e8c', 8, 14, 1.5);
  rimWarm.position.set(-3.4, 2.0, -2.5);
  scene.add(rimWarm);

  const cleanup = () => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (renderer) {
      try {
        renderer.dispose();
        renderer.forceContextLoss();
      } catch {
        // Ignore context loss errors
      }
      renderer = null;
    }
  };

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();

  const renderBatch = () => {
    if (cancelled || !renderer) {
      cleanup();
      return;
    }

    const batchCount = Math.min(2, pending.length);
    for (let i = 0; i < batchCount; i++) {
      const id = pending.shift();
      if (!id) break;

      const pinata = createPinataModel(id);
      pinata.root.rotation.y = 0.24;
      scene.add(pinata.root);

      const box = computeBodyBoundingBox(pinata);
      box.getCenter(center);
      box.getSize(size);

      const maxDim = Math.max(size.x, size.y, 1.2);
      const halfFovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);
      const dist = (maxDim * 0.5) / Math.tan(halfFovRad) * 1.22 + size.z * 0.55;

      camera.position.set(center.x, center.y + size.y * 0.04, center.z + dist);
      camera.lookAt(center.x, center.y, center.z);

      renderer.render(scene, camera);
      const dataUrl = renderer.domElement.toDataURL('image/png');

      scene.remove(pinata.root);
      pinata.dispose();

      thumbnailCache.set(id, dataUrl);
      if (!cancelled) {
        onThumbnail(id, dataUrl);
      }
    }

    if (pending.length > 0 && !cancelled) {
      rafId = window.requestAnimationFrame(renderBatch);
    } else {
      cleanup();
    }
  };

  rafId = window.requestAnimationFrame(renderBatch);

  return () => {
    cancelled = true;
    cleanup();
  };
}
