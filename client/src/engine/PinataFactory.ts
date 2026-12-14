import * as THREE from 'three';
import type { CustomPinataData, PinataPresetId } from '../../../shared/types';
import { createCrepeMaps, getCrepeMaterial } from './CrepeTexture';

export interface StreamerRibbon {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
  phase: number;
  length: number;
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
  /** Visual stage setter 0..3 */
  setDamageStage: (stage: 0 | 1 | 2 | 3 | 4) => void;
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
    const len = lengthRange[0] + ((i * 37) % 100) / 100 * (lengthRange[1] - lengthRange[0]);
    const width = 0.085 + (i % 3) * 0.015;
    const geom = new THREE.PlaneGeometry(width, len, 1, 9);
    // Anchor pivot at top edge of ribbon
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

/**
 * Adds fluffy artisanal 3D paper-fringe tabs around an outline curve so the piñata
 * silhouette looks handmade instead of smooth plastic.
 */
function createPerimeterFringes(
  shape: THREE.Shape,
  colorHex: string,
  depth: number,
  sampleCount: number,
  offsetX = 0,
  offsetY = 0,
): THREE.InstancedMesh {
  const pts = shape.getSpacedPoints(sampleCount);
  const tabGeom = new THREE.PlaneGeometry(0.11, 0.13);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.85,
    side: THREE.DoubleSide,
  });

  // Two layers along Z (front edge and back edge)
  const total = pts.length * 2;
  const inst = new THREE.InstancedMesh(tabGeom, mat, total);
  const dummy = new THREE.Object3D();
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
        p.x + offsetX + nx * (0.02 + jitter * 0.03),
        p.y + offsetY + ny * (0.02 + jitter * 0.03),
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
      inst.setMatrixAt(idx++, dummy.matrix);
    }
  }
  inst.instanceMatrix.needsUpdate = true;
  return inst;
}

