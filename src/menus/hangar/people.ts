import { Group, Mesh } from 'three';
import { makeToon } from '@/render';
import { Parts } from './build';
export type Dress = 'pilot' | 'orange' | 'green';
const LOOK: Record<Dress, { suit: string; helmet: string; vest: string }> = {
  pilot: { suit: '#5a6b38', helmet: '#f2efe6', vest: '#241f36' }, orange: { suit: '#e8902a', helmet: '#f5a93a', vest: '#3a3c4e' }, green: { suit: '#3f9a4c', helmet: '#46b257', vest: '#2f5f43' },
};
export interface Person {
  root: Group;
  /** `t` counts steps, `run` 0 walk .. 1 jog. */
  walk(t: number, run?: number): void;
  stand(t: number): void; wave(t: number): void;
  /** Hand over hand, `t` counts rungs. */
  climb(t: number): void;
}
let ink = 20;
/** A chunky 1.85 m figure facing -z, with working shoulders, elbows, hips and knees. */
export function person(dress: Dress): Person {
  const c = LOOK[dress], root = new Group(), body = new Group(), id = ink === 44 ? (ink = 20) : ink++;
  const mat = makeToon({ vertexColors: true, id, rim: 0.7 });
  const mesh = (p: Parts) => new Mesh(p.build(), mat);
  const torso = mesh(new Parts()
    .tube(c.suit, [0, 1.2, 0], 0.19, 0.25, 0.56).ball(c.suit, [0, 1.46, 0], 0.25, [1.05, 0.5, 0.8]).ball(c.suit, [0, 0.93, 0], 0.2, [1.05, 0.7, 0.9])
    .box(c.vest, [0, 1.23, 0.17], [0.38, 0.44, 0.17]).box(c.vest, [0, 1.24, -0.19], [0.32, 0.34, 0.08]).box('#1c1730', [0, 0.97, 0], [0.45, 0.09, 0.38])
    .tube('#a5633f', [0, 1.6, 0], 0.08, 0.08, 0.14).ball('#b9744c', [0, 1.7, -0.02], 0.14).ball(c.helmet, [0, 1.77, 0.01], 0.19, [1, 0.86, 1.05]).box('#2a2a4e', [0, 1.73, -0.16], [0.24, 0.09, 0.07]));
  body.add(torso); root.add(body);
  const limb = (x: number, y: number, r: number, a: number, b: number, end: 'hand' | 'boot') => {
    const top = new Group(), low = new Group();
    top.position.set(x, y, 0); low.position.y = -a;
    top.add(mesh(new Parts().tube(c.suit, [0, -a / 2, 0], r * 0.85, r, a, undefined, 8).ball(c.suit, [0, 0, 0], r * 1.12)), low);
    const p = new Parts().tube(c.suit, [0, -b / 2, 0], r * 0.72, r * 0.86, b, undefined, 8);
    if (end === 'boot') p.box('#1c1730', [0, -b - 0.01, -0.05], [r * 1.7, 0.12, 0.29]); else p.ball(dress === 'pilot' ? '#4a5630' : '#2a2440', [0, -b, 0], r * 1.05);
    low.add(mesh(p)); body.add(top);
    return { top, low };
  };
  const arms = [limb(-0.29, 1.46, 0.075, 0.28, 0.28, 'hand'), limb(0.29, 1.46, 0.075, 0.28, 0.28, 'hand')];
  const legs = [limb(-0.12, 0.9, 0.1, 0.42, 0.4, 'boot'), limb(0.12, 0.9, 0.1, 0.42, 0.4, 'boot')];
  const rest = () => { for (const l of [...arms, ...legs]) { l.top.rotation.set(0, 0, 0); l.low.rotation.set(0, 0, 0); } body.position.set(0, 0, 0); body.rotation.set(0, 0, 0); };
  return {
    root,
    walk(t, run = 0) {
      rest();
      const k = 0.5 + run * 0.35;
      [0, 1].forEach((i) => {
        const s = Math.sin(t * Math.PI + i * Math.PI), f = Math.cos(t * Math.PI + i * Math.PI);
        legs[i].top.rotation.x = s * k; legs[i].low.rotation.x = -Math.max(0, f) * (0.7 + run * 0.8) - 0.08;
        arms[i].top.rotation.x = -s * k * 0.8; arms[i].top.rotation.z = i ? 0.12 : -0.12; arms[i].low.rotation.x = 0.25 + run * 1.1;
      });
      body.position.y = Math.abs(Math.cos(t * Math.PI)) * 0.045; body.rotation.x = -0.03 - run * 0.14;
    },
    stand(t) { rest(); arms[0].top.rotation.z = -0.18; arms[1].top.rotation.z = 0.18; arms[0].low.rotation.x = arms[1].low.rotation.x = 0.4; body.rotation.y = Math.sin(t * 0.7) * 0.15; },
    wave(t) { rest(); [0, 1].forEach((i) => { const s = i ? 1 : -1; arms[i].top.rotation.z = s * (2.35 + 0.28 * Math.sin(t * 4)); arms[i].low.rotation.z = s * (0.35 + 0.25 * Math.sin(t * 4)); }); },
    climb(t) {
      rest();
      [0, 1].forEach((i) => {
        const s = 0.5 + 0.5 * Math.sin(t * Math.PI + i * Math.PI);
        arms[i].top.rotation.x = 1.7 + s * 0.9; arms[i].low.rotation.x = 0.7 - s * 0.5;
        legs[i].top.rotation.x = 0.35 + (1 - s) * 0.75; legs[i].low.rotation.x = -0.5 - (1 - s) * 0.7;
      });
    },
  };
}
