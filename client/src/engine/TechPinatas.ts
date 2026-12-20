import * as THREE from 'three';
import { getCrepeMaterial } from './CrepeTexture';
import {
  createCardboardStump,
  createDamageOverlay,
  createPaintedCrepeMaterial,
  createPerimeterFringes,
  createStreamerCluster,
  createVHarness,
  finalizePinata,
  type BuiltPinata,
  type DetachablePart,
  type PeelableFringePool,
  type StreamerRibbon,
} from './pinataHelpers';

function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  const cr = Math.min(r, w / 2 - 0.01, h / 2 - 0.01);
  s.moveTo(x + cr, y);
  s.lineTo(x + w - cr, y);
  s.quadraticCurveTo(x + w, y, x + w, y + cr);
  s.lineTo(x + w, y + h - cr);
  s.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
  s.lineTo(x + cr, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - cr);
  s.lineTo(x, y + cr);
  s.quadraticCurveTo(x, y, x + cr, y);
  s.closePath();
  return s;
}

function makeCircleShape(radius: number, segments = 40): THREE.Shape {
  const s = new THREE.Shape();
  s.absarc(0, 0, radius, 0, Math.PI * 2, false);
  return s.getPoints(segments).reduce((acc, pt, idx) => {
    if (idx === 0) acc.moveTo(pt.x, pt.y);
    else acc.lineTo(pt.x, pt.y);
    return acc;
  }, new THREE.Shape()).closePath();
}

function normalizePlanarUVs(
  geom: THREE.BufferGeometry,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): void {
  const posAttr = geom.attributes.position as THREE.BufferAttribute;
  const uvAttr = geom.attributes.uv as THREE.BufferAttribute;
  const spanX = Math.max(0.001, maxX - minX);
  const spanY = Math.max(0.001, maxY - minY);
  for (let i = 0; i < uvAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    uvAttr.setXY(
      i,
      THREE.MathUtils.clamp((px - minX) / spanX, 0, 1),
      THREE.MathUtils.clamp((py - minY) / spanY, 0, 1),
    );
  }
  uvAttr.needsUpdate = true;
}

function scaleGeometryUVs(geom: THREE.BufferGeometry, sx: number, sy: number): void {
  const uvAttr = geom.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uvAttr.count; i++) {
    uvAttr.setXY(i, uvAttr.getX(i) * sx, uvAttr.getY(i) * sy);
  }
  uvAttr.needsUpdate = true;
}

function makePromptGroup(scale: number, mat: THREE.Material): THREE.Group {
  const grp = new THREE.Group();
  const barGeom = new THREE.BoxGeometry(0.18 * scale, 0.055 * scale, 0.045 * scale);
  barGeom.scale(1, 1, 1);

  // Upper stroke of '>'
  const upper = new THREE.Mesh(barGeom, mat);
  upper.position.set(-0.11 * scale, 0.052 * scale, 0);
  upper.rotation.z = -0.68;
  grp.add(upper);

  // Lower stroke of '>'
  const lower = new THREE.Mesh(barGeom, mat);
  lower.position.set(-0.11 * scale, -0.052 * scale, 0);
  lower.rotation.z = 0.68;
  grp.add(lower);

  // Underscore '_'
  const under = new THREE.Mesh(
    new THREE.BoxGeometry(0.20 * scale, 0.052 * scale, 0.045 * scale),
    mat,
  );
  under.position.set(0.13 * scale, -0.095 * scale, 0);
  grp.add(under);

  return grp;
}