/** Creates 3 rich progressive tiers of visible wear, kraft tears, frayed flaps & peeking candies */
function createDamageOverlay(radius: number, frontZ: number, palette: string[]): THREE.Group {
  const group = new THREE.Group();

  const kraftMat = new THREE.MeshStandardMaterial({
    color: '#b0844f',
    roughness: 0.96,
    side: THREE.DoubleSide,
  });
  const kraftInnerMat = new THREE.MeshStandardMaterial({
    color: '#78522d',
    roughness: 1,
    side: THREE.DoubleSide,
  });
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

  // Stage 1: scuffed cardboard patches, curled peeled paper flap & initial slit
  const stage1 = new THREE.Group();
  stage1.name = 'damage-stage-1';
  const tear1 = new THREE.Mesh(new THREE.ShapeGeometry(makeJaggedPatch(radius * 0.24, 9, 1)), kraftMat);
  tear1.position.set(radius * 0.28, radius * 0.22, frontZ + 0.036);
  tear1.scale.set(1.25, 0.78, 1);
  tear1.rotation.z = 0.35;
  stage1.add(tear1);

  // Curled peeled crepe flap hanging off the rip
  const flap1 = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 0.24, radius * 0.16),
    new THREE.MeshStandardMaterial({
      color: palette[0] || '#F24E1E',
      roughness: 0.85,
      side: THREE.DoubleSide,
    }),
  );
  flap1.position.set(radius * 0.36, radius * 0.12, frontZ + 0.085);
  flap1.rotation.set(0.55, -0.45, -0.3);
  stage1.add(flap1);

  const slit1 = new THREE.Mesh(new THREE.PlaneGeometry(radius * 0.32, radius * 0.045), crackDarkMat);
  slit1.position.set(radius * 0.26, radius * 0.22, frontZ + 0.044);
  slit1.rotation.z = 0.32;
  stage1.add(slit1);
  group.add(stage1);

  // Stage 2: deep jagged gash across torso, exposed torn cardboard layers & hanging strips
  const stage2 = new THREE.Group();
  stage2.name = 'damage-stage-2';

  const tear2 = new THREE.Mesh(new THREE.ShapeGeometry(makeJaggedPatch(radius * 0.34, 11, 2)), kraftMat);
  tear2.position.set(-radius * 0.24, -radius * 0.14, frontZ + 0.04);
  tear2.scale.set(1.35, 0.82, 1);
  tear2.rotation.z = -0.35;
  stage2.add(tear2);

  const innerTear2 = new THREE.Mesh(new THREE.ShapeGeometry(makeJaggedPatch(radius * 0.22, 9, 5)), kraftInnerMat);
  innerTear2.position.set(-radius * 0.24, -radius * 0.14, frontZ + 0.046);
  stage2.add(innerTear2);

  // Big jagged fracture line across both front and back
  const crackShape = new THREE.Shape();
  crackShape.moveTo(-0.48, 0.1);
  crackShape.lineTo(-0.18, -0.06);
  crackShape.lineTo(0.06, 0.08);
  crackShape.lineTo(0.32, -0.08);
  crackShape.lineTo(0.52, 0.02);
  crackShape.lineTo(0.49, -0.09);
  crackShape.lineTo(0.3, -0.18);
  crackShape.lineTo(0.04, -0.03);
  crackShape.lineTo(-0.2, -0.17);
  crackShape.lineTo(-0.5, 0.01);
  const crackMesh = new THREE.Mesh(new THREE.ShapeGeometry(crackShape), crackDarkMat);
  crackMesh.position.set(0, -radius * 0.06, frontZ + 0.052);
  crackMesh.scale.setScalar(radius * 1.05);
  stage2.add(crackMesh);

  // Loose torn flaps sticking outward
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 0.22, radius * 0.32),
      new THREE.MeshStandardMaterial({
        color: palette[(i + 1) % palette.length] || '#A259FF',
        roughness: 0.86,
        side: THREE.DoubleSide,
      }),
    );
    f.position.set((-0.3 + i * 0.28) * radius, (-0.25 - (i % 2) * 0.1) * radius, frontZ + 0.1);
    f.rotation.set(0.6 + i * 0.15, (i - 1) * 0.45, (i - 1) * 0.3);
    stage2.add(f);
  }
  group.add(stage2);

  // Stage 3: wide gaping hollow hole, hanging broken cardboard chunk & colorful candies spilling out!
  const stage3 = new THREE.Group();
  stage3.name = 'damage-stage-3';

  const outerRim = new THREE.Mesh(new THREE.ShapeGeometry(makeJaggedPatch(radius * 0.46, 12, 7)), kraftMat);
  outerRim.position.set(0.02, -radius * 0.18, frontZ + 0.048);
  outerRim.scale.set(1.35, 0.92, 1);
  stage3.add(outerRim);

  const hole = new THREE.Mesh(new THREE.ShapeGeometry(makeJaggedPatch(radius * 0.36, 11, 9)), crackDarkMat);
  hole.position.set(0.02, -radius * 0.18, frontZ + 0.056);
  hole.scale.set(1.3, 0.86, 1);
  stage3.add(hole);

  // Dangling broken cardboard piece hanging off the bottom edge
  const danglingChunk = new THREE.Mesh(
    new THREE.BoxGeometry(radius * 0.42, radius * 0.32, 0.07),
    kraftMat,
  );
  danglingChunk.position.set(radius * 0.26, -radius * 0.62, frontZ + 0.08);
  danglingChunk.rotation.set(0.35, 0.22, -0.58);
  stage3.add(danglingChunk);

  const candyColors = ['#FACC15', '#EC4899', '#1ABCFE', '#0ACF83', '#F24E1E', ...palette];
  for (let i = 0; i < 10; i++) {
    const cMat = new THREE.MeshStandardMaterial({
      color: candyColors[i % candyColors.length],
      roughness: 0.22,
      metalness: 0.28,
    });
    const candy = new THREE.Mesh(
      i % 2 === 0 ? new THREE.CapsuleGeometry(0.065, 0.11, 6, 8) : new THREE.SphereGeometry(0.09, 10, 10),
      cMat,
    );
    const angle = (i / 10) * Math.PI * 2;
    candy.position.set(
      0.02 + Math.cos(angle) * radius * (0.12 + (i % 3) * 0.07),
      -radius * 0.18 + Math.sin(angle) * radius * 0.12,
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
  const twineMat = new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.9 });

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
 * Flagship Model: Artisanal Figma Logo 3D Piñata matching the user's reference photo.
 * 5 thick drum modules covered in layered horizontal crepe fringes + 3D perimeter fringes + 3 streamer clusters.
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

  const addLobe = (shape: THREE.Shape, color: string, seed: number, fringeCount: number) => {
    const geom = new THREE.ExtrudeGeometry(shape, extrudeSettings);
    geom.translate(0, 0, -depth / 2);
    // Normalize UVs cleanly so horizontal crepe rows align horizontally across all 5 lobes
    const uvAttr = geom.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, uvAttr.getX(i) * 0.55, uvAttr.getY(i) * 0.55);
    }
    uvAttr.needsUpdate = true;

    const mat = getCrepeMaterial([color], { rows: 14, repeatX: 1, repeatY: 1, seed });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bodyGroup.add(mesh);

    const fringes = createPerimeterFringes(shape, color, depth + 0.04, fringeCount);
    bodyGroup.add(fringes);
  };

  // 1. Top-Left Orange (#F24E1E): left semicircle centered at (-r, 2r) + flat right edge at x=0
  const topLeft = new THREE.Shape();
  topLeft.moveTo(0.01, 3 * r);
  topLeft.lineTo(-r, 3 * r);
  topLeft.absarc(-r, 2 * r, r, Math.PI / 2, (3 * Math.PI) / 2, false);
  topLeft.lineTo(0.01, r);
  topLeft.closePath();
  addLobe(topLeft, '#F24E1E', 101, 44);

  // 2. Top-Right Coral (#FF7262): flat left edge at x=0 + right semicircle centered at (+r, 2r)
  const topRight = new THREE.Shape();
  topRight.moveTo(-0.01, r);
  topRight.lineTo(r, r);
  topRight.absarc(r, 2 * r, r, -Math.PI / 2, Math.PI / 2, false);
  topRight.lineTo(-0.01, 3 * r);
  topRight.closePath();
  addLobe(topRight, '#FF7262', 202, 44);

  // 3. Mid-Left Purple (#A259FF): left semicircle centered at (-r, 0) + flat right edge at x=0
  const midLeft = new THREE.Shape();
  midLeft.moveTo(0.01, r + 0.01);
  midLeft.lineTo(-r, r + 0.01);
  midLeft.absarc(-r, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);
  midLeft.lineTo(0.01, -r - 0.01);
  midLeft.closePath();
  addLobe(midLeft, '#A259FF', 303, 44);

  // 4. Mid-Right Sky Blue (#1ABCFE): full circle centered at (+r, 0)
  const midRight = new THREE.Shape();
  midRight.absarc(r, 0, r, 0, Math.PI * 2, false);
  addLobe(midRight, '#1ABCFE', 404, 48);

  // 5. Bottom-Left Green (#0ACF83): teardrop with sharp top-right corner at (0, -r)
  const botLeft = new THREE.Shape();
  botLeft.moveTo(0.01, -r + 0.01);
  botLeft.lineTo(-r, -r + 0.01);
  botLeft.absarc(-r, -2 * r, r, Math.PI / 2, Math.PI * 2, false);
  botLeft.lineTo(0.01, -r + 0.01);
  botLeft.closePath();
  addLobe(botLeft, '#0ACF83', 505, 48);

  // Center the 3-row logo vertically (spans y = -3r to +3r -> already centered at y = 0!)
  // Slightly center X visually so the whole logo balances cleanly on the rope
  bodyGroup.position.x = 0.08;

  // 3 multicolor streamer clusters matching the reference photo
  const streamers: StreamerRibbon[] = [];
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
  const bottomCluster = createStreamerCluster(
    new THREE.Vector3(-r, -3 * r + 0.04, 0),
    ['#F24E1E', '#A259FF', '#FF7262', '#FACC15', '#1ABCFE', '#0ACF83'],
    7,
    [0.95, 1.4],
    0.2,
  );

  bodyGroup.add(leftCluster.group, rightCluster.group, bottomCluster.group);
  streamers.push(...leftCluster.ribbons, ...rightCluster.ribbons, ...bottomCluster.ribbons);

  // White inverted-V rope harness at top of orange/coral lobes
  const ropeAttachY = 3 * r + 0.44;
  root.add(createVHarness(-0.34, 0.34, 3 * r - 0.02, ropeAttachY));

  const damageGroup = createDamageOverlay(1.1, depth / 2 + 0.055, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(root, bodyGroup, damageGroup, streamers, palette, 1.45, ropeAttachY);
}

