import type { CustomPinataData, CustomPinataShape } from '../../../shared/types';

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function colorSaturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

/** Extracts 4-5 vibrant dominant colors from an image canvas for piñata sides & streamers */
function extractVibrantPalette(ctx: CanvasRenderingContext2D, w: number, h: number): string[] {
  const { data } = ctx.getImageData(0, 0, w, h);
  const buckets = new Map<string, { r: number; g: number; b: number; count: number; score: number }>();

  const step = 6;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      const a = data[i + 3];
      if (a < 140) continue;

      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Ignore near-pure white or near-black background pixels
      if (lum > 240 || lum < 18) continue;

      const qR = Math.round(r / 32) * 32;
      const qG = Math.round(g / 32) * 32;
      const qB = Math.round(b / 32) * 32;
      const key = `${qR},${qG},${qB}`;
      const sat = colorSaturation(r, g, b);
      const entry = buckets.get(key) ?? { r: 0, g: 0, b: 0, count: 0, score: 0 };
      entry.r += r;
      entry.g += g;
      entry.b += b;
      entry.count += 1;
      entry.score += 1 + sat * 2.2;
      buckets.set(key, entry);
    }
  }

  const sorted = [...buckets.values()].sort((a, b) => b.score - a.score);
  const picked: Array<{ r: number; g: number; b: number }> = [];

  for (const item of sorted) {
    const avg = {
      r: item.r / item.count,
      g: item.g / item.count,
      b: item.b / item.count,
    };
    const isDistinct = picked.every((p) => {
      const dist = Math.hypot(p.r - avg.r, p.g - avg.g, p.b - avg.b);
      return dist > 58;
    });
    if (isDistinct) {
      picked.push(avg);
      if (picked.length >= 5) break;
    }
  }

  const fallback = ['#F24E1E', '#FF7262', '#A259FF', '#1ABCFE', '#0ACF83'];
  const hexes = picked.map((p) => rgbToHex(p.r, p.g, p.b));
  while (hexes.length < 4) {
    hexes.push(fallback[hexes.length % fallback.length]);
  }
  return hexes;
}

/** Applies a subtle artisanal horizontal crepe-paper fringe overlay onto the user's photo */
function applyCrepePaperFilter(ctx: CanvasRenderingContext2D, size: number, intensity: number): void {
  if (intensity <= 0.02) return;

  const rows = 26;
  const rowH = size / rows;

  ctx.save();
  for (let row = 0; row < rows; row++) {
    const y = row * rowH;
    // Horizontal shingle shadow
    ctx.fillStyle = `rgba(18, 8, 28, ${(0.22 * intensity).toFixed(3)})`;
    ctx.fillRect(0, y + rowH - 2.4, size, 2.4);

    // Subtle top edge highlight
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.12 * intensity).toFixed(3)})`;
    ctx.fillRect(0, y, size, 1.4);

    // Vertical scissor-cut fringe slits
    ctx.fillStyle = `rgba(12, 6, 20, ${(0.16 * intensity).toFixed(3)})`;
    for (let x = (row % 2) * 9; x < size; x += 18) {
      ctx.fillRect(x, y + rowH * 0.28, 1.2, rowH * 0.72);
    }
  }
  ctx.restore();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Converts any uploaded reference image (or AI-stylized result) into a ready-to-render
 * 3D drum/silhouette piñata payload with extracted palette and crepe texture overlay.
 */
export async function buildCustomPinataFromImage(
  sourceDataUrl: string,
  options?: {
    shape?: CustomPinataShape;
    crepeIntensity?: number;
    label?: string;
  },
): Promise<CustomPinataData> {
  const shape = options?.shape ?? 'drum';
  const crepeIntensity = options?.crepeIntensity ?? 0.65;
  const label = options?.label ?? 'Mi Piñata';

  const img = await loadImage(sourceDataUrl);
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Fit-cover center crop into square canvas
  const scale = Math.max(size / img.width, size / img.height);
  const drawW = img.width * scale;
  const drawH = img.height * scale;
  const offsetX = (size - drawW) / 2;
  const offsetY = (size - drawH) / 2;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

  const palette = extractVibrantPalette(ctx, size, size);
  applyCrepePaperFilter(ctx, size, crepeIntensity);

  // Compress nicely so Socket.IO broadcast stays super fast
  const imageDataUrl = canvas.toDataURL('image/jpeg', 0.86);

  return {
    imageDataUrl,
    palette,
    shape,
    crepeIntensity,
    label,
  };
}