/* ============================================================================
   1. CODEX — Blue Cloud-Headed Mascot with Terminal ">_" Face
============================================================================ */
export function buildCodexPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#4B7BF5', '#2E56C8', '#14204D', '#7CE8FF'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const cloudBlueMat = getCrepeMaterial(['#4B7BF5', '#5C8DFF', '#3E6DE2'], {
    rows: 14,
    seed: 2610,
  });
  const bodyBlueMat = getCrepeMaterial(['#3E6DE2', '#4B7BF5', '#2E56C8'], {
    rows: 12,
    seed: 2611,
  });
  const screenMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const grad = ctx.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, '#1B2D6B');
      grad.addColorStop(1, '#101A40');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Soft inner terminal glow
      const glow = ctx.createRadialGradient(
        size * 0.5,
        size * 0.5,
        size * 0.08,
        size * 0.5,
        size * 0.5,
        size * 0.55,
      );
      glow.addColorStop(0, 'rgba(124, 232, 255, 0.22)');
      glow.addColorStop(1, 'rgba(16, 26, 64, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, size, size);

      // Subtle scanlines
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      for (let y = 0; y < size; y += 16) {
        ctx.fillRect(0, y, size, 4);
      }
    },
    '#14204D',
    2601,
    { rows: 10 },
  );
  const promptCyanMat = new THREE.MeshStandardMaterial({
    color: '#8CEEFF',
    emissive: '#38BDF8',
    emissiveIntensity: 0.42,
    roughness: 0.28,
    metalness: 0.1,
  });
  const promptChestMat = new THREE.MeshStandardMaterial({
    color: '#E6F9FF',
    emissive: '#7CE8FF',
    emissiveIntensity: 0.18,
    roughness: 0.35,
  });

  // Cloud head core cluster
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.40, 0);

  const cloudPuffs: Array<[number, number, number, number, number, number]> = [
    // x, y, z, rx, ry, rz
    [0, 0.02, 0, 0.72, 0.58, 0.50],
    [-0.58, 0.14, 0.0, 0.42, 0.42, 0.42],
    [0.58, 0.14, 0.0, 0.42, 0.42, 0.42],
    [-0.24, 0.46, -0.02, 0.40, 0.40, 0.40],
    [0.24, 0.44, -0.02, 0.39, 0.39, 0.39],
    [-0.46, -0.22, 0.02, 0.38, 0.32, 0.38],
    [0.46, -0.22, 0.02, 0.38, 0.32, 0.38],
  ];

  const puffBaseGeom = new THREE.SphereGeometry(1, 22, 16);
  for (const [px, py, pz, sx, sy, sz] of cloudPuffs) {
    const puff = new THREE.Mesh(puffBaseGeom, cloudBlueMat);
    puff.position.set(px, py, pz);
    puff.scale.set(sx, sy, sz);
    puff.castShadow = true;
    puff.receiveShadow = true;
    headGroup.add(puff);
  }

  // Dark-navy terminal screen embedded on the front of the cloud head
  const screenShape = makeRoundedRectShape(0.98, 0.64, 0.14);
  const screenGeom = new THREE.ExtrudeGeometry(screenShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 16,
  });
  normalizePlanarUVs(screenGeom, -0.52, 0.52, -0.35, 0.35);
  const screenMesh = new THREE.Mesh(screenGeom, screenMat);
  screenMesh.position.set(0, -0.02, 0.38);
  headGroup.add(screenMesh);

  // Bright cyan ">_" prompt on face screen
  const facePrompt = makePromptGroup(1.38, promptCyanMat);
  facePrompt.position.set(0.02, -0.02, 0.56);
  headGroup.add(facePrompt);

  // Perimeter fringes around the cloud head silhouette
  const headFringeShape = makeRoundedRectShape(1.56, 1.12, 0.48);
  const headFringes = createPerimeterFringes(headFringeShape, '#4B7BF5', 0.68, 52);
  headFringes.mesh.position.set(0, 0.06, -0.02);
  headGroup.add(headFringes.mesh);
  fringePools.push(headFringes.pool);

  bodyGroup.add(headGroup);
  detachableParts.push({ mesh: headGroup, detachAtStage: 4, color: '#4B7BF5', detached: false });

  // Plump rounded torso
  const torsoGeom = new THREE.SphereGeometry(0.46, 22, 16);
  torsoGeom.scale(1.06, 0.88, 0.82);
  const torso = new THREE.Mesh(torsoGeom, bodyBlueMat);
  torso.position.set(0, -0.46, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);
  detachableParts.push({ mesh: torso, detachAtStage: 4, color: '#3E6DE2', detached: false });

  // Smaller white/cyan ">_" chest mark
  const chestPrompt = makePromptGroup(0.84, promptChestMat);
  chestPrompt.position.set(0.01, -0.44, 0.38);
  bodyGroup.add(chestPrompt);

  // Detachable left & right stubby arms
  const armGeom = new THREE.CapsuleGeometry(0.14, 0.28, 8, 12);
  const armSpecs: Array<{ x: number; rotZ: number; stage: 1 | 2 }> = [
    { x: -0.56, rotZ: 0.56, stage: 1 },
    { x: 0.56, rotZ: -0.56, stage: 2 },
  ];
  for (const spec of armSpecs) {
    const arm = new THREE.Mesh(armGeom, bodyBlueMat);
    arm.position.set(spec.x, -0.44, 0.02);
    arm.rotation.z = spec.rotZ;
    arm.castShadow = true;
    bodyGroup.add(arm);

    const stump = createCardboardStump(0.11, true, palette);
    stump.position.set(Math.sign(spec.x) * 0.42, -0.38, 0.02);
    stump.rotation.z = spec.x < 0 ? Math.PI / 2 : -Math.PI / 2;
    bodyGroup.add(stump);

    detachableParts.push({
      mesh: arm,
      detachAtStage: spec.stage,
      stumpMesh: stump,
      color: '#4B7BF5',
      detached: false,
    });
  }

  // Two stubby legs (right leg detaches Stage 3)
  const legGeom = new THREE.CapsuleGeometry(0.145, 0.22, 8, 12);
  const leftLeg = new THREE.Mesh(legGeom, bodyBlueMat);
  leftLeg.position.set(-0.22, -0.88, 0);
  leftLeg.castShadow = true;
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeom, bodyBlueMat);
  rightLeg.position.set(0.22, -0.88, 0);
  rightLeg.castShadow = true;
  bodyGroup.add(rightLeg);

  const legStump = createCardboardStump(0.11, true, palette);
  legStump.position.set(0.22, -0.76, 0);
  legStump.rotation.x = Math.PI / 2;
  bodyGroup.add(legStump);
  detachableParts.push({
    mesh: rightLeg,
    detachAtStage: 3,
    stumpMesh: legStump,
    color: '#2E56C8',
    detached: false,
  });

  // Hanging streamers
  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.04, 0),
    palette,
    8,
    [0.64, 1.05],
    0.28,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.62;
  root.add(createVHarness(-0.34, 0.34, 1.04, ropeAttachY));
  const damageGroup = createDamageOverlay(0.82, 0.44, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.42,
    ropeAttachY,
  );
}

