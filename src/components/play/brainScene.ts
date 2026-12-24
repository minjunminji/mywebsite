// Draws the play stop: a brain made of dots on a fixed grid.
//
// The grid never moves. Each frame the brain is turned behind it, and every dot
// eases to the size of whatever part of the brain it's over, like a halftone.
// The arcs, the burst, the hobby spots and their icons all work the same way,
// by setting how big the dots under them should be. React owns the words and
// photos; this owns the canvas, and moves the spot buttons and hover label.

import { INK, INK_RGB, inkAlpha } from '@/theme';
import { FOLD_ROUNDS, clamp, foldLift, foldsAt, getBrain, lerp, seededRandom, smoothstep, surfaceToward, type Cloud } from './brain';
import type { Look, StepView } from './explain';
import { preparePieces, pieceCount } from './pieces';
import { createDotBatch } from './dotBatch';
import { createGridQuality, limitSpacing } from './gridQuality';
import { createSurface } from './surface';
import { BIRTH, DEBRIS_S, HOLD, arcPose, arcSwell } from './reveal';
import { brainUnit, type BrainPose } from './layouts';
import {
  BASE_PITCH,
  BASE_YAW,
  ICON_RADIUS,
  ICON_SIZE,
  SPACING as BASE_SPACING,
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

/* The explanation. */
/** How fast the brain turns behind the squares, in radians a second. Slow, as
 *  the lens makes it look much faster. */
const TURN_RATE = 0.06;
/** How much bigger things are through the lens. */
const LENS_ZOOM = 6;
/** Where the lens waits for the pointer, in brain units from the brain's middle. */
const LENS_HOME = [0.12, 0.12] as const;
/** The lens lets go of the pointer this far from the brain's middle. */
const LENS_REACH = 1.25;
/** A point through the lens, px across. */
const POINT_SIZE = 5;
/** The solid model is shaded this many pixels to one brain unit. */
const MODEL_DETAIL = 140;
/** How far the whole brain reaches from its middle at any turn, in brain units. */
const MODEL_REACH = 1.15;
/** A point covering it, before it lands on the grid, px across. */
const COVER_POINT_SIZE = 2;
/** How long it takes to turn from the solid model to dots, and back. */
const LAND_S = 4;
const LIFT_S = 0.7;
/** How far along that each look is. The bare points come before they start to land. */
const LOOK_AT: Record<Look, number> = { solid: 0, points: 0.3, dots: 1 };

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
const INK_BITS = (INK_RGB[2] << 16) | (INK_RGB[1] << 8) | INK_RGB[0];
/** One pixel of ink, `alpha` from 0 to 255, as a canvas stores it. */
const inkPixel = (alpha: number) => ((alpha << 24) | INK_BITS) >>> 0;

/** A picture to write pixels to, kept from frame to frame. */
function createPixels() {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  let image: ImageData | null = null;
  let ink = new Uint32Array(0);
  let w = 0;
  let h = 0;
  return {
    /** Clears it to at least this size, and returns its pixels. */
    start(width: number, height: number) {
      w = width;
      h = height;
      if (g && (!image || image.width < w || image.height < h)) {
        canvas.width = Math.max(w, image?.width ?? 0);
        canvas.height = Math.max(h, image?.height ?? 0);
        image = g.createImageData(canvas.width, canvas.height);
        ink = new Uint32Array(image.data.buffer);
      }
      ink.fill(0, 0, (image?.width ?? 0) * h);
      return ink;
    },
    /** How many pixels there are from one row to the next. */
    stride: () => image?.width ?? 0,
    /** Draws it at `x`, `y`, with each pixel `scale` px across. */
    draw(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number) {
      if (!g || !image) return;
      g.putImageData(image, 0, 0, 0, 0, w, h);
      ctx.drawImage(canvas, 0, 0, w, h, x, y, w * scale, h * scale);
    },
  };
}

/** `angle`, plus whichever whole turns bring it closest to `from`. */
const nearestTurn = (angle: number, from: number) => angle + Math.round((from - angle) / TAU) * TAU;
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
  dots: HTMLCanvasElement;
  label: HTMLElement;
  buttons: readonly HTMLElement[];
  /** `pose` is where the brain goes when that spot is open. */
  spots: readonly (Spot & { name: string; pose: BrainPose })[];
  reducedMotion: () => boolean;
  /** A click on the brain or the page around it, not a drag. */
  onBackdrop: () => void;
};

