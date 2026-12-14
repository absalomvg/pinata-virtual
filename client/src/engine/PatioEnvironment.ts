import * as THREE from 'three';
import { heightCanvasToNormalMap } from './CrepeTexture';

interface AnimatedFlag {
  mesh: THREE.Mesh;
  phase: number;
  baseRotX: number;
}

interface AnimatedHalo {
  sprite: THREE.Sprite;
  phase: number;
  baseScale: number;
}

interface AnimatedFoliage {
  group: THREE.Group;
  phase: number;
}

function createRadialGlowTexture(innerHex: string, midHex: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerHex);
  grad.addColorStop(0.28, midHex);
  grad.addColorStop(0.65, 'rgba(255, 168, 60, 0.14)');
  grad.addColorStop(1, 'rgba(255, 140, 40, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCobblestoneTextures(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d')!;

  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hCtx = hCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  // Dark mortar base
  ctx.fillStyle = '#18111e';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#1a1a1a';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#f2f2f2';
  rCtx.fillRect(0, 0, size, size);

  const rows = 6;
  const cols = 6;
  const tileW = size / cols;
  const tileH = size / rows;
  const gap = 5;

  const stonePalette = [
    [68, 49, 64],
    [78, 55, 66],
    [60, 45, 62],
    [84, 59, 68],
    [55, 42, 58],
  ];

  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let row = 0; row < rows; row++) {
    const stagger = (row % 2) * (tileW * 0.5);
    for (let col = -1; col <= cols; col++) {
      const x = col * tileW + stagger + gap * 0.5;
      const y = row * tileH + gap * 0.5;
      const w = tileW - gap;
      const h = tileH - gap;

      const base = stonePalette[Math.floor(rand() * stonePalette.length)];
      const tint = 0.88 + rand() * 0.24;
      const r = Math.min(255, Math.round(base[0] * tint));
      const g = Math.min(255, Math.round(base[1] * tint));
      const b = Math.min(255, Math.round(base[2] * tint));

      // Rounded patio tile
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 8);
      ctx.fill();

      // Subtle beveled top highlight
      ctx.strokeStyle = 'rgba(255, 224, 185, 0.08)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Stone surface speckles
      for (let s = 0; s < 16; s++) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,235,215,0.05)' : 'rgba(10,5,14,0.14)';
        ctx.fillRect(x + 4 + rand() * (w - 8), y + 4 + rand() * (h - 8), 3 + rand() * 5, 2 + rand() * 4);
      }

      // Height tile for Sobel normal map
      const hVal = Math.round(175 + rand() * 55);
      hCtx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
      hCtx.beginPath();
      hCtx.roundRect(x + 2, y + 2, w - 4, h - 4, 7);
      hCtx.fill();

      // Slightly glossy polished clay roughness variation
      const rVal = Math.round(135 + rand() * 65);
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.beginPath();
      rCtx.roundRect(x + 1, y + 1, w - 2, h - 2, 7);
      rCtx.fill();
    }
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(7, 7);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const normalMap = heightCanvasToNormalMap(hCanvas, 2.0);
  normalMap.repeat.set(7, 7);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(7, 7);

  return { map, normalMap, roughnessMap };
}

function createStuccoWallTextures(): { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } {
  const size = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d')!;

  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hCtx = hCanvas.getContext('2d')!;

  // Warm adobe evening stucco gradient
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#2e1c33');
  grad.addColorStop(0.55, '#3f2438');
  grad.addColorStop(1, '#261726');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  let seed = 777;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 2 + rand() * 14;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 200, 150, 0.025)' : 'rgba(12, 6, 18, 0.05)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();

    const hv = Math.round(115 + rand() * 30);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.beginPath();
    hCtx.arc(x, y, rad * 0.7, 0, Math.PI * 2);
    hCtx.fill();
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1);
  map.colorSpace = THREE.SRGBColorSpace;

  const normalMap = heightCanvasToNormalMap(hCanvas, 1.4);
  normalMap.repeat.set(3, 1);

  return { map, normalMap };
}