/* ============================================================================
   2. CURSOR — Dark Isometric Cube Hexagon with Raised 3D White Arrow
============================================================================ */
export function buildCursorPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#F8FAFC', '#6B6B6B', '#3A3A3A', '#1C1B18'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const hexRadius = 1.24;
  const depth = 0.58;

  // Point-up regular hexagon (90°, 150°, 210°, 270°, 330°, 30°)
  const hexShape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const angle = THREE.MathUtils.degToRad(90 + i * 60);
    const vx = Math.cos(angle) * hexRadius;
    const vy = Math.sin(angle) * hexRadius;
    if (i === 0) hexShape.moveTo(vx, vy);
    else hexShape.lineTo(vx, vy);
  }
  hexShape.closePath();

  const hexGeom = new THREE.ExtrudeGeometry(hexShape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.04,
    bevelSegments: 3,
    curveSegments: 8,
  });
  hexGeom.translate(0, 0, -depth / 2);
  normalizePlanarUVs(hexGeom, -hexRadius - 0.04, hexRadius + 0.04, -hexRadius - 0.04, hexRadius + 0.04);

  const cubeMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const cx = size / 2;
      const cy = size / 2;
      const rad = size * 0.49;
      const pt = (deg: number) => {
        const a = THREE.MathUtils.degToRad(deg);
        // Canvas Y is downward, so negate sin(a) to match 3D orientation
        return [cx + Math.cos(a) * rad, cy - Math.sin(a) * rad] as const;
      };
      const top = pt(90);
      const topLeft = pt(150);
      const botLeft = pt(210);
      const bot = pt(270);
      const botRight = pt(330);
      const topRight = pt(30);

      ctx.fillStyle = '#1C1B18';
      ctx.fillRect(0, 0, size, size);

      const fillPoly = (pts: ReadonlyArray<readonly [number, number]>, color: string) => {
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      };

      // Isometric dark cube interior facets
      fillPoly([top, topRight, [cx, cy], topLeft], '#575551');
      fillPoly([topLeft, [cx, cy], bot, botLeft], '#3E3D3A');
      fillPoly([topRight, botRight, bot, [cx, cy]], '#2B2A28');
      // Subtle top-left bevel sheen
      fillPoly([top, [cx, cy], botLeft, topLeft], '#4A4844');

      // Subtle dark crisp inner edge lines
      ctx.strokeStyle = 'rgba(20, 19, 17, 0.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(top[0], top[1]);
      ctx.lineTo(cx, cy);
      ctx.lineTo(botLeft[0], botLeft[1]);
      ctx.moveTo(cx, cy);
      ctx.lineTo(botRight[0], botRight[1]);
      ctx.stroke();

      // Subtle horizontal crepe bands
      for (let y = 0; y < size; y += 20) {
        ctx.fillStyle = y % 40 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
        ctx.fillRect(0, y, size, 5);
      }
    },
    '#3A3A3A',
    2602,
    { rows: 16 },
  );

  const hexMesh = new THREE.Mesh(hexGeom, cubeMat);
  hexMesh.castShadow = true;
  hexMesh.receiveShadow = true;
  bodyGroup.add(hexMesh);
  detachableParts.push({ mesh: hexMesh, detachAtStage: 4, color: '#3A3A3A', detached: false });

  // Perimeter monochrome fringes around the hexagon
  const hexFringes = createPerimeterFringes(hexShape, '#575551', depth + 0.03, 66);
  bodyGroup.add(hexFringes.mesh);
  fringePools.push(hexFringes.pool);

  // Raised 3D two-facet white/pearl Cursor arrow on the front face
  const arrowDepth = 0.085;
  const arrowZ = depth / 2 + 0.045;

  // Upper bright white triangle facet: (-0.96, 0.54) -> (0.96, 0.54) -> (0, 0)
  const upperTri = new THREE.Shape();
  upperTri.moveTo(-0.96, 0.54);
  upperTri.lineTo(0.96, 0.54);
  upperTri.lineTo(0, 0);
  upperTri.closePath();
  const upperGeom = new THREE.ExtrudeGeometry(upperTri, {
    depth: arrowDepth,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  scaleGeometryUVs(upperGeom, 0.7, 0.7);
  const upperMat = getCrepeMaterial(['#FFFFFF', '#F3F4F6'], {
    rows: 10,
    metallic: true,
    seed: 2612,
  });
  const upperMesh = new THREE.Mesh(upperGeom, upperMat);
  upperMesh.position.set(0, 0, arrowZ);
  upperMesh.castShadow = true;
  bodyGroup.add(upperMesh);

  const upperStump = createCardboardStump(0.18, true, palette);
  upperStump.position.set(0, 0.34, depth / 2 + 0.02);
  bodyGroup.add(upperStump);
  detachableParts.push({
    mesh: upperMesh,
    detachAtStage: 2,
    stumpMesh: upperStump,
    color: '#F8FAFC',
    detached: false,
  });

  // Right-lower pearl-silver triangle facet: (0.96, 0.54) -> (0, -1.04) -> (0, 0)
  const lowerTri = new THREE.Shape();
  lowerTri.moveTo(0.96, 0.54);
  lowerTri.lineTo(0, -1.04);
  lowerTri.lineTo(0, 0);
  lowerTri.closePath();
  const lowerGeom = new THREE.ExtrudeGeometry(lowerTri, {
    depth: arrowDepth,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  scaleGeometryUVs(lowerGeom, 0.7, 0.7);
  const lowerMat = getCrepeMaterial(['#E2E5EA', '#D1D5DB'], {
    rows: 10,
    metallic: true,
    seed: 2613,
  });
  const lowerMesh = new THREE.Mesh(lowerGeom, lowerMat);
  lowerMesh.position.set(0, 0, arrowZ - 0.01);
  lowerMesh.rotation.y = 0.04;
  lowerMesh.castShadow = true;
  bodyGroup.add(lowerMesh);

  const lowerStump = createCardboardStump(0.16, true, palette);
  lowerStump.position.set(0.28, -0.28, depth / 2 + 0.02);
  bodyGroup.add(lowerStump);
  detachableParts.push({
    mesh: lowerMesh,
    detachAtStage: 3,
    stumpMesh: lowerStump,
    color: '#D1D5DB',
    detached: false,
  });

  // Side monochrome tassels (detach Stage 1)
  const leftTassel = createStreamerCluster(
    new THREE.Vector3(-1.08, -0.62, 0),
    ['#F8FAFC', '#6B6B6B', '#1C1B18'],
    3,
    [0.52, 0.78],
    0.08,
  );
  const rightTassel = createStreamerCluster(
    new THREE.Vector3(1.08, -0.62, 0),
    ['#F8FAFC', '#6B6B6B', '#1C1B18'],
    3,
    [0.52, 0.78],
    0.08,
  );
  const sideTassels = new THREE.Group();
  sideTassels.add(leftTassel.group, rightTassel.group);
  bodyGroup.add(sideTassels);
  streamers.push(...leftTassel.ribbons, ...rightTassel.ribbons);
  detachableParts.push({ mesh: sideTassels, detachAtStage: 1, color: '#6B6B6B', detached: false });

  // Bottom streamer cluster
  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.24, 0),
    palette,
    8,
    [0.68, 1.12],
    0.22,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.66;
  root.add(createVHarness(-0.28, 0.28, 1.06, ropeAttachY));
  const damageGroup = createDamageOverlay(0.84, depth / 2 + 0.14, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.44,
    ropeAttachY,
  );
}

/* ============================================================================
   3. GOOGLE — Authentic 4-Segment 3D Letter "G"
============================================================================ */
function makeAnnularArcShape(
  innerR: number,
  outerR: number,
  startDeg: number,
  endDeg: number,
  segments = 24,
): THREE.Shape {
  const s = new THREE.Shape();
  const startRad = THREE.MathUtils.degToRad(startDeg);
  const endRad = THREE.MathUtils.degToRad(endDeg);
  s.moveTo(Math.cos(startRad) * outerR, Math.sin(startRad) * outerR);
  s.absarc(0, 0, outerR, startRad, endRad, false);
  const endInnerX = Math.cos(endRad) * innerR;
  const endInnerY = Math.sin(endRad) * innerR;
  s.lineTo(endInnerX, endInnerY);
  s.absarc(0, 0, innerR, endRad, startRad, true);
  s.closePath();
  // Keep segment resolution smooth for fringes
  void segments;
  return s;
}

export function buildGooglePinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#EA4335', '#FBBC04', '#34A853', '#4285F4'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const outerR = 1.18;
  const innerR = 0.68;
  const depth = 0.54;

  const extrudeOpts: THREE.ExtrudeGeometryOptions = {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.032,
    bevelSegments: 3,
    curveSegments: 28,
  };

  const makeSegment = (
    shape: THREE.Shape,
    color: string,
    seed: number,
    fringeCount: number,
  ): THREE.Group => {
    const grp = new THREE.Group();
    const geom = new THREE.ExtrudeGeometry(shape, extrudeOpts);
    geom.translate(0, 0, -depth / 2);
    scaleGeometryUVs(geom, 0.55, 0.55);
    const mat = getCrepeMaterial([color], { rows: 14, seed });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    grp.add(mesh);

    const fringes = createPerimeterFringes(shape, color, depth + 0.03, fringeCount);
    grp.add(fringes.mesh);
    fringePools.push(fringes.pool);
    return grp;
  };

  // 1. Red top arc (42° -> 153°) — Stage 4
  const redShape = makeAnnularArcShape(innerR, outerR, 42, 153);
  const redGrp = makeSegment(redShape, '#EA4335', 2620, 42);
  bodyGroup.add(redGrp);
  detachableParts.push({ mesh: redGrp, detachAtStage: 4, color: '#EA4335', detached: false });

  // 2. Yellow left arc (151° -> 219°) — Stage 1
  const yellowShape = makeAnnularArcShape(innerR, outerR, 151, 219);
  const yellowGrp = makeSegment(yellowShape, '#FBBC04', 2621, 32);
  bodyGroup.add(yellowGrp);

  const yellowStump = createCardboardStump(0.18, true, palette);
  yellowStump.position.set(-0.82, 0.42, 0);
  bodyGroup.add(yellowStump);
  detachableParts.push({
    mesh: yellowGrp,
    detachAtStage: 1,
    stumpMesh: yellowStump,
    color: '#FBBC04',
    detached: false,
  });

  // 3. Green bottom arc (217° -> 319°) — Stage 3
  const greenShape = makeAnnularArcShape(innerR, outerR, 217, 319);
  const greenGrp = makeSegment(greenShape, '#34A853', 2622, 42);
  bodyGroup.add(greenGrp);

  const greenStump = createCardboardStump(0.18, true, palette);
  greenStump.position.set(0.62, -0.68, 0);
  bodyGroup.add(greenStump);
  detachableParts.push({
    mesh: greenGrp,
    detachAtStage: 3,
    stumpMesh: greenStump,
    color: '#34A853',
    detached: false,
  });

  // 4. Blue right arc (317° -> 368°) + horizontal crossbar — Stage 2
  const blueGrp = new THREE.Group();
  const blueArcShape = makeAnnularArcShape(innerR, outerR, 317, 368);
  const blueArc = makeSegment(blueArcShape, '#4285F4', 2623, 28);
  blueGrp.add(blueArc);

  const barShape = makeRoundedRectShape(1.14, 0.42, 0.04);
  const barGeom = new THREE.ExtrudeGeometry(barShape, {
    ...extrudeOpts,
    bevelSize: 0.025,
  });
  barGeom.translate(0, 0, -depth / 2);
  scaleGeometryUVs(barGeom, 0.55, 0.55);
  const barMat = getCrepeMaterial(['#4285F4', '#2F74EC'], { rows: 10, seed: 2624 });
  const barMesh = new THREE.Mesh(barGeom, barMat);
  barMesh.position.set(0.59, 0.0, 0);
  barMesh.castShadow = true;
  barMesh.receiveShadow = true;
  blueGrp.add(barMesh);

  const barFringes = createPerimeterFringes(barShape, '#4285F4', depth + 0.03, 22);
  barFringes.mesh.position.set(0.59, 0.0, 0);
  blueGrp.add(barFringes.mesh);
  fringePools.push(barFringes.pool);

  bodyGroup.add(blueGrp);

  const blueStump = createCardboardStump(0.18, true, palette);
  blueStump.position.set(0.66, -0.62, 0);
  bodyGroup.add(blueStump);
  detachableParts.push({
    mesh: blueGrp,
    detachAtStage: 2,
    stumpMesh: blueStump,
    color: '#4285F4',
    detached: false,
  });

  // Hanging 4-color streamers at bottom
  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.16, 0),
    palette,
    9,
    [0.68, 1.12],
    0.34,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.62;
  root.add(createVHarness(-0.42, 0.42, 1.02, ropeAttachY));
  const damageGroup = createDamageOverlay(0.84, depth / 2 + 0.06, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.44,
    ropeAttachY,
  );
}

