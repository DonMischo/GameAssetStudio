// Deterministic randomness + smooth noise. Everything in Sparkloom is a pure
// function of time and a seed, so scrubbing, exporting and tests all agree.

/** Fast 32-bit integer hash -> [0,1). */
export function hash01(a: number, b = 0, c = 0): number {
  let h = (a | 0) * 374761393 + (b | 0) * 668265263 + (c | 0) * 2147483647;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return ((h >>> 0) % 1048576) / 1048576;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lat = (x: number, y = 0, z = 0) => hash01(x, y, z) * 2 - 1;

/** Smooth value noise in [-1,1]. */
export function noise3(x: number, y = 0, z = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = fade(xf), v = fade(yf), w = fade(zf);
  const n000 = lat(xi, yi, zi), n100 = lat(xi + 1, yi, zi);
  const n010 = lat(xi, yi + 1, zi), n110 = lat(xi + 1, yi + 1, zi);
  const n001 = lat(xi, yi, zi + 1), n101 = lat(xi + 1, yi, zi + 1);
  const n011 = lat(xi, yi + 1, zi + 1), n111 = lat(xi + 1, yi + 1, zi + 1);
  return lerp(
    lerp(lerp(n000, n100, u), lerp(n010, n110, u), v),
    lerp(lerp(n001, n101, u), lerp(n011, n111, u), v),
    w,
  );
}
