import { DARK, Mould, NOSE, PAINT, STEEL, canopy, nozzle, sides, type Shape } from '../kit';
/** SR-71: a 30 m needle with a blade edge all the way round, round delta, spiked engines out on the wing with fins leaning in. */
export default function sr71(): Shape {
  const paint = new Mould(), detail = new Mould();
  paint.loft([
    { z: -14.9, y: -0.1, w: 0.04, up: 0.04, down: 0.04 }, { z: -13.6, y: -0.06, w: 0.36, up: 0.28, down: 0.24 }, { z: -12.1, y: 0, w: 0.58, up: 0.46, down: 0.38 }, { z: -12, y: 0, w: 0.6, up: 0.47, down: 0.39 },
    { z: -9, y: 0.06, w: 0.78, up: 0.66, down: 0.52 }, { z: -4, y: 0.06, w: 0.86, up: 0.74, down: 0.56 }, { z: 3, y: 0.05, w: 0.86, up: 0.7, down: 0.54 }, { z: 9, y: 0.05, w: 0.62, up: 0.5, down: 0.42 }, { z: 14, y: 0.05, w: 0.08, up: 0.08, down: 0.08 },
  ], (z) => (z < -12.05 ? NOSE : PAINT), 0, 16);
  // The blade edge, in three runs that widen toward the wing.
  paint.wing([0.02, -0.08, -14.7], [0.02, -0.08, -9], [1.05, -0.06, -11.6], [1.05, -0.06, -9], 0.14, 0);
  paint.wing([0.4, -0.06, -12.8], [0.4, -0.06, -2], [1.5, -0.04, -8.2], [1.5, -0.04, -2], 0.18, 0);
  paint.wing([0.6, -0.04, -9], [0.6, -0.04, 1], [1.75, -0.02, -3], [1.75, -0.02, 1], 0.22, 0);
  paint.wing([0.7, 0, -4.4], [0.7, 0, 11.4], [3.9, 0, 1.9], [3.9, 0, 11.2], 0.36, 0);
  paint.wing([3.9, 0, 1.9], [3.9, 0, 11.2], [7.4, 0, 6.6], [7.4, 0, 10.8], 0.26, 0);
  paint.wing([7.4, 0, 6.6], [7.4, 0, 10.8], [8.5, 0, 9], [8.3, 0, 10.6], 0.1, 0.55);
  sides((s) => {
    const x = s * 4.1;
    detail.loft([{ z: -1.4, y: 0.05, w: 0.02, up: 0.02, down: 0.02 }, { z: 0.6, y: 0.05, w: 0.5, up: 0.5, down: 0.5 }, { z: 1.2, y: 0.05, w: 0.5, up: 0.5, down: 0.5 }], STEEL, x);
    paint.loft([{ z: 0.2, y: 0.05, w: 0.74, up: 0.74, down: 0.74 }, { z: 2, y: 0.05, w: 0.88, up: 0.88, down: 0.86 }, { z: 7.4, y: 0.05, w: 0.88, up: 0.88, down: 0.86 }, { z: 10.2, y: 0.05, w: 0.74, up: 0.74, down: 0.74 }], PAINT, x, 16);
    detail.loft([{ z: 0.14, y: 0.05, w: 0.65, up: 0.65, down: 0.65 }, { z: 0.3, y: 0.05, w: 0.65, up: 0.65, down: 0.65 }], DARK, x);
    nozzle(detail, x, 0.05, 10, 11.9, 0.74, 0.6);
  });
  paint.wing([4.1, 0.75, 6.4], [4.1, 0.7, 10.6], [3.5, 3.1, 8.9], [3.5, 3.1, 10.8], 0.24, 0.24);
  canopy(detail, { z0: -11.6, z1: -7.4, y0: 0.32, y1: 0.62, w: 0.46, h: 0.5, peak: 0.36 });
  return {
    paint, detail, nozzleSize: 0.6, nozzles: [[4.1, 0.05, 11.9], [-4.1, 0.05, 11.9]], wingtips: [[8.3, 0, 10.3], [-8.3, 0, 10.3]],
    hardpoints: [[8.45, 0, 9.6], [6, -0.5, 7.6], [2.5, -0.52, 3.6], [0.55, -0.55, -1]], wheels: [[0, -0.4, -7.2], [2.2, -0.3, 3.4], [-2.2, -0.3, 3.4]], stand: 2.4,
    cuts: { nose: -6.4, tail: 6, root: 1.7, fin: 0.98, finZ: 5.6 },
  };
}
