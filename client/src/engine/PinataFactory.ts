import * as THREE from 'three';
import type { CustomPinataData, PinataPresetId } from '../../../shared/types';
import { createCrepeMaps, getCardboardMaterial, getCrepeMaterial } from './CrepeTexture';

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

interface DetachablePart {
  mesh: THREE.Object3D;
  detachAtStage: 1 | 2 | 3 | 4;
  stumpMesh?: THREE.Object3D;
  color: string;
  detached: boolean;
}

interface PeelableFringePool {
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

function createStreamerCluster(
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

function createPerimeterFringes(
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
function createCardboardStump(
  radius: number,
  withCandies = false,
  palette: string[] = ['#FACC15', '#EC4899', '#1ABCFE'],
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
function createDamageOverlay(radius: number, frontZ: number, palette: string[]): THREE.Group {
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
      color: palette[0] || '#F24E1E',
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
        color: palette[(i + 1) % palette.length] || '#A259FF',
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

  const candyColors = ['#FACC15', '#EC4899', '#1ABCFE', '#0ACF83', '#F24E1E', ...palette];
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

function createVHarness(leftX: number, rightX: number, baseY: number, topY: number): THREE.Group {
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

/**
 * Flagship Model: Artisanal Figma Logo 3D Piñata with detachable real modules!
 * - Stage 1: Left streamer cluster detaches + orange kraft tear
 * - Stage 2: Sky-blue circle module (#1ABCFE) detaches & flies to the patio floor!
 * - Stage 3: Bottom green teardrop module (#0ACF83) + bottom streamers detach!
 * - Stage 4: Remaining 3 modules explode outward into the patio!
 */
function buildFigmaPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const r = 0.56;
  const depth = 0.64;
  const extrudeSettings: THREE.ExtrudeGeometryOptions = {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.042,
    bevelSegments: 3,
    curveSegments: 28,
  };

  const palette = ['#F24E1E', '#FF7262', '#A259FF', '#1ABCFE', '#0ACF83'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];

  const createLobeGroup = (shape: THREE.Shape, color: string, seed: number, fringeCount: number): THREE.Group => {
    const grp = new THREE.Group();
    const geom = new THREE.ExtrudeGeometry(shape, extrudeSettings);
    geom.translate(0, 0, -depth / 2);
    const uvAttr = geom.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, uvAttr.getX(i) * 0.55, uvAttr.getY(i) * 0.55);
    }
    uvAttr.needsUpdate = true;

    const mat = getCrepeMaterial([color], { rows: 14, repeatX: 1, repeatY: 1, seed });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    grp.add(mesh);

    const fringes = createPerimeterFringes(shape, color, depth + 0.04, fringeCount);
    grp.add(fringes.mesh);
    fringePools.push(fringes.pool);
    return grp;
  };

  // 1. Top-Left Orange (#F24E1E)
  const topLeftShape = new THREE.Shape();
  topLeftShape.moveTo(0.01, 3 * r);
  topLeftShape.lineTo(-r, 3 * r);
  topLeftShape.absarc(-r, 2 * r, r, Math.PI / 2, (3 * Math.PI) / 2, false);
  topLeftShape.lineTo(0.01, r);
  topLeftShape.closePath();
  const topLeftGrp = createLobeGroup(topLeftShape, '#F24E1E', 101, 44);
  bodyGroup.add(topLeftGrp);
  detachableParts.push({ mesh: topLeftGrp, detachAtStage: 4, color: '#F24E1E', detached: false });

  // 2. Top-Right Coral (#FF7262)
  const topRightShape = new THREE.Shape();
  topRightShape.moveTo(-0.01, r);
  topRightShape.lineTo(r, r);
  topRightShape.absarc(r, 2 * r, r, -Math.PI / 2, Math.PI / 2, false);
  topRightShape.lineTo(-0.01, 3 * r);
  topRightShape.closePath();
  const topRightGrp = createLobeGroup(topRightShape, '#FF7262', 202, 44);
  bodyGroup.add(topRightGrp);
  detachableParts.push({ mesh: topRightGrp, detachAtStage: 4, color: '#FF7262', detached: false });

  // 3. Mid-Left Purple (#A259FF)
  const midLeftShape = new THREE.Shape();
  midLeftShape.moveTo(0.01, r + 0.01);
  midLeftShape.lineTo(-r, r + 0.01);
  midLeftShape.absarc(-r, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);
  midLeftShape.lineTo(0.01, -r - 0.01);
  midLeftShape.closePath();
  const midLeftGrp = createLobeGroup(midLeftShape, '#A259FF', 303, 44);
  bodyGroup.add(midLeftGrp);
  detachableParts.push({ mesh: midLeftGrp, detachAtStage: 4, color: '#A259FF', detached: false });

  // 4. Mid-Right Sky Blue (#1ABCFE) -> DETACHES AT STAGE 2!
  const midRightShape = new THREE.Shape();
  midRightShape.absarc(r, 0, r, 0, Math.PI * 2, false);
  const midRightGrp = createLobeGroup(midRightShape, '#1ABCFE', 404, 48);
  bodyGroup.add(midRightGrp);

  const blueStump = createCardboardStump(0.36, true, palette);
  blueStump.position.set(0.06, 0.02, 0);
  blueStump.rotation.y = Math.PI / 2;
  bodyGroup.add(blueStump);
  detachableParts.push({
    mesh: midRightGrp,
    detachAtStage: 2,
    stumpMesh: blueStump,
    color: '#1ABCFE',
    detached: false,
  });

  // 5. Bottom-Left Green (#0ACF83) + bottom streamers -> DETACHES AT STAGE 3!
  const botLeftShape = new THREE.Shape();
  botLeftShape.moveTo(0.01, -r + 0.01);
  botLeftShape.lineTo(-r, -r + 0.01);
  botLeftShape.absarc(-r, -2 * r, r, Math.PI / 2, Math.PI * 2, false);
  botLeftShape.lineTo(0.01, -r + 0.01);
  botLeftShape.closePath();
  const botLeftGrp = createLobeGroup(botLeftShape, '#0ACF83', 505, 48);
  const bottomCluster = createStreamerCluster(
    new THREE.Vector3(-r, -3 * r + 0.04, 0),
    ['#F24E1E', '#A259FF', '#FF7262', '#FACC15', '#1ABCFE', '#0ACF83'],
    7,
    [0.95, 1.4],
    0.2,
  );
  botLeftGrp.add(bottomCluster.group);
  bodyGroup.add(botLeftGrp);

  const greenStump = createCardboardStump(0.38, true, palette);
  greenStump.position.set(-r * 0.72, -r - 0.02, 0);
  greenStump.rotation.x = Math.PI / 2;
  bodyGroup.add(greenStump);
  detachableParts.push({
    mesh: botLeftGrp,
    detachAtStage: 3,
    stumpMesh: greenStump,
    color: '#0ACF83',
    detached: false,
  });

  bodyGroup.position.x = 0.08;

  // Side streamer clusters (left detaches at stage 1!)
  const streamers: StreamerRibbon[] = [...bottomCluster.ribbons];
  const leftCluster = createStreamerCluster(
    new THREE.Vector3(-2 * r + 0.06, 2 * r - 0.1, 0),
    ['#A259FF', '#FACC15', '#0ACF83', '#F24E1E', '#FF7262', '#1ABCFE'],
    7,
    [0.95, 1.35],
    0.16,
  );
  const rightCluster = createStreamerCluster(
    new THREE.Vector3(2 * r - 0.06, 2 * r - 0.12, 0),
    ['#1ABCFE', '#FF7262', '#F24E1E', '#FACC15', '#A259FF'],
    6,
    [0.85, 1.25],
    0.16,
  );
  bodyGroup.add(leftCluster.group, rightCluster.group);
  streamers.push(...leftCluster.ribbons, ...rightCluster.ribbons);
  detachableParts.push({
    mesh: leftCluster.group,
    detachAtStage: 1,
    color: '#A259FF',
    detached: false,
  });

  const ropeAttachY = 3 * r + 0.44;
  root.add(createVHarness(-0.34, 0.34, 3 * r - 0.02, ropeAttachY));

  const damageGroup = createDamageOverlay(1.05, depth / 2 + 0.055, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.45,
    ropeAttachY,
  );
}

/** Traditional 7-Point Mexican Star Piñata — sheds real cones one by one! */
function buildStar7Pinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#EC4899', '#FACC15', '#1ABCFE', '#0ACF83', '#A259FF', '#F24E1E'];
  const detachableParts: DetachablePart[] = [];

  const coreGeom = new THREE.SphereGeometry(0.92, 32, 24);
  const coreMat = getCrepeMaterial(['#EC4899', '#FACC15', '#1ABCFE', '#A259FF', '#0ACF83'], {
    rows: 20,
    repeatX: 2,
    repeatY: 1,
    seed: 707,
  });
  const core = new THREE.Mesh(coreGeom, coreMat);
  core.castShadow = true;
  core.receiveShadow = true;
  bodyGroup.add(core);
  detachableParts.push({ mesh: core, detachAtStage: 4, color: '#EC4899', detached: false });

  const coneSpecs: Array<{ dir: THREE.Vector3; detachAt: 1 | 2 | 3 | 4 }> = [
    { dir: new THREE.Vector3(0, 1, 0), detachAt: 4 },
    { dir: new THREE.Vector3(0.95, 0.32, 0), detachAt: 1 },
    { dir: new THREE.Vector3(-0.95, 0.32, 0), detachAt: 2 },
    { dir: new THREE.Vector3(0.62, -0.78, 0.15), detachAt: 2 },
    { dir: new THREE.Vector3(-0.62, -0.78, 0.15), detachAt: 3 },
    { dir: new THREE.Vector3(0, 0.12, 0.98), detachAt: 3 },
    { dir: new THREE.Vector3(0, 0.12, -0.98), detachAt: 4 },
  ];

  const streamers: StreamerRibbon[] = [];

  coneSpecs.forEach((spec, idx) => {
    const dir = spec.dir.clone().normalize();
    const coneLen = 1.05;
    const c1 = palette[idx % palette.length];
    const c2 = palette[(idx + 2) % palette.length];

    const coneGroup = new THREE.Group();
    const coneGeom = new THREE.ConeGeometry(0.42, coneLen, 20);
    const coneMat = getCrepeMaterial([c1, '#FACC15', c2], {
      rows: 12,
      repeatX: 2,
      repeatY: 1,
      seed: 800 + idx,
    });
    const cone = new THREE.Mesh(coneGeom, coneMat);
    cone.position.copy(dir).multiplyScalar(0.75 + coneLen * 0.42);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    cone.castShadow = true;
    coneGroup.add(cone);

    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.39, 0.055, 8, 20),
      getCrepeMaterial(['#FACC15'], { metallic: true, rows: 8, seed: 900 + idx }),
    );
    collar.position.copy(dir).multiplyScalar(0.82);
    collar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    coneGroup.add(collar);

    if (idx > 0 && idx < 5) {
      const tipPos = dir.clone().multiplyScalar(0.75 + coneLen * 0.92);
      const cluster = createStreamerCluster(tipPos, [c1, '#FACC15', c2], 4, [0.7, 1.05], 0.08);
      coneGroup.add(cluster.group);
      streamers.push(...cluster.ribbons);
    }

    bodyGroup.add(coneGroup);

    // Circular ripped-cardboard scar revealed on the sphere when this cone breaks off!
    const stump = createCardboardStump(0.38, spec.detachAt >= 2, palette);
    stump.position.copy(dir).multiplyScalar(0.925);
    stump.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    bodyGroup.add(stump);

    detachableParts.push({
      mesh: coneGroup,
      detachAtStage: spec.detachAt,
      stumpMesh: stump,
      color: c1,
      detached: false,
    });
  });

