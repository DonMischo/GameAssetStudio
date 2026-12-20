// Fills: patterns, shapes-inside-shapes, and uploaded pictures, baked into
// small textures that are mapped onto the shape (UV = outline x/y).
// Pictures only ever come from the document's `assets` (uploaded + re-encoded
// data URLs). Nothing here ever loads a remote URL.

import * as THREE from 'three';
import { outlineFor } from '../core/catalog';
import { compileGradient, firstColor, isGradient, normalizeHex } from '../core/color';
import type { Rgb } from '../core/color';
import type { ParamValue } from '../core/types';

const SIZE = 512;
const base = new Map<string, THREE.Texture>();

/** Text that changes whenever the fill color (plain or gradient) changes. */
const colorKey = (v: ParamValue | undefined) => (isGradient(v) ? JSON.stringify(v) : (normalizeHex(v) ?? '#ff3d6e'));

const num = (v: ParamValue | undefined, d: number) => (typeof v === 'number' ? v : d);
const str = (v: ParamValue | undefined, d: string) => (typeof v === 'string' ? v : d);

/** Empty string = plain fill (no texture). Changes whenever the baked texture would change. */
export function fillSig(p: Record<string, ParamValue>, assets: Record<string, string>): string {
  const fill = str(p.fill, 'solid');
  if (fill === 'solid' || str(p.look, 'glow') === 'wire') return '';
  if (fill === 'image') {
    const id = str(p.fillImage, '');
    return assets[id] ? `image:${id}:${assets[id].length}` : '';
  }
  const col = colorKey(p.fillColor);
  const n = Math.max(1, Math.min(16, Math.round(num(p.fillCount, 4))));
  if (fill === 'gradient') return `gradient:${col}`;
  if (fill === 'shape') return `shape:${col}:${n}:${str(p.fillShape, 'star')}`;
  return `${fill}:${col}:${n}`;
}

