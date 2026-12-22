import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Sphere } from 'three';
import type { Game, Target, WeaponId } from '@/contracts';
import { hash2 } from '@/core/noise';
import { clamp, upOf, Vector3 } from '@/core/math';
import { weaponGeometry, weaponLength } from '@/jets';
import { makeToon } from '@/render/toon';
import { TICK } from './aim';
import type { Guns } from './guns';
import type { Laser } from './laser';
import { kindOf, type Missile, type Missiles } from './missiles';
import { combatRules, isGun } from './rules';

type Part = [BufferGeometry, string];
/** Glue painted parts into one shape. */
function weld(parts: Part[]): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], c = new Color();
  for (const [g0, paint] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    c.set(paint);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(n[i]); }
    for (let i = 0; i < p.length / 3; i++) col.push(c.r, c.g, c.b);
    g0.dispose(); if (g !== g0) g.dispose();
  }
  const out = new BufferGeometry();
  for (const [k, v] of [['position', pos], ['normal', nor], ['color', col]] as const) out.setAttribute(k, new BufferAttribute(new Float32Array(v), 3));
  return out;
}
const tube = (r: number, len: number, z: number) => new CylinderGeometry(r, r, len, 10).rotateX(Math.PI / 2).translate(0, 0, z);
/** The big one a SAM site fires, and the little ones that come out of the two pods. The rest hang on jets, so src/jets has their shapes. */
function shapeOf(id: string): { geo: BufferGeometry; own: boolean } {
  const S: Record<string, [r: number, len: number, body: string, nose: string, band: string, fin: string, front: number, back: number]> = {
    sam: [0.26, 5, '#d8d2c8', '#8d3b3b', '#3a3a4c', '#8d8794', 0.5, 0.75], swarm: [0.1, 1.5, '#4c7a34', '#e8502e', '#2f3246', '#d9c8c4', 0.12, 0.24], rocket: [0.09, 1.5, '#dccfcd', '#f0a040', '#2f3246', '#8d8794', 0, 0.2],
  };
  if (!S[id]) return { geo: weaponGeometry(id as WeaponId), own: false };
  const [r, len, body, nose, band, fin, front, back] = S[id], h = len / 2, parts: Part[] = [
    [tube(r, len, 0), body], [new ConeGeometry(r, r * 4.5, 10).rotateX(-Math.PI / 2).translate(0, 0, -h - r * 2.25), nose],
    [tube(r * 1.06, 0.12, -h + 0.3), band], [tube(r * 0.75, 0.2, h + 0.1), '#241f36'],
  ];
  for (const [z, w] of [[-h + len * 0.18, front], [h - 0.35, back]]) if (w) for (let k = 0; k < 2; k++) parts.push([new BoxGeometry((r + w) * 2, 0.05, Math.min(0.6, len * 0.25)).rotateZ(Math.PI / 4 + (k * Math.PI) / 2).translate(0, 0, z), fin]);
  return { geo: weld(parts), own: true };
}
/** Smoke behind each: metres between puffs, size, growth, seconds, colour. Small ones stay small, so nineteen rockets do not hide the target. */
const SMOKE: Record<string, [number, number, number, number, string]> = { sam: [9, 0.8, 1, 1.8, '#a893ae'], rocket: [20, 0.4, 0.8, 0.5, '#c4aeca'], swarm: [12, 0.45, 0.7, 1, '#c4aeca'], cruise: [16, 0.4, 0.5, 0.6, '#a893ae'], long: [11, 1, 1.1, 2.1, '#d0bcd2'] };
const TRAIL: [number, number, number, number, string] = [9, 0.8, 1, 1.8, '#c4aeca'];
/** Plain vehicles for ground targets that no map has built out of blocks. `turn` faces what it is watching. */
function vehicle(t: Target): { base: BufferGeometry; turn: BufferGeometry | null; spin: boolean; at: number } {
  const box = (x: number, y: number, z: number, w: number, h: number, l: number, c: string): Part => [new BoxGeometry(w, h, l).translate(x, y, z), c];
  const wheels = [-2.6, 0.4, 2.6].flatMap((z) => [-1.35, 1.35].map((x): Part => [new CylinderGeometry(0.62, 0.62, 0.5, 10).rotateZ(Math.PI / 2).translate(x, 0.62, z), '#2b2540']));
  const lorry: Part[] = [box(0, 1.2, 0, 2.6, 0.5, 7.6, '#4a4a3c'), box(0, 2.3, -2.8, 2.6, 1.9, 1.9, '#77784f'), box(0, 2.7, -3.78, 2.2, 0.8, 0.08, '#8fc4d8'), ...wheels];
  if (isGun(t)) return { base: weld([...lorry, box(0, 1.7, 1.2, 2.4, 0.5, 4, '#77784f')]), turn: weld([box(0, 0.5, 0, 1.7, 1, 1.8, '#5f6142'), ...[-0.45, 0.45].map((x): Part => [tube(0.13, 3.8, -2.4).translate(x, 0.8, 0), '#2b2540'])]), spin: false, at: 1.95 };
  if (t.kind === 'sam') return { base: weld([...lorry, box(0, 1.7, 1.2, 2.4, 0.5, 4, '#77784f')]), turn: weld([box(0, 0.3, 0, 1.6, 0.6, 2, '#5f6142'), ...[-0.6, 0.6].map((x): Part => [tube(0.32, 4.6, 0).rotateX(0.6).translate(x, 1.5, 0), '#d8d2c8'])]), spin: false, at: 1.95 };
  if (t.kind === 'radar') return { base: weld([...lorry, box(0, 3, 1.4, 0.5, 2.6, 0.5, '#4a4a3c')]), turn: weld([box(0, 0.7, 0, 5, 1.8, 0.35, '#d8d2c8'), box(0, 0.7, -0.35, 4.4, 0.14, 0.4, '#e8452a')]), spin: true, at: 4.3 };
  if (t.kind === 'ship') return { base: weld([box(0, 0.6, 0, 4.4, 2.2, 15, '#6d7288'), box(0, 0.7, -8.4, 2.4, 1.9, 2.4, '#6d7288'), box(0, 2.8, 1.4, 3, 2.4, 4.6, '#d8d2c8'), box(0, 3.2, -1, 2.5, 0.8, 0.1, '#2b2540'), box(0, 5, 2, 0.25, 2.6, 0.25, '#2b2540')]), turn: null, spin: false, at: 0 };
  if (t.kind === 'bunker') return { base: weld([box(0, 1.6, 0, 14, 3.8, 11, '#9a93a0'), box(0, 4, 0, 11, 1.2, 8, '#847d8f'), box(0, 1.7, -5.52, 4, 2.6, 0.2, '#2b2540')]), turn: null, spin: false, at: 0 };
  return { base: weld([...lorry, box(0, 2.9, 1.1, 2.6, 2.9, 4.8, '#8a5a3c')]), turn: null, spin: false, at: 0 };
}

