import { DARK, GLASS, GOLD, GREY, HOT, Mould, NOSE, PAINT, STEEL, sides, type Shape, type V3 } from '../kit';
const PANE: V3 = [0.2, 0.2, 0.42];
/** Black Hawk: low wide cabin, engines on the roof, thin boom, leaning tail rotor, stub wings for the four stations,
 * a cabin you can see through. Door openings: z -3 to -1.3, sill at y -0.9, x 1.2 either side. */
export default function uh60(): Shape {
  const paint = new Mould(), detail = new Mould();
  paint.loft([
    { z: -6.5, y: -0.5, w: 0.42, up: 0.26, down: 0.3, box: 0.4 }, { z: -6.1, y: -0.45, w: 0.78, up: 0.42, down: 0.48, box: 0.45 }, { z: -6, y: -0.44, w: 0.8, up: 0.44, down: 0.5, box: 0.45 }, { z: -5.3, y: -0.3, w: 1.02, up: 0.66, down: 0.7, box: 0.55 }, { z: -4.1, y: -0.1, w: 1.16, up: 1.05, down: 0.95, box: 0.6 },
    { z: -1.6, y: -0.05, w: 1.2, up: 1.15, down: 1, box: 0.65 }, { z: 1.2, y: 0, w: 1.16, up: 1.1, down: 0.95, box: 0.65 }, { z: 2.8, y: 0.2, w: 0.72, up: 0.8, down: 0.75, box: 0.5 }, { z: 4.2, y: 0.38, w: 0.4, up: 0.46, down: 0.44, box: 0.3 }, { z: 7.4, y: 0.55, w: 0.26, up: 0.3, down: 0.3, box: 0.3 }, { z: 8.4, y: 0.62, w: 0.12, up: 0.2, down: 0.2 },
  ], (z) => (z < -6.05 ? NOSE : PAINT), 0, 16);
  // Side doors open: cut them out, line the cabin, park each door further back.
  sides((s) => paint.hole([s > 0 ? 0.6 : -2, -0.9, -3], [s > 0 ? 2 : -0.6, 0.62, -1.3]));
  const wall: V3 = [0.24, 0.22, 0.36], floor: V3 = [0.36, 0.34, 0.46];
  detail.quad([-1.18, -0.9, -3], [1.18, -0.9, -3], [1.18, -0.9, -1.3], [-1.18, -0.9, -1.3], floor); detail.quad([-1.1, 0.62, -3], [1.1, 0.62, -3], [1.1, 0.62, -1.3], [-1.1, 0.62, -1.3], wall);
  for (const z of [-3, -1.3]) detail.quad([-1.18, -0.9, z], [1.18, -0.9, z], [1.1, 0.62, z], [-1.1, 0.62, z], wall);
  detail.loft([{ z: -1.75, y: -0.55, w: 0.95, up: 0.1, down: 0.3, box: 1 }, { z: -1.32, y: -0.55, w: 0.95, up: 0.1, down: 0.3, box: 1 }], DARK, 0, 8);
  detail.loft([{ z: -2.2, y: 0.57, w: 0.12, up: 0.05, down: 0.04 }, { z: -2, y: 0.57, w: 0.12, up: 0.05, down: 0.04 }], HOT, 0, 6);
  sides((s) => paint.loft([{ z: -1.25, y: -0.14, w: 0.04, up: 0.76, down: 0.76, box: 1 }, { z: 0.45, y: -0.14, w: 0.04, up: 0.76, down: 0.76, box: 1 }], PAINT, s * 1.27, 8));
  // Roof: gearbox hump with an engine each side.
  paint.loft([{ z: -3.3, y: 1.1, w: 0.4, up: 0.12, down: 0.2, box: 0.4 }, { z: -2.2, y: 1.15, w: 0.62, up: 0.56, down: 0.3, box: 0.45 }, { z: 0.4, y: 1.15, w: 0.6, up: 0.5, down: 0.3, box: 0.45 }, { z: 2.6, y: 0.9, w: 0.3, up: 0.24, down: 0.3, box: 0.3 }]);
  sides((s) => {
    paint.loft([{ z: -1.5, y: 1.28, w: 0.32, up: 0.32, down: 0.3 }, { z: 0.8, y: 1.28, w: 0.36, up: 0.34, down: 0.32 }, { z: 1.7, y: 1.24, w: 0.28, up: 0.26, down: 0.26 }], PAINT, s * 0.92, 10);
    detail.loft([{ z: -1.56, y: 1.28, w: 0.25, up: 0.25, down: 0.23 }, { z: -1.4, y: 1.28, w: 0.25, up: 0.25, down: 0.23 }], DARK, s * 0.92, 10);
    detail.loft([{ z: 1.6, y: 1.24, w: 0.24, up: 0.22, down: 0.22 }, { z: 2.05, y: 1.24, w: 0.26, up: 0.24, down: 0.24 }], DARK, s * 0.95, 10);
    // Side windows: cockpit door, then the two panes of the slid-back door.
    // Not quite the canopy's glass colour: screens that open the canopy look for that one.
    const win = (z0: number, z1: number, y0: number, y1: number, x: number) => detail.quad([s * x, y0, z0], [s * x, y1, z0 + 0.12], [s * x, y1, z1], [s * x, y0, z1], PANE);
    win(-4.55, -3.55, 0.05, 0.62, 1.2); win(-1.1, -0.5, 0.02, 0.45, 1.32); win(-0.35, 0.25, 0.02, 0.45, 1.32);
  });
  // Windscreen: a wrapped dark band with the gold glint across the top.
  detail.loft([{ z: -5.62, y: 0.08, w: 0.78, up: 0.14, down: 0.1, box: 0.5 }, { z: -5.1, y: 0.2, w: 0.98, up: 0.36, down: 0.2, box: 0.55 }, { z: -4.35, y: 0.32, w: 1.1, up: 0.58, down: 0.25, box: 0.55 }, { z: -3.9, y: 0.4, w: 1, up: 0.5, down: 0.25, box: 0.55 }], (_z, a) => (a > 0.16 && a < 0.34 ? GOLD : GLASS), 0, 16);
  // Tail: fin swept back, wide flat stabilator under it.
  paint.wing([0, 0.5, 6.9], [0, 0.4, 8.5], [0, 2.7, 8.6], [0, 2.7, 9.5], 0.3, 0.26, false);
  paint.wing([0, 0.4, 7.7], [0, 0.4, 8.9], [2.1, 0.4, 7.9], [2.1, 0.4, 8.8], 0.16, 0.12);
  paint.wing([0.9, 0.42, 0.3], [0.9, 0.42, 1.8], [3.9, 0.3, 0.5], [3.9, 0.3, 1.6], 0.24, 0.08);
  // Rotors: hub, then blades with a little droop. Tail rotor leans off the right of the fin.
  const main = new Mould(), rear = new Mould();
  const blade = (m: Mould, i: number, r0: number, r1: number, half: number, at: (r: number, w: number, h: number) => V3) => {
    for (const h of [0.03, -0.03]) m.quad(at(r0, -half, h), at(r1, -half, h - r1 * 0.02), at(r1, half, h - r1 * 0.02), at(r0, half, h), i % 2 ? DARK : STEEL);
    m.quad(at(r1, -half, 0.03 - r1 * 0.02), at(r1, half, 0.03 - r1 * 0.02), at(r1, half, -0.03 - r1 * 0.02), at(r1, -half, -0.03 - r1 * 0.02), GREY);
  };
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.15, c = Math.cos(a), s = Math.sin(a);
    blade(main, i, 0.2, 8.1, 0.24, (r, w, h) => [c * r - s * w, h, s * r + c * w]);
    blade(rear, i, 0.08, 1.65, 0.12, (r, w, h) => [h, c * r - s * w, s * r + c * w]);
  }
  main.loft([{ z: -0.3, y: 0, w: 0.3, up: 0.16, down: 0.3, box: 0.4 }, { z: 0.3, y: 0, w: 0.3, up: 0.16, down: 0.3, box: 0.4 }], GREY, 0, 8);
  detail.loft([{ z: -1.1, y: 1.8, w: 0.12, up: 0.3, down: 0.3, box: 0.6 }, { z: -0.84, y: 1.8, w: 0.12, up: 0.3, down: 0.3, box: 0.6 }], STEEL, 0, 8);
  return {
    paint, detail, nozzleSize: 0.2, nozzles: [], wingtips: [[3.9, 0.3, 1.5], [-3.9, 0.3, 1.5]], fixedGear: true,
    rotors: [{ at: [0, 2.15, -0.97], axis: 'y', blades: main, speed: -21 }, { at: [0.3, 2.35, 9], axis: 'x', blades: rear, speed: 37 }],
    hardpoints: [[3.95, 0.28, 1.1], [3.15, -0.12, 1.1], [1.95, -0.1, 1.1], [0.45, -0.85, 0.2]], wheels: [[0, 0.35, 6.6], [1.25, -0.6, -3.7], [-1.25, -0.6, -3.7]], stand: 1.85,
    cuts: { nose: -3.4, tail: 2.9, root: 1.28, fin: 1.02, finZ: 3 },
  };
}