  const ropeAttachY = 1.85;
  const damageGroup = createDamageOverlay(0.92, 0.93, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    [],
    palette,
    1.48,
    ropeAttachY,
  );
}

/** Classic Rainbow Mexican Burrito Piñata — sheds ears, saddle, and legs! */
function buildBurritoPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#EC4899', '#FACC15', '#1ABCFE', '#0ACF83', '#F24E1E', '#A259FF'];
  const stripeMat = getCrepeMaterial(palette, { rows: 18, repeatX: 2, repeatY: 1, seed: 420 });
  const snoutMat = getCrepeMaterial(['#fff2df'], { rows: 10, seed: 421 });
  const hoofMat = new THREE.MeshStandardMaterial({ color: '#24172b', roughness: 0.85 });
  const detachableParts: DetachablePart[] = [];

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.56, 1.0, 14, 24), stripeMat);
  torso.rotation.z = Math.PI / 2;
  torso.castShadow = true;
  bodyGroup.add(torso);
  detachableParts.push({ mesh: torso, detachAtStage: 4, color: '#EC4899', detached: false });

  // 4 legs (front pair detaches at stage 2, back pair at stage 3)
  const legSpecs: Array<{ pos: [number, number, number]; detachAt: 2 | 3 }> = [
    { pos: [0.52, -0.68, 0.24], detachAt: 2 },
    { pos: [0.52, -0.68, -0.24], detachAt: 2 },
    { pos: [-0.55, -0.68, 0.24], detachAt: 3 },
    { pos: [-0.55, -0.68, -0.24], detachAt: 3 },
  ];
  for (const spec of legSpecs) {
    const [lx, ly, lz] = spec.pos;
    const legGrp = new THREE.Group();
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.85, 14), stripeMat);
    leg.position.set(lx, ly, lz);
    leg.castShadow = true;
    legGrp.add(leg);

    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.16, 14), hoofMat);
    hoof.position.set(lx, ly - 0.44, lz);
    legGrp.add(hoof);
    bodyGroup.add(legGrp);

    const stump = createCardboardStump(0.18, spec.detachAt === 3, palette);
    stump.position.set(lx, -0.54, lz);
    stump.rotation.x = Math.PI / 2;
    bodyGroup.add(stump);

    detachableParts.push({
      mesh: legGrp,
      detachAtStage: spec.detachAt,
      stumpMesh: stump,
      color: '#1ABCFE',
      detached: false,
    });
  }

  // Head + neck group
  const headGroup = new THREE.Group();
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.82, 16), stripeMat);
  neck.position.set(0.75, 0.52, 0);
  neck.rotation.z = -0.35;
  neck.castShadow = true;
  headGroup.add(neck);

  const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.46, 10, 18), stripeMat);
  head.position.set(1.04, 0.94, 0);
  head.rotation.z = Math.PI / 2 - 0.25;
  head.castShadow = true;
  headGroup.add(head);

  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 14), snoutMat);
  snout.position.set(1.34, 0.84, 0);
  snout.scale.set(1.05, 0.9, 0.95);
  headGroup.add(snout);

  const eyeMat = new THREE.MeshStandardMaterial({ color: '#140c1c', roughness: 0.2 });
  for (const zSign of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), eyeMat);
    eye.position.set(1.05, 1.06, zSign * 0.22);
    headGroup.add(eye);
  }
  bodyGroup.add(headGroup);
  detachableParts.push({ mesh: headGroup, detachAtStage: 4, color: '#FACC15', detached: false });

  // 2 long ears (one detaches at stage 1, second at stage 2)
  [-1, 1].forEach((zSign, idx) => {
    const ear = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.09, 0.48, 8, 12),
      getCrepeMaterial(['#EC4899', '#A259FF'], { rows: 10, seed: 425 + idx }),
    );
    ear.position.set(0.84, 1.44, zSign * 0.16);
    ear.rotation.z = 0.22;
    ear.rotation.x = zSign * 0.18;
    bodyGroup.add(ear);
    detachableParts.push({
      mesh: ear,
      detachAtStage: idx === 0 ? 1 : 2,
      color: '#EC4899',
      detached: false,
    });
  });

  // Saddle blanket detaches at stage 1
  const saddle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.585, 0.585, 0.62, 22, 1, true, -Math.PI * 0.65, Math.PI * 1.3),
    getCrepeMaterial(['#FACC15', '#F24E1E', '#1ABCFE'], { rows: 12, seed: 430 }),
  );
  saddle.rotation.z = Math.PI / 2;
  saddle.rotation.x = Math.PI;
  bodyGroup.add(saddle);
  detachableParts.push({ mesh: saddle, detachAtStage: 1, color: '#FACC15', detached: false });

  const streamers: StreamerRibbon[] = [];
  const tail = createStreamerCluster(new THREE.Vector3(-1.05, 0.08, 0), palette, 6, [0.75, 1.1], 0.12);
  bodyGroup.add(tail.group);
  streamers.push(...tail.ribbons);
  detachableParts.push({ mesh: tail.group, detachAtStage: 2, color: '#A259FF', detached: false });

  bodyGroup.position.x = -0.15;
  const ropeAttachY = 1.15;
  root.add(createVHarness(-0.32, 0.28, 0.52, ropeAttachY));

  const damageGroup = createDamageOverlay(0.75, 0.56, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    [],
    palette,
    1.42,
    ropeAttachY,
  );
}

