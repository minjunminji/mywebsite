// Draws the play stop: a brain made of dots on a fixed grid.
//
// The grid never moves. Each frame the brain is turned behind it, and every dot
// eases to the size of whatever part of the brain it's over, like a halftone.
// The arcs, the burst, the hobby spots and their icons all work the same way,
// by setting how big the dots under them should be. React owns the words and
// photos; this owns the canvas, and moves the spot buttons and hover label.

import { INK } from '@/theme';
import { clamp, getBrain, lerp, seededRandom, smoothstep, surfaceToward } from './brain';
import { BIRTH, DEBRIS_S, HOLD, arcPose, arcSwell } from './reveal';
import { brainUnit, type BrainPose } from './layouts';
import {
  BASE_PITCH,
  BASE_YAW,
  ICON_RADIUS,
  ICON_SIZE,
  SPACING,
  SWAY_PITCH,
  SWAY_YAW,
  SWAY_YAW_OPEN,
  facingYaw,
  spotPosition,
  spotVisibility,
  type Spot,
} from './spots';

const TAU = Math.PI * 2;

/* The look, as approved in docs/plans/2026-12-23-brain-prototype.html. */
const DOT_SIZE = 0.94;
/** How much dots differ in size, in how far off round they are, and in place. */
const UNEVEN = 0.16;
const WOBBLE = 0.14;
const DRIFT = 0.07;
const FOLD_DEPTH = 0.9;
const BOIL_FPS = 8;

/* The view. */
/** Where the brain's middle rests on the page. Open hobbies each have a pose. */
const CENTER_X = 0.5;
const CENTER_Y = 0.5;
const LIGHT = [-0.3, 0.56, 0.772] as const;

const SHAPES = 24;
const BOIL_FRAMES = 3;
/** Room around each dot in the sheet of dot shapes. */
const SHAPE_PAD = 1.6;
const DEBRIS_COUNT = 460;

/** A repeatable 0..1 for a trio of integers. */
function hash(a: number, b: number, c: number) {
  let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2147483647 ^ 0x5bd1e995);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

type Spring = { v: number; to: number; speed: number; k: number; c: number };
const spring = (v: number, k: number, c: number): Spring => ({ v, to: v, speed: 0, k, c });
function stepSpring(s: Spring, dt: number) {
  const h = dt / 4;
  for (let i = 0; i < 4; i++) {
    s.speed += ((s.to - s.v) * s.k - s.speed * s.c) * h;
    s.v += s.speed * h;
  }
}
function settle(s: Spring, v = s.to) {
  s.v = s.to = v;
  s.speed = 0;
}

/** The line under the open hobby's title, in canvas px: from the bend at `x0`
 *  to its far end at `x1`, which may be to the left. */
export type Rule = { x0: number; x1: number; y: number };
export type Box = { left: number; top: number; right: number; bottom: number };

type Options = {
  canvas: HTMLCanvasElement;
  label: HTMLElement;
  buttons: readonly HTMLElement[];
  /** `pose` is where the brain goes when that spot is open. */
  spots: readonly (Spot & { name: string; pose: BrainPose })[];
  reducedMotion: () => boolean;
  /** A click on the brain or the page around it, not a drag. */
  onBackdrop: () => void;
};

export type BrainScene = {
  resize: (w: number, h: number) => void;
  /** Plays the entrance from the start, with nothing open. */
  reveal: () => void;
  setRunning: (running: boolean) => void;
  /** Turns to a spot, or back to rest with null. */
  open: (index: number | null) => void;
  setRule: (rule: Rule) => void;
  /** Keeps dots out of a box, so what's printed there can be read. */
  setClearing: (box: Box | null) => void;
  /** Opens a spot's icon, and names it unless a hobby is already open. */
  hover: (index: number) => void;
  unhover: (index: number) => void;
  destroy: () => void;
};

