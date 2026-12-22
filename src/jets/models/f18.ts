import { Mould, NOSE, PAINT, canopy, intake, nozzle, rail, sides, type Shape } from '../kit';
/** F/A-18: long curved strakes to the cockpit, nearly straight wing, two fins leaning out and set well forward of the tail. */
export default function f18(): Shape {
  const paint = new Mould(), detail = new Mould();
  paint.loft([
    { z: -8.55, y: -0.12, w: 0.03, up: 0.03, down: 0.03 }, { z: -7.8, y: -0.1, w: 0.32, up: 0.28, down: 0.28 }, { z: -6.7, y: -0.04, w: 0.55, up: 0.48, down: 0.48 }, { z: -6.6, y: -0.04, w: 0.57, up: 0.49, down: 0.5 },
    { z: -4.8, y: 0.04, w: 0.74, up: 0.66, down: 0.66 }, { z: -2.4, y: 0.08, w: 0.86, up: 0.82, down: 0.76, box: 0.2 }, { z: 0.6, y: 0.05, w: 1.15, up: 0.74, down: 0.78, box: 0.45 }, { z: 3.6, y: 0.05, w: 1.28, up: 0.6, down: 0.68, box: 0.55 }, { z: 6.6, y: 0.05, w: 1.1, up: 0.44, down: 0.48, box: 0.55 },
  ], (z) => (z < -6.65 ? NOSE : PAINT), 0, 16);
  intake(paint, detail, [{ z: -1.7, y: -0.32, w: 0.46, up: 0.42, down: 0.46, box: 0.3, rake: -0.3 }, { z: 0.2, y: -0.26, w: 0.52, up: 0.44, down: 0.5, box: 0.4 }, { z: 3.4, y: -0.12, w: 0.42, up: 0.36, down: 0.48, box: 0.5 }, { z: 5.6, y: 0, w: 0.3, up: 0.3, down: 0.36, box: 0.5 }], 1.12);
  sides((s) => nozzle(detail, s * 0.58, 0.04, 6.1, 7.9, 0.55, 0.42));
  // Strakes: an S-curve in three steps.
  paint.wing([0.5, 0.36, -5.6], [0.5, 0.36, 0], [0.98, 0.33, -4.3], [0.98, 0.33, 0], 0.12, 0);
  paint.wing([0.9, 0.34, -4.55], [0.9, 0.34, 0.5], [1.55, 0.3, -2.6], [1.55, 0.3, 0.5], 0.14, 0);
  paint.wing([1.4, 0.31, -3], [1.4, 0.31, 0.8], [2.05, 0.26, -0.5], [2.05, 0.26, 0.8], 0.16, 0);
  paint.wing([1.1, 0.28, -0.9], [1.1, 0.28, 3.4], [6, 0.12, 1.45], [6, 0.12, 3], 0.28, 0.12);
  rail(paint, 6.08, 0.12, 0.7, 3.6, 0.09, [1, 0, 0]);
  paint.wing([1.15, 0, 5.2], [1.15, 0, 7.6], [3.6, -0.1, 7.2], [3.6, -0.1, 8.55], 0.17, 0);
  paint.wing([1.15, 0.45, 1.9], [1.15, 0.45, 5.1], [2.2, 3.25, 4.1], [2.2, 3.25, 5.6], 0.22, 0.2);
  canopy(detail, { z0: -6.1, z1: -2.1, y0: 0.42, y1: 0.8, w: 0.55, h: 0.84 });
  return {
    paint, detail, nozzleSize: 0.42, nozzles: [[0.58, 0.04, 7.9], [-0.58, 0.04, 7.9]], wingtips: [[6.05, 0.12, 2.9], [-6.05, 0.12, 2.9]],
    hardpoints: [[6.17, 0.12, 1.9], [4.4, -0.3, 1.7], [2.8, -0.3, 1.2], [0.6, -0.95, 0.9]], wheels: [[0, -0.6, -4.6], [1.35, -0.6, 2.4], [-1.35, -0.6, 2.4]], stand: 2.3,
    cuts: { nose: -2.7, tail: 4.6, root: 1.5, fin: 0.72, finZ: 1.4 },
  };
}
