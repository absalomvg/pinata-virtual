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

function scaleGeometryUVs(geom: THREE.BufferGeometry, factorX = 0.5, factorY = 0.5): void {
  const uv = geom.attributes.uv as THREE.BufferAttribute | undefined;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * factorX, uv.getY(i) * factorY);
  }
  uv.needsUpdate = true;
}

function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

/* ============================================================================
   1. LUCHADOR — Masked Mexican Lucha Libre Wrestler
============================================================================ */
export function buildLuchadorPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#1E4E8C', '#C82829', '#E5A91A', '#FBF7EE'];
  const blueMat = getCrepeMaterial(['#1E4E8C', '#1D4ED8'], { rows: 14, seed: 1101 });
  const redMat = getCrepeMaterial(['#C82829', '#DC2626'], { rows: 12, seed: 1102 });
  const goldMat = getCrepeMaterial(['#E5A91A', '#FACC15'], { rows: 10, metallic: true, seed: 1103 });
  const skinMat = getCrepeMaterial(['#D89C74'], { rows: 10, seed: 1104 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#FBF7EE', roughness: 0.5 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#1A1110', roughness: 0.35 });

  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  // Muscular Torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.52, 1.05, 18), blueMat);
  torso.position.set(0, -0.32, 0);
  torso.scale.set(1.08, 1, 0.72);
  torso.castShadow = true;
  bodyGroup.add(torso);
  detachableParts.push({ mesh: torso, detachAtStage: 4, color: '#1E4E8C', detached: false });

  // Red Trunks + Gold Championship Belt
  const trunks = new THREE.Mesh(new THREE.CylinderGeometry(0.53, 0.48, 0.44, 18), redMat);
  trunks.position.set(0, -0.84, 0);
  trunks.scale.set(1.08, 1, 0.72);
  trunks.castShadow = true;
  bodyGroup.add(trunks);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.16, 0.78), goldMat);
  belt.position.set(0, -0.66, 0);
  bodyGroup.add(belt);
  const buckle = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), goldMat);
  buckle.position.set(0, -0.66, 0.42);
  buckle.scale.set(1.25, 0.85, 0.45);
  bodyGroup.add(buckle);

  // Flowing Crimson Cape (detaches stage 1)
  const capeShape = new THREE.Shape();
  capeShape.moveTo(-0.56, 0.2);
  capeShape.lineTo(0.56, 0.2);
  capeShape.lineTo(0.95, -1.25);
  capeShape.quadraticCurveTo(0, -1.08, -0.95, -1.25);
  capeShape.closePath();
  const capeGeom = new THREE.ExtrudeGeometry(capeShape, { depth: 0.08, bevelEnabled: false });
  scaleGeometryUVs(capeGeom, 0.5, 0.5);
  const cape = new THREE.Mesh(capeGeom, redMat);
  cape.position.set(0, -0.02, -0.48);
  cape.castShadow = true;
  bodyGroup.add(cape);
  detachableParts.push({ mesh: cape, detachAtStage: 1, color: '#C82829', detached: false });

  // Head + Iconic Lucha Libre Mask
  const headGrp = new THREE.Group();
  headGrp.position.set(0, 0.72, 0.02);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.58, 22, 18), blueMat);
  head.scale.set(0.96, 1.1, 0.9);
  head.castShadow = true;
  headGrp.add(head);

  // Crimson center mask stripe & gold forehead crest
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.18, 0.98), redMat);
  stripe.position.set(0, 0.04, 0.05);
  headGrp.add(stripe);

  const crest = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 4), goldMat);
  crest.position.set(0, 0.34, 0.49);
  crest.rotation.x = 0.25;
  crest.scale.set(1, 1, 0.4);
  headGrp.add(crest);

  // Winged gold eye trims + almond white eyes + pupils
  for (const sx of [-1, 1]) {
    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.042, 8, 16), goldMat);
    trim.position.set(sx * 0.22, 0.08, 0.45);
    trim.scale.set(1.18, 0.78, 0.6);
    trim.rotation.z = sx * -0.18;
    headGrp.add(trim);

    const eye = new THREE.Mesh(new THREE.CircleGeometry(0.13, 14), skinMat);
    eye.position.set(sx * 0.22, 0.08, 0.48);
    eye.scale.set(1.15, 0.74, 1);
    eye.rotation.z = sx * -0.18;
    headGrp.add(eye);

    const sclera = new THREE.Mesh(new THREE.CircleGeometry(0.085, 12), whiteMat);
    sclera.position.set(sx * 0.22, 0.08, 0.49);
    headGrp.add(sclera);

    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.042, 10), darkMat);
    pupil.position.set(sx * 0.22, 0.08, 0.5);
    headGrp.add(pupil);
  }

  // Chin/mouth opening
  const mouthTrim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.035, 8, 16), redMat);
  mouthTrim.position.set(0, -0.24, 0.46);
  mouthTrim.scale.set(1.3, 0.7, 0.5);
  headGrp.add(mouthTrim);

  const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.13, 14), skinMat);
  mouth.position.set(0, -0.24, 0.48);
  mouth.scale.set(1.3, 0.7, 1);
  headGrp.add(mouth);

  const grin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.02), whiteMat);
  grin.position.set(0, -0.24, 0.5);
  headGrp.add(grin);

  bodyGroup.add(headGrp);
  detachableParts.push({ mesh: headGrp, detachAtStage: 4, color: '#1E4E8C', detached: false });

  // Muscular Arms (Left detaches stage 2, Right stage 3)
  [-1, 1].forEach((sx, idx) => {
    const armGrp = new THREE.Group();
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), skinMat);
    shoulder.position.set(sx * 0.84, 0.02, 0);
    armGrp.add(shoulder);

    const bicep = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.44, 8, 12), skinMat);
    bicep.position.set(sx * 1.05, 0.22, 0.06);
    bicep.rotation.z = sx * -0.95;
    bicep.castShadow = true;
    armGrp.add(bicep);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.16, 12), goldMat);
    band.position.set(sx * 1.24, 0.42, 0.08);
    band.rotation.z = sx * 0.25;
    armGrp.add(band);

    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), redMat);
    fist.position.set(sx * 1.28, 0.58, 0.1);
    armGrp.add(fist);

    bodyGroup.add(armGrp);

    const stump = createCardboardStump(0.26, true, palette);
    stump.position.set(sx * 0.72, 0.02, 0.05);
    stump.rotation.y = sx * Math.PI * 0.45;
    bodyGroup.add(stump);

    detachableParts.push({
      mesh: armGrp,
      detachAtStage: idx === 0 ? 2 : 3,
      stumpMesh: stump,
      color: '#D89C74',
      detached: false,
    });
  });

  // Boots / lower streamers
  [-0.3, 0.3].forEach((bx) => {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.32, 8, 12), skinMat);
    leg.position.set(bx, -1.16, 0);
    bodyGroup.add(leg);
    const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.28, 12), redMat);
    boot.position.set(bx, -1.36, 0.05);
    bodyGroup.add(boot);
  });

  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.48, 0),
    palette,
    8,
    [0.75, 1.15],
    0.48,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.68;
  root.add(createVHarness(-0.34, 0.34, 1.18, ropeAttachY));
  const damageGroup = createDamageOverlay(0.95, 0.54, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.5,
    ropeAttachY,
  );
}