/** Festive Taco Piñata — sheds toppings and crispy tortilla corners! */
function buildTacoPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#FACC15', '#F59E0B', '#0ACF83', '#F24E1E', '#EC4899'];
  const detachableParts: DetachablePart[] = [];

  const shellShape = new THREE.Shape();
  shellShape.absarc(0, -0.35, 1.28, 0, Math.PI, false);
  shellShape.closePath();

  const shellGeom = new THREE.ExtrudeGeometry(shellShape, {
    depth: 0.62,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 3,
    curveSegments: 30,
  });
  shellGeom.translate(0, 0, -0.31);

  const shellMat = getCrepeMaterial(['#FACC15', '#F5B82E', '#F7C948'], {
    rows: 16,
    repeatX: 1,
    repeatY: 1,
    seed: 610,
  });
  const shell = new THREE.Mesh(shellGeom, shellMat);
  shell.castShadow = true;
  bodyGroup.add(shell);
  detachableParts.push({ mesh: shell, detachAtStage: 4, color: '#FACC15', detached: false });

  // Detachable crunchy tortilla corner wedges (stage 2 & stage 3)
  const makeCornerChunk = (sign: number, detachAt: 2 | 3) => {
    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(0, 0);
    wedgeShape.lineTo(sign * 0.48, 0);
    wedgeShape.lineTo(sign * 0.34, 0.52);
    wedgeShape.closePath();
    const geom = new THREE.ExtrudeGeometry(wedgeShape, {
      depth: 0.64,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    geom.translate(0, 0, -0.32);
    const chunk = new THREE.Mesh(geom, shellMat);
    chunk.position.set(sign * 0.85, -0.34, 0);
    chunk.castShadow = true;
    bodyGroup.add(chunk);

    const stump = createCardboardStump(0.32, true, palette);
    stump.position.set(sign * 0.92, -0.15, 0.37);
    bodyGroup.add(stump);

    detachableParts.push({
      mesh: chunk,
      detachAtStage: detachAt,
      stumpMesh: stump,
      color: '#FACC15',
      detached: false,
    });
  };
  makeCornerChunk(1, 2);
  makeCornerChunk(-1, 3);

  // Ruffled toppings detaching across stages 1, 2, 3
  const lettuceMat = getCrepeMaterial(['#0ACF83', '#22C55E'], { rows: 10, seed: 611 });
  const tomatoMat = getCrepeMaterial(['#F24E1E', '#EF4444'], { rows: 10, seed: 612 });
  const cheeseMat = getCrepeMaterial(['#F97316', '#FDE047'], { rows: 10, seed: 613 });

  for (let i = 0; i < 11; i++) {
    const a = 0.22 + (i / 10) * (Math.PI - 0.44);
    const x = Math.cos(a) * 1.15;
    const y = -0.35 + Math.sin(a) * 1.18;
    const puff = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.24, 1),
      i % 3 === 0 ? tomatoMat : i % 3 === 1 ? lettuceMat : cheeseMat,
    );
    puff.position.set(x, y + 0.08, ((i % 2) - 0.5) * 0.16);
    puff.scale.set(1.15, 0.85, 1.1);
    puff.castShadow = true;
    bodyGroup.add(puff);

    const detachAt: 1 | 2 | 3 = i % 3 === 0 ? 1 : i % 3 === 1 ? 2 : 3;
    detachableParts.push({
      mesh: puff,
      detachAtStage: detachAt,
      color: i % 3 === 0 ? '#F24E1E' : i % 3 === 1 ? '#0ACF83' : '#FACC15',
      detached: false,
    });
  }

  const darkMat = new THREE.MeshStandardMaterial({ color: '#1a0f22', roughness: 0.3 });
  for (const sx of [-0.36, 0.36]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 12), darkMat);
    eye.position.set(sx, 0.12, 0.39);
    bodyGroup.add(eye);
  }
  const cheekMat = new THREE.MeshStandardMaterial({ color: '#FF7262', roughness: 0.7 });
  for (const sx of [-0.56, 0.56]) {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.1, 14), cheekMat);
    cheek.position.set(sx, 0.0, 0.4);
    bodyGroup.add(cheek);
  }

  const streamers: StreamerRibbon[] = [];
  const bottomCluster = createStreamerCluster(
    new THREE.Vector3(0, -0.38, 0),
    ['#0ACF83', '#F24E1E', '#FACC15', '#EC4899', '#1ABCFE'],
    8,
    [0.8, 1.2],
    0.85,
  );
  bodyGroup.add(bottomCluster.group);
  streamers.push(...bottomCluster.ribbons);

  const ropeAttachY = 1.48;
  root.add(createVHarness(-0.55, 0.55, 0.85, ropeAttachY));

  const damageGroup = createDamageOverlay(0.95, 0.38, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    [],
    palette,
    1.45,
    ropeAttachY,
  );
}

