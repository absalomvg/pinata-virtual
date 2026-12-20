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

function makeStarShape(outerR: number, innerR: number, points = 5, roundness = 0): THREE.Shape {
  const s = new THREE.Shape();
  const total = points * 2;
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < total; i++) {
    const a = (i * Math.PI) / points + Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  if (roundness <= 0) {
    pts.forEach((p, idx) => (idx === 0 ? s.moveTo(p.x, p.y) : s.lineTo(p.x, p.y)));
    s.closePath();
    return s;
  }
  for (let i = 0; i < total; i++) {
    const prev = pts[(i - 1 + total) % total];
    const curr = pts[i];
    const next = pts[(i + 1) % total];
    const sx = THREE.MathUtils.lerp(curr.x, prev.x, roundness);
    const sy = THREE.MathUtils.lerp(curr.y, prev.y, roundness);
    const ex = THREE.MathUtils.lerp(curr.x, next.x, roundness);
    const ey = THREE.MathUtils.lerp(curr.y, next.y, roundness);
    if (i === 0) s.moveTo(sx, sy);
    else s.lineTo(sx, sy);
    s.quadraticCurveTo(curr.x, curr.y, ex, ey);
  }
  s.closePath();
  return s;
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

function drawCanvasStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
  fill: string,
  stroke?: string,
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i * Math.PI) / points - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

/* ============================================================================
   1. LABUBU — Tie-Dye Pastel Plush Bunny with Mischievous Toothy Grin
============================================================================ */
export function buildLabubuPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#F6B0C6', '#F9DF92', '#8ED39E', '#8FC7F2'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const tieDyeFurMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      ctx.fillStyle = '#F7DAE4';
      ctx.fillRect(0, 0, size, size);

      const blobs: Array<[number, number, number, string]> = [
        [size * 0.25, size * 0.22, size * 0.48, 'rgba(246, 176, 198, 0.92)'], // pink
        [size * 0.78, size * 0.24, size * 0.48, 'rgba(249, 223, 146, 0.90)'], // yellow
        [size * 0.18, size * 0.64, size * 0.44, 'rgba(247, 198, 138, 0.88)'], // peach
        [size * 0.34, size * 0.86, size * 0.46, 'rgba(142, 211, 158, 0.88)'], // mint
        [size * 0.72, size * 0.66, size * 0.46, 'rgba(143, 199, 242, 0.92)'], // sky blue
        [size * 0.82, size * 0.86, size * 0.42, 'rgba(191, 152, 224, 0.90)'], // lavender
      ];
      for (const [bx, by, br, col] of blobs) {
        const g = ctx.createRadialGradient(bx, by, br * 0.08, bx, by, br);
        g.addColorStop(0, col);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
      }
      // Subtle fluffy horizontal crepe strokes
      for (let y = 0; y < size; y += 16) {
        ctx.fillStyle = y % 32 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(60,40,55,0.06)';
        ctx.fillRect(0, y, size, 4);
      }
    },
    '#F6B0C6',
    2701,
    { rows: 16 },
  );

  const faceMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const cx = size / 2;
      const cy = size / 2;
      ctx.fillStyle = '#F6DFD2';
      ctx.fillRect(0, 0, size, size);

      // Soft orange-coral blush cheeks
      for (const bx of [size * 0.16, size * 0.84]) {
        const blush = ctx.createRadialGradient(bx, size * 0.48, 8, bx, size * 0.48, size * 0.18);
        blush.addColorStop(0, 'rgba(244, 128, 92, 0.78)');
        blush.addColorStop(1, 'rgba(244, 128, 92, 0)');
        ctx.fillStyle = blush;
        ctx.fillRect(0, 0, size, size);
      }

      // Furrowed mischievous eyebrows
      ctx.strokeStyle = '#9E7363';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 125, cy - 102);
      ctx.quadraticCurveTo(cx - 72, cy - 72, cx - 24, cy - 66);
      ctx.moveTo(cx + 125, cy - 102);
      ctx.quadraticCurveTo(cx + 72, cy - 72, cx + 24, cy - 66);
      ctx.stroke();

      // Big oval white eye sockets & glossy dark irises
      for (const side of [-1, 1]) {
        const ex = cx + side * 86;
        const ey = cy - 12;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(ex, ey, 62, 82, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#8C6253';
        ctx.lineWidth = 4;
        ctx.stroke();

        ctx.fillStyle = '#201514';
        ctx.beginPath();
        ctx.ellipse(ex - side * 8, ey + 6, 42, 62, 0, 0, Math.PI * 2);
        ctx.fill();

        // Catchlights
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(ex - side * 18, ey - 22, 13, 18, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ex + side * 8, ey + 26, 7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Wide mischievous grin line + 9 pointed white teeth
      ctx.strokeStyle = '#5B392C';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(size * 0.08, cy + 70);
      ctx.quadraticCurveTo(cx, cy + 178, size * 0.92, cy + 70);
      ctx.stroke();

      const teethCount = 9;
      for (let i = 0; i < teethCount; i++) {
        const t = i / (teethCount - 1);
        const tx = THREE.MathUtils.lerp(size * 0.14, size * 0.86, t);
        const arch = 1 - Math.pow((t - 0.5) * 2, 2);
        const ty = cy + 80 + arch * 54;
        const tw = 22;
        const th = 26 + arch * 12;
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#735042';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(tx - tw * 0.5, ty - 6);
        ctx.lineTo(tx, ty + th);
        ctx.lineTo(tx + tw * 0.5, ty - 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    },
    '#F6DFD2',
    2702,
    { size: 512, rows: 10 },
  );

  const peachMat = new THREE.MeshStandardMaterial({ color: '#F0CEBC', roughness: 0.58 });
  const earInnerDarkMat = new THREE.MeshStandardMaterial({ color: '#5A3628', roughness: 0.7 });
  const noseMat = new THREE.MeshStandardMaterial({ color: '#B52D2C', roughness: 0.3 });

  // Head + Body core
  const coreGroup = new THREE.Group();
  const headGeom = new THREE.SphereGeometry(0.76, 30, 22);
  headGeom.scale(1.06, 0.90, 0.84);
  const head = new THREE.Mesh(headGeom, tieDyeFurMat);
  head.position.set(0, 0.24, 0);
  head.castShadow = true;
  head.receiveShadow = true;
  coreGroup.add(head);

  // Flattened mischievous vinyl face dome (planar UVs for sharp eyes/grin)
  const faceShape = makeRoundedRectShape(1.16, 0.82, 0.38);
  const faceGeom = new THREE.ExtrudeGeometry(faceShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.04,
    bevelSegments: 3,
    curveSegments: 22,
  });
  normalizePlanarUVs(faceGeom, -0.62, 0.62, -0.45, 0.45);
  const faceMesh = new THREE.Mesh(faceGeom, faceMat);
  faceMesh.position.set(0, 0.22, 0.50);
  coreGroup.add(faceMesh);

  // 3D red button nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 12), noseMat);
  nose.scale.set(1.25, 0.82, 0.85);
  nose.position.set(0, 0.17, 0.70);
  coreGroup.add(nose);

  // Plump tie-dye body
  const torsoGeom = new THREE.SphereGeometry(0.56, 26, 20);
  torsoGeom.scale(1.02, 0.92, 0.80);
  const torso = new THREE.Mesh(torsoGeom, tieDyeFurMat);
  torso.position.set(0, -0.56, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  coreGroup.add(torso);

  // Pastel fringes around head
  const headFringe = createPerimeterFringes(
    makeRoundedRectShape(1.62, 1.38, 0.66),
    '#F6B0C6',
    0.58,
    54,
  );
  headFringe.mesh.position.set(0, 0.24, 0);
  coreGroup.add(headFringe.mesh);
  fringePools.push(headFringe.pool);

  bodyGroup.add(coreGroup);
  detachableParts.push({ mesh: coreGroup, detachAtStage: 4, color: '#F6B0C6', detached: false });

  // Tall bunny ears (left pink detaches Stage 1, right yellow detaches Stage 2)
  const earSpecs: Array<{ x: number; rotZ: number; outerColor: string; stage: 1 | 2; seed: number }> = [
    { x: -0.28, rotZ: 0.08, outerColor: '#F6B0C6', stage: 1, seed: 2720 },
    { x: 0.28, rotZ: -0.08, outerColor: '#F9DF92', stage: 2, seed: 2721 },
  ];
  for (const spec of earSpecs) {
    const earGrp = new THREE.Group();
    earGrp.position.set(spec.x, 0.98, -0.02);
    earGrp.rotation.z = spec.rotZ;

    const outer = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.22, 0.56, 10, 14),
      getCrepeMaterial([spec.outerColor, '#F8F0DC'], { rows: 12, seed: spec.seed }),
    );
    outer.scale.set(1.0, 1.0, 0.68);
    outer.castShadow = true;
    earGrp.add(outer);

    const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.42, 8, 12), peachMat);
    inner.scale.set(1.0, 1.0, 0.35);
    inner.position.set(0, -0.03, 0.13);
    earGrp.add(inner);

    const slit = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.28, 8, 10), earInnerDarkMat);
    slit.scale.set(1.0, 1.0, 0.3);
    slit.position.set(0, -0.05, 0.165);
    earGrp.add(slit);

    bodyGroup.add(earGrp);

    const stump = createCardboardStump(0.15, true, palette);
    stump.position.set(spec.x, 0.80, -0.02);
    bodyGroup.add(stump);
    detachableParts.push({
      mesh: earGrp,
      detachAtStage: spec.stage,
      stumpMesh: stump,
      color: spec.outerColor,
      detached: false,
    });
  }

  // Arms (right lavender arm detaches Stage 3)
  const leftArmGrp = new THREE.Group();
  leftArmGrp.position.set(-0.56, -0.46, 0.04);
  leftArmGrp.rotation.z = -0.52;
  const lArm = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.16, 0.32, 8, 12),
    getCrepeMaterial(['#F7C68A', '#F9DF92'], { rows: 10, seed: 2722 }),
  );
  lArm.castShadow = true;
  leftArmGrp.add(lArm);
  const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), peachMat);
  lHand.position.set(0, -0.24, 0.04);
  leftArmGrp.add(lHand);
  bodyGroup.add(leftArmGrp);

  const rightArmGrp = new THREE.Group();
  rightArmGrp.position.set(0.56, -0.46, 0.04);
  rightArmGrp.rotation.z = 0.52;
  const rArm = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.16, 0.32, 8, 12),
    getCrepeMaterial(['#C39AE6', '#8FC7F2'], { rows: 10, seed: 2723 }),
  );
  rArm.castShadow = true;
  rightArmGrp.add(rArm);
  const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), peachMat);
  rHand.position.set(0, -0.24, 0.04);
  rightArmGrp.add(rHand);
  bodyGroup.add(rightArmGrp);

  const rArmStump = createCardboardStump(0.13, true, palette);
  rArmStump.position.set(0.46, -0.46, 0.04);
  rArmStump.rotation.y = Math.PI / 2;
  bodyGroup.add(rArmStump);
  detachableParts.push({
    mesh: rightArmGrp,
    detachAtStage: 3,
    stumpMesh: rArmStump,
    color: '#C39AE6',
    detached: false,
  });

  // Stubby tie-dye legs with peach toes
  for (const [lx, col, seed] of [
    [-0.25, '#8ED39E', 2724],
    [0.25, '#C39AE6', 2725],
  ] as const) {
    const leg = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.18, 0.22, 8, 12),
      getCrepeMaterial([col, '#8FC7F2'], { rows: 10, seed }),
    );
    leg.position.set(lx, -0.96, 0);
    leg.castShadow = true;
    bodyGroup.add(leg);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), peachMat);
    foot.scale.set(1.05, 0.62, 1.25);
    foot.position.set(lx, -1.16, 0.12);
    bodyGroup.add(foot);
  }

  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.14, 0),
    palette,
    8,
    [0.64, 1.02],
    0.26,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.66;
  root.add(createVHarness(-0.26, 0.26, 1.24, ropeAttachY));
  const damageGroup = createDamageOverlay(0.84, 0.66, palette);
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

