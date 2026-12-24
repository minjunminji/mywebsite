'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { SEGMENTS, STOPS } from '@/components/story/storyData';
import { buildFrameQueue } from '@/components/story/frameQueue';
import { frameLoader } from '@/components/story/frameLoader';
import { NAV_ASSEMBLY_MS, fillWindowT } from '@/components/story/navTiming';

const LOOP_INTERVAL_MS = 180;
const PLAYBACK_FPS = 12;
const SKIP_SPEED_MULTIPLIER = 2;
// A leg with no frames (mango <-> experience <-> play) still runs as a brief timed
// transition so the outgoing content fades out instead of hard-cutting.
const EMPTY_SEGMENT_HOLD_MS = 600;

// Smooth ease-in-out (cubic) for the nav fill sweep.
function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export type FramePlayer = {
  currentStop: number;
  /** Destination of the current/last navigation (equals currentStop when parked). */
  target: number;
  /** Dock position (top/size). Holds until arrival when moving backward. */
  position: number;
  /** Expansion position (projects sub-nodes). Always follows the target. */
  expandPosition: number;
  /** Continuous playhead in stop-space; drives the left-to-right black fill. */
  fillProgress: number;
  /** Direction of the most recent navigation: 1 forward, -1 backward. */
  navDir: number;
  isTransitioning: boolean;
  displayFrame: string;
  navigateTo: (target: number) => void;
};

/**
 * @param active when false (during the intro) the hook stays idle so the
 * parked rest-loop doesn't run and steal the displayed frame.
 */
export function useFramePlayer(active: boolean): FramePlayer {
  const [currentStop, setCurrentStop] = useState(0);
  const [target, setTarget] = useState(0);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [displayFrame, setDisplayFrame] = useState('');
  const [fillProgress, setFillProgress] = useState(0);
  const [navDir, setNavDir] = useState(1);

  const queueRef = useRef<string[]>([]);
  const queueIndexRef = useRef(0);
  const targetRef = useRef(0);
  const fillFromRef = useRef(0);
  const transitionMsRef = useRef(0);

  // Parked: animate the current stop's rest loop (or hold its still).
  useEffect(() => {
    if (!active || isTransitioning) {
      return;
    }

    setFillProgress(currentStop);

    const stop = STOPS[currentStop];

    const frames = stop.loop ?? [stop.still ?? ''];
    let frame = 0;
    let cancelled = false;
    let timer = 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const advance = async () => {
      if (!reducedMotion) frameLoader.prefetch(frames, frame);
      const src = frames[frame];
      const ready = !src || await frameLoader.load(src);
      if (cancelled) return;
      if (ready) setDisplayFrame(src);
      if (!stop.loop || reducedMotion) return;
      frame = (frame + 1) % frames.length;
      timer = window.setTimeout(() => { void advance(); }, LOOP_INTERVAL_MS);
    };
    void advance();
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [active, isTransitioning, currentStop]);

  // Transitioning: play the frame queue at a fixed FPS, while the nav fill
  // sweeps smoothly (eased, ~60fps) over the same window — synced at the
  // start/end but decoupled from the choppy frame stepping in between.
  useEffect(() => {
    if (!isTransitioning) {
      return;
    }

    let rafId = 0;
    let frameClock = 0;
    let startTime = 0;
    let lastTick = 0;
    const from = fillFromRef.current;
    const to = targetRef.current;
    // Skips (2+ stops) run at double speed and fill linearly so the ink tracks
    // the (linear) frames; single steps keep the eased feel.
    const isSkip = Math.abs(to - from) >= 2;
    const totalDuration = Math.max(transitionMsRef.current, 1);
    const frameDuration = totalDuration / Math.max(queueRef.current.length, 1);
    // Stop 0 is the landing, where the nav is undocked. Leaving it, hold the
    // ink until the bar has glided into the corner and drawn its lines;
    // returning, finish draining before arrival so the lines can retract.
    const holdStartMs = from === 0 ? NAV_ASSEMBLY_MS : 0;
    const holdEndMs = to === 0 ? NAV_ASSEMBLY_MS : 0;

    const tick = (timestamp: number) => {
      if (startTime === 0) {
        startTime = timestamp;
        frameClock = timestamp;
        lastTick = timestamp;
      }
      const elapsed = timestamp - lastTick;
      lastTick = timestamp;
      const queue = queueRef.current;
      const nextFrame = queue[queueIndexRef.current];
      frameLoader.prefetch(queue, queueIndexRef.current);
      if (nextFrame && frameLoader.status(nextFrame) === undefined) {
        // Keep the drawing and nav in sync while the next frame decodes.
        startTime += elapsed;
        frameClock += elapsed;
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      // Fill across the transition window (linear for skips, eased otherwise),
      // minus any assembly hold at the landing end.
      const t = fillWindowT(timestamp - startTime, totalDuration, holdStartMs, holdEndMs);
      const progress = isSkip ? t : easeInOut(t);
      setFillProgress(from + (to - from) * progress);

      // Advance the hand-drawn frames at a fixed FPS.
      if (timestamp - frameClock >= frameDuration) {
        frameClock = timestamp;
        const queue = queueRef.current;

        if (queueIndexRef.current >= queue.length) {
          setCurrentStop(to);
          setFillProgress(to);
          setIsTransitioning(false);
          return;
        }

        if (frameLoader.status(queue[queueIndexRef.current])) {
          setDisplayFrame(queue[queueIndexRef.current]);
        }
        queueIndexRef.current += 1;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => window.cancelAnimationFrame(rafId);
  }, [isTransitioning]);

  const navigateTo = useCallback(
    (next: number) => {
      if (isTransitioning || next === currentStop) {
        return; // ignore clicks mid-transition (v1)
      }

      const queue = buildFrameQueue(currentStop, next, SEGMENTS);
      targetRef.current = next;
      fillFromRef.current = currentStop;
      setTarget(next);
      setNavDir(next > currentStop ? 1 : -1);

      queueRef.current = queue;
      queueIndexRef.current = 0;

      if (queue.length === 0) {
        // No frames for this leg: hold briefly (transition stays "running" with
        // currentStop on the origin) so the outgoing content fades out and the
        // nav fill sweeps, then park — instead of an instant cut.
        transitionMsRef.current = EMPTY_SEGMENT_HOLD_MS;
        setIsTransitioning(true);
        return;
      }

      const speed = Math.abs(next - currentStop) >= 2 ? SKIP_SPEED_MULTIPLIER : 1;
      transitionMsRef.current = (queue.length / (PLAYBACK_FPS * speed)) * 1000;

      setIsTransitioning(true);
    },
    [currentStop, isTransitioning],
  );

  // Dock position (top/size): adopt the target immediately when moving forward
  // (dock ahead as you leave home), but hold the current layout when moving
  // backward so the bar only re-centers/re-sizes once it actually reaches home.
  const dockPosition = isTransitioning
    ? target > currentStop
      ? target
      : currentStop
    : currentStop;

  // Expansion position (projects sub-nodes): always follows the target, so the
  // sub-nodes collapse at the start of a move out and expand at the start of a
  // move in — independent of the dock move.
  const expandPosition = isTransitioning ? target : currentStop;

  return {
    currentStop,
    target,
    position: dockPosition,
    expandPosition,
    fillProgress,
    navDir,
    isTransitioning,
    displayFrame,
    navigateTo,
  };
}
