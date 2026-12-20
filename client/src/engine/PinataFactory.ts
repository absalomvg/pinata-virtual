import * as THREE from 'three';
import type { CustomPinataData, PinataPresetId } from '../../../shared/types';
import {
  buildAnoViejoPinata,
  buildBlueyPinata,
  buildClaudeCodePinata,
  buildDiablitoPinata,
  buildDragonPinata,
  buildGeminiPinata,
  buildGrinchPinata,
  buildLuchadorPinata,
  buildSpidermanPinata,
  buildTeddyBearPinata,
  buildYear2027Pinata,
} from './CharacterPinatas';
import {
  buildCodexPinata,
  buildCopilotPinata,
  buildCursorPinata,
  buildDeepSeekPinata,
  buildGooglePinata,
  buildGrokBotPinata,
  buildMusePinata,
} from './TechPinatas';
import {
  buildAnyaPinata,
  buildChickenJockeyPinata,
  buildHelloKittyPinata,
  buildKpopHuntersPinata,
  buildLabubuPinata,
  buildMermaidPinata,
  buildSailorMoonPinata,
  buildUnicornPinata,
} from './PopPinatas';
import {
  buildChampagne2027Pinata,
  buildStar2027Pinata,
  buildTopHat2027Pinata,
} from './NewYearPinatas';
import { createCrepeMaps, getCrepeMaterial } from './CrepeTexture';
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

export type {
  BuiltPinata,
  DetachedPieceSpawn,
  PeeledFringeSpawn,
  StreamerRibbon,
} from './pinataHelpers';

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