/* ============================================================================
   2. K-POP HUNTERS — Neon 5-Point Star Drum with Chibi Trio Artwork
============================================================================ */
export function buildKpopHuntersPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#F43FA8', '#1FB6FF', '#8B5CF6', '#FACC15'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const depth = 0.46;
  const starShape = makeStarShape(1.38, 0.74, 5, 0.16);
  const starGeom = new THREE.ExtrudeGeometry(starShape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.04,
    bevelSegments: 3,
    curveSegments: 16,
  });
  starGeom.translate(0, 0, -depth / 2);
  normalizePlanarUVs(starGeom, -1.38, 1.38, -1.26, 1.44);

  const trioMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      // Vibrant pink/blue starburst backdrop
      const bg = ctx.createRadialGradient(
        size * 0.5,
        size * 0.48,
        size * 0.06,
        size * 0.5,
        size * 0.5,
        size * 0.68,
      );
      bg.addColorStop(0.0, '#FFF0F8');
      bg.addColorStop(0.45, '#FF72C2');
      bg.addColorStop(0.82, '#1FB6FF');
      bg.addColorStop(1.0, '#8B5CF6');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size, size);

      // Decorative outline stars
      drawCanvasStar(ctx, size * 0.50, size * 0.14, 34, 15, 5, '#1FB6FF', '#F43FA8');
      drawCanvasStar(ctx, size * 0.14, size * 0.42, 26, 11, 5, '#FACC15', '#FFFFFF');
      drawCanvasStar(ctx, size * 0.86, size * 0.42, 26, 11, 5, '#FACC15', '#FFFFFF');
      drawCanvasStar(ctx, size * 0.28, size * 0.86, 30, 13, 5, '#8B5CF6', '#1FB6FF');
      drawCanvasStar(ctx, size * 0.72, size * 0.86, 30, 13, 5, '#1FB6FF', '#F43FA8');

      const drawChibi = (
        cx: number,
        cy: number,
        hair: string,
        top: string,
        bottom: string,
        scale: number,
        variant: 'left' | 'center' | 'right',
      ) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(scale, scale);

        // Back hair
        ctx.fillStyle = hair;
        ctx.beginPath();
        if (variant === 'right') {
          ctx.ellipse(0, 26, 56, 78, 0, 0, Math.PI * 2);
        } else if (variant === 'center') {
          ctx.arc(0, -58, 30, 0, Math.PI * 2);
          ctx.ellipse(-44, 36, 16, 48, 0.2, 0, Math.PI * 2);
        } else {
          ctx.arc(-34, -46, 20, 0, Math.PI * 2);
          ctx.arc(34, -46, 20, 0, Math.PI * 2);
        }
        ctx.fill();

        // Outfit torso & skirt/shorts
        ctx.fillStyle = top;
        ctx.strokeStyle = '#261A16';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(-28, 30, 56, 44, 10);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = bottom;
        ctx.beginPath();
        ctx.roundRect(-30, 72, 60, 38, 8);
        ctx.fill();
        ctx.stroke();

        // Head
        ctx.fillStyle = '#FFE4D6';
        ctx.beginPath();
        ctx.ellipse(0, -4, 48, 44, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Bangs
        ctx.fillStyle = hair;
        ctx.beginPath();
        ctx.arc(0, -14, 49, Math.PI * 0.96, Math.PI * 2.04);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Big anime eyes
        for (const sx of [-18, 18]) {
          ctx.fillStyle = '#23152E';
          ctx.beginPath();
          ctx.ellipse(sx, 0, 9, 13, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(sx - 3, -5, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
        // Smile
        ctx.strokeStyle = '#6B2F4A';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 12, 9, 0.2, Math.PI - 0.2);
        ctx.stroke();

        // Left girl holds a glowing star wand
        if (variant === 'left') {
          drawCanvasStar(ctx, -44, 24, 18, 7, 5, '#F43FA8', '#FFFFFF');
        }
        ctx.restore();
      };

      // Left (blue hair), Right (pink hair), Center (purple hair in front)
      drawChibi(size * 0.27, size * 0.56, '#2563EB', '#1FB6FF', '#0284C7', 0.95, 'left');
      drawChibi(size * 0.73, size * 0.56, '#EC4899', '#1E1B2E', '#FACC15', 0.95, 'right');
      drawChibi(size * 0.50, size * 0.52, '#7C3AED', '#FACC15', '#1D4ED8', 1.12, 'center');
    },
    '#F43FA8',
    2703,
    { size: 512, rows: 14, metallic: true },
  );

  const starMesh = new THREE.Mesh(starGeom, trioMat);
  starMesh.castShadow = true;
  starMesh.receiveShadow = true;
  bodyGroup.add(starMesh);
  detachableParts.push({ mesh: starMesh, detachAtStage: 4, color: '#F43FA8', detached: false });

  // Neon pink & cyan perimeter fringes
  const pinkFringe = createPerimeterFringes(starShape, '#F43FA8', depth + 0.04, 62);
  bodyGroup.add(pinkFringe.mesh);
  fringePools.push(pinkFringe.pool);

  const cyanFringe = createPerimeterFringes(starShape, '#1FB6FF', 0.16, 28);
  cyanFringe.mesh.position.z = -0.14;
  bodyGroup.add(cyanFringe.mesh);
  fringePools.push(cyanFringe.pool);

  // Detachable 3D star badges on points
  const badgeShape = makeStarShape(0.24, 0.10, 5, 0.12);
  const badgeGeom = new THREE.ExtrudeGeometry(badgeShape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  badgeGeom.translate(0, 0, -0.06);

  const badges: Array<{ pos: [number, number, number]; color: string; stage: 1 | 2 | 3; seed: number }> = [
    { pos: [0, 1.14, depth / 2 + 0.08], color: '#1FB6FF', stage: 1, seed: 2730 },
    { pos: [-1.06, 0.34, depth / 2 + 0.08], color: '#FACC15', stage: 2, seed: 2731 },
    { pos: [1.06, 0.34, depth / 2 + 0.08], color: '#8B5CF6', stage: 3, seed: 2732 },
  ];
  for (const b of badges) {
    const bMesh = new THREE.Mesh(
      badgeGeom,
      getCrepeMaterial([b.color, '#F43FA8'], { rows: 8, metallic: true, seed: b.seed }),
    );
    bMesh.position.set(...b.pos);
    bMesh.castShadow = true;
    bodyGroup.add(bMesh);

    const stump = createCardboardStump(0.11, true, palette);
    stump.position.set(b.pos[0], b.pos[1], depth / 2 + 0.02);
    bodyGroup.add(stump);
    detachableParts.push({
      mesh: bMesh,
      detachAtStage: b.stage,
      stumpMesh: stump,
      color: b.color,
      detached: false,
    });
  }

  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.04, 0),
    palette,
    9,
    [0.68, 1.14],
    0.34,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.72;
  root.add(createVHarness(-0.26, 0.26, 1.10, ropeAttachY));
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
    1.46,
    ropeAttachY,
  );
}

