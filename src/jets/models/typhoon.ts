import { DARK, Mould, NOSE, PAINT, canopy, intake, nozzle, rail, sides, type Shape } from '../kit';
/** Typhoon: big plain delta, small foreplanes by the nose, wide split intake under the chin, one tall fin, twin nozzles side by side. */
export default function typhoon(): Shape {
  const paint = new Mould(), detail = new Mould();
  paint.loft([
    { z: -8, y: 0, w: 0.03, up: 0.03, down: 0.03 }, { z: -7.2, y: 0.02, w: 0.31, up: 0.28, down: 0.28 }, { z: -6.1, y: 0.06, w: 0.52, up: 0.47, down: 0.46 }, { z: -6, y: 0.06, w: 0.54, up: 0.48, down: 0.48 },
    { z: -4.2, y: 0.12, w: 0.7, up: 0.64, down: 0.62 }, { z: -2, y: 0.12, w: 0.9, up: 0.82, down: 0.8, box: 0.25 }, { z: 1.2, y: 0.1, w: 1.08, up: 0.78, down: 0.85, box: 0.4 }, { z: 4.6, y: 0.08, w: 1.08, up: 0.66, down: 0.72, box: 0.45 }, { z: 6.7, y: 0.05, w: 0.98, up: 0.5, down: 0.52, box: 0.45 },
  ], (z) => (z < -6.05 ? NOSE : PAINT), 0, 16);
  detail.loft([{ z: -8.7, y: 0, w: 0.02, up: 0.02, down: 0.02 }, { z: -7.9, y: 0, w: 0.035, up: 0.035, down: 0.035 }], DARK, 0, 6);
  intake(paint, detail, [{ z: -3.9, y: -0.82, w: 0.92, up: 0.24, down: 0.4, box: 0.7, rake: -0.5 }, { z: -2.4, y: -0.72, w: 0.96, up: 0.4, down: 0.46, box: 0.65 }, { z: 0.6, y: -0.5, w: 1, up: 0.4, down: 0.5, box: 0.6 }, { z: 3.8, y: -0.25, w: 0.9, up: 0.3, down: 0.44, box: 0.5 }], 0);
  // The post that splits the mouth in two.
  paint.loft([{ z: -4.08, y: -0.86, w: 0.05, up: 0.24, down: 0.36, box: 0.9, rake: -0.5 }, { z: -2.6, y: -0.8, w: 0.08, up: 0.3, down: 0.36, box: 0.9 }], PAINT, 0, 8);
  sides((s) => nozzle(detail, s * 0.5, 0.05, 6.2, 7.9, 0.5, 0.38));
  paint.wing([0.55, 0.2, -5.7], [0.55, 0.2, -4.25], [2.2, 0, -4.15], [2.2, 0, -3.65], 0.12, 0);
  paint.wing([0.85, -0.3, -2.75], [0.85, -0.3, 5.5], [5.4, -0.42, 3.75], [5.4, -0.42, 5.1], 0.32, 0.1);
  rail(paint, 5.48, -0.42, 3, 5.7, 0.13, [1, 0, 0]);
  paint.wing([0, 0.75, 0.6], [0, 0.75, 4], [0, 1.35, 2.5], [0, 1.35, 4], 0.3, 0, false);
  paint.wing([0, 0.65, 2], [0, 0.55, 6.8], [0, 4.1, 5.6], [0, 4.1, 7.1], 0.28, 0.2, false);
  // Little scoop at the foot of the fin.
  detail.loft([{ z: 1.02, y: 0.98, w: 0.16, up: 0.16, down: 0.16 }, { z: 1.1, y: 0.98, w: 0.16, up: 0.16, down: 0.16 }], DARK, 0, 8);
  paint.loft([{ z: 1.06, y: 0.98, w: 0.2, up: 0.2, down: 0.2 }, { z: 2.8, y: 0.9, w: 0.12, up: 0.15, down: 0.15 }], PAINT, 0, 8);
  canopy(detail, { z0: -5.6, z1: -1.7, y0: 0.44, y1: 0.82, w: 0.55, h: 0.84 });
  return {
    paint, detail, nozzleSize: 0.38, nozzles: [[0.5, 0.05, 7.9], [-0.5, 0.05, 7.9]], wingtips: [[5.45, -0.42, 4.9], [-5.45, -0.42, 4.9]],
    hardpoints: [[5.62, -0.42, 3.9], [4, -0.82, 3.2], [2.6, -0.82, 2.4], [0.55, -1.05, 1]], wheels: [[0, -0.95, -3.1], [1.35, -0.5, 2], [-1.35, -0.5, 2]], stand: 2.45,
    cuts: { nose: -2.9, tail: 3.6, root: 1.14, fin: 0.98, finZ: 0.4 },
  };
}