/** Generates authentic Mexican perforated Papel Picado banner textures with alpha cutouts */
function createPapelPicadoTexture(colorHex: string, patternIndex: number): THREE.CanvasTexture {
  const w = 256;
  const h = 210;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  // Main tissue paper rectangle with scalloped bottom edge
  ctx.fillStyle = colorHex;
  ctx.beginPath();
  ctx.moveTo(6, 4);
  ctx.lineTo(w - 6, 4);
  ctx.lineTo(w - 6, h - 28);
  const scallops = 6;
  const sw = (w - 12) / scallops;
  for (let i = scallops - 1; i >= 0; i--) {
    const cx = 6 + (i + 0.5) * sw;
    ctx.arc(cx, h - 28, sw * 0.5, 0, Math.PI, false);
  }
  ctx.closePath();
  ctx.fill();

  // Subtle horizontal tissue crinkle shading
  for (let y = 10; y < h - 25; y += 16) {
    ctx.fillStyle = y % 32 === 10 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(8, y, w - 16, 4);
  }

  // Punch decorative folk cutouts using destination-out
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000';

  const cx = w / 2;
  const cy = h * 0.44;

  // Inner scalloped border triangles
  for (let i = 0; i < 6; i++) {
    const bx = 28 + i * 40;
    ctx.beginPath();
    ctx.moveTo(bx, 18);
    ctx.lineTo(bx + 10, 30);
    ctx.lineTo(bx - 10, 30);
    ctx.closePath();
    ctx.fill();
  }

  if (patternIndex % 3 === 0) {
    // 8-petal Mexican flower cutout
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * 34, cy + Math.sin(a) * 28, 16, 8, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, 11, 0, Math.PI * 2);
    ctx.fill();
  } else if (patternIndex % 3 === 1) {
    // Festive star + radiating diamonds
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 44 : 18;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    // Concentric diamond lattice & hearts
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const px = cx + Math.cos(a) * 36;
      const py = cy + Math.sin(a) * 28;
      ctx.beginPath();
      ctx.moveTo(px, py - 15);
      ctx.lineTo(px + 15, py);
      ctx.lineTo(px, py + 15);
      ctx.lineTo(px - 15, py);
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  // Corner eyelet holes
  const corners = [
    [32, 48],
    [w - 32, 48],
    [32, h - 56],
    [w - 32, h - 56],
  ];
  for (const [kx, ky] of corners) {
    ctx.beginPath();
    ctx.arc(kx, ky, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class PatioEnvironment {
  private group = new THREE.Group();
  private flags: AnimatedFlag[] = [];
  private halos: AnimatedHalo[] = [];
  private foliage: AnimatedFoliage[] = [];
  private fireflies: THREE.Points | null = null;
  private fireflyBaseY: Float32Array | null = null;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.buildSkyDome();
    this.buildCobblestoneFloor();
    this.buildPatioArchitecture();
    this.buildPottedFoliage();
    this.buildEdisonStringLights();
    this.buildPapelPicado();
    this.buildNightMotifs();
  }

  private buildSkyDome(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#070512');
    grad.addColorStop(0.45, '#120b24');
    grad.addColorStop(0.78, '#261430');
    grad.addColorStop(1, '#3b1e2c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 256);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(28, 24, 16),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, depthWrite: false }),
    );
    this.group.add(dome);
  }

  private buildCobblestoneFloor(): void {
    const { map, normalMap, roughnessMap } = createCobblestoneTextures();
    const floorMat = new THREE.MeshStandardMaterial({
      map,
      normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap,
      roughness: 0.78,
      metalness: 0.08,
    });

    const floor = new THREE.Mesh(new THREE.CircleGeometry(18, 48), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.95;
    floor.receiveShadow = true;
    this.group.add(floor);
  }

  private buildPatioArchitecture(): void {
    const stucco = createStuccoWallTextures();
    const wallMat = new THREE.MeshStandardMaterial({
      map: stucco.map,
      normalMap: stucco.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.92,
      metalness: 0.02,
    });

    // Warm evening adobe courtyard back wall
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(24, 9.5), wallMat);
    backWall.position.set(0, 1.4, -7.2);
    backWall.receiveShadow = true;
    this.group.add(backWall);

    // Stone base plinth (zoclo) along back wall
    const plinthMat = new THREE.MeshStandardMaterial({
      color: '#231729',
      roughness: 0.94,
    });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(24, 1.15, 0.35), plinthMat);
    plinth.position.set(0, -2.4, -7.05);
    this.group.add(plinth);

    // Decorative colonial pilasters framing the patio wall
    for (const px of [-6.8, -3.4, 3.4, 6.8]) {
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.55, 8.2, 0.42), wallMat);
      pilaster.position.set(px, 1.1, -6.98);
      this.group.add(pilaster);
    }

    // Wooden pergola beams overhead + forged-iron pulley ring for the piñata rope
    const woodMat = new THREE.MeshStandardMaterial({
      color: '#321e16',
      roughness: 0.88,
      metalness: 0.05,
    });

    // Main horizontal crossbeam directly above the piñata
    const mainBeam = new THREE.Mesh(new THREE.BoxGeometry(15, 0.36, 0.38), woodMat);
    mainBeam.position.set(0, 4.95, 0);
    this.group.add(mainBeam);

    // Secondary pergola rafters extending back toward the courtyard wall
    for (let x = -6; x <= 6; x += 2.4) {
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 8.2), woodMat);
      rafter.position.set(x, 5.2, -3.6);
      this.group.add(rafter);
    }

    // Iron pulley bracket & ring at top center
    const ironMat = new THREE.MeshStandardMaterial({
      color: '#2a2630',
      roughness: 0.42,
      metalness: 0.82,
    });
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.44), ironMat);
    bracket.position.set(0, 4.78, 0);
    this.group.add(bracket);

    const pulleyWheel = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.032, 10, 20), ironMat);
    pulleyWheel.position.set(0, 4.58, 0);
    this.group.add(pulleyWheel);
  }

  private buildPottedFoliage(): void {
    const potMat = new THREE.MeshStandardMaterial({
      color: '#7a3e28',
      roughness: 0.86,
      metalness: 0.04,
    });
    const leafMat = new THREE.MeshStandardMaterial({
      color: '#183d2b',
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const leafLightMat = new THREE.MeshStandardMaterial({
      color: '#225238',
      roughness: 0.68,
      side: THREE.DoubleSide,
    });

    const placements = [
      { x: -5.4, z: -4.2, scale: 1.15 },
      { x: 5.5, z: -4.4, scale: 1.1 },
      { x: -3.9, z: -6.1, scale: 0.9 },
      { x: 4.1, z: -6.0, scale: 0.95 },
    ];

    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.quadraticCurveTo(0.24, 0.45, 0, 1.15);
    leafShape.quadraticCurveTo(-0.24, 0.45, 0, 0);
    const leafGeom = new THREE.ShapeGeometry(leafShape);

    placements.forEach((p, idx) => {
      const plant = new THREE.Group();
      plant.position.set(p.x, -2.95, p.z);
      plant.scale.setScalar(p.scale);

      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.32, 0.78, 16), potMat);
      pot.position.y = 0.39;
      pot.castShadow = true;
      plant.add(pot);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.05, 8, 18), potMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.77;
      plant.add(rim);

      const fronds = new THREE.Group();
      fronds.position.y = 0.72;
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const frond = new THREE.Mesh(leafGeom, i % 2 === 0 ? leafMat : leafLightMat);
        frond.rotation.y = a;
        frond.rotation.x = 0.32 + (i % 3) * 0.18;
        frond.scale.set(0.85 + (i % 3) * 0.2, 1.0 + (i % 2) * 0.38, 1);
        fronds.add(frond);
      }
      plant.add(fronds);
      this.group.add(plant);
      this.foliage.push({ group: fronds, phase: idx * 1.4 });
    });
  }

  private buildEdisonStringLights(): void {
    const glowTex = createRadialGlowTexture(
      'rgba(255, 248, 222, 0.95)',
      'rgba(255, 198, 92, 0.48)',
    );
    const wireMat = new THREE.MeshStandardMaterial({ color: '#14101a', roughness: 0.9 });
    const socketMat = new THREE.MeshStandardMaterial({ color: '#1a1522', roughness: 0.7 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#ffe5a8',
      emissive: '#ffbe55',
      emissiveIntensity: 2.3,
      roughness: 0.15,
    });

    const socketGeom = new THREE.CylinderGeometry(0.032, 0.04, 0.08, 8);
    const bulbGeom = new THREE.SphereGeometry(0.082, 12, 12);
    bulbGeom.scale(0.88, 1.28, 0.88);

    const addGarland = (yStart: number, sag: number, zDepth: number, spanX: number, count: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const x = (t - 0.5) * spanX;
        const y = yStart - Math.sin(t * Math.PI) * sag;
        pts.push(new THREE.Vector3(x, y, zDepth));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.014, 6, false), wireMat);
      this.group.add(wire);

      for (let i = 1; i < count; i++) {
        const t = i / count;
        const p = curve.getPoint(t);

        const socket = new THREE.Mesh(socketGeom, socketMat);
        socket.position.set(p.x, p.y - 0.04, p.z);
        this.group.add(socket);

        const bulb = new THREE.Mesh(bulbGeom, bulbMat);
        bulb.position.set(p.x, p.y - 0.15, p.z);
        this.group.add(bulb);

        const spriteMat = new THREE.SpriteMaterial({
          map: glowTex,
          color: '#ffca6b',
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const halo = new THREE.Sprite(spriteMat);
        halo.position.copy(bulb.position);
        const baseScale = zDepth > -3.5 ? 0.92 : 0.78;
        halo.scale.set(baseScale, baseScale, 1);
        this.group.add(halo);

        this.halos.push({ sprite: halo, phase: i * 0.85 + yStart, baseScale });
      }
    };

    // Three layered rows of warm patio Edison bulbs
    addGarland(3.95, 0.95, -2.5, 13.5, 10);
    addGarland(2.85, 1.05, -4.4, 15.5, 12);
    addGarland(1.45, 0.75, -6.1, 17.5, 14);

    // Warm patio practical point lights bathing the stucco wall and floor
    const wallWarmLeft = new THREE.PointLight('#ffac4d', 16, 15, 1.6);
    wallWarmLeft.position.set(-4.2, 2.1, -4.2);
    this.group.add(wallWarmLeft);

    const wallWarmRight = new THREE.PointLight('#ffb85c', 16, 15, 1.6);
    wallWarmRight.position.set(4.2, 2.2, -4.2);
    this.group.add(wallWarmRight);

    const wallWarmCenter = new THREE.PointLight('#ff9b42', 11, 14, 1.8);
    wallWarmCenter.position.set(0, 0.4, -5.0);
    this.group.add(wallWarmCenter);
  }

  private buildPapelPicado(): void {
    const colors = ['#F24E1E', '#FACC15', '#0ACF83', '#1ABCFE', '#A259FF', '#EC4899'];
    const materials = colors.map((c, idx) => {
      const tex = createPapelPicadoTexture(c, idx);
      return new THREE.MeshStandardMaterial({
        map: tex,
        alphaTest: 0.42,
        roughness: 0.82,
        metalness: 0.02,
        side: THREE.DoubleSide,
      });
    });

    const flagGeom = new THREE.PlaneGeometry(0.62, 0.52);
    // Shift pivot to top hanging edge
    flagGeom.translate(0, -0.26, 0);

    const cordMat = new THREE.MeshBasicMaterial({ color: '#e9dec8' });

    const addBannerRow = (yTop: number, sag: number, zDepth: number, spanX: number, count: number, offset: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const x = (t - 0.5) * spanX;
        const y = yTop - Math.sin(t * Math.PI) * sag;
        pts.push(new THREE.Vector3(x, y, zDepth));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      this.group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.009, 5, false), cordMat));

      for (let i = 1; i < count; i++) {
        const t = i / count;
        const p = curve.getPoint(t);
        const tangent = curve.getTangent(t);
        const flag = new THREE.Mesh(flagGeom, materials[(i + offset) % materials.length]);
        flag.position.copy(p);
        flag.rotation.z = Math.atan2(tangent.y, tangent.x);
        this.group.add(flag);
        this.flags.push({
          mesh: flag,
          phase: i * 0.55 + offset,
          baseRotX: 0.06,
        });
      }
    };

    addBannerRow(4.2, 0.85, -3.3, 12.6, 15, 0);
    addBannerRow(2.2, 0.72, -5.2, 15.2, 17, 3);
  }

  private buildNightMotifs(): void {
    // Subtle floating golden dust / evening firefly motes for depth
    const count = 70;
    const positions = new Float32Array(count * 3);
    this.fireflyBaseY = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 14;
      const y = -1.8 + Math.random() * 6.5;
      positions[i * 3 + 1] = y;
      this.fireflyBaseY[i] = y;
      positions[i * 3 + 2] = -6.2 + Math.random() * 7.5;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const moteTex = createRadialGlowTexture(
      'rgba(255, 242, 195, 1)',
      'rgba(255, 195, 95, 0.45)',
    );
    const mat = new THREE.PointsMaterial({
      map: moteTex,
      size: 0.16,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.fireflies = new THREE.Points(geom, mat);
    this.group.add(this.fireflies);
  }

  update(elapsed: number): void {
    // Gentle nocturnal breeze across authentic papel picado banners
    for (const f of this.flags) {
      f.mesh.rotation.x =
        f.baseRotX +
        Math.sin(elapsed * 2.2 + f.phase) * 0.19 +
        Math.sin(elapsed * 4.1 + f.phase * 1.7) * 0.05;
    }

    // Subtle warm incandescent flicker on Edison bulb halos
    for (const h of this.halos) {
      const s = h.baseScale * (0.93 + Math.sin(elapsed * 2.6 + h.phase) * 0.07);
      h.sprite.scale.set(s, s, 1);
    }

    // Gentle sway on patio plants
    for (const plant of this.foliage) {
      plant.group.rotation.z = Math.sin(elapsed * 1.3 + plant.phase) * 0.045;
    }

    // Drifting evening dust / firefly motes
    if (this.fireflies && this.fireflyBaseY) {
      const attr = this.fireflies.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < this.fireflyBaseY.length; i++) {
        attr.setY(i, this.fireflyBaseY[i] + Math.sin(elapsed * 0.9 + i * 0.7) * 0.22);
      }
      attr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
  }
}