/* ============================================================================
   2. DRAGÓN — Emerald & Gold Fiesta Dragon
============================================================================ */
export function buildDragonPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#1E7A4C', '#C82829', '#E5A91A', '#F08A1A'];
  const greenMat = getCrepeMaterial(['#1E7A4C', '#2A7B4F'], { rows: 16, seed: 1201 });
  const bellyMat = getCrepeMaterial(['#E5A91A', '#FACC15'], { rows: 12, seed: 1202 });
  const wingMat = getCrepeMaterial(['#C82829', '#F08A1A'], { rows: 12, seed: 1203 });
  const hornMat = getCrepeMaterial(['#E5A91A'], { rows: 8, metallic: true, seed: 1204 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#140c10', roughness: 0.25 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#FBF7EE', roughness: 0.4 });
  const amberEyeMat = new THREE.MeshStandardMaterial({
    color: '#FACC15',
    emissive: '#F08A1A',
    emissiveIntensity: 0.28,
    roughness: 0.25,
  });

  const detachableParts: DetachablePart[] = [];
  const streamers: StreamerRibbon[] = [];

  // Body / Belly
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.58, 0.72, 12, 20), greenMat);
  torso.position.set(0, -0.35, 0);
  torso.scale.set(1.04, 1, 0.9);
  torso.castShadow = true;
  bodyGroup.add(torso);
  detachableParts.push({ mesh: torso, detachAtStage: 4, color: '#1E7A4C', detached: false });

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.49, 16, 14), bellyMat);
  belly.position.set(0, -0.4, 0.28);
  belly.scale.set(0.86, 1.15, 0.55);
  bodyGroup.add(belly);

  // Ridged golden belly stripes
  for (let i = 0; i < 4; i++) {
    const ridge = new THREE.Mesh(new THREE.TorusGeometry(0.32 - i * 0.02, 0.032, 6, 16, Math.PI), hornMat);
    ridge.position.set(0, -0.15 - i * 0.2, 0.34);
    ridge.rotation.x = Math.PI;
    ridge.scale.set(1.1, 0.45, 0.8);
    bodyGroup.add(ridge);
  }

  // Head + Snout
  const headGrp = new THREE.Group();
  headGrp.position.set(0, 0.62, 0.08);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.56, 20, 16), greenMat);
  skull.scale.set(1.05, 0.94, 0.95);
  skull.castShadow = true;
  headGrp.add(skull);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.38, 0.56), greenMat);
  snout.position.set(0, -0.12, 0.44);
  headGrp.add(snout);

  // Nostrils + Fangs
  for (const sx of [-0.18, 0.18]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), darkMat);
    nostril.position.set(sx, 0.02, 0.72);
    headGrp.add(nostril);

    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 8), whiteMat);
    fang.position.set(sx * 1.15, -0.34, 0.62);
    fang.rotation.x = Math.PI;
    headGrp.add(fang);

    // Eyes + brows
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), amberEyeMat);
    eye.position.set(sx * 1.45, 0.18, 0.42);
    headGrp.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), darkMat);
    pupil.position.set(sx * 1.48, 0.18, 0.52);
    pupil.scale.set(0.55, 1.1, 0.6);
    headGrp.add(pupil);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.16), hornMat);
    brow.position.set(sx * 1.45, 0.34, 0.4);
    brow.rotation.z = sx * 0.32;
    headGrp.add(brow);
  }

  // Crimson dorsal spikes on top
  for (let i = 0; i < 3; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 6), wingMat);
    spike.position.set(0, 0.55 - i * 0.14, 0.08 - i * 0.25);
    spike.rotation.x = -0.35 - i * 0.3;
    headGrp.add(spike);
  }
  bodyGroup.add(headGrp);
  detachableParts.push({ mesh: headGrp, detachAtStage: 4, color: '#1E7A4C', detached: false });

  // Twin curved Golden Horns (detach stage 1)
  const hornsGrp = new THREE.Group();
  for (const sx of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.58, 10), hornMat);
    horn.position.set(sx * 0.38, 1.18, -0.02);
    horn.rotation.z = sx * -0.42;
    horn.rotation.x = -0.25;
    horn.castShadow = true;
    hornsGrp.add(horn);
  }
  bodyGroup.add(hornsGrp);
  detachableParts.push({ mesh: hornsGrp, detachAtStage: 1, color: '#E5A91A', detached: false });

  // Bat Wings (Left stage 2, Right stage 3)
  [-1, 1].forEach((sx, idx) => {
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0.1);
    wingShape.lineTo(sx * 0.96, 0.65);
    wingShape.lineTo(sx * 0.85, 0.1);
    wingShape.quadraticCurveTo(sx * 0.62, 0.15, sx * 0.56, -0.28);
    wingShape.quadraticCurveTo(sx * 0.34, -0.1, sx * 0.24, -0.45);
    wingShape.lineTo(0, -0.35);
    wingShape.closePath();

    const wingGeom = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.1,
      bevelEnabled: true,
      bevelSize: 0.02,
      bevelThickness: 0.02,
    });
    scaleGeometryUVs(wingGeom, 0.5, 0.5);
    const wing = new THREE.Mesh(wingGeom, wingMat);
    wing.position.set(sx * 0.44, -0.04, -0.26);
    wing.rotation.y = sx * -0.25;
    wing.castShadow = true;
    bodyGroup.add(wing);

    const stump = createCardboardStump(0.28, true, palette);
    stump.position.set(sx * 0.52, -0.05, -0.08);
    stump.rotation.y = sx * Math.PI * 0.5;
    bodyGroup.add(stump);

    detachableParts.push({
      mesh: wing,
      detachAtStage: idx === 0 ? 2 : 3,
      stumpMesh: stump,
      color: '#C82829',
      detached: false,
    });
  });

  // Clawed feet
  for (const sx of [-0.36, 0.36]) {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.42), greenMat);
    foot.position.set(sx, -1.12, 0.1);
    bodyGroup.add(foot);
    for (const cx of [-0.09, 0, 0.09]) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 6), hornMat);
      claw.position.set(sx + cx, -1.18, 0.34);
      claw.rotation.x = Math.PI / 2;
      bodyGroup.add(claw);
    }
  }

  // Fiery flame streamers
  const flames = createStreamerCluster(
    new THREE.Vector3(0, -1.24, 0),
    ['#C82829', '#F08A1A', '#E5A91A', '#FACC15'],
    8,
    [0.85, 1.3],
    0.45,
  );
  bodyGroup.add(flames.group);
  streamers.push(...flames.ribbons);

  const ropeAttachY = 1.64;
  root.add(createVHarness(-0.34, 0.34, 1.05, ropeAttachY));
  const damageGroup = createDamageOverlay(0.88, 0.56, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    [],
    palette,
    1.52,
    ropeAttachY,
  );
}

/* ============================================================================
   3. GRINCH — Mischievous Holiday Grinch Piñata
============================================================================ */
export function buildGrinchPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#6AB023', '#C82829', '#FBF7EE', '#261A16'];
  const limeMat = getCrepeMaterial(['#6AB023', '#84CC16'], { rows: 16, seed: 1301 });
  const darkGreenMat = getCrepeMaterial(['#3F6212'], { rows: 10, seed: 1302 });
  const redMat = getCrepeMaterial(['#C82829', '#DC2626'], { rows: 14, seed: 1303 });
  const whiteMat = getCrepeMaterial(['#FBF7EE', '#F4ECE1'], { rows: 12, seed: 1304 });
  const beltMat = new THREE.MeshStandardMaterial({ color: '#1F1816', roughness: 0.5 });
  const yellowEyeMat = new THREE.MeshStandardMaterial({ color: '#FACC15', roughness: 0.25 });
  const goldMat = getCrepeMaterial(['#E5A91A'], { rows: 8, metallic: true, seed: 1305 });

  const detachableParts: DetachablePart[] = [];
  const streamers: StreamerRibbon[] = [];

  // Santa Coat Torso
  const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.72, 1.05, 18), redMat);
  coat.position.set(0, -0.58, 0);
  coat.castShadow = true;
  bodyGroup.add(coat);
  detachableParts.push({ mesh: coat, detachAtStage: 4, color: '#C82829', detached: false });

  // White fur coat trim (bottom + center)
  const trimBottom = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.11, 10, 22), whiteMat);
  trimBottom.rotation.x = Math.PI / 2;
  trimBottom.position.set(0, -1.06, 0);
  bodyGroup.add(trimBottom);

  const trimCenter = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.96, 0.18), whiteMat);
  trimCenter.position.set(0, -0.56, 0.56);
  bodyGroup.add(trimCenter);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.65, 0.18, 20), beltMat);
  belt.position.set(0, -0.76, 0);
  bodyGroup.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.12), goldMat);
  buckle.position.set(0, -0.76, 0.64);
  bodyGroup.add(buckle);

  // Pear-shaped Grinch Head
  const headGrp = new THREE.Group();
  headGrp.position.set(0, 0.44, 0.04);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.62, 22, 18), limeMat);
  jaw.scale.set(1.06, 0.88, 0.88);
  jaw.position.set(0, -0.06, 0);
  jaw.castShadow = true;
  headGrp.add(jaw);

  const forehead = new THREE.Mesh(new THREE.SphereGeometry(0.46, 18, 16), limeMat);
  forehead.position.set(0, 0.42, -0.02);
  forehead.scale.set(0.95, 1.05, 0.92);
  headGrp.add(forehead);

  // Mischievous narrowed yellow eyes + thick angled V-brows
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), yellowEyeMat);
    eye.position.set(sx * 0.22, 0.18, 0.44);
    eye.scale.set(1.15, 0.72, 0.65);
    eye.rotation.z = sx * -0.22;
    headGrp.add(eye);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), beltMat);
    pupil.position.set(sx * 0.22, 0.18, 0.52);
    headGrp.add(pupil);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.085, 0.12), darkGreenMat);
    brow.position.set(sx * 0.24, 0.34, 0.45);
    brow.rotation.z = sx * -0.45;
    headGrp.add(brow);
  }

  // Little nose + wide crooked smirk
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), darkGreenMat);
  nose.position.set(0, 0.02, 0.56);
  headGrp.add(nose);

  const smirk = new THREE.Mesh(
    new THREE.TorusGeometry(0.34, 0.04, 8, 22, Math.PI * 0.85),
    beltMat,
  );
  smirk.position.set(0, -0.08, 0.5);
  smirk.rotation.z = Math.PI + 0.28;
  smirk.scale.set(1.08, 0.55, 0.6);
  headGrp.add(smirk);

  // Side cheek fluff tufts
  for (const sx of [-1, 1]) {
    const fluff = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.32, 7), limeMat);
    fluff.position.set(sx * 0.62, -0.1, 0.08);
    fluff.rotation.z = sx * -1.45;
    headGrp.add(fluff);
  }

  bodyGroup.add(headGrp);
  detachableParts.push({ mesh: headGrp, detachAtStage: 4, color: '#6AB023', detached: false });

  // Top Hair Tuft (detaches stage 1)
  const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.38, 7), limeMat);
  tuft.position.set(-0.26, 1.32, 0.05);
  tuft.rotation.z = 0.5;
  bodyGroup.add(tuft);
  detachableParts.push({ mesh: tuft, detachAtStage: 1, color: '#6AB023', detached: false });

  // Tilted Santa Hat (detaches stage 2)
  const hatGrp = new THREE.Group();
  hatGrp.position.set(0.14, 1.1, 0);
  hatGrp.rotation.z = -0.3;
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.11, 10, 20), whiteMat);
  cuff.rotation.x = Math.PI / 2;
  hatGrp.add(cuff);
  const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.85, 16), redMat);
  hatCone.position.set(0.08, 0.44, 0);
  hatCone.rotation.z = -0.2;
  hatCone.castShadow = true;
  hatGrp.add(hatCone);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), whiteMat);
  pom.position.set(0.26, 0.85, 0);
  hatGrp.add(pom);
  bodyGroup.add(hatGrp);
  detachableParts.push({ mesh: hatGrp, detachAtStage: 2, color: '#C82829', detached: false });

  // Arms (detach stage 3)
  const armsGrp = new THREE.Group();
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.5, 8, 12), redMat);
    arm.position.set(sx * 0.74, -0.44, 0.08);
    arm.rotation.z = sx * -0.6;
    armsGrp.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), limeMat);
    hand.position.set(sx * 0.94, -0.68, 0.14);
    armsGrp.add(hand);
  }
  bodyGroup.add(armsGrp);
  detachableParts.push({ mesh: armsGrp, detachAtStage: 3, color: '#C82829', detached: false });

  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.16, 0),
    ['#6AB023', '#C82829', '#FBF7EE', '#84CC16'],
    8,
    [0.78, 1.18],
    0.52,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.72;
  root.add(createVHarness(-0.28, 0.28, 0.96, ropeAttachY));
  const damageGroup = createDamageOverlay(0.88, 0.62, palette);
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

