// color.ts
// Pixel sampling + color formatting for reference points.

import { toolState } from './state/state.svelte';

export type ColorFormat = 'hex' | 'rgb' | 'hsl' | 'ryb';

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  /** Alpha, 0–255 (same scale as ImageData). */
  a: number;
}

let scratchCanvas: HTMLCanvasElement | null = null;
let scratchCtx: CanvasRenderingContext2D | null = null;

function getScratchContext(): CanvasRenderingContext2D | null {
  if (scratchCtx) return scratchCtx;

  if (!scratchCanvas) {
    scratchCanvas = document.createElement('canvas');
    scratchCanvas.width = 1;
    scratchCanvas.height = 1;
    scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  }

  return scratchCtx;
}

/**
 * Reads the exact image pixel at an ORIGINAL-image coordinate.
 * Reference objects store their points in original image space, so this
 * works regardless of rotation/flip and stays valid while dragging.
 */
export function sampleColorAtOriginal(x: number, y: number): RgbaColor | null {
  const img = toolState.file.image;
  if (!img) return null;

  const px = Math.floor(x);
  const py = Math.floor(y);

  if (
    !Number.isFinite(px) ||
    !Number.isFinite(py) ||
    px < 0 ||
    py < 0 ||
    px >= img.naturalWidth ||
    py >= img.naturalHeight
  ) {
    return null;
  }

  const ctx = getScratchContext();
  if (!ctx) return null;

  try {
    ctx.clearRect(0, 0, 1, 1);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, px, py, 1, 1, 0, 0, 1, 1);

    const data = ctx.getImageData(0, 0, 1, 1).data;

    return { r: data[0], g: data[1], b: data[2], a: data[3] };
  } catch {
    // Tainted canvas or unsupported source: simply omit the swatch.
    return null;
  }
}

function hex(n: number): string {
  return Math.round(n).toString(16).padStart(2, '0');
}

function alphaFraction(a: number): string {
  const value = Math.round((a / 255) * 100) / 100;
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function rgbToHsl(c: RgbaColor): { h: number; s: number; l: number } {
  const r = c.r / 255;
  const g = c.g / 255;
  const b = c.b / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;

  if (max === min) {
    return { h: 0, s: 0, l: Math.round(l * 100) };
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

  let h: number;
  if (max === r) {
    h = (g - b) / d + (g < b ? 6 : 0);
  } else if (max === g) {
    h = (b - r) / d + 2;
  } else {
    h = (r - g) / d + 4;
  }

  return {
    h: Math.round(h * 60),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export interface PaintMix {
  blanco: number;
  amarillo: number;
  rojo: number;
  azul: number;
}

/**
 * Approximate RYB paint mix. The returned percentages add up to 100 and are
 * meant as a guide for acrylic mixing, not as an exact pigment recipe.
 */
export function rgbToPaintMixChromaticGray(
  r255: number,
  g255: number,
  b255: number,
): PaintMix {
  const r0 = r255 / 255;
  const g0 = g255 / 255;
  const b0 = b255 / 255;

  const w = Math.min(r0, g0, b0);
  const maxVal = Math.max(r0, g0, b0);
  const k = 1 - maxVal; // Oscuridad que reasignamos
  const c = maxVal - w; // Qué tan saturado/vivo es el color (0 = gris puro, 1 = puro)

  // Qué tanto del color cromático viene de un gris equilibrado vs. RYB puro
  // Cuando c es bajo (gris), chromaticBlend se acerca a 1
  const chromaticBlend = 1 - c;

  let yRaw = 0;
  let rRaw = 0;
  let bRaw = 0;

  if (c > 0) {
    let rPure = r0 - w;
    let gPure = g0 - w;
    let bPure = b0 - w;

    const yellow = Math.min(rPure, gPure);
    rPure -= yellow;
    gPure -= yellow;

    if (bPure > 0 && gPure > 0) {
      bPure /= 2;
      gPure /= 2;
    }

    const yRyb = yellow + gPure;
    const bRyb = bPure + gPure;
    const rRyb = rPure;

    const sumRyb = yRyb + rRyb + bRyb || 1;
    const yNorm = yRyb / sumRyb;
    const rNorm = rRyb / sumRyb;
    const bNorm = bRyb / sumRyb;

    // Mezcla entre RYB puro y gris cromático (1/3 de cada primario)
    yRaw = (1 - chromaticBlend) * yNorm + chromaticBlend * (1 / 3);
    rRaw = (1 - chromaticBlend) * rNorm + chromaticBlend * (1 / 3);
    bRaw = (1 - chromaticBlend) * bNorm + chromaticBlend * (1 / 3);
  } else {
    // Gris neutro puro: partes iguales de los 3 primarios
    yRaw = 1 / 3;
    rRaw = 1 / 3;
    bRaw = 1 / 3;
  }

  // Normalizamos los 3 primarios y les asignamos pureza + oscuridad absorbida
  const sumPrim = yRaw + rRaw + bRaw || 1;
  const totalColorMass = c + k;

  const y = totalColorMass * (yRaw / sumPrim);
  const r = totalColorMass * (rRaw / sumPrim);
  const b = totalColorMass * (bRaw / sumPrim);

  const round2 = (n: number) => Math.round(n * 10000) / 100;

  return {
    blanco: round2(w),
    amarillo: round2(y),
    rojo: round2(r),
    azul: round2(b),
  };
}

function formatPaintMix(mix: PaintMix): string {
  return (
    `Blanco ${mix.blanco}% · Amarillo ${mix.amarillo}% · ` +
    `Rojo ${mix.rojo}% · Azul ${mix.azul}%`
  );
}

/** CSS color string usable by the swatch (keeps alpha). */
export function toCssColor(c: RgbaColor): string {
  if (c.a >= 255) {
    return `rgb(${c.r}, ${c.g}, ${c.b})`;
  }

  return `rgba(${c.r}, ${c.g}, ${c.b}, ${alphaFraction(c.a)})`;
}

/** The text copied to the clipboard / shown next to the swatch. */
export function formatColor(c: RgbaColor, format: ColorFormat): string {
  switch (format) {
    case 'hex': {
      const base = `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`;
      return c.a < 255 ? `${base}${hex(c.a)}` : base;
    }

    case 'rgb':
      return `rgb(${c.r}, ${c.g}, ${c.b})`;

    case 'hsl': {
      const { h, s, l } = rgbToHsl(c);
      return `hsl(${h}, ${s}%, ${l}%)`;
    }

    case 'ryb': {
      const mix = rgbToPaintMixChromaticGray(c.r, c.g, c.b);
      return `Aprox RYB — ${formatPaintMix(mix)} (aproximación)`;
    }
  }
}