function createHeartShape(scale = 1): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, -0.95 * scale);
  s.bezierCurveTo(-1.35 * scale, -0.1 * scale, -1.4 * scale, 1.15 * scale, -0.55 * scale, 1.2 * scale);
  s.bezierCurveTo(-0.15 * scale, 1.22 * scale, 0, 0.85 * scale, 0, 0.65 * scale);
  s.bezierCurveTo(0, 0.85 * scale, 0.15 * scale, 1.22 * scale, 0.55 * scale, 1.2 * scale);
  s.bezierCurveTo(1.4 * scale, 1.15 * scale, 1.35 * scale, -0.1 * scale, 0, -0.95 * scale);
  return s;
}

/** Metallic Fiesta Heart Piñata — sheds decorative rim lobes & bottom tip! */
function buildHeartPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#EC4899', '#FF7262', '#FACC15', '#A259FF'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];

  const shape = createHeartShape(1.12);
  const depth = 0.6;
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 4,
    curveSegments: 30,
  });
  geom.translate(0, 0, -depth / 2);

  const uvAttr = geom.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uvAttr.count; i++) {
    uvAttr.setXY(i, uvAttr.getX(i) * 0.45, uvAttr.getY(i) * 0.45);
  }
  uvAttr.needsUpdate = true;

  const mat = getCrepeMaterial(['#EC4899', '#F43F5E', '#FF7262'], {
    rows: 16,
    metallic: true,
    seed: 910,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  bodyGroup.add(mesh);
  detachableParts.push({ mesh, detachAtStage: 4, color: '#EC4899', detached: false });

  const fringes = createPerimeterFringes(shape, '#FF7262', depth + 0.06, 62);
  bodyGroup.add(fringes.mesh);
  fringePools.push(fringes.pool);

  // Two detachable sculpted metallic heart outer chunks (upper-left & bottom tip)
  const chunk1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 1), mat);
  chunk1.position.set(-0.88, 0.72, 0);
  chunk1.scale.set(1.05, 0.9, 0.85);
  chunk1.castShadow = true;
  bodyGroup.add(chunk1);
  const stump1 = createCardboardStump(0.36, true, palette);
  stump1.position.set(-0.72, 0.64, depth / 2 + 0.09);
  bodyGroup.add(stump1);
  detachableParts.push({ mesh: chunk1, detachAtStage: 2, stumpMesh: stump1, color: '#EC4899', detached: false });

  const tipChunk = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.72, 12), mat);
  tipChunk.position.set(0, -0.95, 0);
  tipChunk.rotation.z = Math.PI;
  tipChunk.castShadow = true;
  bodyGroup.add(tipChunk);
  const tipStump = createCardboardStump(0.38, true, palette);
  tipStump.position.set(0, -0.78, depth / 2 + 0.09);
  bodyGroup.add(tipStump);
  detachableParts.push({ mesh: tipChunk, detachAtStage: 3, stumpMesh: tipStump, color: '#FF7262', detached: false });

  const streamers: StreamerRibbon[] = [];
  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.06, 0),
    ['#EC4899', '#FACC15', '#FF7262', '#A259FF'],
    7,
    [0.85, 1.3],
    0.22,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);
  detachableParts.push({ mesh: bottom.group, detachAtStage: 1, color: '#FACC15', detached: false });

  const ropeAttachY = 1.68;
  root.add(createVHarness(-0.56, 0.56, 1.25, ropeAttachY));

  const damageGroup = createDamageOverlay(1.0, depth / 2 + 0.08, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.4,
    ropeAttachY,
  );
}

