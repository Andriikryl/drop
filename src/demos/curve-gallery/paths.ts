/**
 * Camera paths. In the original, a curve is drawn in Blender and exported as a JSON list of points
 * (with the axes remapped: Blender Z up becomes Three.js Y up, and Blender Y becomes -Z).
 * Here the same kind of list is generated from formulas, so the demo needs no .blend file or JSON.
 *
 * Every path is a CLOSED loop sampled into points: the camera can then circle forever without an end.
 */
export type Point = [number, number, number];

const SAMPLES = 400; // roughly the number of vertices a Blender curve export gives

function sample(f: (a: number) => Point): Point[] {
  return Array.from({ length: SAMPLES }, (_, i) => {
    const [x, y, z] = f((i / SAMPLES) * Math.PI * 2);
    return [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000, Math.round(z * 1000) / 1000] as Point;
  });
}

export const PATHS: { name: string; points: Point[] }[] = [
  {
    name: 'Wave',
    points: sample((a) => [92 * Math.cos(a), 38 * Math.sin(a) + 9 * Math.sin(3 * a), 6 * Math.sin(2 * a)]),
  },
  {
    name: 'Infinity',
    points: sample((a) => {
      const d = 1 + Math.sin(a) ** 2;
      return [105 * Math.cos(a) / d, 66 * Math.sin(a) * Math.cos(a) / d, 8 * Math.sin(a)];
    }),
  },
  {
    name: 'Rose',
    points: sample((a) => {
      const r = 74 * (0.62 + 0.38 * Math.cos(3 * a));
      return [r * Math.cos(a), r * Math.sin(a), 9 * Math.sin(3 * a)];
    }),
  },
  {
    name: 'Trefoil',
    points: sample((a) => [27 * (Math.sin(a) + 2 * Math.sin(2 * a)), 27 * (Math.cos(a) - 2 * Math.cos(2 * a)), -10 * Math.sin(3 * a)]),
  },
  {
    name: 'Lissajous',
    points: sample((a) => [95 * Math.sin(3 * a), 56 * Math.sin(2 * a), 8 * Math.cos(a)]),
  },
];
