// The brain as a smooth, solid model, for before its dots are explained
// (explain.ts). Its points are spread into a small shaded picture, which
// brainScene.ts stretches over the page.

import { smoothstep } from './brain';

/** The points as they're seen on the page. `cell` is under 0 for hidden ones. */
export type SeenPoints = {
  count: number;
  cell: Int32Array;
  x: Float32Array;
  y: Float32Array;
  depth: Float32Array;
  /** How much each surface falls away per px across, being seen at an angle. */
  slope: Float32Array;
  lit: Float32Array;
};

export type Shaded = {
  /** Top left on the page, px. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** 0 to 255, row by row. */
  alpha: Uint8ClampedArray;
};

/** How strongly each amount of light is drawn, from 0 to 1 in 255 steps. */
const INK_FOR_LIGHT = Float32Array.from({ length: 256 }, (_, i) => 0.1 + 0.9 * (i / 255) ** 0.7);

/** Room around the model, in pixels of the picture, for its soft edge. */
const MARGIN = 6;

/** Averages each value with its neighbours, in 3s, across and then down. */
function soften(a: Float32Array, spare: Float32Array, width: number, height: number) {
  const n = width * height;
  for (let k = 1; k < n - 1; k++) spare[k] = (a[k - 1] + a[k] + a[k + 1]) / 3;
  for (let k = width; k < n - width; k++) a[k] = (spare[k - width] + spare[k] + spare[k + width]) / 3;
}

/** Makes the shader. It keeps its buffers from one frame to the next. */
export function createSurface() {
  let near = new Float32Array(0);
  let light = new Float32Array(0);
  let weight = new Float32Array(0);
  let spare = new Float32Array(0);
  let alpha = new Uint8ClampedArray(0);
  let seen = new Int32Array(0); // the points that aren't hidden...
  let at = new Int32Array(0); // ...and the pixel each one is in

  /** `pixel` is how many px of the page one pixel of the picture covers. */
  return function shade(points: SeenPoints, pixel: number): Shaded | null {
    if (seen.length < points.count) {
      seen = new Int32Array(points.count);
      at = new Int32Array(points.count);
    }
    let shown = 0;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < points.count; i++) {
      if (points.cell[i] < 0) continue;
      seen[shown++] = i;
      const x = points.x[i];
      const y = points.y[i];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    if (x1 < x0) return null;
    x0 -= MARGIN * pixel;
    y0 -= MARGIN * pixel;
    const width = Math.ceil((x1 - x0) / pixel) + MARGIN;
    const height = Math.ceil((y1 - y0) / pixel) + MARGIN;
    const n = width * height;
    if (near.length < n) {
      near = new Float32Array(n);
      light = new Float32Array(n);
      weight = new Float32Array(n);
      spare = new Float32Array(n);
      alpha = new Uint8ClampedArray(n);
    }

    // The front-most depth in and around each pixel.
    spare.fill(-9, 0, n);
    for (let s = 0; s < shown; s++) {
      const i = seen[s];
      const k = Math.floor((points.y[i] - y0) / pixel) * width + Math.floor((points.x[i] - x0) / pixel);
      at[s] = k;
      if (points.depth[i] > spare[k]) spare[k] = points.depth[i];
    }
    for (let k = 1; k < n - 1; k++) {
      const side = spare[k - 1] > spare[k + 1] ? spare[k - 1] : spare[k + 1];
      near[k] = spare[k] > side ? spare[k] : side;
    }
    for (let k = width; k < n - width; k++) {
      const side = near[k - width] > near[k + width] ? near[k - width] : near[k + width];
      spare[k] = near[k] > side ? near[k] : side;
    }

    // Points are packed tighter in some places, so light is averaged, not added.
    light.fill(0, 0, n);
    weight.fill(0, 0, n);
    for (let s = 0; s < shown; s++) {
      const i = seen[s];
      const k = at[s];
      if (points.depth[i] < spare[k] - 0.04 - Math.min(0.3, points.slope[i] * pixel * 2)) continue;
      light[k] += points.lit[i];
      weight[k]++;
    }
    for (let pass = 0; pass < 2; pass++) {
      soften(light, spare, width, height);
      soften(weight, spare, width, height);
    }

    // That spread it a little past its edge, so trim it back, softly.
    for (let k = 0; k < n; k++) {
      const solid = weight[k] > 1e-4;
      light[k] = solid ? light[k] / weight[k] : 0;
      weight[k] = solid ? 1 : 0;
    }
    soften(weight, spare, width, height);
    soften(weight, spare, width, height);
    for (let k = 0; k < n; k++) {
      const edge = weight[k];
      if (edge <= 0.6) alpha[k] = 0;
      else alpha[k] = 255 * (edge > 0.98 ? 1 : smoothstep(0.6, 0.98, edge)) * INK_FOR_LIGHT[(light[k] * 255) | 0];
    }
    return { x: x0, y: y0, width, height, alpha };
  };
}