/* ============================================================================
   4. SPIDER-MAN — Webbed Crimson & Blue Hero
============================================================================ */
export function buildSpidermanPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#D62828', '#1D4ED8', '#FBF7EE', '#18181B'];
  const blueMat = getCrepeMaterial(['#1D4ED8', '#1E40AF'], { rows: 14, seed: 1401 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#FBF7EE', roughness: 0.3 });
  const blackMat = new THREE.MeshStandardMaterial({ color: '#111114', roughness: 0.45 });

  // Webbed head texture over crepe normal map
  const webHeadMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const cx = size / 2;
      const cy = size / 2;
      ctx.strokeStyle = '#141418';
      ctx.lineWidth = 6;
      // Radial web lines
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * size * 0.75, cy + Math.sin(a) * size * 0.75);
        ctx.stroke();
      }
      // Concentric web rings
      for (let r = 42; r < size * 0.7; r += 56) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    },
    '#D62828',
    1402,
    { rows: 14 },
  );

  // Chest suit with spider emblem
  const suitMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const cx = size / 2;
      const cy = size / 2;
      // Side blue panels
      ctx.fillStyle = '#1D4ED8';
      ctx.fillRect(0, 0, size * 0.24, size);
      ctx.fillRect(size * 0.76, 0, size * 0.24, size);
      // Light web grid on center red strip
      ctx.strokeStyle = '#141418';
      ctx.lineWidth = 4;
      for (let y = 24; y < size; y += 54) {
        ctx.beginPath();
        ctx.moveTo(size * 0.24, y);
        ctx.lineTo(size * 0.76, y);
        ctx.stroke();
      }
      // Black spider emblem
      ctx.fillStyle = '#111114';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 12, 22, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy - 28, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111114';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      for (const sx of [-1, 1]) {
        for (const row of [-1, 0, 1, 2]) {
          ctx.beginPath();
          ctx.moveTo(cx + sx * 12, cy - 10 + row * 12);
          ctx.lineTo(cx + sx * 56, cy - 32 + row * 28);
          ctx.lineTo(cx + sx * 76, cy + (row < 1 ? -60 : 52));
          ctx.stroke();
        }
      }
    },
    '#D62828',
    1403,
    { rows: 14 },
  );

  const detachableParts: DetachablePart[] = [];
  const streamers: StreamerRibbon[] = [];

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.96, 0.6), suitMat);
  torso.position.set(0, -0.26, 0);
  torso.castShadow = true;
  bodyGroup.add(torso);
  detachableParts.push({ mesh: torso, detachAtStage: 4, color: '#D62828', detached: false });

  // Head with iconic angled white lenses
  const headGrp = new THREE.Group();
  headGrp.position.set(0, 0.72, 0.02);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.56, 24, 20), webHeadMat);
  head.scale.set(0.92, 1.12, 0.9);
  head.rotation.y = -Math.PI / 2;
  head.castShadow = true;
  headGrp.add(head);

  for (const sx of [-1, 1]) {
    const lensShape = new THREE.Shape();
    lensShape.moveTo(sx * 0.06, -0.02);
    lensShape.quadraticCurveTo(sx * 0.14, 0.24, sx * 0.36, 0.24);
    lensShape.quadraticCurveTo(sx * 0.34, -0.1, sx * 0.06, -0.02);

    const frameGeom = new THREE.ExtrudeGeometry(lensShape, { depth: 0.06, bevelEnabled: false });
    const frame = new THREE.Mesh(frameGeom, blackMat);
    frame.position.set(sx * 0.02, -0.04, 0.45);
    frame.scale.set(1.08, 1.15, 1);
    frame.rotation.y = sx * 0.22;
    headGrp.add(frame);

    const lens = new THREE.Mesh(frameGeom, whiteMat);
    lens.position.set(sx * 0.03, -0.04, 0.475);
    lens.scale.set(0.84, 0.88, 1);
    lens.rotation.y = sx * 0.22;
    headGrp.add(lens);
  }
  bodyGroup.add(headGrp);
  detachableParts.push({ mesh: headGrp, detachAtStage: 4, color: '#D62828', detached: false });

  // Arms (stage 1 left, stage 2 right)
  [-1, 1].forEach((sx, idx) => {
    const armGrp = new THREE.Group();
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.42, 8, 12), blueMat);
    upper.position.set(sx * 0.72, 0.05, 0.08);
    upper.rotation.z = sx * -0.95;
    armGrp.add(upper);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 12), webHeadMat);
    glove.position.set(sx * 1.0, 0.22, 0.22);
    armGrp.add(glove);

    if (idx === 1) {
      // Shooting web strand
      const web = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.04, 0.72, 6),
        whiteMat,
      );
      web.position.set(sx * 1.24, 0.36, 0.42);
      web.rotation.set(0.5, 0, -1.05);
      armGrp.add(web);
    }

    bodyGroup.add(armGrp);
    const stump = createCardboardStump(0.24, true, palette);
    stump.position.set(sx * 0.48, -0.04, 0.06);
    stump.rotation.y = sx * Math.PI * 0.5;
    bodyGroup.add(stump);

    detachableParts.push({
      mesh: armGrp,
      detachAtStage: idx === 0 ? 1 : 2,
      stumpMesh: stump,
      color: '#1D4ED8',
      detached: false,
    });
  });

  // Legs (detach stage 3)
  const legsGrp = new THREE.Group();
  for (const sx of [-0.26, 0.26]) {
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.34, 8, 12), blueMat);
    thigh.position.set(sx, -0.96, 0);
    legsGrp.add(thigh);
    const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 0.28, 12), webHeadMat);
    boot.position.set(sx, -1.24, 0.04);
    legsGrp.add(boot);
  }
  bodyGroup.add(legsGrp);
  detachableParts.push({ mesh: legsGrp, detachAtStage: 3, color: '#1D4ED8', detached: false });

  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.36, 0),
    palette,
    8,
    [0.75, 1.15],
    0.45,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.66;
  root.add(createVHarness(-0.32, 0.32, 1.18, ropeAttachY));
  const damageGroup = createDamageOverlay(0.88, 0.52, palette);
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

