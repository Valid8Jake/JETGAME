import { DARK, GLASS, GOLD, GREY, Mould, NOSE, PAINT, type Shape } from '../kit';
/** F-22: chined diamond nose, clipped-diamond wing, big canted fins, two flat nozzles. */
export default function f22(): Shape {
  const paint = new Mould(), detail = new Mould();
  paint.loft([
    { z: -9.4, y: -0.1, w: 0.04, up: 0.04, down: 0.04 }, { z: -8.3, y: -0.08, w: 0.42, up: 0.3, down: 0.27 }, { z: -7, y: -0.01, w: 0.76, up: 0.53, down: 0.45 }, { z: -6.6, y: 0, w: 0.86, up: 0.6, down: 0.5 },
    { z: -4.6, y: 0.05, w: 1.2, up: 0.82, down: 0.72, box: 0.3 }, { z: -2.6, y: 0.05, w: 1.75, up: 0.86, down: 0.85, box: 0.55 }, { z: 0.5, y: 0.05, w: 2.05, up: 0.82, down: 0.85, box: 0.65 },
    { z: 4, y: 0.05, w: 1.95, up: 0.66, down: 0.75, box: 0.7 }, { z: 6.6, y: 0.05, w: 1.6, up: 0.46, down: 0.55, box: 0.75 }, { z: 7.6, y: 0.05, w: 1.45, up: 0.36, down: 0.4, box: 0.75 },
  ], (z) => (z < -7.6 ? NOSE : PAINT));
  // Intakes beside the cockpit.
  for (const s of [1, -1]) {
    paint.loft([{ z: -3.9, y: -0.15, w: 0.5, up: 0.62, down: 0.6, box: 0.8 }, { z: -1, y: -0.05, w: 0.62, up: 0.68, down: 0.72, box: 0.8 }, { z: 2.5, y: 0, w: 0.4, up: 0.5, down: 0.6, box: 0.8 }], PAINT, s * 1.62);
    detail.loft([{ z: -3.96, y: -0.15, w: 0.4, up: 0.5, down: 0.48, box: 0.8 }, { z: -3.88, y: -0.15, w: 0.4, up: 0.5, down: 0.48, box: 0.8 }], DARK, s * 1.62);
    detail.loft([{ z: 6.4, y: 0.05, w: 0.72, up: 0.52, down: 0.5, box: 0.6 }, { z: 8.6, y: 0.05, w: 0.56, up: 0.36, down: 0.34, box: 0.8 }], (z) => (z > 8.5 ? DARK : GREY), s * 0.86);
  }
  paint.wing([1.7, 0.1, -2.9], [1.7, 0.1, 5.2], [6.7, 0, 2.3], [6.7, 0, 3.9], 0.34);
  paint.wing([1.5, 0.05, 5], [1.5, 0.05, 8.2], [4.4, 0, 7.6], [4.1, 0, 9.3], 0.2, 0);
  paint.wing([1.35, 0.5, 3.1], [1.35, 0.45, 7], [2.75, 3.1, 5.9], [2.75, 3.1, 7.6], 0.24, 0.24);
  detail.loft([{ z: -6.9, y: 0.42, w: 0.05, up: 0.05, down: 0.2 }, { z: -6, y: 0.5, w: 0.48, up: 0.5, down: 0.3 }, { z: -4.9, y: 0.58, w: 0.6, up: 0.72, down: 0.3 }, { z: -3.7, y: 0.62, w: 0.48, up: 0.5, down: 0.3 }, { z: -2.5, y: 0.7, w: 0.08, up: 0.12, down: 0.1 }], (_z, a) => (a > 0.14 && a < 0.36 ? GOLD : GLASS), 0, 16);
  return { paint, detail, nozzleSize: 0.55, nozzles: [[0.86, 0.05, 8.6], [-0.86, 0.05, 8.6]], wingtips: [[6.7, 0, 3.4], [-6.7, 0, 3.4]], hardpoints: [[6.7, 0, 2.6], [4.7, -0.5, 1.8], [3.1, -0.5, 1.2], [0.8, -0.95, 0.2]], wheels: [[0, -0.6, -5], [1.6, -0.6, 2.2], [-1.6, -0.6, 2.2]], stand: 2.3,
    cuts: { nose: -3.2, tail: 5, root: 2.1, fin: 0.72, finZ: 2.4 } };
}