/* ============================================================================
   3. UNICORN — White Head with Golden Spiral Horn & Rainbow Star Mane
============================================================================ */
export function buildUnicornPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#FFFFFF', '#FACC15', '#F472B6', '#38BDF8'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const depth = 0.50;
  const headShape = new THREE.Shape();
  headShape.moveTo(-0.98, -0.14);
  headShape.bezierCurveTo(-1.04, 0.14, -0.78, 0.36, -0.56, 0.52);
  headShape.bezierCurveTo(-0.34, 0.78, 0.22, 0.86, 0.50, 0.56);
  headShape.bezierCurveTo(0.70, 0.24, 0.62, -0.22, 0.30, -0.44);
  headShape.bezierCurveTo(-0.08, -0.66, -0.52, -0.62, -0.82, -0.46);
  headShape.quadraticCurveTo(-0.98, -0.34, -0.98, -0.14);
  headShape.closePath();

  const headGeom = new THREE.ExtrudeGeometry(headShape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.04,
    bevelSegments: 3,
    curveSegments: 24,
  });
  headGeom.translate(0, 0, -depth / 2);
  normalizePlanarUVs(headGeom, -1.04, 0.68, -0.68, 0.88);

  const unicornFaceMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, size);

      // Soft lavender-pink snout shading
      const cheek = ctx.createRadialGradient(
        size * 0.42,
        size * 0.62,
        8,
        size * 0.42,
        size * 0.62,
        size * 0.22,
      );
      cheek.addColorStop(0, 'rgba(244, 114, 182, 0.35)');
      cheek.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = cheek;
      ctx.fillRect(0, 0, size, size);

      // Big sparkling unicorn eye with long lashes
      const ex = size * 0.48;
      const ey = size * 0.48;
      ctx.fillStyle = '#1E1B24';
      ctx.beginPath();
      ctx.ellipse(ex, ey, 54, 62, -0.08, 0, Math.PI * 2);
      ctx.fill();

      // Violet/magenta iris glow
      const iris = ctx.createRadialGradient(ex, ey + 18, 6, ex, ey + 14, 42);
      iris.addColorStop(0, '#F472B6');
      iris.addColorStop(0.7, '#7C3AED');
      iris.addColorStop(1, '#1E1B24');
      ctx.fillStyle = iris;
      ctx.beginPath();
      ctx.arc(ex, ey + 10, 36, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(ex - 16, ey - 18, 15, 19, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + 16, ey + 16, 7, 0, Math.PI * 2);
      ctx.fill();

      // Curved eyelashes
      ctx.strokeStyle = '#1E1B24';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      for (const [dx, dy, ang] of [
        [-42, -46, -0.5],
        [-12, -62, -0.15],
        [22, -56, 0.25],
        [50, -34, 0.65],
      ]) {
        ctx.beginPath();
        ctx.moveTo(ex + dx * 0.78, ey + dy * 0.78);
        ctx.lineTo(ex + dx + Math.sin(ang) * 18, ey + dy - Math.cos(ang) * 18);
        ctx.stroke();
      }

      // Cute pink nostril & smile
      ctx.fillStyle = '#F472B6';
      ctx.beginPath();
      ctx.ellipse(size * 0.14, size * 0.62, 10, 18, -0.25, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#261A16';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(size * 0.08, size * 0.78);
      ctx.quadraticCurveTo(size * 0.24, size * 0.86, size * 0.36, size * 0.74);
      ctx.stroke();
    },
    '#FFFFFF',
    2704,
    { size: 512, rows: 14 },
  );

  const headMesh = new THREE.Mesh(headGeom, unicornFaceMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  bodyGroup.add(headMesh);
  detachableParts.push({ mesh: headMesh, detachAtStage: 4, color: '#FFFFFF', detached: false });

  const headFringe = createPerimeterFringes(headShape, '#FFFFFF', depth + 0.03, 52);
  bodyGroup.add(headFringe.mesh);
  fringePools.push(headFringe.pool);

  // Flowing upper rainbow mane crest
  const maneMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0.0, '#F472B6');
      grad.addColorStop(0.28, '#38BDF8');
      grad.addColorStop(0.55, '#FACC15');
      grad.addColorStop(0.78, '#86EFAC');
      grad.addColorStop(1.0, '#A78BFA');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      for (const [sx, sy] of [
        [0.2, 0.2],
        [0.5, 0.32],
        [0.72, 0.56],
        [0.34, 0.72],
        [0.64, 0.82],
      ]) {
        drawCanvasStar(ctx, sx * size, sy * size, 22, 9, 5, '#FFFFFF');
      }
    },
    '#F472B6',
    2711,
    { rows: 14, metallic: true },
  );

  const topManeShape = new THREE.Shape();
  topManeShape.moveTo(-0.56, 0.50);
  topManeShape.bezierCurveTo(-0.98, 0.58, -1.16, 0.26, -1.18, -0.02);
  topManeShape.bezierCurveTo(-0.92, 0.14, -0.68, 0.42, -0.34, 0.70);
  topManeShape.bezierCurveTo(0.02, 1.04, 0.62, 1.02, 0.90, 0.62);
  topManeShape.bezierCurveTo(1.26, 0.22, 1.24, -0.36, 0.92, -0.68);
  topManeShape.bezierCurveTo(0.68, -0.32, 0.52, 0.24, 0.28, 0.58);
  topManeShape.closePath();

  const topManeGeom = new THREE.ExtrudeGeometry(topManeShape, {
    depth: 0.42,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 22,
  });
  topManeGeom.translate(0, 0, -0.21);
  normalizePlanarUVs(topManeGeom, -1.2, 1.26, -0.7, 1.06);
  const topManeMesh = new THREE.Mesh(topManeGeom, maneMat);
  topManeMesh.position.z = -0.04;
  topManeMesh.castShadow = true;
  bodyGroup.add(topManeMesh);

  // Lower flowing rainbow lock (detaches Stage 3)
  const lowerLockShape = new THREE.Shape();
  lowerLockShape.moveTo(0.24, -0.36);
  lowerLockShape.bezierCurveTo(0.62, -0.26, 1.02, -0.46, 0.96, -0.94);
  lowerLockShape.bezierCurveTo(0.76, -1.18, 0.36, -1.28, 0.16, -1.12);
  lowerLockShape.bezierCurveTo(0.28, -0.88, 0.18, -0.62, 0.02, -0.46);
  lowerLockShape.closePath();
  const lowerLockGeom = new THREE.ExtrudeGeometry(lowerLockShape, {
    depth: 0.38,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 2,
    curveSegments: 20,
  });
  lowerLockGeom.translate(0, 0, -0.19);
  normalizePlanarUVs(lowerLockGeom, 0.0, 1.05, -1.3, -0.25);
  const lowerLockMesh = new THREE.Mesh(lowerLockGeom, maneMat);
  lowerLockMesh.castShadow = true;
  bodyGroup.add(lowerLockMesh);

  const lockStump = createCardboardStump(0.15, true, palette);
  lockStump.position.set(0.28, -0.44, 0);
  bodyGroup.add(lockStump);
  detachableParts.push({
    mesh: lowerLockMesh,
    detachAtStage: 3,
    stumpMesh: lockStump,
    color: '#38BDF8',
    detached: false,
  });

  // Golden spiral horn (detaches Stage 1)
  const hornGrp = new THREE.Group();
  hornGrp.position.set(-0.34, 0.62, 0.02);
  hornGrp.rotation.z = 0.72;
  const hornMat = getCrepeMaterial(['#FACC15', '#F59E0B'], {
    rows: 10,
    metallic: true,
    seed: 2740,
  });
  const horn = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.92, 16), hornMat);
  horn.position.y = 0.42;
  horn.castShadow = true;
  hornGrp.add(horn);
  // Spiral gold rings
  const ringMat = new THREE.MeshStandardMaterial({
    color: '#D97706',
    metalness: 0.55,
    roughness: 0.3,
  });
  for (let i = 0; i < 4; i++) {
    const ry = 0.14 + i * 0.18;
    const rr = 0.155 - i * 0.03;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.018, 8, 20), ringMat);
    ring.position.y = ry;
    ring.rotation.x = Math.PI / 2 + 0.18;
    hornGrp.add(ring);
  }
  bodyGroup.add(hornGrp);

  const hornStump = createCardboardStump(0.14, true, palette);
  hornStump.position.set(-0.32, 0.60, 0.02);
  bodyGroup.add(hornStump);
  detachableParts.push({
    mesh: hornGrp,
    detachAtStage: 1,
    stumpMesh: hornStump,
    color: '#FACC15',
    detached: false,
  });

  // Pointed white ear with pink inner shell (detaches Stage 2)
  const earGrp = new THREE.Group();
  earGrp.position.set(0.32, 0.68, 0.06);
  earGrp.rotation.z = -0.34;
  const earOuter = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.58, 12),
    getCrepeMaterial(['#FFFFFF', '#F3F4F6'], { rows: 8, seed: 2741 }),
  );
  earOuter.scale.set(1, 1, 0.55);
  earOuter.position.y = 0.24;
  earOuter.castShadow = true;
  earGrp.add(earOuter);
  const earInner = new THREE.Mesh(
    new THREE.ConeGeometry(0.12, 0.40, 10),
    new THREE.MeshStandardMaterial({ color: '#F472B6', roughness: 0.6 }),
  );
  earInner.scale.set(1, 1, 0.35);
  earInner.position.set(0, 0.20, 0.08);
  earGrp.add(earInner);
  bodyGroup.add(earGrp);

  const earStump = createCardboardStump(0.12, true, palette);
  earStump.position.set(0.32, 0.66, 0.06);
  bodyGroup.add(earStump);
  detachableParts.push({
    mesh: earGrp,
    detachAtStage: 2,
    stumpMesh: earStump,
    color: '#FFFFFF',
    detached: false,
  });

  const bottom = createStreamerCluster(
    new THREE.Vector3(-0.08, -0.66, 0),
    ['#F472B6', '#38BDF8', '#FACC15', '#86EFAC', '#A78BFA'],
    8,
    [0.68, 1.12],
    0.34,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.66;
  root.add(createVHarness(-0.18, 0.36, 0.88, ropeAttachY));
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
    1.46,
    ropeAttachY,
  );
}