function hex(c: string): [number, number, number] {
  const v = parseInt(c.replace('#', ''), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
/** Repeating value noise (so a scrolling fill never shows a seam). */
function tileNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const h = (a: number, b: number) => {
    let k = (((a % period) + period) % period) * 374761393 + (((b % period) + period) % period) * 668265263 + seed * 1442695041;
    k = (k ^ (k >>> 13)) * 1274126177; k ^= k >>> 16;
    return (k >>> 0) / 4294967295;
  };
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v;
}
const clouds = (u: number, v: number, cells: number) => {
  let s = 0, amp = 0.5, tot = 0, c = cells;
  for (let o = 0; o < 4; o++) { s += amp * tileNoise(u * c, v * c, c, 7 + o); tot += amp; amp *= 0.5; c *= 2; }
  return s / tot;
};
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Position 0..1 across the square texture in the gradient's direction. */
const along = (u: number, v: number, angle: number) => {
  const a = (angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return ((u - 0.5) * c + (v - 0.5) * s) / (Math.abs(c) + Math.abs(s)) + 0.5;
};

function bakePixels(fill: string, value: ParamValue | undefined, n: number): HTMLCanvasElement {
  const grad = isGradient(value) ? compileGradient(value) : null;
  const col = hex(firstColor(value, '#ff3d6e'));
  const gc: Rgb = [1, 1, 1];
  const cvs = document.createElement('canvas');
  cvs.width = cvs.height = SIZE;
  const g = cvs.getContext('2d')!;
  const img = g.createImageData(SIZE, SIZE);
  const d = img.data;
  for (let j = 0; j < SIZE; j++) {
    const v = 1 - j / SIZE;
    for (let i = 0; i < SIZE; i++) {
      const u = i / SIZE;
      let m = 0; // 0 = base (white), 1 = fill color
      switch (fill) {
        case 'stripes': { const f = ((u + v) * n) % 1; m = sm(0.0, 0.02, f) * (1 - sm(0.5, 0.52, f)); break; }
        case 'dots': {
          const fx = (u * n) % 1 - 0.5, fy = (v * n) % 1 - 0.5;
          m = 1 - sm(0.27, 0.31, Math.hypot(fx, fy)); break;
        }
        case 'checker': { m = (Math.floor(u * n * 2) + Math.floor(v * n * 2)) % 2 === 0 ? 0 : 1; break; }
        case 'gradient': m = grad ? 1 : v; break;
        case 'soft': { const dd = Math.min(1, Math.hypot(u - 0.5, v - 0.5) * 2); m = Math.pow(1 - sm(0, 1, dd), 1.4); break; }
        case 'noise': m = sm(0.3, 0.72, clouds(u, v, Math.max(2, n * 2))); break;
      }
      let r = col[0], g = col[1], b = col[2];
      if (grad) { grad.at(along(u, v, grad.angle), gc); r = gc[0] * 255; g = gc[1] * 255; b = gc[2] * 255; }
      const k = (j * SIZE + i) * 4;
      if (fill === 'soft' || fill === 'noise') { d[k] = r; d[k + 1] = g; d[k + 2] = b; d[k + 3] = Math.round(m * 255); } // see-through edges
      else { d[k] = 255 + (r - 255) * m; d[k + 1] = 255 + (g - 255) * m; d[k + 2] = 255 + (b - 255) * m; d[k + 3] = 255; }
    }
  }
  g.putImageData(img, 0, 0);
  return cvs;
}

function bakeShapes(shape: string, value: ParamValue | undefined, n: number): HTMLCanvasElement {
  const cvs = document.createElement('canvas');
  cvs.width = cvs.height = SIZE;
  const g = cvs.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, SIZE, SIZE);
  if (isGradient(value)) {
    const a = (value.angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), half = ((Math.abs(c) + Math.abs(s)) * SIZE) / 2;
    const lg = g.createLinearGradient(SIZE / 2 - c * half, SIZE / 2 + s * half, SIZE / 2 + c * half, SIZE / 2 - s * half);
    value.stops.forEach((st, i) => lg.addColorStop(i / (value.stops.length - 1), st));
    g.fillStyle = lg;
  } else g.fillStyle = firstColor(value, '#ff3d6e');
  const o = outlineFor(shape, shape === 'polygon' ? { sides: 6 } : {}) ?? outlineFor('circle', {})!;
  const cell = SIZE / n;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const cx = (c + 0.5) * cell, cy = (r + 0.5) * cell, s = cell * 0.78;
      const path = new Path2D();
      const draw = (pts: [number, number][]) => pts.forEach(([x, y], i) => (i ? path.lineTo(cx + x * s, cy - y * s) : path.moveTo(cx + x * s, cy - y * s)));
      draw(o.outer); path.closePath();
      for (const h of o.holes ?? []) { draw(h); path.closePath(); }
      g.fill(path, 'evenodd');
    }
  }
  return cvs;
}

function baseTexture(sig: string, p: Record<string, ParamValue>, assets: Record<string, string>): THREE.Texture | null {
  const hit = base.get(sig);
  if (hit) return hit;
  const [fill] = sig.split(':');
  let tex: THREE.Texture;
  if (fill === 'image') return null; // pictures get their own texture per layer (see makeFillTexture)
  if (fill === 'shape') {
    tex = new THREE.CanvasTexture(bakeShapes(str(p.fillShape, 'star'), p.fillColor, Math.max(1, Math.min(16, Math.round(num(p.fillCount, 4))))));
  } else {
    tex = new THREE.CanvasTexture(bakePixels(fill, p.fillColor, Math.max(1, Math.min(16, Math.round(num(p.fillCount, 4))))));
  }
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  if (base.size > 40) { for (const t of base.values()) t.dispose(); base.clear(); }
  base.set(sig, tex);
  return tex;
}

/** A private copy per layer (so each can scroll on its own) that shares the baked pixels. */
export function makeFillTexture(p: Record<string, ParamValue>, assets: Record<string, string>): { sig: string; tex: THREE.Texture | null } {
  const sig = fillSig(p, assets);
  if (!sig) return { sig, tex: null };
  if (sig.startsWith('image:')) {
    const tex = new THREE.Texture();
    const img = new Image();
    img.onload = () => { tex.image = img; tex.needsUpdate = true; };
    img.src = assets[str(p.fillImage, '')]; // an uploaded, validated data URL
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return { sig, tex };
  }
  const b = baseTexture(sig, p, assets);
  if (!b) return { sig, tex: null };
  const t = b.clone();
  t.needsUpdate = true;
  return { sig, tex: t };
}
