import { Box3, BufferAttribute, BufferGeometry, Group, Material, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import type { JetId, Loadout, World } from '@/contracts';
import { SPECS } from '@/flight';
import { buildJet } from '@/jets';
import { makeToon } from '@/render/toon';
import type { FxCore } from './index';

type Zone = 'nose' | 'mid' | 'tail' | 'wingL' | 'wingR' | 'tipL' | 'tipR' | 'finL' | 'finR' | 'stabL' | 'stabR';
export type Ending = 'apart' | 'wing' | 'dive' | 'half';
export const ENDINGS: Ending[] = ['apart', 'wing', 'dive', 'half'];
/** How each ending cuts the jet. The first group is the one that keeps burning. Six to nine pieces each. */
const CUTS: Record<Ending, Zone[][]> = {
  apart: [['mid'], ['nose'], ['tail'], ['wingL', 'tipL'], ['wingR'], ['tipR'], ['finL'], ['finR'], ['stabL', 'stabR']],
  wing: [['nose', 'mid', 'tail', 'wingR', 'tipR', 'stabR'], ['wingL'], ['tipL'], ['finL'], ['finR'], ['stabL']],
  dive: [['nose', 'mid', 'tail', 'wingL', 'wingR'], ['tipL'], ['tipR'], ['finL'], ['stabL'], ['stabR'], ['finR']],
  half: [['tail', 'wingL', 'wingR', 'stabR'], ['nose', 'mid'], ['tipL'], ['tipR'], ['finL'], ['finR'], ['stabL']],
};
function zoneOf(x: number, y: number, z: number, W: number, L: number): Zone {
  const side = x < 0 ? 'L' : 'R', body = Math.max(1.4, W * 0.27), h = L / 2;
  if (y > 1.05 && z > 0) return `fin${side}`;
  if (Math.abs(x) > W * 0.8) return `tip${side}`;
  if (Math.abs(x) > body) return z > h * 0.62 ? `stab${side}` : `wing${side}`;
  return z < -h * 0.3 ? 'nose' : z > h * 0.3 ? 'tail' : 'mid';
}
/** Every solid mesh of a jet model, with its place in the model. Burner flames are off, so they are left out. */
function solids(root: Object3D): { mesh: Mesh; geo: BufferGeometry }[] {
  const out: { mesh: Mesh; geo: BufferGeometry }[] = [];
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const walk = (o: Object3D) => {
    if (!o.visible) return;
    const mesh = o as Mesh;
    if (mesh.isMesh && !(mesh as unknown as { isInstancedMesh?: boolean }).isInstancedMesh && !Array.isArray(mesh.material)) {
      let geo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
      const at = inv.clone().multiply(mesh.matrixWorld);
      if (at.elements.some((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) > 1e-6)) geo = geo.clone().applyMatrix4(at);
      out.push({ mesh, geo });
    }
    o.children.forEach(walk);
  };
  walk(root);
  return out;
}
/** Cutting is done once per kind of jet, then shared. */
const cut = new Map<string, Map<Zone, BufferGeometry>[]>();
function zonesOf(jet: JetId, list: ReturnType<typeof solids>): Map<Zone, BufferGeometry>[] {
  const key = `${jet}:${list.map((l) => l.geo.attributes.position.count).join()}`;
  let made = cut.get(key);
  if (made) return made;
  const { halfSpan: W, length: L } = SPECS[jet];
  made = list.map(({ geo }) => {
    const p = geo.attributes.position, by = new Map<Zone, number[]>();
    for (let i = 0; i + 2 < p.count; i += 3) {
      const z = zoneOf((p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, W, L);
      let l = by.get(z); if (!l) by.set(z, (l = []));
      l.push(i, i + 1, i + 2);
    }
    const out = new Map<Zone, BufferGeometry>();
    for (const [z, idx] of by) {
      const g = new BufferGeometry();
      for (const [name, a] of Object.entries(geo.attributes)) {
        const n = a.itemSize, arr = new Float32Array(idx.length * n);
        idx.forEach((v, i) => { for (let k = 0; k < n; k++) arr[i * n + k] = a.getComponent(v, k); });
        g.setAttribute(name, new BufferAttribute(arr, n));
      }
      out.set(z, g);
    }
    return out;
  });
  cut.set(key, made);
  return made;
}
/** The jet cut up in its own paint, each piece in a group that turns about its own middle. */
export function cutJet(loadout: Loadout, ending: Ending): { whole: Group; pieces: Group[]; materials: Material[] } {
  const model = buildJet(loadout.jet, loadout.skin);
  model.setBurn(0);
  // The jet's own break-up pieces have torn, glowing ends. Use them where they give enough parts for this ending.
  const own = model.pieces?.();
  if (own && (ending === 'apart' || ending === 'half')) {
    const whole = new Group(), pieces: Group[] = [], named = (n: string) => own.find((o) => o.name === n);
    const wrap = (at: Object3D, ...os: (Object3D | undefined)[]) => { const g = new Group(); g.position.copy(at.position); whole.add(g); for (const o of os) if (o) { o.position.sub(g.position); g.add(o); } pieces.push(g); };
    const mid = named('middle'), eng = named('engines'), nose = named('nose');
    if (ending === 'half' && mid && eng && nose) {
      const back = [eng, named('wing-left'), named('wing-right')], front = [mid, nose], rest = own.filter((o) => !back.includes(o) && !front.includes(o));
      if (rest.length >= 4) { wrap(eng, ...back); wrap(mid, ...front); rest.forEach((o) => wrap(o, o)); return { whole, pieces, materials: [] }; }
    } else if (ending === 'apart' && own.length >= 6) { [...own].sort((a, b) => +(b === mid) - +(a === mid)).forEach((o) => wrap(o, o)); return { whole, pieces, materials: [] }; }
  }
  const list = solids(model.root), zones = zonesOf(loadout.jet, list), materials = [...new Set(list.map((l) => l.mesh.material as Material))], whole = new Group(), box = new Box3();
  const pieces: Group[] = [];
  // Leave out parts this jet does not have, then break more off the big piece if that left too few.
  const has = (z: Zone) => zones.some((m) => m.has(z)), groups = CUTS[ending].map((l) => l.filter(has)).filter((l) => l.length);
  for (const z of ['tipR', 'tipL', 'stabR', 'tail', 'nose'] as Zone[]) if (groups.length < 6) for (const l of groups) if (l.length > 1 && l.includes(z)) { l.splice(l.indexOf(z), 1); groups.push([z]); break; }
  for (const group of groups) {
    const g = new Group(), mid = new Vector3(), one = new Box3();
    for (const z of group) list.forEach((l, i) => { const geo = zones[i].get(z); if (geo) g.add(new Mesh(geo, l.mesh.material)); });
    if (!g.children.length) continue;
    one.makeEmpty();
    for (const c of g.children) { const geo = (c as Mesh).geometry; if (!geo.boundingBox) geo.computeBoundingBox(); one.union(box.copy(geo.boundingBox!)); }
    one.getCenter(mid);
    for (const c of g.children) c.position.copy(mid).negate();
    g.position.copy(mid);
    whole.add(g); pieces.push(g);
  }
  return { whole, pieces, materials };
}

export interface Wreck {
  pos: Vector3; done: boolean;
  white(on: boolean): void;
  breakUp(): void;
  update(dt: number): void;
  dispose(): void;
}
const GRAVITY = 16;
interface Part { o: Object3D; vel: Vector3; axis: Vector3; spin: number; smoke: number; next: number; big: boolean; near: boolean; life: number }
let whiteMat: Material | null = null;
/** One shot-down jet: whole and burning until breakUp(), then pieces that fall, trail smoke and land. For show only. */
export function createWreck(fx: FxCore, world: World, loadout: Loadout, pos: Vector3, quat: Quaternion, vel: Vector3, ending: Ending, knock: () => void): Wreck {
  const { whole, pieces, materials } = cutJet(loadout, ending), parts: Part[] = [], r = fx.random;
  const v = new Vector3(), dq = new Quaternion(), drift = vel.clone(), roll = new Vector3(r() - 0.5, r() - 0.5, 2 * (r() - 0.5)).normalize();
  whole.position.copy(pos); whole.quaternion.copy(quat); fx.scene.add(whole);
  let broken = false, trail = 0, age = 0;
  const paint = new Map<Mesh, Material>();
  whole.traverse((o) => { if ((o as Mesh).isMesh) paint.set(o as Mesh, (o as Mesh).material as Material); });
  const fire = (at: Vector3, size: number, pull: Vector3) => {
    fx.puff({ pos: at, vel: v.copy(pull).multiplyScalar(0.35), size: size * 0.55, grow: size, life: 0.3, colour: r() < 0.5 ? '#ffd23e' : '#ff9a2e', to: '#d8543a', lit: true });
    fx.puff({ pos: at, vel: v.copy(pull).multiplyScalar(0.15).add(new Vector3(0, 2, 0)), size: size * 0.6, grow: size * 0.9, life: 1.8 + r(), colour: '#5f4f78', to: '#a48fb8', thick: 0.65 });
  };
  const w: Wreck = {
    pos: whole.position.clone(), done: false,
    white(on) {
      whiteMat ??= makeToon({ color: '#ffffff', glow: 1, id: 59, doubleSide: true, shadow: false });
      for (const [m, p] of paint) m.material = on ? whiteMat : p;
    },
    breakUp() {
      if (broken) return;
      broken = true; w.white(false);
      whole.updateMatrixWorld(true);
      pieces.forEach((o, i) => {
        const out = o.position.clone().applyQuaternion(whole.quaternion), big = i === 0 || (ending === 'half' && i === 1);
        fx.scene.attach(o);
        const kick = big ? (ending === 'half' ? 9 : 3) : 28 + 26 * r();
        const vel1 = drift.clone().multiplyScalar(big && ending !== 'apart' ? 0.8 : 0.45 + 0.2 * r());
        vel1.addScaledVector(out.lengthSq() > 0.01 ? out.normalize() : out.set(0, 1, 0), kick).add(v.set(r() - 0.5, r() * 0.9, r() - 0.5).multiplyScalar(big ? 4 : 14));
        const spin = ending === 'wing' && i === 0 ? 5.5 : ending === 'dive' && i === 0 ? 1.1 : big ? 2.2 : 5 + 7 * r();
        // A jet that lost a wing rolls round its own nose. Everything else tumbles.
        const axis = (ending === 'wing' || ending === 'dive') && i === 0 ? new Vector3(0, 0, 1).applyQuaternion(quat) : new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
        parts.push({ o, vel: vel1, axis, spin, smoke: big ? 0.028 : 0.05, next: 0, big, near: false, life: big ? (ending === 'wing' ? 3.2 : ending === 'apart' ? 1.8 : 14) : 6 });
      });
      for (const c of [loadout.skin.main, '#241c3a', loadout.skin.tips]) fx.chunks(whole.position, v.copy(drift).multiplyScalar(0.5), c, 0.55, 7);
    },
    update(dt) {
      if (w.done) return;
      age += dt;
      if (!broken) {
        whole.position.addScaledVector(drift, dt); drift.multiplyScalar(Math.exp(-0.5 * dt)); drift.y -= 6 * dt;
        whole.quaternion.premultiply(dq.setFromAxisAngle(roll, 1.6 * dt)); w.pos.copy(whole.position);
        if ((trail += dt) > 0.02) { trail = 0; fire(whole.position, 2.2, drift); }
        return;
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.vel.y -= GRAVITY * (p.big ? 0.8 : 1) * dt; p.vel.multiplyScalar(Math.exp(-(p.big ? 0.12 : 0.55) * dt));
        p.o.position.addScaledVector(p.vel, dt); p.o.quaternion.premultiply(dq.setFromAxisAngle(p.axis, p.spin * dt));
        if (p.big) w.pos.copy(p.o.position);
        if ((p.next -= dt) <= 0) {
          p.next = p.smoke;
          if (p.big) fire(p.o.position, 1.9, p.vel);
          else fx.puff({ pos: p.o.position, size: 0.32, grow: 0.45, life: 0.9 + 0.5 * r(), colour: '#8a78a4', to: '#b7a3c8', thick: 0.8 });
        }
        if (!p.near && p.o.position.distanceTo(fx.eye) < 26) { p.near = true; knock(); }
        const h = world.height(p.o.position.x, p.o.position.z), down = p.o.position.y < h + 0.6;
        if (down || (p.life -= dt) < 0) {
          const at = v.copy(p.o.position); if (down) at.y = h;
          if (p.big) fx.explosion(at, 10);
          else if (down) { const wet = world.water !== null && h <= world.water + 0.01; for (let k = 0; k < 4; k++) fx.puff({ pos: at, vel: new Vector3((r() - 0.5) * 8, 5 + 5 * r(), (r() - 0.5) * 8), size: 0.9, grow: 1.6, life: 0.7, colour: wet ? '#e8f0ff' : '#b9a07a', thick: 0.8, fall: wet ? 14 : 0 }); }
          fx.scene.remove(p.o); parts.splice(i, 1);
        }
      }
      if (!parts.length || age > 20) w.dispose();
    },
    dispose() { if (w.done) return; w.done = true; fx.scene.remove(whole); for (const p of parts) fx.scene.remove(p.o); parts.length = 0; for (const m of materials) m.dispose(); },
  };
  return w;
}