/* ============================================================================
   4. SAILOR MOON — Golden Odango Buns, Sweeping Twintails & Red Bow
============================================================================ */
export function buildSailorMoonPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#FACC15', '#1D4ED8', '#E11D48', '#FBF7EE'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const yellowHairMat = getCrepeMaterial(['#FACC15', '#FDE047', '#EAB308'], {
    rows: 14,
    seed: 2750,
  });
  const blueMat = getCrepeMaterial(['#1D4ED8', '#2563EB'], { rows: 12, seed: 2751 });
  const redMat = getCrepeMaterial(['#E11D48', '#BE123C'], { rows: 10, seed: 2752 });
  const whiteMat = getCrepeMaterial(['#FBF7EE', '#FFFFFF'], { rows: 10, seed: 2753 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#FAD5C0', roughness: 0.65 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#F59E0B',
    metalness: 0.6,
    roughness: 0.25,
  });

  const faceMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const cx = size / 2;
      const cy = size / 2;
      ctx.fillStyle = '#FAD5C0';
      ctx.fillRect(0, 0, size, size);

      // Golden bangs frame along top
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(size, 0);
      ctx.lineTo(size, size * 0.34);
      ctx.quadraticCurveTo(size * 0.72, size * 0.14, cx, size * 0.28);
      ctx.quadraticCurveTo(size * 0.28, size * 0.14, 0, size * 0.34);
      ctx.closePath();
      ctx.fill();

      // Golden tiara & red diamond jewel
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.moveTo(cx - 108, size * 0.22);
      ctx.lineTo(cx, size * 0.32);
      ctx.lineTo(cx + 108, size * 0.22);
      ctx.lineTo(cx + 96, size * 0.28);
      ctx.lineTo(cx, size * 0.38);
      ctx.lineTo(cx - 96, size * 0.28);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#E11D48';
      ctx.beginPath();
      ctx.ellipse(cx, size * 0.31, 14, 22, 0, 0, Math.PI * 2);
      ctx.fill();

      // Big sparkly royal-blue eyes
      for (const side of [-1, 1]) {
        const ex = cx + side * 88;
        const ey = cy + 28;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(ex, ey, 58, 66, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1D4ED8';
        ctx.beginPath();
        ctx.ellipse(ex, ey + 6, 46, 54, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.ellipse(ex, ey + 2, 26, 30, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex - 14, ey - 18, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ex + 16, ey + 20, 8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rosy blush & happy open mouth
      for (const bx of [cx - 126, cx + 126]) {
        ctx.fillStyle = 'rgba(244, 114, 182, 0.38)';
        ctx.beginPath();
        ctx.ellipse(bx, cy + 92, 28, 16, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#E11D48';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 122, 34, 28, 0, 0, Math.PI);
      ctx.fill();
    },
    '#FAD5C0',
    2705,
    { size: 512, rows: 10 },
  );

  // Main head + uniform body
  const coreGrp = new THREE.Group();
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.66, 26, 20), yellowHairMat);
  hairCap.position.set(0, 0.38, -0.06);
  hairCap.scale.set(1.06, 1.0, 0.78);
  hairCap.castShadow = true;
  coreGrp.add(hairCap);

  const faceShape = makeRoundedRectShape(1.04, 0.90, 0.42);
  const faceGeom = new THREE.ExtrudeGeometry(faceShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 20,
  });
  normalizePlanarUVs(faceGeom, -0.55, 0.55, -0.48, 0.48);
  const face = new THREE.Mesh(faceGeom, faceMat);
  face.position.set(0, 0.34, 0.34);
  coreGrp.add(face);

  // Twin odango buns with crimson gem shields & white rings
  for (const sx of [-0.52, 0.52]) {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 16), yellowHairMat);
    bun.position.set(sx, 0.94, -0.04);
    bun.scale.set(1.0, 1.0, 0.75);
    bun.castShadow = true;
    coreGrp.add(bun);

    const gemRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 8, 20), whiteMat);
    gemRing.position.set(sx, 0.94, 0.18);
    coreGrp.add(gemRing);

    const gem = new THREE.Mesh(new THREE.CircleGeometry(0.14, 18), redMat);
    gem.position.set(sx, 0.94, 0.19);
    coreGrp.add(gem);
  }

  // Sailor uniform torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.46, 18), whiteMat);
  torso.position.set(0, -0.28, 0);
  torso.scale.set(1.05, 1.0, 0.76);
  torso.castShadow = true;
  coreGrp.add(torso);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.12, 18), blueMat);
  collar.position.set(0, -0.10, 0);
  collar.scale.set(1.06, 1.0, 0.80);
  coreGrp.add(collar);

  // Pleated royal-blue skirt
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.38, 20), blueMat);
  skirt.position.set(0, -0.56, 0);
  skirt.scale.set(1.06, 1.0, 0.78);
  skirt.castShadow = true;
  coreGrp.add(skirt);

  // Peach legs & red boots with white trim
  for (const lx of [-0.18, 0.18]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.10, 0.30, 14), skinMat);
    leg.position.set(lx, -0.82, 0);
    coreGrp.add(leg);
    const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.24, 8, 12), redMat);
    boot.position.set(lx, -1.04, 0.04);
    boot.castShadow = true;
    coreGrp.add(boot);
    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 16), whiteMat);
    trim.position.set(lx, -0.92, 0.04);
    trim.rotation.x = Math.PI / 2;
    coreGrp.add(trim);
  }

  // Gloved arms
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.30, 8, 12), whiteMat);
    arm.position.set(sx * 0.42, -0.34, 0.06);
    arm.rotation.z = sx * -0.68;
    coreGrp.add(arm);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.025, 8, 14), redMat);
    cuff.position.set(sx * 0.38, -0.30, 0.06);
    cuff.rotation.x = Math.PI / 2;
    coreGrp.add(cuff);
  }

  const headFringe = createPerimeterFringes(
    makeRoundedRectShape(1.42, 1.32, 0.62),
    '#FACC15',
    0.50,
    46,
  );
  headFringe.mesh.position.set(0, 0.38, -0.06);
  coreGrp.add(headFringe.mesh);
  fringePools.push(headFringe.pool);

  bodyGroup.add(coreGrp);
  detachableParts.push({ mesh: coreGrp, detachAtStage: 4, color: '#FACC15', detached: false });

  // Sweeping giant golden twintails (left Stage 1, right Stage 2)
  for (const side of [-1, 1] as const) {
    const tailShape = new THREE.Shape();
    tailShape.moveTo(0, 0);
    tailShape.bezierCurveTo(side * 0.36, -0.26, side * 0.72, -0.78, side * 0.68, -1.24);
    tailShape.bezierCurveTo(side * 0.64, -1.58, side * 0.24, -1.70, side * 0.02, -1.54);
    tailShape.bezierCurveTo(side * 0.32, -1.32, side * 0.42, -0.84, side * 0.04, -0.34);
    tailShape.closePath();

    const tailGeom = new THREE.ExtrudeGeometry(tailShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.025,
      bevelSegments: 2,
      curveSegments: 20,
    });
    tailGeom.translate(0, 0, -0.17);
    scaleGeometryUVs(tailGeom, 0.6, 0.6);
    const tailMesh = new THREE.Mesh(tailGeom, yellowHairMat);
    tailMesh.position.set(side * 0.56, 0.68, -0.06);
    tailMesh.castShadow = true;
    bodyGroup.add(tailMesh);

    const stump = createCardboardStump(0.14, true, palette);
    stump.position.set(side * 0.54, 0.66, -0.06);
    bodyGroup.add(stump);
    detachableParts.push({
      mesh: tailMesh,
      detachAtStage: side < 0 ? 1 : 2,
      stumpMesh: stump,
      color: '#FACC15',
      detached: false,
    });
  }

  // Oversized red chest bow + gold brooch (detaches Stage 3)
  const bowGrp = new THREE.Group();
  bowGrp.position.set(0, -0.26, 0.30);
  for (const sx of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), redMat);
    loop.scale.set(1.25, 0.72, 0.45);
    loop.position.set(sx * 0.16, 0, 0);
    loop.rotation.z = sx * 0.22;
    bowGrp.add(loop);
  }
  const brooch = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 16), goldMat);
  brooch.rotation.x = Math.PI / 2;
  brooch.position.set(0, 0, 0.04);
  bowGrp.add(brooch);
  bodyGroup.add(bowGrp);

  const bowStump = createCardboardStump(0.11, true, palette);
  bowStump.position.set(0, -0.26, 0.24);
  bodyGroup.add(bowStump);
  detachableParts.push({
    mesh: bowGrp,
    detachAtStage: 3,
    stumpMesh: bowStump,
    color: '#E11D48',
    detached: false,
  });

  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.16, 0),
    palette,
    8,
    [0.64, 1.02],
    0.26,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.66;
  root.add(createVHarness(-0.46, 0.46, 1.02, ropeAttachY));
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
    1.50,
    ropeAttachY,
  );
}

