import { Mould, NOSE, PAINT, canopy, intake, nozzle, type Shape } from '../kit';
/** F-35: short and deep, bulged cheeks for intakes, one big burner, two canted fins ahead of a broad tailplane. */
export default function f35(): Shape {
  const paint = new Mould(), detail = new Mould();
  paint.loft([
    { z: -7.85, y: -0.12, w: 0.04, up: 0.04, down: 0.04 }, { z: -7.1, y: -0.1, w: 0.42, up: 0.3, down: 0.3 }, { z: -6.1, y: -0.04, w: 0.7, up: 0.5, down: 0.5 }, { z: -6, y: -0.04, w: 0.72, up: 0.51, down: 0.52 },
    { z: -4.4, y: 0.04, w: 0.96, up: 0.74, down: 0.76, box: 0.2 }, { z: -2.2, y: 0.06, w: 1.35, up: 0.95, down: 0.98, box: 0.4 }, { z: 1, y: 0.06, w: 1.55, up: 0.9, down: 1.02, box: 0.5 }, { z: 3.6, y: 0.05, w: 1.35, up: 0.74, down: 0.86, box: 0.45 }, { z: 6, y: 0.04, w: 0.86, up: 0.66, down: 0.7, box: 0.2 },
  ], (z) => (z < -6.05 ? NOSE : PAINT), 0, 16);
  intake(paint, detail, [{ z: -3.9, y: -0.12, w: 0.44, up: 0.52, down: 0.6, box: 0.55, rake: -0.35 }, { z: -2, y: -0.08, w: 0.56, up: 0.66, down: 0.74, box: 0.55 }, { z: 1.4, y: -0.02, w: 0.5, up: 0.58, down: 0.74, box: 0.6 }, { z: 3.8, y: 0, w: 0.3, up: 0.35, down: 0.45, box: 0.6 }], 1.2);
  // Shelves for the tail either side of the burner.
  paint.loft([{ z: 2.4, y: 0.02, w: 1.6, up: 0.2, down: 0.26, box: 0.7 }, { z: 5, y: 0.02, w: 1.55, up: 0.2, down: 0.24, box: 0.7 }, { z: 6.9, y: 0.02, w: 1.4, up: 0.1, down: 0.12, box: 0.7 }]);
  nozzle(detail, 0, 0.03, 5.8, 7.6, 0.74, 0.56);
  paint.wing([1.3, 0.12, -1.9], [1.3, 0.12, 4.1], [5.35, 0.02, 1.75], [5.35, 0.02, 3], 0.32, 0.12);
  paint.wing([1.35, 0.02, 4.4], [1.35, 0.02, 7.1], [3.6, 0, 6.3], [3.6, 0, 7.7], 0.18, 0);
  paint.wing([1.2, 0.5, 2.7], [1.2, 0.4, 5.9], [2.3, 2.9, 5], [2.3, 2.9, 6.6], 0.24, 0.22);
  canopy(detail, { z0: -5.7, z1: -2.2, y0: 0.42, y1: 0.86, w: 0.62, h: 0.86 });
  return {
    paint, detail, nozzleSize: 0.55, nozzles: [[0, 0.03, 7.6]], wingtips: [[5.3, 0.02, 2.8], [-5.3, 0.02, 2.8]],
    hardpoints: [[5.35, 0.02, 2.3], [3.95, -0.44, 1.8], [2.55, -0.44, 1.2], [0.65, -1.02, 0.6]], wheels: [[0, -0.6, -4.2], [1.45, -0.6, 2.2], [-1.45, -0.6, 2.2]], stand: 2.35,
    cuts: { nose: -2.6, tail: 4.2, root: 1.72, fin: 0.98, finZ: 2.2 },
  };
}