/* ============================================================================
   4. GROK BOT — Glossy 3D Black Sphere with Raised White Pill Eyes
============================================================================ */
export function buildGrokBotPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#141519', '#2A2D35', '#FFFFFF', '#9CA3AF'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const radius = 1.04;

  const sphereMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      // Rich obsidian-black radial shading with soft charcoal highlight for crisp 3D depth
      const grad = ctx.createRadialGradient(
        size * 0.36,
        size * 0.28,
        size * 0.05,
        size * 0.5,
        size * 0.52,
        size * 0.64,
      );
      grad.addColorStop(0.0, '#2D313B');
      grad.addColorStop(0.42, '#15171D');
      grad.addColorStop(1.0, '#090A0D');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Subtle horizontal crepe-paper texture bands
      for (let y = 0; y < size; y += 20) {
        ctx.fillStyle = y % 40 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(0, y, size, 4);
      }
    },
    '#141519',
    2614,
    { rows: 16 },
  );
  sphereMat.roughness = 0.28;
  sphereMat.metalness = 0.18;

  const bodyGeom = new THREE.SphereGeometry(radius, 42, 32);
  const sphereMesh = new THREE.Mesh(bodyGeom, sphereMat);
  sphereMesh.castShadow = true;
  sphereMesh.receiveShadow = true;
  bodyGroup.add(sphereMesh);
  detachableParts.push({ mesh: sphereMesh, detachAtStage: 4, color: '#141519', detached: false });

  // Signature two proud 3D glossy pure-white pill eyes mounted flush along the sphere normal
  const eyeMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    emissive: '#FFFFFF',
    emissiveIntensity: 0.22,
    roughness: 0.16,
    metalness: 0.04,
  });

  const placeEyeOnSphere = (azimuth: number, elevation: number, rollZ: number) => {
    const nx = Math.sin(azimuth) * Math.cos(elevation);
    const ny = Math.sin(elevation);
    const nz = Math.cos(azimuth) * Math.cos(elevation);
    const normal = new THREE.Vector3(nx, ny, nz).normalize();

    const eyeGeom = new THREE.CapsuleGeometry(0.115, 0.22, 10, 18);
    eyeGeom.scale(1, 1, 0.72);
    const eye = new THREE.Mesh(eyeGeom, eyeMat);
    eye.position.copy(normal).multiplyScalar(radius - 0.01);
    eye.lookAt(normal.clone().multiplyScalar(2));
    eye.rotateZ(rollZ);
    eye.castShadow = true;
    bodyGroup.add(eye);
  };

  placeEyeOnSphere(0.16, 0.26, 0.28);
  placeEyeOnSphere(0.50, 0.34, 0.24);

  // Subtle charcoal & white perimeter crepe fringes tucked behind the front hemisphere
  const contourShape = makeCircleShape(radius, 42);
  const charcoalFringes = createPerimeterFringes(contourShape, '#2A2D35', 0.28, 42);
  charcoalFringes.mesh.position.z = -0.18;
  bodyGroup.add(charcoalFringes.mesh);
  fringePools.push(charcoalFringes.pool);

  const whiteFringes = createPerimeterFringes(contourShape, '#F8FAFC', 0.18, 18);
  whiteFringes.mesh.position.z = -0.26;
  whiteFringes.mesh.rotation.z = 0.08;
  bodyGroup.add(whiteFringes.mesh);
  fringePools.push(whiteFringes.pool);

  // Detachable monochrome crepe side tassels & bottom streamers
  const leftTassel = createStreamerCluster(
    new THREE.Vector3(-0.98, -0.34, 0),
    ['#141519', '#9CA3AF', '#FFFFFF'],
    3,
    [0.54, 0.84],
    0.08,
  );
  bodyGroup.add(leftTassel.group);
  streamers.push(...leftTassel.ribbons);
  detachableParts.push({ mesh: leftTassel.group, detachAtStage: 1, color: '#141519', detached: false });

  const rightTassel = createStreamerCluster(
    new THREE.Vector3(0.98, -0.34, 0),
    ['#FFFFFF', '#2A2D35', '#9CA3AF'],
    3,
    [0.54, 0.84],
    0.08,
  );
  bodyGroup.add(rightTassel.group);
  streamers.push(...rightTassel.ribbons);
  detachableParts.push({ mesh: rightTassel.group, detachAtStage: 2, color: '#2A2D35', detached: false });

  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.04, 0),
    palette,
    8,
    [0.68, 1.12],
    0.26,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);
  detachableParts.push({ mesh: bottom.group, detachAtStage: 3, color: '#9CA3AF', detached: false });

  const ropeAttachY = 1.56;
  root.add(createVHarness(-0.28, 0.28, 0.94, ropeAttachY));
  const damageGroup = createDamageOverlay(0.80, radius + 0.06, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.38,
    ropeAttachY,
  );
}

