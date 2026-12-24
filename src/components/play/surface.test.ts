import { describe, expect, it } from 'vitest';
import { createSurface, type SeenPoints } from './surface';

/** Points from rows of [x, y, depth, light]. */
function seen(rows: readonly (readonly [number, number, number, number])[]): SeenPoints {
  const column = (i: number) => Float32Array.from(rows, (row) => row[i]);
  return {
    count: rows.length,
    cell: new Int32Array(rows.length),
    x: column(0),
    y: column(1),
    depth: column(2),
    slope: new Float32Array(rows.length),
    lit: column(3),
  };
}

/** A flat square from 0 to 40, with points `gap` apart on the left and right. */
function square(left: number, right: number, depth = 0, light = 0.5) {
  const rows: [number, number, number, number][] = [];
  for (let y = 0; y < 40; y += left) for (let x = 0; x < 20; x += left) rows.push([x, y, depth, light]);
  for (let y = 0; y < 40; y += right) for (let x = 20; x < 40; x += right) rows.push([x, y, depth, light]);
  return rows;
}

function alphaAt(points: SeenPoints, x: number, y: number) {
  const picture = createSurface()(points, 1)!;
  return picture.alpha[Math.floor(y - picture.y) * picture.width + Math.floor(x - picture.x)];
}

describe('the solid model', () => {
  it('is as bright where points are packed tight as where they are sparse', () => {
    const points = seen(square(0.5, 2));
    expect(alphaAt(points, 10, 20)).toBeGreaterThan(100);
    expect(Math.abs(alphaAt(points, 10, 20) - alphaAt(points, 30, 20))).toBeLessThanOrEqual(1);
  });

  it('hides what is behind', () => {
    const front = square(1, 1, 1, 0.2);
    const behind = square(1, 1, -1, 1);
    expect(alphaAt(seen([...behind, ...front]), 20, 20)).toBe(alphaAt(seen(front), 20, 20));
  });

  it('ends at its edge', () => {
    const points = seen(square(1, 1));
    expect(alphaAt(points, 37, 20)).toBeGreaterThan(100);
    expect(alphaAt(points, 43, 20)).toBe(0);
  });

  it('is nothing with no points in view', () => {
    const points = seen(square(4, 4));
    points.cell.fill(-1);
    expect(createSurface()(points, 1)).toBeNull();
  });

  it('forgets the last frame', () => {
    const shade = createSurface();
    shade(seen(square(1, 1, 5, 1)), 1);
    const again = shade(seen(square(1, 1, 0, 0.5)), 1)!;
    expect(again.alpha[Math.floor(20 - again.y) * again.width + Math.floor(20 - again.x)]).toBe(alphaAt(seen(square(1, 1)), 20, 20));
  });
});
