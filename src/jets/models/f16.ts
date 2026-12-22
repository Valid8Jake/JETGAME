import { DARK, Mould, NOSE, PAINT, canopy, intake, nozzle, rail, type Shape } from '../kit';
/** F-16: small, one engine, smiling intake under the chin, bubble canopy, strakes into a cropped delta, one tall fin. */
export default function f16(): Shape {
  const paint = new Mould(), detail = new Mould();
  paint.loft([
    { z: -7.5, y: -0.02, w: 0.03, up: 0.03, down: 0.03 }, { z: -6.7, y: 0, w: 0.29, up: 0.25, down: 0.26 }, { z: -5.6, y: 0.04, w: 0.5, up: 0.42, down: 0.42 }, { z: -5.5, y: 0.04, w: 0.52, up: 0.43, down: 0.44 },
    { z: -3.8, y: 0.08, w: 0.66, up: 0.56, down: 0.56 }, { z: -1.6, y: 0.1, w: 0.8, up: 0.72, down: 0.7 }, { z: 1.4, y: 0.08, w: 0.9, up: 0.72, down: 0.82 }, { z: 4.4, y: 0.05, w: 0.84, up: 0.66, down: 0.72 }, { z: 6.1, y: 0.03, w: 0.68, up: 0.6, down: 0.62 },
  ], (z) => (z < -5.55 ? NOSE : PAINT), 0, 16);
  detail.loft([{ z: -8.2, y: -0.02, w: 0.02, up: 0.02, down: 0.02 }, { z: -7.4, y: -0.02, w: 0.04, up: 0.04, down: 0.04 }], DARK, 0, 6);
  intake(paint, detail, [{ z: -3.5, y: -0.78, w: 0.66, up: 0.24, down: 0.42, box: 0.25, rake: -0.35 }, { z: -2.2, y: -0.7, w: 0.68, up: 0.4, down: 0.46, box: 0.3 }, { z: 0.8, y: -0.45, w: 0.72, up: 0.4, down: 0.5, box: 0.3 }, { z: 3.4, y: -0.2, w: 0.62, up: 0.3, down: 0.42 }], 0);
  // Shelves beside the engine that hold the tailplane.
  paint.loft([{ z: 2.2, y: 0, w: 0.9, up: 0.1, down: 0.1, box: 0.7 }, { z: 4.2, y: 0, w: 1.16, up: 0.17, down: 0.17, box: 0.7 }, { z: 6.6, y: 0, w: 1.06, up: 0.09, down: 0.09, box: 0.7 }]);
  nozzle(detail, 0, 0.03, 5.9, 7.5, 0.62, 0.48);
  paint.wing([0.45, 0.14, -4.1], [0.45, 0.14, 0], [0.98, 0.12, -2.2], [0.98, 0.12, 0], 0.12, 0);
  paint.wing([0.7, 0.13, -2.9], [0.7, 0.13, 0.5], [1.4, 0.1, -0.65], [1.4, 0.1, 0.5], 0.16, 0);
  paint.wing([0.8, 0.1, -1.15], [0.8, 0.1, 3.3], [4.75, 0.05, 2.1], [4.75, 0.05, 3.25], 0.24, 0.12);
  rail(paint, 4.82, 0.05, 1.5, 4, 0.08, [1, 0, 0]);
  paint.wing([1, 0, 4.4], [1, 0, 6.7], [2.9, -0.12, 5.95], [2.9, -0.12, 7], 0.16, 0);
  // A long low spine leads into the fin.
  paint.wing([0, 0.65, 0.6], [0, 0.65, 4.4], [0, 1.2, 2.9], [0, 1.2, 4.4], 0.3, 0, false);
  paint.wing([0, 0.6, 2.3], [0, 0.6, 6.5], [0, 3.8, 5.3], [0, 3.8, 6.8], 0.26, 0.2, false);
  paint.loft([{ z: 4.4, y: 0.75, w: 0.12, up: 0.18, down: 0.2, box: 0.5 }, { z: 7, y: 0.8, w: 0.13, up: 0.16, down: 0.14, box: 0.5 }], PAINT, 0, 8);
  paint.wing([0.55, -0.5, 3.5], [0.55, -0.5, 5.2], [0.88, -1.3, 4.3], [0.88, -1.3, 5.2], 0.1, 0);
  canopy(detail, { z0: -5.2, z1: -1.4, y0: 0.38, y1: 0.7, w: 0.52, h: 0.86, peak: 0.45 });
  return {
    paint, detail, nozzleSize: 0.47, nozzles: [[0, 0.03, 7.5]], wingtips: [[4.8, 0.05, 3.2], [-4.8, 0.05, 3.2]],
    hardpoints: [[4.9, 0.05, 2.6], [3.55, -0.42, 1.8], [2.2, -0.42, 1.2], [0.42, -1.0, 0.9]], wheels: [[0, -1, -2.4], [0.75, -0.6, 1.9], [-0.75, -0.6, 1.9]], stand: 2.15,
    cuts: { nose: -2.4, tail: 4, root: 1.02, fin: 0.86, finZ: 1.5 },
  };
}