/* ============================================================================
   5. MUSE — Cozy Cream Plush Yeti Mascot Waving with Rosy Cheeks
============================================================================ */
export function buildMusePinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#E6D6BE', '#F5E7D2', '#F2B8A8', '#261A16'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const furMat = getCrepeMaterial(['#E5D4BA', '#EDE0CA', '#DAC6A8'], {
    rows: 16,
    seed: 2630,
  });
  const faceMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const grad = ctx.createRadialGradient(
        size * 0.5,
        size * 0.42,
        size * 0.08,
        size * 0.5,
        size * 0.5,
        size * 0.55,
      );
      grad.addColorStop(0.0, '#FFF6EA');
      grad.addColorStop(0.8, '#F8EBDA');
      grad.addColorStop(1.0, '#EBDBCA');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Soft rosy-peach oval cheeks
      for (const cx of [size * 0.24, size * 0.76]) {
        const blush = ctx.createRadialGradient(cx, size * 0.62, 4, cx, size * 0.62, size * 0.16);
        blush.addColorStop(0, 'rgba(242, 181, 165, 0.85)');
        blush.addColorStop(1, 'rgba(242, 181, 165, 0)');
        ctx.fillStyle = blush;
        ctx.fillRect(0, 0, size, size);
      }
    },
    '#F8EBDA',
    2605,
    { rows: 12 },
  );
  const darkMat = new THREE.MeshStandardMaterial({ color: '#1F1612', roughness: 0.22 });
  const glintMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.2 });

  // Seamless rounded hooded body
  const mainBodyGroup = new THREE.Group();

  const headDome = new THREE.Mesh(new THREE.SphereGeometry(0.64, 28, 22), furMat);
  headDome.position.set(0, 0.36, 0);
  headDome.scale.set(1.0, 0.96, 0.84);
  headDome.castShadow = true;
  headDome.receiveShadow = true;
  mainBodyGroup.add(headDome);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.68, 28, 22), furMat);
  belly.position.set(0, -0.24, 0);
  belly.scale.set(0.98, 1.06, 0.80);
  belly.castShadow = true;
  belly.receiveShadow = true;
  mainBodyGroup.add(belly);

  // Soft hood rim blending head to belly
  const torsoCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.60, 0.65, 0.52, 24), furMat);
  torsoCollar.position.set(0, 0.08, 0);
  torsoCollar.scale.set(1, 1, 0.80);
  torsoCollar.castShadow = true;
  mainBodyGroup.add(torsoCollar);

  // Inset pale peach-cream oval face plate
  const faceGeom = new THREE.SphereGeometry(0.42, 24, 18);
  faceGeom.scale(0.94, 0.72, 0.42);
  const faceMesh = new THREE.Mesh(faceGeom, faceMat);
  faceMesh.position.set(0, 0.42, 0.42);
  mainBodyGroup.add(faceMesh);

  // Two glossy black bead eyes + white catchlights
  for (const ex of [-0.18, 0.18]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 12), darkMat);
    eye.position.set(ex, 0.45, 0.585);
    mainBodyGroup.add(eye);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), glintMat);
    glint.position.set(ex + 0.016, 0.468, 0.625);
    mainBodyGroup.add(glint);
  }

  // Tiny curved black smile arc
  const smileGeom = new THREE.TorusGeometry(0.085, 0.016, 8, 20, Math.PI * 0.72);
  const smile = new THREE.Mesh(smileGeom, darkMat);
  smile.position.set(0, 0.39, 0.59);
  smile.rotation.z = Math.PI + Math.PI * 0.14;
  mainBodyGroup.add(smile);

  // Cream/peach perimeter fringes around body silhouette
  const bodyFringeShape = makeRoundedRectShape(1.36, 1.72, 0.62);
  const bodyFringes = createPerimeterFringes(bodyFringeShape, '#E5D4BA', 0.56, 62);
  bodyFringes.mesh.position.set(0, 0.04, 0);
  mainBodyGroup.add(bodyFringes.mesh);
  fringePools.push(bodyFringes.pool);

  bodyGroup.add(mainBodyGroup);
  detachableParts.push({ mesh: mainBodyGroup, detachAtStage: 4, color: '#E6D6BE', detached: false });

  // Raised waving arm on viewer's right (detaches Stage 1)
  const rightArmGrp = new THREE.Group();
  rightArmGrp.position.set(0.60, 0.10, 0.04);
  rightArmGrp.rotation.z = 0.72;
  const rArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.44, 10, 14), furMat);
  rArm.position.set(0, 0.24, 0);
  rArm.castShadow = true;
  rightArmGrp.add(rArm);
  const rThumb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), furMat);
  rThumb.position.set(-0.14, 0.38, 0.05);
  rightArmGrp.add(rThumb);
  bodyGroup.add(rightArmGrp);

  const rightStump = createCardboardStump(0.13, true, palette);
  rightStump.position.set(0.56, 0.06, 0.04);
  rightStump.rotation.y = Math.PI / 2;
  bodyGroup.add(rightStump);
  detachableParts.push({
    mesh: rightArmGrp,
    detachAtStage: 1,
    stumpMesh: rightStump,
    color: '#EDE0CA',
    detached: false,
  });

  // Relaxed arm on viewer's left (detaches Stage 2)
  const leftArmGrp = new THREE.Group();
  leftArmGrp.position.set(-0.60, -0.02, 0.04);
  leftArmGrp.rotation.z = -0.44;
  const lArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.46, 10, 14), furMat);
  lArm.position.set(0, -0.22, 0);
  lArm.castShadow = true;
  leftArmGrp.add(lArm);
  const lThumb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), furMat);
  lThumb.position.set(0.13, -0.34, 0.05);
  leftArmGrp.add(lThumb);
  bodyGroup.add(leftArmGrp);

  const leftStump = createCardboardStump(0.13, true, palette);
  leftStump.position.set(-0.56, -0.02, 0.04);
  leftStump.rotation.y = -Math.PI / 2;
  bodyGroup.add(leftStump);
  detachableParts.push({
    mesh: leftArmGrp,
    detachAtStage: 2,
    stumpMesh: leftStump,
    color: '#DAC6A8',
    detached: false,
  });

  // Two stubby cream legs (right leg detaches Stage 3)
  const legGeom = new THREE.CapsuleGeometry(0.18, 0.24, 10, 14);
  const leftLeg = new THREE.Mesh(legGeom, furMat);
  leftLeg.position.set(-0.24, -0.88, 0);
  leftLeg.castShadow = true;
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeom, furMat);
  rightLeg.position.set(0.24, -0.88, 0);
  rightLeg.castShadow = true;
  bodyGroup.add(rightLeg);

  const legStump = createCardboardStump(0.13, true, palette);
  legStump.position.set(0.24, -0.76, 0);
  legStump.rotation.x = Math.PI / 2;
  bodyGroup.add(legStump);
  detachableParts.push({
    mesh: rightLeg,
    detachAtStage: 3,
    stumpMesh: legStump,
    color: '#E5D4BA',
    detached: false,
  });

  // Pastel bottom streamers
  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.06, 0),
    ['#F2B8A8', '#F5E7D2', '#E6D6BE', '#FDE2D9'],
    8,
    [0.64, 1.06],
    0.26,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.62;
  root.add(createVHarness(-0.32, 0.32, 0.88, ropeAttachY));
  const damageGroup = createDamageOverlay(0.76, 0.56, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.42,
    ropeAttachY,
  );
}

