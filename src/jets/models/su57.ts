import { DARK, GLASS, Mould, NOSE, PAINT, canopy, intake, nozzle, sides, type Shape } from '../kit';
/** Su-57: broad flat arrowhead, movable strakes over deep intakes, tiny leaning fins, engines far apart round a short sting. */
export default function su57(): Shape {
  const paint = new Mould(), detail = new Mould();
  paint.loft([
    { z: -10, y: -0.24, w: 0.04, up: 0.03, down: 0.03 }, { z: -9.1, y: -0.2, w: 0.46, up: 0.3, down: 0.3 }, { z: -7.8, y: -0.1, w: 0.76, up: 0.52, down: 0.5 }, { z: -7.7, y: -0.1, w: 0.78, up: 0.53, down: 0.52 },
    { z: -6, y: 0.02, w: 0.96, up: 0.72, down: 0.68, box: 0.2 }, { z: -3.4, y: 0.1, w: 1.15, up: 0.86, down: 0.7, box: 0.25 }, { z: 0, y: 0.12, w: 1.2, up: 0.7, down: 0.5, box: 0.3 }, { z: 4.4, y: 0.06, w: 0.9, up: 0.42, down: 0.34, box: 0.4 }, { z: 8, y: 0.02, w: 0.42, up: 0.24, down: 0.24, box: 0.3 }, { z: 9.6, y: 0, w: 0.14, up: 0.1, down: 0.1 },
  ], (z) => (z < -7.75 ? NOSE : PAINT), 0, 16);
  paint.loft([{ z: -3.6, y: 0.1, w: 1.6, up: 0.2, down: 0.24, box: 0.6 }, { z: -0.4, y: 0.1, w: 2.45, up: 0.32, down: 0.3, box: 0.6 }, { z: 4.4, y: 0.04, w: 2.55, up: 0.28, down: 0.28, box: 0.6 }, { z: 7.2, y: 0.02, w: 2.2, up: 0.14, down: 0.14, box: 0.6 }]);
  intake(paint, detail, [{ z: -4.1, y: -0.42, w: 0.6, up: 0.42, down: 0.48, box: 0.75, rake: -0.7 }, { z: -2, y: -0.4, w: 0.66, up: 0.48, down: 0.54, box: 0.7, rake: -0.15 }, { z: 2, y: -0.28, w: 0.7, up: 0.52, down: 0.56, box: 0.5 }, { z: 6, y: -0.1, w: 0.66, up: 0.56, down: 0.56 }], 1.5);
  sides((s) => nozzle(detail, s * 1.5, -0.08, 5.9, 8.2, 0.66, 0.48));
  // Strake: a movable front lip with a notch behind it.
  paint.wing([0.7, 0.12, -6.8], [0.7, 0.12, -2], [1.7, 0.1, -4.2], [1.7, 0.1, -2], 0.16, 0);
  paint.wing([1.5, 0.1, -4.7], [1.5, 0.1, 0], [2.5, 0.08, -2.5], [2.5, 0.08, 0], 0.2, 0);
  paint.wing([2.1, 0.08, -2.9], [2.1, 0.08, 5.1], [6.95, 0, 3.2], [6.8, 0, 4.6], 0.32, 0.1);
  paint.wing([2.3, 0, 5.1], [2.3, 0, 8.2], [4.9, -0.02, 7.7], [4.8, -0.02, 9.1], 0.18, 0);
  paint.wing([2.1, 0.2, 4.4], [2.1, 0.15, 7.2], [3.05, 2.15, 6.5], [3.05, 2.15, 7.8], 0.2, 0.26);
  canopy(detail, { z0: -7.3, z1: -3.4, y0: 0.36, y1: 0.84, w: 0.62, h: 0.82 });
  detail.loft([{ z: -7.85, y: 0.36, w: 0.05, up: 0.05, down: 0.05 }, { z: -7.7, y: 0.39, w: 0.15, up: 0.16, down: 0.12 }, { z: -7.5, y: 0.41, w: 0.15, up: 0.14, down: 0.14 }], GLASS, 0.05, 8);
  detail.loft([{ z: -10.5, y: -0.24, w: 0.02, up: 0.02, down: 0.02 }, { z: -9.9, y: -0.24, w: 0.035, up: 0.035, down: 0.035 }], DARK, 0, 6);
  return {
    paint, detail, nozzleSize: 0.47, nozzles: [[1.5, -0.08, 8.2], [-1.5, -0.08, 8.2]], wingtips: [[6.85, 0, 4.4], [-6.85, 0, 4.4]],
    hardpoints: [[6.95, 0, 3.9], [5.1, -0.44, 2.8], [3.5, -0.44, 1.8], [0.42, -0.5, 0.8]], wheels: [[0, -0.5, -5.4], [2.35, -0.2, 2.2], [-2.35, -0.2, 2.2]], stand: 2.4,
    cuts: { nose: -3.3, tail: 4.7, root: 2.62, fin: 0.42, finZ: 3.8 },
  };
}
