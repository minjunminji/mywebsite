// The brain itself: a cloud of points with normals and a fold depth, built once
// from pure maths. No React and no canvas here; brainScene.ts turns it and
// reads it onto the dot grid.
//
// Axes: x is the visitor's right, y up, z the front of the head. One unit is
// roughly half the brain's length.

export type Vec3 = readonly [number, number, number];
/** A point on the surface and its outward normal: x, y, z, nx, ny, nz. */
export type SurfacePoint = readonly [number, number, number, number, number, number];

/** Points with normals, and how deep in a fold each one is. */
export type Cloud = {
  count: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  nx: Float32Array;
  ny: Float32Array;
  nz: Float32Array;
  /** 0 at the bottom of a groove, 1 on top of a ridge. */
  fold: Float32Array;
};

export type Brain = Cloud & {
  /** The first this many points are the two halves, right and left by turns. */
  cortex: number;
  /** `fold` (0 to 255) as it stood after each round of growing, for the points
   *  of one half: all of round 0, then all of round 1, and so on. */
  rounds: Uint8Array;
};

/** Spacing from one ridge to the next, in brain units. */
const FOLD_SIZE = 0.2;
const COARSE = 7000;
const FINE = 52000;
const CEREBELLUM = 16000;
export const STEM = 5000;

/* The squashed spheres it's made from: their middles, and how far they reach
   along each axis. */
export const MAIN = { at: [0, 0.06, 0], reach: [0.73, 0.61, 0.98] } as const;
/** Tilted this much, nose down. */
export const TEMPORAL = { at: [0.45, -0.3, 0.14], reach: [0.27, 0.215, 0.53], tilt: 0.2 } as const;
/** How many times the folds are sharpened. */
export const FOLD_ROUNDS = 14;
/** How far a groove sinks below the surface. */
const FOLD_SINK = 0.03;
const GOLDEN_ANGLE = 2.399963229728653;

export const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** A seeded random stream, so the brain and the dots are the same every visit. */
export function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---- Shape: signed distances ------------------------------------------- */

function ellipsoid(x: number, y: number, z: number, a: number, b: number, c: number) {
  const k0 = Math.hypot(x / a, y / b, z / c);
  const k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c));
  return k1 < 1e-6 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
}
const smoothMin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smoothMax = (a: number, b: number, k: number) => -smoothMin(-a, -b, k);

/** Frontal, parietal and occipital in one: widest just behind the middle, flatter underneath. */
function mainLobe(x: number, y: number, z: number) {
  const width = 1 - 0.13 * z - 0.12 * z * z;
  const d = ellipsoid(x / width, y - MAIN.at[1] - 0.03 * z, z, ...MAIN.reach);
  return smoothMax(d, -(y + 0.3 + 0.06 * z), 0.2);
}
/** The lobe tucked under the side. */
function temporalLobe(x: number, y: number, z: number) {
  const c = Math.cos(TEMPORAL.tilt);
  const s = Math.sin(TEMPORAL.tilt);
  const py = y - TEMPORAL.at[1];
  const pz = z - TEMPORAL.at[2];
  return ellipsoid(x - TEMPORAL.at[0], c * py + s * pz, -s * py + c * pz, ...TEMPORAL.reach);
}
/** The right half; the left is its mirror. */
const hemisphere = (x: number, y: number, z: number) =>
  smoothMax(smoothMin(mainLobe(x, y, z), temporalLobe(x, y, z), 0.05), 0.022 - x, 0.07);
export const HEMISPHERE_CENTER: Vec3 = [0.34, 0, 0];

/** Where a ray from the hemisphere's middle leaves its surface. */
function castHemisphere(dx: number, dy: number, dz: number): SurfacePoint {
  const [ox, oy, oz] = HEMISPHERE_CENTER;
  let near = 0;
  let far = 1.6;
  for (let i = 0; i < 18; i++) {
    const m = (near + far) / 2;
    if (hemisphere(ox + dx * m, oy + dy * m, oz + dz * m) < 0) near = m;
    else far = m;
  }
  const x = ox + dx * near;
  const y = oy + dy * near;
  const z = oz + dz * near;
  const e = 0.012;
  const nx = hemisphere(x + e, y, z) - hemisphere(x - e, y, z);
  const ny = hemisphere(x, y + e, z) - hemisphere(x, y - e, z);
  const nz = hemisphere(x, y, z + e) - hemisphere(x, y, z - e);
  const l = Math.hypot(nx, ny, nz) || 1;
  return [x, y, z, nx / l, ny / l, nz / l];
}

