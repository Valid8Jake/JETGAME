import { BufferAttribute, BufferGeometry, Mesh, Object3D, Scene, Vector3 } from 'three';
import { makeToon } from '@/render/toon';
const N = 48, GAP = 0.03;
/** Two thin white lines off the wingtips. `strength` 0 lets them run out. */
export function createTrails(scene: Scene, tips: Vector3[], body: Object3D) {
  const mat = makeToon({ color: '#ffffff', glow: 0.9, doubleSide: true, shadow: false });
  const lines = tips.map((tip) => {
    const g = new BufferGeometry(), pos = new Float32Array(N * 6), idx: number[] = [];
    for (let i = 0; i + 1 < N; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(N * 6).fill(0.577), 3)); g.setIndex(idx);
    const m = new Mesh(g, mat); m.frustumCulled = false; scene.add(m);
    return { tip, m, pos, pts: Array.from({ length: N }, () => new Vector3()), w: new Float32Array(N) };
  });
  let t = 0, started = false;
  const p = new Vector3(), d = new Vector3(), side = new Vector3(), e = new Vector3();
  return {
    cut() { started = false; },
    update(dt: number, eye: Vector3, strength: number) {
      t += dt;
      const push = t > GAP; if (push) t = 0;
      body.updateMatrixWorld();
      for (const l of lines) {
        p.copy(l.tip).applyMatrix4(body.matrixWorld);
        if (!started) { l.pts.forEach((q) => q.copy(p)); l.w.fill(0); }
        if (push) { const last = l.pts.pop()!; l.pts.unshift(last.copy(p)); l.w.copyWithin(1, 0, N - 1); l.w[0] = strength; }
        l.pts[0].copy(p); l.w[0] = strength;
        for (let i = 0; i < N; i++) {
          d.subVectors(l.pts[Math.max(0, i - 1)], l.pts[Math.min(N - 1, i + 1)]); e.subVectors(eye, l.pts[i]);
          // About a pixel and a half wide at any distance.
          const wide = Math.max(0.05, e.length() * 0.0022) * (l.w[i] > 0.05 ? 1 : 0) * (1 - i / N) * Math.min(1, Math.max(0, (e.length() - 8) / 24));
          side.crossVectors(d, e); if (side.lengthSq() > 1e-9) side.setLength(wide / 2 + 1e-5); else side.set(0, 0, 0);
          l.pos.set([l.pts[i].x + side.x, l.pts[i].y + side.y, l.pts[i].z + side.z, l.pts[i].x - side.x, l.pts[i].y - side.y, l.pts[i].z - side.z], i * 6);
        }
        l.m.geometry.attributes.position.needsUpdate = true;
      }
      started = true;
    },
    show(v: boolean) { for (const l of lines) l.m.visible = v; },
    dispose() { for (const l of lines) { scene.remove(l.m); l.m.geometry.dispose(); } mat.dispose(); },
  };
}
export type Trails = ReturnType<typeof createTrails>;
