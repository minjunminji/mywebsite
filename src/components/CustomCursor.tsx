'use client';

import { useEffect, useRef } from 'react';
import {
  SPRING_FRAME_MS,
  shouldReleasePinnedTarget,
  stepSpringDt,
  wrapScaleForTarget,
  type Spring,
  isInside,
  sliderHandle,
  type Box,
} from './cursorMath';

/*
 * CustomCursor — the site's sketched liquid cursor (WebGL2 SDF).
 *
 * Replaces the OS cursor with one shape drawn like the blueprint around it: a
 * wobbly white pencil outline filled with a faint grid. The grid is pinned to
 * the viewport, so moving the cursor reveals one fixed sheet of graph paper.
 * Free movement is a round dot; on hover it smooth-min's with a rounded box that
 * springs to wrap the element (one liquid body); on leave the box drains off
 * along the direction you left, down a tapering stream, back into the dot. The
 * pencil line "boils" (its wobble re-seeds) at 8fps, a hand-drawn "on twos/threes" pace.
 * Over white project media ([data-cursor-ink="paper"]) the ink fades to the
 * page blue so it stays visible. Geometry is springed / eased on the JS side;
 * the shader draws the outline + grid.
 *
 * Gating: activates only on fine-pointer (hover-capable) devices and stays off
 * under forced-colors (high contrast) so those users keep the system cursor;
 * honors prefers-reduced-motion (the wrap affordance is kept, the liquid motion
 * is stripped); hides the native cursor via the `cursor-hidden` class only while
 * the WebGL context is alive, so a lost context falls back to the OS cursor.
 * The rAF loop sleeps whenever nothing is animating and wakes on pointer input.
 * Mounted once in app/layout.tsx inside <body> (which has no
 * transform/filter/isolation ancestor) so it blends against the whole page.
 */

/* ---- Tunables (dial "subtle" by eye) ----------------------------- */

/** Diameter of the free cursor dot, in px. */
const DOT_SIZE = 18;
/** Default padding around the hovered element's rect, in px. A target can override
 *  it with a `data-cursor-pad` attribute (negative tightens the blob on small
 *  controls like the gallery chevrons). */
const HOVER_PAD = 8;
/** Max corner radius of the wrap, in px. Clamped to half the box's shorter side,
 *  so short targets become fully pill-ended; raise for rounder, lower for boxier. */
const MAX_RADIUS = 28;
/** Targets whose shorter side is at least this (px) get the full wrap. Smaller
 *  ones scale the default pad and the smin bulge down with their size, so the blob
 *  stays snug on icon buttons instead of dwarfing them. */
const SMALL_TARGET_SIZE = 48;
/** Floor for that scale (fraction of the full pad / bulge) on the tiniest targets. */
const SMALL_TARGET_MIN_SCALE = 0.25;

/** Geometry spring — overdamped + low stiffness gives a slow, smooth dot↔box
 *  transition with (almost) no rebound. Lower STIFFNESS = slower transition;
 *  lower DAMPING = less "boing". At this damping, keep stiffness under ~0.12 to
 *  stay non-bouncy (above that it starts to overshoot/oscillate again). */
const SPRING_STIFFNESS = 0.09; // engage: dot → box (slow)
const SPRING_DAMPING = 0.5; // <0.59 here = overdamped, no rebound
/** Release is a TIMED ease (ms), NOT a spring (a spring chases the moving cursor
 *  and always lags). Over this window the bulk reels onto the LIVE cursor along
 *  the pull axis and drains down the stream, landing exactly on it however you
 *  keep moving. Lower = snappier retract. */
const RELEASE_DURATION = 260;

/* ---- Click press — squish the whole shape while the pointer is held ---- */
/** Scale of the metaball while pressed (1 = none). A domain scale around the box
 *  center, so the free dot and the wrapped blob shrink the same way. */
const PRESS_SCALE = 0.8;
/** Press spring — snappy, with a little rebound on release. */
const PRESS_STIFFNESS = 0.35;
const PRESS_DAMPING = 0.55;

/** Cap the cursor canvas backing-store DPR. A full-viewport canvas at full
 *  device-pixel-ratio is a lot of fragments every frame; 1.5 keeps the blob crisp
 *  while cutting the per-frame GPU + upload cost (which is what starves the cursor
 *  during the frame-by-frame scene transitions). */
const CURSOR_MAX_DPR = 1.5;

/** The canvas is sized to the blob's bounding box (not the viewport), so each
 *  frame shades and composites a small rect instead of the whole screen.
 *  CANVAS_PAD is the margin (px) around the dot/box union for the smin bridge
 *  bulge (~SMIN_K/4 ≈ 12), the pencil wobble, and AA, so the shape never clips
 *  at the canvas edge. */
const CANVAS_PAD = 28;
/** Quantize the canvas CSS size to this step (px) so the backing store is only
 *  reallocated when it crosses a bucket — resizing the drawing buffer every frame
 *  is expensive. The extra transparent margin costs next to nothing. */
const CANVAS_STEP = 32;

