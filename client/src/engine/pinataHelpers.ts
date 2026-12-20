import * as THREE from 'three';
import { createCrepeMaps, getCardboardMaterial } from './CrepeTexture';

export interface StreamerRibbon {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
  phase: number;
  length: number;
}

export interface DetachedPieceSpawn {
  mesh: THREE.Object3D;
  worldPos: THREE.Vector3;
  worldQuat: THREE.Quaternion;
  worldScale: THREE.Vector3;
  color: string;
}

export interface PeeledFringeSpawn {
  worldPos: THREE.Vector3;
  color: string;
}

export interface DetachablePart {
  mesh: THREE.Object3D;
  detachAtStage: 1 | 2 | 3 | 4;
  stumpMesh?: THREE.Object3D;
  color: string;
  detached: boolean;
}

export interface PeelableFringePool {
  inst: THREE.InstancedMesh;
  color: string;
  aliveIndices: number[];
}

export interface BuiltPinata {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  damageGroup: THREE.Group;
  streamers: StreamerRibbon[];
  palette: string[];
  hitRadius: number;
  /** Y offset from center of mass up to rope knot */
  ropeAttachY: number;
  /** Updates visual damage stage 0..4 and returns newly detached real 3D meshes */
  setDamageStage: (stage: 0 | 1 | 2 | 3 | 4) => DetachedPieceSpawn[];
  /** Strips random perimeter crepe fringes on each hit */
  peelRandomFringes: (count: number) => PeeledFringeSpawn[];
  dispose: () => void;
}

const paintedMaterialCache = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Draws crisp 2D canvas details (e.g. web lines, chest spider, "2026" sash)
 * and pairs them with a crepe-paper normal/roughness map for tactile relief.
 */
export function createPaintedCrepeMaterial(
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  baseColorHex: string,
  seed: number,
  options?: { size?: number; rows?: number; metallic?: boolean },
): THREE.MeshStandardMaterial {
  const size = options?.size ?? 512;
  const rows = options?.rows ?? 16;
  const metallic = Boolean(options?.metallic);
  const cacheKey = `${baseColorHex}|${seed}|${size}|${rows}|${metallic}`;
  const cached = paintedMaterialCache.get(cacheKey);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseColorHex;
  ctx.fillRect(0, 0, size, size);
  draw(ctx, size);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const { normalMap, roughnessMap } = createCrepeMaps([baseColorHex], {
    rows,
    size: 256,
    seed,
  });

  const mat = new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap,
    roughness: metallic ? 0.38 : 0.82,
    metalness: metallic ? 0.48 : 0.04,
  });
  paintedMaterialCache.set(cacheKey, mat);
  return mat;
}

/**
 * Computes a tight bounding box around the piñata body (excluding swaying streamer ribbons)
 * with subtle bottom padding so every preset auto-frames cleanly in previews and thumbnails.
 */
export function computeBodyBoundingBox(pinata: BuiltPinata): THREE.Box3 {
  const streamerSet = new Set<THREE.Object3D>(pinata.streamers.map((s) => s.mesh));
  const box = new THREE.Box3();
  const childBox = new THREE.Box3();

  pinata.root.updateMatrixWorld(true);
  pinata.bodyGroup.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    if (!obj.visible) return;
    if (streamerSet.has(obj)) return;
    // Skip hidden damage overlays
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (!cur.visible) return;
      if (cur === pinata.damageGroup) return;
      cur = cur.parent;
    }
    childBox.setFromObject(obj);
    if (!childBox.isEmpty()) {
      box.union(childBox);
    }
  });

  if (box.isEmpty()) {
    box.set(new THREE.Vector3(-1.2, -1.2, -0.6), new THREE.Vector3(1.2, 1.2, 0.6));
  } else {
    box.min.y -= 0.25;
  }
  return box;
}