/** Traditional 7-Point Mexican Star Piñata */
function buildStar7Pinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#EC4899', '#FACC15', '#1ABCFE', '#0ACF83', '#A259FF', '#F24E1E'];

  // Central sphere with vibrant horizontal crepe bands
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

  // 7 cones arranged in classic star symmetry
  const coneDirs = [
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0.95, 0.32, 0),
    new THREE.Vector3(-0.95, 0.32, 0),
    new THREE.Vector3(0.62, -0.78, 0.15),
    new THREE.Vector3(-0.62, -0.78, 0.15),
    new THREE.Vector3(0, 0.12, 0.98),
    new THREE.Vector3(0, 0.12, -0.98),
  ];

  const streamers: StreamerRibbon[] = [];

  coneDirs.forEach((rawDir, idx) => {
    const dir = rawDir.clone().normalize();
    const coneLen = 1.05;
    const coneGeom = new THREE.ConeGeometry(0.42, coneLen, 20);
    const c1 = palette[idx % palette.length];
    const c2 = palette[(idx + 2) % palette.length];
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
    bodyGroup.add(cone);

    // Metallic gold foil band around cone base
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.39, 0.055, 8, 20),
      getCrepeMaterial(['#FACC15'], { metallic: true, rows: 8, seed: 900 + idx }),
    );
    collar.position.copy(dir).multiplyScalar(0.82);
    collar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    bodyGroup.add(collar);

    // Streamers hanging from the outer 5 tips
    if (idx > 0 && idx < 5) {
      const tipPos = dir.clone().multiplyScalar(0.75 + coneLen * 0.92);
      const cluster = createStreamerCluster(tipPos, [c1, '#FACC15', c2], 4, [0.7, 1.05], 0.08);
      bodyGroup.add(cluster.group);
      streamers.push(...cluster.ribbons);
    }
  });

  const ropeAttachY = 1.85;
  const damageGroup = createDamageOverlay(0.95, 0.92, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(root, bodyGroup, damageGroup, streamers, palette, 1.48, ropeAttachY);
}

