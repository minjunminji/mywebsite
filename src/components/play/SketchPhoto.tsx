'use client';

import { useEffect, useRef } from 'react';
import { createPencilStroke } from '@/components/pencilStroke';
import { clipPathFor, wobbleLoop } from '@/components/piano/sketchOutline';
import { roundRectLoop } from '@/components/story/crumple';
import type { HobbyPhoto } from '@/components/story/storyData';

/*
 * SketchPhoto — a photo cut to a boiling pencil outline, the same line as the
 * project media's frame. Fills its parent's width at the photo's own shape.
 */

const BOIL_MS = 125;
const WOBBLE_AMP = 4;
const WOBBLE_FINE_AMP = 1.375;
const LINE_WIDTH = 1.4;
const RADIUS = 10;
const PAD = 6;

export default function SketchPhoto({ photo }: { photo: HobbyPhoto }) {
  const imgRef = useRef<HTMLImageElement>(null);
  const lineRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const img = imgRef.current;
    const canvas = lineRef.current;
    const ctx = canvas?.getContext('2d');
    if (!img || !canvas || !ctx) return undefined;
    const stroke = createPencilStroke(ctx);
    const reducedMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    let seed = 0;

    const draw = () => {
      const w = img.clientWidth;
      const h = img.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.round((w + 2 * PAD) * dpr);
      const ch = Math.round((h + 2 * PAD) * dpr);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      const loop = wobbleLoop(roundRectLoop(w, h, RADIUS), seed, WOBBLE_AMP, WOBBLE_FINE_AMP);
      img.style.clipPath = clipPathFor(loop, { x: 0, y: 0 });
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
    ro.observe(img);
    draw();
    return () => {
      window.clearInterval(boil);
      ro.disconnect();
    };
  }, [photo]);

  return (
    <div style={{ position: 'relative' }}>
      <img
        ref={imgRef}
        src={photo.src}
        alt={photo.alt}
        width={photo.width}
        height={photo.height}
        draggable={false}
        style={{ display: 'block', width: '100%', height: 'auto', userSelect: 'none' }}
      />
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