/** The point on the right hemisphere's surface closest in direction to `at`. */
export function surfaceToward(at: Vec3): SurfacePoint {
  const d = at.map((v, i) => v - HEMISPHERE_CENTER[i]);
  const l = Math.hypot(d[0], d[1], d[2]) || 1;
  return castHemisphere(d[0] / l, d[1] / l, d[2] / l);
}

/** The i-th of n directions spread evenly over a sphere. */
export function spread(i: number, n: number): Vec3 {
  const y = 1 - (2 * (i + 0.5)) / n;
  const r = Math.sqrt(1 - y * y);
  const a = i * GOLDEN_ANGLE;
  return [Math.cos(a) * r, y, Math.sin(a) * r];
}

/* ---- Folds -------------------------------------------------------------- */

const distSq = (p: SurfacePoint, q: SurfacePoint) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;

/** Buckets points into cubes of `cell`, to find neighbours up to `cell` away. */
function neighbours(points: readonly SurfacePoint[], cell: number) {
  const at = (v: number) => Math.floor(v / cell) + 64;
  const key = (a: number, b: number, c: number) => a * 16384 + b * 128 + c;
  const buckets = new Map<number, number[]>();
  points.forEach((p, i) => {
    const k = key(at(p[0]), at(p[1]), at(p[2]));
    const bucket = buckets.get(k);
    if (bucket) bucket.push(i);
    else buckets.set(k, [i]);
  });
  return (p: SurfacePoint, visit: (index: number) => void) => {
    const a = at(p[0]);
    const b = at(p[1]);
    const c = at(p[2]);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) buckets.get(key(a + i, b + j, c + k))?.forEach(visit);
  };
}

/**
 * Random noise that keeps being sharpened against its surroundings settles
 * into a labyrinth of even-width ridges, which is what a cortex looks like.
 * Returns -1 (groove) to 1 (ridge) per point, for the noise and each round after.
 */
function* growFolds(points: readonly SurfacePoint[]): Generator<void, Float32Array[]> {
  const n = points.length;
  const inner = FOLD_SIZE / 6.54;
  const outer = inner * 2;
  const reach = outer * 2.4;
  const near = neighbours(points, reach);
  const start = new Int32Array(n + 1);
  const index: number[] = [];
  const weight: number[] = [];
  for (let i = 0; i < n; i++) {
    const js: number[] = [];
    const as: number[] = [];
    const bs: number[] = [];
    let sumA = 0;
    let sumB = 0;
    near(points[i], (j) => {
      const d2 = distSq(points[i], points[j]);
      if (d2 > reach * reach) return;
      const a = Math.exp(-d2 / (2 * inner * inner));
      const b = Math.exp(-d2 / (2 * outer * outer));
      js.push(j);
      as.push(a);
      bs.push(b);
      sumA += a;
      sumB += b;
    });
    js.forEach((j, k) => {
      index.push(j);
      weight.push(as[k] / sumA - bs[k] / sumB);
    });
    start[i + 1] = index.length;
    if (i % 128 === 0) yield;
  }
  const idx = Int32Array.from(index);
  const w = Float32Array.from(weight);
  const random = seededRandom(11);
  const rounds = [Float32Array.from({ length: n }, () => random() * 2 - 1)];
  for (let round = 0; round < FOLD_ROUNDS; round++) {
    const u = rounds[round];
    const next = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = start[i]; k < start[i + 1]; k++) s += w[k] * u[idx[k]];
      next[i] = Math.tanh(s * 5 + 0.22); // the nudge keeps ridges wider than grooves
    }
    rounds.push(next);
    yield;
  }
  return rounds;
}

/* ---- Building ----------------------------------------------------------- */

