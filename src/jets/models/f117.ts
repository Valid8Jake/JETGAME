import { DARK, GLASS, GOLD, Mould, NOSE, PAINT, type Shape, type V3 } from '../kit';
/** F-117: nothing but flat panels. Arrowhead plan with a saw-tooth back edge, pyramid cabin, V tail. */
export default function f117(): Shape {
  const paint = new Mould(), detail = new Mould();
  paint.crease = detail.crease = 0.05;
  const m = (p: V3): V3 => [-p[0], p[1], p[2]];
  const flat = (to: Mould, col: V3, a: V3, b: V3, c: V3, d?: V3) => { to.tri(a, b, c, col); to.tri(m(c), m(b), m(a), col); if (d) { to.tri(a, c, d, col); to.tri(m(d), m(c), m(a), col); } };
  // Plan: nose, then the edge runs back along the body, breaks out along the wing.
  const nose: V3 = [0, -0.25, -10], e1: V3 = [1.05, -0.15, -7.2], e2: V3 = [2.05, -0.1, -2.9], back: V3 = [2.3, -0.02, 5.2], notch: V3 = [1.1, 0, 4.5], tail: V3 = [0, 0.02, 6.6];
  const top0: V3 = [0, 0.98, -6.1], cab: V3 = [0.62, 1.02, -4.7], peak: V3 = [0, 1.6, -4.1], hip: V3 = [1.15, 0.95, -1.6], spine: V3 = [0, 1.28, -0.6], deck: V3 = [1.2, 0.42, 3.6], ridge: V3 = [0, 0.6, 4];
  const n1: V3 = [0.4, 0.12, -8.6], n0: V3 = [0, 0.2, -8.4];
  flat(paint, NOSE, nose, e1, n1); flat(paint, NOSE, nose, n1, n0);
  flat(paint, PAINT, n1, e1, cab); flat(paint, PAINT, n0, n1, cab, top0);
  flat(paint, PAINT, e1, e2, hip, cab); flat(paint, PAINT, cab, hip, spine, peak); flat(paint, PAINT, top0, cab, peak);
  flat(paint, PAINT, e2, back, deck, hip); flat(paint, PAINT, hip, deck, ridge, spine); flat(paint, PAINT, deck, back, notch); flat(paint, PAINT, deck, notch, tail, ridge);
  const k1: V3 = [0.7, -0.75, -6.4], k2: V3 = [1.2, -0.85, -1.8], k3: V3 = [1.1, -0.5, 3.2], c1: V3 = [0, -0.75, -6.6], c2: V3 = [0, -0.85, -1.8], c3: V3 = [0, -0.5, 3.4];
  flat(paint, NOSE, nose, k1, e1); flat(paint, NOSE, nose, c1, k1); flat(paint, PAINT, e1, k1, k2, e2); flat(paint, PAINT, k1, c1, c2, k2); flat(paint, PAINT, e2, k2, k3, back); flat(paint, PAINT, k2, c2, c3, k3); flat(paint, PAINT, k3, notch, back); flat(paint, PAINT, k3, c3, tail, notch);
  // Window panes lie on the cabin panels, gold on the top ones.
  const lift = (a: V3, b: V3, c: V3, f: V3, o: V3): V3 => [0, 1, 2].map((i) => a[i] * f[0] + b[i] * f[1] + c[i] * f[2] + o[i]) as V3;
  const pane = (a: V3, b: V3, c: V3, col: V3, o: V3) => flat(detail, col, lift(a, b, c, [0.8, 0.1, 0.1], o), lift(a, b, c, [0.1, 0.8, 0.1], o), lift(a, b, c, [0.1, 0.1, 0.8], o));
  pane(top0, cab, peak, GOLD, [0.02, 0.04, -0.03]); pane(n0, cab, top0, GLASS, [0.01, 0.04, -0.02]); pane(cab, hip, peak, GLASS, [0.05, 0.04, 0]); pane(e1, hip, cab, DARK, [0.05, 0.03, 0]);
  // Grilled intakes on the shoulders and slot exhausts along the back.
  flat(detail, DARK, [1.18, 0.66, -3.2], [1.72, 0.26, -2.9], [1.62, 0.4, -1.8], [1.16, 0.86, -2.05]);
  detail.loft([{ z: 3.7, y: 0.28, w: 0.8, up: 0.17, down: 0.08, box: 0.9 }, { z: 4.7, y: 0.12, w: 0.78, up: 0.1, down: 0.05, box: 0.9 }], DARK, 1.2, 8);
  detail.loft([{ z: 3.7, y: 0.28, w: 0.8, up: 0.17, down: 0.08, box: 0.9 }, { z: 4.7, y: 0.12, w: 0.78, up: 0.1, down: 0.05, box: 0.9 }], DARK, -1.2, 8);
  paint.wing([1.3, -0.1, -5.4], [1.3, -0.05, 5], [6.6, -0.1, 4.6], [6.3, -0.1, 6.9], 0.42, 0.1);
  paint.wing([0.2, 0.35, 4], [0.2, 0.3, 6.9], [2.5, 2.35, 7.9], [2.3, 2.35, 9.6], 0.2, 0.2);
  for (const x of [0.4, -0.4]) detail.loft([{ z: -10.5, y: -0.24, w: 0.02, up: 0.02, down: 0.02 }, { z: -9.3, y: -0.2, w: 0.035, up: 0.035, down: 0.035 }], DARK, x, 6);
  return {
    paint, detail, nozzleSize: 0.26, nozzles: [[1.2, 0.14, 4.75], [-1.2, 0.14, 4.75]], wingtips: [[6.4, -0.1, 6.5], [-6.4, -0.1, 6.5]],
    hardpoints: [[6.5, -0.1, 5.7], [4.7, -0.55, 3.8], [3.2, -0.55, 2.2], [0.6, -0.86, -0.6]], wheels: [[0, -0.6, -6], [1.9, -0.4, 1.6], [-1.9, -0.4, 1.6]], stand: 2.25,
    cuts: { nose: -3.2, tail: 3.7, root: 2.1, fin: 0.72, finZ: 4.2 },
  };
}
