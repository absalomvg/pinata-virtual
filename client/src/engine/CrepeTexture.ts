import * as THREE from 'three';

export interface CrepeMaterialMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

const materialCache = new Map<string, THREE.MeshStandardMaterial>();
let cachedCardboardMat: THREE.MeshStandardMaterial | null = null;

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

/** Deterministic PRNG so textures look organic yet reproducible */
function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** Converts a grayscale height canvas into a crisp tangent-space normal map via Sobel filter */
export function heightCanvasToNormalMap(
  heightCanvas: HTMLCanvasElement,
  strength = 2.6,
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = (x + w) % w;
    const wy = (y + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      dst[idx] = clampByte((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates high-detail layered fringed crepe paper PBR textures (diffuse + Sobel normal + roughness)
 * inspired by traditional Mexican handmade piñatas.
 */
export function createCrepeMaps(
  colors: string[],
  options?: { rows?: number; size?: number; seed?: number },
): CrepeMaterialMaps {
  const size = options?.size ?? 512;
  const rows = options?.rows ?? 18;
  const rng = mulberry32(options?.seed ?? 1337);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const baseRgb = hexToRgb(colors[0] || '#F24E1E');
  ctx.fillStyle = `rgb(${baseRgb.r},${baseRgb.g},${baseRgb.b})`;
  ctx.fillRect(0, 0, size, size);

  hCtx.fillStyle = '#383838';
  hCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#d8d8d8';
  rCtx.fillRect(0, 0, size, size);

  const rowH = size / rows;

  for (let row = 0; row < rows; row++) {
    const colorHex = colors[row % colors.length];
    const rgb = hexToRgb(colorHex);
    const yBase = row * rowH;

    // Contact ambient occlusion beneath each horizontal crepe strip
    const shadowGrad = ctx.createLinearGradient(0, yBase + rowH * 0.72, 0, yBase + rowH * 1.2);
    shadowGrad.addColorStop(0, 'rgba(12, 5, 18, 0.42)');
    shadowGrad.addColorStop(1, 'rgba(12, 5, 18, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.fillRect(0, yBase + rowH * 0.72, size, rowH * 0.48);

    // Uncut glue backing strip
    ctx.fillStyle = `rgb(${clampByte(rgb.r * 0.91)}, ${clampByte(rgb.g * 0.91)}, ${clampByte(rgb.b * 0.91)})`;
    ctx.fillRect(0, yBase, size, rowH * 0.34);

    hCtx.fillStyle = '#686868';
    hCtx.fillRect(0, yBase, size, rowH * 0.3);

    let x = -4;
    while (x < size + 8) {
      const tabW = 14 + rng() * 14;
      const tabH = rowH * (0.86 + rng() * 0.25);
      const jitterY = (rng() - 0.5) * 3.4;
      const shade = 0.87 + rng() * 0.24;

      const r = clampByte(rgb.r * shade);
      const g = clampByte(rgb.g * shade);
      const b = clampByte(rgb.b * shade);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
      ctx.fillRect(x + 1.5, yBase + jitterY + 2.4, tabW - 1.5, tabH);

      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(x, yBase + jitterY, tabW - 1.5, tabH);

      // Subtle paper edge catchlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.fillRect(x, yBase + jitterY + tabH - 2.2, tabW - 1.5, 2.2);

      // Fine crinkled vertical crepe fibers
      const crinkles = 4;
      for (let c = 0; c < crinkles; c++) {
        const cx = x + (tabW * (c + 0.5)) / crinkles;
        ctx.fillStyle = c % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(cx, yBase + jitterY, 1.2, tabH);
      }

      // Height gradient for Sobel normal map
      const hGrad = hCtx.createLinearGradient(0, yBase + jitterY, 0, yBase + jitterY + tabH);
      hGrad.addColorStop(0, '#727272');
      hGrad.addColorStop(0.68, '#d4d4d4');
      hGrad.addColorStop(1, '#ffffff');
      hCtx.fillStyle = hGrad;
      hCtx.fillRect(x + 0.5, yBase + jitterY, tabW - 2.5, tabH - 1);

      // Slit groove between fringe tabs
      hCtx.fillStyle = '#141414';
      hCtx.fillRect(x + tabW - 2, yBase + jitterY + rowH * 0.2, 2.3, tabH);

      // Slight satin roughness variation on curled tips
      rCtx.fillStyle = rng() > 0.5 ? '#c8c8c8' : '#e4e4e4';
      rCtx.fillRect(x, yBase + jitterY, tabW - 2, tabH);

      x += tabW;
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const normalMap = heightCanvasToNormalMap(heightCanvas, 2.4);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, normalMap, roughnessMap };
}

export function getCrepeMaterial(
  colors: string[],
  options?: { repeatX?: number; repeatY?: number; rows?: number; metallic?: boolean; seed?: number },
): THREE.MeshStandardMaterial {
  const rx = options?.repeatX ?? 1;
  const ry = options?.repeatY ?? 1;
  const rows = options?.rows ?? 16;
  const metallic = options?.metallic ?? false;
  const seed = options?.seed ?? 1337;
  const key = `${colors.join(',')}|${rx}|${ry}|${rows}|${metallic}|${seed}`;

  const cached = materialCache.get(key);
  if (cached) return cached;

  const { map, normalMap, roughnessMap } = createCrepeMaps(colors, { rows, seed });
  map.repeat.set(rx, ry);
  normalMap.repeat.set(rx, ry);
  roughnessMap.repeat.set(rx, ry);

  const mat = new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap,
    roughness: metallic ? 0.36 : 0.88,
    metalness: metallic ? 0.48 : 0.04,
  });

  materialCache.set(key, mat);
  return mat;
}

/** Fibrous corrugated kraft cardboard material revealed when piñata parts break off */
export function getCardboardMaterial(): THREE.MeshStandardMaterial {
  if (cachedCardboardMat) return cachedCardboardMat;

  const size = 256;
  const rng = mulberry32(9901);
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d')!;

  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hCtx = hCanvas.getContext('2d')!;

  ctx.fillStyle = '#a97f4c';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  // Corrugated flute ridges
  for (let y = 0; y < size; y += 8) {
    ctx.fillStyle = 'rgba(72, 46, 20, 0.24)';
    ctx.fillRect(0, y, size, 3);
    hCtx.fillStyle = '#555555';
    hCtx.fillRect(0, y, size, 3);
    hCtx.fillStyle = '#bcbcbc';
    hCtx.fillRect(0, y + 3, size, 3);
  }

  // Recycled paper fibers & speckles
  for (let i = 0; i < 600; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 3 + rng() * 10;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(65, 40, 18, 0.22)' : 'rgba(225, 195, 150, 0.2)';
    ctx.fillRect(x, y, len, 1.2);
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = heightCanvasToNormalMap(hCanvas, 2.2);

  cachedCardboardMat = new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.96,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  return cachedCardboardMat;
}