/* ============================================================================
   5. BLUEY — Playful Sky-Blue Heeler Pup Piñata
============================================================================ */
export function buildBlueyPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#59A5E8', '#2C5FA8', '#F2C58A', '#1E325C'];
  const skyMat = getCrepeMaterial(['#59A5E8', '#68B0F0'], { rows: 16, seed: 1501 });
  const cobaltMat = getCrepeMaterial(['#2C5FA8', '#255294'], { rows: 14, seed: 1502 });
  const navyMat = getCrepeMaterial(['#1E325C'], { rows: 10, seed: 1503 });
  const tanMat = getCrepeMaterial(['#F2C58A', '#EBB978'], { rows: 12, seed: 1504 });
  const bellyMat = getCrepeMaterial(['#9ACBF5'], { rows: 12, seed: 1505 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.35 });
  const blackMat = new THREE.MeshStandardMaterial({ color: '#111622', roughness: 0.25 });

  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  // Signature boxy rounded-rectangle body
  const bodyShape = makeRoundedRectShape(1.42, 1.88, 0.38);
  const depth = 0.72;
  const bodyGeom = new THREE.ExtrudeGeometry(bodyShape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 3,
  });
  bodyGeom.translate(0, 0, -depth / 2);
  scaleGeometryUVs(bodyGeom, 0.48, 0.48);

  const bodyMesh = new THREE.Mesh(bodyGeom, skyMat);
  bodyMesh.castShadow = true;
  bodyGroup.add(bodyMesh);
  detachableParts.push({ mesh: bodyMesh, detachAtStage: 4, color: '#59A5E8', detached: false });

  const fringes = createPerimeterFringes(bodyShape, '#59A5E8', depth + 0.06, 54);
  bodyGroup.add(fringes.mesh);
  fringePools.push(fringes.pool);

  // Light sky belly oval
  const belly = new THREE.Mesh(new THREE.CircleGeometry(0.42, 22), bellyMat);
  belly.position.set(0, -0.45, depth / 2 + 0.085);
  belly.scale.set(0.95, 1.08, 1);
  bodyGroup.add(belly);

  // Dark cobalt eye patches + big expressive eyes + tan brows
  for (const sx of [-1, 1]) {
    const patch = new THREE.Mesh(new THREE.CircleGeometry(0.32, 18), cobaltMat);
    patch.position.set(sx * 0.36, 0.48, depth / 2 + 0.082);
    patch.scale.set(1.02, 1.28, 1);
    bodyGroup.add(patch);

    const eye = new THREE.Mesh(new THREE.CircleGeometry(0.18, 16), whiteMat);
    eye.position.set(sx * 0.25, 0.44, depth / 2 + 0.095);
    eye.scale.set(0.95, 1.18, 1);
    bodyGroup.add(eye);

    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.085, 12), blackMat);
    pupil.position.set(sx * 0.23, 0.44, depth / 2 + 0.105);
    bodyGroup.add(pupil);

    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.18, 6, 10), tanMat);
    brow.position.set(sx * 0.3, 0.78, depth / 2 + 0.098);
    brow.rotation.z = sx * -1.25;
    bodyGroup.add(brow);
  }

  // Rounded Tan Muzzle + Navy Nose + Smile
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14), tanMat);
  muzzle.position.set(0, 0.12, depth / 2 + 0.14);
  muzzle.scale.set(1.42, 0.76, 0.65);
  bodyGroup.add(muzzle);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), navyMat);
  nose.position.set(0, 0.22, depth / 2 + 0.36);
  nose.scale.set(1.25, 0.85, 0.8);
  bodyGroup.add(nose);

  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.028, 8, 16, Math.PI),
    navyMat,
  );
  smile.position.set(0, 0.08, depth / 2 + 0.35);
  smile.rotation.z = Math.PI;
  bodyGroup.add(smile);

  // Tall Pointed Ears (Left stage 1, Right stage 2)
  [-1, 1].forEach((sx, idx) => {
    const earGrp = new THREE.Group();
    earGrp.position.set(sx * 0.44, 1.02, 0);
    earGrp.rotation.z = sx * -0.14;

    const earOuter = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.72, 4), cobaltMat);
    earOuter.position.y = 0.28;
    earOuter.rotation.y = Math.PI / 4;
    earOuter.scale.set(1.15, 1, 0.55);
    earOuter.castShadow = true;
    earGrp.add(earOuter);

    const earInner = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.48, 4), tanMat);
    earInner.position.set(0, 0.22, 0.11);
    earInner.rotation.y = Math.PI / 4;
    earInner.scale.set(1.05, 1, 0.35);
    earGrp.add(earInner);

    bodyGroup.add(earGrp);

    const stump = createCardboardStump(0.24, true, palette);
    stump.position.set(sx * 0.44, 0.96, depth / 2 + 0.05);
    bodyGroup.add(stump);

    detachableParts.push({
      mesh: earGrp,
      detachAtStage: idx === 0 ? 1 : 2,
      stumpMesh: stump,
      color: '#2C5FA8',
      detached: false,
    });
  });

  // Wagging Tail (stage 2)
  const tailGrp = new THREE.Group();
  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.54, 8, 12), cobaltMat);
  tail.position.set(0.86, -0.52, -0.12);
  tail.rotation.z = -0.85;
  tailGrp.add(tail);
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), whiteMat);
  tailTip.position.set(1.08, -0.32, -0.12);
  tailGrp.add(tailTip);
  bodyGroup.add(tailGrp);
  detachableParts.push({ mesh: tailGrp, detachAtStage: 2, color: '#59A5E8', detached: false });

  // Stubby legs + tan paws (stage 3)
  const legsGrp = new THREE.Group();
  for (const sx of [-0.38, 0.38]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.42, 12), skyMat);
    leg.position.set(sx, -1.12, 0);
    legsGrp.add(leg);
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), tanMat);
    paw.position.set(sx, -1.32, 0.08);
    paw.scale.set(1.05, 0.65, 1.25);
    legsGrp.add(paw);
  }
  bodyGroup.add(legsGrp);
  detachableParts.push({ mesh: legsGrp, detachAtStage: 3, color: '#F2C58A', detached: false });

  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.04, 0),
    palette,
    8,
    [0.72, 1.15],
    0.52,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.66;
  root.add(createVHarness(-0.36, 0.36, 0.94, ropeAttachY));
  const damageGroup = createDamageOverlay(0.86, depth / 2 + 0.08, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.5,
    ropeAttachY,
  );
}

/* ============================================================================
   6. EL DIABLITO — Classic Mexican Lotería / Pastorela Devil
============================================================================ */
export function buildDiablitoPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#C82829', '#E5A91A', '#261A16', '#F08A1A'];
  const redMat = getCrepeMaterial(['#C82829', '#B91C1C'], { rows: 16, seed: 1601 });
  const goldMat = getCrepeMaterial(['#E5A91A', '#FACC15'], { rows: 10, metallic: true, seed: 1602 });
  const blackMat = getCrepeMaterial(['#261A16', '#332420'], { rows: 12, seed: 1603 });
  const ivoryMat = getCrepeMaterial(['#FBF7EE', '#EFE4CC'], { rows: 8, seed: 1604 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#140c0a', roughness: 0.25 });

  const detachableParts: DetachablePart[] = [];
  const streamers: StreamerRibbon[] = [];

  // Torso & Black Cape Collar
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 1.0, 16), redMat);
  torso.position.set(0, -0.35, 0);
  torso.castShadow = true;
  bodyGroup.add(torso);
  detachableParts.push({ mesh: torso, detachAtStage: 4, color: '#C82829', detached: false });

  const capeShape = new THREE.Shape();
  capeShape.moveTo(-0.5, 0.15);
  capeShape.lineTo(0.5, 0.15);
  capeShape.lineTo(0.82, -1.05);
  capeShape.lineTo(0.32, -0.82);
  capeShape.lineTo(0, -1.1);
  capeShape.lineTo(-0.32, -0.82);
  capeShape.lineTo(-0.82, -1.05);
  capeShape.closePath();
  const cape = new THREE.Mesh(
    new THREE.ExtrudeGeometry(capeShape, { depth: 0.08, bevelEnabled: false }),
    blackMat,
  );
  cape.position.set(0, 0.08, -0.44);
  cape.castShadow = true;
  bodyGroup.add(cape);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.09, 8, 18), goldMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.12, 0);
  bodyGroup.add(collar);

  // Expressive Head
  const headGrp = new THREE.Group();
  headGrp.position.set(0, 0.68, 0.04);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.56, 22, 18), redMat);
  head.scale.set(0.98, 1.05, 0.92);
  head.castShadow = true;
  headGrp.add(head);

  // Pointed ears
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.36, 6), redMat);
    ear.position.set(sx * 0.58, 0.08, 0);
    ear.rotation.z = sx * -1.18;
    headGrp.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), goldMat);
    eye.position.set(sx * 0.2, 0.14, 0.45);
    headGrp.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), darkMat);
    pupil.position.set(sx * 0.2, 0.14, 0.54);
    headGrp.add(pupil);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.075, 0.1), blackMat);
    brow.position.set(sx * 0.22, 0.29, 0.46);
    brow.rotation.z = sx * -0.42;
    headGrp.add(brow);
  }

  // Cheeky grin & goatee
  const grin = new THREE.Mesh(
    new THREE.TorusGeometry(0.22, 0.036, 8, 18, Math.PI),
    ivoryMat,
  );
  grin.position.set(0, -0.1, 0.48);
  grin.rotation.z = Math.PI;
  headGrp.add(grin);

  const goatee = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 6), blackMat);
  goatee.position.set(0, -0.34, 0.48);
  goatee.rotation.x = Math.PI + 0.15;
  headGrp.add(goatee);

  bodyGroup.add(headGrp);
  detachableParts.push({ mesh: headGrp, detachAtStage: 4, color: '#C82829', detached: false });

  // Twin Horns (detach stage 1)
  const hornsGrp = new THREE.Group();
  for (const sx of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.48, 10), ivoryMat);
    horn.position.set(sx * 0.34, 1.24, 0.04);
    horn.rotation.z = sx * -0.38;
    horn.castShadow = true;
    hornsGrp.add(horn);
  }
  bodyGroup.add(hornsGrp);
  detachableParts.push({ mesh: hornsGrp, detachAtStage: 1, color: '#FBF7EE', detached: false });

  // Pointed Devil Tail (detach stage 2)
  const tailGrp = new THREE.Group();
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.42, -0.78, -0.18),
    new THREE.Vector3(0.95, -0.68, -0.12),
    new THREE.Vector3(1.12, -0.15, 0),
  ]);
  const tailTube = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 14, 0.065, 8, false), redMat);
  tailGrp.add(tailTube);
  const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 4), redMat);
  tailTip.position.set(1.14, -0.05, 0);
  tailTip.rotation.z = -0.35;
  tailGrp.add(tailTip);
  bodyGroup.add(tailGrp);
  detachableParts.push({ mesh: tailGrp, detachAtStage: 2, color: '#C82829', detached: false });

  // Golden Mini-Trident in right hand (detach stage 3)
  const tridentGrp = new THREE.Group();
  tridentGrp.position.set(-0.84, 0.1, 0.25);
  tridentGrp.rotation.z = 0.25;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 1.55, 8), goldMat);
  tridentGrp.add(shaft);
  const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.08), goldMat);
  crossbar.position.y = 0.62;
  tridentGrp.add(crossbar);
  for (const tx of [-0.2, 0, 0.2]) {
    const prong = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.34, 6), goldMat);
    prong.position.set(tx, 0.82, 0);
    tridentGrp.add(prong);
  }
  bodyGroup.add(tridentGrp);
  detachableParts.push({ mesh: tridentGrp, detachAtStage: 3, color: '#E5A91A', detached: false });

  // Flame streamers
  const flames = createStreamerCluster(
    new THREE.Vector3(0, -0.96, 0),
    ['#C82829', '#F08A1A', '#E5A91A', '#261A16'],
    8,
    [0.85, 1.25],
    0.45,
  );
  bodyGroup.add(flames.group);
  streamers.push(...flames.ribbons);

  const ropeAttachY = 1.66;
  root.add(createVHarness(-0.28, 0.28, 1.1, ropeAttachY));
  const damageGroup = createDamageOverlay(0.84, 0.56, palette);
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

