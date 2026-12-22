import { Mould, NOSE, PAINT, canopy, intake, nozzle, sides, type Shape } from '../kit';
/** F-14: swing wing set half back, two engines wide apart with a flat deck between, long two-seat canopy. */
export default function f14(): Shape {
  const paint = new Mould(), detail = new Mould();
  paint.loft([
    { z: -9.55, y: -0.1, w: 0.03, up: 0.03, down: 0.03 }, { z: -8.7, y: -0.08, w: 0.36, up: 0.32, down: 0.32 }, { z: -7.5, y: -0.02, w: 0.62, up: 0.54, down: 0.55 }, { z: -7.4, y: -0.02, w: 0.64, up: 0.55, down: 0.57 },
    { z: -5.6, y: 0.06, w: 0.8, up: 0.72, down: 0.74 }, { z: -3, y: 0.1, w: 0.86, up: 0.86, down: 0.8 }, { z: 0, y: 0.12, w: 0.92, up: 0.72, down: 0.56, box: 0.3 }, { z: 4, y: 0.12, w: 0.9, up: 0.46, down: 0.36, box: 0.5 }, { z: 7.6, y: 0.1, w: 0.7, up: 0.2, down: 0.2, box: 0.6 }, { z: 9, y: 0.1, w: 0.55, up: 0.07, down: 0.07, box: 0.6 },
  ], (z) => (z < -7.45 ? NOSE : PAINT), 0, 16);
  // The deck between the engines, then each long trunk.
  paint.loft([{ z: -2.6, y: 0.18, w: 1.3, up: 0.2, down: 0.16, box: 0.7 }, { z: 0.4, y: 0.2, w: 2.1, up: 0.26, down: 0.2, box: 0.7 }, { z: 5, y: 0.14, w: 2, up: 0.22, down: 0.2, box: 0.7 }, { z: 7.2, y: 0.1, w: 1.7, up: 0.12, down: 0.12, box: 0.7 }]);
  intake(paint, detail, [{ z: -3.5, y: -0.26, w: 0.52, up: 0.56, down: 0.62, box: 0.9, rake: -0.5 }, { z: -1.6, y: -0.24, w: 0.6, up: 0.58, down: 0.64, box: 0.85, rake: -0.15 }, { z: 2.4, y: -0.16, w: 0.68, up: 0.6, down: 0.64, box: 0.5 }, { z: 6.4, y: -0.02, w: 0.68, up: 0.62, down: 0.62 }], 1.45);
  sides((s) => nozzle(detail, s * 1.45, -0.02, 6.3, 8.5, 0.7, 0.5));
  // Fixed glove, then the moving wing.
  paint.wing([0.75, 0.26, -5], [0.75, 0.26, 1.5], [3.1, 0.24, -0.6], [3.1, 0.24, 2.4], 0.3, 0);
  paint.wing([2.3, 0.22, -0.9], [2.3, 0.22, 3], [8, 0.12, 4], [7.7, 0.12, 5.4], 0.26, 0.1);
  paint.wing([2, 0, 5.4], [2, 0, 8.3], [4.6, -0.06, 8], [4.6, -0.06, 9.4], 0.18, 0);
  paint.wing([1.5, 0.45, 3.9], [1.5, 0.45, 7.8], [1.85, 3.3, 6.6], [1.85, 3.3, 8.2], 0.24, 0.22);
  paint.wing([1.6, -0.45, 5.4], [1.6, -0.45, 7.1], [1.8, -1.15, 6.1], [1.8, -1.15, 7.1], 0.1, 0);
  canopy(detail, { z0: -7, z1: -2.2, y0: 0.4, y1: 0.86, w: 0.58, h: 0.84, peak: 0.4 });
  return {
    paint, detail, nozzleSize: 0.5, nozzles: [[1.45, -0.02, 8.5], [-1.45, -0.02, 8.5]], wingtips: [[7.8, 0.12, 5.1], [-7.8, 0.12, 5.1]],
    hardpoints: [[7.9, 0.12, 4.7], [5.4, -0.32, 3.1], [3.3, -0.32, 1.5], [0.42, -0.6, 1]], wheels: [[0, -0.6, -5.2], [2.35, -0.3, 2.6], [-2.35, -0.3, 2.6]], stand: 2.45,
    cuts: { nose: -3, tail: 5.2, root: 2.25, fin: 0.7, finZ: 3.6 },
  };
}
