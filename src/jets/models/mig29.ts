import { DARK, GLASS, Mould, NOSE, PAINT, canopy, intake, nozzle, rail, sides, type Shape } from '../kit';
/** MiG-29: compact and hump-backed, slab intakes under round strakes, fins leaning out, stubby beaver tail. */
export default function mig29(): Shape {
  const paint = new Mould(), detail = new Mould();
  paint.loft([
    { z: -8.6, y: -0.3, w: 0.03, up: 0.03, down: 0.03 }, { z: -7.8, y: -0.23, w: 0.36, up: 0.32, down: 0.32 }, { z: -6.7, y: -0.1, w: 0.58, up: 0.52, down: 0.52 }, { z: -6.6, y: -0.1, w: 0.6, up: 0.53, down: 0.54 },
    { z: -5, y: 0.04, w: 0.72, up: 0.68, down: 0.66 }, { z: -2.8, y: 0.16, w: 0.82, up: 0.88, down: 0.7 }, { z: 0, y: 0.18, w: 0.94, up: 0.76, down: 0.46, box: 0.2 }, { z: 3.6, y: 0.1, w: 0.86, up: 0.5, down: 0.34, box: 0.4 }, { z: 6.4, y: 0.06, w: 0.56, up: 0.24, down: 0.24, box: 0.5 }, { z: 8.1, y: 0.05, w: 0.42, up: 0.1, down: 0.1, box: 0.5 },
  ], (z) => (z < -6.65 ? NOSE : PAINT), 0, 16);
  paint.loft([{ z: -2, y: 0.12, w: 1.2, up: 0.18, down: 0.2, box: 0.6 }, { z: 0.6, y: 0.1, w: 1.75, up: 0.28, down: 0.24, box: 0.6 }, { z: 4.4, y: 0.06, w: 1.8, up: 0.26, down: 0.22, box: 0.6 }, { z: 6.4, y: 0.04, w: 1.6, up: 0.14, down: 0.14, box: 0.6 }]);
  intake(paint, detail, [{ z: -2.9, y: -0.5, w: 0.46, up: 0.42, down: 0.46, box: 0.9, rake: -0.75 }, { z: -1.2, y: -0.48, w: 0.52, up: 0.48, down: 0.5, box: 0.8, rake: -0.2 }, { z: 2, y: -0.32, w: 0.56, up: 0.5, down: 0.54, box: 0.4 }, { z: 5.4, y: -0.12, w: 0.56, up: 0.52, down: 0.52 }], 1.06);
  sides((s) => nozzle(detail, s * 1.06, -0.1, 5.3, 7.4, 0.58, 0.43));
  // Rounded strake in two steps.
  paint.wing([0.55, 0.2, -5.3], [0.55, 0.2, 0], [1.2, 0.17, -3.7], [1.2, 0.17, 0], 0.14, 0);
  paint.wing([1.05, 0.18, -4], [1.05, 0.18, 0.6], [1.9, 0.13, -1.5], [1.9, 0.13, 0.6], 0.18, 0);
  paint.wing([1.5, 0.13, -1.9], [1.5, 0.13, 3.3], [5.55, -0.02, 1.95], [5.55, -0.02, 3.2], 0.28, 0.11);
  rail(paint, 5.62, -0.02, 1.4, 3.8, 0.08, [1, 0, 0]);
  paint.wing([1.75, 0, 4.1], [1.75, 0, 6.9], [3.8, -0.06, 6.3], [3.8, -0.06, 7.7], 0.18, 0);
  // Fins start as a long low strip over the wing.
  paint.wing([1.6, 0.2, 0.9], [1.6, 0.2, 4], [1.68, 0.65, 2.4], [1.68, 0.65, 4], 0.14, 0);
  paint.wing([1.6, 0.2, 2.7], [1.6, 0.2, 6.2], [2.12, 3.2, 5.1], [2.12, 3.2, 6.7], 0.22, 0.22);
  canopy(detail, { z0: -6.2, z1: -2.6, y0: 0.4, y1: 0.86, w: 0.54, h: 0.84 });
  detail.loft([{ z: -6.75, y: 0.4, w: 0.05, up: 0.05, down: 0.05 }, { z: -6.6, y: 0.43, w: 0.15, up: 0.16, down: 0.12 }, { z: -6.4, y: 0.45, w: 0.15, up: 0.14, down: 0.14 }], GLASS, 0.05, 8);
  detail.loft([{ z: -9.3, y: -0.31, w: 0.02, up: 0.02, down: 0.02 }, { z: -8.5, y: -0.3, w: 0.035, up: 0.035, down: 0.035 }], DARK, 0, 6);
  return {
    paint, detail, nozzleSize: 0.42, nozzles: [[1.06, -0.1, 7.4], [-1.06, -0.1, 7.4]], wingtips: [[5.58, -0.02, 3], [-5.58, -0.02, 3]],
    hardpoints: [[5.7, -0.02, 2.4], [4.2, -0.42, 1.8], [2.75, -0.42, 1], [0.32, -0.5, 1]], wheels: [[0, -0.5, -4], [1.7, -0.2, 1.7], [-1.7, -0.2, 1.7]], stand: 2.35,
    cuts: { nose: -2.5, tail: 3.9, root: 1.9, fin: 0.68, finZ: 2 },
  };
}