/** Classic Rainbow Mexican Burrito Piñata */
function buildBurritoPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#EC4899', '#FACC15', '#1ABCFE', '#0ACF83', '#F24E1E', '#A259FF'];
  const stripeMat = getCrepeMaterial(palette, { rows: 18, repeatX: 2, repeatY: 1, seed: 420 });
  const snoutMat = getCrepeMaterial(['#fff2df'], { rows: 10, seed: 421 });
  const hoofMat = new THREE.MeshStandardMaterial({ color: '#24172b', roughness: 0.85 });

  // Torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.56, 1.0, 14, 24), stripeMat);
  torso.rotation.z = Math.PI / 2;
  torso.castShadow = true;
  bodyGroup.add(torso);

  // 4 legs
  const legOffsets = [
    [-0.55, -0.68, 0.24],
    [-0.55, -0.68, -0.24],
    [0.52, -0.68, 0.24],
    [0.52, -0.68, -0.24],
  ];
  for (const [lx, ly, lz] of legOffsets) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.85, 14), stripeMat);
    leg.position.set(lx, ly, lz);
    leg.castShadow = true;
    bodyGroup.add(leg);

    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.16, 14), hoofMat);
    hoof.position.set(lx, ly - 0.44, lz);
    bodyGroup.add(hoof);
  }

  // Neck + Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.82, 16), stripeMat);
  neck.position.set(0.75, 0.52, 0);
  neck.rotation.z = -0.35;
  neck.castShadow = true;
  bodyGroup.add(neck);

  const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.46, 10, 18), stripeMat);
  head.position.set(1.04, 0.94, 0);
  head.rotation.z = Math.PI / 2 - 0.25;
  head.castShadow = true;
  bodyGroup.add(head);

  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 14), snoutMat);
  snout.position.set(1.34, 0.84, 0);
  snout.scale.set(1.05, 0.9, 0.95);
  bodyGroup.add(snout);

  // Eyes
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#140c1c', roughness: 0.2 });
  for (const zSign of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), eyeMat);
    eye.position.set(1.05, 1.06, zSign * 0.22);
    bodyGroup.add(eye);
  }

  // Long festive ears
  for (const zSign of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.48, 8, 12), getCrepeMaterial(['#EC4899', '#A259FF'], { rows: 10, seed: 425 }));
    ear.position.set(0.84, 1.44, zSign * 0.16);
    ear.rotation.z = 0.22;
    ear.rotation.x = zSign * 0.18;
    bodyGroup.add(ear);
  }

  // Saddle blanket
  const saddle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.585, 0.585, 0.62, 22, 1, true, -Math.PI * 0.65, Math.PI * 1.3),
    getCrepeMaterial(['#FACC15', '#F24E1E', '#1ABCFE'], { rows: 12, seed: 430 }),
  );
  saddle.rotation.z = Math.PI / 2;
  saddle.rotation.x = Math.PI;
  bodyGroup.add(saddle);

  // Tail streamers
  const streamers: StreamerRibbon[] = [];
  const tail = createStreamerCluster(new THREE.Vector3(-1.05, 0.08, 0), palette, 6, [0.75, 1.1], 0.12);
  bodyGroup.add(tail.group);
  streamers.push(...tail.ribbons);

  bodyGroup.position.x = -0.15;
  const ropeAttachY = 1.15;
  root.add(createVHarness(-0.32, 0.28, 0.52, ropeAttachY));

  const damageGroup = createDamageOverlay(0.75, 0.56, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(root, bodyGroup, damageGroup, streamers, palette, 1.42, ropeAttachY);
}

