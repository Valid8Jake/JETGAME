import { BoxGeometry, Color, Euler, Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { Boom, Broken, Hit, SolidBox, StructureDef, StructurePlacement } from '@/contracts';
import { hash2 } from '@/core/noise';
import { makeToon } from '@/render/toon';

const links = new WeakMap<StructureDef, number[][]>();
/** Which blocks touch which. Worked out once per design. */
function linksOf(d: StructureDef): number[][] {
  let l = links.get(d);
  if (l) return l;
  const gap = 0.15, b = d.blocks;
  l = b.map(() => []);
  for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++)
    if ([0, 1, 2].every((k) => Math.abs(b[i].pos[k] - b[j].pos[k]) <= (b[i].size[k] + b[j].size[k]) / 2 + gap)) { l[i].push(j); l[j].push(i); }
  links.set(d, l);
  return l;
}
interface Built { p: StructurePlacement; whole: Uint8Array; left: number; cos: number; sin: number; r: number; cy: number; meshes: [InstancedMesh, InstancedMesh]; at: { mesh: 0 | 1; i: number }[]; anchors: { x: number; z: number; y: number }[] }
interface Falling { pos: Vector3; vel: Vector3; rot: Euler; spin: Vector3; size: [number, number, number]; color: Color; life: number }

export function createStructures(list: StructurePlacement[], ground: (x: number, z: number) => number, surface?: string) {
  const root = new Group(), box = new BoxGeometry(1, 1, 1), solid = makeToon({ id: 40, surface }), lit = makeToon({ id: 40, glow: 1 }), debrisMat = makeToon({ id: 41 });
  const m = new Matrix4(), q = new Quaternion(), v = new Vector3(), s = new Vector3(), UP = new Vector3(0, 1, 0), c = new Color(), ZERO = new Matrix4().makeScale(0, 0, 0);
  const all: Built[] = [], byId = new Map<string, Built>();
  const world = (b: Built, x: number, y: number, z: number, out: Vector3) => out.set(b.p.x + x * b.cos + z * b.sin, b.p.y + y, b.p.z - x * b.sin + z * b.cos);
  for (const p of list) {
    if (byId.has(p.id)) throw new Error(`two structures are called "${p.id}"`);
    const n = p.def.blocks.length, glow = p.def.blocks.filter((k) => k.glow).length;
    const meshes: [InstancedMesh, InstancedMesh] = [new InstancedMesh(box, solid, Math.max(1, n - glow)), new InstancedMesh(box, lit, Math.max(1, glow))];
    meshes[0].count = n - glow; meshes[1].count = glow;
    const b: Built = { p, whole: new Uint8Array(n).fill(1), left: n, cos: Math.cos(p.yaw), sin: Math.sin(p.yaw), r: 0, cy: 0, meshes, at: [], anchors: [] };
    q.setFromAxisAngle(UP, p.yaw);
    let i0 = 0, i1 = 0, lo = 1e9, hi = -1e9;
    for (const k of p.def.blocks) { lo = Math.min(lo, k.pos[1] - k.size[1] / 2); hi = Math.max(hi, k.pos[1] + k.size[1] / 2); }
    b.cy = (lo + hi) / 2;
    p.def.blocks.forEach((k) => {
      const mesh = k.glow ? 1 : 0, i = k.glow ? i1++ : i0++;
      b.at.push({ mesh, i });
      world(b, ...k.pos, v);
      meshes[mesh].setMatrixAt(i, m.compose(v, q, s.set(...k.size)));
      meshes[mesh].setColorAt(i, c.set(k.color));
      b.anchors.push({ x: v.x, z: v.z, y: v.y - k.size[1] / 2 });
      b.r = Math.max(b.r, Math.hypot(k.pos[0], k.pos[1] - b.cy, k.pos[2]) + Math.hypot(...k.size) / 2);
    });
    for (const me of meshes) if (me.count) { me.computeBoundingSphere(); root.add(me); }
    all.push(b); byId.set(p.id, b);
  }
  const debris = new InstancedMesh(box, debrisMat, 160), falling: Falling[] = [];
  debris.count = 0; debris.frustumCulled = false; root.add(debris);

  const solidBox: SolidBox = { x: 0, y: 0, z: 0, hx: 0, hy: 0, hz: 0, cos: 1, sin: 0, strength: 0, structure: '', index: 0 };

  return {
    root,
    standing(id: string) { const b = byId.get(id); return b ? b.left / b.whole.length : 0; },
    sweep(a: Vector3, e: Vector3, radius: number, best: number): Hit | null {
      const dx = e.x - a.x, dy = e.y - a.y, dz = e.z - a.z, len = Math.hypot(dx, dy, dz) || 1e-6;
      let hit: Hit | null = null;
      for (const b of all) {
        if (!b.left) continue;
        const cx = b.p.x - a.x, cy = b.p.y + b.cy - a.y, cz = b.p.z - a.z, u = Math.max(0, Math.min(1, (cx * dx + cy * dy + cz * dz) / (len * len)));
        if (Math.hypot(cx - dx * u, cy - dy * u, cz - dz * u) > b.r + radius) continue;
        // Into the structure's own axes, then a slab test against each block grown by the radius.
        const ax = -cx * b.cos + cz * b.sin, ay = a.y - b.p.y, az = -cx * b.sin - cz * b.cos;
        const lx = dx * b.cos - dz * b.sin, lz = dx * b.sin + dz * b.cos;
        b.p.def.blocks.forEach((k, i) => {
          if (!b.whole[i]) return;
          let t0 = 0, t1 = 1, axis = -1;
          const o = [ax, ay, az], d = [lx, dy, lz];
          for (let n = 0; n < 3; n++) {
            const h = k.size[n] / 2 + radius * 0.7, p = k.pos[n] - o[n];
            if (Math.abs(d[n]) < 1e-9) { if (Math.abs(p) > h) return; continue; }
            let x = (p - h) / d[n], y = (p + h) / d[n];
            if (x > y) [x, y] = [y, x];
            if (x > t0) { t0 = x; axis = n; }
            t1 = Math.min(t1, y);
            if (t0 > t1) return;
          }
          if (t0 * len >= best) return;
          best = t0 * len;
          const n = new Vector3();
          if (axis < 0) n.set(-dx, -dy, -dz).normalize();
          else { const sgn = -Math.sign(d[axis]); if (axis === 1) n.set(0, sgn, 0); else if (axis === 0) n.set(sgn * b.cos, 0, -sgn * b.sin); else n.set(sgn * b.sin, 0, sgn * b.cos); }
          hit = { pos: new Vector3(a.x + dx * t0, a.y + dy * t0, a.z + dz * t0), normal: n, what: 'block', dist: best, structure: b.p.id };
        });
      }
      return hit;
    },
    /** Whole blocks touching a ball. */
    near(x: number, y: number, z: number, radius: number, each: (b: SolidBox) => void) {
      for (const b of all) {
        const wx = x - b.p.x, wy = y - b.p.y, wz = z - b.p.z, reach = b.r + radius;
        if (!b.left || wx * wx + (wy - b.cy) ** 2 + wz * wz > reach * reach) continue;
        const lx = wx * b.cos - wz * b.sin, lz = wx * b.sin + wz * b.cos, list = b.p.def.blocks;
        for (let i = 0; i < list.length; i++) {
          if (!b.whole[i]) continue;
          const k = list[i], [px, py, pz] = k.pos, [sx, sy, sz] = k.size;
          const dx = Math.max(0, Math.abs(lx - px) - sx / 2), dy = Math.max(0, Math.abs(wy - py) - sy / 2), dz = Math.max(0, Math.abs(lz - pz) - sz / 2);
          if (dx * dx + dy * dy + dz * dz > radius * radius) continue;
          const o = solidBox;
          o.x = b.p.x + px * b.cos + pz * b.sin; o.y = b.p.y + py; o.z = b.p.z - px * b.sin + pz * b.cos;
          o.hx = sx / 2; o.hy = sy / 2; o.hz = sz / 2; o.cos = b.cos; o.sin = b.sin; o.strength = k.strength; o.structure = b.p.id; o.index = i;
          each(o);
        }
      }
    },
    apply(boom: Boom, out: Broken['blocks']) {
      for (const b of all) {
        if (!b.left || Math.hypot(boom.x - b.p.x, boom.y - b.p.y - b.cy, boom.z - b.p.z) > b.r + boom.radius + 4) continue;
        const wx = boom.x - b.p.x, wz = boom.z - b.p.z, x = wx * b.cos - wz * b.sin, y = boom.y - b.p.y, z = wx * b.sin + wz * b.cos;
        const blocks = b.p.def.blocks, gone: { i: number; fell: boolean }[] = [];
        blocks.forEach((k, i) => {
          if (!b.whole[i] || k.strength > boom.power) return;
          const px = Math.max(0, Math.abs(x - k.pos[0]) - k.size[0] / 2), py = Math.max(0, Math.abs(y - k.pos[1]) - k.size[1] / 2), pz = Math.max(0, Math.abs(z - k.pos[2]) - k.size[2] / 2);
          if (Math.hypot(px, py, pz) < boom.radius) { b.whole[i] = 0; gone.push({ i, fell: false }); }
        });
        // Whatever no longer reaches the ground through whole blocks comes down.
        const near = linksOf(b.p.def), held = new Uint8Array(blocks.length), stack: number[] = [];
        blocks.forEach((k, i) => { if (b.whole[i] && k.anchor && ground(b.anchors[i].x, b.anchors[i].z) > b.anchors[i].y - 2.5) { held[i] = 1; stack.push(i); } });
        while (stack.length) for (const j of near[stack.pop()!]) if (b.whole[j] && !held[j]) { held[j] = 1; stack.push(j); }
        blocks.forEach((_, i) => { if (b.whole[i] && !held[i]) { b.whole[i] = 0; gone.push({ i, fell: true }); } });
        for (const { i, fell } of gone) {
          b.left--;
          const at = b.at[i], k = blocks[i], pos = world(b, ...k.pos, new Vector3());
          b.meshes[at.mesh].setMatrixAt(at.i, ZERO); b.meshes[at.mesh].instanceMatrix.needsUpdate = true;
          out.push({ structure: b.p.id, index: i, pos, size: k.size, color: k.color, fell });
          if (fell && falling.length < 160) {
            const r = (n: number) => hash2(boom.seq, i, n) - 0.5;
            falling.push({ pos: pos.clone(), vel: new Vector3(r(1) * 5, 0, r(2) * 5), rot: new Euler(0, b.p.yaw, 0, 'YXZ'), spin: new Vector3(r(3) * 1.6, r(4) * 0.8, r(5) * 1.6), size: k.size, color: new Color(k.color), life: 7 });
          }
        }
      }
    },
    /** Put every block back. */
    mend() {
      falling.length = 0;
      for (const b of all) {
        if (b.left === b.whole.length) continue;
        q.setFromAxisAngle(UP, b.p.yaw);
        b.p.def.blocks.forEach((k, i) => { if (b.whole[i]) return; b.whole[i] = 1; b.meshes[b.at[i].mesh].setMatrixAt(b.at[i].i, m.compose(world(b, ...k.pos, v), q, s.set(...k.size))); });
        b.left = b.whole.length;
        for (const me of b.meshes) me.instanceMatrix.needsUpdate = true;
      }
    },
    /** Falling pieces are only for show: nothing in the simulation reads them. */
    update(dt: number, eye: Vector3, thud: (p: Vector3, size: number, colour: string) => void) {
      // Small things stop being drawn once they are under about a pixel.
      for (const b of all) { const seen = Math.hypot(b.p.x - eye.x, b.p.z - eye.z) < b.r * 240; for (const me of b.meshes) me.visible = seen && b.left > 0; }
      for (let i = falling.length - 1; i >= 0; i--) {
        const f = falling[i];
        f.vel.y -= 14 * dt; f.pos.addScaledVector(f.vel, dt); f.life -= dt;
        f.rot.x += f.spin.x * dt; f.rot.y += f.spin.y * dt; f.rot.z += f.spin.z * dt;
        if (f.life < 0 || f.pos.y < ground(f.pos.x, f.pos.z)) { thud(f.pos, Math.max(...f.size), `#${f.color.getHexString()}`); falling.splice(i, 1); }
      }
      debris.count = falling.length;
      falling.forEach((f, i) => { debris.setMatrixAt(i, m.compose(f.pos, q.setFromEuler(f.rot), s.set(...f.size))); debris.setColorAt(i, f.color); });
      if (falling.length) { debris.instanceMatrix.needsUpdate = true; if (debris.instanceColor) debris.instanceColor.needsUpdate = true; }
    },
    dispose() { for (const b of all) b.meshes.forEach((x) => x.dispose()); debris.dispose(); box.dispose(); solid.dispose(); lit.dispose(); debrisMat.dispose(); },
  };
}
