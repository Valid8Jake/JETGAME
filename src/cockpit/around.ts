import { CatmullRomCurve3, Quaternion, Vector3 } from 'three';
import { P, Pile, PX } from './build';
import type { Family } from './families';
import { BLACK, DARK, GLOVE, LAMP, RED, SLEEVE, WHITE, mix, type Part } from './model';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const tilt = (axis: 'x' | 'y' | 'z', a: number) => new Quaternion().setFromAxisAngle(V(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0), a);
/**
 * Everything the goggles let you turn and see: your seat, your own body, the back of the cockpit and
 * the canopy arch behind you. Metres from the eye, +z is behind. Nothing here comes closer than 0.28 m,
 * so the camera never cuts into it.
 */
export function buildAround(f: Family): Part[] {
  const parts: Part[] = [], part = (p: Pile, id: number, o: Partial<Part> = {}) => parts.push({ geo: p.build(), id, ...o });
  const shade = mix(f.panel, DARK, 0.35), frame = mix(f.trim, f.panel, 0.4), pad = mix(SLEEVE, BLACK, 0.45), suit = SLEEVE, web = '#b59a68';

  // Ejection seat: rails, back, cushion, headrest with its wings.
  const seat = new Pile(), pads = new Pile(), pulls = new Pile();
  seat.box(V(0, -0.74, 0.5), [0.54, 0.95, 0.1], shade).box(V(0, -1.0, 0.12), [0.5, 0.12, 0.66], shade).box(V(0, -0.17, 0.52), [0.42, 0.3, 0.12], shade);
  for (const s of [-1, 1]) {
    seat.box(V(s * 0.28, -0.82, 0.3), [0.04, 0.5, 0.36], frame).box(V(s * 0.215, -0.17, 0.46), [0.035, 0.28, 0.22], frame, tilt('y', s * 0.25));
    seat.rod(V(s * 0.17, -1.2, 0.6), V(s * 0.17, 0.02, 0.63), 0.022, 0.022, f.trim, 8).box(V(s * 0.17, 0.03, 0.62), [0.045, 0.035, 0.05], RED);
    seat.rod(V(s * 0.24, -0.62, 0.6), V(s * 0.24, -0.36, 0.6), 0.04, 0.04, s < 0 ? '#5f8f6a' : f.trim, 10);
    // Pull loops over the headrest and striped warning blocks beside them.
    pulls.ring(V(s * 0.09, -0.02, 0.46), 0.036, 0.0095, LAMP, tilt('x', -0.35));
    for (let i = 0; i < 5; i++) pulls.box(V(s * 0.302, -0.66 - i * 0.045, 0.2), [0.012, 0.045, 0.1], i % 2 ? BLACK : LAMP);
  }
  pads.box(V(0, -0.17, 0.445), [0.28, 0.21, 0.05], pad).box(V(0, -0.62, 0.43), [0.38, 0.5, 0.05], pad).box(V(0, -0.92, 0.1), [0.42, 0.06, 0.58], pad);
  for (const y of [-0.45, -0.58, -0.71]) pads.box(V(0, y, 0.4), [0.36, 0.012, 0.02], BLACK);
  pulls.ring(V(0, -0.74, -0.2), 0.05, 0.012, LAMP, tilt('x', -0.5));
  part(seat, 219); part(pads, 220); part(pulls, 221, { lit: 0.35 });

  // You: legs to the pedals, chest, and arms that meet the hands on the throttle and stick.
  const body = new Pile(), straps = new Pile(), boots = new Pile();
  body.ball(V(0, -0.64, 0.17), [0.2, 0.27, 0.13], suit).ball(V(0, -0.86, 0.12), [0.19, 0.1, 0.16], suit);
  for (const s of [-1, 1]) {
    body.limb(V(s * 0.1, -0.84, 0.06), V(s * 0.17, -0.68, -0.44), 0.078, suit).limb(V(s * 0.17, -0.69, -0.46), V(s * 0.18, -1.0, -0.8), 0.058, mix(suit, BLACK, 0.15));
    body.box(V(s * 0.2, -0.7, -0.22), [0.05, 0.03, 0.13], mix(suit, WHITE, 0.15), tilt('x', 0.3));
    body.limb(V(s * 0.19, -0.44, 0.2), V(s * 0.45, -0.76, 0.0), 0.058, suit).limb(V(s * 0.45, -0.76, 0.0), V(s * 0.63, -0.77, -0.36), 0.056, suit);
    boots.box(V(s * 0.18, -1.1, -0.86), [0.1, 0.09, 0.24], BLACK).box(V(s * 0.18, -1.08, -0.95), [0.17, 0.17, 0.03], f.rail, tilt('x', -0.35));
    // Harness: over each shoulder to the buckle, and across the lap.
    straps.limb(V(s * 0.1, -0.36, 0.27), V(s * 0.1, -0.5, 0.055), 0.016, web).limb(V(s * 0.1, -0.5, 0.055), V(s * 0.03, -0.76, 0.02), 0.016, web).limb(V(s * 0.21, -0.88, 0.1), V(s * 0.03, -0.78, 0.0), 0.016, web);
  }
  straps.box(V(0, -0.77, 0.0), [0.075, 0.075, 0.03], WHITE).box(V(0, -0.77, -0.02), [0.035, 0.035, 0.02], RED);
  boots.tube(new CatmullRomCurve3([V(-0.08, -0.46, 0.05), V(-0.17, -0.5, -0.1), V(-0.3, -0.68, -0.08), V(-0.5, -0.72, 0.05), V(-0.72, -0.68, 0.1)]), 0.02, 24, '#4a5a4a');
  boots.box(V(0.2, -0.61, -0.36), [0.12, 0.012, 0.16], '#e9e0c8', tilt('x', 0.28));
  for (let i = 0; i < 4; i++) boots.box(V(0.2, -0.608 + (i - 1.5) * 0.008, -0.36 + (i - 1.5) * 0.03), [0.08, 0.012, 0.006], GLOVE, tilt('x', 0.28));
  part(body, 222); part(straps, 223); part(boots, 224);

  // The sides beside and behind your shoulders.
  const sides = new Pile(), shelf = new Pile(), bits = new Pile(), arch = new Pile();
  for (const s of [-1, 1]) {
    sides.box(V(s * 0.9, -0.6, 0.18), [0.06, 0.2, 0.62], frame).box(V(s * 0.84, -0.68, 0.36), [0.16, 0.1, 0.24], shade).box(V(s * 0.82, -0.7, -0.02), [0.13, 0.08, 0.2], f.wall);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++) bits.box(V(s * 0.866, -0.54 - r * 0.05, -0.06 + i * 0.075), [0.012, 0.022, 0.03], (r * 3 + i) % 7 === 0 ? LAMP : (r + i * 2) % 9 === 0 ? RED : WHITE);
    for (let i = 0; i < 4; i++) bits.rod(V(s * 0.8 + s * i * 0.03, -0.6, 0.3 + (i % 2) * 0.09), V(s * 0.8 + s * i * 0.03, -0.56, 0.31 + (i % 2) * 0.09), 0.009, 0.012, i === 1 ? '#8df5bd' : WHITE, 6);
    // Canopy hooks along the sill and a grab handle on the arch.
    for (const z of [0.0, 0.26, 0.52]) sides.box(V(s * 0.93, -0.44, z), [0.05, 0.05, 0.07], f.trim);
    arch.limb(V(s * 0.9, -0.36, 0.7), V(s * 0.84, -0.12, 0.7), 0.01, LAMP);
    // Cables and pipes down the back wall.
    for (let i = 0; i < 3; i++) sides.rod(V(s * (0.42 + i * 0.09), -1.15, 0.55), V(s * (0.42 + i * 0.09), -0.5, 0.55), 0.016, 0.016, [f.trim, '#c98a4a', BLACK][i], 8);
    sides.box(V(s * 0.72, -0.7, 0.53), [0.2, 0.3, 0.07], frame);
  }
  sides.box(V(0, -0.94, 0.66), [1.86, 0.96, 0.1], shade);
  // Shelf behind the seat with its electronics, under the back of the canopy.
  sides.box(V(0, -0.57, 1.02), [1.25, 0.14, 0.7], shade).box(V(0, -0.6, 1.5), [0.95, 0.2, 0.5], f.panel, tilt('x', 0.1));
  for (const [x, z, w, h] of [[-0.42, 0.96, 0.3, 0.1], [0, 1.04, 0.42, 0.14], [0.42, 0.96, 0.3, 0.1]] as const) {
    sides.box(V(x, -0.5 + h / 2, z), [w, h, 0.34], frame);
    for (let i = 0; i < 4; i++) sides.box(V(x - w * 0.3 + i * w * 0.2, -0.5 + h * 0.55, z - 0.172), [w * 0.08, h * 0.6, 0.01], BLACK);
    bits.box(V(x + w * 0.38, -0.5 + h * 0.75, z - 0.174), [0.022, 0.022, 0.01], x ? '#8df5bd' : LAMP);
  }
  const hoop = Array.from({ length: 19 }, (_, i) => { const a = (i / 18) * Math.PI; return V(0.92 * Math.cos(a), -0.45 + 0.98 * Math.sin(a), 0.74); });
  arch.tube(new CatmullRomCurve3(hoop), 0.013, 40, (p, n) => (n.dot(V(p.x, p.y + 0.45, 0).normalize()) > 0 ? mix(f.trim, f.hood, 0.3) : mix(f.hood, BLACK, 0.3)));
  // One slim bow in front, so there is something to judge your turning against without hiding the sky.
  const D = 1.12, front = Array.from({ length: 27 }, (_, i) => { const a = Math.PI * (i / 26); return P(720 - 560 * Math.cos(a), 640 - 640 * Math.sin(a), D); });
  arch.tube(new CatmullRomCurve3(front), 6 * PX * D, 60, mix(f.trim, f.hood, 0.5));
  shelf.quad(V(-1.1, -1.2, -1.4), V(1.1, -1.2, -1.4), V(1.1, -1.2, 0.8), V(-1.1, -1.2, 0.8), DARK);
  part(sides, 225); part(shelf, 201); part(bits, 225, { lit: 0.75 }); part(arch, 226);
  return parts;
}