/** Builds the brain a sliver at a time, so it can be spread over idle moments. */
export function* buildBrain(): Generator<void, Brain> {
  const coarse: SurfacePoint[] = [];
  for (let i = 0; i < COARSE; i++) {
    coarse.push(castHemisphere(...spread(i, COARSE)));
    if (i % 256 === 0) yield;
  }
  const grown = yield* growFolds(coarse);
  const near = neighbours(coarse, 0.06);

  const count = FINE * 2 + CEREBELLUM + STEM;
  const array = () => new Float32Array(count);
  const brain: Brain = {
    count,
    x: array(),
    y: array(),
    z: array(),
    nx: array(),
    ny: array(),
    nz: array(),
    fold: array(),
    cortex: FINE * 2,
    rounds: new Uint8Array(FINE * grown.length),
  };
  let n = 0;
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, fold: number) => {
    brain.x[n] = x;
    brain.y[n] = y;
    brain.z[n] = z;
    brain.nx[n] = nx;
    brain.ny[n] = ny;
    brain.nz[n] = nz;
    brain.fold[n++] = fold;
  };

  const sums = new Float64Array(grown.length);
  for (let i = 0; i < FINE; i++) {
    const p = castHemisphere(...spread(i, FINE));
    const [px, py, pz, nx, ny, nz] = p;
    sums.fill(0);
    let total = 0;
    near(p, (j) => {
      const k = Math.exp(-distSq(p, coarse[j]) / 0.0005);
      for (let r = 0; r < sums.length; r++) sums[r] += k * grown[r][j];
      total += k;
    });
    // The long groove above the temporal lobe, where the two shapes meet.
    const gap = Math.abs(mainLobe(px, py, pz) - temporalLobe(px, py, pz));
    const crease = py < 0.12 && px > 0.2 ? Math.exp(-((gap / 0.035) ** 2)) : 0;
    const foldAfter = (round: number) => smoothstep(-0.7, 0.15, total > 1e-6 ? sums[round] / total : 0) * (1 - crease);
    for (let r = 0; r < grown.length; r++) brain.rounds[r * FINE + i] = Math.round(foldAfter(r) * 255);
    const fold = foldAfter(FOLD_ROUNDS);
    const sink = (fold - 1) * FOLD_SINK;
    const x = px + nx * sink;
    const y = py + ny * sink;
    const z = pz + nz * sink;
    put(x, y, z, nx, ny, nz, fold);
    put(-x, y, z, -nx, ny, nz, fold);
    if (i % 256 === 0) yield;
  }

  // The little ridged one at the back.
  for (let i = 0; i < CEREBELLUM; i++) {
    const [dx, dy, dz] = spread(i, CEREBELLUM);
    const [a, b, c] = [0.5, 0.25, 0.35];
    const l = Math.hypot(dx / a, dy / b, dz / c);
    const ridges = smoothstep(-0.75, 0.1, Math.sin((dy * b + 0.1 * dz * c) * 66));
    const fold = ridges * smoothstep(0, 0.05, Math.abs(dx * a));
    put(dx * a, -0.45 + dy * b, -0.6 + dz * c, dx / a / l, dy / b / l, dz / c / l, fold);
  }
  yield;
  for (let i = 0; i < STEM; i++) {
    const t = i / STEM;
    const a = i * GOLDEN_ANGLE;
    const r = 0.135 - 0.045 * t;
    put(Math.cos(a) * r, -0.38 - 0.42 * t, -0.2 - 0.14 * t + Math.sin(a) * r, Math.cos(a), 0, Math.sin(a), 0.72 - 0.3 * t);
  }
  return brain;
}

/**
 * The folds partway through growing, for the "how does the brain work?" steps.
 * `wrinkled` goes from a smooth blob (0) to one with folds (1), and `round`
 * from raw noise (0) to fully grown (FOLD_ROUNDS).
 */
export function foldsAt(brain: Brain, wrinkled: number, round: number, out: Float32Array) {
  const half = brain.cortex / 2;
  const from = Math.min(Math.floor(round), FOLD_ROUNDS - 1);
  const part = round - from;
  for (let i = 0; i < half; i++) {
    const fold = lerp(brain.rounds[from * half + i], brain.rounds[(from + 1) * half + i], part) / 255;
    out[i * 2] = out[i * 2 + 1] = lerp(1, fold, wrinkled);
  }
  // The little one at the back and the stem have no rounds, so theirs fade in.
  const rest = wrinkled * (round / FOLD_ROUNDS);
  for (let i = brain.cortex; i < brain.count; i++) out[i] = lerp(1, brain.fold[i], rest);
}

/** How far a point moves out along its normal when its fold changes. */
export const foldLift = (from: number, to: number) => (to - from) * FOLD_SINK;

let built: Brain | null = null;
let building: Generator<void, Brain> | null = null;

/** Works on the brain for up to `ms`. True once it's built. */
function work(ms: number): boolean {
  if (built) return true;
  building ??= buildBrain();
  const until = performance.now() + ms;
  do {
    const step = building.next();
    if (step.done) {
      built = step.value;
      building = null;
      return true;
    }
  } while (performance.now() < until);
  return false;
}

/** Warm in the background. When Play mounts, finish in short slices during
 *  navigation, then signal readiness without blocking the first frame. */
export function warmBrain(onReady?: () => void): () => void {
  if (built) {
    onReady?.();
    return () => {};
  }
  let timer = 0;
  const slice = () => {
    if (work(onReady ? 5 : 3)) onReady?.();
    else timer = window.setTimeout(slice, onReady ? 0 : 12);
  };
  timer = window.setTimeout(slice, 0);
  return () => window.clearTimeout(timer);
}

/** The brain, finishing the build on the spot if it isn't ready yet. */
export function getBrain(): Brain {
  work(Infinity);
  return built!;
}
