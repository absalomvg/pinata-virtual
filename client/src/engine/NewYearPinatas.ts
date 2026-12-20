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

function makeStarShape(outerR: number, innerR: number, points = 5): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const a = (i * Math.PI) / points + Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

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

function scaleGeometryUVs(geom: THREE.BufferGeometry, sx: number, sy: number): void {
  const uvAttr = geom.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uvAttr.count; i++) {
    uvAttr.setXY(i, uvAttr.getX(i) * sx, uvAttr.getY(i) * sy);
  }
  uvAttr.needsUpdate = true;
}

function getGoldGlitterMat(seed = 2804): THREE.MeshStandardMaterial {
  return createPaintedCrepeMaterial(
    (ctx, size) => {
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0.0, '#FDE047');
      grad.addColorStop(0.38, '#EAB308');
      grad.addColorStop(0.72, '#FACC15');
      grad.addColorStop(1.0, '#CA8A04');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      let s = seed * 31;
      const rand = () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
      };
      for (let i = 0; i < 600; i++) {
        const gx = rand() * size;
        const gy = rand() * size;
        const gr = 1.4 + rand() * 3.4;
        ctx.fillStyle =
          rand() > 0.45
            ? `rgba(255, 252, 215, ${0.35 + rand() * 0.55})`
            : `rgba(146, 86, 6, ${0.25 + rand() * 0.35})`;
        ctx.beginPath();
        ctx.arc(gx, gy, gr, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    '#FACC15',
    seed,
    { rows: 12, metallic: true },
  );
}

/* ============================================================================
   1. BOTELLA HELLO 2027 — Cylindrical Black & Gold Champagne Bottle
============================================================================ */
export function buildChampagne2027Pinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#18181B', '#EAB308', '#FBF7EE', '#D4D4D8'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const blackCrepeMat = getCrepeMaterial(['#18181B', '#232329'], { rows: 16, seed: 2820 });
  const goldFoilMat = getGoldGlitterMat(2804);

  const labelMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      // Transparent-looking black edge matching bottle, crisp white shield inside
      ctx.fillStyle = '#18181B';
      ctx.fillRect(0, 0, size, size);

      const padX = size * 0.08;
      const padY = size * 0.12;
      const w = size - padX * 2;
      const h = size - padY * 2;

      // Outer gold trim shield
      ctx.fillStyle = '#D4AF37';
      ctx.beginPath();
      ctx.roundRect(padX - 10, padY - 10, w + 20, h + 20, 74);
      ctx.fill();

      // White label card
      ctx.fillStyle = '#FBF7EE';
      ctx.beginPath();
      ctx.roundRect(padX, padY, w, h, 64);
      ctx.fill();

      // Inner delicate gold border
      ctx.strokeStyle = '#C99A2E';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.roundRect(padX + 16, padY + 16, w - 32, h - 32, 50);
      ctx.stroke();

      // Stylish gold script "Hello"
      ctx.save();
      ctx.fillStyle = '#C99A2E';
      ctx.font = 'italic bold 132px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Hello', size / 2, size * 0.39);
      ctx.restore();

      // Bold black "2027"
      ctx.save();
      ctx.fillStyle = '#141418';
      ctx.font = '900 132px "Arial Black", Impact, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('2027', size / 2, size * 0.68);
      ctx.restore();
    },
    '#FBF7EE',
    2801,
    { size: 512, rows: 10 },
  );

  // Tilted champagne bottle assembly
  const bottleTilt = new THREE.Group();
  bottleTilt.rotation.z = 0.20;
  bottleTilt.position.set(0.06, -0.04, 0);

  const bottleCore = new THREE.Group();

  // Lower matte-black cylindrical body
  const baseBody = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.56, 1.16, 36), blackCrepeMat);
  baseBody.position.set(0, -0.34, 0);
  baseBody.castShadow = true;
  baseBody.receiveShadow = true;
  bottleCore.add(baseBody);

  // Tiered black crepe rings along the cylindrical body for handmade texture
  for (let i = 0; i < 4; i++) {
    const ry = -0.82 + i * 0.31;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.545, 0.018, 8, 36), blackCrepeMat);
    ring.position.set(0, ry, 0);
    ring.rotation.x = Math.PI / 2;
    bottleCore.add(ring);
  }

  // Tapered metallic-gold foil shoulder
  const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.54, 0.48, 36), goldFoilMat);
  shoulder.position.set(0, 0.48, 0);
  shoulder.castShadow = true;
  bottleCore.add(shoulder);

  // Cylindrical gold neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.22, 0.54, 30), goldFoilMat);
  neck.position.set(0, 0.99, 0);
  neck.castShadow = true;
  bottleCore.add(neck);

  // Gold foil collar & top cork lip
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.04, 10, 28), goldFoilMat);
  collar.position.set(0, 1.24, 0);
  collar.rotation.x = Math.PI / 2;
  bottleCore.add(collar);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.215, 0.14, 28), goldFoilMat);
  cap.position.set(0, 1.32, 0);
  bottleCore.add(cap);

  bottleTilt.add(bottleCore);
  detachableParts.push({ mesh: bottleCore, detachAtStage: 4, color: '#18181B', detached: false });

  // Curved cylindrical "Hello 2027" front label sitting cleanly proud of the 0.563 outer rings (zero Z-fighting)
  const labelGeom = new THREE.CylinderGeometry(0.582, 0.592, 0.72, 28, 1, true, -0.78, 1.56);
  const labelMesh = new THREE.Mesh(labelGeom, labelMat);
  labelMesh.position.set(0, -0.34, 0);
  labelMesh.castShadow = true;
  bottleTilt.add(labelMesh);

  const labelStump = createCardboardStump(0.18, true, palette);
  labelStump.position.set(0, -0.34, 0.48);
  bottleTilt.add(labelStump);
  detachableParts.push({
    mesh: labelMesh,
    detachAtStage: 2,
    stumpMesh: labelStump,
    color: '#FBF7EE',
    detached: false,
  });

  // Shimmering gold & silver tinsel ribbons spraying out from the bottle top (Stage 1)
  const topTinsel = createStreamerCluster(
    new THREE.Vector3(-0.08, 1.30, 0),
    ['#FACC15', '#FDE047', '#D4D4D8', '#EAB308', '#FBF7EE'],
    10,
    [0.72, 1.24],
    0.26,
  );
  // Undo bottle tilt so tinsel hangs naturally downward
  topTinsel.group.rotation.z = -0.20;
  bottleTilt.add(topTinsel.group);
  streamers.push(...topTinsel.ribbons);
  detachableParts.push({
    mesh: topTinsel.group,
    detachAtStage: 1,
    color: '#FACC15',
    detached: false,
  });

  // Bottom black & gold hanging streamers (Stage 3)
  const bottom = createStreamerCluster(
    new THREE.Vector3(0.08, -0.92, 0),
    ['#18181B', '#EAB308', '#18181B', '#D4D4D8'],
    8,
    [0.62, 1.02],
    0.36,
  );
  bottom.group.rotation.z = -0.20;
  bottleTilt.add(bottom.group);
  streamers.push(...bottom.ribbons);
  detachableParts.push({ mesh: bottom.group, detachAtStage: 3, color: '#EAB308', detached: false });

  bodyGroup.add(bottleTilt);

  const ropeAttachY = 1.68;
  root.add(createVHarness(-0.22, 0.14, 1.24, ropeAttachY));
  const damageGroup = createDamageOverlay(0.80, 0.62, palette);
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

