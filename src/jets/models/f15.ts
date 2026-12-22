import { Mould, NOSE, PAINT, canopy, intake, nozzle, sides, type Shape } from '../kit';
/** F-15: big slab wing, raked box intakes, two upright fins on booms, nozzles set wide and bare. */
export default function f15(): Shape {
  const paint = new Mould(), detail = new Mould();
  paint.loft([
    { z: -9.7, y: -0.2, w: 0.04, up: 0.04, down: 0.04 }, { z: -8.9, y: -0.16, w: 0.36, up: 0.32, down: 0.32 }, { z: -7.7, y: -0.08, w: 0.64, up: 0.56, down: 0.58 }, { z: -7.6, y: -0.08, w: 0.66, up: 0.57, down: 0.6 },
    { z: -6, y: 0, w: 0.82, up: 0.72, down: 0.76 }, { z: -4, y: 0.05, w: 0.92, up: 0.86, down: 0.86, box: 0.2 }, { z: -1.6, y: 0.05, w: 1.3, up: 0.82, down: 0.86, box: 0.5 }, { z: 2, y: 0.05, w: 1.7, up: 0.68, down: 0.82, box: 0.65 },
    { z: 5.2, y: 0.05, w: 1.6, up: 0.54, down: 0.7, box: 0.6 }, { z: 6.9, y: 0.05, w: 1.45, up: 0.42, down: 0.5, box: 0.6 },
  ], (z) => (z < -7.65 ? NOSE : PAINT), 0, 16);
  intake(paint, detail, [{ z: -4, y: -0.05, w: 0.5, up: 0.72, down: 0.76, box: 0.9, rake: -0.62 }, { z: -2, y: -0.02, w: 0.56, up: 0.7, down: 0.78, box: 0.88, rake: -0.2 }, { z: 1.5, y: 0, w: 0.56, up: 0.62, down: 0.74, box: 0.8 }, { z: 5.4, y: 0, w: 0.4, up: 0.45, down: 0.55, box: 0.7 }], 1.42);
  // Tail booms carry the fins and the tailplane, outside the engines.
  sides((s) => paint.loft([{ z: 2.6, y: 0.2, w: 0.2, up: 0.22, down: 0.25, box: 0.6 }, { z: 5, y: 0.12, w: 0.36, up: 0.32, down: 0.32, box: 0.7 }, { z: 8.7, y: 0.1, w: 0.26, up: 0.2, down: 0.2, box: 0.7 }], PAINT, s * 1.78));
  sides((s) => nozzle(detail, s * 0.78, 0.02, 6.3, 8.6, 0.68, 0.5));
  paint.wing([1.5, 0.48, -1.9], [1.5, 0.48, 4.6], [6.5, 0.34, 2.7], [6.2, 0.34, 4.5], 0.36, 0.1);
  paint.wing([1.8, 0.05, 5.7], [1.8, 0.05, 8.8], [4.3, 0.02, 7.9], [4.3, 0.02, 9.7], 0.2, 0);
  // The saw-tooth step in the tailplane's front edge.
  paint.wing([3, 0.03, 6.45], [3, 0.03, 8], [4.3, 0.02, 7.4], [4.3, 0.02, 8.6], 0.12, 0);
  paint.wing([1.8, 0.3, 4.2], [1.8, 0.3, 8.1], [1.86, 3.9, 7], [1.86, 3.9, 8.5], 0.24, 0.2);
  sides((s) => paint.loft([{ z: 6.7, y: 3.95, w: 0.03, up: 0.03, down: 0.03 }, { z: 7.1, y: 3.95, w: 0.1, up: 0.1, down: 0.1 }, { z: 8.7, y: 3.95, w: 0.06, up: 0.06, down: 0.06 }], [1, 0, 0], s * 1.86, 8));
  canopy(detail, { z0: -7, z1: -3.1, y0: 0.44, y1: 0.8, w: 0.58, h: 0.84 });
  return {
    paint, detail, nozzleSize: 0.5, nozzles: [[0.78, 0.02, 8.6], [-0.78, 0.02, 8.6]], wingtips: [[6.4, 0.34, 4.2], [-6.4, 0.34, 4.2]],
    hardpoints: [[6.5, 0.3, 3.3], [4.7, -0.12, 2.3], [3, -0.12, 1.4], [0.75, -0.95, 0.8]], wheels: [[0, -0.6, -5.2], [1.55, -0.5, 2.2], [-1.55, -0.5, 2.2]], stand: 2.35,
    cuts: { nose: -3.4, tail: 5.1, root: 1.98, fin: 0.62, finZ: 3.4 },
  };
}
