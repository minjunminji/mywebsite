'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { createPencilStroke } from '@/components/pencilStroke';
import { clipPathFor, wobbleLoop } from '@/components/piano/sketchOutline';
import { roundRectLoop } from '@/components/story/crumple';

/*
 * SketchFrame — a photo or video cut to a boiling pencil outline, the same line
 * as the project media's frame. Fills its parent's width at the media's own shape.
 */

const BOIL_MS = 125;
const WOBBLE_AMP = 4;
const WOBBLE_FINE_AMP = 1.375;
const LINE_WIDTH = 1.4;
const RADIUS = 10;
const PAD = 6;

type Props = {
  active: boolean;
  /** The media's own size, for its shape. */
  width: number;
  height: number;
  children: ReactNode;
};

export default function SketchFrame({ active, width, height, children }: Props) {
  const clipRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!active) return;
    const clip = clipRef.current;
    const canvas = lineRef.current;
    const ctx = canvas?.getContext('2d');
    if (!clip || !canvas || !ctx) return undefined;
    const stroke = createPencilStroke(ctx);
    const reducedMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    let seed = 0;

    const draw = () => {
      const w = clip.clientWidth;
      const h = clip.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.round((w + 2 * PAD) * dpr);
      const ch = Math.round((h + 2 * PAD) * dpr);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      const loop = wobbleLoop(roundRectLoop(w, h, RADIUS), seed, WOBBLE_AMP, WOBBLE_FINE_AMP);
      clip.style.clipPath = clipPathFor(loop, { x: 0, y: 0 });
      ctx.setTransform(dpr, 0, 0, dpr, PAD * dpr, PAD * dpr);
      ctx.clearRect(-PAD, -PAD, w + 2 * PAD, h + 2 * PAD);
      stroke(loop, seed, LINE_WIDTH);
    };

    const boil = window.setInterval(() => {
      if (reducedMq.matches) return;
      seed = (seed + 1) % 997;
      draw();
    }, BOIL_MS);
    const ro = new ResizeObserver(draw);
    ro.observe(clip);
    draw();
    return () => {
      window.clearInterval(boil);
      ro.disconnect();
    };
  }, [active]);

  return (
    <div style={{ position: 'relative' }}>
      <div ref={clipRef} style={{ aspectRatio: `${width} / ${height}` }}>
        {children}
      </div>
      <canvas
        ref={lineRef}
        aria-hidden
        style={{
          position: 'absolute',
          left: -PAD,
          top: -PAD,
          width: `calc(100% + ${2 * PAD}px)`,
          height: `calc(100% + ${2 * PAD}px)`,
          pointerEvents: 'none',
        }}
      />
    </div>
  );
}