export function createBrainScene({ canvas, label, buttons, spots, reducedMotion, onBackdrop }: Options): BrainScene | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const nodes = spots.map((spot) => ({ spot, p: surfaceToward(spot.at), grow: 0, x: 0, y: 0, vis: 0 }));
  const debris = Array.from({ length: DEBRIS_COUNT }, (_, i) => ({
    angle: hash(i, 1, 31) * TAU,
    far: 0.35 + 1.5 * hash(i, 2, 31) ** 1.6,
    life: 0.45 + 0.75 * hash(i, 3, 31),
    size: 0.55 + 0.55 * hash(i, 4, 31),
  }));

  /* ---- The grid ---- */
  let W = 0;
  let H = 0;
  let dpr = 1;
  let cols = 0;
  let rows = 0;
  let target = new Float32Array(0); // how big each dot should be
  let value = new Float32Array(0); // how big it is
  let nearest = new Float32Array(0);
  let sum = new Float32Array(0);
  let hits = new Uint16Array(0);
  let quirks = new Float32Array(0); // four fixed randoms per dot
  let cellOf = new Int32Array(0);
  let depth = new Float32Array(0);
  let lit = new Float32Array(0);
  const shapes = document.createElement('canvas');
  let tile = 0;

  /** The sheet of slightly wrong circles, with a few wobbles of each. */
  function drawShapes() {
    tile = Math.ceil(SPACING * dpr * SHAPE_PAD) + 4;
    shapes.width = tile * SHAPES;
    shapes.height = tile * BOIL_FRAMES;
    const g = shapes.getContext('2d');
    if (!g) return;
    g.fillStyle = INK;
    const radius = tile / 2 / SHAPE_PAD;
    for (let s = 0; s < SHAPES; s++) {
      for (let b = 0; b < BOIL_FRAMES; b++) {
        const own = seededRandom(s * 97 + 5);
        const boiled = seededRandom(s * 31 + b * 1009 + 3);
        const waves = [2, 3, 4, 5].map((k) => ({
          k,
          amp: (own() * 0.7 + boiled() * 0.3) / Math.sqrt(k - 1),
          phase: own() * TAU + (boiled() - 0.5) * 0.9,
        }));
        g.beginPath();
        for (let i = 0; i < 40; i++) {
          const a = (i / 40) * TAU;
          let r = radius;
          for (const w of waves) r += radius * WOBBLE * w.amp * Math.sin(w.k * a + w.phase);
          g.lineTo((s + 0.5) * tile + Math.cos(a) * r, (b + 0.5) * tile + Math.sin(a) * r);
        }
        g.fill();
      }
    }
  }

  function resize(w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    W = w;
    H = h;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    cols = Math.ceil(W / SPACING) + 1;
    rows = Math.ceil(H / SPACING) + 1;
    const n = cols * rows;
    target = new Float32Array(n);
    value = new Float32Array(n);
    nearest = new Float32Array(n);
    sum = new Float32Array(n);
    hits = new Uint16Array(n);
    quirks = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) quirks[i * 4 + k] = hash(i % cols, Math.floor(i / cols), k + 1);
    drawShapes();
  }

  /* ---- State ---- */
  const yaw = spring(BASE_YAW, 17, 7.2);
  const pitch = spring(BASE_PITCH, 24, 8.6);
  const centerX = spring(CENTER_X, 26, 9);
  const centerY = spring(CENTER_Y, 26, 9);
  const scale = spring(1, 26, 9);
  const birth = spring(0, 90, 14.5); // the brain's size as it bursts out
  let active = -1;
  let hovered = -1;
  let revealT = 0;
  let born = false;
  let now = 0;
  let boil = 0;
  let sway = 0;
  let swayRate = 1;
  let dim = 0;
  let dragYaw = 0;
  let dragPitch = 0;
  let drag: { x: number; y: number; yaw: number; pitch: number; moved: boolean } | null = null;
  let rule: Rule = { x0: 0, x1: 0, y: 0 };
  let clearing: Box | null = null;
  let raf = 0;
  let running = false;

  const brainSize = () => brainUnit(W, H);
  const spotRadius = (grow: number) => lerp(Math.max(SPACING * 2.7, brainSize() * 0.07), ICON_RADIUS, grow);

  function reveal() {
    getBrain(); // if it isn't built yet, wait now rather than mid-burst
    active = -1;
    hovered = -1;
    dragYaw = 0;
    dragPitch = 0;
    settle(yaw, BASE_YAW);
    settle(pitch, BASE_PITCH);
    settle(centerX, CENTER_X);
    settle(centerY, CENTER_Y);
    settle(scale, 1);
    settle(birth, 0);
    birth.to = 1;
    born = false;
    revealT = reducedMotion() ? BIRTH + 60 : 0;
    value.fill(0);
    for (const n of nodes) n.grow = 0;
    leader.drawn = 0;
    leader.on = false;
  }

  function open(index: number | null) {
    if (index === null) {
      if (active < 0) return;
      active = -1;
      hovered = -1;
      // Unwind the way it came.
      let to = BASE_YAW;
      while (to < yaw.v - TAU) to += TAU;
      if (yaw.v - to < 1.5) to -= TAU;
      yaw.to = to;
      pitch.to = BASE_PITCH;
      centerX.to = CENTER_X;
      centerY.to = CENTER_Y;
      scale.to = 1;
      return;
    }
    if (index === active) return;
    const { p, spot } = nodes[index];
    // Turn the spot to the side its line leaves from, taking at least half a
    // turn to get there.
    let to = facingYaw(p) + spot.pose.yaw;
    while (to < yaw.v + Math.PI) to += TAU;
    yaw.to = to;
    pitch.to = spot.pose.pitch;
    centerX.to = spot.pose.x;
    centerY.to = spot.pose.y;
    scale.to = spot.pose.scale;
    active = index;
    hovered = -1;
  }

  /* ---- Leader line ---- */
  const leader = { drawn: 0, on: false, spot: -1, elbowX: 0, elbowY: 0, endX: 0 };
  let leaderPoints: [number, number][] = [];

  function updateLeader(dt: number) {
    const i = active >= 0 ? active : hovered;
    const facingIt = active < 0 || Math.abs(yaw.to - yaw.v) < 1.1;
    if (i >= 0 && nodes[i].vis > 0.2 && facingIt) {
      const node = nodes[i];
      if (active >= 0) {
        leader.elbowX = rule.x0;
        leader.elbowY = rule.y;
        leader.endX = rule.x1;
      } else {
        const size = brainSize() * scale.v;
        const mx = W * centerX.v;
        const side = node.x < mx - size * 0.12 ? -1 : 1;
        if (label.textContent !== node.spot.name) label.textContent = node.spot.name;
        leader.elbowX = mx + side * Math.max(size * 0.66, Math.abs(node.x - mx) + 56);
        leader.elbowY = Math.max(96, H * centerY.v - size * 0.9);
        leader.endX = leader.elbowX + side * (label.offsetWidth + 20);
        const left = side > 0 ? leader.elbowX + 8 : leader.endX + 12;
        label.style.transform = `translate(${left}px, ${leader.elbowY - 34}px)`;
      }
      if (leader.spot !== i || !leader.on) leader.drawn = 0;
      leader.spot = i;
      leader.on = true;
    } else {
      leader.on = false;
    }
    label.style.opacity = leader.on && active < 0 ? '1' : '0';
    leader.drawn = reducedMotion() ? (leader.on ? 1 : 0) : clamp(leader.drawn + (leader.on ? dt / 0.38 : -dt / 0.14));

    leaderPoints = [];
    if (leader.drawn <= 0 || leader.spot < 0) return;
    const node = nodes[leader.spot];
    const dx = leader.elbowX - node.x;
    const dy = leader.elbowY - node.y;
    const reach = Math.hypot(dx, dy) || 1;
    const gap = Math.min(spotRadius(node.grow) + SPACING * 0.7, reach);
    const startX = node.x + (dx / reach) * gap;
    const startY = node.y + (dy / reach) * gap;
    const first = reach - gap;
    const second = Math.abs(leader.endX - leader.elbowX);
    const length = (first + second) * (1 - (1 - leader.drawn) ** 3);
    for (let s = 0; ; s += 7) {
      const q = Math.min(s, length);
      if (q <= first) {
        const k = first ? q / first : 1;
        leaderPoints.push([lerp(startX, leader.elbowX, k), lerp(startY, leader.elbowY, k)]);
      } else {
        leaderPoints.push([leader.elbowX + Math.sign(leader.endX - leader.elbowX) * (q - first), leader.elbowY]);
      }
      if (q >= length) break;
    }
  }

  /* ---- Entrance ---- */
  /** Lights the grid dots around a point at once, without easing in. */
  function light(x: number, y: number, radius: number, amount: number) {
    const r1 = Math.min(rows - 1, Math.floor((y + radius) / SPACING));
    const c1 = Math.min(cols - 1, Math.floor((x + radius) / SPACING));
    for (let r = Math.max(0, Math.floor((y - radius) / SPACING)); r <= r1; r++) {
      for (let c = Math.max(0, Math.floor((x - radius) / SPACING)); c <= c1; c++) {
        const d = Math.hypot((c + 0.5) * SPACING - x, (r + 0.5) * SPACING - y);
        const v = amount * smoothstep(radius, radius * 0.35, d);
        const k = r * cols + c;
        if (v > target[k]) target[k] = v;
        if (v > value[k]) value[k] = v;
      }
    }
  }

  function drawReveal() {
    const size = brainSize();
    const x0 = W * CENTER_X;
    const y0 = H * CENTER_Y;
    if (revealT < BIRTH) {
      const { spread, height, hit } = arcPose(revealT);
      if (hit < 1) {
        for (const side of [-1, 1]) {
          for (let u = -1; u <= 1; u += SPACING / (size * 0.62)) {
            const swell = arcSwell(revealT, u);
            if (swell <= 0) continue;
            const x = x0 + side * size * (0.66 - 0.15 * u * u) * spread;
            light(x, y0 + u * size * 0.33 * height, SPACING * (1.75 - 0.65 * u * u), swell * (1.05 - 0.3 * u * u));
          }
        }
      }
      if (hit > 0.8) light(x0, y0, SPACING * lerp(3.4, 1.9, clamp((revealT - BIRTH + HOLD) / HOLD)), 1.15);
      return;
    }
    const age = revealT - BIRTH;
    for (const d of debris) {
      const e = age / d.life;
      if (e >= 1) continue;
      const out = (1 - 2 ** (-7 * e)) * d.far * size;
      light(x0 + Math.cos(d.angle) * out, y0 + Math.sin(d.angle) * out, SPACING * 0.95, d.size * (1 - e * e) * 1.1);
    }
  }

  /* ---- Frame ---- */
  function frame(ms: number) {
    raf = running ? requestAnimationFrame(frame) : 0;
    if (!ctx || cols === 0) return;
    const reduced = reducedMotion();
    const t = ms / 1000;
    const dt = clamp(t - now, 0.001, 0.034);
    now = t;
    if (!reduced) boil = Math.floor(t * BOIL_FPS);

    // Sway, holding still while a spot is hovered or the brain is held.
    swayRate += ((hovered >= 0 || drag ? 0 : 1) - swayRate) * Math.min(1, dt * 7);
    if (!reduced) sway += dt * swayRate;
    if (!drag) {
      const keep = Math.exp(-dt * 2.2);
      dragYaw *= keep;
      dragPitch *= keep;
    }

    revealT += dt;
    if (revealT >= BIRTH) {
      if (!born) {
        born = true;
        if (!reduced) {
          yaw.v = BASE_YAW - 5; // spins as it bursts out, already moving
          birth.speed = 7;
        }
      }
      for (const s of [yaw, pitch, centerX, centerY, scale, birth]) {
        if (reduced) settle(s);
        else stepSpring(s, dt);
      }
    }
    const age = born ? revealT - BIRTH : 0;

    const a = yaw.v + dragYaw + Math.sin(sway * 0.42) * (active >= 0 ? SWAY_YAW_OPEN : SWAY_YAW);
    const b = pitch.v + dragPitch + Math.sin(sway * 0.31) * SWAY_PITCH;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const cb = Math.cos(b);
    const sb = Math.sin(b);
    const size = brainSize() * scale.v * birth.v;
    const mx = W * centerX.v;
    const my = H * centerY.v - size * 0.06;
    const n = cols * rows;

    // 1. Read the brain onto the grid: the front-most points over each dot.
    target.fill(0);
    if (born) {
      const brain = getBrain();
      if (cellOf.length !== brain.count) {
        cellOf = new Int32Array(brain.count);
        depth = new Float32Array(brain.count);
        lit = new Float32Array(brain.count);
      }
      nearest.fill(-9);
      sum.fill(0);
      hits.fill(0);
      for (let i = 0; i < brain.count; i++) {
        cellOf[i] = -1;
        const nz1 = -sa * brain.nx[i] + ca * brain.nz[i];
        const nz = sb * brain.ny[i] + cb * nz1;
        if (nz < 0.03) continue; // facing away
        const z1 = -sa * brain.x[i] + ca * brain.z[i];
        const c = Math.floor((mx + size * (ca * brain.x[i] + sa * brain.z[i])) / SPACING);
        const r = Math.floor((my - size * (cb * brain.y[i] - sb * z1)) / SPACING);
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
        const k = r * cols + c;
        const z = sb * brain.y[i] + cb * z1;
        cellOf[i] = k;
        depth[i] = z;
        if (z > nearest[k]) nearest[k] = z;
        const l = LIGHT[0] * (ca * brain.nx[i] + sa * brain.nz[i]) + LIGHT[1] * (cb * brain.ny[i] - sb * nz1) + LIGHT[2] * nz;
        lit[i] = (0.24 + 0.76 * Math.max(0, l)) * (0.45 + 0.55 * Math.min(1, nz * 2.2)) * (1 - FOLD_DEPTH * (1 - brain.fold[i]));
      }
      for (let i = 0; i < brain.count; i++) {
        const k = cellOf[i];
        if (k >= 0 && depth[i] > nearest[k] - 0.07) {
          sum[k] += lit[i];
          hits[k]++;
        }
      }
      dim += ((hovered >= 0 || active >= 0 ? 1 : 0) - dim) * Math.min(1, dt * 9);
      const flare = reduced ? 0 : Math.exp(-age * 5); // newborn: every dot bright
      for (let k = 0; k < n; k++) {
        let v = 0;
        if (hits[k]) {
          v = Math.max(0.17, Math.sqrt(sum[k] / hits[k]) * (1 - 0.2 * dim));
        } else if (k > cols && k < n - cols) {
          // A pinhole between points: fill it from its neighbours.
          let s = 0;
          let m = 0;
          for (const o of [-1, 1, -cols, cols]) {
            if (!hits[k + o]) continue;
            s += sum[k + o] / hits[k + o];
            m++;
          }
          if (m >= 3) v = Math.max(0.17, Math.sqrt(s / m));
        }
        target[k] = v > 0 && flare > 0.01 ? lerp(v, 1.08, flare) : v;
      }
    }

    // 2. The spots: a clear ring, then a pulsing patch that opens into its icon.
    nodes.forEach((node, i) => {
      const { p } = node;
      const [px, py] = spotPosition(p, a, b);
      node.x = mx + size * px;
      node.y = my - size * py;
      node.vis = born ? spotVisibility(p, a, b) * smoothstep(0.65, 1, age - i * 0.09) : 0;
      // With a hobby open, icons wait for the spin, so none flash as they pass the pointer.
      const opened = active < 0 ? i === hovered : (i === hovered || i === active) && Math.abs(yaw.to - yaw.v) < 1.2;
      node.grow += ((opened ? 1 : 0) - node.grow) * (reduced ? 1 : Math.min(1, dt * 11));

      const hit = Math.max(44, spotRadius(node.grow) * 2 + 8);
      const { style } = buttons[i];
      style.width = style.height = `${hit}px`;
      style.transform = `translate(${node.x - hit / 2}px, ${node.y - hit / 2}px)`;
      // A hidden button loses focus, so a focused one only turns see-through
      // while it's round the back.
      const seen = node.vis > 0.35;
      style.visibility = seen || buttons[i] === document.activeElement ? 'visible' : 'hidden';
      style.opacity = seen ? '1' : '0';
      style.pointerEvents = seen ? '' : 'none';
      if (node.vis <= 0) return;

      const radius = spotRadius(node.grow) * node.vis;
      const ring = SPACING * 1.35;
      const c0 = Math.floor(node.x / SPACING);
      const r0 = Math.floor(node.y / SPACING);
      const reach = Math.ceil((radius + ring) / SPACING) + 1;
      const half = (ICON_SIZE - 1) / 2;
      const pulse = reduced ? 0.95 : 0.84 + 0.2 * Math.sin(t * 2.4 + i * 1.3);
      const iconic = smoothstep(0.25, 0.85, node.grow);
      for (let r = Math.max(0, r0 - reach); r <= Math.min(rows - 1, r0 + reach); r++) {
        for (let c = Math.max(0, c0 - reach); c <= Math.min(cols - 1, c0 + reach); c++) {
          const d = Math.hypot((c + 0.5) * SPACING - node.x, (r + 0.5) * SPACING - node.y);
          if (d > radius + ring) continue;
          const inIcon = node.spot.icon[r - r0 + half]?.[c - c0 + half] === '#';
          target[r * cols + c] = d > radius ? 0 : lerp(pulse, inIcon ? 1.06 : 0.2, iconic);
        }
      }
    });

    // 3. Clear the dots under the leader line, so it reads across the brain.
    updateLeader(dt);
    for (const [x, y] of leaderPoints) {
      const c0 = Math.floor(x / SPACING);
      const r0 = Math.floor(y / SPACING);
      for (let r = Math.max(0, r0 - 1); r <= Math.min(rows - 1, r0 + 1); r++) {
        for (let c = Math.max(0, c0 - 1); c <= Math.min(cols - 1, c0 + 1); c++) {
          if (Math.hypot((c + 0.5) * SPACING - x, (r + 0.5) * SPACING - y) < SPACING * 0.95) target[r * cols + c] = 0;
        }
      }
    }

    // The same for the boxed-off part of the page, fading out over a few dots.
    if (clearing) {
      const edge = SPACING * 3;
      const r1 = Math.min(rows - 1, Math.floor((clearing.bottom + edge) / SPACING));
      const c1 = Math.min(cols - 1, Math.floor((clearing.right + edge) / SPACING));
      for (let r = Math.max(0, Math.floor((clearing.top - edge) / SPACING)); r <= r1; r++) {
        for (let c = Math.max(0, Math.floor((clearing.left - edge) / SPACING)); c <= c1; c++) {
          const x = (c + 0.5) * SPACING;
          const y = (r + 0.5) * SPACING;
          const dx = Math.max(clearing.left - x, x - clearing.right, 0);
          const dy = Math.max(clearing.top - y, y - clearing.bottom, 0);
          target[r * cols + c] *= smoothstep(SPACING, edge, Math.hypot(dx, dy));
        }
      }
    }

    if (!reduced && age < DEBRIS_S) drawReveal();

    // 4. Draw. Before the birth, trails are short so the point stands alone;
    // while spinning, dots shake loose from the grid and settle back.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const follow = reduced ? 1 : 1 - Math.exp(-dt * (born ? 20 : 45));
    const loose = reduced ? 0 : clamp((Math.abs(yaw.speed) - 0.5) / 7) * SPACING * 0.9;
    const stray = 2 * (DRIFT * SPACING + loose);
    for (let k = 0; k < n; k++) {
      value[k] += (target[k] - value[k]) * follow;
      const v = value[k];
      if (v < 0.06) continue;
      const q = k * 4;
      const x = ((k % cols) + 0.5) * SPACING + (quirks[q] - 0.5) * stray;
      const y = (Math.floor(k / cols) + 0.5) * SPACING + (quirks[q + 1] - 0.5) * stray;
      const box = SPACING * DOT_SIZE * v * (1 + (quirks[q + 2] - 0.5) * 2 * UNEVEN) * SHAPE_PAD;
      const id = Math.floor(quirks[q + 3] * 997);
      ctx.drawImage(shapes, (id % SHAPES) * tile, ((boil + id) % BOIL_FRAMES) * tile, tile, tile, x - box / 2, y - box / 2, box, box);
    }
    if (leaderPoints.length > 1) {
      const jitter = (i: number) => (hash(i, boil % BOIL_FRAMES, 21) - 0.5) * 1.5;
      ctx.beginPath();
      leaderPoints.forEach(([x, y], i) => ctx.lineTo(x + jitter(i), y + jitter(i + 500)));
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }

  /* ---- Dragging ---- */
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, yaw: dragYaw, pitch: dragPitch, moved: false };
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    dragYaw = drag.yaw + dx * 0.008;
    dragPitch = clamp(drag.pitch + dy * 0.006, -1, 1);
  };
  const onUp = (e: PointerEvent) => {
    if (!drag) return;
    const clicked = e.type === 'pointerup' && !drag.moved;
    drag = null;
    if (clicked) onBackdrop();
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  return {
    resize,
    reveal,
    open,
    setRunning(next) {
      if (next === running) return;
      running = next;
      cancelAnimationFrame(raf);
      raf = 0;
      if (running) {
        now = performance.now() / 1000;
        raf = requestAnimationFrame(frame);
      }
    },
    setRule(next) {
      rule = next;
    },
    setClearing(next) {
      clearing = next;
    },
    hover(index) {
      if (index !== active && !drag) hovered = index;
    },
    unhover(index) {
      if (hovered === index) hovered = -1;
    },
    destroy() {
      running = false;
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
    },
  };
}