/** Festive Taco Piñata */
function buildTacoPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#FACC15', '#F59E0B', '#0ACF83', '#F24E1E', '#EC4899'];

  // Folded golden taco shell (half-disc extruded)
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

  // Colorful ruffled fillings peeking over the top curve (lettuce, salsa, cheese)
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
    bodyGroup.add(puff);
  }

  // Cute kawaii eyes & smile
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

  return finalizePinata(root, bodyGroup, damageGroup, streamers, palette, 1.45, ropeAttachY);
}

function createHeartShape(scale = 1): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, -0.95 * scale);
  s.bezierCurveTo(
    -1.35 * scale,
    -0.1 * scale,
    -1.4 * scale,
    1.15 * scale,
    -0.55 * scale,
    1.2 * scale,
  );
  s.bezierCurveTo(-0.15 * scale, 1.22 * scale, 0, 0.85 * scale, 0, 0.65 * scale);
  s.bezierCurveTo(0, 0.85 * scale, 0.15 * scale, 1.22 * scale, 0.55 * scale, 1.2 * scale);
  s.bezierCurveTo(
    1.4 * scale,
    1.15 * scale,
    1.35 * scale,
    -0.1 * scale,
    0,
    -0.95 * scale,
  );
  return s;
}

/** Metallic Fiesta Heart Piñata */
function buildHeartPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#EC4899', '#FF7262', '#FACC15', '#A259FF'];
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

  bodyGroup.add(createPerimeterFringes(shape, '#FF7262', depth + 0.06, 62));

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

  const ropeAttachY = 1.68;
  root.add(createVHarness(-0.56, 0.56, 1.25, ropeAttachY));

  const damageGroup = createDamageOverlay(1.0, depth / 2 + 0.08, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(root, bodyGroup, damageGroup, streamers, palette, 1.4, ropeAttachY);
}

