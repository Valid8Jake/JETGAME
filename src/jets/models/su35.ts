import { DARK, GLASS, Mould, NOSE, PAINT, canopy, intake, nozzle, rail, sides, type Shape } from '../kit';
/** Su-35: the largest. Drooped nose and humped back, one smooth strake-and-wing sheet, engines hung apart below it, long sting between them. */
export default function su35(): Shape {
  const paint = new Mould(), detail = new Mould();
  paint.loft([
    { z: -10.9, y: -0.52, w: 0.03, up: 0.03, down: 0.03 }, { z: -9.9, y: -0.4, w: 0.42, up: 0.38, down: 0.38 }, { z: -8.5, y: -0.2, w: 0.7, up: 0.62, down: 0.62 }, { z: -8.4, y: -0.19, w: 0.72, up: 0.64, down: 0.64 },
    { z: -6.6, y: 0.06, w: 0.86, up: 0.78, down: 0.78 }, { z: -4.2, y: 0.22, w: 0.92, up: 0.94, down: 0.84 }, { z: -1.4, y: 0.24, w: 1, up: 0.84, down: 0.62, box: 0.15 }, { z: 2.2, y: 0.16, w: 0.9, up: 0.6, down: 0.4, box: 0.2 },
    { z: 5.8, y: 0.05, w: 0.55, up: 0.4, down: 0.34 }, { z: 8.4, y: 0, w: 0.34, up: 0.3, down: 0.3 }, { z: 10.6, y: 0, w: 0.27, up: 0.26, down: 0.26 }, { z: 10.95, y: 0, w: 0.12, up: 0.12, down: 0.12 },
  ], (z) => (z < -8.45 ? NOSE : PAINT), 0, 16);
  // The flat lifting body the engines hang from.
  paint.loft([{ z: -2.6, y: 0.12, w: 1.1, up: 0.2, down: 0.2, box: 0.6 }, { z: 0, y: 0.1, w: 2, up: 0.32, down: 0.25, box: 0.6 }, { z: 4.6, y: 0.06, w: 2.2, up: 0.3, down: 0.25, box: 0.6 }, { z: 7, y: 0.02, w: 1.9, up: 0.2, down: 0.2, box: 0.6 }]);
  intake(paint, detail, [{ z: -2.7, y: -0.62, w: 0.55, up: 0.5, down: 0.52, box: 0.85, rake: -0.55 }, { z: -0.8, y: -0.58, w: 0.6, up: 0.55, down: 0.56, box: 0.8, rake: -0.15 }, { z: 2.6, y: -0.42, w: 0.66, up: 0.58, down: 0.6, box: 0.5 }, { z: 6.8, y: -0.18, w: 0.66, up: 0.6, down: 0.62 }], 1.3);
  sides((s) => nozzle(detail, s * 1.3, -0.16, 6.7, 9.1, 0.68, 0.5));
  sides((s) => paint.loft([{ z: 3, y: 0.06, w: 0.22, up: 0.24, down: 0.22, box: 0.6 }, { z: 5.4, y: 0.04, w: 0.34, up: 0.28, down: 0.28, box: 0.6 }, { z: 9, y: 0.02, w: 0.2, up: 0.16, down: 0.16, box: 0.6 }], PAINT, s * 2.25));
  paint.wing([0.6, 0.2, -7], [0.6, 0.2, 0], [1.25, 0.18, -4.6], [1.25, 0.18, 0], 0.14, 0);
  paint.wing([1.1, 0.18, -5], [1.1, 0.18, 1], [2.3, 0.12, -1.7], [2.3, 0.12, 1], 0.2, 0);
  paint.wing([1.9, 0.12, -2.1], [1.9, 0.12, 4.5], [7.35, 0.05, 2.9], [7.35, 0.05, 4.7], 0.32, 0.1);
  rail(paint, 7.45, 0.05, 2, 5.3, 0.1, [1, 0, 0]);
  paint.wing([2.3, 0.02, 5.6], [2.3, 0.02, 9.1], [4.95, 0, 8], [4.95, 0, 9.9], 0.2, 0);
  paint.wing([2.25, 0.2, 3.9], [2.25, 0.2, 7.9], [2.35, 3.9, 6.6], [2.35, 3.9, 8.5], 0.26, 0.2);
  // Keel fins.
  paint.wing([2.25, -0.1, 5.8], [2.25, -0.1, 7.8], [2.3, -0.95, 6.6], [2.3, -0.95, 7.8], 0.1, 0);
  canopy(detail, { z0: -7.9, z1: -4, y0: 0.36, y1: 0.98, w: 0.6, h: 0.86 });
  // Heat-seeing eye in front of the windscreen.
  detail.loft([{ z: -8.5, y: 0.42, w: 0.05, up: 0.05, down: 0.05 }, { z: -8.35, y: 0.45, w: 0.17, up: 0.18, down: 0.12 }, { z: -8.15, y: 0.47, w: 0.17, up: 0.16, down: 0.14 }], GLASS, 0.05, 8);
  detail.loft([{ z: -11.6, y: -0.54, w: 0.02, up: 0.02, down: 0.02 }, { z: -10.8, y: -0.52, w: 0.04, up: 0.04, down: 0.04 }], DARK, 0, 6);
  return {
    paint, detail, nozzleSize: 0.5, nozzles: [[1.3, -0.16, 9.1], [-1.3, -0.16, 9.1]], wingtips: [[7.42, 0.05, 4.5], [-7.42, 0.05, 4.5]],
    hardpoints: [[7.57, 0.05, 3.5], [5.5, -0.42, 2.6], [3.6, -0.42, 1.6], [0.42, -0.5, 1.6]], wheels: [[0, -0.6, -5.6], [2, -0.3, 2.6], [-2, -0.3, 2.6]], stand: 2.65,
    cuts: { nose: -3.6, tail: 5, root: 2.45, fin: 0.4, finZ: 3.2 },
  };
}