/* ============================================================================
   5. ANYA FORGER — Pink Bob Hair, Black/Gold Hair Cones & School Dress
============================================================================ */
export function buildAnyaPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#F48FB1', '#2B2B30', '#E5B94C', '#2E7D32'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const pinkHairMat = getCrepeMaterial(['#F48FB1', '#F7A8C2', '#EC78A0'], {
    rows: 14,
    seed: 2760,
  });
  const blackMat = getCrepeMaterial(['#2B2B30', '#1E1E22'], { rows: 12, seed: 2761 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#E5B94C',
    metalness: 0.58,
    roughness: 0.28,
  });
  const ribbonMat = getCrepeMaterial(['#F5DCD6', '#FFFFFF'], { rows: 8, seed: 2762 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#FBE0D2', roughness: 0.65 });

  const faceMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const cx = size / 2;
      const cy = size / 2;
      ctx.fillStyle = '#FBE0D2';
      ctx.fillRect(0, 0, size, size);

      // Pink bangs framing top forehead
      ctx.fillStyle = '#F48FB1';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(size, 0);
      ctx.lineTo(size, size * 0.36);
      ctx.quadraticCurveTo(cx + 80, size * 0.16, cx + 28, size * 0.38);
      ctx.quadraticCurveTo(cx, size * 0.14, cx - 32, size * 0.36);
      ctx.quadraticCurveTo(cx - 90, size * 0.18, 0, size * 0.38);
      ctx.closePath();
      ctx.fill();

      // Huge sparkly emerald-green anime eyes
      for (const side of [-1, 1]) {
        const ex = cx + side * 96;
        const ey = cy + 28;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(ex, ey, 60, 72, 0, 0, Math.PI * 2);
        ctx.fill();

        const iris = ctx.createRadialGradient(ex, ey + 18, 6, ex, ey + 10, 48);
        iris.addColorStop(0, '#81C784');
        iris.addColorStop(0.6, '#2E7D32');
        iris.addColorStop(1, '#1B3A26');
        ctx.fillStyle = iris;
        ctx.beginPath();
        ctx.ellipse(ex, ey + 4, 46, 56, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#14261B';
        ctx.beginPath();
        ctx.ellipse(ex, ey + 4, 22, 28, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex - 16, ey - 20, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ex + 16, ey + 24, 9, 0, Math.PI * 2);
        ctx.fill();

        // Thick curved top lash
        ctx.strokeStyle = '#261A16';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.arc(ex, ey + 6, 56, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();

        // Diagonal pink blush lines
        ctx.strokeStyle = 'rgba(244, 114, 148, 0.72)';
        ctx.lineWidth = 4;
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.moveTo(ex + side * 26 + k * 14, ey + 86);
          ctx.lineTo(ex + side * 14 + k * 14, ey + 102);
          ctx.stroke();
        }
      }

      // Happy open "waku waku" mouth
      ctx.fillStyle = '#D96B72';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 124, 48, 34, 0, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = '#F7A4A4';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 144, 28, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    },
    '#FBE0D2',
    2706,
    { size: 512, rows: 10 },
  );

  // Main head + dress body
  const coreGrp = new THREE.Group();
  const hairDome = new THREE.Mesh(new THREE.SphereGeometry(0.74, 28, 22), pinkHairMat);
  hairDome.position.set(0, 0.36, -0.06);
  hairDome.scale.set(1.06, 0.96, 0.80);
  hairDome.castShadow = true;
  coreGrp.add(hairDome);

  // Curved bob side locks framing cheeks
  for (const sx of [-1, 1]) {
    const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.56, 8, 12), pinkHairMat);
    lock.position.set(sx * 0.62, 0.14, 0.08);
    lock.rotation.z = sx * -0.22;
    lock.castShadow = true;
    coreGrp.add(lock);
  }

  // Cute top pink cowlick (ahoge)
  const ahoge = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.32, 10), pinkHairMat);
  ahoge.position.set(-0.04, 1.14, 0.02);
  ahoge.rotation.z = 0.52;
  coreGrp.add(ahoge);

  // Face plate
  const faceShape = makeRoundedRectShape(1.08, 0.88, 0.42);
  const faceGeom = new THREE.ExtrudeGeometry(faceShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 20,
  });
  normalizePlanarUVs(faceGeom, -0.56, 0.56, -0.46, 0.46);
  const face = new THREE.Mesh(faceGeom, faceMat);
  face.position.set(0, 0.30, 0.36);
  coreGrp.add(face);

  // Dark charcoal A-line school dress
  const dress = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.94, 20), blackMat);
  dress.position.set(0, -0.52, 0);
  dress.scale.set(1.0, 1.0, 0.72);
  dress.castShadow = true;
  coreGrp.add(dress);

  // Excited raised sleeves + little peach fists
  for (const sx of [-1, 1]) {
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.24, 8, 12), blackMat);
    sleeve.position.set(sx * 0.44, -0.24, 0.10);
    sleeve.rotation.z = sx * 0.65;
    coreGrp.add(sleeve);
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.10, 12, 10), skinMat);
    fist.position.set(sx * 0.32, -0.14, 0.26);
    coreGrp.add(fist);
  }

  // Legs, white socks & black shoes
  for (const lx of [-0.18, 0.18]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.10, 0.22, 14), skinMat);
    leg.position.set(lx, -0.96, 0);
    coreGrp.add(leg);
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.16, 14), ribbonMat);
    sock.position.set(lx, -1.10, 0);
    coreGrp.add(sock);
    const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), blackMat);
    shoe.scale.set(1.0, 0.6, 1.3);
    shoe.position.set(lx, -1.20, 0.08);
    coreGrp.add(shoe);
  }

  const headFringe = createPerimeterFringes(
    makeRoundedRectShape(1.52, 1.36, 0.62),
    '#F48FB1',
    0.54,
    52,
  );
  headFringe.mesh.position.set(0, 0.34, -0.06);
  coreGrp.add(headFringe.mesh);
  fringePools.push(headFringe.pool);

  bodyGroup.add(coreGrp);
  detachableParts.push({ mesh: coreGrp, detachAtStage: 4, color: '#F48FB1', detached: false });

  // Twin black/gold conical hair ornaments (left Stage 1, right Stage 2)
  for (const side of [-1, 1] as const) {
    const coneGrp = new THREE.Group();
    coneGrp.position.set(side * 0.64, 0.80, 0.02);
    coneGrp.rotation.z = side * -0.96;

    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.44, 16), blackMat);
    cone.position.y = 0.20;
    cone.castShadow = true;
    coneGrp.add(cone);

    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.038, 8, 20), goldMat);
    trim.position.y = 0.06;
    trim.rotation.x = Math.PI / 2;
    coneGrp.add(trim);

    bodyGroup.add(coneGrp);

    const stump = createCardboardStump(0.13, true, palette);
    stump.position.set(side * 0.56, 0.72, 0.02);
    bodyGroup.add(stump);
    detachableParts.push({
      mesh: coneGrp,
      detachAtStage: side < 0 ? 1 : 2,
      stumpMesh: stump,
      color: '#2B2B30',
      detached: false,
    });
  }

  // Pastel-cream chest ribbon bow (detaches Stage 3)
  const bowGrp = new THREE.Group();
  bowGrp.position.set(0, -0.22, 0.30);
  const knot = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.08, 0.06), ribbonMat);
  bowGrp.add(knot);
  for (const sx of [-1, 1]) {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.34, 0.045), ribbonMat);
    tail.position.set(sx * 0.09, -0.16, 0);
    tail.rotation.z = sx * -0.28;
    bowGrp.add(tail);
  }
  bodyGroup.add(bowGrp);

  const bowStump = createCardboardStump(0.10, true, palette);
  bowStump.position.set(0, -0.22, 0.22);
  bodyGroup.add(bowStump);
  detachableParts.push({
    mesh: bowGrp,
    detachAtStage: 3,
    stumpMesh: bowStump,
    color: '#F5DCD6',
    detached: false,
  });

  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.20, 0),
    palette,
    8,
    [0.64, 1.02],
    0.26,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.66;
  root.add(createVHarness(-0.30, 0.30, 1.04, ropeAttachY));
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
    1.48,
    ropeAttachY,
  );
}

