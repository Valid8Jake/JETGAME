import { Camera, Color, Group, InstancedMesh, Matrix4, Quaternion, Sphere, Vector3, BufferGeometry, ShaderMaterial } from 'three';
import type { MapData, Hit } from '@/contracts';
import { hash2 } from '@/core/noise';
import { makeToon } from '@/render/toon';

export interface Tree { x: number; y: number; z: number; h: number; r: number; kind: number; color: number; turn: number }
const PATCH = 224, NEAR = 400, FAR = 2300;

/** One possible tree per grid slot, worked out from the slot's own numbers, so every machine agrees. */
export function createTrees(map: MapData, ground: (x: number, z: number) => number, seed: number) {
  const cell = map.treeCell, cache = new Map<number, Tree | null>(), felled = new Set<number>();
  const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);
  const slot = (i: number, j: number): Tree | null => {
    const k = key(i, j);
    if (felled.has(k)) return null;
    let t = cache.get(k);
    if (t !== undefined) return t;
    t = null;
    const x = (i + 0.15 + 0.7 * hash2(i, j, seed + 1)) * cell, z = (j + 0.15 + 0.7 * hash2(i, j, seed + 2)) * cell, y = map.base(x, z);
    if (map.water === null || y > map.water + 1.2) {
      const e = 3, slope = 1 - 1 / Math.hypot((map.base(x + e, z) - y) / e, (map.base(x, z + e) - y) / e, 1);
      const p = map.treeAt(x, z, y, slope);
      if (hash2(i, j, seed + 3) < p.chance) {
        const kind = map.trees[p.kind], h = kind.height[0] + (kind.height[1] - kind.height[0]) * hash2(i, j, seed + 4);
        t = { x, y, z, h, r: h * kind.crown, kind: p.kind, color: Math.floor(hash2(i, j, seed + 5) * kind.colors.length), turn: hash2(i, j, seed + 6) * 6.283 };
      }
    }
    if (cache.size > 160000) cache.clear();
    cache.set(k, t);
    return t;
  };

  const root = new Group();
  // Trees grow out of the ground at the edge of sight instead of popping.
  const vertex = `float far_ = distance(origin, cameraPosition); float grow = 1. - smoothstep(${(FAR * 0.8).toFixed(1)}, ${FAR.toFixed(1)}, far_); wp = origin + (wp - origin) * grow; wp.x += sin(uTime * 1.3 + origin.x * .05 + origin.z * .07) * .02 * max(0., wp.y - origin.y);`;
  const mats: ShaderMaterial[] = map.trees.map(() => makeToon({ vertexColors: true, vertex }));
  const geos: [BufferGeometry, BufferGeometry][] = map.trees.map((t) => { const g = t.geometry(); return [g, (g.userData.far as BufferGeometry | undefined) ?? g]; });
  const colours = map.trees.map((t) => t.colors.map((c) => new Color(c)));
  interface Patch { i: number; j: number; meshes: InstancedMesh[]; near: boolean; stamp: number; dirty: boolean }
  const patches = new Map<string, Patch>();
  const m = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3(), UP = new Vector3(0, 1, 0);
  const slotsIn = (x0: number, z0: number, x1: number, z1: number, f: (t: Tree, i: number, j: number) => boolean | void) => {
    for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) { const t = slot(i, j); if (t && f(t, i, j)) return; }
  };
  const drop = (pt: Patch) => { for (const me of pt.meshes) { root.remove(me); me.dispose(); } pt.meshes = []; };
  const fill = (pt: Patch) => {
    drop(pt);
    const x = pt.i * PATCH, z = pt.j * PATCH, byKind = map.trees.map(() => [] as Tree[]);
    slotsIn(x, z, x + PATCH - 0.001, z + PATCH - 0.001, (t) => { if (t.x >= x && t.x < x + PATCH && t.z >= z && t.z < z + PATCH) byKind[t.kind].push(t); });
    byKind.forEach((list, kind) => {
      if (!list.length) return;
      const me = new InstancedMesh(geos[kind][pt.near ? 0 : 1], mats[kind], list.length);
      let lo = 1e9, hi = -1e9;
      list.forEach((t, n) => {
        me.setMatrixAt(n, m.compose(p.set(t.x, t.y - 0.3, t.z), q.setFromAxisAngle(UP, t.turn), s.set(t.h, t.h, t.h)));
        me.setColorAt(n, colours[kind][t.color]);
        lo = Math.min(lo, t.y); hi = Math.max(hi, t.y + t.h);
      });
      me.boundingSphere = new Sphere(new Vector3(x + PATCH / 2, (lo + hi) / 2, z + PATCH / 2), Math.hypot(PATCH * 0.75, (hi - lo) / 2 + 10));
      // Far woods cast no shadows: it halves the drawing and nobody can see it.
      if (!pt.near) me.userData.marked = true;
      me.matrixAutoUpdate = false;
      root.add(me); pt.meshes.push(me);
    });
    pt.dirty = false;
  };
  const eye = new Vector3();
  let frame = 0;
  return {
    root,
    slotsIn,
    /** Fell every tree the test picks. Returns them. */
    fell(x: number, z: number, r: number, test: (t: Tree) => boolean): Tree[] {
      const out: Tree[] = [], hit: number[] = [];
      slotsIn(x - r - cell, z - r - cell, x + r + cell, z + r + cell, (t, i, j) => { if (test(t)) { out.push(t); hit.push(key(i, j)); } });
      for (const k of hit) felled.add(k);
      for (const t of out) { const pt = patches.get(`${Math.floor(t.x / PATCH)},${Math.floor(t.z / PATCH)}`); if (pt) pt.dirty = true; }
      return out;
    },
    regrow() {
      for (const k of felled) { const i = Math.floor(k / 65536) - 32768, j = (k % 65536) - 32768, t = cache.get(k); const pt = patches.get(`${Math.floor((t ? t.x : (i + 0.5) * cell) / PATCH)},${Math.floor((t ? t.z : (j + 0.5) * cell) / PATCH)}`); if (pt) pt.dirty = true; }
      felled.clear();
    },
    /** First crown or trunk a moving ball touches. */
    sweep(a: Vector3, b: Vector3, radius: number, best: number): Hit | null {
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz) || 1e-6;
      let hit: Hit | null = null;
      const g = ground((a.x + b.x) / 2, (a.z + b.z) / 2);
      if (Math.min(a.y, b.y) - g > 60) return null;
      slotsIn(Math.min(a.x, b.x) - 8, Math.min(a.z, b.z) - 8, Math.max(a.x, b.x) + 8, Math.max(a.z, b.z) + 8, (t) => {
        // Crown as a ball a little smaller than it looks, so near misses stay near misses.
        const cy = t.y + t.h * 0.62, r = t.r * 0.8 + radius * 0.6;
        const u = Math.max(0, Math.min(1, ((t.x - a.x) * dx + (cy - a.y) * dy + (t.z - a.z) * dz) / (len * len)));
        const px = a.x + dx * u - t.x, py = (a.y + dy * u - cy) / 1.25, pz = a.z + dz * u - t.z;
        if (px * px + py * py + pz * pz < r * r && u * len < best) {
          best = u * len;
          hit = { pos: new Vector3(a.x + dx * u, a.y + dy * u, a.z + dz * u), normal: new Vector3(px, py, pz).normalize(), what: 'tree', dist: best };
        }
      });
      return hit;
    },
    update(cam: Camera, ms: number) {
      frame++;
      eye.setFromMatrixPosition(cam.matrixWorld);
      const r = Math.ceil(FAR / PATCH), ci = Math.floor(eye.x / PATCH), cj = Math.floor(eye.z / PATCH), todo: { pt: Patch; d: number }[] = [];
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        const d = Math.hypot((ci + i + 0.5) * PATCH - eye.x, (cj + j + 0.5) * PATCH - eye.z);
        if (d > FAR) continue;
        const k = `${ci + i},${cj + j}`;
        let pt = patches.get(k);
        if (!pt) patches.set(k, (pt = { i: ci + i, j: cj + j, meshes: [], near: false, stamp: 0, dirty: true }));
        const near = d < NEAR + (pt.near ? 60 : -60);
        if (near !== pt.near) { pt.near = near; pt.dirty = true; }
        pt.stamp = frame;
        if (pt.dirty) todo.push({ pt, d });
      }
      todo.sort((a, b) => a.d - b.d);
      const t = performance.now();
      let n = 0;
      for (const o of todo) { fill(o.pt); n++; if (performance.now() - t > ms) break; }
      if (frame % 60 === 0) for (const [k, pt] of patches) if (frame - pt.stamp > 120) { drop(pt); patches.delete(k); }
      return todo.length - n;
    },
    dispose() { patches.forEach(drop); mats.forEach((x) => x.dispose()); geos.flat().forEach((g) => g.dispose()); },
  };
}