/* ============================================================================
   7. AÑO 2027 — Extruded Festive Number Piñata
============================================================================ */
function makeDigit2Shape(w = 0.62, h = 1.08, t = 0.17): THREE.Shape {
  const hw = w / 2;
  const hh = h / 2;
  const s = new THREE.Shape();
  // Clean bold blocky "2" outline (counter-clockwise)
  s.moveTo(-hw, -hh);
  s.lineTo(hw, -hh);
  s.lineTo(hw, -hh + t);
  s.lineTo(-hw + t * 0.9, -hh + t);
  s.lineTo(hw, hh * 0.12);
  s.lineTo(hw, hh);
  s.lineTo(-hw, hh);
  s.lineTo(-hw, hh - t);
  s.lineTo(hw - t, hh - t);
  s.lineTo(hw - t, hh * 0.22);
  s.lineTo(-hw, -hh + t * 0.95);
  s.closePath();
  return s;
}

function makeDigit0Shape(w = 0.62, h = 1.08, t = 0.17): THREE.Shape {
  const hw = w / 2;
  const hh = h / 2;
  const s = makeRoundedRectShape(w, h, 0.16);
  const hole = new THREE.Path();
  const iw = hw - t;
  const ih = hh - t;
  const ir = 0.08;
  hole.moveTo(-iw + ir, -ih);
  hole.lineTo(iw - ir, -ih);
  hole.quadraticCurveTo(iw, -ih, iw, -ih + ir);
  hole.lineTo(iw, ih - ir);
  hole.quadraticCurveTo(iw, ih, iw - ir, ih);
  hole.lineTo(-iw + ir, ih);
  hole.quadraticCurveTo(-iw, ih, -iw, ih - ir);
  hole.lineTo(-iw, -ih + ir);
  hole.quadraticCurveTo(-iw, -ih, -iw + ir, -ih);
  s.holes.push(hole);
  return s;
}

function makeDigit7Shape(w = 0.62, h = 1.08, t = 0.17): THREE.Shape {
  const hw = w / 2;
  const hh = h / 2;
  const s = new THREE.Shape();
  s.moveTo(-hw, hh);
  s.lineTo(hw, hh);
  s.lineTo(hw, hh - t);
  s.lineTo(0.06, -hh);
  s.lineTo(-0.14, -hh);
  s.lineTo(hw - t * 1.15, hh - t);
  s.lineTo(-hw, hh - t);
  s.closePath();
  return s;
}

export function buildYear2027Pinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#FACC15', '#E5A91A', '#18181B', '#FBF7EE'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  // Sparkling metallic-gold glitter foil front face
  const goldFrontMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      const grad = ctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0.0, '#FDE047');
      grad.addColorStop(0.32, '#EAB308');
      grad.addColorStop(0.62, '#FACC15');
      grad.addColorStop(1.0, '#CA8A04');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);

      // Sparkling gold glitter specks
      let s = 1711;
      const rand = () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
      };
      for (let i = 0; i < 650; i++) {
        const gx = rand() * size;
        const gy = rand() * size;
        const gr = 1.5 + rand() * 3.8;
        ctx.fillStyle =
          rand() > 0.45
            ? `rgba(255, 251, 210, ${0.35 + rand() * 0.55})`
            : `rgba(146, 86, 6, ${0.28 + rand() * 0.35})`;
        ctx.beginPath();
        ctx.arc(gx, gy, gr, 0, Math.PI * 2);
        ctx.fill();
      }
      // Diagonal metallic sheen ribbon
      ctx.fillStyle = 'rgba(255, 255, 230, 0.22)';
      ctx.beginPath();
      ctx.moveTo(size * 0.10, size * 0.90);
      ctx.lineTo(size * 0.58, 0);
      ctx.lineTo(size * 0.78, 0);
      ctx.lineTo(size * 0.28, size);
      ctx.closePath();
      ctx.fill();
    },
    '#FACC15',
    1711,
    { rows: 14, metallic: true },
  );

  // Deep matte charcoal-black crepe sides & backing bridge
  const blackSideMat = getCrepeMaterial(['#18181B', '#27272A'], { rows: 14, seed: 1712 });

  // Matte-black crepe backing bridge uniting the stacked 2x2 block ("20" over "27")
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.88, 0.34), blackSideMat);
  bridge.position.set(0, 0.01, -0.10);
  bridge.castShadow = true;
  bridge.receiveShadow = true;
  bodyGroup.add(bridge);
  detachableParts.push({ mesh: bridge, detachAtStage: 4, color: '#18181B', detached: false });

  const depth = 0.54;
  const digitSpecs: Array<{
    shape: THREE.Shape;
    x: number;
    y: number;
    detachAt: 1 | 2 | 3 | 4;
  }> = [
    { shape: makeDigit2Shape(0.74, 1.04, 0.22), x: -0.46, y: 0.56, detachAt: 4 },
    { shape: makeDigit0Shape(0.74, 1.04, 0.22), x: 0.46, y: 0.56, detachAt: 2 },
    { shape: makeDigit2Shape(0.74, 1.04, 0.22), x: -0.46, y: -0.54, detachAt: 3 },
    { shape: makeDigit7Shape(0.74, 1.04, 0.22), x: 0.46, y: -0.54, detachAt: 1 },
  ];

  for (const spec of digitSpecs) {
    const grp = new THREE.Group();
    const geom = new THREE.ExtrudeGeometry(spec.shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.024,
      bevelSegments: 2,
    });
    geom.translate(0, 0, -depth / 2);
    scaleGeometryUVs(geom, 0.55, 0.55);

    // ExtrudeGeometry material index 0 = front/back caps (gold foil), index 1 = side walls (black crepe)
    const mesh = new THREE.Mesh(geom, [goldFrontMat, blackSideMat]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    grp.add(mesh);

    const fringes = createPerimeterFringes(spec.shape, '#18181B', depth - 0.02, 26);
    fringes.mesh.position.z = -0.04;
    grp.add(fringes.mesh);
    fringePools.push(fringes.pool);

    grp.position.set(spec.x, spec.y, 0.04);
    bodyGroup.add(grp);

    if (spec.detachAt < 4) {
      const stump = createCardboardStump(0.18, true, palette);
      stump.position.set(spec.x, spec.y, -0.02);
      bodyGroup.add(stump);
      detachableParts.push({
        mesh: grp,
        detachAtStage: spec.detachAt,
        stumpMesh: stump,
        color: '#FACC15',
        detached: false,
      });
    } else {
      detachableParts.push({
        mesh: grp,
        detachAtStage: 4,
        color: '#FACC15',
        detached: false,
      });
    }
  }

  // Hanging black & gold celebratory streamers underneath the 2x2 block
  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.10, 0),
    ['#18181B', '#FACC15', '#E5A91A', '#18181B'],
    9,
    [0.66, 1.12],
    0.58,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.66;
  root.add(createVHarness(-0.46, 0.46, 1.06, ropeAttachY));
  const damageGroup = createDamageOverlay(0.9, depth / 2 + 0.12, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    fringePools,
    palette,
    1.52,
    ropeAttachY,
  );
}