/* ============================================================================
   6. HELLO KITTY — White Cat Head, Hot-Pink Bow, Whiskers & Pink Overalls
============================================================================ */
export function buildHelloKittyPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#FFFFFF', '#E91E63', '#FACC15', '#18181B'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const whiteMat = getCrepeMaterial(['#FFFFFF', '#F8FAFC'], { rows: 14, seed: 2770 });
  const pinkMat = getCrepeMaterial(['#E91E63', '#D81B60'], { rows: 12, seed: 2771 });
  const blackMat = new THREE.MeshStandardMaterial({ color: '#18181B', roughness: 0.25 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: '#FACC15', roughness: 0.3 });

  const coreGrp = new THREE.Group();

  // Wide oval classic cat head
  const headGeom = new THREE.SphereGeometry(0.86, 30, 22);
  headGeom.scale(1.12, 0.80, 0.72);
  const head = new THREE.Mesh(headGeom, whiteMat);
  head.position.set(0, 0.30, 0);
  head.castShadow = true;
  head.receiveShadow = true;
  coreGrp.add(head);

  // Subtle dark contour ring on back for crisp readability on light thumbnails
  const outlineGeom = new THREE.TorusGeometry(0.86, 0.036, 10, 44);
  outlineGeom.scale(1.12, 0.80, 1);
  const outline = new THREE.Mesh(outlineGeom, blackMat);
  outline.position.set(0, 0.30, -0.05);
  coreGrp.add(outline);

  // Pointed triangular cat ears
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.44, 14), whiteMat);
    ear.scale.set(1.0, 1.0, 0.65);
    ear.position.set(sx * 0.60, 0.90, 0);
    ear.rotation.z = sx * -0.34;
    ear.castShadow = true;
    coreGrp.add(ear);
  }

  // Glossy black oval bead eyes
  for (const ex of [-0.42, 0.42]) {
    const eye = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.075, 8, 12), blackMat);
    eye.scale.set(1.0, 1.0, 0.5);
    eye.position.set(ex, 0.24, 0.60);
    coreGrp.add(eye);
  }

  // Golden-yellow horizontal oval nose
  const noseRim = new THREE.Mesh(new THREE.SphereGeometry(0.092, 16, 12), blackMat);
  noseRim.scale.set(1.36, 0.92, 0.48);
  noseRim.position.set(0, 0.14, 0.60);
  coreGrp.add(noseRim);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.076, 16, 12), yellowMat);
  nose.scale.set(1.28, 0.85, 0.52);
  nose.position.set(0, 0.14, 0.625);
  coreGrp.add(nose);

  // 3 crisp black 3D whiskers on each side
  for (const sx of [-1, 1]) {
    for (const [wy, rot] of [
      [0.32, 0.14],
      [0.18, -0.02],
      [0.04, -0.18],
    ]) {
      const whisker = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 8), blackMat);
      whisker.rotation.z = Math.PI / 2 + sx * rot;
      whisker.position.set(sx * 0.92, wy, 0.30);
      coreGrp.add(whisker);
    }
  }

  // Hot-pink overalls/dress body
  const torso = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.78, 20), pinkMat);
  torso.position.set(0, -0.50, 0);
  torso.scale.set(1.08, 1.0, 0.72);
  torso.castShadow = true;
  coreGrp.add(torso);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.045, 8, 18, Math.PI), whiteMat);
  collar.position.set(0, -0.26, 0.28);
  collar.rotation.z = Math.PI;
  coreGrp.add(collar);

  // Stubby white feet
  for (const fx of [-0.24, 0.24]) {
    const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.16, 8, 12), whiteMat);
    foot.scale.set(1.05, 1.0, 0.85);
    foot.position.set(fx, -0.96, 0.02);
    foot.castShadow = true;
    coreGrp.add(foot);
  }

  const headFringe = createPerimeterFringes(
    makeRoundedRectShape(1.90, 1.38, 0.66),
    '#FFFFFF',
    0.48,
    54,
  );
  headFringe.mesh.position.set(0, 0.30, 0);
  coreGrp.add(headFringe.mesh);
  fringePools.push(headFringe.pool);

  bodyGroup.add(coreGrp);
  detachableParts.push({ mesh: coreGrp, detachAtStage: 4, color: '#FFFFFF', detached: false });

  // Oversized iconic hot-pink bow on viewer's top-right ear (detaches Stage 1)
  const bowGrp = new THREE.Group();
  bowGrp.position.set(0.46, 0.82, 0.38);
  bowGrp.rotation.z = -0.44;
  for (const sx of [-1, 1]) {
    const lobeOutline = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), blackMat);
    lobeOutline.scale.set(1.15, 0.96, 0.44);
    lobeOutline.position.set(sx * 0.26, 0, -0.01);
    bowGrp.add(lobeOutline);

    const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 12), pinkMat);
    lobe.scale.set(1.12, 0.92, 0.50);
    lobe.position.set(sx * 0.26, 0, 0.02);
    lobe.castShadow = true;
    bowGrp.add(lobe);
  }
  const knotOutline = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), blackMat);
  knotOutline.scale.set(1.0, 1.0, 0.55);
  knotOutline.position.z = 0.02;
  bowGrp.add(knotOutline);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), pinkMat);
  knot.scale.set(1.0, 1.0, 0.62);
  knot.position.z = 0.05;
  bowGrp.add(knot);
  bodyGroup.add(bowGrp);

  const bowStump = createCardboardStump(0.14, true, palette);
  bowStump.position.set(0.46, 0.80, 0.28);
  bodyGroup.add(bowStump);
  detachableParts.push({
    mesh: bowGrp,
    detachAtStage: 1,
    stumpMesh: bowStump,
    color: '#E91E63',
    detached: false,
  });

  // Waving white right paw (detaches Stage 2)
  const rightPaw = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.26, 8, 12), whiteMat);
  rightPaw.position.set(0.58, -0.34, 0.14);
  rightPaw.rotation.z = 0.72;
  rightPaw.castShadow = true;
  bodyGroup.add(rightPaw);
  const rightStump = createCardboardStump(0.11, true, palette);
  rightStump.position.set(0.46, -0.40, 0.10);
  bodyGroup.add(rightStump);
  detachableParts.push({
    mesh: rightPaw,
    detachAtStage: 2,
    stumpMesh: rightStump,
    color: '#FFFFFF',
    detached: false,
  });

  // Relaxed left paw (detaches Stage 3)
  const leftPaw = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.26, 8, 12), whiteMat);
  leftPaw.position.set(-0.56, -0.52, 0.08);
  leftPaw.rotation.z = -0.58;
  leftPaw.castShadow = true;
  bodyGroup.add(leftPaw);
  const leftStump = createCardboardStump(0.11, true, palette);
  leftStump.position.set(-0.44, -0.46, 0.06);
  bodyGroup.add(leftStump);
  detachableParts.push({
    mesh: leftPaw,
    detachAtStage: 3,
    stumpMesh: leftStump,
    color: '#FFFFFF',
    detached: false,
  });

  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.04, 0),
    palette,
    8,
    [0.64, 1.04],
    0.26,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.62;
  root.add(createVHarness(-0.34, 0.34, 0.90, ropeAttachY));
  const damageGroup = createDamageOverlay(0.84, 0.62, palette);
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
   7. LA SIRENA — Full-Body Pink-Haired Mermaid with Glittering Scale Tail
