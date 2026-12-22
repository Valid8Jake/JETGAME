import type { BufferGeometry } from 'three';
import { Mesh } from 'three';
import type { WeaponId } from '@/contracts';
import { makeToon } from '@/render';
import { Parts } from './build';
interface Shape { len: number; r: number; body: string; nose: string; band: string; fin: string; mid?: number; tail: number; pod?: boolean; eye?: boolean }
/** Outlines and colours read off public/art/weapons.png. */
const SHAPES: Record<WeaponId, Shape> = {
  heat: { len: 2.9, r: 0.08, body: '#f7e9dc', nose: '#2f2f42', band: '#f0a040', fin: '#d9c9c6', tail: 0.3 },
  radar: { len: 3.6, r: 0.1, body: '#f4f6dc', nose: '#f4f6dc', band: '#e8502e', fin: '#d9c9c6', mid: 0.28, tail: 0.32 },
  long: { len: 4, r: 0.17, body: '#fbeedd', nose: '#d6c6c2', band: '#5d6478', fin: '#d9c9c6', mid: 0.34, tail: 0.42 },
  swarm: { len: 2, r: 0.24, body: '#4c7a34', nose: '#e8502e', band: '#20263a', fin: '', tail: 0, pod: true },
  rocket: { len: 2.1, r: 0.22, body: '#dccfcd', nose: '#f0a040', band: '#2f3246', fin: '', tail: 0, pod: true },
  tank: { len: 1.9, r: 0.13, body: '#5c6e34', nose: '#f0b040', band: '#2a2440', fin: '#6c7c3c', tail: 0.42 },
  antirad: { len: 3.9, r: 0.13, body: '#f4f0d6', nose: '#e0b870', band: '#2456b8', fin: '#d9c9c6', mid: 0.5, tail: 0.36 },
  cruise: { len: 4.4, r: 0.26, body: '#7c7c82', nose: '#64646c', band: '#f0a040', fin: '#8a8a90', mid: 0.75, tail: 0.3 },
  laser: { len: 3, r: 0.17, body: '#6c7c3c', nose: '#2f2f42', band: '#f0c040', fin: '#7c8a44', tail: 0.42, eye: true },
  bunker: { len: 4.4, r: 0.22, body: '#55555e', nose: '#2c2c36', band: '#e8502e', fin: '#66666e', tail: 0.44, eye: true },
};
const made = new Map<WeaponId, BufferGeometry>();
const F: [number, number, number] = [-Math.PI / 2, 0, 0];
function shape(id: WeaponId): BufferGeometry {
  let g = made.get(id);
  if (g) return g;
  const s = SHAPES[id], p = new Parts(), L = s.len, n = s.pod ? 0 : s.r * 4;
  p.tube(s.body, [0, 0, n / 2], s.r, s.r, L - n, F);
  if (s.pod) {
    for (const z of [-0.32, 0.32]) p.tube(s.band, [0, 0, z * L], s.r * 1.04, s.r * 1.04, 0.09, F);
    for (let i = 0; i < 7; i++) { const a = (i * Math.PI) / 3, k = i === 6 ? 0 : s.r * 0.62; p.cone(s.nose, [Math.cos(a) * k, Math.sin(a) * k, -L / 2 - 0.06], 0.05, 0.16, F, 6); }
  } else {
    p.cone(s.nose, [0, 0, -L / 2 + n / 2], s.r, n, F);
    if (s.eye) p.ball('#7fd6ee', [0, 0, -L / 2], s.r * 0.6);
    for (const z of [0, 0.16]) p.tube(s.band, [0, 0, -L / 2 + n + 0.22 + z], s.r * 1.05, s.r * 1.05, 0.08, F);
    p.tube('#241f36', [0, 0, L / 2 + 0.04], s.r * 0.7, s.r * 0.7, 0.1, F);
    const fins = (z: number, span: number, chord: number) => { for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2, d = s.r + span / 2; p.box(s.fin, [Math.cos(a) * d, Math.sin(a) * d, z], [span, 0.03, chord], [0, 0, a]); } };
    fins(L / 2 - 0.22, s.tail * 0.8, 0.36);
    if (s.mid) fins(L * 0.05, s.mid * 0.8, 0.42); else fins(-L / 2 + n + 0.05, 0.16, 0.18);
  }
  made.set(id, (g = p.build()));
  return g;
}
/** One weapon lying along z, nose to -z. Used on racks and trolleys, and under wings until the jets hang their own. */
export function store(id: WeaponId, ink = 9): Mesh { return new Mesh(shape(id), makeToon({ vertexColors: true, id: ink, rim: 0.4 })); }
export const storeRadius = (id: WeaponId) => SHAPES[id].r;
