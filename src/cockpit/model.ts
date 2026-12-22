import { CatmullRomCurve3, Quaternion, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import { P, Pile, PX } from './build';
import type { Family } from './families';
import { AREAS, SHEET, type AreaId } from './screens';

export interface Part { geo: BufferGeometry; /** Neighbours with different numbers get an ink line between them. */ id: number; /** 0 lit by the sun, 1 lit from inside. */ lit?: number; joint?: 'throttle' | 'stick'; screens?: boolean; live?: 'warning'; /** Simple stand-in for the back of the cockpit, used when the goggles are off. */ plain?: boolean; /** Size of the paint wear, bigger number is finer. */ grain?: number }
export const PIVOT = { throttle: new Vector3(-0.62, -0.42, -0.62), stick: new Vector3(0.62, -0.42, -0.62) };

export const WHITE = '#e9defc', LAMP = '#ffb23e', RED = '#ff5a3c', DARK = '#2a2540', BLACK = '#1f1b32', SLEEVE = '#6f7a45', GLOVE = '#7c6a44';
export const mix = (a: string, b: string, t: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
const range = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/** Round dials: middle, radius, which screen area, and depth. */
const DIALS: [AreaId, number, number, number][] = [
  ['speed', 305, 550, 34], ['height', 1135, 550, 34], ['ball', 300, 640, 34], ['climb', 1140, 640, 34], ['g', 297, 745, 34], ['oil', 1150, 745, 34], ['compass', 594, 521, 20], ['clock', 847, 521, 20],
];
/** Flat screens: left, top on the design, and depth. */
const FLATS: [AreaId, number, number, number][] = [
  ['radar', 390, 514, 0.955], ['stores', 894, 514, 0.955], ['map', 646, 616, 0.915], ['bars', 398, 702, 0.97], ['com', 648, 490, 0.965], ['lights', 906, 708, 0.97], ['kt', 600, 392, 1.06], ['alt', 738, 392, 1.06],
];

export function buildParts(f: Family): Part[] {
  const parts: Part[] = [], part = (p: Pile, id: number, o: Partial<Part> = {}) => parts.push({ geo: p.build(o.joint && PIVOT[o.joint]), id, ...o });
  const shade = mix(f.panel, DARK, 0.35), deep = mix(f.panel, BLACK, 0.7);

  // Walls, sills, floor and the seat behind you.
  const shell = new Pile(), sill = new Pile(), rail = new Pile(), knobs = new Pile();
  for (const s of [-1, 1]) {
    const X = (px: number) => 720 + s * px;
    const far = P(X(500), 404, 1.35), near = P(X(930), 432, 0.6), mid = new Vector3(near.x, -0.19, -0.12), back = new Vector3(near.x, -0.33, 0.75);
    // The sill drops beside your shoulders, so the wings show when you look round.
    const run = [far, near, mid, back];
    const down = (v: Vector3, y = 0.95) => new Vector3(v.x * 0.96, v.y - y, v.z);
    shell.strip(run, run.map((v) => down(v)), f.wall);
    const lip = (v: Vector3, y: number, x: number) => new Vector3(v.x + s * x, v.y + y, v.z);
    sill.strip(run.map((v) => lip(v, 0.004, 0.09)), run.map((v) => lip(v, 0.004, -0.012)), f.trim);
    sill.strip(run.map((v) => lip(v, 0.004, -0.012)), run.map((v) => lip(v, -0.035, -0.012)), f.rail);
    // Console shelf, the bright rail along its edge, and its switches.
    const y = -0.425;
    shell.quad(new Vector3(s * 0.68, y, -1.02), new Vector3(s * 1.02, y, -1.02), new Vector3(s * 1.02, y, 0.5), new Vector3(s * 0.68, y, 0.5), shade);
    rail.box(new Vector3(s * 0.675, y - 0.018, -0.3), [0.075, 0.075, 1.4], (_p, n) => (n.y > 0.5 ? f.trim : Math.abs(n.x) > 0.5 ? f.rail : shade));
    shell.quad(new Vector3(s * 0.8, y, -1.02), new Vector3(s * 0.8, y, 0.5), new Vector3(s * 0.8, -1.3, 0.5), new Vector3(s * 0.8, -1.3, -1.02), deep);
    const top = (x: number, z: number) => new Vector3(s * x, y, z);
    for (const [x, z, k] of [[0.78, -0.98, WHITE], [0.84, -0.93, WHITE], [0.79, -0.85, WHITE]] as [number, number, string][]) knobs.rod(top(x, z), top(x, z).add(new Vector3(0, 0.055, 0.012)), 0.008, 0.013, k, 6);
    knobs.box(top(0.88, -1.0).add(new Vector3(0, 0.02, 0)), [0.07, 0.035, 0.045], s < 0 ? LAMP : '#8df5bd'); knobs.box(top(0.76, -0.76).add(new Vector3(0, 0.015, 0)), [0.05, 0.03, 0.04], s < 0 ? WHITE : RED);
  }
  shell.quad(P(150, 470, 1.4), P(1290, 470, 1.4), P(1290, 1200, 1.4), P(150, 1200, 1.4), deep);
  shell.quad(new Vector3(-1.1, -1.2, -1.4), new Vector3(1.1, -1.2, -1.4), new Vector3(1.1, -1.2, 0.8), new Vector3(-1.1, -1.2, 0.8), DARK);
  const chair = new Pile();
  chair.box(new Vector3(0, -0.72, 0.62), [1.9, 0.95, 0.12], shade).box(new Vector3(0, -0.4, 0.5), [0.34, 0.42, 0.1], DARK);
  part(shell, 201); part(chair, 201, { plain: true }); part(sill, 202); part(rail, 203); part(knobs, 204, { lit: 0.55 });

  // Your own jet: deck, wings and fins, seen when you look round. Metres from the eye.
  const jet = new Pile();
  jet.add(new Pile().box(new Vector3(0, -0.75, 3), [1.5, 0.5, 4.6], f.rail).build(), f.rail);
  for (const s of [-1, 1]) {
    jet.quad(new Vector3(s * 1.6, -1.2, 1.8), new Vector3(s * 1.6, -1.2, 9.4), new Vector3(s * 6.2, -1.2, 8), new Vector3(s * 6.2, -1.2, 6.2), f.rail);
    if (f.fins === 2) jet.quad(new Vector3(s * 1.4, -0.7, 7.6), new Vector3(s * 1.4, -0.7, 11.4), new Vector3(s * 2.5, 1.7, 12), new Vector3(s * 2.5, 1.7, 10.5), f.panel);
  }
  if (f.fins === 1) jet.quad(new Vector3(0, -0.5, 7), new Vector3(0, -0.5, 11.4), new Vector3(0, 2.2, 12), new Vector3(0, 2.2, 10.3), f.panel);
  part(jet, 205, { grain: 1.5, plain: true });

  // The hood over the panel: a curved top running away from you and a thick padded lip.
  const hood = new Pile(), hx = range(60, 1380, 28), lipTop = (x: number) => 462 + 93 * ((x - 720) / 658) ** 2, k = (x: number) => (x - 720) / 658;
  const near = hx.map((x) => P(x, lipTop(x), 0.8)), backs = hx.map((x) => P(720 + k(x) * 500, 425 + 62 * k(x) ** 2, 1.32));
  const mid = hx.map((_, i) => near[i].clone().lerp(backs[i], 0.4).add(new Vector3(0, 0.012, 0)));
  hood.strip(backs, mid, mix(f.hood, f.panel, 0.4)).strip(mid, near, f.panel);
  const under = hx.map((x) => P(x, lipTop(x) + 27, 0.8)), lip = new Pile();
  lip.strip(near, under, f.hood).strip(under, hx.map((x) => P(720 + k(x) * 560, 478 + 75 * k(x) ** 2, 1)), BLACK);
  for (const s of [-1, 1]) lip.box(P(720 + s * 618, 578, 0.83), [0.1, 0.075, 0.09], mix(f.hood, BLACK, 0.35));
  part(hood, 206); part(lip, 207);
  const warn = new Pile().slab(1310, 545, 1346, 560, 0.775, 0.02, RED);
  part(warn, 207, { lit: 1, live: 'warning' });

  // The panel, its side strips and centre column.
  const panel = new Pile();
  panel.slab(236, 470, 1204, 1130, 1, 0.05, f.panel);
  for (const x of [586, 838]) panel.slab(x, 480, x + 20, 1130, 0.975, 0.04, mix(f.panel, f.trim, 0.25));
  panel.slab(372, 782, 594, 1130, 0.985, 0.03, shade).slab(846, 782, 1068, 1130, 0.985, 0.03, shade);
  part(panel, 208);

  // Frames round the screens, dial housings, and every button.
  const frames = new Pile(), keys = new Pile();
  const frame = (x0: number, y0: number, x1: number, y1: number, d: number, hole: number[]) => {
    const deepBy = 1.0 - d, [a, b, c, e] = hole, paint = (_p: Vector3, n: Vector3) => (n.z > 0.5 ? mix(f.trim, f.panel, 0.35) : f.trim);
    frames.slab(x0, y0, x1, b, d, deepBy, paint).slab(x0, e, x1, y1, d, deepBy, paint).slab(x0, b, a, e, d, deepBy, paint).slab(c, b, x1, e, d, deepBy, paint);
    frames.slab(a, b, c, e, d + 0.03, 0.01, BLACK);
  };
  const key = (x: number, y: number, w: number, h: number, d: number, colour = WHITE) => keys.slab(x - w / 2, y - h / 2, x + w / 2, y + h / 2, d - 0.009, 0.012, colour);
  for (const [x, y] of [[390, 514], [894, 514]]) {
    frame(x - 14, y - 18, x + 174, y + 184, 0.945, [x, y, x + 160, y + 166]);
    for (let i = 0; i < 5; i++) { key(x + 10 + i * 34, y - 8, 16, 9, 0.945); key(x + 12 + i * 33, y + 176, 17, 11, 0.945); key(x - 8, y + 18 + i * 32, 11, 14, 0.945); key(x + 167, y + 18 + i * 32, 11, 14, 0.945); }
  }
  frame(628, 598, 812, 792, 0.905, [646, 616, 794, 774]);
  for (let i = 0; i < 5; i++) { key(660 + i * 29, 608, 14, 11, 0.905); key(660 + i * 29, 784, 14, 11, 0.905); key(637, 636 + i * 29, 11, 14, 0.905); key(803, 636 + i * 29, 11, 14, 0.905); }
  frames.slab(636, 484, 804, 572, 0.97, 0.03, mix(f.trim, f.panel, 0.35)); frames.slab(396, 700, 540, 764, 0.98, 0.02, DARK).slab(904, 706, 1040, 760, 0.98, 0.02, DARK);
  const amber = new Set(['0,0', '5,0', '4,1', '3,2']);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) key(659 + i * 24.4, 525 + r * 19, 18, 14, 0.97, amber.has(`${i},${r}`) ? LAMP : WHITE);
  for (let i = 0; i < 6; i++) { key(389 + i * 38.4, 771, 23, 13, 0.985, i === 2 || i === 5 ? LAMP : WHITE); key(860 + i * 38, 771, 23, 13, 0.985, i === 0 || i === 3 ? LAMP : WHITE); }
  for (const [x, y] of [[360, 597], [356, 690], [1080, 597], [1084, 690]]) keys.rod(P(x, y, 0.99), P(x, y, 0.925), 0.025, 0.021, WHITE, 8);
  part(frames, 209); part(keys, 209, { lit: 0.92 });
  const houses = new Pile();
  for (const [, x, y, r] of DIALS) { const big = r > 30, d = big ? 0.9 : 0.96, c = P(x, y, d), R = r * PX * d; houses.rod(c.clone().setZ(-1), c, R * 1.24, R * 1.16, (_p, n) => (n.z > 0.5 ? mix(f.trim, f.panel, 0.5) : f.trim), 20); }
  part(houses, 210);

  // One mesh for every live screen. Its colours carry where on the sheet to look.
  const live = new Pile();
  const uv = (area: AreaId, a: Vector3, b: Vector3) => { const q = AREAS[area]; return (p: Vector3) => ({ u: (q.x + ((p.x - a.x) / (b.x - a.x)) * q.w) / SHEET.w, v: 1 - (q.y + ((p.y - a.y) / (b.y - a.y)) * q.h) / SHEET.h }); };
  for (const [a, x, y, d] of FLATS) { const q = AREAS[a]; live.face(P(x, y, d), P(x + q.w, y, d), P(x + q.w, y + q.h, d), P(x, y + q.h, d), uv(a, P(x, y, d), P(x + q.w, y + q.h, d))); }
  for (const [a, x, y, r] of DIALS) { const d = r > 30 ? 0.898 : 0.958; live.face(P(x - r, y - r, d), P(x + r, y - r, d), P(x + r, y + r, d), P(x - r, y + r, d), uv(a, P(x - r, y - r, d), P(x + r, y + r, d))); }

  // Canopy bow and the three mirrors on it.
  const bow = new Pile(), D = 1.12, arc = range(-0.02, Math.PI + 0.02, 26).map((t) => P(720 + 480 * Math.cos(t), 500 - 443 * Math.sin(t), D)).reverse();
  arc.unshift(P(238, 640, D), P(238, 570, D)); arc.push(P(1202, 570, D), P(1202, 640, D));
  const heart = P(720, 480, D);
  bow.tube(new CatmullRomCurve3(arc), 21 * PX * D, 60, (p, n) => { const o = p.clone().sub(heart).setZ(0).normalize().dot(n); return o > 0.5 ? mix(f.trim, '#ffffff', 0.12) : o > -0.2 ? mix(f.trim, f.hood, 0.6) : mix(f.hood, BLACK, 0.4); });
  part(bow, 211);
  const glass = new Pile();
  for (const [a, x, y, turn] of [['mirrorL', 489, 104, 0.47], ['mirrorC', 720, 50, 0], ['mirrorR', 959, 104, -0.47]] as [AreaId, number, number, number][]) {
    const m = 1.05, q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), turn), c = P(x, y, m), w = AREAS[a].w / 2 * PX * m, h = AREAS[a].h / 2 * PX * m;
    glass.box(P(x, y, m + 0.026), [w * 2 + 0.006, h * 2 + 0.007, 0.05], BLACK, q);
    const corner = (i: number, j: number) => new Vector3(i * w, j * h, 0).applyQuaternion(q).add(c), area = AREAS[a], back = q.clone().invert();
    live.face(corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1), (p) => { const l = p.clone().sub(c).applyQuaternion(back); return { u: (area.x + (l.x / w + 1) / 2 * area.w) / SHEET.w, v: 1 - (area.y + (1 - l.y / h) / 2 * area.h) / SHEET.h }; });
  }
  part(glass, 212);
  part(live, 209, { screens: true });

  // Gunsight frame on the hood.
  const sight = new Pile(), G = 1.1;
  for (const x of [598, 842]) sight.slab(x - 3, 242, x + 3, 446, G, 0.02, BLACK);
  const hoop = [...range(0, 1, 12)].map((t) => P(598 + 244 * t, 242 - 24 * Math.sin(Math.PI * t) ** 0.6, G + 0.01));
  sight.tube(new CatmullRomCurve3(hoop), 1.2 * PX * G, 30, BLACK);
  sight.slab(584, 443, 856, 458, G, 0.03, mix(f.hood, BLACK, 0.3));
  part(sight, 213);

  // Left hand on the throttle.
  const lever = new Pile(), left = new Pile(), T = 'throttle' as const;
  lever.box(P(132, 625, 0.62), [0.1, 0.085, 0.11], '#3c3a66').box(P(120, 735, 0.62), [0.1, 0.15, 0.1], BLACK).box(P(185, 680, 0.66), [0.05, 0.03, 0.05], BLACK);
  left.limb(P(-160, 830, 0.42), P(22, 712, 0.53), 0.066, SLEEVE).limb(P(20, 705, 0.53), P(42, 668, 0.55), 0.052, mix(GLOVE, BLACK, 0.25));
  left.ball(P(66, 628, 0.56), [0.072, 0.047, 0.055], GLOVE, new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.35));
  left.limb(P(78, 602, 0.545), P(124, 572, 0.55), 0.0165, GLOVE).limb(P(124, 572, 0.55), P(166, 549, 0.56), 0.0135, GLOVE);
  for (let i = 0; i < 4; i++) left.limb(P(118, 588 + i * 19, 0.55), P(172, 590 + i * 17, 0.575), 0.0125, i % 2 ? GLOVE : mix(GLOVE, '#ffffff', 0.1));
  part(lever, 214, { joint: T }); part(left, 215, { joint: T });

  // Right hand on the stick, a different grip for each family.
  const grip = new Pile(), right = new Pile(), S = 'stick' as const, tallBy = f.stick === 'tall' ? 28 : f.stick === 'chunky' ? 12 : 0;
  grip.rod(P(1326, 800, 0.62), P(1318, 640, 0.62), 0.038, 0.032, BLACK).rod(P(1318, 660, 0.62), P(1312, 590 - tallBy, 0.62), 0.03, f.stick === 'slim' ? 0.03 : 0.04, f.stick === 'tall' ? BLACK : '#3c3a66');
  grip.rod(P(1326, 830, 0.62), P(1326, 780, 0.62), 0.075, 0.055, DARK, 14);
  if (f.stick === 'ring') grip.ring(P(1290, 640, 0.6), 0.05, 0.009, BLACK);
  grip.ball(P(1306, 582 - tallBy, 0.61), [0.012, 0.012, 0.012], RED);
  right.limb(P(1610, 850, 0.42), P(1412, 716, 0.53), 0.066, SLEEVE).limb(P(1414, 708, 0.53), P(1392, 672, 0.55), 0.052, mix(GLOVE, BLACK, 0.25));
  right.ball(P(1358, 640, 0.56), [0.06, 0.055, 0.055], GLOVE, new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -0.35));
  for (let i = 0; i < 4; i++) right.limb(P(1322, 606 + i * 21, 0.55), P(1274, 602 + i * 20, 0.575), 0.0145, i % 2 ? GLOVE : mix(GLOVE, '#ffffff', 0.1));
  right.limb(P(1338, 612, 0.55), P(1296, 574, 0.56), 0.0155, GLOVE);
  part(grip, 216, { joint: S }); part(right, 217, { joint: S });
  // Yellow handle by the left knee.
  part(new Pile().ring(P(315, 762, 0.86), 0.029, 0.0095, '#ffc93e'), 218, { lit: 0.35 });
  return parts;
}