/* ============================================================================
   6. DEEPSEEK — Cobalt-Blue Whale with White Belly & Twin Tail Flukes
============================================================================ */
export function buildDeepSeekPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#4D6BFE', '#3B56E8', '#FFFFFF', '#93AEFF'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const depth = 0.50;
  const whaleBlueMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, '#5E7BFF');
      grad.addColorStop(0.55, '#4D6BFE');
      grad.addColorStop(1, '#3B56E8');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      for (let y = 0; y < size; y += 18) {
        ctx.fillStyle = y % 36 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(20,30,100,0.06)';
        ctx.fillRect(0, y, size, 5);
      }
    },
    '#4D6BFE',
    2606,
    { rows: 16 },
  );
  const tailMat = getCrepeMaterial(['#4D6BFE', '#3B56E8'], { rows: 12, seed: 2640 });
  const whiteMat = getCrepeMaterial(['#FFFFFF', '#F2F5FF'], { rows: 10, seed: 2641 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: '#3B56E8', roughness: 0.35 });

  // Main curved whale body silhouette (facing left-to-right arc like the DeepSeek mark)
  const whaleShape = new THREE.Shape();
  whaleShape.moveTo(-1.12, -0.02);
  // Forehead arching smoothly up to back & small dorsal fin
  whaleShape.bezierCurveTo(-1.16, 0.72, -0.58, 0.96, -0.02, 0.88);
  whaleShape.quadraticCurveTo(0.08, 1.06, 0.14, 1.08);
  whaleShape.quadraticCurveTo(0.18, 0.90, 0.18, 0.82);
  // Upper back curving down into narrow tail waist and rising right
  whaleShape.bezierCurveTo(0.46, 0.64, 0.56, 0.24, 0.68, 0.20);
  whaleShape.bezierCurveTo(0.84, 0.18, 0.94, 0.38, 0.98, 0.46);
  // Underside of tail waist sweeping down around big rounded belly
  whaleShape.bezierCurveTo(1.06, 0.18, 0.96, -0.24, 0.72, -0.44);
  whaleShape.bezierCurveTo(0.42, -0.78, -0.22, -0.96, -0.74, -0.78);
  whaleShape.bezierCurveTo(-1.04, -0.66, -1.14, -0.36, -1.12, -0.02);
  whaleShape.closePath();

  const whaleGeom = new THREE.ExtrudeGeometry(whaleShape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.038,
    bevelSegments: 3,
    curveSegments: 28,
  });
  whaleGeom.translate(0, 0, -depth / 2);
  normalizePlanarUVs(whaleGeom, -1.2, 1.15, -1.0, 1.15);

  const whaleMesh = new THREE.Mesh(whaleGeom, whaleBlueMat);
  whaleMesh.castShadow = true;
  whaleMesh.receiveShadow = true;
  bodyGroup.add(whaleMesh);
  detachableParts.push({ mesh: whaleMesh, detachAtStage: 4, color: '#4D6BFE', detached: false });

  // Perimeter royal-blue fringes around whale body
  const whaleFringes = createPerimeterFringes(whaleShape, '#4D6BFE', depth + 0.03, 72);
  bodyGroup.add(whaleFringes.mesh);
  fringePools.push(whaleFringes.pool);

  // Iconic sculpted white curved belly inlay (front & back)
  const bellyShape = new THREE.Shape();
  bellyShape.moveTo(-0.98, -0.10);
  bellyShape.bezierCurveTo(-0.98, -0.48, -0.66, -0.74, -0.18, -0.72);
  bellyShape.bezierCurveTo(0.14, -0.70, 0.34, -0.58, 0.42, -0.42);
  bellyShape.bezierCurveTo(0.12, -0.42, -0.14, -0.30, -0.38, -0.16);
  bellyShape.bezierCurveTo(-0.62, -0.02, -0.82, 0.04, -0.98, -0.10);
  bellyShape.closePath();

  const bellyGeom = new THREE.ExtrudeGeometry(bellyShape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 20,
  });
  for (const zPos of [depth / 2 + 0.02, -depth / 2 - 0.07]) {
    const bMesh = new THREE.Mesh(bellyGeom, whiteMat);
    bMesh.position.set(0, 0, zPos);
    bodyGroup.add(bMesh);
  }

  // Iconic white eye patch + blue pupil dot on cheek (front & back)
  const eyePatchShape = new THREE.Shape();
  eyePatchShape.moveTo(-0.18, 0.06);
  eyePatchShape.bezierCurveTo(-0.04, 0.22, 0.14, 0.16, 0.16, -0.02);
  eyePatchShape.bezierCurveTo(0.14, -0.16, -0.06, -0.14, -0.16, -0.04);
  eyePatchShape.closePath();
  const eyePatchGeom = new THREE.ExtrudeGeometry(eyePatchShape, {
    depth: 0.045,
    bevelEnabled: false,
    curveSegments: 16,
  });
  for (const side of [1, -1]) {
    const ePatch = new THREE.Mesh(eyePatchGeom, whiteMat);
    ePatch.position.set(0.16, 0.10, side > 0 ? depth / 2 + 0.025 : -depth / 2 - 0.07);
    bodyGroup.add(ePatch);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), pupilMat);
    pupil.scale.set(1, 1, 0.5);
    pupil.position.set(0.04, 0.08, side > 0 ? depth / 2 + 0.07 : -depth / 2 - 0.07);
    bodyGroup.add(pupil);
  }

  // Detachable twin curved tail flukes on upper-right (Stage 1)
  const flukesGrp = new THREE.Group();
  flukesGrp.position.set(0.86, 0.42, 0);

  const leftFluke = new THREE.Shape();
  leftFluke.moveTo(-0.06, -0.04);
  leftFluke.bezierCurveTo(-0.18, 0.26, -0.12, 0.52, -0.02, 0.62);
  leftFluke.bezierCurveTo(0.12, 0.48, 0.18, 0.24, 0.10, -0.02);
  leftFluke.closePath();

  const rightFluke = new THREE.Shape();
  rightFluke.moveTo(0.04, -0.02);
  rightFluke.bezierCurveTo(0.24, 0.12, 0.50, 0.28, 0.58, 0.46);
  rightFluke.bezierCurveTo(0.60, 0.18, 0.40, -0.10, 0.10, -0.14);
  rightFluke.closePath();

  const flukeOpts: THREE.ExtrudeGeometryOptions = {
    depth: 0.36,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.025,
    bevelSegments: 2,
    curveSegments: 18,
  };
  for (const fShape of [leftFluke, rightFluke]) {
    const fGeom = new THREE.ExtrudeGeometry(fShape, flukeOpts);
    fGeom.translate(0, 0, -0.18);
    scaleGeometryUVs(fGeom, 0.7, 0.7);
    const fMesh = new THREE.Mesh(fGeom, tailMat);
    fMesh.castShadow = true;
    flukesGrp.add(fMesh);
  }
  bodyGroup.add(flukesGrp);

  const flukeStump = createCardboardStump(0.15, true, palette);
  flukeStump.position.set(0.84, 0.36, 0);
  bodyGroup.add(flukeStump);
  detachableParts.push({
    mesh: flukesGrp,
    detachAtStage: 1,
    stumpMesh: flukeStump,
    color: '#4D6BFE',
    detached: false,
  });

  // Detachable lower-right pectoral fin (Stage 2)
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.bezierCurveTo(0.24, 0.06, 0.48, -0.04, 0.54, -0.16);
  finShape.bezierCurveTo(0.36, -0.26, 0.10, -0.22, -0.04, -0.10);
  finShape.closePath();
  const finGeom = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.32,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 16,
  });
  finGeom.translate(0, 0, -0.16);
  const finMesh = new THREE.Mesh(finGeom, tailMat);
  finMesh.position.set(0.38, -0.52, 0.02);
  finMesh.castShadow = true;
  bodyGroup.add(finMesh);

  const finStump = createCardboardStump(0.13, true, palette);
  finStump.position.set(0.36, -0.52, 0.02);
  bodyGroup.add(finStump);
  detachableParts.push({
    mesh: finMesh,
    detachAtStage: 2,
    stumpMesh: finStump,
    color: '#3B56E8',
    detached: false,
  });

  // Bottom streamer cluster (Stage 3)
  const bottom = createStreamerCluster(
    new THREE.Vector3(-0.14, -0.84, 0),
    palette,
    8,
    [0.64, 1.06],
    0.34,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);
  detachableParts.push({ mesh: bottom.group, detachAtStage: 3, color: '#93AEFF', detached: false });

  const ropeAttachY = 1.56;
  root.add(createVHarness(-0.46, 0.24, 0.80, ropeAttachY));
  const damageGroup = createDamageOverlay(0.80, depth / 2 + 0.08, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.44,
    ropeAttachY,
  );
}

