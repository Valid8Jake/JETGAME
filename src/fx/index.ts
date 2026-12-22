import { BoxGeometry, Camera, CircleGeometry, Color, DynamicDrawUsage, Euler, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, Scene, Sphere, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import type { Fx, GameRenderer } from '@/contracts';
import { makeToon } from '@/render/toon';
import { createFlashLimit } from './flash';
export { createDirector, type Director, type LastKill } from './kill';

const PUFFS = 1800, BITS = 700, MARKS = 24;
const STIPPLE = `ivec2 bp = ivec2(gl_FragCoord.xy) & 3; int bm[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); float hole = (float(bm[bp.y * 4 + bp.x]) + .5) / 16.;`;
const EYE = `vec3 rx = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), ry = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);`;

interface Puff { pos: Vector3; vel: Vector3; size: number; grow: number; age: number; life: number; c: Color; to: Color | null; lit: number; thick: number; drag: number; fall: number }
interface Bit { pos: Vector3; vel: Vector3; size: number; rot: Euler; spin: number; age: number; life: number; c: Color }
interface Mark { pos: Vector3; size: number; age: number; life: number; c: Color; shape: number }
export type PuffOptions = Parameters<Fx['puff']>[0] & {
  /** Colour it turns into as it ages. */ to?: string;
  /** 1 solid .. 0 all holes. */ thick?: number;
  /** Own light, 0..1. Smoke has half, so it stays lilac against a low sun. */ glow?: number;
  /** Slowing, per second. Default 2.2. */ drag?: number;
  /** Downward pull, m/s2. */ fall?: number;
  /** Seconds before it appears. */ wait?: number;
};
/** ring faces the viewer, star is a sun glint, foam lies flat on ground or water. */
export type MarkShape = 'ring' | 'star' | 'foam';
/** What the rest of src/fx uses on top of the shared Fx. */
export interface FxCore extends Fx {
  puff(o: PuffOptions): void;
  mark(shape: MarkShape, pos: Vector3, size: number, life: number, colour?: string): void;
  /** Run `f` after some seconds of world time. */
  later(seconds: number, f: () => void): void;
  /** Swallow other blasts near here while the kill moment draws its own. Returns the off switch. */
  hush(pos: Vector3, radius: number): () => void;
  /** `smoke` 0..1: less where earth or water leaps up instead. */
  explosion(pos: Vector3, size: number, smoke?: number): void;
  /** The fireball itself, at once and never merged. `quiet` leaves out flash and shake. */
  blast(pos: Vector3, size: number, vel?: Vector3, quiet?: boolean, smoke?: number): void;
  limit: ReturnType<typeof createFlashLimit>;
  eye: Vector3; scene: Scene;
  random(): number;
  onUpdate(f: (dt: number, cam: Camera) => void): void;
  onDispose(f: () => void): void;
}
const swapOut = <T>(a: T[], i: number) => { const l = a.pop()!; if (i < a.length) a[i] = l; };
function pool(scene: Scene, geo: BufferGeometry, mat: ReturnType<typeof makeToon>, n: number) {
  const m = new InstancedMesh(geo, mat, n);
  m.count = 0; m.frustumCulled = false; m.boundingSphere = new Sphere(new Vector3(), 1e9);
  m.instanceMatrix.setUsage(DynamicDrawUsage); m.setColorAt(0, new Color()); scene.add(m);
  return m;
}

/** Stippled round puffs, flat fireballs, rings, tumbling chunks. The kill, wrecks and breaking scenery are built from these. */
export function createFx(scene: Scene, renderer: GameRenderer, shake: (n: number) => void): FxCore {
  const limit = createFlashLimit(() => performance.now() / 1000);
  const withExtra = (g: BufferGeometry, n: number) => { const a = new InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(DynamicDrawUsage); g.setAttribute('extra', a); return a; };
  const varying = (m: ReturnType<typeof makeToon>) => { m.vertexShader = 'attribute vec2 extra; varying vec2 vEx;\n' + m.vertexShader; m.fragmentShader = 'varying vec2 vEx;\n' + m.fragmentShader; return m; };
  // The disc turns to the camera; the shader gives it a ball's light and thins it with holes as it ages.
  const disc = new CircleGeometry(1, 14), puffX = withExtra(disc, PUFFS);
  const puffMat = varying(makeToon({
    shadow: false,
    vertex: `${EYE} float sz = length(instanceMatrix[0].xyz); wp = origin + (rx * position.x + ry * position.y) * sz;
      // Smoke you fly into opens up instead of filling the screen.
      vEx = vec2(extra.x * smoothstep(sz * .5, sz * 3. + 6., distance(origin, cameraPosition)), extra.y); nn = normalize(cross(rx, ry));`,
    surface: `vec2 q = lp.xy; float r2 = dot(q, q); ${EYE}
      n = normalize(rx * q.x + ry * q.y + cross(rx, ry) * sqrt(max(0., 1. - r2))); ${STIPPLE}
      if (hole > vEx.x * (1.35 - r2 * .8)) discard; glow = vEx.y;`,
  }));
  // One quad, three drawings: ring, star, flat foam ring.
  const quad = new PlaneGeometry(2, 2), markX = withExtra(quad, MARKS);
  const markMat = varying(makeToon({
    shadow: false, glow: 1, doubleSide: true,
    vertex: `${EYE} float sz = length(instanceMatrix[0].xyz); vec3 up = extra.y > 1.5 ? vec3(0., 0., 1.) : ry; vec3 rt = extra.y > 1.5 ? vec3(1., 0., 0.) : rx; wp = origin + (rt * position.x + up * position.y) * sz; vEx = extra;`,
    surface: `float r = length(lp.xy), a = atan(lp.y, lp.x); ${STIPPLE}
      if (vEx.y < .5) { if (r > 1. || r < .945 - .03 * vEx.x || hole > vEx.x * 1.6) discard; }
      else if (vEx.y < 1.5) { float ray = pow(abs(cos(a * 2.)), 60.) + .55 * pow(abs(cos(a * 2. + .785)), 90.); if (r > max(.12, ray) || hole > vEx.x * 1.8 * (1.1 - r)) discard; }
      else if (r > 1. || r < .72 + .1 * vnoise(vec2(a * 5., 1.)) || hole > vEx.x * 1.2) discard;`,
  }));
  const box = new BoxGeometry(1, 0.7, 0.8), bitMat = makeToon({ shadow: false });
  const puffs = pool(scene, disc, puffMat, PUFFS), bits = pool(scene, box, bitMat, BITS), marks = pool(scene, quad, markMat, MARKS);

  const P: Puff[] = [], B: Bit[] = [], M: Mark[] = [], waiting: { t: number; f: () => void }[] = [];
  const asked: { pos: Vector3; size: number; smoke: number }[] = [], recent: { pos: Vector3; size: number; t: number }[] = [], hushed = new Set<{ pos: Vector3; r: number }>();
  const updates: ((dt: number, cam: Camera) => void)[] = [], ends: (() => void)[] = [];
  const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), eye = new Vector3(), col = new Color();
  let seed = 1 + Math.floor(performance.now()) % 99991, pNext = 0, bNext = 0, now = 0;
  /** Looks only. Never feeds the simulation. */
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const ball = (k: number) => new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(2 * k);
  const put = <T>(a: T[], max: number, v: T, i: number) => { if (a.length < max) a.push(v); else a[i % max] = v; };

  const fx: FxCore = {
    limit, eye, scene, random: rnd,
    puff(o) {
      if (o.wait) { const p = { ...o, pos: o.pos.clone(), vel: o.vel?.clone(), wait: 0 }; fx.later(o.wait, () => fx.puff(p)); return; }
      put(P, PUFFS, { pos: o.pos.clone(), vel: o.vel?.clone() ?? new Vector3(), size: o.size, grow: o.grow ?? 0, age: 0, life: o.life, c: new Color(o.colour), to: o.to ? new Color(o.to) : null, lit: o.lit ? 1 : (o.glow ?? 0.5), thick: o.thick ?? 1, drag: o.drag ?? 2.2, fall: o.fall ?? 0 }, pNext++);
    },
    explosion(pos, size, smoke = 1) { asked.push({ pos: pos.clone(), size, smoke }); },
    blast(pos, size, vel, quiet, smoke = 1) {
      const v0 = vel ?? new Vector3(), near = Math.max(20, pos.distanceTo(eye));
      if (!quiet) { fx.flash(Math.min(0.5, (size * 9) / near)); shake(Math.min(1.2, (size * 7) / near)); }
      const add = (n: number, spread: number, a: number, b: number, life: number, colour: string, to: string) => {
        for (let i = 0; i < n; i++) fx.puff({ pos: ball(size * spread).add(pos), vel: ball(size * 1.5).add(v0), size: size * (a + (b - a) * rnd()), grow: size * 0.75, life: life * (0.75 + 0.5 * rnd()), colour, to, lit: true });
      };
      // Three sizes: a pale heart, yellow round it, orange lumps last to go.
      add(4, 0.22, 0.34, 0.46, 0.42, '#fff3d0', '#ffd98a');
      add(6, 0.42, 0.24, 0.36, 0.55, '#f4c865', '#ff9a2e');
      add(7, 0.52, 0.18, 0.32, 0.72, '#ff9a2e', '#d8543a');
      // Sparks thrown clear.
      for (let i = 0; i < 14; i++) fx.puff({ pos: ball(size * 0.2).add(pos), vel: ball(size * 5.5).add(v0), size: size * (0.02 + 0.025 * rnd()), life: 0.5 + 0.6 * rnd(), colour: '#ffe9a8', to: '#ff7a3d', lit: true, drag: 1.4, fall: 14 });
      for (let i = 0; i < 15 * smoke; i++) fx.puff({ wait: 0.08 + 0.3 * rnd(), pos: ball(size * 0.6).add(pos).addScaledVector(v0, 0.15).add(s.set(0, size * 0.25, 0)), vel: ball(size * 0.5).addScaledVector(v0, 0.5).add(s.set(0, size * 0.32, 0)), size: size * (0.28 + 0.3 * rnd()), grow: size * 0.32, life: 1.5 + 2 * rnd(), colour: ['#8a74a0', '#a48fb8', '#6f5c88'][i % 3], to: '#b7a0c4', thick: 0.55, drag: 1.3 });
      fx.mark('ring', pos, size * 2.5, 0.5);
    },
    mark(shape, pos, size, life, colour = '#fff3d0') { if (M.length >= MARKS - 1) M.shift(); M.push({ pos: pos.clone(), size, age: 0, life, c: new Color(colour), shape: shape === 'ring' ? 0 : shape === 'star' ? 1 : 2 }); },
    ring(pos, size, life) { fx.mark('ring', pos, size, life); },
    chunks(pos, vel, colour, size, count) {
      for (let i = 0; i < count; i++) put(B, BITS, { pos: ball(size * 2).add(pos), vel: ball(9).add(vel).multiplyScalar(0.6 + 0.6 * rnd()), size: size * (0.5 + rnd()), rot: new Euler(rnd() * 6, rnd() * 6, 0), spin: (rnd() - 0.5) * 14, age: 0, life: 1.4 + rnd(), c: new Color(colour) }, bNext++);
    },
    shake,
    flash(n) { if (n > 0.04 && limit.ask(1)) renderer.flash(n); },
    later(t, f) { waiting.push({ t, f }); },
    hush(pos, r) { const h = { pos: pos.clone(), r }; hushed.add(h); return () => void hushed.delete(h); },
    onUpdate(f) { updates.push(f); }, onDispose(f) { ends.push(f); },
    update(dt, cam) {
      eye.setFromMatrixPosition(cam.matrixWorld); now += dt;
      for (const f of updates) f(dt, cam);
      for (let i = waiting.length - 1; i >= 0; i--) if ((waiting[i].t -= dt) <= 0) { const w = waiting[i]; swapOut(waiting, i); w.f(); }
      // Weapons, crashes and craters may all ask for the same blast: the biggest one wins.
      while (recent.length && now - recent[0].t > 0.2) recent.shift();
      asked.sort((a, b) => b.size - a.size);
      for (const a of asked) {
        if ([...hushed].some((h) => h.pos.distanceTo(a.pos) < h.r) || recent.some((r) => r.pos.distanceTo(a.pos) < Math.max(r.size, a.size) * 1.3 && r.size > a.size * 0.7)) continue;
        recent.push({ ...a, t: now });
        fx.blast(a.pos, a.size, undefined, false, Math.min(...asked.filter((o) => o.pos.distanceTo(a.pos) < a.size * 1.3).map((o) => o.smoke)));
      }
      asked.length = 0;

      for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; if ((p.age += dt) >= p.life) { swapOut(P, i); continue; } p.pos.addScaledVector(p.vel, dt); p.vel.multiplyScalar(Math.exp(-p.drag * dt)); p.vel.y -= p.fall * dt; p.size += p.grow * dt * (1 - p.age / p.life); }
      puffs.count = P.length;
      P.forEach((p, i) => { const k = p.age / p.life; puffs.setMatrixAt(i, m.compose(p.pos, q.identity(), s.setScalar(p.size))); puffs.setColorAt(i, p.to ? col.lerpColors(p.c, p.to, Math.floor(k * 4) / 3) : p.c); puffX.setXY(i, 1.3 * p.thick * (1 - k ** 1.6), p.lit); });
      for (let i = B.length - 1; i >= 0; i--) { const b = B[i]; if ((b.age += dt) >= b.life) { swapOut(B, i); continue; } b.vel.y -= 20 * dt; b.pos.addScaledVector(b.vel, dt); b.rot.x += b.spin * dt; b.rot.z += b.spin * 0.6 * dt; }
      bits.count = B.length;
      B.forEach((b, i) => { bits.setMatrixAt(i, m.compose(b.pos, q.setFromEuler(b.rot), s.setScalar(b.size * Math.min(1, (b.life - b.age) * 3)))); bits.setColorAt(i, b.c); });
      for (let i = M.length - 1; i >= 0; i--) if ((M[i].age += dt) > M[i].life) M.splice(i, 1);
      // Slot 0 is an invisible speck, so the first ring never waits for its shader.
      marks.count = M.length + 1; marks.setMatrixAt(0, m.compose(eye, q.identity(), s.setScalar(1e-6))); markX.setXY(0, 0, 0);
      M.forEach((k, j) => { const i = j + 1, a = k.age / k.life; marks.setMatrixAt(i, m.compose(k.pos, q.identity(), s.setScalar(k.size * (k.shape === 1 ? 0.7 + 0.3 * a : 0.12 + 0.88 * (1 - (1 - a) ** 2.2))))); marks.setColorAt(i, k.c); markX.setXY(i, k.shape === 1 ? 1 - Math.abs(a * 2 - 0.7) : 1.05 - a ** 2, k.shape); });
      for (const k of [puffs, bits, marks]) { k.instanceMatrix.needsUpdate = true; if (k.instanceColor) k.instanceColor.needsUpdate = true; }
      puffX.needsUpdate = markX.needsUpdate = true;
    },
    dispose() { for (const f of ends) f(); for (const k of [puffs, bits, marks]) k.dispose(); for (const k of [disc, quad, box, puffMat, markMat, bitMat]) k.dispose(); },
  };
  return fx;
}