============================================================================ */
export function buildMermaidPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#F451A4', '#9333EA', '#2DD4BF', '#FACC15'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const pinkHairMat = getCrepeMaterial(['#F451A4', '#F472B6', '#EC4899'], {
    rows: 16,
    seed: 2780,
  });
  const tealMat = getCrepeMaterial(['#2DD4BF', '#14B8A6'], {
    rows: 10,
    metallic: true,
    seed: 2781,
  });
  const finMat = getCrepeMaterial(['#9333EA', '#A855F7', '#C026D3'], {
    rows: 12,
    metallic: true,
    seed: 2782,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#FAD5C0', roughness: 0.62 });
  const goldMat = getCrepeMaterial(['#FACC15', '#F59E0B'], {
    rows: 8,
    metallic: true,
    seed: 2783,
  });

  const faceMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const cx = size / 2;
      const cy = size / 2;
      ctx.fillStyle = '#FAD5C0';
      ctx.fillRect(0, 0, size, size);

      // Sweeping hot-pink side bang
      ctx.fillStyle = '#F451A4';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(size, 0);
      ctx.lineTo(size, size * 0.28);
      ctx.quadraticCurveTo(cx + 60, size * 0.08, 0, size * 0.42);
      ctx.closePath();
      ctx.fill();

      // Big bright turquoise mermaid eyes
      for (const side of [-1, 1]) {
        const ex = cx + side * 88;
        const ey = cy + 16;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(ex, ey, 56, 62, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#14B8A6';
        ctx.beginPath();
        ctx.ellipse(ex, ey + 4, 42, 48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1E1B2E';
        ctx.beginPath();
        ctx.ellipse(ex, ey + 2, 22, 28, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex - 14, ey - 16, 14, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rosy blush & cheerful smile
      for (const bx of [cx - 122, cx + 122]) {
        ctx.fillStyle = 'rgba(244, 81, 164, 0.35)';
        ctx.beginPath();
        ctx.ellipse(bx, cy + 78, 28, 16, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#B8335C';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy + 88, 42, 0.25, Math.PI - 0.25);
      ctx.stroke();
    },
    '#FAD5C0',
    2707,
    { size: 512, rows: 8 },
  );

  // Iridescent mermaid scale texture
  const scaleMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      ctx.fillStyle = '#9333EA';
      ctx.fillRect(0, 0, size, size);
      const colors = ['#F451A4', '#9333EA', '#2DD4BF', '#FACC15', '#38BDF8'];
      const r = 36;
      const rows = Math.ceil(size / (r * 0.85)) + 2;
      const cols = Math.ceil(size / (r * 1.6)) + 2;
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const sx = col * r * 1.65 + (row % 2 === 0 ? 0 : r * 0.82);
          const sy = row * r * 0.86;
          ctx.fillStyle = colors[(row * 3 + col) % colors.length];
          ctx.beginPath();
          ctx.arc(sx, sy, r * 0.9, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.45)';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      }
    },
    '#9333EA',
    2708,
    { size: 512, rows: 14, metallic: true },
  );

  // Main mermaid body group
  const coreGrp = new THREE.Group();

  // Fluffy layered hot-pink hair backing
  const hairShape = new THREE.Shape();
  hairShape.moveTo(-0.82, 0.26);
  hairShape.bezierCurveTo(-0.92, 0.92, -0.46, 1.24, 0.04, 1.22);
  hairShape.bezierCurveTo(0.58, 1.20, 0.92, 0.82, 0.86, 0.22);
  hairShape.bezierCurveTo(0.84, -0.10, 0.68, -0.26, 0.44, -0.28);
  hairShape.lineTo(-0.56, -0.28);
  hairShape.bezierCurveTo(-0.82, -0.22, -0.84, -0.02, -0.82, 0.26);
  hairShape.closePath();

  const hairGeom = new THREE.ExtrudeGeometry(hairShape, {
    depth: 0.46,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.035,
    bevelSegments: 2,
    curveSegments: 22,
  });
  hairGeom.translate(0, 0, -0.23);
  scaleGeometryUVs(hairGeom, 0.6, 0.6);
  const hairMesh = new THREE.Mesh(hairGeom, pinkHairMat);
  hairMesh.castShadow = true;
  coreGrp.add(hairMesh);

  const hairFringe = createPerimeterFringes(hairShape, '#F451A4', 0.48, 52);
  coreGrp.add(hairFringe.mesh);
  fringePools.push(hairFringe.pool);

  // Face plate
  const faceShape = makeRoundedRectShape(0.96, 0.78, 0.36);
  const faceGeom = new THREE.ExtrudeGeometry(faceShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 18,
  });
  normalizePlanarUVs(faceGeom, -0.50, 0.50, -0.42, 0.42);
  const face = new THREE.Mesh(faceGeom, faceMat);
  face.position.set(0.02, 0.52, 0.18);
  coreGrp.add(face);

  // Torso, turquoise pearl necklace & seashell top
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.34, 8, 14), skinMat);
  torso.scale.set(1.05, 1.0, 0.72);
  torso.position.set(0.0, -0.08, 0.10);
  coreGrp.add(torso);

  for (let i = 0; i < 5; i++) {
    const t = (i / 4 - 0.5) * 2;
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), tealMat);
    pearl.position.set(t * 0.18, 0.08 - Math.abs(t) * 0.04, 0.28);
    coreGrp.add(pearl);
  }
  for (const sx of [-0.11, 0.11]) {
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), tealMat);
    shell.scale.set(1.1, 0.85, 0.55);
    shell.position.set(sx, -0.10, 0.27);
    coreGrp.add(shell);
  }

  // Outstretched cute arms
  for (const [sx, rotZ] of [
    [-1, -0.82],
    [1, 0.96],
  ]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.34, 8, 12), skinMat);
    arm.position.set(sx * 0.42, 0.02, 0.14);
    arm.rotation.z = rotZ;
    coreGrp.add(arm);
  }

  // Sweeping S-shaped glittering fish-scale tail
  const tailShape = new THREE.Shape();
  tailShape.moveTo(-0.26, -0.24);
  tailShape.lineTo(0.28, -0.24);
  tailShape.bezierCurveTo(0.56, -0.58, 0.48, -0.96, 0.06, -1.16);
  tailShape.bezierCurveTo(-0.24, -1.28, -0.52, -1.20, -0.58, -1.04);
  tailShape.bezierCurveTo(-0.28, -1.04, -0.02, -0.92, -0.02, -0.66);
  tailShape.bezierCurveTo(-0.02, -0.46, -0.14, -0.34, -0.26, -0.24);
  tailShape.closePath();

  const tailGeom = new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.42,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 24,
  });
  tailGeom.translate(0, 0, -0.21);
  normalizePlanarUVs(tailGeom, -0.60, 0.56, -1.30, -0.20);
  const tailMesh = new THREE.Mesh(tailGeom, scaleMat);
  tailMesh.castShadow = true;
  coreGrp.add(tailMesh);

  const tailFringe = createPerimeterFringes(tailShape, '#2DD4BF', 0.44, 34);
  coreGrp.add(tailFringe.mesh);
  fringePools.push(tailFringe.pool);

  bodyGroup.add(coreGrp);
  detachableParts.push({ mesh: coreGrp, detachAtStage: 4, color: '#F451A4', detached: false });

  // 3 golden star hairpins (detach Stage 1)
  const starsGrp = new THREE.Group();
  const sShape = makeStarShape(0.14, 0.06, 5, 0.1);
  const sGeom = new THREE.ExtrudeGeometry(sShape, { depth: 0.08, bevelEnabled: false });
  for (const [sx, sy] of [
    [-0.56, 0.86],
    [0.54, 0.96],
    [0.64, 0.34],
  ]) {
    const sm = new THREE.Mesh(sGeom, goldMat);
    sm.position.set(sx, sy, 0.25);
    starsGrp.add(sm);
  }
  bodyGroup.add(starsGrp);
  detachableParts.push({ mesh: starsGrp, detachAtStage: 1, color: '#FACC15', detached: false });

  // Sparkly violet-magenta twin tail fin flaring at bottom-left (detaches Stage 2)
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.bezierCurveTo(-0.22, 0.34, -0.58, 0.42, -0.66, 0.16);
  finShape.bezierCurveTo(-0.72, -0.10, -0.44, -0.34, -0.14, -0.30);
  finShape.bezierCurveTo(-0.34, -0.44, -0.58, -0.42, -0.60, -0.24);
  finShape.closePath();

  const finGeom = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.025,
    bevelSegments: 2,
    curveSegments: 20,
  });
  finGeom.translate(0, 0, -0.17);
  const finMesh = new THREE.Mesh(finGeom, finMat);
  finMesh.position.set(-0.38, -0.96, 0.02);
  finMesh.castShadow = true;
  bodyGroup.add(finMesh);

  const finStump = createCardboardStump(0.14, true, palette);
  finStump.position.set(-0.38, -0.98, 0.02);
  bodyGroup.add(finStump);
  detachableParts.push({
    mesh: finMesh,
    detachAtStage: 2,
    stumpMesh: finStump,
    color: '#9333EA',
    detached: false,
  });

  // Bottom iridescent streamer cluster (detaches Stage 3)
  const bottom = createStreamerCluster(
    new THREE.Vector3(-0.08, -1.24, 0),
    palette,
    8,
    [0.64, 1.04],
    0.32,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);
  detachableParts.push({ mesh: bottom.group, detachAtStage: 3, color: '#2DD4BF', detached: false });

  const ropeAttachY = 1.66;
  root.add(createVHarness(-0.30, 0.30, 1.18, ropeAttachY));
  const damageGroup = createDamageOverlay(0.84, 0.34, palette);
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