interface Flare { pos: Vector3; vel: Vector3; age: number; drop: number }
const CAP = 64, TRACERS = 400;
/** Everything combat draws. Reads the simulation, never changes it. */
export function createView(g: Game, missiles: Missiles, guns: Guns, laser: Laser) {
  const root = new Group(), skin = makeToon({ id: 45, vertexColors: true, rim: 0.5, doubleSide: true }), tan = makeToon({ color: '#ffd24a', glow: 1, shadow: false }), red = makeToon({ color: '#ff4030', glow: 1, shadow: false }), hot = makeToon({ color: '#ffb23e', glow: 1, shadow: false });
  const box = new BoxGeometry(1, 1, 1), cone = new ConeGeometry(1, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  const inst = (geo: BufferGeometry, mat: typeof skin, cap: number) => { const m = new InstancedMesh(geo, mat, cap); m.count = 0; m.frustumCulled = false; m.boundingSphere = new Sphere(new Vector3(), 1e9); m.instanceMatrix.setUsage(DynamicDrawUsage); root.add(m); return m; };
  const own = new Set<BufferGeometry>(), bodies = new Map<string, InstancedMesh>(), tracers = inst(box, tan, TRACERS), beams = inst(box, red, 8), flames = inst(cone, hot, 128);
  const smokeAt = new WeakMap<Missile, Vector3>(), flares: Flare[] = [], soot = new Map<string, number>(), models = new Map<string, { root: Group; turn: Mesh | null; spin: boolean; parts: BufferGeometry[] }>();
  g.world.scene.add(root);
  const m4 = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3(), a = new Vector3(), b = new Vector3(), Z = new Vector3(0, 0, -1), eye = new Vector3();
  let acc = 0, n = 0;
  const off = g.bus.on((e) => {
    if (e.t === 'flare') {
      const j = g.jets.get(e.by);
      if (!j) return;
      upOf(j.quat, a);
      for (let i = 0; i < 8; i++) { const k = hash2(i, ++n, 3) - 0.5; flares.push({ pos: j.pos.clone().addScaledVector(a, -1.5), vel: j.vel.clone().multiplyScalar(0.62).addScaledVector(a, -16 - 8 * hash2(i, n, 4)).add(b.set(a.y, -a.x, 0).multiplyScalar((i - 3.5) * 7 + k * 5)), age: -i * 0.05, drop: 0 }); }
    } else if (e.t === 'fire' && e.weapon === 'gun') g.fx.puff({ pos: p.fromArray(e.pos), vel: g.jets.get(e.by)?.vel, size: 0.35, grow: 4, life: 0.05, colour: '#fff3d0', lit: true });
  });
  const long = (mesh: InstancedMesh, i: number, from: Vector3, to: Vector3, wide: number) => { b.subVectors(to, from); const len = b.length(); mesh.setMatrixAt(i, m4.compose(a.addVectors(from, to).multiplyScalar(0.5), q.setFromUnitVectors(Z, b.divideScalar(len || 1)), s.set(wide, wide, len))); };
  const done = (mesh: InstancedMesh, count: number) => { mesh.count = count; mesh.instanceMatrix.needsUpdate = true; };
  const sites = (dt: number) => {
    for (const t of g.targets.values()) {
      if (t.structure || t.hull <= 0 || models.has(t.id) || combatRules(g).drawn?.(t)) continue;
      const v = vehicle(t), r = new Group(), turn = v.turn && new Mesh(v.turn, skin);
      r.add(new Mesh(v.base, skin)); if (turn) { turn.position.set(0, v.at, 1.2); r.add(turn); }
      root.add(r); models.set(t.id, { root: r, turn, spin: v.spin, parts: v.turn ? [v.base, v.turn] : [v.base] });
    }
    for (const [id, v] of models) {
      const t = g.targets.get(id);
      if (!t || t.hull <= 0) { root.remove(v.root); v.parts.forEach((x) => x.dispose()); models.delete(id); continue; }
      v.root.position.set(t.pos.x, g.world.height(t.pos.x, t.pos.z), t.pos.z);
      if (!v.turn) continue;
      if (v.spin) v.turn.rotation.y += dt * 2.4;
      else { let best = 4000; for (const j of g.jets.values()) { const d = j.pos.distanceTo(t.pos); if (j.team !== t.team && j.alive && d < best) { best = d; v.turn.rotation.y = Math.atan2(t.pos.x - j.pos.x, t.pos.z - j.pos.z); } } }
    }
  };
  return {
    tick() { acc -= TICK; },
    frame(dt: number) {
      acc = clamp(acc + dt, 0, TICK);
      // Pictures sit between the last two ticks, the same as the jets do.
      const k = clamp(acc / TICK, 0, 1);
      eye.copy(g.me.viewPos);
      const count = new Map<string, number>();
      let fl = 0;
      for (const m of missiles.list) {
        let mesh = bodies.get(m.weapon);
        if (!mesh) { const shape = shapeOf(m.weapon); if (shape.own) own.add(shape.geo); bodies.set(m.weapon, (mesh = inst(shape.geo, skin, CAP))); }
        const i = count.get(m.weapon) ?? 0;
        if (i >= CAP) continue;
        count.set(m.weapon, i + 1);
        p.lerpVectors(m.prev, m.pos, k); q.setFromUnitVectors(Z, m.dir);
        mesh.setMatrixAt(i, m4.compose(p, q, s.setScalar(1.25)));
        const from = smokeAt.get(m) ?? p.clone();
        smokeAt.set(m, from);
        if (kindOf(m.weapon).drop) continue;
        const small = m.weapon === 'rocket' || m.weapon === 'swarm', tail = small ? 1 : m.weapon === 'sam' ? 3.2 : weaponLength(m.weapon as WeaponId) * 0.62, w = small ? 0.16 : 0.28;
        if (fl < 128) flames.setMatrixAt(fl++, m4.compose(a.copy(p).addScaledVector(m.dir, -tail), q, s.set(w, w, (m.weapon === 'cruise' ? 1 : small ? 1.4 : 2.2) * (1 + hash2(++n, 1, 2) * 0.7))));
        // A string of round puffs, evenly spaced however fast it goes.
        const [gap, size, grow, life, colour] = SMOKE[m.weapon] ?? TRAIL;
        b.copy(m.dir).multiplyScalar(-3).add(p);
        for (let d = from.distanceTo(b), g0 = 0; d > gap && g0 < 12; d -= gap, g0++) { from.lerp(b, gap / d); if (from.distanceTo(eye) > 34) g.fx.puff({ pos: from, size, grow, life, colour, lit: true }); }
      }
      for (const [w, mesh] of bodies) done(mesh, count.get(w) ?? 0);
      done(flames, fl);
      let i = 0;
      for (const r of guns.rounds) {
        if (i >= TRACERS) break;
        p.lerpVectors(r.prev, r.pos, k); a.copy(r.vel).normalize();
        long(tracers, i++, p, s.copy(a).multiplyScalar(-Math.min(16, r.age * r.vel.length() + 1)).add(p).clone(), Math.max(0.12, p.distanceTo(eye) * 0.0024));
      }
      done(tracers, i);
      i = 0;
      const beam = (by: string, to: Vector3) => { const j = g.jets.get(by); if (j?.alive && i < 8) { p.copy(j.viewPos).y -= 1.4; long(beams, i++, p, to, 0.14); g.fx.puff({ pos: to, size: 1.6, life: 0.06, colour: '#ff4030', lit: true }); } };
      for (const [by, id] of laser.on) { const t = g.targets.get(id); if (t) beam(by, t.pos); }
      for (const [by, at] of laser.spots) beam(by, at);
      done(beams, i);
      for (let j = flares.length - 1; j >= 0; j--) {
        const f = flares[j];
        if ((f.age += dt) < 0) { f.pos.addScaledVector(f.vel, dt); continue; }
        if (f.age > 2.4) { flares.splice(j, 1); continue; }
        f.vel.multiplyScalar(Math.exp(-1.1 * dt)); f.vel.y -= 13 * dt; f.pos.addScaledVector(f.vel, dt);
        if ((f.drop -= dt) < 0) { f.drop = 0.045; g.fx.puff({ pos: f.pos, size: 1.7, grow: -1, life: 0.12, colour: '#fff3d0', lit: true }); g.fx.puff({ pos: f.pos, size: 0.9, grow: 1.6, life: 0.8, colour: '#e6d3d6' }); }
      }
      // A badly hurt jet smokes, and burns when it is nearly gone.
      for (const j of g.jets.values()) {
        if (!j.alive || j.hull > 45) continue;
        const t = (soot.get(j.id) ?? 0) - dt;
        soot.set(j.id, t > 0 ? t : 0.04);
        if (t > 0) continue;
        p.copy(j.viewPos).addScaledVector(j.vel, -0.03);
        g.fx.puff({ pos: p, vel: a.copy(j.vel).multiplyScalar(0.2), size: 1.1, grow: 3, life: 1, colour: '#5a4a66' });
        if (j.hull < 22) g.fx.puff({ pos: p, vel: a.copy(j.vel).multiplyScalar(0.6), size: 1, grow: 1, life: 0.2, colour: '#ff9a2e', lit: true });
      }
      sites(dt);
    },
    dispose() {
      off(); root.removeFromParent();
      for (const mesh of bodies.values()) mesh.dispose();
      for (const x of own) x.dispose();
      for (const v of models.values()) v.parts.forEach((x) => x.dispose());
      for (const mesh of [tracers, beams, flames]) mesh.dispose();
      for (const x of [box, cone, skin, tan, red, hot]) x.dispose();
    },
  };
}
