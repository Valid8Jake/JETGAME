import { BufferGeometry, InstancedMesh, Matrix4, Mesh, Sphere, Vector3 } from 'three';
import type { Group, Material, Object3D } from 'three';
import type { JetState, Loadout, WeaponId } from '@/contracts';
import { makeToon } from '@/render/toon';
import { Mould, type V3 } from './kit';
/** The ten weapons, copied from design/art/weapons.png. Nose toward -z, centred, metres, a little fatter than life so they read at 405 lines. */
const hex = (s: string): V3 => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) as V3;
const INK = hex('#2c2a40'), PINK = hex('#d8cbca'), OLIVE = hex('#6d7440'), GREEN = hex('#55803a'), LENS = hex('#8fd3f2');
interface Fin { z: number; chord: number; span: number; sweep?: number; col: V3; /** Two flat wings instead of four crossed fins. */ flat?: boolean }
interface Look { r: number; len: number; nose: number; body: V3; tip: V3; bands: [number, V3][]; fins: Fin[]; lens?: boolean; pod?: V3 }
const LOOKS: Record<WeaponId, Look> = {
  heat: { r: 0.11, len: 3, nose: 0.42, body: hex('#fdeee0'), tip: INK, bands: [[0.2, hex('#ffa12e')], [0.27, hex('#ffa12e')]], fins: [{ z: 0.14, chord: 0.22, span: 0.24, sweep: 0.1, col: PINK }, { z: 0.86, chord: 0.36, span: 0.32, sweep: 0.12, col: PINK }] },
  radar: { r: 0.13, len: 3.6, nose: 0.6, body: hex('#f8f8dc'), tip: hex('#eef0cc'), bands: [[0.22, hex('#f0502e')], [0.27, hex('#f0502e')]], fins: [{ z: 0.46, chord: 0.42, span: 0.32, sweep: 0.16, col: PINK }, { z: 0.88, chord: 0.36, span: 0.34, sweep: 0.12, col: PINK }] },
  long: { r: 0.18, len: 4, nose: 0.62, body: hex('#fdeee0'), tip: PINK, bands: [[0.23, hex('#6a7084')], [0.28, hex('#6a7084')]], fins: [{ z: 0.48, chord: 0.55, span: 0.34, sweep: 0.2, col: PINK }, { z: 0.87, chord: 0.5, span: 0.46, sweep: 0.14, col: PINK }] },
  swarm: { r: 0.28, len: 2.1, nose: 0, body: GREEN, tip: GREEN, bands: [[0.2, INK], [0.76, INK]], fins: [], pod: hex('#f0502e') },
  rocket: { r: 0.26, len: 2.3, nose: 0, body: hex('#dcd3d6'), tip: PINK, bands: [[0.2, INK], [0.76, INK]], fins: [], pod: hex('#ffa12e') },
  tank: { r: 0.17, len: 2.4, nose: 0.28, body: OLIVE, tip: hex('#ffc24a'), bands: [[0.24, INK], [0.3, INK]], fins: [{ z: 0.2, chord: 0.36, span: 0.26, col: PINK }, { z: 0.82, chord: 0.62, span: 0.36, sweep: 0.12, col: OLIVE }] },
  antirad: { r: 0.17, len: 3.9, nose: 0.55, body: hex('#f8f8dc'), tip: hex('#f0c274'), bands: [[0.24, hex('#2f5fc0')], [0.29, hex('#2f5fc0')]], fins: [{ z: 0.48, chord: 0.75, span: 0.46, sweep: 0.2, col: PINK }, { z: 0.87, chord: 0.48, span: 0.36, sweep: 0.1, col: PINK }] },
  cruise: { r: 0.27, len: 4.7, nose: 0.65, body: hex('#8a8a90'), tip: hex('#74747c'), bands: [[0.24, hex('#ffa12e')], [0.29, hex('#ffa12e')]], fins: [{ z: 0.5, chord: 0.5, span: 0.95, sweep: 0.4, col: hex('#74747c'), flat: true }, { z: 0.92, chord: 0.4, span: 0.28, sweep: 0.08, col: hex('#8a8a90') }] },
  laser: { r: 0.2, len: 3.1, nose: 0.42, body: OLIVE, tip: INK, bands: [[0.25, hex('#ffd23e')], [0.31, hex('#ffd23e')]], fins: [{ z: 0.2, chord: 0.28, span: 0.24, sweep: 0.08, col: PINK }, { z: 0.86, chord: 0.5, span: 0.36, sweep: 0.12, col: OLIVE }], lens: true },
  bunker: { r: 0.25, len: 4.7, nose: 0.65, body: hex('#5c5a64'), tip: INK, bands: [[0.25, hex('#f0502e')], [0.3, hex('#f0502e')]], fins: [{ z: 0.17, chord: 0.28, span: 0.24, sweep: 0.08, col: PINK }, { z: 0.91, chord: 0.5, span: 0.38, sweep: 0.12, col: hex('#4a4854') }], lens: true },
};
function shape(l: Look): BufferGeometry {
  const m = new Mould(), z = (t: number) => (t - 0.5) * l.len, ring = (at: number, r: number) => ({ z: at, y: 0, w: r, up: r, down: r }), front = -l.len / 2;
  if (l.nose) m.loft([ring(front, 0.015), ring(front + l.nose * 0.5, l.r * 0.62), ring(front + l.nose, l.r)], l.tip, 0, 8);
  // Body split where the bands are, so the paint has hard edges.
  let at = front + l.nose;
  for (const [t, c] of l.bands) { const w = l.pod ? 0.08 : 0.055; if (z(t) - w > at) m.loft([ring(at, l.r), ring(z(t) - w, l.r)], l.body, 0, 8); m.loft([ring(z(t) - w, l.r * 1.03), ring(z(t) + w, l.r * 1.03)], c, 0, 8); at = z(t) + w; }
  const back = l.len / 2 - (l.pod ? 0 : 0.1);
  m.loft([ring(at, l.r), ring(back, l.r)], l.body, 0, 8);
  if (l.pod) for (let i = 0; i < 7; i++) { const a = (i / 6) * Math.PI * 2, d = i === 6 ? 0 : l.r * 0.62; m.loft([{ z: front - 0.16, y: Math.sin(a) * d, w: 0.01, up: 0.01, down: 0.01 }, { z: front + 0.02, y: Math.sin(a) * d, w: 0.07, up: 0.07, down: 0.07 }], l.pod, Math.cos(a) * d, 5); }
  else m.loft([ring(back, l.r * 0.72), ring(l.len / 2, l.r * 0.72)], INK, 0, 8);
  if (l.lens) m.loft([ring(front - 0.12, 0.03), ring(front - 0.02, 0.1), ring(front + 0.1, 0.09)], LENS, 0, 6);
  for (const f of l.fins) for (let i = 0; i < (f.flat ? 2 : 4); i++) {
    const a = f.flat ? i * Math.PI : Math.PI / 4 + (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), r0 = l.r * 0.8, r1 = l.r + f.span, z0 = z(f.z) - f.chord / 2, w = f.sweep ?? 0;
    m.quad([c * r0, s * r0, z0], [c * r1, s * r1, z0 + w], [c * r1, s * r1, z0 + f.chord], [c * r0, s * r0, z0 + f.chord], f.col);
  }
  return m.build();
}
const geos = new Map<WeaponId, BufferGeometry>();
/** Shared geometry with colours baked in: draw it with a vertex-coloured, double-sided toon material. Never dispose it. */
export function weaponGeometry(id: WeaponId): BufferGeometry {
  let g = geos.get(id);
  if (!g) geos.set(id, (g = shape(LOOKS[id])));
  return g;
}
export const weaponRadius = (id: WeaponId) => LOOKS[id].r;
export const weaponLength = (id: WeaponId) => LOOKS[id].len;
/** One loose weapon: in flight, on a rack or on a trolley. Nose toward -z. */
export function buildWeapon(id: WeaponId, ink = 40): Object3D {
  return new Mesh(weaponGeometry(id), makeToon({ id: ink, vertexColors: true, doubleSide: true, rim: 0.4 }));
}
/**
 * Where round `n` of a station hangs, jet-local. Even rounds are on the left, odd on the right.
 * Rounds leave from the highest number down, so with `ammo` left the next to go is ammo - 1.
 */