/* ============================================================================
   2. ESTRELLA 2027 — 5-Point Metallic Gold & Black Star ("Feliz Año Nuevo 2027")
============================================================================ */
export function buildStar2027Pinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#FACC15', '#18181B', '#E5A91A', '#FDE047'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const blackCrepeMat = getCrepeMaterial(['#18181B', '#27272A'], { rows: 16, seed: 2830 });
  const goldFoilMat = getGoldGlitterMat(2805);

  const medallionMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const cx = size / 2;
      const cy = size / 2;
      ctx.fillStyle = '#141418';
      ctx.fillRect(0, 0, size, size);

      // Outer & inner metallic gold border rings
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.45, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#CA8A04';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.41, 0, Math.PI * 2);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // "Feliz"
      ctx.fillStyle = '#FDE047';
      ctx.font = 'bold 88px Georgia, serif';
      ctx.fillText('Feliz', cx, size * 0.27);

      // "Año Nuevo"
      ctx.fillStyle = '#FACC15';
      ctx.font = 'bold 58px Georgia, serif';
      ctx.fillText('Año Nuevo', cx, size * 0.47);

      // Bold golden "2027"
      ctx.fillStyle = '#F59E0B';
      ctx.font = '900 112px "Arial Black", Impact, sans-serif';
      ctx.fillText('2027', cx, size * 0.68);
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 3;
      ctx.strokeText('2027', cx, size * 0.68);

      // Ornamental gold flourish scroll underneath
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 108, size * 0.83);
      ctx.quadraticCurveTo(cx - 48, size * 0.78, cx, size * 0.84);
      ctx.quadraticCurveTo(cx + 48, size * 0.78, cx + 108, size * 0.83);
      ctx.stroke();
    },
    '#141418',
    2802,
    { size: 512, rows: 10 },
  );

  // Central flattened matte-black sphere
  const coreGrp = new THREE.Group();
  const sphereGeom = new THREE.SphereGeometry(0.72, 32, 24);
  sphereGeom.scale(1.0, 1.0, 0.64);
  const centerSphere = new THREE.Mesh(sphereGeom, blackCrepeMat);
  centerSphere.castShadow = true;
  centerSphere.receiveShadow = true;
  coreGrp.add(centerSphere);

  // Fluffy matte-black perimeter fringes
  const circleShape = new THREE.Shape();
  circleShape.absarc(0, 0, 0.70, 0, Math.PI * 2, false);
  const blackFringes = createPerimeterFringes(circleShape, '#18181B', 0.44, 52);
  coreGrp.add(blackFringes.mesh);
  fringePools.push(blackFringes.pool);

  // Metallic-gold foil top collar
  const topCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.34, 24), goldFoilMat);
  topCollar.position.set(0, 0.74, 0);
  topCollar.castShadow = true;
  coreGrp.add(topCollar);

  // Front & back circular "Feliz Año Nuevo 2027" medallions (+0.03 proud of 0.46 sphere surface)
  const medGeom = new THREE.CircleGeometry(0.49, 36);
  const frontMed = new THREE.Mesh(medGeom, medallionMat);
  frontMed.position.set(0, 0, 0.49);
  coreGrp.add(frontMed);

  const backMed = new THREE.Mesh(medGeom, medallionMat);
  backMed.position.set(0, 0, -0.49);
  backMed.rotation.y = Math.PI;
  coreGrp.add(backMed);

  bodyGroup.add(coreGrp);
  detachableParts.push({ mesh: coreGrp, detachAtStage: 4, color: '#18181B', detached: false });

  // 5 gleaming metallic-gold cones with long straight-down black crepe streamers
  const coneSpecs: Array<{ angleDeg: number; len: number; detachAt: 1 | 2 | 3 | 4 }> = [
    { angleDeg: 26, len: 1.06, detachAt: 1 },   // upper-right
    { angleDeg: 154, len: 1.06, detachAt: 3 },  // upper-left
    { angleDeg: -154, len: 1.04, detachAt: 2 }, // lower-left
    { angleDeg: -90, len: 1.08, detachAt: 4 },  // bottom
    { angleDeg: -26, len: 1.04, detachAt: 4 },  // lower-right
  ];

  const baseR = 0.56;
  for (const spec of coneSpecs) {
    const rad = THREE.MathUtils.degToRad(spec.angleDeg);
    const dirX = Math.cos(rad);
    const dirY = Math.sin(rad);

    const coneUnit = new THREE.Group();
    const coneGeom = new THREE.ConeGeometry(0.28, spec.len, 22);
    const coneMesh = new THREE.Mesh(coneGeom, goldFoilMat);
    const midDist = baseR + spec.len * 0.42;
    coneMesh.position.set(dirX * midDist, dirY * midDist, 0);
    coneMesh.rotation.z = rad - Math.PI / 2;
    coneMesh.castShadow = true;
    coneUnit.add(coneMesh);

    // Tip streamer cluster anchored in world-down orientation so ribbons fall straight down
    const tipDist = baseR + spec.len * 0.90;
    const tipStreamers = createStreamerCluster(
      new THREE.Vector3(dirX * tipDist, dirY * tipDist, 0),
      ['#18181B', '#27272A', '#18181B', '#E5A91A'],
      5,
      [0.72, 1.18],
      0.08,
    );
    coneUnit.add(tipStreamers.group);
    streamers.push(...tipStreamers.ribbons);

    bodyGroup.add(coneUnit);

    if (spec.detachAt < 4) {
      const stump = createCardboardStump(0.18, true, palette);
      stump.position.set(dirX * 0.62, dirY * 0.62, 0);
      stump.rotation.z = rad - Math.PI / 2;
      bodyGroup.add(stump);
      detachableParts.push({
        mesh: coneUnit,
        detachAtStage: spec.detachAt,
        stumpMesh: stump,
        color: '#FACC15',
        detached: false,
      });
    } else {
      detachableParts.push({
        mesh: coneUnit,
        detachAtStage: 4,
        color: '#FACC15',
        detached: false,
      });
    }
  }

  const ropeAttachY = 1.56;
  root.add(createVHarness(-0.22, 0.22, 0.88, ropeAttachY));
  const damageGroup = createDamageOverlay(0.84, 0.56, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.54,
    ropeAttachY,
  );
}