export function createStreamerCluster(
  anchor: THREE.Vector3,
  colors: string[],
  count: number,
  lengthRange: [number, number],
  spreadX = 0.22,
): { group: THREE.Group; ribbons: StreamerRibbon[] } {
  const group = new THREE.Group();
  group.position.copy(anchor);
  const ribbons: StreamerRibbon[] = [];

  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : (i / (count - 1) - 0.5) * 2;
    const len = lengthRange[0] + (((i * 37) % 100) / 100) * (lengthRange[1] - lengthRange[0]);
    const width = 0.085 + (i % 3) * 0.015;
    const geom = new THREE.PlaneGeometry(width, len, 1, 9);
    geom.translate(0, -len / 2, 0);

    const mat = new THREE.MeshStandardMaterial({
      color: colors[i % colors.length],
      roughness: 0.78,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(t * spreadX, 0, ((i % 3) - 1) * 0.07);
    mesh.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.28 + t * 0.35;
    mesh.rotation.z = t * 0.12;
    mesh.castShadow = true;

    const posAttr = geom.attributes.position as THREE.BufferAttribute;
    const basePositions = new Float32Array(posAttr.array.length);
    basePositions.set(posAttr.array as Float32Array);

    group.add(mesh);
    ribbons.push({
      mesh,
      basePositions,
      phase: i * 1.13 + anchor.x * 2.1,
      length: len,
    });
  }

  return { group, ribbons };
}

export function createPerimeterFringes(
  shape: THREE.Shape,
  colorHex: string,
  depth: number,
  sampleCount: number,
  offsetX = 0,
  offsetY = 0,
): { mesh: THREE.InstancedMesh; pool: PeelableFringePool } {
  const pts = shape.getSpacedPoints(sampleCount);
  const tabGeom = new THREE.PlaneGeometry(0.115, 0.135);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.86,
    side: THREE.DoubleSide,
  });

  const total = pts.length * 2;
  const inst = new THREE.InstancedMesh(tabGeom, mat, total);
  const dummy = new THREE.Object3D();
  const aliveIndices: number[] = [];
  let idx = 0;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const next = pts[(i + 1) % pts.length];
    const angle = Math.atan2(next.y - p.y, next.x - p.x);
    const nx = Math.sin(angle);
    const ny = -Math.cos(angle);

    for (const zSign of [-1, 1]) {
      const jitter = ((i * 19 + (zSign > 0 ? 7 : 3)) % 10) / 10;
      dummy.position.set(
        p.x + offsetX + nx * (0.02 + jitter * 0.032),
        p.y + offsetY + ny * (0.02 + jitter * 0.032),
        zSign * (depth * 0.45) + (jitter - 0.5) * 0.05,
      );
      dummy.rotation.set(
        (jitter - 0.5) * 0.45,
        (jitter - 0.5) * 0.55,
        angle + (jitter - 0.5) * 0.4,
      );
      const s = 0.8 + jitter * 0.45;
      dummy.scale.set(s, s, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      aliveIndices.push(idx);
      idx++;
    }
  }
  inst.instanceMatrix.needsUpdate = true;

  return {
    mesh: inst,
    pool: { inst, color: colorHex, aliveIndices },
  };
}

/** Creates a jagged corrugated-cardboard scar + hollow dark cavity + optional peeking candies */
export function createCardboardStump(
  radius: number,
  withCandies = false,
  palette: string[] = ['#E5A91A', '#D91E63', '#1E6FA8'],
): THREE.Group {
  const group = new THREE.Group();
  const kraftMat = getCardboardMaterial();
  const hollowMat = new THREE.MeshStandardMaterial({
    color: '#12080e',
    roughness: 1,
    side: THREE.DoubleSide,
  });

  const outerShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const j = 0.78 + (((i * 29) % 10) / 10) * 0.42;
    const x = Math.cos(a) * radius * j;
    const y = Math.sin(a) * radius * j;
    if (i === 0) outerShape.moveTo(x, y);
    else outerShape.lineTo(x, y);
  }
  outerShape.closePath();

  const rim = new THREE.Mesh(new THREE.ShapeGeometry(outerShape), kraftMat);
  group.add(rim);

  const hole = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.64, 9), hollowMat);
  hole.position.z = 0.012;
  group.add(hole);

  if (withCandies) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const c = new THREE.Mesh(
        new THREE.SphereGeometry(0.068, 8, 8),
        new THREE.MeshStandardMaterial({
          color: palette[i % palette.length],
          roughness: 0.25,
          metalness: 0.3,
        }),
      );
      c.position.set(Math.cos(a) * radius * 0.34, Math.sin(a) * radius * 0.34, 0.03);
      group.add(c);
    }
  }

  group.visible = false;
  return group;
}