/** Custom 3D Drum / Silhouette Piñata generated instantly from an uploaded reference image */
function buildCustomPinata(customData: CustomPinataData): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = customData.palette.length >= 2
    ? customData.palette
    : ['#F24E1E', '#FF7262', '#A259FF', '#1ABCFE', '#0ACF83'];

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
    // Rounded organic badge frame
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
    // Classic circular Mexican drum piñata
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

  // Compute bounding box to map UVs 0..1 on front/back faces cleanly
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

  // Load user's processed photo onto front & back face material with crepe bump
  const loader = new THREE.TextureLoader();
  const faceMap = loader.load(customData.imageDataUrl);
  faceMap.colorSpace = THREE.SRGBColorSpace;
  faceMap.anisotropy = 4;

  const { bumpMap } = createCrepeMaps([palette[0]], { rows: 22, seed: 777 });

  const faceMat = new THREE.MeshStandardMaterial({
    map: faceMap,
    bumpMap,
    bumpScale: 0.032 * Math.max(0.25, customData.crepeIntensity),
    roughness: 0.78,
    metalness: 0.04,
  });

  const sideMat = getCrepeMaterial(palette, {
    rows: 16,
    repeatX: 1,
    repeatY: 1,
    seed: 778,
  });

  // ExtrudeGeometry uses material group 0 for caps (front/back) and group 1 for sides
  const drumMesh = new THREE.Mesh(extrudeGeom, [faceMat, sideMat]);
  drumMesh.castShadow = true;
  drumMesh.receiveShadow = true;
  bodyGroup.add(drumMesh);

  // Perimeter fringes in extracted primary color
  bodyGroup.add(createPerimeterFringes(shape, palette[0], depth + 0.05, 58));

  // Hanging streamers on left, right, and bottom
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

  const ropeAttachY = bb.max.y + 0.44;
  root.add(createVHarness(-0.42, 0.42, bb.max.y - 0.05, ropeAttachY));

  const damageGroup = createDamageOverlay(radius * 0.9, depth / 2 + 0.06, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(root, bodyGroup, damageGroup, streamers, palette, 1.45, ropeAttachY);
}

function finalizePinata(
  root: THREE.Group,
  bodyGroup: THREE.Group,
  damageGroup: THREE.Group,
  streamers: StreamerRibbon[],
  palette: string[],
  hitRadius: number,
  ropeAttachY: number,
): BuiltPinata {
  const setDamageStage = (stage: 0 | 1 | 2 | 3 | 4) => {
    const s1 = damageGroup.getObjectByName('damage-stage-1');
    const s2 = damageGroup.getObjectByName('damage-stage-2');
    const s3 = damageGroup.getObjectByName('damage-stage-3');
    if (s1) s1.visible = stage >= 1 && stage < 4;
    if (s2) s2.visible = stage >= 2 && stage < 4;
    if (s3) s3.visible = stage >= 3 && stage < 4;

    // Progressively shed real streamers as the piñata takes a beating!
    streamers.forEach((ribbon, idx) => {
      if (stage === 0) {
        ribbon.mesh.visible = true;
      } else if (stage === 1) {
        ribbon.mesh.visible = idx % 5 !== 0;
      } else if (stage === 2) {
        ribbon.mesh.visible = idx % 3 !== 0;
      } else if (stage === 3) {
        ribbon.mesh.visible = idx % 2 === 0;
      } else {
        ribbon.mesh.visible = false;
      }
    });

    // Subtle crooked / battered tilt as it nears breaking
    bodyGroup.rotation.z = stage === 0 ? 0 : stage === 1 ? 0.04 : stage === 2 ? -0.09 : 0.16;
    bodyGroup.rotation.x = stage === 3 ? 0.08 : 0;

    root.visible = stage < 4;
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