export type BrainScene = {
  invalidate: () => void;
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
  /** Shows a step of the explanation, or goes back to the whole brain with null. */
  explain: (view: StepView | null) => void;
  /** What to draw the brain as. It turns from one to the next. */
  setLook: (look: Look) => void;
  /** How far its pieces have come together, from apart (0) to melted into one (1). */
  setTogether: (together: number) => void;
  /** How many rounds the folds have grown for, 0 to FOLD_ROUNDS. */
  setGrowth: (rounds: number) => void;
  /** Whether the dots are slightly wrong, or perfect circles. */
  setHandDrawn: (handDrawn: boolean) => void;
  destroy: () => void;
};

export function createBrainScene({ canvas, dots, label, buttons, spots, reducedMotion, onBackdrop }: Options): BrainScene | null {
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
  let screenX = new Float32Array(0); // only kept while points are drawn
  let screenY = new Float32Array(0);
  let slope = new Float32Array(0); // how much its surface falls away from the visitor, per px
  let partFold = new Float32Array(0); // the folds while they're not fully grown
  const shapes = document.createElement('canvas');
  let tile = 0;
  const quality = createGridQuality();
  let spacing = BASE_SPACING;
  let snapGrid = false;
  let batch = createDotBatch(dots);
  let bitmap: ImageBitmap | null = null;
  let sheetVersion = 0;
  let overlayDirty = false;

  function uploadShapes() {
    const version = ++sheetVersion;
    bitmap?.close();
    bitmap = null;
    if (batch && !batch.resize(W, H, dpr, cols * rows, shapes, tile)) {
      batch.destroy();
      batch = null;
    }
    dots.hidden = !batch;
    if (batch || !window.createImageBitmap) return;
    // Keep drawing from the sheet until the bitmap arrives. A later resize
    // or an unmount may overtake it.
    createImageBitmap(shapes).then((next) => {
      if (version === sheetVersion) bitmap = next;
      else next.close();
    }).catch(() => {}); // The sheet itself works on older Canvas implementations.
  }

  function onLost(event: Event) {
    event.preventDefault();
    batch = null;
    uploadShapes();
    invalidate();
  }

  function onRestored() {
    batch = createDotBatch(dots);
    uploadShapes();
    invalidate();
  }
  dots.addEventListener('webglcontextlost', onLost);
  dots.addEventListener('webglcontextrestored', onRestored);

  /** Adds one of the slightly wrong circles to the path, or a perfect one at `rough` 0. */
  function traceDot(g: CanvasRenderingContext2D, s: number, b: number, x: number, y: number, radius: number, rough = 1) {
    const own = seededRandom(s * 97 + 5);
    const boiled = seededRandom(s * 31 + b * 1009 + 3);
    const waves = [2, 3, 4, 5].map((k) => ({
      k,
      amp: (own() * 0.7 + boiled() * 0.3) / Math.sqrt(k - 1),
      phase: own() * TAU + (boiled() - 0.5) * 0.9,
    }));
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      let r = radius;
      for (const w of waves) r += radius * WOBBLE * rough * w.amp * Math.sin(w.k * a + w.phase);
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.closePath();
  }

  /** The sheet of slightly wrong circles, with a few wobbles of each, and a
   *  last row of perfect ones. */
  function drawShapes() {
    tile = Math.ceil(spacing * dpr * SHAPE_PAD) + 4;
    shapes.width = tile * SHAPES;
    shapes.height = tile * (BOIL_FRAMES + 1);
    const g = shapes.getContext('2d');
    if (!g) return;
    g.fillStyle = INK;
    const radius = tile / 2 / SHAPE_PAD;
    for (let s = 0; s < SHAPES; s++) {
      for (let b = 0; b <= BOIL_FRAMES; b++) {
        g.beginPath();
        traceDot(g, s, b, (s + 0.5) * tile, (b + 0.5) * tile, radius, b < BOIL_FRAMES ? 1 : 0);
        g.fill();
      }
    }
  }

  function resize(w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (w === W && h === H && ratio === dpr) return;
    W = w;
    H = h;
    dpr = ratio;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    quality.reset();
    resetGrid();
    invalidate();
  }

  function resetGrid() {
    spacing = limitSpacing(quality.spacing, brainUnit(W, H));
    projection = null;
    snapGrid = true;
    cols = Math.ceil(W / spacing) + 1;
    rows = Math.ceil(H / spacing) + 1;
    const n = cols * rows;
    target = new Float32Array(n);
    value = new Float32Array(n);
    nearest = new Float32Array(n);
    sum = new Float32Array(n);
    hits = new Uint16Array(n);
    quirks = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) quirks[i * 4 + k] = hash(i % cols, Math.floor(i / cols), k + 1);
    if (tile !== Math.ceil(spacing * dpr * SHAPE_PAD) + 4) drawShapes();
    uploadShapes();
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

  /* The explanation: where things are now, and in `goal`, where they're heading. */
  let step: StepView | null = null;
  const goal = { dotted: 1, together: 1, wrinkled: 1, growth: FOLD_ROUNDS, rough: 1 };
  let dotted = 1; // from the solid model (0) to dots on the grid (1)
  let prepared: ReturnType<typeof preparePieces> | null = null;
  let together = 1;
  let wrinkled = 1;
  let growth = FOLD_ROUNDS;
  let rough = 1;
  let points = 0; // how many there are, with or without the extra pieces
  let grownFor = ''; // which wrinkled and growth `partFold` is for
  let spotsIn = 1; // the spots leave while it's explained
  let swing = SWAY_YAW;
  let pointer: { x: number; y: number } | null = null;
  const lens = { shows: null as StepView['lens'], open: 0, x: 0, y: 0 };

  // Only the unmodified, fully dotted brain can reuse the depth and light
  // buffers. Compare to the last actual projection so small changes accumulate.
  let projection: { a: number; b: number; mx: number; my: number; size: number } | null = null;

  const brainSize = () => brainUnit(W, H);
  const spotRadius = (grow: number) =>
    lerp(Math.max(spacing * 2.7, brainSize() * 0.07), ICON_RADIUS * (spacing / BASE_SPACING), grow);

  function reveal() {
    prepared ??= preparePieces(getBrain());
    prepared.warm();
    projection = null;
    invalidate();
    active = -1;
    hovered = -1;
    dragYaw = 0;
    dragPitch = 0;
    settle(yaw, BASE_YAW);
    settle(pitch, BASE_PITCH);
    settle(centerX, CENTER_X);
    settle(centerY, CENTER_Y);
    settle(scale, 1);
    step = null;
    dotted = goal.dotted = 1;
    together = goal.together = 1;
    wrinkled = goal.wrinkled = 1;
    growth = goal.growth = FOLD_ROUNDS;
    rough = goal.rough = 1;
    spotsIn = 1;
    lens.open = 0;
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
    invalidate();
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

  /* ---- Explanation ---- */
  function explain(view: StepView | null) {
    if (view === step) return;
    invalidate();
    if (!view?.lens) pointer = null;
    step = view;
    hovered = -1;
    const pose = view?.pose;
    yaw.to = nearestTurn(pose?.yaw ?? BASE_YAW, yaw.v);
    pitch.to = pose?.pitch ?? BASE_PITCH;
    centerX.to = pose?.x ?? CENTER_X;
    centerY.to = pose?.y ?? CENTER_Y;
    scale.to = pose?.scale ?? 1;
    goal.wrinkled = view && !view.wrinkled ? 0 : 1;
  }

  /** Moves the lens after the pointer, or back over the brain without it. */
  function updateLens(dt: number, mx: number, my: number, size: number, reduced: boolean) {
    const wanted = dotted === 1 ? (step?.lens ?? null) : null; // once the points have landed
    // Between two kinds of lens, one closes before the next opens.
    if (reduced || lens.open < 0.02) lens.shows = wanted;
    const opening = wanted !== null && wanted === lens.shows;
    if (!lens.shows) {
      lens.open = 0;
      return;
    }
    const held = pointer && Math.hypot(pointer.x - mx, pointer.y - my) < size * LENS_REACH ? pointer : null;
    const x = held?.x ?? mx + size * LENS_HOME[0];
    const y = held?.y ?? my - size * LENS_HOME[1];
    const follow = reduced || lens.open === 0 ? 1 : 1 - Math.exp(-dt * 16);
    lens.x += (x - lens.x) * follow;
    lens.y += (y - lens.y) * follow;
    lens.open = reduced ? (opening ? 1 : 0) : lens.open + ((opening ? 1 : 0) - lens.open) * (1 - Math.exp(-dt * 13));
  }

  /** What's under the lens. The dots there have been left out for it. */
  function drawLens(ctx: CanvasRenderingContext2D, radius: number) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(lens.x, lens.y, radius, 0, TAU);
    ctx.clip();
    ctx.fillStyle = INK;
    if (lens.shows === 'squares') {
      const across = spacing * LENS_ZOOM;
      const reach = Math.ceil(radius / across) + 1;
      const c0 = Math.floor(lens.x / spacing);
      const r0 = Math.floor(lens.y / spacing);
      ctx.beginPath();
      for (let i = -reach; i <= reach + 1; i++) {
        const x = lens.x + ((c0 + i) * spacing - lens.x) * LENS_ZOOM;
        const y = lens.y + ((r0 + i) * spacing - lens.y) * LENS_ZOOM;
        ctx.moveTo(x, lens.y - radius);
        ctx.lineTo(x, lens.y + radius);
        ctx.moveTo(lens.x - radius, y);
        ctx.lineTo(lens.x + radius, y);
      }
      ctx.strokeStyle = inkAlpha(0.3);
      ctx.lineWidth = 1;
      ctx.stroke();

      // Each square's dot, see-through so its points show...
      ctx.beginPath();
      for (let r = Math.max(0, r0 - reach); r <= Math.min(rows - 1, r0 + reach); r++) {
        for (let c = Math.max(0, c0 - reach); c <= Math.min(cols - 1, c0 + reach); c++) {
          const size = (across / 2) * DOT_SIZE * value[r * cols + c];
          const x = lens.x + ((c + 0.5) * spacing - lens.x) * LENS_ZOOM;
          const y = lens.y + ((r + 0.5) * spacing - lens.y) * LENS_ZOOM;
          ctx.moveTo(x + size, y);
          ctx.arc(x, y, size, 0, TAU);
        }
      }
      ctx.fillStyle = inkAlpha(0.32);
      ctx.fill();

      // ...and the points that landed in it, as bright as they count for.
      ctx.fillStyle = INK;
      const inside = radius / LENS_ZOOM + 1;
      for (let i = 0; i < points; i++) {
        const k = cellOf[i];
        if (k < 0 || depth[i] <= nearest[k] - 0.07) continue;
        const dx = screenX[i] - lens.x;
        const dy = screenY[i] - lens.y;
        if (Math.abs(dx) > inside || Math.abs(dy) > inside) continue;
        ctx.globalAlpha = 0.15 + 0.85 * Math.sqrt(lit[i]);
        ctx.beginPath();
        ctx.arc(lens.x + dx * LENS_ZOOM, lens.y + dy * LENS_ZOOM, POINT_SIZE / 2, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else {
      const reach = Math.ceil(radius / LENS_ZOOM / spacing) + 1;
      const c0 = Math.floor(lens.x / spacing);
      const r0 = Math.floor(lens.y / spacing);
      ctx.beginPath();
      for (let r = Math.max(0, r0 - reach); r <= Math.min(rows - 1, r0 + reach); r++) {
        for (let c = Math.max(0, c0 - reach); c <= Math.min(cols - 1, c0 + reach); c++) {
          const k = r * cols + c;
          const v = value[k];
          if (v < 0.06) continue;
          const q = k * 4;
          const stray = 2 * DRIFT * spacing * rough;
          const x = (c + 0.5) * spacing + (quirks[q] - 0.5) * stray;
          const y = (r + 0.5) * spacing + (quirks[q + 1] - 0.5) * stray;
          const id = Math.floor(quirks[q + 3] * 997);
          const size = (spacing / 2) * DOT_SIZE * v * (1 + (quirks[q + 2] - 0.5) * 2 * UNEVEN * rough);
          traceDot(
            ctx,
            id % SHAPES,
            (boil + id) % BOIL_FRAMES,
            lens.x + (x - lens.x) * LENS_ZOOM,
            lens.y + (y - lens.y) * LENS_ZOOM,
            size * LENS_ZOOM,
            rough,
          );
        }
      }
      ctx.fill();
    }
    ctx.restore();

    ctx.beginPath();
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * TAU;
      const r = radius + (hash(i, boil % BOIL_FRAMES, 41) - 0.5) * 1.5;
      ctx.lineTo(lens.x + Math.cos(a) * r, lens.y + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  /* Before the dots. Both of these are written straight to pixels: there are
     too many points to draw one at a time. */
  const shade = createSurface();
  const solid = createPixels();
  const cover = createPixels();

  /** Draws the solid model, or the points covering it as they land on the grid. */
  function drawModel(ctx: CanvasRenderingContext2D, mx: number, my: number, size: number) {
    const bare = 1 - smoothstep(0, 0.2, dotted);
    if (bare > 0) {
      const pixel = size / MODEL_DETAIL;
      const picture = shade({ count: points, cell: cellOf, x: screenX, y: screenY, depth, slope, lit }, pixel);
      if (picture) {
        const { x, y, width, height, alpha } = picture;
        const ink = solid.start(width, height);
        const stride = solid.stride();
        for (let r = 0; r < height; r++) {
          for (let c = 0; c < width; c++) {
            const a = alpha[r * width + c];
            if (a) ink[r * stride + c] = inkPixel(a);
          }
        }
        ctx.globalAlpha = bare;
        solid.draw(ctx, x, y, pixel);
        ctx.globalAlpha = 1;
      }
    }

    const strength = smoothstep(0.02, 0.2, dotted) * (1 - smoothstep(0.85, 1, dotted));
    if (strength <= 0) return;
    const landed = smoothstep(0.35, 0.75, dotted);
    const x0 = Math.max(0, Math.floor(mx - size * MODEL_REACH));
    const y0 = Math.max(0, Math.floor(my - size * MODEL_REACH));
    // Only the transient 2 px points use a 1x buffer. Keep the dots and lens sharp.
    const width = Math.round(Math.min(W, mx + size * MODEL_REACH) - x0);
    const height = Math.round(Math.min(H, my + size * MODEL_REACH) - y0);
    if (width <= 0 || height <= 0) return;
    const ink = cover.start(width, height);
    const stride = cover.stride();
    const side = COVER_POINT_SIZE;
    for (let i = 0; i < points; i++) {
      const k = cellOf[i];
      if (k < 0 || depth[i] <= nearest[k] - 0.07) continue;
      const x = screenX[i] + (((k % cols) + 0.5) * spacing - screenX[i]) * landed;
      const y = screenY[i] + ((Math.floor(k / cols) + 0.5) * spacing - screenY[i]) * landed;
      const left = Math.round(x - x0 - side / 2);
      const top = Math.round(y - y0 - side / 2);
      if (left < 0 || top < 0 || left + side > width || top + side > height) continue;
      const pixel = inkPixel(255 * (0.08 + 0.92 * Math.sqrt(lit[i])));
      for (let r = top; r < top + side; r++) {
        for (let c = left; c < left + side; c++) {
          if (ink[r * stride + c] < pixel) ink[r * stride + c] = pixel; // the brightest wins
        }
      }
    }
    ctx.globalAlpha = strength;
    cover.draw(ctx, x0, y0, 1);
    ctx.globalAlpha = 1;
  }

  /* ---- Leader line ---- */
  const leader = { drawn: 0, on: false, spot: -1, elbowX: 0, elbowY: 0, endX: 0 };
  let leaderPoints: [number, number][] = [];

  let labelWidth = 0;
  const labelObserver = new ResizeObserver(() => {
    labelWidth = label.offsetWidth;
    invalidate();
  });
  labelObserver.observe(label);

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
        if (label.textContent !== node.spot.name) {
          label.textContent = node.spot.name;
          labelWidth = label.offsetWidth;
        }
        leader.elbowX = mx + side * Math.max(size * 0.66, Math.abs(node.x - mx) + 56);
        leader.elbowY = Math.max(96, H * centerY.v - size * 0.9);
        leader.endX = leader.elbowX + side * (labelWidth + 20);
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
    const gap = Math.min(spotRadius(node.grow) + spacing * 0.7, reach);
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
    const r1 = Math.min(rows - 1, Math.floor((y + radius) / spacing));
    const c1 = Math.min(cols - 1, Math.floor((x + radius) / spacing));
    for (let r = Math.max(0, Math.floor((y - radius) / spacing)); r <= r1; r++) {
      for (let c = Math.max(0, Math.floor((x - radius) / spacing)); c <= c1; c++) {
        const d = Math.hypot((c + 0.5) * spacing - x, (r + 0.5) * spacing - y);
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
          for (let u = -1; u <= 1; u += spacing / (size * 0.62)) {
            const swell = arcSwell(revealT, u);
            if (swell <= 0) continue;
            const x = x0 + side * size * (0.66 - 0.15 * u * u) * spread;
            light(x, y0 + u * size * 0.33 * height, spacing * (1.75 - 0.65 * u * u), swell * (1.05 - 0.3 * u * u));
          }
        }
      }
      if (hit > 0.8) light(x0, y0, spacing * lerp(3.4, 1.9, clamp((revealT - BIRTH + HOLD) / HOLD)), 1.15);
      return;
    }
    const age = revealT - BIRTH;
    for (const d of debris) {
      const e = age / d.life;
      if (e >= 1) continue;
      const out = (1 - 2 ** (-7 * e)) * d.far * size;
      light(x0 + Math.cos(d.angle) * out, y0 + Math.sin(d.angle) * out, spacing * 0.95, d.size * (1 - e * e) * 1.1);
    }
  }

  /* ---- Frame ---- */
  function invalidate() {
    if (running && !raf) raf = requestAnimationFrame(frame);
  }

  function frame(ms: number) {
    raf = 0;
    if (!ctx || cols === 0) return;
    const reduced = reducedMotion();
    if (!reduced) invalidate();
    const t = ms / 1000;
    // Don't change density during the entrance, a gesture or an explanation.
    if (
      !reduced && revealT > BIRTH + DEBRIS_S && !step && dotted === 1 && !drag &&
      hovered < 0 && Math.abs(yaw.speed) < 0.1 && quality.sample((t - now) * 1000) &&
      limitSpacing(quality.spacing, brainSize()) !== spacing
    ) {
      resetGrid();
    }
    const dt = clamp(t - now, 0.001, 0.034);
    now = t;
    if (!reduced) boil = Math.floor(t * BOIL_FPS);

    // Sway, holding still while a spot is hovered or the brain is held.
    swayRate += ((hovered >= 0 || drag ? 0 : 1) - swayRate) * Math.min(1, dt * 7);
    if (!reduced) sway += dt * swayRate;
    if (!drag) {
      const keep = reduced ? 0 : Math.exp(-dt * 2.2);
      dragYaw *= keep;
      dragPitch *= keep;
    }

    revealT = reduced ? BIRTH + 60 : revealT + dt;
    if (revealT >= BIRTH) {
      if (!born) {
        born = true;
        if (!reduced) {
          yaw.v = BASE_YAW - 5; // spins as it bursts out, already moving
          birth.speed = 7;
        }
      }
      if (step?.turning && !drag && !reduced) yaw.to += TURN_RATE * dt;
      for (const s of [yaw, pitch, centerX, centerY, scale, birth]) {
        if (reduced) settle(s);
        else stepSpring(s, dt);
      }
    }
    const age = born ? revealT - BIRTH : 0;

    /** Eases toward `end`, and lands on it. */
    const ease = (v: number, end: number, rate: number) =>
      reduced || Math.abs(end - v) < 0.004 ? end : v + (end - v) * (1 - Math.exp(-dt * rate));
    if (reduced) dotted = goal.dotted;
    else if (dotted < goal.dotted) dotted = Math.min(goal.dotted, dotted + dt / LAND_S);
    else dotted = Math.max(goal.dotted, dotted - dt / LIFT_S);
    together = ease(together, goal.together, 7);
    wrinkled = ease(wrinkled, goal.wrinkled, 6);
    growth = ease(growth, goal.growth, 9);
    spotsIn = ease(spotsIn, step ? 0 : 1, step ? 14 : 5);
    swing = ease(swing, step || active >= 0 ? SWAY_YAW_OPEN : SWAY_YAW, 7);
    rough = reduced ? goal.rough : clamp(rough + Math.sign(goal.rough - rough) * dt * 1.8);

    const a = yaw.v + dragYaw + Math.sin(sway * 0.42) * swing;
    const b = pitch.v + dragPitch + Math.sin(sway * 0.31) * SWAY_PITCH;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const cb = Math.cos(b);
    const sb = Math.sin(b);
    const size = brainSize() * scale.v * birth.v;
    const mx = W * centerX.v;
    const my = H * centerY.v - size * 0.06;
    const n = cols * rows;
    updateLens(dt, mx, my, size, reduced);
    const lensRadius = lens.open * clamp(size * 0.34, 70, 130);

    // 1. Read the brain onto the grid: the front-most points over each dot.
    target.fill(0);
    if (born) {
      const cacheable = !step && dotted === 1 && !lens.shows && together === 1 &&
        wrinkled === 1 && growth === FOLD_ROUNDS && (hovered >= 0 || !!drag || reduced);
      const reuse = cacheable && projection &&
        Math.abs(mx - projection.mx) + Math.abs(my - projection.my) + Math.abs(size - projection.size) +
        size * (Math.abs(a - projection.a) + Math.abs(b - projection.b)) < 0.05;
      if (!reuse) {
        projection = cacheable ? { a, b, mx, my, size } : null;
        const brain = getBrain();
        const most = pieceCount(brain);
        if (cellOf.length !== most) {
          cellOf = new Int32Array(most).fill(-1);
          depth = new Float32Array(most);
          lit = new Float32Array(most);
          screenX = new Float32Array(most);
          screenY = new Float32Array(most);
          slope = new Float32Array(most);
          partFold = new Float32Array(most).fill(1);
        }
        let cloud: Cloud = brain;
        if (together < 1) {
          const pieces = prepared!.get();
          pieces.assemble(together);
          cloud = pieces.cloud;
        }
        points = cloud.count;
        const grown = wrinkled === 1 && growth === FOLD_ROUNDS && cloud === brain;
        if (!grown && grownFor !== `${wrinkled} ${growth}`) {
          grownFor = `${wrinkled} ${growth}`;
          foldsAt(brain, wrinkled, growth, partFold);
        }
        const fold = grown ? brain.fold : partFold;
        const keepScreen = lens.shows === 'squares' || dotted < 1;
        nearest.fill(-9);
        sum.fill(0);
        hits.fill(0);
        for (let i = 0; i < cloud.count; i++) {
          cellOf[i] = -1;
          const nz1 = -sa * cloud.nx[i] + ca * cloud.nz[i];
          const nz = sb * cloud.ny[i] + cb * nz1;
          if (nz < 0.03) continue; // facing away
          let px = cloud.x[i];
          let py = cloud.y[i];
          let pz = cloud.z[i];
          if (!grown && i < brain.cortex) {
            const lift = foldLift(cloud.fold[i], fold[i]);
            px += cloud.nx[i] * lift;
            py += cloud.ny[i] * lift;
            pz += cloud.nz[i] * lift;
          }
          const z1 = -sa * px + ca * pz;
          const sx = mx + size * (ca * px + sa * pz);
          const sy = my - size * (cb * py - sb * z1);
          const c = Math.floor(sx / spacing);
          const r = Math.floor(sy / spacing);
          if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
          const k = r * cols + c;
          const z = sb * py + cb * z1;
          if (keepScreen) {
            screenX[i] = sx;
            screenY[i] = sy;
            slope[i] = Math.sqrt(1 - Math.min(1, nz * nz)) / nz / size;
          }
          cellOf[i] = k;
          depth[i] = z;
          if (z > nearest[k]) nearest[k] = z;
          const l = LIGHT[0] * (ca * cloud.nx[i] + sa * cloud.nz[i]) + LIGHT[1] * (cb * cloud.ny[i] - sb * nz1) + LIGHT[2] * nz;
          lit[i] = (0.24 + 0.76 * Math.max(0, l)) * (0.45 + 0.55 * Math.min(1, nz * 2.2)) * (1 - FOLD_DEPTH * (1 - fold[i]));
        }
        // The solid model has no dots to work out.
        for (let i = 0; i < cloud.count && dotted > 0; i++) {
          const k = cellOf[i];
          if (k >= 0 && depth[i] > nearest[k] - 0.07) {
            sum[k] += lit[i];
            hits[k]++;
          }
        }
      }
      dim += ((hovered >= 0 || active >= 0 ? 1 : 0) - dim) * (reduced ? 1 : Math.min(1, dt * 9));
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
      node.vis = born ? spotVisibility(p, a, b) * smoothstep(0.65, 1, age - i * 0.09) * spotsIn : 0;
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
      const ring = spacing * 1.35;
      const c0 = Math.floor(node.x / spacing);
      const r0 = Math.floor(node.y / spacing);
      const reach = Math.ceil((radius + ring) / spacing) + 1;
      const half = (ICON_SIZE - 1) / 2;
      const pulse = reduced ? 0.95 : 0.84 + 0.2 * Math.sin(t * 2.4 + i * 1.3);
      const iconic = smoothstep(0.25, 0.85, node.grow);
      for (let r = Math.max(0, r0 - reach); r <= Math.min(rows - 1, r0 + reach); r++) {
        for (let c = Math.max(0, c0 - reach); c <= Math.min(cols - 1, c0 + reach); c++) {
          const d = Math.hypot((c + 0.5) * spacing - node.x, (r + 0.5) * spacing - node.y);
          if (d > radius + ring) continue;
          const inIcon = node.spot.icon[r - r0 + half]?.[c - c0 + half] === '#';
          target[r * cols + c] = d > radius ? 0 : lerp(pulse, inIcon ? 1.06 : 0.2, iconic);
        }
      }
    });

    // 3. Clear the dots under the leader line, so it reads across the brain.
    updateLeader(dt);
    for (const [x, y] of leaderPoints) {
      const c0 = Math.floor(x / spacing);
      const r0 = Math.floor(y / spacing);
      for (let r = Math.max(0, r0 - 1); r <= Math.min(rows - 1, r0 + 1); r++) {
        for (let c = Math.max(0, c0 - 1); c <= Math.min(cols - 1, c0 + 1); c++) {
          if (Math.hypot((c + 0.5) * spacing - x, (r + 0.5) * spacing - y) < spacing * 0.95) target[r * cols + c] = 0;
        }
      }
    }

    // The same for the boxed-off part of the page, fading out over a few dots.
    if (clearing) {
      const edge = spacing * 3;
      const r1 = Math.min(rows - 1, Math.floor((clearing.bottom + edge) / spacing));
      const c1 = Math.min(cols - 1, Math.floor((clearing.right + edge) / spacing));
      for (let r = Math.max(0, Math.floor((clearing.top - edge) / spacing)); r <= r1; r++) {
        for (let c = Math.max(0, Math.floor((clearing.left - edge) / spacing)); c <= c1; c++) {
          const x = (c + 0.5) * spacing;
          const y = (r + 0.5) * spacing;
          const dx = Math.max(clearing.left - x, x - clearing.right, 0);
          const dy = Math.max(clearing.top - y, y - clearing.bottom, 0);
          target[r * cols + c] *= smoothstep(spacing, edge, Math.hypot(dx, dy));
        }
      }
    }

    if (!reduced && age < DEBRIS_S) drawReveal();

    // 4. Draw. Before the birth, trails are short so the point stands alone;
    // while spinning, dots shake loose from the grid and settle back.
    const overlay = !batch || dotted < 1 || lensRadius > 1 || leaderPoints.length > 1;
    if (overlay || overlayDirty) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
    }
    overlayDirty = overlay;
    const follow = reduced || snapGrid ? 1 : 1 - Math.exp(-dt * (born ? 20 : 45));
    snapGrid = false;
    const loose = reduced ? 0 : clamp((Math.abs(yaw.speed) - 0.5) / 7) * spacing * 0.9;
    const stray = 2 * (DRIFT * spacing * rough + loose);
    const sized = smoothstep(0.5, 0.9, dotted); // dots grow as the points land
    for (let k = 0; k < n; k++) {
      value[k] += (target[k] - value[k]) * follow;
      const v = value[k];
      if (v < 0.06 || sized === 0) continue;
      if (lensRadius > 1) {
        const dx = ((k % cols) + 0.5) * spacing - lens.x;
        const dy = (Math.floor(k / cols) + 0.5) * spacing - lens.y;
        if (Math.hypot(dx, dy) < lensRadius + spacing * 0.7) continue;
      }
      const q = k * 4;
      const x = ((k % cols) + 0.5) * spacing + (quirks[q] - 0.5) * stray;
      const y = (Math.floor(k / cols) + 0.5) * spacing + (quirks[q + 1] - 0.5) * stray;
      const box = spacing * DOT_SIZE * v * sized * (1 + (quirks[q + 2] - 0.5) * 2 * UNEVEN * rough) * SHAPE_PAD;
      const id = Math.floor(quirks[q + 3] * 997);
      // Dots turn between perfect and hand-drawn a few at a time.
      const row = rough === 1 || quirks[q + 3] < rough ? (boil + id) % BOIL_FRAMES : BOIL_FRAMES;
      if (batch) batch.add(x, y, box, row * SHAPES + id % SHAPES);
      else ctx.drawImage(bitmap ?? shapes, (id % SHAPES) * tile, row * tile, tile, tile, x - box / 2, y - box / 2, box, box);
    }
    batch?.draw();
    if (dotted < 1 && points > 0) drawModel(ctx, mx, my, size);
    if (lensRadius > 1) drawLens(ctx, lensRadius);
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
  const onLeave = () => {
    pointer = null;
    if (step?.lens) invalidate();
  };
  const onMove = (e: PointerEvent) => {
    if (step?.lens) {
      const bounds = canvas.getBoundingClientRect();
      pointer = { x: e.clientX - bounds.left, y: e.clientY - bounds.top };
      invalidate();
    }
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    invalidate();
    dragYaw = drag.yaw + dx * 0.008;
    dragPitch = clamp(drag.pitch + dy * 0.006, -1, 1);
  };
  const onUp = (e: PointerEvent) => {
    if (!drag) return;
    const clicked = e.type === 'pointerup' && !drag.moved;
    drag = null;
    invalidate();
    if (clicked) onBackdrop();
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onLeave);

  return {
    invalidate,
    resize,
    reveal,
    open,
    explain,
    setLook(look) {
      invalidate();
      goal.dotted = LOOK_AT[look];
    },
    setTogether(next) {
      invalidate();
      goal.together = next;
    },
    setGrowth(rounds) {
      invalidate();
      goal.growth = rounds;
    },
    setHandDrawn(handDrawn) {
      invalidate();
      goal.rough = handDrawn ? 1 : 0;
    },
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
      invalidate();
      rule = next;
    },
    setClearing(next) {
      invalidate();
      clearing = next;
    },
    hover(index) {
      invalidate();
      if (index !== active && !drag) hovered = index;
    },
    unhover(index) {
      invalidate();
      if (hovered === index) hovered = -1;
    },
    destroy() {
      running = false;
      cancelAnimationFrame(raf);
      prepared?.cancel();
      labelObserver.disconnect();
      dots.removeEventListener('webglcontextlost', onLost);
      dots.removeEventListener('webglcontextrestored', onRestored);
      batch?.destroy();
      sheetVersion++;
      bitmap?.close();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
    },
  };
}