/* ============================================================================
   8. EL AÑO VIEJO — Traditional Mexican New Year's Eve Muñeco
============================================================================ */
export function buildAnoViejoPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#C95232', '#E5A91A', '#1E4E8C', '#FBF7EE'];
  const skinMat = getCrepeMaterial(['#E8BE9E'], { rows: 10, seed: 1801 });
  const beardMat = getCrepeMaterial(['#FBF7EE', '#EFE4CC'], { rows: 14, seed: 1802 });
  const hatMat = getCrepeMaterial(['#2A2422', '#3F3532'], { rows: 12, seed: 1803 });
  const goldMat = getCrepeMaterial(['#E5A91A', '#FACC15'], { rows: 8, metallic: true, seed: 1804 });
  const patchJacketMat = getCrepeMaterial(['#C95232', '#1E4E8C', '#E5A91A'], {
    rows: 16,
    seed: 1805,
  });
  const trouserMat = getCrepeMaterial(['#1E4E8C'], { rows: 12, seed: 1806 });
  const caneMat = new THREE.MeshStandardMaterial({ color: '#7C4D2B', roughness: 0.75 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#1A1110', roughness: 0.35 });
  const rosyMat = new THREE.MeshStandardMaterial({ color: '#D95B5B', roughness: 0.7 });

  const sashMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      ctx.fillStyle = '#C82829';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#E5A91A';
      ctx.fillRect(0, 0, size, 28);
      ctx.fillRect(0, size - 28, size, 28);
      ctx.fillStyle = '#FBF7EE';
      ctx.font = 'bold 124px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('2026', size / 2, size / 2 + 8);
    },
    '#C82829',
    1807,
    { rows: 10 },
  );

  const detachableParts: DetachablePart[] = [];
  const streamers: StreamerRibbon[] = [];

  // Patchwork jacket torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.62, 1.02, 16), patchJacketMat);
  torso.position.set(0, -0.35, 0);
  torso.castShadow = true;
  bodyGroup.add(torso);
  detachableParts.push({ mesh: torso, detachAtStage: 4, color: '#C95232', detached: false });

  // Diagonal "2026" Farewell Sash (detaches stage 2)
  const sash = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.28, 0.14), sashMat);
  sash.position.set(0, -0.28, 0.56);
  sash.rotation.z = -0.58;
  bodyGroup.add(sash);
  detachableParts.push({ mesh: sash, detachAtStage: 2, color: '#C82829', detached: false });

  // Old Man Head with Fluffy White Beard, Spectacles & Rosy Nose
  const headGrp = new THREE.Group();
  headGrp.position.set(0, 0.62, 0.04);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 22, 18), skinMat);
  head.castShadow = true;
  headGrp.add(head);

  // Rosy nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), rosyMat);
  nose.position.set(0, -0.02, 0.5);
  headGrp.add(nose);

  // Wire round gold spectacles + eyes + bushy eyebrows
  for (const sx of [-1, 1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.022, 8, 18), goldMat);
    rim.position.set(sx * 0.2, 0.12, 0.46);
    headGrp.add(rim);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), darkMat);
    eye.position.set(sx * 0.2, 0.12, 0.46);
    headGrp.add(eye);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.12), beardMat);
    brow.position.set(sx * 0.2, 0.28, 0.44);
    brow.rotation.z = sx * -0.14;
    headGrp.add(brow);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.025, 0.025), goldMat);
  bridge.position.set(0, 0.12, 0.48);
  headGrp.add(bridge);

  // Big Fluffy Beard + Mustache
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.85, 14), beardMat);
  beard.position.set(0, -0.45, 0.28);
  beard.rotation.x = Math.PI - 0.15;
  beard.scale.set(1.05, 1, 0.65);
  headGrp.add(beard);

  for (const sx of [-1, 1]) {
    const stache = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.22, 6, 10), beardMat);
    stache.position.set(sx * 0.18, -0.12, 0.46);
    stache.rotation.z = sx * 1.15;
    headGrp.add(stache);
  }

  bodyGroup.add(headGrp);
  detachableParts.push({ mesh: headGrp, detachAtStage: 4, color: '#FBF7EE', detached: false });

  // Battered Top Hat with Gold Band (detaches stage 1)
  const hatGrp = new THREE.Group();
  hatGrp.position.set(0.08, 1.06, 0);
  hatGrp.rotation.z = -0.16;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.08, 22), hatMat);
  hatGrp.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.38, 0.56, 20), hatMat);
  crown.position.y = 0.28;
  crown.castShadow = true;
  hatGrp.add(crown);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.395, 0.39, 0.11, 20), goldMat);
  band.position.y = 0.09;
  hatGrp.add(band);
  bodyGroup.add(hatGrp);
  detachableParts.push({ mesh: hatGrp, detachAtStage: 1, color: '#2A2422', detached: false });

  // Wooden Cane in Hand (detaches stage 3)
  const caneGrp = new THREE.Group();
  caneGrp.position.set(0.84, -0.45, 0.22);
  caneGrp.rotation.z = -0.1;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.042, 1.35, 10), caneMat);
  caneGrp.add(shaft);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.048, 8, 16, Math.PI), caneMat);
  handle.position.set(-0.14, 0.66, 0);
  caneGrp.add(handle);
  bodyGroup.add(caneGrp);
  detachableParts.push({ mesh: caneGrp, detachAtStage: 3, color: '#7C4D2B', detached: false });

  // Boots
  for (const sx of [-0.28, 0.28]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.42, 12), trouserMat);
    leg.position.set(sx, -1.04, 0);
    bodyGroup.add(leg);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.38), hatMat);
    boot.position.set(sx, -1.28, 0.08);
    bodyGroup.add(boot);
  }

  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.38, 0),
    palette,
    8,
    [0.75, 1.15],
    0.45,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.72;
  root.add(createVHarness(-0.32, 0.32, 1.0, ropeAttachY));
  const damageGroup = createDamageOverlay(0.86, 0.62, palette);
  bodyGroup.add(damageGroup);

  return finalizePinata(
    root,
    bodyGroup,
    damageGroup,
    streamers,
    detachableParts,
    [],
    palette,
    1.5,
    ropeAttachY,
  );
}

/* ============================================================================
   9. GEMINI — Iconic 4-Color Google Sparkle Star (Red/Yellow/Green/Blue)
============================================================================ */
function makeSparkleShape(radius: number, pinch = 0.22, tipRadius = 0.075): THREE.Shape {
  const s = new THREE.Shape();
  const c = radius * pinch;
  const t = Math.min(tipRadius, radius * 0.12);
  const r = radius;

  // Trace clockwise starting near the top rounded tip
  s.moveTo(-t * 0.72, r - t * 0.9);
  s.quadraticCurveTo(0, r + t * 0.18, t * 0.72, r - t * 0.9);

  // Top-right concave curve -> right rounded tip
  s.bezierCurveTo(c * 1.15, c * 1.25, c * 1.25, c * 1.15, r - t * 0.9, t * 0.72);
  s.quadraticCurveTo(r + t * 0.18, 0, r - t * 0.9, -t * 0.72);

  // Bottom-right concave curve -> bottom rounded tip
  s.bezierCurveTo(c * 1.25, -c * 1.15, c * 1.15, -c * 1.25, t * 0.72, -r + t * 0.9);
  s.quadraticCurveTo(0, -r - t * 0.18, -t * 0.72, -r + t * 0.9);

  // Bottom-left concave curve -> left rounded tip
  s.bezierCurveTo(-c * 1.15, -c * 1.25, -c * 1.25, -c * 1.15, -r + t * 0.9, -t * 0.72);
  s.quadraticCurveTo(-r - t * 0.18, 0, -r + t * 0.9, t * 0.72);

  // Top-left concave curve back to top tip
  s.bezierCurveTo(-c * 1.25, c * 1.15, -c * 1.15, c * 1.25, -t * 0.72, r - t * 0.9);
  s.closePath();
  return s;
}