/* ============================================================================
   7. GITHUB COPILOT — Turquoise/Green-to-Blue Helmet with Aviator Goggles
============================================================================ */
export function buildCopilotPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#2DD4BF', '#22C55E', '#2563EB', '#F8FAFC'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const headW = 1.76;
  const headH = 1.38;
  const headD = 0.80;

  // Domed helmet silhouette
  const helmetShape = new THREE.Shape();
  helmetShape.moveTo(-headW / 2, -0.44);
  helmetShape.quadraticCurveTo(-headW / 2, -headH / 2, -0.52, -headH / 2);
  helmetShape.lineTo(0.52, -headH / 2);
  helmetShape.quadraticCurveTo(headW / 2, -headH / 2, headW / 2, -0.44);
  helmetShape.bezierCurveTo(headW / 2, 0.42, 0.56, headH / 2, 0, headH / 2 + 0.08);
  helmetShape.bezierCurveTo(-0.56, headH / 2, -headW / 2, 0.42, -headW / 2, -0.44);
  helmetShape.closePath();

  const helmetGeom = new THREE.ExtrudeGeometry(helmetShape, {
    depth: headD,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.055,
    bevelSegments: 4,
    curveSegments: 28,
  });
  helmetGeom.translate(0, 0, -headD / 2);
  normalizePlanarUVs(helmetGeom, -headW / 2 - 0.06, headW / 2 + 0.06, -headH / 2 - 0.06, headH / 2 + 0.14);

  const helmetMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      // Sweeping gradient: Lime-Green left -> Cyan-Turquoise top -> Sapphire-Blue right
      const grad = ctx.createLinearGradient(0, size * 0.6, size, size * 0.4);
      grad.addColorStop(0.0, '#38E048');
      grad.addColorStop(0.28, '#22C55E');
      grad.addColorStop(0.52, '#14D8D2');
      grad.addColorStop(0.78, '#1D9BF0');
      grad.addColorStop(1.0, '#1D6FE8');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Luminous turquoise crown glow at top center
      const crownGlow = ctx.createRadialGradient(
        size * 0.5,
        size * 0.14,
        10,
        size * 0.5,
        size * 0.18,
        size * 0.48,
      );
      crownGlow.addColorStop(0, 'rgba(94, 248, 240, 0.72)');
      crownGlow.addColorStop(1, 'rgba(20, 216, 210, 0)');
      ctx.fillStyle = crownGlow;
      ctx.fillRect(0, 0, size, size);

      // Handmade crepe bands
      for (let y = 0; y < size; y += 18) {
        ctx.fillStyle = y % 36 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(12,24,48,0.07)';
        ctx.fillRect(0, y, size, 5);
      }
    },
    '#2DD4BF',
    2607,
    { rows: 16, metallic: true },
  );

  const helmetMesh = new THREE.Mesh(helmetGeom, helmetMat);
  helmetMesh.castShadow = true;
  helmetMesh.receiveShadow = true;
  bodyGroup.add(helmetMesh);
  detachableParts.push({ mesh: helmetMesh, detachAtStage: 4, color: '#2DD4BF', detached: false });

  // Perimeter turquoise crepe fringes
  const helmetFringes = createPerimeterFringes(helmetShape, '#2DD4BF', headD + 0.04, 68);
  bodyGroup.add(helmetFringes.mesh);
  fringePools.push(helmetFringes.pool);

  // Inset white lower faceplate with dark slate border (strict Z spacing to prevent Z-fighting)
  const plateBorderShape = makeRoundedRectShape(1.18, 0.72, 0.18);
  const plateBorderGeom = new THREE.ExtrudeGeometry(plateBorderShape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  const plateBorderMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.4 });
  const plateBorder = new THREE.Mesh(plateBorderGeom, plateBorderMat);
  plateBorder.position.set(0, -0.22, 0.46);
  bodyGroup.add(plateBorder);

  const plateShape = makeRoundedRectShape(1.06, 0.60, 0.14);
  const plateGeom = new THREE.ExtrudeGeometry(plateShape, {
    depth: 0.05,
    bevelEnabled: false,
    curveSegments: 16,
  });
  const plateMat = new THREE.MeshStandardMaterial({ color: '#F3F7FA', roughness: 0.32 });
  const plateMesh = new THREE.Mesh(plateGeom, plateMat);
  plateMesh.position.set(0, -0.22, 0.495);
  bodyGroup.add(plateMesh);

  // Two vertical cobalt-blue pill eyes with bright cyan horizontal specular band
  const eyeBlueMat = new THREE.MeshStandardMaterial({
    color: '#1E40AF',
    roughness: 0.22,
    metalness: 0.15,
  });
  const eyeGlintMat = new THREE.MeshStandardMaterial({
    color: '#7DD3FC',
    emissive: '#38BDF8',
    emissiveIntensity: 0.45,
    roughness: 0.2,
  });
  for (const ex of [-0.22, 0.22]) {
    const eye = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.16, 8, 14), eyeBlueMat);
    eye.scale.set(1, 1, 0.45);
    eye.position.set(ex, -0.22, 0.565);
    bodyGroup.add(eye);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.048, 0.024), eyeGlintMat);
    stripe.position.set(ex, -0.21, 0.602);
    bodyGroup.add(stripe);
  }

  // Oversized aviator goggles mounted across forehead (detaches Stage 3)
  const gogglesGrp = new THREE.Group();
  gogglesGrp.position.set(0, 0.24, 0.495);

  const outerFrameMat = new THREE.MeshStandardMaterial({
    color: '#DCEEFF',
    roughness: 0.28,
    metalness: 0.25,
  });
  const innerBezelMat = new THREE.MeshStandardMaterial({
    color: '#1E3A8A',
    roughness: 0.3,
    metalness: 0.3,
  });
  const lensMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0.0, '#67E8F9');
      grad.addColorStop(0.38, '#38BDF8');
      grad.addColorStop(0.75, '#3B5BFF');
      grad.addColorStop(1.0, '#1D4ED8');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Diagonal glossy glass highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
      ctx.beginPath();
      ctx.moveTo(size * 0.12, size * 0.72);
      ctx.lineTo(size * 0.68, size * 0.10);
      ctx.lineTo(size * 0.86, size * 0.18);
      ctx.lineTo(size * 0.24, size * 0.86);
      ctx.closePath();
      ctx.fill();
    },
    '#38BDF8',
    2608,
    { rows: 8, metallic: true },
  );

  const frameShape = makeRoundedRectShape(0.68, 0.56, 0.16);
  const frameGeom = new THREE.ExtrudeGeometry(frameShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  const bezelShape = makeRoundedRectShape(0.56, 0.44, 0.12);
  const bezelGeom = new THREE.ExtrudeGeometry(bezelShape, {
    depth: 0.04,
    bevelEnabled: false,
  });
  const lensShape = makeRoundedRectShape(0.49, 0.37, 0.10);
  const lensGeom = new THREE.ExtrudeGeometry(lensShape, {
    depth: 0.035,
    bevelEnabled: false,
  });
  normalizePlanarUVs(lensGeom, -0.25, 0.25, -0.19, 0.19);

  for (const gx of [-0.40, 0.40]) {
    const lensUnit = new THREE.Group();
    lensUnit.position.set(gx, 0, 0);
    lensUnit.rotation.y = gx < 0 ? -0.10 : 0.10;

    const frame = new THREE.Mesh(frameGeom, outerFrameMat);
    frame.castShadow = true;
    lensUnit.add(frame);

    const bezel = new THREE.Mesh(bezelGeom, innerBezelMat);
    bezel.position.set(0, 0, 0.115);
    lensUnit.add(bezel);

    const lens = new THREE.Mesh(lensGeom, lensMat);
    lens.position.set(0, 0, 0.140);
    lensUnit.add(lens);

    gogglesGrp.add(lensUnit);
  }

  // Center metallic bridge
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.11), innerBezelMat);
  bridge.position.set(0, 0.02, 0.06);
  gogglesGrp.add(bridge);

  bodyGroup.add(gogglesGrp);

  const goggleStump = createCardboardStump(0.18, true, palette);
  goggleStump.position.set(0, 0.24, headD / 2 + 0.02);
  bodyGroup.add(goggleStump);
  detachableParts.push({
    mesh: gogglesGrp,
    detachAtStage: 3,
    stumpMesh: goggleStump,
    color: '#38BDF8',
    detached: false,
  });

  // Left & Right headset earpods with glowing cyan accent stripe & node
  const earNodeMat = new THREE.MeshStandardMaterial({
    color: '#67E8F9',
    emissive: '#22D3EE',
    emissiveIntensity: 0.55,
    roughness: 0.2,
  });
  const earSpecs: Array<{ x: number; colors: string[]; stage: 1 | 2; seed: number }> = [
    { x: -0.96, colors: ['#22C55E', '#14B8A6'], stage: 1, seed: 2650 },
    { x: 0.96, colors: ['#0EA5E9', '#2563EB'], stage: 2, seed: 2651 },
  ];
  const earGeom = new THREE.ExtrudeGeometry(makeRoundedRectShape(0.28, 0.58, 0.10), {
    depth: 0.44,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  earGeom.translate(0, 0, -0.22);

  for (const spec of earSpecs) {
    const earGrp = new THREE.Group();
    earGrp.position.set(spec.x, -0.14, 0);
    const podMat = getCrepeMaterial(spec.colors, { rows: 10, metallic: true, seed: spec.seed });
    const pod = new THREE.Mesh(earGeom, podMat);
    pod.castShadow = true;
    earGrp.add(pod);

    const accentStripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.06), earNodeMat);
    accentStripe.position.set(Math.sign(spec.x) * 0.11, 0.02, 0.21);
    earGrp.add(accentStripe);

    const node = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), earNodeMat);
    node.position.set(Math.sign(spec.x) * 0.11, -0.14, 0.22);
    earGrp.add(node);

    bodyGroup.add(earGrp);

    const stump = createCardboardStump(0.14, true, palette);
    stump.position.set(Math.sign(spec.x) * (headW / 2 - 0.02), -0.14, 0);
    stump.rotation.y = spec.x < 0 ? -Math.PI / 2 : Math.PI / 2;
    bodyGroup.add(stump);

    detachableParts.push({
      mesh: earGrp,
      detachAtStage: spec.stage,
      stumpMesh: stump,
      color: spec.colors[0],
      detached: false,
    });
  }

  // Festive hanging streamers
  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -headH / 2 - 0.02, 0),
    palette,
    9,
    [0.68, 1.12],
    0.34,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.60;
  root.add(createVHarness(-0.44, 0.44, 0.62, ropeAttachY));
  const damageGroup = createDamageOverlay(0.82, 0.66, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.46,
    ropeAttachY,
  );
}