/* ---- Iframe hand-off --------------------------------------------- */
/** A cross-origin iframe (the YouTube player) runs in its own process under site
 *  isolation, and the page gets NO event when the pointer crosses into it — no
 *  pointerover, no pointerout, and :hover stays stale — so the dot would freeze
 *  at the last position seen, just short of the edge. The only tell is that
 *  pointermoves stop mid-motion. After this long (ms) without one, probe the
 *  spots the pointer was heading for. */
const IFRAME_PROBE_DELAY = 60;
/** How far ahead to probe, in ms of the last velocity. The final event lands up
 *  to one event interval (~8–33ms) short of the edge. A hand coming to rest has
 *  slowed down first, so these points collapse onto the dot and a stop beside
 *  the iframe doesn't trip it. */
const IFRAME_PROBE_LOOKAHEAD_MS = [8, 16, 24, 32];
/** A gap longer than this (ms) between moves means the pointer had stopped;
 *  velocity from it is treated as zero. */
const VELOCITY_MAX_GAP = 100;

/* ---- Shader-side tunables (injected as GLSL float literals) ------- */
/** Smooth-min radius in px (bigger = longer liquid bridge dot↔box). Sized to
 *  ~RELEASE_DISTANCE so the wrap stays visibly connected to the cursor while it
 *  "holds on" past the edge, instead of detaching before it lets go. */
const SMIN_K = 48;

/* ---- Pencil look ---------------------------------------------------- */
/** Grid fill: line spacing (px) and opacity, fainter than the white outline. */
const GRID_SPACING = 10;
const GRID_ALPHA = 0.3;
/** Pencil wobble of the outline, in px (two noise octaves: broad + fine). */
const WOBBLE_AMP = 3.2;
const WOBBLE_FINE_AMP = 1.1;
/** The line re-seeds its wobble at this rate (slower than the 12fps scene frames). */
const BOIL_FPS = 8;
/** Ink colors (0..1 RGB): white on the page, page blue over white media.
 *  Keep in sync with INK / PAPER in src/theme.ts. */
const INK_WHITE = [1, 1, 1] as const;
const INK_PAPER = [0, 65 / 255, 186 / 255] as const;
/** How fast the ink fades between white and blue (ms, ~time constant). */
const INK_FADE_MS = 90;
/** Containers whose white media need the blue ink. */
const PAPER_INK_SELECTOR = '[data-cursor-ink="paper"]';

/** A slider's handle (.ex-range in globals.css), the space around it when
 *  wrapped, and how near the pointer has to be to wrap it, all in px. */
const HANDLE_SIZE = 12;
const HANDLE_PAD = 5;
const HANDLE_SLACK = 6;

/** Clickable things the cursor wraps (the site's text labels, plus the handles
 *  of range sliders). */
const TARGET_SELECTOR = 'a, button, [role="button"], input[type="range"]';
/** Marker on clickable non-text controls (icon buttons) that must NOT wrap. */
const SKIP_SELECTOR = '[data-cursor-skip]';

const isSlider = (el: Element | null): el is HTMLInputElement => el instanceof HTMLInputElement && el.type === 'range';

/** The part of a target the cursor wraps: all of it, or just a slider's handle. */
function wrapBox(target: Element): Box {
  const rect = target.getBoundingClientRect();
  if (!isSlider(target)) return rect;
  // A range input without these uses 0 and 100.
  const min = target.min === '' ? 0 : Number(target.min);
  const max = target.max === '' ? 100 : Number(target.max);
  return sliderHandle(rect, min, max, target.valueAsNumber, HANDLE_SIZE);
}

/** Resolve the clickable target under the pointer. Native disabled controls,
 * aria-disabled controls, and anchors without href must keep the free cursor:
 * none of them will respond to a click. */
function clickableTargetFrom(node: EventTarget | null): Element | null {
  const element = node instanceof Element ? node : null;
  const target = element?.closest(TARGET_SELECTOR) ?? null;
  if (
    !target ||
    target.closest(SKIP_SELECTOR) ||
    target.matches(':disabled') ||
    target.getAttribute('aria-disabled') === 'true' ||
    (target instanceof HTMLAnchorElement && !target.hasAttribute('href'))
  ) {
    return null;
  }
  return target;
}

/** The target to wrap with the pointer at `x`, `y`: a slider only counts near its handle. */
function wrapTargetFrom(node: EventTarget | null, x: number, y: number): Element | null {
  const target = clickableTargetFrom(node);
  return isSlider(target) && !isInside(wrapBox(target), x, y, HANDLE_SLACK) ? null : target;
}

/** Only activate on devices with a real hovering, fine pointer (mouse/trackpad).
 *  On touch / coarse-pointer devices we render nothing and leave the OS cursor. */
const FINE_POINTER_QUERY = '(hover: hover) and (pointer: fine)';
/** Media query for users who asked the OS to reduce motion. */
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
/** Media query for Windows High Contrast and similar forced-color modes. */
const FORCED_COLORS_QUERY = '(forced-colors: active)';
/** Class added to <html> to hide the native cursor while ours is active. */
const HIDE_NATIVE_CURSOR_CLASS = 'cursor-hidden';

type Mode = 'free' | 'pinned' | 'releasing';

/** Format a JS number as a GLSL float literal (always has a decimal point). */
const glf = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