export function buildGeminiPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#4285F4', '#EA4335', '#FBBC04', '#34A853'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const starRadius = 1.32;
  const depth = 0.48;
  const starShape = makeSparkleShape(starRadius, 0.21, 0.08);
  const starGeom = new THREE.ExtrudeGeometry(starShape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.04,
    bevelSegments: 3,
    curveSegments: 32,
  });
  starGeom.translate(0, 0, -depth / 2);

  // Normalize front/back UVs into [0,1]x[0,1] (flipY=true => canvas y=0 is TOP, y=size is BOTTOM)
  const posAttr = starGeom.attributes.position as THREE.BufferAttribute;
  const uvAttr = starGeom.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uvAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    uvAttr.setXY(
      i,
      THREE.MathUtils.clamp((px + 1.38) / 2.76, 0, 1),
      THREE.MathUtils.clamp((py + 1.38) / 2.76, 0, 1),
    );
  }
  uvAttr.needsUpdate = true;

  const geminiMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      // Base Google Blue fills the center and right lobe
      ctx.fillStyle = '#307DF6';
      ctx.fillRect(0, 0, size, size);

      // Top tip: Red
      const redGlow = ctx.createRadialGradient(
        size * 0.50,
        size * 0.04,
        size * 0.02,
        size * 0.48,
        size * 0.12,
        size * 0.56,
      );
      redGlow.addColorStop(0.0, '#FF3B30');
      redGlow.addColorStop(0.45, '#EA4335');
      redGlow.addColorStop(0.76, 'rgba(234, 67, 53, 0.35)');
      redGlow.addColorStop(1.0, 'rgba(234, 67, 53, 0)');
      ctx.fillStyle = redGlow;
      ctx.fillRect(0, 0, size, size);

      // Left tip: Yellow
      const yellowGlow = ctx.createRadialGradient(
        size * 0.04,
        size * 0.50,
        size * 0.02,
        size * 0.12,
        size * 0.50,
        size * 0.54,
      );
      yellowGlow.addColorStop(0.0, '#FFBE00');
      yellowGlow.addColorStop(0.46, '#FBBC04');
      yellowGlow.addColorStop(0.76, 'rgba(251, 188, 4, 0.32)');
      yellowGlow.addColorStop(1.0, 'rgba(251, 188, 4, 0)');
      ctx.fillStyle = yellowGlow;
      ctx.fillRect(0, 0, size, size);

      // Bottom tip: Green
      const greenGlow = ctx.createRadialGradient(
        size * 0.50,
        size * 0.96,
        size * 0.02,
        size * 0.48,
        size * 0.88,
        size * 0.54,
      );
      greenGlow.addColorStop(0.0, '#14C35E');
      greenGlow.addColorStop(0.46, '#34A853');
      greenGlow.addColorStop(0.76, 'rgba(52, 168, 83, 0.32)');
      greenGlow.addColorStop(1.0, 'rgba(52, 168, 83, 0)');
      ctx.fillStyle = greenGlow;
      ctx.fillRect(0, 0, size, size);

      // Right lobe reinforcement: clean bright Google Blue
      const blueGlow = ctx.createRadialGradient(
        size * 0.92,
        size * 0.50,
        size * 0.02,
        size * 0.78,
        size * 0.50,
        size * 0.58,
      );
      blueGlow.addColorStop(0.0, '#2E7CF6');
      blueGlow.addColorStop(0.55, 'rgba(46, 124, 246, 0.72)');
      blueGlow.addColorStop(1.0, 'rgba(46, 124, 246, 0)');
      ctx.fillStyle = blueGlow;
      ctx.fillRect(0, 0, size, size);

      // Subtle horizontal crepe paper band lines for handmade texture
      for (let y = 0; y < size; y += 18) {
        ctx.fillStyle = y % 36 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(20,16,32,0.06)';
        ctx.fillRect(0, y, size, 5);
      }
    },
    '#4285F4',
    2411,
    { rows: 16, metallic: true },
  );

  const mainStar = new THREE.Mesh(starGeom, geminiMat);
  mainStar.castShadow = true;
  mainStar.receiveShadow = true;
  bodyGroup.add(mainStar);
  detachableParts.push({ mesh: mainStar, detachAtStage: 4, color: '#4285F4', detached: false });

  const mainFringes = createPerimeterFringes(starShape, '#4285F4', depth + 0.04, 78);
  bodyGroup.add(mainFringes.mesh);
  fringePools.push(mainFringes.pool);

  // Detachable color-matched crepe streamer clusters
  const sideLeft = createStreamerCluster(
    new THREE.Vector3(-1.12, -0.04, 0),
    ['#FBBC04', '#EA4335', '#34A853'],
    3,
    [0.52, 0.80],
    0.08,
  );
  bodyGroup.add(sideLeft.group);
  streamers.push(...sideLeft.ribbons);
  detachableParts.push({ mesh: sideLeft.group, detachAtStage: 1, color: '#FBBC04', detached: false });

  const sideRight = createStreamerCluster(
    new THREE.Vector3(1.12, -0.04, 0),
    ['#4285F4', '#EA4335', '#34A853'],
    3,
    [0.52, 0.80],
    0.08,
  );
  bodyGroup.add(sideRight.group);
  streamers.push(...sideRight.ribbons);
  detachableParts.push({ mesh: sideRight.group, detachAtStage: 2, color: '#4285F4', detached: false });

  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.28, 0),
    palette,
    9,
    [0.72, 1.18],
    0.22,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);
  detachableParts.push({ mesh: bottom.group, detachAtStage: 3, color: '#34A853', detached: false });

  const ropeAttachY = 1.66;
  root.add(createVHarness(-0.22, 0.22, 1.04, ropeAttachY));
  const damageGroup = createDamageOverlay(0.84, 0.30, palette);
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
   10. CLAUDE CODE — Terracotta Pixel-Art Mascot Piñata (Clawd)
============================================================================ */
export function buildClaudeCodePinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#D97757', '#C66343', '#F4DFC8', '#1D1917'];
  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  const bodyW = 1.74;
  const bodyH = 0.96;
  const bodyD = 0.62;
  const bodyY = 0.14;

  const terracottaMat = createPaintedCrepeMaterial(
    (ctx, size) => {
      // Warm layered terracotta-coral crepe stripes
      const bands = ['#D97757', '#E18768', '#D97757', '#C66343'];
      const bandH = size / 16;
      for (let i = 0; i < 16; i++) {
        ctx.fillStyle = bands[i % bands.length];
        ctx.fillRect(0, i * bandH, size, bandH + 1);
      }
      // Subtle pixel edge stitching highlight
      ctx.fillStyle = 'rgba(244, 223, 200, 0.14)';
      ctx.fillRect(0, 0, size, 14);
      ctx.fillStyle = 'rgba(29, 25, 23, 0.12)';
      ctx.fillRect(0, size - 14, size, 14);
    },
    '#D97757',
    2501,
    { rows: 16 },
  );
  const armMat = getCrepeMaterial(['#D97757', '#C66343'], { rows: 10, seed: 2502 });
  const legMat = getCrepeMaterial(['#C66343', '#D97757'], { rows: 10, seed: 2503 });
  const sparkMat = getCrepeMaterial(['#F4DFC8', '#E5A91A'], {
    rows: 8,
    metallic: true,
    seed: 2504,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#1D1917', roughness: 0.32 });
  const glintMat = new THREE.MeshStandardMaterial({ color: '#FBF7EE', roughness: 0.25 });

  // Main chunky pixel-block torso/head
  const torso = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyD), terracottaMat);
  torso.position.set(0, bodyY, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);
  detachableParts.push({ mesh: torso, detachAtStage: 4, color: '#D97757', detached: false });

  // Perimeter crepe fringes matching the rounded-rect silhouette
  const bodyShape = makeRoundedRectShape(bodyW, bodyH, 0.06);
  const bodyFringes = createPerimeterFringes(bodyShape, '#D97757', bodyD + 0.03, 68);
  bodyFringes.mesh.position.set(0, bodyY, 0);
  bodyGroup.add(bodyFringes.mesh);
  fringePools.push(bodyFringes.pool);

  // Iconic dark 3D pixel eye blocks with tiny cream corner catchlights
  for (const sx of [-0.42, 0.42]) {
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(sx, 0.24, bodyD / 2 + 0.035);
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.08), eyeMat);
    eyeGrp.add(block);
    const glint = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.02), glintMat);
    glint.position.set(0.04, 0.075, 0.045);
    eyeGrp.add(glint);
    bodyGroup.add(eyeGrp);
  }

  // Stubby pixel side arms (left detaches stage 1, right detaches stage 2)
  const armSpecs: Array<{ x: number; stage: 1 | 2 }> = [
    { x: -1.01, stage: 1 },
    { x: 1.01, stage: 2 },
  ];
  for (const spec of armSpecs) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.46), armMat);
    arm.position.set(spec.x, 0.10, 0);
    arm.castShadow = true;
    bodyGroup.add(arm);

    const stump = createCardboardStump(0.14, true, palette);
    stump.position.set(Math.sign(spec.x) * (bodyW / 2 + 0.01), 0.10, 0);
    stump.rotation.y = spec.x < 0 ? -Math.PI / 2 : Math.PI / 2;
    bodyGroup.add(stump);

    detachableParts.push({
      mesh: arm,
      detachAtStage: spec.stage,
      stumpMesh: stump,
      color: '#D97757',
      detached: false,
    });
  }

  // Four chunky pixel legs underneath (outer legs detach stages 2 & 3)
  const legXs = [-0.62, -0.22, 0.22, 0.62];
  legXs.forEach((lx, idx) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.44), legMat);
    leg.position.set(lx, -0.53, 0);
    leg.castShadow = true;
    bodyGroup.add(leg);

    if (idx === 0 || idx === 3) {
      const stump = createCardboardStump(0.12, true, palette);
      stump.position.set(lx, bodyY - bodyH / 2 - 0.01, 0);
      stump.rotation.x = Math.PI / 2;
      bodyGroup.add(stump);
      detachableParts.push({
        mesh: leg,
        detachAtStage: idx === 0 ? 2 : 3,
        stumpMesh: stump,
        color: '#C66343',
        detached: false,
      });
    }
  });

  // Festive Claude 8-ray golden-cream spark emblem pinned at upper-right corner (detaches stage 1)
  const sparkGrp = new THREE.Group();
  sparkGrp.position.set(0.86, 0.72, 0.14);
  for (let i = 0; i < 4; i++) {
    const ray = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.10), sparkMat);
    ray.rotation.z = (i * Math.PI) / 4;
    ray.castShadow = true;
    sparkGrp.add(ray);
  }
  bodyGroup.add(sparkGrp);
  detachableParts.push({
    mesh: sparkGrp,
    detachAtStage: 1,
    color: '#F4DFC8',
    detached: false,
  });

  // Hanging streamers beneath the legs
  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -0.74, 0),
    palette,
    9,
    [0.72, 1.12],
    0.72,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.24;
  root.add(createVHarness(-0.52, 0.52, 0.62, ropeAttachY));
  const damageGroup = createDamageOverlay(0.85, 0.36, palette);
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
   11. OSO DE PELUCHE — Classic Honey-Caramel Teddy Bear Piñata
