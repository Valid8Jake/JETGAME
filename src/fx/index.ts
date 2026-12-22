import { Camera, CircleGeometry, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, BoxGeometry, Quaternion, RingGeometry, Scene, Sphere, Vector3, Euler } from 'three';
import type { Fx, GameRenderer } from '@/contracts';
import { makeToon } from '@/render/toon';
const PUFFS = 900, BITS = 420;
interface Puff { pos: Vector3; vel: Vector3; size: number; grow: number; age: number; life: number; c: Color; lit: number }
interface Bit { pos: Vector3; vel: Vector3; size: number; rot: Euler; spin: number; age: number; life: number; c: Color }
/** Stippled round puffs, flat fireballs, one ring, tumbling chunks. Builder 9 adds the rest of the kill. */
export function createFx(scene: Scene, renderer: GameRenderer, shake: (n: number) => void): Fx {
  const extra = new InstancedBufferAttribute(new Float32Array(PUFFS * 2), 2).setUsage(DynamicDrawUsage);
  const disc = new CircleGeometry(1, 14);
  disc.setAttribute('extra', extra);
  // The disc turns to the camera; the shader gives it a ball's light and thins it with holes as it ages.
  const mat = makeToon({
    shadow: false,
    vertex: `vec3 rx = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), ry = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); float sz = length(instanceMatrix[0].xyz); wp = origin + (rx * position.x + ry * position.y) * sz; vEx = extra; nn = normalize(cross(rx, ry));`,
    surface: `vec2 q = lp.xy; float r2 = dot(q, q); vec3 rx = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), ry = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      n = normalize(rx * q.x + ry * q.y + cross(rx, ry) * sqrt(max(0., 1. - r2)));
      ivec2 bp = ivec2(gl_FragCoord.xy) & 3; int bm[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
      if ((float(bm[bp.y * 4 + bp.x]) + .5) / 16. > vEx.x * (1.35 - r2 * .8)) discard; glow = vEx.y;`,
  });
  mat.vertexShader = 'attribute vec2 extra; varying vec2 vEx;\n' + mat.vertexShader;
  mat.fragmentShader = 'varying vec2 vEx;\n' + mat.fragmentShader;
  const puffs = new InstancedMesh(disc, mat, PUFFS), bits = new InstancedMesh(new BoxGeometry(1, 0.7, 0.8), makeToon({ shadow: false }), BITS);
  for (const m of [puffs, bits]) { m.count = 0; m.frustumCulled = false; m.boundingSphere = new Sphere(new Vector3(), 1e9); scene.add(m); }
  const ringGeo = new RingGeometry(0.86, 1, 40), rings: { m: Mesh; age: number; life: number; size: number }[] = [];
  const ringMat = makeToon({ color: '#fff3d0', glow: 1, doubleSide: true, shadow: false });
  const P: Puff[] = [], B: Bit[] = [];
  const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), eye = new Vector3();
  let seed = 1;
  /** Looks only. Never feeds the simulation. */
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const ball = (k: number) => new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(2 * k);
  const fx: Fx = {
    puff(o) { if (P.length >= PUFFS) P.shift(); P.push({ pos: o.pos.clone(), vel: o.vel?.clone() ?? new Vector3(), size: o.size, grow: o.grow ?? 0, age: 0, life: o.life, c: new Color(o.colour), lit: o.lit ? 1 : 0 }); },
    explosion(pos, size) {
      renderer.flash(Math.min(0.5, (size * 9) / Math.max(20, pos.distanceTo(eye))));
      shake(Math.min(1.2, (size * 7) / Math.max(20, pos.distanceTo(eye))));
      for (let i = 0; i < 16; i++) fx.puff({ pos: ball(size * 0.35).add(pos), vel: ball(size * 1.1), size: size * (0.3 + 0.3 * rnd()), grow: size * 0.7, life: 0.25 + 0.35 * rnd(), colour: ['#fff3d0', '#ffd23e', '#ff9a2e', '#ff7a3d'][i % 4], lit: true });
      for (let i = 0; i < 12; i++) fx.puff({ pos: ball(size * 0.4).add(pos), vel: ball(size * 0.5).add(new Vector3(0, size * 0.35, 0)), size: size * (0.25 + 0.3 * rnd()), grow: size * 0.35, life: 1.2 + 1.6 * rnd(), colour: ['#5a4a66', '#7a647a', '#463a5c'][i % 3] });
      fx.chunks(pos, new Vector3(0, size, 0), '#3a3260', size * 0.09, 10);
      fx.ring(pos, size * 2.6, 0.45);
    },
    ring(pos, size, life) { const r = new Mesh(ringGeo, ringMat); r.position.copy(pos); r.rotation.x = -Math.PI / 2; scene.add(r); rings.push({ m: r, age: 0, life, size }); },
    chunks(pos, vel, colour, size, count) { for (let i = 0; i < count; i++) { if (B.length >= BITS) B.shift(); B.push({ pos: ball(size * 2).add(pos), vel: ball(9).add(vel).multiplyScalar(0.6 + 0.6 * rnd()), size: size * (0.5 + rnd()), rot: new Euler(rnd() * 6, rnd() * 6, 0), spin: (rnd() - 0.5) * 14, age: 0, life: 1.4 + rnd(), c: new Color(colour) }); } },
    shake, flash: (n) => renderer.flash(n),
    update(dt, cam: Camera) {
      eye.setFromMatrixPosition(cam.matrixWorld);
      for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; if ((p.age += dt) >= p.life) { P.splice(i, 1); continue; } p.pos.addScaledVector(p.vel, dt); p.vel.multiplyScalar(Math.exp(-2.2 * dt)); p.size += p.grow * dt * (1 - p.age / p.life); }
      puffs.count = P.length;
      P.forEach((p, i) => { puffs.setMatrixAt(i, m.compose(p.pos, q.identity(), s.setScalar(p.size))); puffs.setColorAt(i, p.c); extra.setXY(i, 1.3 * (1 - (p.age / p.life) ** 1.6), p.lit); });
      for (let i = B.length - 1; i >= 0; i--) { const b = B[i]; if ((b.age += dt) >= b.life) { B.splice(i, 1); continue; } b.vel.y -= 20 * dt; b.pos.addScaledVector(b.vel, dt); b.rot.x += b.spin * dt; b.rot.z += b.spin * 0.6 * dt; }
      bits.count = B.length;
      B.forEach((b, i) => { bits.setMatrixAt(i, m.compose(b.pos, q.setFromEuler(b.rot), s.setScalar(b.size * Math.min(1, (b.life - b.age) * 3)))); bits.setColorAt(i, b.c); });
      for (const k of [puffs, bits]) { k.instanceMatrix.needsUpdate = true; if (k.instanceColor) k.instanceColor.needsUpdate = true; }
      extra.needsUpdate = true;
      for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i]; r.age += dt; if (r.age > r.life) { scene.remove(r.m); rings.splice(i, 1); } else r.m.scale.setScalar(r.size * Math.sqrt(r.age / r.life)); }
    },
    dispose() { puffs.dispose(); bits.dispose(); disc.dispose(); ringGeo.dispose(); mat.dispose(); ringMat.dispose(); },
  };
  return fx;
}