/** Creates 3 progressive tiers of surface tears, peeled crepe flaps, fractures & peeking candies */
export function createDamageOverlay(radius: number, frontZ: number, palette: string[]): THREE.Group {
  const group = new THREE.Group();
  const kraftMat = getCardboardMaterial();
  const crackDarkMat = new THREE.MeshStandardMaterial({
    color: '#140910',
    roughness: 1,
    side: THREE.DoubleSide,
  });

  const makeJaggedPatch = (r: number, points: number, seed: number): THREE.Shape => {
    const s = new THREE.Shape();
    for (let i = 0; i < points; i++) {
      const a = (i / points) * Math.PI * 2;
      const jitter = 0.72 + (((i * 37 + seed * 13) % 100) / 100) * 0.56;
      const x = Math.cos(a) * r * jitter;
      const y = Math.sin(a) * r * jitter;
      if (i === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    }
    s.closePath();
    return s;
  };

  // Stage 1: scuffed kraft tear + curled paper flap
  const stage1 = new THREE.Group();
  stage1.name = 'damage-stage-1';
  const tear1 = new THREE.Mesh(new THREE.ShapeGeometry(makeJaggedPatch(radius * 0.24, 9, 1)), kraftMat);
  tear1.position.set(-radius * 0.22, radius * 0.25, frontZ + 0.036);
  tear1.scale.set(1.25, 0.78, 1);
  tear1.rotation.z = 0.35;
  stage1.add(tear1);

  const flap1 = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 0.24, radius * 0.16),
    new THREE.MeshStandardMaterial({
      color: palette[0] || '#C82829',
      roughness: 0.85,
      side: THREE.DoubleSide,
    }),
  );
  flap1.position.set(-radius * 0.14, radius * 0.16, frontZ + 0.085);
  flap1.rotation.set(0.55, -0.45, -0.3);
  stage1.add(flap1);

  const slit1 = new THREE.Mesh(new THREE.PlaneGeometry(radius * 0.3, radius * 0.042), crackDarkMat);
  slit1.position.set(-radius * 0.22, radius * 0.25, frontZ + 0.044);
  slit1.rotation.z = 0.32;
  stage1.add(slit1);
  group.add(stage1);

  // Stage 2: deep fracture + hanging crepe flaps
  const stage2 = new THREE.Group();
  stage2.name = 'damage-stage-2';

  const tear2 = new THREE.Mesh(new THREE.ShapeGeometry(makeJaggedPatch(radius * 0.32, 11, 2)), kraftMat);
  tear2.position.set(-radius * 0.26, -radius * 0.08, frontZ + 0.04);
  tear2.scale.set(1.3, 0.8, 1);
  tear2.rotation.z = -0.35;
  stage2.add(tear2);

  const crackShape = new THREE.Shape();
  crackShape.moveTo(-0.46, 0.08);
  crackShape.lineTo(-0.16, -0.06);
  crackShape.lineTo(0.08, 0.07);
  crackShape.lineTo(0.32, -0.08);
  crackShape.lineTo(0.48, 0.02);
  crackShape.lineTo(0.45, -0.09);
  crackShape.lineTo(0.28, -0.17);
  crackShape.lineTo(0.04, -0.03);
  crackShape.lineTo(-0.18, -0.16);
  crackShape.lineTo(-0.48, 0.0);
  const crackMesh = new THREE.Mesh(new THREE.ShapeGeometry(crackShape), crackDarkMat);
  crackMesh.position.set(-radius * 0.08, 0.02, frontZ + 0.052);
  crackMesh.scale.setScalar(radius * 0.95);
  stage2.add(crackMesh);

  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 0.2, radius * 0.3),
      new THREE.MeshStandardMaterial({
        color: palette[(i + 1) % palette.length] || '#E5A91A',
        roughness: 0.86,
        side: THREE.DoubleSide,
      }),
    );
    f.position.set((-0.34 + i * 0.24) * radius, (-0.18 - (i % 2) * 0.1) * radius, frontZ + 0.1);
    f.rotation.set(0.6 + i * 0.15, (i - 1) * 0.45, (i - 1) * 0.3);
    stage2.add(f);
  }
  group.add(stage2);

  // Stage 3: wide gaping hollow hole + dangling broken cardboard chunk + bright candies peeking
  const stage3 = new THREE.Group();
  stage3.name = 'damage-stage-3';

  const outerRim = new THREE.Mesh(new THREE.ShapeGeometry(makeJaggedPatch(radius * 0.44, 12, 7)), kraftMat);
  outerRim.position.set(-radius * 0.12, -radius * 0.05, frontZ + 0.048);
  outerRim.scale.set(1.3, 0.9, 1);
  stage3.add(outerRim);

  const hole = new THREE.Mesh(new THREE.ShapeGeometry(makeJaggedPatch(radius * 0.34, 11, 9)), crackDarkMat);
  hole.position.set(-radius * 0.12, -radius * 0.05, frontZ + 0.056);
  hole.scale.set(1.25, 0.84, 1);
  stage3.add(hole);

  const danglingChunk = new THREE.Mesh(
    new THREE.BoxGeometry(radius * 0.4, radius * 0.3, 0.07),
    kraftMat,
  );
  danglingChunk.position.set(radius * 0.14, -radius * 0.46, frontZ + 0.085);
  danglingChunk.rotation.set(0.35, 0.22, -0.58);
  stage3.add(danglingChunk);

  const candyColors = ['#E5A91A', '#D91E63', '#1E6FA8', '#2A7B4F', '#F08A1A', ...palette];
  for (let i = 0; i < 10; i++) {
    const cMat = new THREE.MeshStandardMaterial({
      color: candyColors[i % candyColors.length],
      roughness: 0.2,
      metalness: 0.35,
    });
    const candy = new THREE.Mesh(
      i % 2 === 0 ? new THREE.CapsuleGeometry(0.065, 0.11, 6, 8) : new THREE.SphereGeometry(0.09, 10, 10),
      cMat,
    );
    const angle = (i / 10) * Math.PI * 2;
    candy.position.set(
      -radius * 0.12 + Math.cos(angle) * radius * (0.12 + (i % 3) * 0.065),
      -radius * 0.05 + Math.sin(angle) * radius * 0.11,
      frontZ + 0.09 + (i % 3) * 0.035,
    );
    candy.rotation.set(angle, i * 0.6, angle * 0.5);
    stage3.add(candy);
  }
  group.add(stage3);

  stage1.visible = false;
  stage2.visible = false;
  stage3.visible = false;

  return group;
}