============================================================================ */
export function buildTeddyBearPinata(): BuiltPinata {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette = ['#B56B35', '#ECCCA2', '#C82829', '#4A2B18'];
  const furMat = getCrepeMaterial(['#B56B35', '#A55E2B'], { rows: 14, seed: 2601 });
  const creamMat = getCrepeMaterial(['#ECCCA2', '#E5BE8A'], { rows: 12, seed: 2602 });
  const bowMat = getCrepeMaterial(['#C82829', '#E11D48'], { rows: 10, seed: 2603 });
  const darkBrownMat = new THREE.MeshStandardMaterial({ color: '#4A2B18', roughness: 0.65 });
  const noseMat = new THREE.MeshStandardMaterial({ color: '#2E1911', roughness: 0.25 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#1A1110', roughness: 0.2 });
  const glintMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.2 });
  const blushMat = new THREE.MeshStandardMaterial({ color: '#E87E8C', roughness: 0.75 });

  const detachableParts: DetachablePart[] = [];
  const fringePools: PeelableFringePool[] = [];
  const streamers: StreamerRibbon[] = [];

  // Plump round torso + cream belly patch
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.72, 22, 18), furMat);
  torso.position.set(0, -0.44, 0);
  torso.scale.set(1.06, 1.12, 0.84);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);
  detachableParts.push({ mesh: torso, detachAtStage: 4, color: '#B56B35', detached: false });

  const bellyPatch = new THREE.Mesh(new THREE.SphereGeometry(0.46, 18, 14), creamMat);
  bellyPatch.position.set(0, -0.44, 0.48);
  bellyPatch.scale.set(0.95, 1.05, 0.32);
  bodyGroup.add(bellyPatch);

  // Big adorable head
  const headGrp = new THREE.Group();
  headGrp.position.set(0, 0.62, 0.02);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.60, 22, 18), furMat);
  head.scale.set(1.04, 0.98, 0.94);
  head.castShadow = true;
  headGrp.add(head);

  // Cream rounded snout + glossy chocolate nose + smile + rosy cheeks + button eyes
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), creamMat);
  snout.position.set(0, -0.12, 0.46);
  snout.scale.set(1.18, 0.88, 0.82);
  headGrp.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), noseMat);
  nose.position.set(0, -0.05, 0.66);
  nose.scale.set(1.25, 0.88, 0.8);
  headGrp.add(nose);

  const lipLine = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.085, 0.025), noseMat);
  lipLine.position.set(0, -0.13, 0.645);
  headGrp.add(lipLine);

  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.016, 8, 16, Math.PI), noseMat);
  smile.position.set(0, -0.16, 0.625);
  smile.rotation.z = Math.PI;
  headGrp.add(smile);

  for (const sx of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.095, 14), blushMat);
    cheek.position.set(sx * 0.32, -0.16, 0.46);
    cheek.rotation.y = sx * 0.45;
    headGrp.add(cheek);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 12), eyeMat);
    eye.position.set(sx * 0.22, 0.10, 0.50);
    headGrp.add(eye);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), glintMat);
    glint.position.set(sx * 0.22 + 0.024, 0.125, 0.562);
    headGrp.add(glint);
  }
  bodyGroup.add(headGrp);

  // Two round bear ears (left detaches stage 2 with cardboard stump)
  for (const sx of [-1, 1]) {
    const earGrp = new THREE.Group();
    earGrp.position.set(sx * 0.48, 1.08, 0.02);
    const outerEar = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 14), furMat);
    outerEar.scale.set(1.0, 1.0, 0.45);
    outerEar.castShadow = true;
    earGrp.add(outerEar);
    const innerEar = new THREE.Mesh(new THREE.CircleGeometry(0.125, 14), creamMat);
    innerEar.position.z = 0.105;
    earGrp.add(innerEar);
    bodyGroup.add(earGrp);

    if (sx < 0) {
      const stump = createCardboardStump(0.13, true, palette);
      stump.position.set(-0.42, 0.98, 0.04);
      stump.rotation.z = 0.65;
      bodyGroup.add(stump);
      detachableParts.push({
        mesh: earGrp,
        detachAtStage: 2,
        stumpMesh: stump,
        color: '#B56B35',
        detached: false,
      });
    }
  }

  // Festive crimson bow tie under chin (detaches stage 1)
  const bowGrp = new THREE.Group();
  bowGrp.position.set(0, 0.08, 0.52);
  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.26, 4), bowMat);
    wing.position.set(sx * 0.16, 0, 0);
    wing.rotation.z = sx * (Math.PI / 2);
    wing.scale.set(1, 1, 0.48);
    wing.castShadow = true;
    bowGrp.add(wing);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), bowMat);
  knot.scale.set(1, 0.92, 0.72);
  bowGrp.add(knot);
  bodyGroup.add(bowGrp);
  detachableParts.push({ mesh: bowGrp, detachAtStage: 1, color: '#C82829', detached: false });

  // Chubby arms (right detaches stage 2 with cardboard stump)
  for (const sx of [-1, 1]) {
    const armGrp = new THREE.Group();
    armGrp.position.set(sx * 0.76, -0.22, 0.08);
    armGrp.rotation.z = sx * 0.52;
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.34, 8, 14), furMat);
    arm.castShadow = true;
    armGrp.add(arm);
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), creamMat);
    paw.position.set(0, -0.25, 0.07);
    paw.scale.set(0.95, 0.85, 0.55);
    armGrp.add(paw);
    bodyGroup.add(armGrp);

    if (sx > 0) {
      const stump = createCardboardStump(0.15, true, palette);
      stump.position.set(0.68, -0.14, 0.08);
      stump.rotation.y = Math.PI / 2;
      bodyGroup.add(stump);
      detachableParts.push({
        mesh: armGrp,
        detachAtStage: 2,
        stumpMesh: stump,
        color: '#B56B35',
        detached: false,
      });
    }
  }

  // Seated chubby legs with cream paw pads & brown toe beans (left detaches stage 3)
  for (const sx of [-1, 1]) {
    const legGrp = new THREE.Group();
    legGrp.position.set(sx * 0.44, -1.04, 0.24);
    legGrp.rotation.x = Math.PI / 2.2;
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.30, 8, 14), furMat);
    leg.castShadow = true;
    legGrp.add(leg);

    const padGrp = new THREE.Group();
    padGrp.position.set(0, 0.32, 0.02);
    padGrp.rotation.x = -Math.PI / 2;
    const bigPad = new THREE.Mesh(new THREE.CircleGeometry(0.11, 14), creamMat);
    bigPad.scale.set(1.0, 0.82, 1);
    padGrp.add(bigPad);
    for (const [tx, ty] of [
      [-0.085, 0.095],
      [0, 0.12],
      [0.085, 0.095],
    ]) {
      const bean = new THREE.Mesh(new THREE.CircleGeometry(0.036, 10), darkBrownMat);
      bean.position.set(tx, ty, 0.006);
      padGrp.add(bean);
    }
    legGrp.add(padGrp);
    bodyGroup.add(legGrp);

    if (sx < 0) {
      const stump = createCardboardStump(0.16, true, palette);
      stump.position.set(-0.42, -0.96, 0.20);
      bodyGroup.add(stump);
      detachableParts.push({
        mesh: legGrp,
        detachAtStage: 3,
        stumpMesh: stump,
        color: '#B56B35',
        detached: false,
      });
    }
  }

  // Subtle perimeter crepe fringes around torso silhouette
  const torsoOutline = new THREE.Shape();
  torsoOutline.absellipse(0, -0.44, 0.76, 0.80, 0, Math.PI * 2, false, 0);
  const bearFringes = createPerimeterFringes(torsoOutline, '#B56B35', 0.96, 54);
  bodyGroup.add(bearFringes.mesh);
  fringePools.push(bearFringes.pool);

  // Warm hanging crepe streamers
  const bottom = createStreamerCluster(
    new THREE.Vector3(0, -1.20, 0),
    palette,
    8,
    [0.68, 1.08],
    0.44,
  );
  bodyGroup.add(bottom.group);
  streamers.push(...bottom.ribbons);

  const ropeAttachY = 1.70;
  root.add(createVHarness(-0.34, 0.34, 1.18, ropeAttachY));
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
    1.44,
    ropeAttachY,
  );
}