export default function CustomCursor() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Device gating: do nothing on touch / coarse-pointer devices. We neither
    // render a visible cursor nor hide the native one (the blank, transparent,
    // pointer-events:none canvas left in the DOM is inert).
    // Forced-colors users get the system cursor, which follows their contrast theme.
    if (!window.matchMedia(FINE_POINTER_QUERY).matches) return;
    if (window.matchMedia(FORCED_COLORS_QUERY).matches) return;

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      depth: false,
      stencil: false,
      antialias: false,
      premultipliedAlpha: true,
    });
    if (!gl) {
      // Graceful fail: leave the canvas blank so the page still works.
      console.warn('CustomCursor: WebGL2 unavailable; custom cursor disabled.');
      return;
    }

    const root = document.documentElement;

    // Reduced motion: keep the wrap-on-hover affordance, but snap the engage /
    // release (no spring, no drain) and hold the pencil line still. Tracked live.
    const reducedMotionMq = window.matchMedia(REDUCED_MOTION_QUERY);
    let reducedMotion = reducedMotionMq.matches;

    /* -------- shader helpers (mirrors RevealFluid.tsx) -------------- */
    const createShader = (type: number, src: string) => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error('CustomCursor shader error:', gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    };
    const createProgram = (vsSrc: string, fsSrc: string) => {
      const vs = createShader(gl.VERTEX_SHADER, vsSrc);
      const fs = createShader(gl.FRAGMENT_SHADER, fsSrc);
      if (!vs || !fs) return null;
      const p = gl.createProgram();
      if (!p) return null;
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        console.error('CustomCursor link error:', gl.getProgramInfoLog(p));
        return null;
      }
      return p;
    };

    const vs = `#version 300 es
      in vec2 a_position;
      void main() {
        gl_Position = vec4(a_position, 0.0, 1.0);
      }
    `;

    // All math is in CSS px with a top-left origin (matching DOM coords). We
    // convert gl_FragCoord (physical px, bottom-left) accordingly.
    const fs = `#version 300 es
      precision highp float;
      out vec4 fragColor;

      uniform vec2  u_resolution; // CSS px
      uniform float u_dpr;
      uniform float u_boil;       // pencil wobble seed; steps at BOIL_FPS (fixed under reduced motion)
      uniform vec3  u_ink;        // line color (white, or page blue over white media)
      uniform vec2  u_cursor;     // DOM px, dot center
      uniform float u_dotRadius;  // px
      uniform vec4  u_box;        // cx, cy, halfW, halfH (DOM px)
      uniform float u_corner;     // px
      uniform float u_bridge;     // 0..1 — dot↔box smooth-min strength
      uniform float u_sminScale;  // 0..1 — shrinks the smin radius on small targets
      uniform float u_stream;     // 0..1 — release drain stream (cursor→bulk cone)
      uniform float u_press;      // press squish scale (1 = none, <1 = smaller)
      uniform vec2  u_origin;     // canvas top-left in viewport CSS px

      // Signed distance to a rounded box centered at the origin.
      float sdRoundBox(vec2 p, vec2 b, float r) {
        vec2 q = abs(p) - b + vec2(r);
        return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
      }

      // Polynomial smooth-min (merges two SDFs into one liquid body).
      float smin(float a, float b, float k) {
        float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
        return mix(b, a, h) - k * h * (1.0 - h);
      }

      // Signed distance to a 2D rounded cone (tapered capsule) from a (radius r1)
      // to b (radius r2). One swept shape, so its two ends can never separate at
      // speed — it just stretches and tapers. (iq)
      float sdRoundedCone(vec2 p, vec2 a, vec2 b, float r1, float r2) {
        vec2 ba = b - a;
        float l2 = dot(ba, ba);
        float rr = r1 - r2;
        float a2 = l2 - rr * rr;
        float il2 = 1.0 / l2;
        vec2 pa = p - a;
        float y = dot(pa, ba);
        float z = y - l2;
        vec2 xv = pa * l2 - ba * y;
        float x2 = dot(xv, xv);
        float y2 = y * y * l2;
        float z2 = z * z * l2;
        float kk = sign(rr) * rr * rr * x2;
        if (sign(z) * a2 * z2 > kk) return sqrt(x2 + z2) * il2 - r2;
        if (sign(y) * a2 * y2 < kk) return sqrt(x2 + y2) * il2 - r1;
        return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
      }

      float hash(vec2 p) {
        p = fract(p * vec2(123.34, 345.45));
        p += dot(p, p + 34.345);
        return fract(p.x * p.y);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      void main() {
        // physical, bottom-left  ->  CSS px, top-left (canvas-local), then offset
        // by the canvas origin so all the geometry below stays in viewport coords
        // even though the canvas only covers the blob's bounding box.
        vec2 page = gl_FragCoord.xy / u_dpr;
        page.y = u_resolution.y - page.y;
        page += u_origin;

        // Press squish: domain-scale the whole shape around the box center, so the
        // free dot and the wrapped blob shrink uniformly while the pointer is held.
        // (The pencil texture below samples the unsquished page position.)
        vec2 p = u_box.xy + (page - u_box.xy) / u_press;

        vec2 boxCenter = u_box.xy;
        vec2 boxHalf = u_box.zw;
        float corner = min(u_corner, min(boxHalf.x, boxHalf.y));
        float dBox = sdRoundBox(p - boxCenter, boxHalf, corner);

        // Cursor dot: a plain circle at the live pointer (no trail). All the gooey
        // behaviour lives in the box wrap and the release stream below.
        float dCursor = length(p - u_cursor) - u_dotRadius;

        // Merge the dot into the box. u_bridge tracks the wrap amount (full when
        // wrapped, easing to 0 on release), so the box melts back into the cursor
        // as one gooey body and the smin inflation deflates to nothing as it lands
        // — no leftover circle. ≈0 when free → the box is just the dot, a no-op.
        float k = mix(0.001, ${glf(SMIN_K)} * u_sminScale, u_bridge);
        float d = smin(dCursor, dBox, k);

        // Tablecloth stream: while releasing, a tapered cone from the live cursor
        // (head, dot radius) to the trailing bulk (box center, ~bulk radius) keeps
        // the neck solid, so the bulk drains into the cursor and can NEVER pinch
        // off into a separate circle however far it trails. Gated by u_stream (0
        // when free/pinned). Guard skips the degenerate near-coincident /
        // containment case (bulk reeled onto the cursor) that would NaN the cone.
        if (u_stream > 0.001) {
          vec2 sb = boxCenter - u_cursor;
          float bulkR = min(boxHalf.x, boxHalf.y);
          float srr = bulkR - u_dotRadius;
          if (dot(sb, sb) > srr * srr + 1.0) {
            float dStream = sdRoundedCone(p, u_cursor, boxCenter, u_dotRadius, bulkR);
            d = smin(d, dStream, k);
          }
        }

        // Undo the press domain scale so distances are back in real px.
        d *= u_press;

        // Pencil wobble: page-anchored noise nudges the distance field, re-seeded
        // each boil step so the line jitters like the hand-drawn frames.
        vec2 seed = vec2(u_boil * 17.31, u_boil * 9.13);
        float dw = d
          + (noise(page * 0.07 + seed) - 0.5) * ${glf(WOBBLE_AMP)}
          + (noise(page * 0.21 + seed * 1.7) - 0.5) * ${glf(WOBBLE_FINE_AMP)};

        // Outline: a ~1.4px pencil line with grain, so it reads drawn, not vector.
        float line = 1.0 - smoothstep(0.55, 1.45, abs(dw));
        line *= 0.72 + 0.28 * noise(page * 0.85 + seed * 3.0);

        // Grid fill, pinned to the page: horizontal + vertical lines, slightly
        // wavy, fainter than the outline, and only inside the shape.
        vec2 gp = page + (vec2(noise(page * 0.05 + seed), noise(page * 0.05 - seed)) - 0.5) * 1.2;
        vec2 gf = fract(gp / ${glf(GRID_SPACING)});
        vec2 gd = min(gf, 1.0 - gf) * ${glf(GRID_SPACING)}; // px to the nearest line, per axis
        vec2 onGrid = 1.0 - smoothstep(vec2(0.2), vec2(0.85), gd);
        float inside = 1.0 - smoothstep(-1.5, 0.0, dw);
        float grid = max(onGrid.x, onGrid.y) * inside * ${glf(GRID_ALPHA)};
        grid *= 0.8 + 0.2 * noise(page * 0.6 + seed * 2.0);

        float alpha = max(line, grid);

        // Premultiplied ink (premultipliedAlpha:true).
        fragColor = vec4(u_ink * alpha, alpha);
      }
    `;

    // Build every GL resource. Called once at mount and again after a lost
    // context is restored (all old handles are dead by then).
    const initGL = () => {
      const program = createProgram(vs, fs);
      if (!program) return null;
      const u = {
        resolution: gl.getUniformLocation(program, 'u_resolution'),
        dpr: gl.getUniformLocation(program, 'u_dpr'),
        boil: gl.getUniformLocation(program, 'u_boil'),
        ink: gl.getUniformLocation(program, 'u_ink'),
        cursor: gl.getUniformLocation(program, 'u_cursor'),
        dotRadius: gl.getUniformLocation(program, 'u_dotRadius'),
        box: gl.getUniformLocation(program, 'u_box'),
        corner: gl.getUniformLocation(program, 'u_corner'),
        bridge: gl.getUniformLocation(program, 'u_bridge'),
        sminScale: gl.getUniformLocation(program, 'u_sminScale'),
        stream: gl.getUniformLocation(program, 'u_stream'),
        press: gl.getUniformLocation(program, 'u_press'),
        origin: gl.getUniformLocation(program, 'u_origin'),
      };

      const quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const aPos = gl.getAttribLocation(program, 'a_position');
      return { program, u, quadBuf, aPos };
    };

    let glRes = initGL();
    if (!glRes) return;
    root.classList.add(HIDE_NATIVE_CURSOR_CLASS);

    /* -------- cursor state machine --------------------------------- */
    let mode: Mode = 'free';
    let activeEl: Element | null = null;
    // Wrap padding for the active target (px). Defaults to HOVER_PAD; a target can
    // override it with data-cursor-pad (negative = a tighter blob, e.g. chevrons).
    let activePad = HOVER_PAD;
    // True when activePad came from data-cursor-pad (honored as-is, not size-scaled).
    let padOverridden = false;
    let pointerX = -9999;
    let pointerY = -9999;
    let hasPointer = false;
    // True while a pointer button is held down (drives the press squish).
    let pressed = false;
    // A range slider being dragged. Its handle stays wrapped while held even if
    // the pointer drifts off it, since the drag still belongs to it.
    let heldEl: Element | null = null;
    // Where the wrapped slider handle was last frame, so the wrap moves with it.
    let handleX: number | null = null;
    // Pointer velocity (px/ms) from the last two moves, for the iframe probe.
    let velX = 0;
    let velY = 0;
    let lastMoveTime: number | null = null;
    let probeTimer: ReturnType<typeof setTimeout> | null = null;
    // True while the pointer is inside the window and the window is focused.
    let inWindow = false;
    // Last visibility we wrote, so we only touch the DOM when it flips.
    let lastVisible = false;
    let destroyed = false;
    let rafId: number | null = null;
    // While the free dot is idle the loop sleeps between boil steps on a timer
    // instead of running every frame.
    let boilTimer: ReturnType<typeof setTimeout> | null = null;
    // 0 = white ink, 1 = page-blue ink (over white media); eased toward overPaper.
    let overPaper = false;
    let inkMix = 0;
    // Timestamp of the last rendered frame, for time-based springs. Reset when
    // the loop wakes from sleep so the first frame steps one nominal frame.
    let lastFrame: number | null = null;
    // Real time since the previous frame (ms), read by settle().
    let frameDt = SPRING_FRAME_MS;

    const cx: Spring = { value: -9999, velocity: 0 };
    const cy: Spring = { value: -9999, velocity: 0 };
    const w: Spring = { value: DOT_SIZE, velocity: 0 };
    const h: Spring = { value: DOT_SIZE, velocity: 0 };
    const grow: Spring = { value: 0, velocity: 0 };
    // Press squish: 1 at rest, springs toward PRESS_SCALE while the pointer is held.
    const press: Spring = { value: 1, velocity: 0 };
    // Smin-radius scale for the current target (1 = full bulge). Springed with the
    // geometry so hopping between big and small targets doesn't pop; held during
    // release so the drain keeps the size it let go with.
    const sminScale: Spring = { value: 1, velocity: 0 };

    // Timed-release state: snapshot of the wrap's size when it lets go, the start
    // time, and the pull axis (unit) + how far the bulk starts behind the cursor
    // along it — the bulk reels from relTrail → 0 down this axis as it deflates.
    let relStart: number | null = null;
    let relDirX = 0;
    let relDirY = 0;
    let relTrail = 0;
    let relW = 0;
    let relH = 0;
    let relG = 0;

    const snap = (s: Spring, target: number) => {
      s.value = target;
      s.velocity = 0;
    };
    // Settle a spring toward its target — instant under reduced motion, else spring.
    const settle = (s: Spring, target: number) => {
      if (reducedMotion) snap(s, target);
      else stepSpringDt(s, target, SPRING_STIFFNESS, SPRING_DAMPING, frameDt);
    };

    // Start the loop if it is asleep. Every input that can change what's drawn
    // calls this; the loop puts itself back to sleep once the dot is at rest.
    const wake = () => {
      if (boilTimer !== null) {
        clearTimeout(boilTimer);
        boilTimer = null;
      }
      if (destroyed || !glRes || rafId !== null) return;
      lastFrame = null;
      rafId = requestAnimationFrame(render);
    };

    const cursorDpr = () => Math.min(window.devicePixelRatio || 1, CURSOR_MAX_DPR);

    const render = (now: number) => {
      rafId = null;
      if (destroyed || !glRes) return;
      const { program, u, quadBuf, aPos } = glRes;
      frameDt = lastFrame === null ? SPRING_FRAME_MS : now - lastFrame;
      lastFrame = now;

      let rect: Box | null = null;
      if (mode === 'pinned') {
        const target = activeEl;
        const connected = target?.isConnected ?? false;
        const inert = target ? target.closest('[inert]') !== null : false;
        rect = target && connected && !inert ? wrapBox(target) : null;
        const pointerInside =
          rect !== null &&
          (isInside(rect, pointerX, pointerY, isSlider(target) ? HANDLE_SLACK : 0) || target === heldEl);
        const releaseTarget = shouldReleasePinnedTarget({
          connected,
          inert,
          pointerInside,
        });
        if (releaseTarget) rect = null;
        if (!rect || (rect.width === 0 && rect.height === 0)) {
          activeEl = null;
          mode = 'releasing';
          rect = null;
        }
      }

      let tCX = pointerX;
      let tCY = pointerY;
      let tW = DOT_SIZE;
      let tH = DOT_SIZE;
      let tGrow = 0;
      if (mode === 'pinned' && rect) {
        tCX = rect.left + rect.width / 2;
        tCY = rect.top + rect.height / 2;
        // Small targets get a proportionally smaller pad (unless overridden) and
        // smin bulge, so the blob hugs icon buttons instead of swallowing them.
        const scale = wrapScaleForTarget(rect.width, rect.height, SMALL_TARGET_SIZE, SMALL_TARGET_MIN_SCALE);
        const pad = padOverridden ? activePad : activePad * scale;
        // Never let the wrap fall below the free dot, even with a negative pad.
        tW = Math.max(rect.width + pad * 2, DOT_SIZE);
        tH = Math.max(rect.height + pad * 2, DOT_SIZE);
        tGrow = 1;
        settle(sminScale, scale);
      }

      if (mode !== 'pinned') handleX = null;
      if (mode === 'free') {
        // Plain snappy dot.
        relStart = null;
        snap(cx, tCX);
        snap(cy, tCY);
        snap(w, tW);
        snap(h, tH);
        snap(grow, tGrow);
      } else if (mode === 'pinned') {
        // Engage: spring in slowly toward the wrapped box (snap under reduced motion).
        relStart = null;
        // The spring is too slow to keep up with a dragged handle, so carry the
        // wrap along with it.
        if (isSlider(activeEl)) {
          if (handleX !== null) cx.value += tCX - handleX;
          handleX = tCX;
        }
        settle(cx, tCX);
        settle(cy, tCY);
        settle(w, tW);
        settle(h, tH);
        settle(grow, tGrow);
      } else if (reducedMotion) {
        // Reduced motion: no drain — snap straight back to the dot at the pointer.
        relStart = null;
        snap(cx, pointerX);
        snap(cy, pointerY);
        snap(w, DOT_SIZE);
        snap(h, DOT_SIZE);
        snap(grow, 0);
        mode = 'free';
      } else {
        // Releasing: a directional "tablecloth" drain. The dot stays at the LIVE
        // cursor (your hand); the bulk (box) does NOT re-center on it. Instead it
        // trails BEHIND the cursor along the pull axis captured at let-go and reels
        // in (relTrail → 0) while it deflates, draining down the tapering stream
        // (the shader cone) until it gathers into the dot. Anchored to the live
        // cursor, so it lands exactly on it however you keep moving.
        if (relStart === null) {
          relStart = now;
          relW = w.value;
          relH = h.value;
          relG = grow.value;
          // Pull axis = box-center → cursor at let-go. This is the direction the
          // cursor left in, and starting the bulk relTrail px back along it puts
          // it exactly where it already is (continuous, no jump).
          const ddx = pointerX - cx.value;
          const ddy = pointerY - cy.value;
          relTrail = Math.hypot(ddx, ddy);
          relDirX = relTrail > 1e-3 ? ddx / relTrail : 0;
          relDirY = relTrail > 1e-3 ? ddy / relTrail : 0;
        }
        const elapsed = now - relStart;
        const tSize = Math.min(elapsed / RELEASE_DURATION, 1);
        const eSize = 1 - Math.pow(1 - tSize, 3); // ease-out: quick off, gentle landing
        const trail = relTrail * (1 - eSize); // bulk reels onto the cursor
        // Bulk sits `trail` px behind the LIVE cursor along the pull axis, so the
        // stream stretches out as you keep moving and shortens as it reels in.
        cx.value = pointerX - relDirX * trail;
        cy.value = pointerY - relDirY * trail;
        w.value = relW + (DOT_SIZE - relW) * eSize;
        h.value = relH + (DOT_SIZE - relH) * eSize;
        grow.value = relG + (0 - relG) * eSize;
        if (tSize >= 1) mode = 'free';
      }

      // Press squish toward PRESS_SCALE while held; springs back (with a little
      // rebound) on release. The shader applies it as a domain scale, so the free
      // dot and the wrapped blob shrink the same way.
      const pressTarget = pressed ? PRESS_SCALE : 1;
      if (reducedMotion) snap(press, pressTarget);
      else stepSpringDt(press, pressTarget, PRESS_STIFFNESS, PRESS_DAMPING, frameDt);
      const pressSettled = Math.abs(press.value - pressTarget) < 1e-3 && Math.abs(press.velocity) < 1e-3;
      if (pressSettled) snap(press, pressTarget);

      // Ink: fade between white and page blue as the pointer crosses white media.
      const inkTarget = overPaper ? 1 : 0;
      if (reducedMotion) inkMix = inkTarget;
      else inkMix += (inkTarget - inkMix) * (1 - Math.exp(-frameDt / INK_FADE_MS));
      if (Math.abs(inkTarget - inkMix) < 1e-3) inkMix = inkTarget;
      const inkSettled = inkMix === inkTarget;

      // Reveal only once a real pointer position is known and the window is
      // focused/entered, so re-entry/refocus never flashes the cursor at (0,0).
      const visible = hasPointer && inWindow;
      if (visible !== lastVisible) {
        canvas.style.opacity = visible ? '1' : '0';
        lastVisible = visible;
      }
      // Hidden: nothing to draw. Sleep until the pointer comes back.
      if (!visible) return;

      // ---- Fit the canvas to the blob's bounding box ------------------------
      // A full-viewport canvas would shade and composite the WHOLE screen every
      // frame (worst when the scene behind it is also animating). Sizing it to
      // the union of the dot and the wrapped/draining box — padded for the smin
      // bulge + pencil wobble — shrinks that to a small rect. Move it with a
      // compositor-only transform every frame; only reallocate the backing store
      // when the quantized size changes.
      const dpr = cursorDpr();
      const dotR = DOT_SIZE / 2;
      const halfW = w.value / 2;
      const halfH = h.value / 2;
      const minX = Math.min(pointerX - dotR, cx.value - halfW);
      const minY = Math.min(pointerY - dotR, cy.value - halfH);
      const maxX = Math.max(pointerX + dotR, cx.value + halfW);
      const maxY = Math.max(pointerY + dotR, cy.value + halfH);
      const originX = Math.floor(minX - CANVAS_PAD);
      const originY = Math.floor(minY - CANVAS_PAD);
      const cssW = Math.ceil((Math.ceil(maxX + CANVAS_PAD) - originX) / CANVAS_STEP) * CANVAS_STEP;
      const cssH = Math.ceil((Math.ceil(maxY + CANVAS_PAD) - originY) / CANVAS_STEP) * CANVAS_STEP;
      const pxW = Math.max(1, Math.round(cssW * dpr));
      const pxH = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
        canvas.style.width = `${pxW / dpr}px`;
        canvas.style.height = `${pxH / dpr}px`;
      }
      canvas.style.transform = `translate(${originX}px, ${originY}px)`;

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);

      gl.uniform2f(u.resolution, pxW / dpr, pxH / dpr);
      gl.uniform2f(u.origin, originX, originY);
      gl.uniform1f(u.dpr, dpr);
      // Under reduced motion the seed holds, so the pencil line stays still.
      gl.uniform1f(u.boil, reducedMotion ? 0 : Math.floor(now / (1000 / BOIL_FPS)) % 997);
      gl.uniform3f(
        u.ink,
        INK_WHITE[0] + (INK_PAPER[0] - INK_WHITE[0]) * inkMix,
        INK_WHITE[1] + (INK_PAPER[1] - INK_WHITE[1]) * inkMix,
        INK_WHITE[2] + (INK_PAPER[2] - INK_WHITE[2]) * inkMix,
      );
      // Hide the shape until a real pointer position is known.
      gl.uniform2f(u.cursor, hasPointer ? pointerX : -9999, hasPointer ? pointerY : -9999);
      gl.uniform1f(u.dotRadius, DOT_SIZE / 2);
      gl.uniform4f(u.box, cx.value, cy.value, w.value / 2, h.value / 2);
      gl.uniform1f(u.corner, MAX_RADIUS);
      // Bridge tracks grow in EVERY mode (including release). A polynomial smin
      // doesn't just connect shapes, it inflates their union by ~k/4 of radius;
      // letting bridge deflate with grow keeps it ~1 early (box still big/offset →
      // melts in as one body) and eases it to 0 exactly as the box lands, so the
      // release→free handoff is continuous (no popped-off leftover circle).
      gl.uniform1f(u.bridge, grow.value);
      gl.uniform1f(u.sminScale, sminScale.value);
      // Stream cone only while releasing — it forms the draining tablecloth neck.
      gl.uniform1f(u.stream, mode === 'releasing' ? 1.0 : 0.0);
      gl.uniform1f(u.press, Math.max(press.value, 0.4));

      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // A free dot with a settled press and ink only changes at the next boil
      // step, so sleep until then (or until input wakes it; for good under
      // reduced motion). Pinned keeps running to track the target's rect;
      // releasing runs until it lands.
      if (mode === 'free' && pressSettled && inkSettled) {
        if (!reducedMotion) {
          const step = 1000 / BOIL_FPS;
          boilTimer = setTimeout(wake, step - (now % step) + 1);
        }
        return;
      }
      rafId = requestAnimationFrame(render);
    };

    // Wrap `target`, reading its optional data-cursor-pad override.
    const pinTo = (target: Element) => {
      if (target !== activeEl) handleX = null;
      activeEl = target;
      const padAttr = target.getAttribute('data-cursor-pad');
      const parsedPad = padAttr === null ? NaN : parseFloat(padAttr);
      const slider = isSlider(target);
      padOverridden = Number.isFinite(parsedPad) || slider;
      activePad = Number.isFinite(parsedPad) ? parsedPad : slider ? HANDLE_PAD : HOVER_PAD;
      mode = 'pinned';
    };

    // Touch input on a hybrid device (touchscreen laptop with a trackpad) must
    // not drive the cursor: there is no pointer to follow after the finger lifts.
    const isTouch = (e: PointerEvent) => e.pointerType === 'touch';

    // The pointer went into an iframe, where the native cursor takes over. Hide
    // ours; the next pointermove back in this document shows it again.
    const hideForIframe = () => {
      inWindow = false;
      pressed = false;
      if (mode === 'pinned') {
        activeEl = null;
        mode = 'releasing';
      }
      wake();
    };
    const probeForIframe = () => {
      probeTimer = null;
      if (!inWindow) return;
      for (const t of IFRAME_PROBE_LOOKAHEAD_MS) {
        const hit = document.elementFromPoint(pointerX + velX * t, pointerY + velY * t);
        if (hit instanceof HTMLIFrameElement) {
          hideForIframe();
          return;
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isTouch(e)) return;
      // Some browsers (no site isolation) do report moves over the iframe element.
      if (e.target instanceof HTMLIFrameElement) {
        hideForIframe();
        return;
      }
      const gap = lastMoveTime === null ? Infinity : e.timeStamp - lastMoveTime;
      if (gap > 0 && gap <= VELOCITY_MAX_GAP) {
        velX = (e.clientX - pointerX) / gap;
        velY = (e.clientY - pointerY) / gap;
      } else if (gap > VELOCITY_MAX_GAP) {
        velX = 0;
        velY = 0;
      }
      lastMoveTime = e.timeStamp;
      if (probeTimer !== null) clearTimeout(probeTimer);
      probeTimer = setTimeout(probeForIframe, IFRAME_PROBE_DELAY);
      pointerX = e.clientX;
      pointerY = e.clientY;
      overPaper = e.target instanceof Element && e.target.closest(PAPER_INK_SELECTOR) !== null;
      if (!hasPointer) {
        cx.value = pointerX;
        cy.value = pointerY;
      }
      hasPointer = true;
      inWindow = true;

      // Match the browser's real hit target on every move. The old cursor kept
      // its wrap for 15–30px after leaving a control, which advertised a click
      // that the browser would send elsewhere. A slider being dragged keeps it.
      const target = heldEl ?? wrapTargetFrom(e.target, pointerX, pointerY);
      if (target) {
        pinTo(target);
      } else if (mode === 'pinned') {
        activeEl = null;
        mode = 'releasing';
      }
      wake();
    };
    // Delegated targeting (capture phase): wrap when the pointer enters a clickable
    // text label, ignoring disabled controls and icon controls flagged with
    // data-cursor-skip. Pointer movement above releases the wrap as soon as the
    // browser's hit target is no longer clickable.
    const onPointerOver = (e: PointerEvent) => {
      if (isTouch(e)) return;
      // A cross-origin iframe (the YouTube player) swallows pointer events and
      // shows the native cursor, so hide ours instead of freezing it at the
      // iframe's edge. The next pointermove back in this document shows it again.
      if (e.target instanceof HTMLIFrameElement) {
        hideForIframe();
        return;
      }
      if (heldEl) return;
      const target = wrapTargetFrom(e.target, e.clientX, e.clientY);
      if (target) {
        pinTo(target);
        wake();
      }
    };

    // Pointer entered / left the window entirely, and window focus changes (e.g.
    // tab/app switch). `focus` restores the cursor after alt-tabbing back without
    // moving the pointer; visibility still gates on hasPointer so it never flashes.
    const onPointerEnter = () => {
      inWindow = true;
      wake();
    };
    const onPointerLeave = () => {
      inWindow = false;
      pressed = false;
      heldEl = null;
      wake();
    };
    const onFocus = () => {
      inWindow = true;
      wake();
    };
    const onBlur = () => {
      inWindow = false;
      pressed = false;
      heldEl = null;
      wake();
    };
    const onReducedMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      wake();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (isTouch(e)) return;
      pressed = true;
      const target = clickableTargetFrom(e.target);
      heldEl = isSlider(target) ? target : null;
      // Pressing anywhere on the track brings the handle to the pointer.
      if (heldEl) pinTo(heldEl);
      wake();
    };
    const onPointerUp = () => {
      pressed = false;
      heldEl = null;
      wake();
    };

    // GPU reset, GPU switch, or the browser evicting this context to make room
    // for newer ones. Without this the native cursor stays hidden while ours can
    // no longer draw, leaving no cursor at all. preventDefault() opts in to a
    // webglcontextrestored event.
    const onContextLost = (e: Event) => {
      e.preventDefault();
      glRes = null;
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = null;
      if (boilTimer !== null) clearTimeout(boilTimer);
      boilTimer = null;
      canvas.style.opacity = '0';
      lastVisible = false;
      root.classList.remove(HIDE_NATIVE_CURSOR_CLASS);
    };
    const onContextRestored = () => {
      glRes = initGL();
      if (!glRes) return;
      root.classList.add(HIDE_NATIVE_CURSOR_CLASS);
      wake();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    document.addEventListener('pointerover', onPointerOver, true);
    root.addEventListener('pointerenter', onPointerEnter);
    root.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    reducedMotionMq.addEventListener('change', onReducedMotionChange);
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);
    wake();

    return () => {
      destroyed = true;
      if (probeTimer !== null) clearTimeout(probeTimer);
      if (boilTimer !== null) clearTimeout(boilTimer);
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      document.removeEventListener('pointerover', onPointerOver, true);
      root.removeEventListener('pointerenter', onPointerEnter);
      root.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      reducedMotionMq.removeEventListener('change', onReducedMotionChange);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      root.classList.remove(HIDE_NATIVE_CURSOR_CLASS);
      if (glRes) {
        gl.deleteBuffer(glRes.quadBuf);
        gl.deleteProgram(glRes.program);
      }
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      style={{
        position: 'fixed',
        left: 0,
        top: 0,
        // Size + position are driven each frame by the rAF loop so the canvas only
        // covers the blob (keeps per-frame shading + compositing to a small rect).
        // Start tiny and off-screen until the first frame places it.
        width: '1px',
        height: '1px',
        transform: 'translate(-9999px, -9999px)',
        transformOrigin: 'top left',
        willChange: 'transform',
        display: 'block',
        pointerEvents: 'none',
        // Hidden until the rAF loop sees a real pointer position inside the window.
        opacity: 0,
        zIndex: 2147483647,
      }}
    />
  );
}
