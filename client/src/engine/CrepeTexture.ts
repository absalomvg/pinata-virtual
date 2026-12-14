import * as THREE from 'three';

export interface CrepeMaterialMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

const materialCache = new Map<string, THREE.MeshStandardMaterial>();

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

/**
 * Generates high-detail layered fringed crepe paper textures (diffuse + bump)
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

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const baseRgb = hexToRgb(colors[0] || '#F24E1E');
  ctx.fillStyle = `rgb(${baseRgb.r},${baseRgb.g},${baseRgb.b})`;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, size, size);

  const rowH = size / rows;

  // Draw from top to bottom so lower fringes visually overlap below upper strips
  // (like layered paper shingles on a real piñata)
  for (let row = 0; row < rows; row++) {
    const colorHex = colors[row % colors.length];
    const rgb = hexToRgb(colorHex);
    const yBase = row * rowH;

    // Contact shadow beneath each horizontal strip
    const shadowGrad = ctx.createLinearGradient(0, yBase + rowH * 0.72, 0, yBase + rowH * 1.18);
    shadowGrad.addColorStop(0, 'rgba(15, 6, 20, 0.36)');
    shadowGrad.addColorStop(1, 'rgba(15, 6, 20, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.fillRect(0, yBase + rowH * 0.72, size, rowH * 0.46);

    // Strip backing band (top uncut glue portion)
    ctx.fillStyle = `rgb(${clampByte(rgb.r * 0.92)}, ${clampByte(rgb.g * 0.92)}, ${clampByte(rgb.b * 0.92)})`;
    ctx.fillRect(0, yBase, size, rowH * 0.35);

    bCtx.fillStyle = '#6c6c6c';
    bCtx.fillRect(0, yBase, size, rowH * 0.3);

    // Individual hand-cut rectangular crepe fringe tabs
    let x = -4;
    while (x < size + 8) {
      const tabW = 14 + rng() * 14;
      const tabH = rowH * (0.86 + rng() * 0.24);
      const jitterY = (rng() - 0.5) * 3.2;
      const shade = 0.89 + rng() * 0.22;

      const r = clampByte(rgb.r * shade);
      const g = clampByte(rgb.g * shade);
      const b = clampByte(rgb.b * shade);

      // Tab shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.fillRect(x + 1.5, yBase + jitterY + 2.2, tabW - 1.5, tabH);

      // Tab body
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(x, yBase + jitterY, tabW - 1.5, tabH);

      // Subtle highlight along bottom curled edge of paper
      ctx.fillStyle = 'rgba(255, 255, 255, 0.13)';
      ctx.fillRect(x, yBase + jitterY + tabH - 2.2, tabW - 1.5, 2.2);

      // Fine vertical crepe crinkle fibers
      const crinkles = 3;
      for (let c = 0; c < crinkles; c++) {
        const cx = x + (tabW * (c + 0.5)) / crinkles;
        ctx.fillStyle = c % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';
        ctx.fillRect(cx, yBase + jitterY, 1.2, tabH);
      }

      // Bump height: brighter toward the curled flap tip, dark in slit gaps
      const bGrad = bCtx.createLinearGradient(0, yBase + jitterY, 0, yBase + jitterY + tabH);
      bGrad.addColorStop(0, '#787878');
      bGrad.addColorStop(0.7, '#d8d8d8');
      bGrad.addColorStop(1, '#ffffff');
      bCtx.fillStyle = bGrad;
      bCtx.fillRect(x + 0.5, yBase + jitterY, tabW - 2.5, tabH - 1);

      // Dark slit between adjacent fringe cuts
      bCtx.fillStyle = '#181818';
      bCtx.fillRect(x + tabW - 2, yBase + jitterY + rowH * 0.22, 2.2, tabH);

      x += tabW;
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = 4;

  return { map, bumpMap };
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

  const { map, bumpMap } = createCrepeMaps(colors, { rows, seed });
  map.repeat.set(rx, ry);
  bumpMap.repeat.set(rx, ry);

  const mat = new THREE.MeshStandardMaterial({
    map,
    bumpMap,
    bumpScale: 0.048,
    roughness: metallic ? 0.34 : 0.86,
    metalness: metallic ? 0.45 : 0.03,
  });

  materialCache.set(key, mat);
  return mat;
}
