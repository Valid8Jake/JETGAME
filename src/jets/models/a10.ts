import { DARK, Mould, PAINT, STEEL, canopy, nozzle, sides, type Shape } from '../kit';
/** A-10: long straight wing with drooped tips, two fat engines on its back, fins on the ends of the tailplane, gun in the nose. */
export default function a10(): Shape {
  const paint = new Mould(), detail = new Mould();
  paint.loft([
    { z: -8.1, y: -0.22, w: 0.3, up: 0.3, down: 0.34 }, { z: -7.7, y: -0.18, w: 0.52, up: 0.46, down: 0.5 }, { z: -6.6, y: -0.05, w: 0.7, up: 0.62, down: 0.66, box: 0.15 }, { z: -4.6, y: 0, w: 0.78, up: 0.78, down: 0.74, box: 0.25 },
    { z: -1, y: 0, w: 0.8, up: 0.74, down: 0.76, box: 0.35 }, { z: 3, y: 0.02, w: 0.74, up: 0.62, down: 0.66, box: 0.35 }, { z: 6, y: 0.1, w: 0.52, up: 0.42, down: 0.4, box: 0.2 }, { z: 7.9, y: 0.16, w: 0.2, up: 0.2, down: 0.2 },
  ], PAINT, 0, 16);
  // Seven barrels, a little low and proud of the nose.
  detail.loft([{ z: -8.75, y: -0.42, w: 0.17, up: 0.17, down: 0.17 }, { z: -7.7, y: -0.42, w: 0.19, up: 0.19, down: 0.19 }], (_z, a) => (Math.floor(a * 14) % 2 ? DARK : STEEL));
  paint.wing([0.6, -0.42, -1.7], [0.6, -0.42, 1.6], [3, -0.42, -1.7], [3, -0.42, 1.6], 0.42, 0);
  paint.wing([3, -0.42, -1.7], [3, -0.42, 1.6], [8.4, 0.08, -0.95], [8.4, 0.08, 1.15], 0.4, 0.1);
  paint.wing([8.4, 0.08, -0.95], [8.4, 0.08, 1.15], [8.8, -0.28, -0.4], [8.8, -0.28, 1.1], 0.14, 0.9);
  // Wheel pods under the wing.
  sides((s) => paint.loft([{ z: -2.6, y: -0.68, w: 0.05, up: 0.05, down: 0.05 }, { z: -1.9, y: -0.68, w: 0.28, up: 0.26, down: 0.28 }, { z: 0.7, y: -0.66, w: 0.28, up: 0.24, down: 0.26 }, { z: 1.7, y: -0.6, w: 0.06, up: 0.08, down: 0.06 }], PAINT, s * 2.55, 10));
  // Engines on short stubs behind the wing.
  sides((s) => {
    paint.loft([{ z: 1.4, y: 1.42, w: 0.7, up: 0.7, down: 0.7 }, { z: 1.9, y: 1.42, w: 0.8, up: 0.8, down: 0.8 }, { z: 3.4, y: 1.44, w: 0.74, up: 0.74, down: 0.74 }, { z: 4.4, y: 1.48, w: 0.56, up: 0.56, down: 0.56 }], PAINT, s * 1.4);
    detail.loft([{ z: 1.34, y: 1.42, w: 0.58, up: 0.58, down: 0.58 }, { z: 1.5, y: 1.42, w: 0.58, up: 0.58, down: 0.58 }], (_z, a) => (Math.floor(a * 14) % 2 ? DARK : STEEL), s * 1.4);
    nozzle(detail, s * 1.4, 1.49, 4.3, 5.2, 0.52, 0.4);
  });
  paint.wing([0.4, 0.5, 2], [0.4, 0.5, 4], [1.1, 1.2, 2.1], [1.1, 1.2, 3.8], 0.3, 0);
  paint.wing([0.2, 0.2, 5.6], [0.2, 0.2, 7.6], [2.9, 0.2, 5.8], [2.9, 0.2, 7.5], 0.2, 0);
  // Fins reach below the tailplane as well as above.
  paint.wing([2.9, -0.35, 5.9], [2.9, -0.35, 7.7], [2.9, 2.25, 6.4], [2.9, 2.25, 7.9], 0.18, 0.24);
  canopy(detail, { z0: -6.7, z1: -3.6, y0: 0.4, y1: 0.66, w: 0.58, h: 0.92 });
  return {
    paint, detail, nozzleSize: 0.38, nozzles: [[1.4, 1.49, 5.2], [-1.4, 1.49, 5.2]], wingtips: [[8.7, -0.15, 0.9], [-8.7, -0.15, 0.9]],
    hardpoints: [[8.8, -0.2, 0.3], [6.6, -0.6, 0.1], [4.2, -0.8, 0.1], [0.42, -0.82, 0]], wheels: [[0, -0.6, -5.9], [2.55, -0.7, -0.6], [-2.55, -0.7, -0.6]], stand: 2.25,
    cuts: { nose: -3.2, tail: 4.6, root: 0.95, fin: 0.72, finZ: 0.9, finEnd: 5.3 },
  };
}
