/** Everything a trial draws for itself: gates, start lights, ghosts, gusts, missiles and the avalanche. */
import { BufferAttribute, BufferGeometry, ConeGeometry, Group, IcosahedronGeometry, BoxGeometry, InstancedMesh, Matrix4, Mesh, Quaternion, Color, Vector3, type Material } from 'three';
import type { Game, JetId } from '@/contracts';
import { clamp } from '@/core/math';
import { hash2 } from '@/core/noise';
import { buildJet } from '@/jets';
import { makeToon } from '@/render/toon';
import type { Course, Gate } from './course';
import { ghostAt } from './ghost';
import { SLOT, type Run } from './run';

const NEXT = '#ffb23e', LATER = '#46dccb', CUT = '#c77dff', LAST = '#fff3d0', INK_ID = 45, UP = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
/** Eight-sided frame with a clear opening of `w` by `h` (half sizes), as in the design. */
function frame(w: number, h: number, bar: number): BufferGeometry {
  const p: number[] = [], deep = bar * 0.55, k = 1 / Math.cos(Math.PI / 8);
  const ring = (grow: number, z: number) => Array.from({ length: 8 }, (_, i): [number, number, number] => { const a = ((i + 0.5) / 8) * Math.PI * 2; return [Math.cos(a) * (w + grow) * k, Math.sin(a) * (h + grow) * k, z]; });
  const loops = [ring(0, deep), ring(bar, deep), ring(bar, -deep), ring(0, -deep)];
  for (let r = 0; r < 4; r++) for (let i = 0; i < 8; i++) { const a = loops[r], b = loops[(r + 1) % 4], j = (i + 1) % 8; p.push(...a[i], ...b[i], ...b[j], ...a[i], ...b[j], ...a[j]); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.computeVertexNormals();
  return g;
}

export class Scenery {
  readonly root = new Group();
  private gates: { mesh: Mesh; key: string }[] = [];
  private frames = new Map<string, BufferGeometry>();
  private mats: Record<string, Material> = {};
  private lamps: Mesh[] = []; private rig = new Group();
  private popped: { mesh: Mesh; age: number }[] = [];
  private streaks?: InstancedMesh; private snow?: InstancedMesh;
  private sams: Mesh[] = [];
  private clock = 0;
  constructor(private c: Course) {
    for (const [k, color] of Object.entries({ next: NEXT, later: LATER, cut: CUT, last: LAST, good: '#8df5bd', red: '#ff4a3d', dark: '#4a2433' })) this.mats[k] = makeToon({ color, glow: 1, id: INK_ID, shadow: false, doubleSide: true });
    for (let i = 0; i < 5; i++) { const m = new Mesh(new IcosahedronGeometry(1.35, 1), this.mats.dark); m.position.set((i - 2) * 4, 0, 0); this.rig.add(m); this.lamps.push(m); }
    const beam = new Mesh(new BoxGeometry(21, 4.4, 1), makeToon({ color: '#1c1730', id: INK_ID, shadow: false })); beam.position.z = -1.2; this.rig.add(beam);
    this.root.add(this.rig);
    if (c.gusts.length) { this.streaks = new InstancedMesh(new BoxGeometry(1, 0.35, 0.35), makeToon({ color: '#fff3d0', glow: 1, shadow: false }), 110); this.many(this.streaks); }
    if (c.level.rules.includes('chase')) { this.snow = new InstancedMesh(new IcosahedronGeometry(1, 1), makeToon({ flat: true, id: 46 }), 300); this.many(this.snow); for (let i = 0; i < 300; i++) this.snow.setColorAt(i, new Color(hash2(i, 1, 3) < 0.6 ? '#f3f3fa' : hash2(i, 2, 3) < 0.6 ? '#cfd8ee' : '#9fa9cf')); }
  }
  private many(m: InstancedMesh) { m.frustumCulled = false; m.count = 0; this.root.add(m); }
  private shape(g: Gate): [string, BufferGeometry] {
    const key = g.roll === undefined ? `${g.radius}` : 'slot';
    let f = this.frames.get(key);
    if (!f) this.frames.set(key, (f = g.roll === undefined ? frame(g.radius, g.radius, 1.4 + g.radius * 0.07) : frame(SLOT[1], SLOT[0], 2)));
    return [key, f];
  }
  private put(i: number, g: Gate, mat: Material) {
    const [key, geo] = this.shape(g);
    let s = this.gates[i];
    if (!s) { this.gates[i] = s = { mesh: new Mesh(geo, mat), key }; this.root.add(s.mesh); }
    if (s.key !== key) { s.mesh.geometry = geo; s.key = key; }
    s.mesh.material = mat; s.mesh.visible = true; this.stand(s.mesh, g);
  }
  private stand(o: Mesh, g: Gate) {
    o.position.copy(g.pos);
    o.quaternion.setFromRotationMatrix(m.lookAt(g.pos, v.copy(g.pos).add(g.dir), UP));
    if (g.roll !== undefined) o.quaternion.multiply(q.setFromAxisAngle(Z, -g.roll));
  }
  /** Lit lamps 0 to 5, or null to put them away. */
  lights(lit: number | null, at?: Vector3, dir?: Vector3) {
    this.rig.visible = lit !== null;
    if (lit === null || !at || !dir) return;
    this.rig.position.copy(at).addScaledVector(dir, 46); this.rig.position.y += 15;
    this.rig.quaternion.setFromRotationMatrix(m.lookAt(at, v.copy(at).add(dir), UP));
    this.lamps.forEach((l, i) => { l.material = i < lit ? this.mats.red : this.mats.dark; });
  }
  /** A gate flown cleanly swells and is gone. */
  pop(g: Gate, good: boolean) {
    const o = new Mesh(this.shape(g)[1], good ? this.mats.good : this.mats.red);
    this.stand(o, g); this.root.add(o); this.popped.push({ mesh: o, age: 0 });
  }
  update(dt: number, g: Game, run: Run) {
    this.clock += dt;
    let n = 0;
    const last = run.gates.length - 1;
    for (let i = run.next; i < Math.min(run.next + 4, last + 1); i++) {
      const gate = run.gates[i];
      this.put(n++, gate, i === run.next ? (i === last ? this.mats.last : this.mats.next) : this.mats.later);
      if (gate.alt) this.put(n++, gate.alt, this.mats.cut);
    }
    // In view from the fork, so there is time to choose.
    const fork = run.gates.findIndex((x) => x.alt);
    if (fork > run.next && run.next + 6 > fork) this.put(n++, run.gates[fork].alt!, this.mats.cut);
    for (; n < this.gates.length; n++) this.gates[n].mesh.visible = false;
    for (let i = this.popped.length - 1; i >= 0; i--) {
      const p = this.popped[i];
      p.age += dt; p.mesh.scale.setScalar(1 + p.age * 1.6);
      if (p.age > 0.35) { this.root.remove(p.mesh); this.popped.splice(i, 1); }
    }
    if (this.streaks) this.wind(run);
    if (this.snow) this.slide(g, run);
    while (this.sams.length < run.sams.length) { const o = new Mesh(new ConeGeometry(0.9, 6, 7).rotateX(-Math.PI / 2), makeToon({ color: '#fff3d0', id: 47 })); this.sams.push(o); this.root.add(o); }
    this.sams.forEach((o, i) => {
      const s = run.sams[i];
      o.visible = !!s;
      if (!s) return;
      o.position.copy(s.pos); o.quaternion.setFromRotationMatrix(m.lookAt(ZERO, s.vel, UP));
      if (dt) g.fx.puff({ pos: s.pos, size: 2.2, grow: 3, life: 1.6, colour: '#f3e6dc' });
    });
  }
  /** Dashes blown across the course, so a gust is seen before it is felt. */
  private wind(run: Run) {
    const w = this.c.gusts.find((x) => run.s < x.to && run.s > x.from - 900), mesh = this.streaks!;
    mesh.count = w ? 110 : 0;
    if (!w) return;
    for (let i = 0; i < 110; i++) {
      const s = w.from + hash2(i, 1, 9) * (w.to - w.from), d = this.c.line.dir(s, v), x = ((hash2(i, 2, 9) + (this.clock * (0.7 + 0.6 * hash2(i, 4, 9)) * Math.abs(w.side)) / 45) % 1 - 0.5) * 190 * Math.sign(w.side);
      this.c.line.at(s, p); p.x -= d.z * x; p.z += d.x * x; p.y += hash2(i, 3, 9) * 70 - 22;
      mesh.setMatrixAt(i, m.compose(p, q.setFromAxisAngle(UP, Math.atan2(-d.x, -d.z)), k.set(9 + 9 * hash2(i, 5, 9), 1, 1)));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  /** A tumbling front of snow as wide as the valley. */
  private slide(g: Game, run: Run) {
    const mesh = this.snow!, front = run.front, hover = this.c.level.legs[this.c.leg].hover ?? 40;
    mesh.count = 300;
    // Over a hollow the front hangs down to the ground like a curtain, so it never floats.
    const drop = Array.from({ length: 8 }, (_, n) => { this.c.line.at(Math.max(20, front - 6 - n * 30), p); return Math.max(0, p.y - hover - g.world.height(p.x, p.z)); });
    for (let i = 0; i < 300; i++) {
      // Each lump rolls forward, is run over and comes round again.
      const turn = (hash2(i, 5, 4) + this.clock * 0.55) % 1, s = Math.max(20, front - 6 - 210 * turn * turn), x = (hash2(i, Math.floor(hash2(i, 5, 4) + this.clock * 0.55), 6) - 0.5) * 2, size = 9 + 17 * hash2(i, 7, 4);
      const d = this.c.line.dir(s, v), wide = 150;
      this.c.line.at(s, p); p.x -= d.z * x * wide; p.z += d.x * x * wide;
      p.y += -hover + 60 * x * x + 46 * Math.sin(Math.min(1, turn * 2.4) * Math.PI * 0.5) * (1 - 0.35 * x * x) * (0.4 + 0.6 * hash2(i, 8, 4)) - drop[clamp(Math.floor((front - 6 - s) / 30), 0, 7)] * hash2(i, 9, 4);
      mesh.setMatrixAt(i, m.compose(p, q.setFromAxisAngle(k.set(-d.z, 0, d.x), -this.clock * 3 - i), k.set(size, size * 0.85, size)));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (run.s - front < 1500) for (let i = 0; i < 2; i++) { const x = (hash2(Math.floor(this.clock * 60), i, 11) - 0.5) * 260, d = this.c.line.dir(Math.max(20, front), v); this.c.line.at(Math.max(20, front), p); p.x -= d.z * x; p.z += d.x * x; p.y += 5 - hover + 30 * hash2(Math.floor(this.clock * 60), i, 12); g.fx.puff({ pos: p, vel: v.copy(d).multiplyScalar(60).setY(16), size: 20, grow: 16, life: 1.3, colour: '#eef0fa' }); }
  }
  dispose() { this.frames.forEach((f) => f.dispose()); Object.values(this.mats).forEach((x) => x.dispose()); this.streaks?.dispose(); this.snow?.dispose(); }
}

/** A see-through jet, thinned to every other dot. Far off it is solid, or it would be lost against the land. */
export class GhostJet {
  readonly root: Group = new Group();
  readonly pos = new Vector3(); private quat = new Quaternion(); private far = false; private meshes: Mesh[] = []; private mats: Material[];
  constructor(readonly data: number[], jet: JetId, readonly colour: string, readonly rate = 1) {
    const model = buildJet(jet, { pattern: 'plain', main: colour, second: colour, tips: colour }), look = { color: colour, glow: 0.45, shadow: false, doubleSide: true };
    this.mats = [makeToon({ ...look, surface: 'if (mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.) < 1.) discard;' }), makeToon({ ...look, glow: 0.8, id: INK_ID })];
    model.root.traverse((o) => { if (o instanceof Mesh) { o.material = this.mats[0]; this.meshes.push(o); } });
    model.setBurn(0); this.root.add(model.root);
  }
  /** `t` is seconds since the lights went out. */
  update(t: number, me: Vector3) {
    const on = ghostAt(this.data, t * this.rate, this.pos, this.quat);
    // Right on top of you it only hides the view.
    const away = this.pos.distanceTo(me), far = away > 170;
    this.root.visible = on && away > 9;
    if (far !== this.far) { this.far = far; for (const o of this.meshes) o.material = this.mats[far ? 1 : 0]; }
    // Drawn larger with distance, so it stays a jet and not a speck.
    this.root.scale.setScalar(clamp(away / 220, 1, 4));
    this.root.position.copy(this.pos); this.root.quaternion.copy(this.quat);
  }
}
const m = new Matrix4(), q = new Quaternion(), v = new Vector3(), p = new Vector3(), k = new Vector3(), ZERO = new Vector3();