/** Custom 3D Drum / Silhouette Piñata generated from reference image — sheds outer rim wedges & streamers! */
function buildCustomPinata(customData: CustomPinataData): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette =
    customData.palette.length >= 2
      ? customData.palette
      : ['#F24E1E', '#FF7262', '#A259FF', '#1ABCFE', '#0ACF83'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];

  const depth = 0.62;
  let shape = new THREE.Shape();
  let radius = 1.22;

  if (customData.shape === 'heart') {
    shape = createHeartShape(1.12);
    radius = 1.25;
  } else if (customData.shape === 'star_badge') {
    const spikes = 10;
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 1.38 : 1.02;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    radius = 1.34;
  } else if (customData.shape === 'silhouette') {
    const w = 1.18;
    const h = 1.28;
    const r = 0.42;
    shape.moveTo(-w + r, -h);
    shape.lineTo(w - r, -h);
    shape.quadraticCurveTo(w, -h, w, -h + r);
    shape.lineTo(w, h - r);
    shape.quadraticCurveTo(w, h, w - r, h);
    shape.lineTo(-w + r, h);
    shape.quadraticCurveTo(-w, h, -w, h - r);
    shape.lineTo(-w, -h + r);
    shape.quadraticCurveTo(-w, -h, -w + r, -h);
    radius = 1.3;
  } else {
    shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
  }

  const extrudeGeom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.045,
    bevelSegments: 3,
    curveSegments: 36,
  });
  extrudeGeom.translate(0, 0, -depth / 2);

  extrudeGeom.computeBoundingBox();
  const bb = extrudeGeom.boundingBox!;
  const spanX = Math.max(0.01, bb.max.x - bb.min.x);
  const spanY = Math.max(0.01, bb.max.y - bb.min.y);
  const posAttr = extrudeGeom.attributes.position as THREE.BufferAttribute;
  const normAttr = extrudeGeom.attributes.normal as THREE.BufferAttribute;
  const uvAttr = extrudeGeom.attributes.uv as THREE.BufferAttribute;

  for (let i = 0; i < posAttr.count; i++) {
    const nz = Math.abs(normAttr.getZ(i));
    if (nz > 0.65) {
      const u = (posAttr.getX(i) - bb.min.x) / spanX;
      const v = (posAttr.getY(i) - bb.min.y) / spanY;
      uvAttr.setXY(i, u, v);
    } else {
      uvAttr.setXY(i, (posAttr.getZ(i) + depth / 2) * 1.4, (posAttr.getY(i) - bb.min.y) * 0.6);
    }
  }
  uvAttr.needsUpdate = true;

  const loader = new THREE.TextureLoader();
  const faceMap = loader.load(customData.imageDataUrl);
  faceMap.colorSpace = THREE.SRGBColorSpace;
  faceMap.anisotropy = 4;

  const { normalMap, roughnessMap } = createCrepeMaps([palette[0]], { rows: 22, seed: 777 });

  const faceMat = new THREE.MeshStandardMaterial({
    map: faceMap,
    normalMap,
    normalScale: new THREE.Vector2(
      0.85 * Math.max(0.2, customData.crepeIntensity),
      0.85 * Math.max(0.2, customData.crepeIntensity),
    ),
    roughnessMap,
    roughness: 0.8,
    metalness: 0.04,
  });

  const sideMat = getCrepeMaterial(palette, {
    rows: 16,
    repeatX: 1,
    repeatY: 1,
    seed: 778,
  });

  const drumMesh = new THREE.Mesh(extrudeGeom, [faceMat, sideMat]);
  drumMesh.castShadow = true;
  drumMesh.receiveShadow = true;
  bodyGroup.add(drumMesh);
  detachableParts.push({ mesh: drumMesh, detachAtStage: 4, color: palette[0], detached: false });

  const fringes = createPerimeterFringes(shape, palette[0], depth + 0.05, 58);
  bodyGroup.add(fringes.mesh);
  fringePools.push(fringes.pool);

  // 3 detachable large colorful crepe rim chunks in the extracted palette (stages 1, 2, 3)
  const rimAngles = [
    { angle: -0.35, detachAt: 1 as const, cIdx: 0 },
    { angle: Math.PI + 0.3, detachAt: 2 as const, cIdx: 1 },
    { angle: -Math.PI * 0.5, detachAt: 3 as const, cIdx: 2 },
  ];
  for (const rim of rimAngles) {
    const col = palette[rim.cIdx % palette.length];
    const rimChunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.36, depth + 0.04, 8),
      getCrepeMaterial([col], { rows: 10, seed: 790 + rim.cIdx }),
    );
    rimChunk.rotation.x = Math.PI / 2;
    rimChunk.position.set(Math.cos(rim.angle) * (radius * 0.96), Math.sin(rim.angle) * (radius * 0.96), 0);
    rimChunk.castShadow = true;
    bodyGroup.add(rimChunk);

    const stump = createCardboardStump(0.34, rim.detachAt >= 2, palette);
    stump.position.set(
      Math.cos(rim.angle) * (radius * 0.86),
      Math.sin(rim.angle) * (radius * 0.86),
      depth / 2 + 0.065,
    );
    bodyGroup.add(stump);

    detachableParts.push({
      mesh: rimChunk,
      detachAtStage: rim.detachAt,
      stumpMesh: stump,
      color: col,
      detached: false,
    });
  }

  const streamers: StreamerRibbon[] = [];
  const bottomCluster = createStreamerCluster(
    new THREE.Vector3(0, bb.min.y + 0.05, 0),
    palette,
    8,
    [0.9, 1.35],
    0.52,
  );
  const leftCluster = createStreamerCluster(
    new THREE.Vector3(bb.min.x + 0.08, 0.18, 0),
    palette,
    4,
    [0.75, 1.1],
    0.1,
  );
  const rightCluster = createStreamerCluster(
    new THREE.Vector3(bb.max.x - 0.08, 0.18, 0),
    [...palette].reverse(),
    4,
    [0.75, 1.1],
    0.1,
  );
  bodyGroup.add(bottomCluster.group, leftCluster.group, rightCluster.group);
  streamers.push(...bottomCluster.ribbons, ...leftCluster.ribbons, ...rightCluster.ribbons);
  detachableParts.push({ mesh: leftCluster.group, detachAtStage: 1, color: palette[0], detached: false });
  detachableParts.push({ mesh: rightCluster.group, detachAtStage: 2, color: palette[1], detached: false });

  const ropeAttachY = bb.max.y + 0.44;
  root.add(createVHarness(-0.42, 0.42, bb.max.y - 0.05, ropeAttachY));

  const damageGroup = createDamageOverlay(radius * 0.9, depth / 2 + 0.06, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.45,
    ropeAttachY,
  );
}

function finalizePinata(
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

        // Capture exact world transform before hiding on the piñata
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

    // Crooked battered tilt as piñata gets wrecked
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

export function createPinataModel(
  presetId: PinataPresetId,
  customData?: CustomPinataData | null,
): BuiltPinata {
  switch (presetId) {
    case 'figma':
      return buildFigmaPinata();
    case 'star7':
      return buildStar7Pinata();
    case 'burrito':
      return buildBurritoPinata();
    case 'taco':
      return buildTacoPinata();
    case 'heart':
      return buildHeartPinata();
    case 'custom':
      if (customData?.imageDataUrl) {
        return buildCustomPinata(customData);
      }
      return buildFigmaPinata();
    default:
      return buildFigmaPinata();
  }
}
