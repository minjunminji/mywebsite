// The brain before it's one shape: the squashed spheres it's made from, and how
// they slide together and melt. Only used to explain it (explain.ts).

import {
  HEMISPHERE_CENTER,
  MAIN,
  STEM,
  TEMPORAL,
  foldLift,
  smoothstep,
  spread,
  type Brain,
  type Cloud,
  type Vec3,
} from './brain';

/** Points on each of the two side spheres, which the finished brain doesn't need. */
const SIDE = 14000;
/** How far each piece starts from its place. The sides are mirrored. */
const SIDE_OUT: Vec3 = [0.5, -0.26, 0.16];
const BACK_OUT: Vec3 = [0, -0.2, -0.42];
const STEM_OUT: Vec3 = [0, -0.1, 0]; // its open top stays hidden behind the others
/** The pieces finish sliding here, and start melting a little before. */
const SLID = 0.65;
const MELTING = 0.5;

export type Pieces = {
  cloud: Cloud;
  /** Moves the pieces from apart (0) to together and melted (1). */
  assemble: (together: number) => void;
};

/** How many points the pieces have between them. */
export const pieceCount = (brain: Brain) => brain.count + SIDE * 2;

function* buildPieces(brain: Brain): Generator<void, Pieces> {
  const count = pieceCount(brain);
  const array = () => new Float32Array(count);
  const cloud: Cloud = {
    count,
    x: array(),
    y: array(),
    z: array(),
    nx: array(),
    ny: array(),
    nz: array(),
    fold: array().fill(1), // smooth all over
  };

  // The big sphere, found by going from the middle of the half in the same
  // directions as the brain's own points. Each one then has somewhere to melt to.
  const half = brain.cortex / 2;
  const big = new Float32Array(half * 6);
  const melted = new Float32Array(half * 6); // the brain without its folds
  const from = HEMISPHERE_CENTER.map((v, i) => (v - MAIN.at[i]) / MAIN.reach[i]);
  for (let i = 0; i < half; i++) {
    if (i % 512 === 0) yield;
    const d = spread(i, half).map((v, k) => v / MAIN.reach[k]);
    const a = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    const b = from[0] * d[0] + from[1] * d[1] + from[2] * d[2];
    const c = from[0] * from[0] + from[1] * from[1] + from[2] * from[2] - 1;
    const t = (-b + Math.sqrt(b * b - a * c)) / a;
    const unit = from.map((v, k) => v + d[k] * t);
    const normal = unit.map((v, k) => v / MAIN.reach[k]);
    const l = Math.hypot(...normal);
    for (let k = 0; k < 3; k++) {
      big[i * 6 + k] = MAIN.at[k] + unit[k] * MAIN.reach[k];
      big[i * 6 + 3 + k] = normal[k] / l;
    }
    const r = i * 2;
    const smooth = foldLift(brain.fold[r], 1);
    melted[i * 6] = brain.x[r] + brain.nx[r] * smooth;
    melted[i * 6 + 1] = brain.y[r] + brain.ny[r] * smooth;
    melted[i * 6 + 2] = brain.z[r] + brain.nz[r] * smooth;
    melted[i * 6 + 3] = brain.nx[r];
    melted[i * 6 + 4] = brain.ny[r];
    melted[i * 6 + 5] = brain.nz[r];
  }

  const side = new Float32Array(SIDE * 3);
  const cos = Math.cos(TEMPORAL.tilt);
  const sin = Math.sin(TEMPORAL.tilt);
  const tilted = ([x, y, z]: Vec3): Vec3 => [x, cos * y - sin * z, sin * y + cos * z];
  for (let i = 0; i < SIDE; i++) {
    if (i % 512 === 0) yield;
    const d = spread(i, SIDE);
    const [rx, ry, rz] = TEMPORAL.reach;
    const at = tilted([d[0] * rx, d[1] * ry, d[2] * rz]);
    const normal = tilted([d[0] / rx, d[1] / ry, d[2] / rz]);
    const l = Math.hypot(...normal);
    for (let k = 0; k < 3; k++) side[i * 3 + k] = TEMPORAL.at[k] + at[k];
    for (const mirror of [0, 1]) {
      const n = brain.count + i * 2 + mirror;
      cloud.nx[n] = ((mirror ? -1 : 1) * normal[0]) / l;
      cloud.ny[n] = normal[1] / l;
      cloud.nz[n] = normal[2] / l;
    }
  }

  let now = -1;
  function assemble(together: number) {
    if (together === now) return;
    now = together;
    const out = 1 - smoothstep(0, SLID, together);
    const melt = smoothstep(MELTING, 1, together);

    for (let i = 0; i < half; i++) {
      const r = i * 2;
      const b = i * 6;
      const x = big[b] + (melted[b] - big[b]) * melt;
      const y = big[b + 1] + (melted[b + 1] - big[b + 1]) * melt;
      const z = big[b + 2] + (melted[b + 2] - big[b + 2]) * melt;
      const nx = big[b + 3] + (melted[b + 3] - big[b + 3]) * melt;
      const ny = big[b + 4] + (melted[b + 4] - big[b + 4]) * melt;
      const nz = big[b + 5] + (melted[b + 5] - big[b + 5]) * melt;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; // much faster than hypot
      cloud.x[r] = x;
      cloud.x[r + 1] = -x;
      cloud.y[r] = cloud.y[r + 1] = y;
      cloud.z[r] = cloud.z[r + 1] = z;
      cloud.nx[r] = nx / l;
      cloud.nx[r + 1] = -nx / l;
      cloud.ny[r] = cloud.ny[r + 1] = ny / l;
      cloud.nz[r] = cloud.nz[r + 1] = nz / l;
    }

    // The one at the back and the stem only slide.
    for (let i = brain.cortex; i < brain.count; i++) {
      const way = i < brain.count - STEM ? BACK_OUT : STEM_OUT;
      cloud.x[i] = brain.x[i] + way[0] * out;
      cloud.y[i] = brain.y[i] + way[1] * out;
      cloud.z[i] = brain.z[i] + way[2] * out;
      cloud.nx[i] = brain.nx[i];
      cloud.ny[i] = brain.ny[i];
      cloud.nz[i] = brain.nz[i];
    }

    for (let i = 0; i < SIDE; i++) {
      const r = brain.count + i * 2;
      const x = side[i * 3] + SIDE_OUT[0] * out;
      cloud.x[r] = x;
      cloud.x[r + 1] = -x;
      cloud.y[r] = cloud.y[r + 1] = side[i * 3 + 1] + SIDE_OUT[1] * out;
      cloud.z[r] = cloud.z[r + 1] = side[i * 3 + 2] + SIDE_OUT[2] * out;
    }
  }

  return { cloud, assemble };
}

/** The entrance gives us time to prepare the explainer off the animation path. */
export function preparePieces(brain: Brain) {
  const steps = buildPieces(brain);
  let result: Pieces | undefined;
  let timer = 0;
  function advance(budget: number) {
    const until = performance.now() + budget;
    while (!result) {
      const step = steps.next();
      if (step.done) result = step.value;
      if (performance.now() >= until) break;
    }
  }
  function slice() {
    advance(2);
    if (!result) timer = window.setTimeout(slice, 16);
  }
  return {
    warm() {
      if (!result && !timer) timer = window.setTimeout(slice, 0);
    },
    get() {
      if (!result) advance(Infinity);
      return result!;
    },
    cancel() {
      window.clearTimeout(timer);
      timer = 0;
    },
  };
}

export function createPieces(brain: Brain): Pieces {
  return preparePieces(brain).get();
}