function drawStar5(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  color: string,
  rotation = -Math.PI / 2,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rotation + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Draws stacked horizontal fringed crepe paper strips from top (y=0) to bottom (y=size).
 * Each band spans [start, end] in normalized 0..1 height and renders crisp zigzag cuts.
 */
function drawCrepeBands(
  ctx: CanvasRenderingContext2D,
  size: number,
  bands: Array<{ color: string; end: number; subRows?: number }>,
): void {
  let prevEnd = 0;
  // Draw from bottom upward? No — overlapping strips on real piñatas overlap top OVER bottom,
  // so draw bottom-to-top so upper fringe tips drape cleanly over lower bands.
  const ranges = bands.map((b) => {
    const r = { color: b.color, y0: prevEnd * size, y1: b.end * size, subRows: b.subRows ?? 2 };
    prevEnd = b.end;
    return r;
  });

  // Base fill
  ctx.fillStyle = ranges[ranges.length - 1]?.color ?? '#FCD116';
  ctx.fillRect(0, 0, size, size);

  for (let idx = ranges.length - 1; idx >= 0; idx--) {
    const band = ranges[idx];
    const bandH = band.y1 - band.y0;
    const rows = Math.max(1, band.subRows);
    const rowH = bandH / rows;
    const teeth = 28;
    const toothW = size / teeth;

    for (let r = rows - 1; r >= 0; r--) {
      const topY = band.y0 + r * rowH;
      const botY = topY + rowH + Math.min(18, rowH * 0.28);

      // Subtle contact shadow below each fringed row
      ctx.save();
      ctx.fillStyle = 'rgba(20, 10, 18, 0.2)';
      ctx.beginPath();
      ctx.moveTo(0, topY);
      ctx.lineTo(size, topY);
      ctx.lineTo(size, botY + 3);
      for (let t = teeth; t >= 0; t--) {
        const tx = t * toothW;
        const notch = t % 2 === 0 ? botY + 4 : botY - rowH * 0.24;
        ctx.lineTo(tx, notch);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Main fringed crepe row
      ctx.fillStyle = band.color;
      ctx.beginPath();
      ctx.moveTo(0, topY);
      ctx.lineTo(size, topY);
      ctx.lineTo(size, botY);
      for (let t = teeth; t >= 0; t--) {
        const tx = t * toothW;
        const jitter = (((t * 17 + r * 31 + idx * 13) % 7) - 3) * 1.6;
        const notch = t % 2 === 0 ? botY + jitter : botY - rowH * 0.26 + jitter;
        ctx.lineTo(tx, notch);
      }
      ctx.closePath();
      ctx.fill();

      // Crisp vertical fringe cut lines
      ctx.strokeStyle = 'rgba(0,0,0,0.14)';
      ctx.lineWidth = 1.5;
      for (let t = 1; t < teeth; t++) {
        const tx = t * toothW;
        ctx.beginPath();
        ctx.moveTo(tx, topY + rowH * 0.45);
        ctx.lineTo(tx + ((t % 2) * 2 - 1) * 1.5, botY - rowH * 0.14);
        ctx.stroke();
      }
    }
  }
}

/** Remaps UVs on ExtrudeGeometry so horizontal bands map cleanly 0..1 vertically everywhere */
function normalizePlanarUVs(geom: THREE.BufferGeometry): void {
  geom.computeBoundingBox();
  const bb = geom.boundingBox!;
  const spanX = Math.max(0.01, bb.max.x - bb.min.x);
  const spanY = Math.max(0.01, bb.max.y - bb.min.y);
  const posAttr = geom.attributes.position as THREE.BufferAttribute;
  const uvAttr = geom.attributes.uv as THREE.BufferAttribute;

  for (let i = 0; i < posAttr.count; i++) {
    const u = (posAttr.getX(i) - bb.min.x) / spanX;
    const v = (posAttr.getY(i) - bb.min.y) / spanY;
    uvAttr.setXY(i, u, v);
  }
  uvAttr.needsUpdate = true;
}

/**
 * Classic Boxy Rainbow Mexican Burrito Piñata (facing left -X)
 * Closely matched to reference photo:
 * - Ears: Red -> Orange -> Yellow
 * - Head & Neck: Yellow -> Orange -> Red (with yellow cheek stars) -> Purple collar
 * - White snout with purple rim, nostrils, curved smile
 * - Torso: Sky Blue (stars) -> Kelly Green (stars) -> Yellow belly
 * - Legs: Yellow -> Orange -> Red -> Purple -> Charcoal hooves
 * - Draped purple/yellow starry saddle blanket + turquoise spiky mane + rainbow tail
 */
function buildBurritoPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#E51D2E', '#FF6B1A', '#FCD116', '#0EA5E9', '#16A34A', '#6D28D9'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  // 1) Materials with exact reference-image horizontal crepe bands
  const earMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      drawCrepeBands(ctx, size, [
        { color: '#E51D2E', end: 0.36, subRows: 2 },
        { color: '#FF6B1A', end: 0.72, subRows: 2 },
        { color: '#FCD116', end: 1.0, subRows: 2 },
      ]);
    },
    '#FF6B1A',
    4201,
    { rows: 14 },
  );

  const headNeckMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      drawCrepeBands(ctx, size, [
        { color: '#FCD116', end: 0.17, subRows: 2 },
        { color: '#FF6B1A', end: 0.38, subRows: 2 },
        { color: '#E51D2E', end: 0.74, subRows: 3 },
        { color: '#6D28D9', end: 1.0, subRows: 2 },
      ]);
    },
    '#E51D2E',
    4202,
    { rows: 18 },
  );

  const torsoMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      drawCrepeBands(ctx, size, [
        { color: '#6D28D9', end: 0.16, subRows: 1 },
        { color: '#0EA5E9', end: 0.54, subRows: 3 },
        { color: '#16A34A', end: 0.84, subRows: 2 },
        { color: '#FCD116', end: 1.0, subRows: 1 },
      ]);
      // Scattered festive stars on blue chest/flank & green belly (matching reference)
      drawStar5(ctx, size * 0.14, size * 0.44, 24, 10, '#FF6B1A', -0.2);
      drawStar5(ctx, size * 0.28, size * 0.48, 22, 9, '#FF6B1A', 0.15);
      drawStar5(ctx, size * 0.48, size * 0.45, 22, 9, '#16A34A', -0.1);
      drawStar5(ctx, size * 0.55, size * 0.4, 24, 10, '#FF6B1A', 0.25);
      drawStar5(ctx, size * 0.62, size * 0.68, 20, 8, '#FF6B1A', 0.1);
      drawStar5(ctx, size * 0.74, size * 0.74, 18, 8, '#FCD116', -0.25);
      drawStar5(ctx, size * 0.35, size * 0.72, 18, 8, '#FCD116', 0.3);
    },
    '#0EA5E9',
    4203,
    { rows: 18 },
  );

  const legMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      drawCrepeBands(ctx, size, [
        { color: '#FCD116', end: 0.22, subRows: 2 },
        { color: '#FF6B1A', end: 0.46, subRows: 2 },
        { color: '#E51D2E', end: 0.68, subRows: 2 },
        { color: '#6D28D9', end: 0.86, subRows: 2 },
        { color: '#222024', end: 1.0, subRows: 1 },
      ]);
    },
    '#FF6B1A',
    4204,
    { rows: 16 },
  );

  const saddleMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      // Deep purple border frame
      ctx.fillStyle = '#6D28D9';
      ctx.fillRect(0, 0, size, size);
      // Yellow inner blanket panel
      const pad = size * 0.16;
      ctx.fillStyle = '#FCD116';
      ctx.fillRect(pad, pad, size - pad * 2, size - pad * 2);

      // Multicolor polka dots along purple border
      const dotColors = ['#E51D2E', '#0EA5E9', '#16A34A', '#FF6B1A', '#FCD116'];
      let dIdx = 0;
      for (let i = 0; i <= 7; i++) {
        const t = pad * 0.5 + (i / 7) * (size - pad);
        for (const [dx, dy] of [
          [t, pad * 0.5],
          [t, size - pad * 0.5],
          [pad * 0.5, t],
          [size - pad * 0.5, t],
        ]) {
          ctx.fillStyle = dotColors[dIdx++ % dotColors.length];
          ctx.beginPath();
          ctx.arc(dx, dy, 13, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Large central red star + surrounding tiny green & blue stars
      drawStar5(ctx, size * 0.5, size * 0.5, size * 0.2, size * 0.082, '#E51D2E');
      const miniStars: Array<[number, number, string]> = [
        [0.27, 0.29, '#16A34A'],
        [0.73, 0.29, '#0EA5E9'],
        [0.27, 0.71, '#0EA5E9'],
        [0.73, 0.71, '#16A34A'],
        [0.5, 0.24, '#FF6B1A'],
        [0.5, 0.76, '#FF6B1A'],
      ];
      for (const [mx, my, col] of miniStars) {
        drawStar5(ctx, size * mx, size * my, 22, 9, col);
      }
    },
    '#6D28D9',
    4205,
    { rows: 12 },
  );

  const snoutWhiteMat = getCrepeMaterial(['#F4F4F6', '#E5E7EB'], { rows: 10, seed: 4211 });
  const purpleCollarMat = getCrepeMaterial(['#6D28D9'], { rows: 8, seed: 4212 });
  const blueManeMat = getCrepeMaterial(['#0EA5E9', '#1D4ED8'], { rows: 8, seed: 4213 });
  const redTrimMat = new THREE.MeshStandardMaterial({ color: '#E51D2E', roughness: 0.75 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.35 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#1B171A', roughness: 0.35 });
  const yellowStarMat = new THREE.MeshStandardMaterial({ color: '#FCD116', roughness: 0.55 });

  // 2) Boxy Folded-Cardboard Torso (facing left -X)
  const torsoDepth = 0.72;
  const torsoShape = new THREE.Shape();
  torsoShape.moveTo(-0.74, -0.44);
  torsoShape.lineTo(0.84, -0.42);
  torsoShape.quadraticCurveTo(0.96, -0.42, 0.96, -0.26);
  torsoShape.lineTo(0.94, 0.32);
  torsoShape.quadraticCurveTo(0.92, 0.48, 0.72, 0.48);
  torsoShape.lineTo(-0.7, 0.46);
  torsoShape.quadraticCurveTo(-0.88, 0.44, -0.88, 0.24);
  torsoShape.lineTo(-0.88, -0.24);
  torsoShape.quadraticCurveTo(-0.88, -0.44, -0.74, -0.44);
  torsoShape.closePath();

  const torsoGeom = new THREE.ExtrudeGeometry(torsoShape, {
    depth: torsoDepth,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.035,
    bevelSegments: 2,
    curveSegments: 16,
  });
  torsoGeom.translate(0, 0, -torsoDepth / 2);
  normalizePlanarUVs(torsoGeom);

  const torso = new THREE.Mesh(torsoGeom, torsoMat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);
  detachableParts.push({ mesh: torso, detachAtStage: 4, color: '#0EA5E9', detached: false });

  const torsoFringes = createPerimeterFringes(torsoShape, '#0EA5E9', torsoDepth + 0.04, 42);
  bodyGroup.add(torsoFringes.mesh);
  fringePools.push(torsoFringes.pool);

  // 3) 4 Sturdy Boxy Rainbow Legs with Charcoal Hooves
  const legGeom = new THREE.CylinderGeometry(0.185, 0.145, 0.86, 4);
  legGeom.rotateY(Math.PI / 4);
  // Normalize vertical UV cleanly 0..1 on the square leg prism
  {
    const pos = legGeom.attributes.position as THREE.BufferAttribute;
    const uv = legGeom.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      uv.setY(i, (pos.getY(i) + 0.43) / 0.86);
    }
    uv.needsUpdate = true;
  }

  const legSpecs: Array<{ pos: [number, number, number]; detachAt: 2 | 3 }> = [
    { pos: [-0.52, -0.82, 0.2], detachAt: 2 },
    { pos: [-0.52, -0.82, -0.2], detachAt: 2 },
    { pos: [0.62, -0.82, 0.2], detachAt: 3 },
    { pos: [0.62, -0.82, -0.2], detachAt: 3 },
  ];
  for (const spec of legSpecs) {
    const [lx, ly, lz] = spec.pos;
    const legMesh = new THREE.Mesh(legGeom, legMat);
    legMesh.position.set(lx, ly, lz);
    legMesh.scale.set(1.12, 1, 0.92);
    legMesh.castShadow = true;
    legMesh.receiveShadow = true;
    bodyGroup.add(legMesh);

    const stump = createCardboardStump(0.17, spec.detachAt === 3, palette);
    stump.position.set(lx, -0.44, lz);
    stump.rotation.x = Math.PI / 2;
    bodyGroup.add(stump);

    detachableParts.push({
      mesh: legMesh,
      detachAtStage: spec.detachAt,
      stumpMesh: stump,
      color: '#FF6B1A',
      detached: false,
    });
  }

  // 4) Upright Sculpted Neck & Head facing LEFT (-X)
  const headGroup = new THREE.Group();
  const neckDepth = 0.56;
  const headNeckShape = new THREE.Shape();
  headNeckShape.moveTo(-0.84, 0.26); // chest junction
  headNeckShape.lineTo(-0.92, 0.62); // front neck/throat
  headNeckShape.lineTo(-1.14, 0.62); // lower jaw under snout
  headNeckShape.lineTo(-1.18, 0.98); // bridge of snout
  headNeckShape.lineTo(-0.82, 1.38); // forehead slope
  headNeckShape.lineTo(-0.36, 1.38); // crown top
  headNeckShape.lineTo(-0.16, 0.58); // back of neck
  headNeckShape.lineTo(-0.14, 0.28); // back shoulder junction
  headNeckShape.closePath();

  const headNeckGeom = new THREE.ExtrudeGeometry(headNeckShape, {
    depth: neckDepth,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.032,
    bevelSegments: 2,
  });
  headNeckGeom.translate(0, 0, -neckDepth / 2);
  normalizePlanarUVs(headNeckGeom);

  const headNeckMesh = new THREE.Mesh(headNeckGeom, headNeckMat);
  headNeckMesh.castShadow = true;
  headNeckMesh.receiveShadow = true;
  headGroup.add(headNeckMesh);

  // Purple collar cuff wrapping the base of the snout + crisp white blocky snout
  const snoutCuff = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.62), purpleCollarMat);
  snoutCuff.position.set(-1.16, 0.8, 0);
  snoutCuff.rotation.z = 0.14;
  headGroup.add(snoutCuff);

  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), snoutWhiteMat);
  snout.position.set(-1.3, 0.78, 0);
  snout.scale.set(0.82, 1.0, 1.24);
  snout.castShadow = true;
  headGroup.add(snout);

  // Red stripe accent over the top of the snout cuff
  const noseBridge = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 0.56), redTrimMat);
  noseBridge.position.set(-1.18, 1.02, 0);
  noseBridge.rotation.z = 0.14;
  headGroup.add(noseBridge);

  // Two dark oval nostrils on the front face of the white snout (-X)
  for (const zSign of [-1, 1]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), darkMat);
    nostril.position.set(-1.49, 0.82, zSign * 0.12);
    nostril.scale.set(0.5, 1.5, 0.85);
    headGroup.add(nostril);
  }

  // Happy black smile, D-shaped eyes, arched eyebrows & yellow cheek stars on BOTH sides
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const r = i % 2 === 0 ? 0.115 : 0.048;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) starShape.moveTo(x, y);
    else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const cheekStarGeom = new THREE.ShapeGeometry(starShape);

  for (const zSign of [-1, 1]) {
    const fz = zSign * (neckDepth / 2 + 0.048);

    // Smile curve on side of white snout
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.016, 6, 14, Math.PI * 0.85), darkMat);
    smile.position.set(-1.31, 0.71, zSign * 0.27);
    smile.rotation.z = Math.PI + 0.3;
    headGroup.add(smile);

    // White D-shaped eye + dark pupil
    const sclera = new THREE.Mesh(new THREE.CircleGeometry(0.115, 14, 0, Math.PI), whiteMat);
    sclera.position.set(-0.74, 1.02, fz);
    if (zSign < 0) sclera.rotation.y = Math.PI;
    headGroup.add(sclera);

    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.052, 10), darkMat);
    pupil.position.set(-0.75, 1.06, fz + zSign * 0.008);
    if (zSign < 0) pupil.rotation.y = Math.PI;
    headGroup.add(pupil);

    // Arched dark eyebrow above eye
    const brow = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.022, 6, 14, Math.PI * 0.75), darkMat);
    brow.position.set(-0.72, 1.13, fz + zSign * 0.004);
    brow.rotation.z = 0.42;
    headGroup.add(brow);

    // Yellow 5-point cheek star on red band
    const cheekStar = new THREE.Mesh(cheekStarGeom, yellowStarMat);
    cheekStar.position.set(-0.48, 0.74, fz + zSign * 0.006);
    if (zSign < 0) cheekStar.rotation.y = Math.PI;
    headGroup.add(cheekStar);
  }

  // Spiky turquoise/blue crepe mane stepping down back of neck
  for (let i = 0; i < 6; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.24, 4), blueManeMat);
    spike.position.set(-0.27 + i * 0.032, 1.26 - i * 0.145, 0);
    spike.rotation.z = -1.28;
    spike.scale.set(0.85, 1, 1.35);
    headGroup.add(spike);
  }

  bodyGroup.add(headGroup);
  detachableParts.push({ mesh: headGroup, detachAtStage: 4, color: '#E51D2E', detached: false });

  // 5) Two Tall Pointed Ears (Red -> Orange -> Yellow)
  const earGeom = new THREE.ConeGeometry(0.17, 0.58, 4);
  earGeom.rotateY(Math.PI / 4);
  {
    const pos = earGeom.attributes.position as THREE.BufferAttribute;
    const uv = earGeom.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      uv.setY(i, (pos.getY(i) + 0.29) / 0.58);
    }
    uv.needsUpdate = true;
  }

  [-1, 1].forEach((zSign, idx) => {
    const ear = new THREE.Mesh(earGeom, earMat);
    ear.position.set(-0.56 + (zSign > 0 ? -0.06 : 0.06), 1.62, zSign * 0.18);
    ear.rotation.z = 0.2;
    ear.rotation.x = zSign * 0.1;
    ear.scale.set(1.18, 1, 0.72);
    ear.castShadow = true;
    bodyGroup.add(ear);

    detachableParts.push({
      mesh: ear,
      detachAtStage: idx === 0 ? 2 : 1,
      color: '#E51D2E',
      detached: false,
    });
  });

  // 6) Draped Purple & Yellow Starry Saddle Blanket (detaches stage 1)
  const saddleGroup = new THREE.Group();
  const saddleTop = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.07, torsoDepth + 0.11), saddleMat);
  saddleTop.position.set(0.28, 0.495, 0);
  saddleTop.castShadow = true;
  saddleGroup.add(saddleTop);

  for (const zSign of [-1, 1]) {
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.54, 0.055), saddleMat);
    flap.position.set(0.28, 0.24, zSign * (torsoDepth / 2 + 0.052));
    flap.castShadow = true;
    saddleGroup.add(flap);
  }
  bodyGroup.add(saddleGroup);
  detachableParts.push({ mesh: saddleGroup, detachAtStage: 1, color: '#6D28D9', detached: false });

  // 7) Short Fringed Rainbow Tail at top-rear of rump (detaches stage 2)
  const tailCluster = createStreamerCluster(
    new THREE.Vector3(0.95, 0.4, 0),
    ['#6D28D9', '#E51D2E', '#FF6B1A', '#0EA5E9', '#FCD116'],
    6,
    [0.34, 0.48],
    0.05,
  );
  tailCluster.group.rotation.z = 0.58;
  bodyGroup.add(tailCluster.group);
  streamers.push(...tailCluster.ribbons);
  detachableParts.push({ mesh: tailCluster.group, detachAtStage: 2, color: '#6D28D9', detached: false });

  // Hanging rope knot positioned right behind the neck just like the photo
  const ropeAttachY = 1.85;
  const twineMat = new THREE.MeshStandardMaterial({ color: '#c4a472', roughness: 0.94 });
  const ropeLen = ropeAttachY - 0.46;
  const neckRope = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, ropeLen, 8), twineMat);
  neckRope.position.set(-0.08, 0.46 + ropeLen / 2, 0);
  root.add(neckRope);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 10), twineMat);
  knot.position.set(-0.08, 0.48, 0);
  root.add(knot);

  const damageGroup = createDamageOverlay(0.76, torsoDepth / 2 + 0.06, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.48,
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
    case 'luchador':
      return buildLuchadorPinata();
    case 'dragon':
      return buildDragonPinata();
    case 'grinch':
      return buildGrinchPinata();
    case 'spiderman':
      return buildSpidermanPinata();
    case 'bluey':
      return buildBlueyPinata();
    case 'diablito':
      return buildDiablitoPinata();
    case 'year2027':
      return buildYear2027Pinata();
    case 'champagne_2027':
      return buildChampagne2027Pinata();
    case 'star_2027':
      return buildStar2027Pinata();
    case 'top_hat_2027':
      return buildTopHat2027Pinata();
    case 'ano_viejo':
      return buildAnoViejoPinata();
    case 'gemini':
      return buildGeminiPinata();
    case 'claude_code':
      return buildClaudeCodePinata();
    case 'codex':
      return buildCodexPinata();
    case 'cursor':
      return buildCursorPinata();
    case 'google':
      return buildGooglePinata();
    case 'grok_bot':
      return buildGrokBotPinata();
    case 'muse':
      return buildMusePinata();
    case 'deepseek':
      return buildDeepSeekPinata();
    case 'copilot':
      return buildCopilotPinata();
    case 'teddy_bear':
      return buildTeddyBearPinata();
    case 'labubu':
      return buildLabubuPinata();
    case 'kpop_hunters':
      return buildKpopHuntersPinata();
    case 'unicorn':
      return buildUnicornPinata();
    case 'sailor_moon':
      return buildSailorMoonPinata();
    case 'anya':
      return buildAnyaPinata();
    case 'hello_kitty':
      return buildHelloKittyPinata();
    case 'mermaid':
      return buildMermaidPinata();
    case 'chicken_jockey':
      return buildChickenJockeyPinata();
    case 'custom':
      if (customData?.imageDataUrl) {
        return buildCustomPinata(customData);
      }
      return buildFigmaPinata();
    default:
      return buildFigmaPinata();
  }
}