export function createVHarness(leftX: number, rightX: number, baseY: number, topY: number): THREE.Group {
  const group = new THREE.Group();
  const twineMat = new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.92 });

  const makeStrand = (from: THREE.Vector3, to: THREE.Vector3) => {
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    const geom = new THREE.CylinderGeometry(0.022, 0.022, len, 8);
    const mesh = new THREE.Mesh(geom, twineMat);
    mesh.position.copy(from).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return mesh;
  };

  const apex = new THREE.Vector3(0, topY, 0);
  group.add(makeStrand(new THREE.Vector3(leftX, baseY, 0), apex));
  group.add(makeStrand(new THREE.Vector3(rightX, baseY, 0), apex));

  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), twineMat);
  knot.position.copy(apex);
  group.add(knot);

  return group;
}

export function finalizePinata(
  root: THREE.Group,
  bodyGroup: THREE.Group,
  damageGroup: THREE.Group,
  streamers: StreamerRibbon[],
  detachableParts: DetachablePart[],
  fringePools: PeelableFringePool[],
  palette: string[],
  hitRadius: number,
  ropeAttachY: number,
): BuiltPinata {
  const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  const tmpMatrix = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();

  const setDamageStage = (stage: 0 | 1 | 2 | 3 | 4): DetachedPieceSpawn[] => {
    const spawned: DetachedPieceSpawn[] = [];
    root.updateMatrixWorld(true);

    const s1 = damageGroup.getObjectByName('damage-stage-1');
    const s2 = damageGroup.getObjectByName('damage-stage-2');
    const s3 = damageGroup.getObjectByName('damage-stage-3');
    if (s1) s1.visible = stage >= 1 && stage < 4;
    if (s2) s2.visible = stage >= 2 && stage < 4;
    if (s3) s3.visible = stage >= 3 && stage < 4;

    for (const part of detachableParts) {
      if (stage === 0) {
        part.detached = false;
        part.mesh.visible = true;
        if (part.stumpMesh) part.stumpMesh.visible = false;
        continue;
      }

      if (!part.detached && stage >= part.detachAtStage) {
        part.detached = true;

        const worldPos = new THREE.Vector3();
        const worldQuat = new THREE.Quaternion();
        const worldScale = new THREE.Vector3();
        part.mesh.getWorldPosition(worldPos);
        part.mesh.getWorldQuaternion(worldQuat);
        part.mesh.getWorldScale(worldScale);

        const clone = part.mesh.clone(true);
        clone.visible = true;
        spawned.push({
          mesh: clone,
          worldPos,
          worldQuat,
          worldScale,
          color: part.color,
        });

        part.mesh.visible = false;
        if (part.stumpMesh && stage < 4) {
          part.stumpMesh.visible = true;
        }
      }
    }

    bodyGroup.rotation.z = stage === 0 ? 0 : stage === 1 ? 0.04 : stage === 2 ? -0.09 : 0.17;
    bodyGroup.rotation.x = stage === 3 ? 0.09 : 0;

    root.visible = stage < 4;
    return spawned;
  };

  const peelRandomFringes = (count: number): PeeledFringeSpawn[] => {
    if (fringePools.length === 0 || count <= 0) return [];
    root.updateMatrixWorld(true);
    const out: PeeledFringeSpawn[] = [];

    for (let k = 0; k < count; k++) {
      const nonEmpty = fringePools.filter((p) => p.aliveIndices.length > 0 && p.inst.visible);
      if (nonEmpty.length === 0) break;
      const pool = nonEmpty[Math.floor(Math.random() * nonEmpty.length)];
      const pickPos = Math.floor(Math.random() * pool.aliveIndices.length);
      const instIdx = pool.aliveIndices[pickPos];
      pool.aliveIndices.splice(pickPos, 1);

      pool.inst.getMatrixAt(instIdx, tmpMatrix);
      tmpPos.setFromMatrixPosition(tmpMatrix);
      pool.inst.localToWorld(tmpPos);
      out.push({ worldPos: tmpPos.clone(), color: pool.color });

      pool.inst.setMatrixAt(instIdx, zeroMatrix);
      pool.inst.instanceMatrix.needsUpdate = true;
    }

    return out;
  };

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
      }
    });
  };

  return {
    root,
    bodyGroup,
    damageGroup,
    streamers,
    palette,
    hitRadius,
    ropeAttachY,
    setDamageStage,
    peelRandomFringes,
    dispose,
  };
}