/* ============================================================================
   8. CHICKEN JOCKEY — Blocky Minecraft Baby Zombie Riding White Chicken
============================================================================ */
export function buildChickenJockeyPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#5E9147', '#F2EEDB', '#F59E0B', '#3B6EA5'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const chickenVoxelMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const cells = 8;
      const step = size / cells;
      const tones = ['#F6F3E4', '#ECE8D5', '#F2EEDB', '#E5E0CC'];
      for (let y = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) {
          ctx.fillStyle = tones[(x * 7 + y * 3) % tones.length];
          ctx.fillRect(x * step, y * step, step + 1, step + 1);
        }
      }
    },
    '#F2EEDB',
    2709,
    { size: 256, rows: 10 },
  );

  const zombieSkinMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const cells = 8;
      const step = size / cells;
      const tones = ['#5E9147', '#679B4F', '#53823D', '#6BA252'];
      for (let y = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) {
          ctx.fillStyle = tones[(x * 5 + y * 11) % tones.length];
          ctx.fillRect(x * step, y * step, step + 1, step + 1);
        }
      }
    },
    '#5E9147',
    2710,
    { size: 256, rows: 10 },
  );

  const zombieShirtMat = getCrepeMaterial(['#2D8B88', '#35A09C'], { rows: 10, seed: 2790 });
  const zombiePantsMat = getCrepeMaterial(['#3B6EA5', '#2F5B8C'], { rows: 10, seed: 2791 });
  const beakMat = getCrepeMaterial(['#F59E0B', '#FBBF24'], { rows: 8, seed: 2792 });
  const wattleMat = getCrepeMaterial(['#DC4A2D', '#E65B3D'], { rows: 8, seed: 2793 });
  const pixelBlackMat = new THREE.MeshStandardMaterial({ color: '#1F2421', roughness: 0.45 });
  const bootMat = new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.65 });

  // Slightly angle the whole jockey cluster toward front-left so beak + wings + zombie face read cleanly
  const jockeyCluster = new THREE.Group();
  jockeyCluster.rotation.y = -0.32;

  // Main core (chicken + zombie head/torso)
  const coreGrp = new THREE.Group();

  // Chicken boxy body
  const cBody = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.72, 1.08), chickenVoxelMat);
  cBody.position.set(0, -0.36, -0.06);
  cBody.castShadow = true;
  cBody.receiveShadow = true;
  coreGrp.add(cBody);

  // Chicken boxy head protruding forward (+Z)
  const cHead = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.48), chickenVoxelMat);
  cHead.position.set(0, 0.04, 0.56);
  cHead.castShadow = true;
  coreGrp.add(cHead);

  // Chicken black pixel eyes
  for (const ex of [-0.18, 0.18]) {
    const cEye = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.10, 0.04), pixelBlackMat);
    cEye.position.set(ex, 0.14, 0.805);
    coreGrp.add(cEye);
  }

  // Prominent golden-orange boxy beak & red-orange wattle
  const beak = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.30), beakMat);
  beak.position.set(0, -0.02, 0.88);
  beak.castShadow = true;
  coreGrp.add(beak);

  const wattle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.14), wattleMat);
  wattle.position.set(0, -0.18, 0.80);
  coreGrp.add(wattle);

  // Right wing (fixed)
  const rWing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.72), chickenVoxelMat);
  rWing.position.set(0.54, -0.32, -0.08);
  rWing.castShadow = true;
  coreGrp.add(rWing);

  // Yellow blocky legs & flat feet
  for (const lx of [-0.26, 0.26]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.36, 0.12), beakMat);
    leg.position.set(lx, -0.88, -0.04);
    leg.castShadow = true;
    coreGrp.add(leg);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.36), beakMat);
    foot.position.set(lx, -1.06, 0.08);
    coreGrp.add(foot);
  }

  // Baby zombie torso sitting on top of the chicken
  const zTorso = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.52, 0.30), zombieShirtMat);
  zTorso.position.set(0, 0.28, -0.08);
  zTorso.castShadow = true;
  coreGrp.add(zTorso);

  // Oversized cubic green zombie head
  const zHead = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.74, 0.72), zombieSkinMat);
  zHead.position.set(0, 0.86, -0.04);
  zHead.castShadow = true;
  coreGrp.add(zHead);

  // Recessed pixel eyes & mouth on zombie face (+Z)
  for (const ex of [-0.18, 0.18]) {
    const zEye = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.05), pixelBlackMat);
    zEye.position.set(ex, 0.84, 0.32);
    coreGrp.add(zEye);
  }
  const zMouth = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.10, 0.05), pixelBlackMat);
  zMouth.position.set(0, 0.66, 0.32);
  coreGrp.add(zMouth);

  // Zombie left arm outstretched forward
  const zLeftArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.56), zombieSkinMat);
  zLeftArm.position.set(-0.36, 0.36, 0.22);
  zLeftArm.castShadow = true;
  coreGrp.add(zLeftArm);

  // Zombie right leg straddling chicken
  const zRightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.44), zombiePantsMat);
  zRightLeg.position.set(0.38, -0.02, 0.12);
  zRightLeg.rotation.x = 0.22;
  coreGrp.add(zRightLeg);
  const zRightBoot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.14), bootMat);
  zRightBoot.position.set(0.38, -0.06, 0.36);
  coreGrp.add(zRightBoot);

  // Green & cream perimeter fringes for piñata texture
  const topFringe = createPerimeterFringes(
    makeRoundedRectShape(0.84, 0.80, 0.06),
    '#5E9147',
    0.66,
    30,
  );
  topFringe.mesh.position.set(0, 0.86, -0.04);
  coreGrp.add(topFringe.mesh);
  fringePools.push(topFringe.pool);

  const botFringe = createPerimeterFringes(
    makeRoundedRectShape(0.98, 0.74, 0.06),
    '#F2EEDB',
    0.96,
    34,
  );
  botFringe.mesh.position.set(0, -0.36, -0.06);
  coreGrp.add(botFringe.mesh);
  fringePools.push(botFringe.pool);

  jockeyCluster.add(coreGrp);
  detachableParts.push({ mesh: coreGrp, detachAtStage: 4, color: '#5E9147', detached: false });

  // Zombie right arm (detaches Stage 1)
  const zRightArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.56), zombieSkinMat);
  zRightArm.position.set(0.36, 0.36, 0.22);
  zRightArm.castShadow = true;
  jockeyCluster.add(zRightArm);
  const zArmStump = createCardboardStump(0.11, true, palette);
  zArmStump.position.set(0.26, 0.36, 0.02);
  zArmStump.rotation.y = Math.PI / 2;
  jockeyCluster.add(zArmStump);
  detachableParts.push({
    mesh: zRightArm,
    detachAtStage: 1,
    stumpMesh: zArmStump,
    color: '#5E9147',
    detached: false,
  });

  // Chicken left wing (detaches Stage 2)
  const lWing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.72), chickenVoxelMat);
  lWing.position.set(-0.54, -0.32, -0.08);
  lWing.castShadow = true;
  jockeyCluster.add(lWing);
  const wingStump = createCardboardStump(0.13, true, palette);
  wingStump.position.set(-0.46, -0.32, -0.08);
  wingStump.rotation.y = -Math.PI / 2;
  jockeyCluster.add(wingStump);
  detachableParts.push({
    mesh: lWing,
    detachAtStage: 2,
    stumpMesh: wingStump,
    color: '#F2EEDB',
    detached: false,
  });

  // Zombie left leg (detaches Stage 3)
  const zLeftLegGrp = new THREE.Group();
  const zLeftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.44), zombiePantsMat);
  zLeftLeg.position.set(-0.38, -0.02, 0.12);
  zLeftLeg.rotation.x = 0.22;
  zLeftLegGrp.add(zLeftLeg);
  const zLeftBoot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.14), bootMat);
  zLeftBoot.position.set(-0.38, -0.06, 0.36);
  zLeftLegGrp.add(zLeftBoot);
  jockeyCluster.add(zLeftLegGrp);

  const zLegStump = createCardboardStump(0.11, true, palette);
  zLegStump.position.set(-0.28, -0.02, -0.02);
  zLegStump.rotation.y = -Math.PI / 2;
  jockeyCluster.add(zLegStump);
  detachableParts.push({
    mesh: zLeftLegGrp,
    detachAtStage: 3,
    stumpMesh: zLegStump,
    color: '#3B6EA5',
    detached: false,
  });

  bodyGroup.add(jockeyCluster);

  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.04, 0),
    palette,
    8,
    [0.62, 1.00],
    0.28,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.66;
  root.add(createVHarness(-0.28, 0.28, 1.20, ropeAttachY));
  const damageGroup = createDamageOverlay(0.84, 0.64, palette);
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