export function roundPlace(hardpoints: Vector3[], station: number, n: number, id: WeaponId, full: number, out = new Vector3()): Vector3 {
  const right = n % 2, s = right ? 1 : -1, slot = n >> 1, slots = Math.ceil(full / 2), { r, len } = LOOKS[id];
  out.copy(hardpoints[station * 2 + right]);
  // Tip: first on the rail, the rest tucked under it. Wing: side by side on one rack. Belly: nose to tail.
  if (station === 0) { if (slot) { out.x -= s * 0.3; out.y -= 0.16 + r + (slot - 1) * 0.45; } else out.x += s * r; }
  else if (station < 3) { out.x += s * (slot - (slots - 1) / 2) * Math.max(0.6, r * 2 + 0.16); out.y -= r; }
  else { out.z += (slot - (slots - 1) / 2) * (len + 0.3); out.y -= r; }
  return out;
}
/** Draws everything still aboard, one draw call for each kind of weapon. */
export function createStores(root: Group, hardpoints: Vector3[], perStation: number, mat: Material) {
  const racks = new Map<WeaponId, InstancedMesh>(), m = new Matrix4(), p = new Vector3();
  return (stations: Loadout['stations'], ammo: JetState['ammo']) => {
    for (const r of racks.values()) r.count = 0;
    stations.forEach((id, st) => {
      let rack = racks.get(id);
      if (!rack) {
        rack = new InstancedMesh(weaponGeometry(id), mat, perStation * 4);
        rack.count = 0; rack.boundingSphere = new Sphere(new Vector3(), 14); racks.set(id, rack); root.add(rack);
      }
      const full = id === 'bunker' ? 2 : perStation;
      for (let n = 0; n < Math.min(full, ammo[st]); n++) rack.setMatrixAt(rack.count++, m.makeTranslation(roundPlace(hardpoints, st, n, id, full, p)));
      rack.instanceMatrix.needsUpdate = true;
    });
    for (const r of racks.values()) r.visible = r.count > 0;
  };
}