/* ============================================================================
   3. SOMBRERO 2027 — Black Top Hat ("Happy New Year" + "2027" on Gold Band)
============================================================================ */
export function buildTopHat2027Pinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#18181B', '#FACC15', '#FBF7EE', '#E5A91A'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const blackCrepeMat = getCrepeMaterial(['#18181B', '#232329'], { rows: 16, seed: 2840 });
  const goldFoilMat = getGoldGlitterMat(2806);

  const hatPanelMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      ctx.fillStyle = '#141418';
      ctx.fillRect(0, 0, size, size);

      // Subtle firework burst top-left
      const fx = size * 0.19;
      const fy = size * 0.22;
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 3;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const r = i % 2 === 0 ? 58 : 34;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + Math.cos(a) * r, fy + Math.sin(a) * r);
        ctx.stroke();
      }

      // Cute white/gold snowflakes accents
      const drawFlake = (cx: number, cy: number, r: number, col: string) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 3;
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(cx - Math.cos(a) * r, cy - Math.sin(a) * r);
          ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
          ctx.stroke();
        }
      };
      drawFlake(size * 0.84, size * 0.20, 16, '#FACC15');
      drawFlake(size * 0.14, size * 0.62, 18, '#E5E7EB');
      drawFlake(size * 0.86, size * 0.56, 15, '#FACC15');

      // White script "HAPPY"
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FBF7EE';
      ctx.font = 'italic bold 96px Georgia, serif';
      ctx.fillText('HAPPY', size * 0.52, size * 0.24);

      // Sparkling gold script "New Year"
      ctx.fillStyle = '#FACC15';
      ctx.font = 'italic bold 92px Georgia, serif';
      ctx.fillText('New', size * 0.48, size * 0.44);
      ctx.fillText('Year', size * 0.52, size * 0.61);
      ctx.restore();

      // Sparkling metallic-gold glitter horizontal hatband across base
      const bandY = size * 0.72;
      const bandH = size * 0.22;
      const bandGrad = ctx.createLinearGradient(0, bandY, size, bandY + bandH);
      bandGrad.addColorStop(0.0, '#EAB308');
      bandGrad.addColorStop(0.35, '#FDE047');
      bandGrad.addColorStop(0.7, '#FACC15');
      bandGrad.addColorStop(1.0, '#CA8A04');
      ctx.fillStyle = bandGrad;
      ctx.fillRect(0, bandY, size, bandH);

      let s = 2803;
      const rand = () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
      };
      for (let i = 0; i < 320; i++) {
        ctx.fillStyle =
          rand() > 0.45 ? 'rgba(255,255,220,0.55)' : 'rgba(130,78,6,0.35)';
        ctx.beginPath();
        ctx.arc(rand() * size, bandY + rand() * bandH, 1.5 + rand() * 3.0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Bold "2027" rendered cleanly on top of the gold band
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 94px "Arial Black", Impact, sans-serif';
      ctx.fillStyle = '#18181B';
      ctx.fillText('2027', size * 0.5, bandY + bandH / 2 + 2);
      ctx.restore();
    },
    '#141418',
    2803,
    { size: 512, rows: 10 },
  );

  // Slightly flared extruded black crown
  const depth = 0.64;
  const crownShape = new THREE.Shape();
  crownShape.moveTo(-0.62, -0.46);
  crownShape.lineTo(0.62, -0.46);
  crownShape.lineTo(0.72, 0.58);
  crownShape.quadraticCurveTo(0.72, 0.78, 0.50, 0.80);
  crownShape.quadraticCurveTo(0, 0.84, -0.50, 0.80);
  crownShape.quadraticCurveTo(-0.72, 0.78, -0.72, 0.58);
  crownShape.closePath();

  const crownGeom = new THREE.ExtrudeGeometry(crownShape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 3,
    curveSegments: 20,
  });
  crownGeom.translate(0, 0, -depth / 2);
  scaleGeometryUVs(crownGeom, 0.55, 0.55);

  const coreGrp = new THREE.Group();
  const crownMesh = new THREE.Mesh(crownGeom, blackCrepeMat);
  crownMesh.castShadow = true;
  crownMesh.receiveShadow = true;
  coreGrp.add(crownMesh);

  // Curved upturned matte-black hat brim
  const brimShape = new THREE.Shape();
  brimShape.moveTo(-1.04, -0.34);
  brimShape.quadraticCurveTo(-1.06, -0.58, -0.58, -0.70);
  brimShape.quadraticCurveTo(0, -0.78, 0.58, -0.70);
  brimShape.quadraticCurveTo(1.06, -0.58, 1.04, -0.34);
  brimShape.quadraticCurveTo(0.92, -0.30, 0.64, -0.42);
  brimShape.quadraticCurveTo(0, -0.50, -0.64, -0.42);
  brimShape.quadraticCurveTo(-0.92, -0.30, -1.04, -0.34);
  brimShape.closePath();

  const brimGeom = new THREE.ExtrudeGeometry(brimShape, {
    depth: depth + 0.08,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.025,
    bevelSegments: 2,
    curveSegments: 22,
  });
  brimGeom.translate(0, 0, -(depth + 0.08) / 2);
  scaleGeometryUVs(brimGeom, 0.55, 0.55);
  const brimMesh = new THREE.Mesh(brimGeom, blackCrepeMat);
  brimMesh.castShadow = true;
  brimMesh.receiveShadow = true;
  coreGrp.add(brimMesh);

  // Perimeter black crepe fringes on crown & brim
  const crownFringe = createPerimeterFringes(crownShape, '#18181B', depth + 0.02, 52);
  coreGrp.add(crownFringe.mesh);
  fringePools.push(crownFringe.pool);

  const brimFringe = createPerimeterFringes(brimShape, '#18181B', depth + 0.08, 42);
  coreGrp.add(brimFringe.mesh);
  fringePools.push(brimFringe.pool);

  // Front artwork panel sitting +0.03 proud of crown front face (0.36 -> 0.39, zero Z-fighting)
  const panelShape = makeRoundedRectShape(1.18, 1.12, 0.14);
  const panelGeom = new THREE.PlaneGeometry(1.18, 1.12);
  const frontPanel = new THREE.Mesh(panelGeom, hatPanelMat);
  frontPanel.position.set(0, 0.14, 0.39);
  coreGrp.add(frontPanel);

  // Subtle back panel so hat also looks festive from behind
  const backPanel = new THREE.Mesh(panelGeom, hatPanelMat);
  backPanel.position.set(0, 0.14, -0.39);
  backPanel.rotation.y = Math.PI;
  coreGrp.add(backPanel);
  void panelShape;

  bodyGroup.add(coreGrp);
  detachableParts.push({ mesh: coreGrp, detachAtStage: 4, color: '#18181B', detached: false });

  // 3D metallic-gold glitter star accents pinned on front (detach Stage 1)
  const starsGrp = new THREE.Group();
  const sShape = makeStarShape(0.18, 0.075, 5);
  const sGeom = new THREE.ExtrudeGeometry(sShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  for (const [sx, sy, rot] of [
    [-0.56, 0.24, 0.18],
    [0.54, 0.64, -0.14],
    [0.54, 0.04, 0.22],
  ]) {
    const sm = new THREE.Mesh(sGeom, goldFoilMat);
    sm.position.set(sx, sy, 0.40);
    sm.rotation.z = rot;
    sm.castShadow = true;
    starsGrp.add(sm);
  }
  bodyGroup.add(starsGrp);
  detachableParts.push({ mesh: starsGrp, detachAtStage: 1, color: '#FACC15', detached: false });

  // Detachable gold glitter brim ribbon bar accent (Stage 2)
  const brimBar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.14, 0.08), goldFoilMat);
  brimBar.position.set(0, -0.56, 0.42);
  bodyGroup.add(brimBar);
  const brimStump = createCardboardStump(0.12, true, palette);
  brimStump.position.set(0, -0.56, 0.36);
  bodyGroup.add(brimStump);
  detachableParts.push({
    mesh: brimBar,
    detachAtStage: 2,
    stumpMesh: brimStump,
    color: '#FACC15',
    detached: false,
  });

  // Bottom black & gold celebratory streamers (Stage 3)
  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -0.74, 0),
    ['#FACC15', '#18181B', '#E5A91A', '#FBF7EE'],
    9,
    [0.64, 1.06],
    0.48,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);
  detachableParts.push({ mesh: bottom.group, detachAtStage: 3, color: '#E5A91A', detached: false });

  const ropeAttachY = 1.56;
  root.add(createVHarness(-0.42, 0.42, 0.78, ropeAttachY));
  const damageGroup = createDamageOverlay(0.84, 0.46, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.50,
    ropeAttachY,
  );
}
