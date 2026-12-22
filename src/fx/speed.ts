import { BoxGeometry, InstancedMesh, Matrix4, Sphere, Vector3 } from 'three';
import { lookQuat } from '@/core/math';
import { makeToon } from '@/render/toon';
import type { FxCore } from './index';
const N = 34, LONG = 90;
/** Thin pale streaks that rush past when you are really moving. They hang still in the air; you fly through them. */
export function createSpeedLines(fx: FxCore) {
  const geo = new BoxGeometry(1, 1, 1), mat = makeToon({ color: '#fff8e4', glow: 0.8, shadow: false }), mesh = new InstancedMesh(geo, mat, N);
  mesh.frustumCulled = false; mesh.boundingSphere = new Sphere(new Vector3(), 1e9); mesh.count = 0; fx.scene.add(mesh);
  fx.onDispose(() => { mesh.dispose(); geo.dispose(); mat.dispose(); });
  const lines = Array.from({ length: N }, (_, i) => ({ a: fx.random() * 6.283, r: 13 + 30 * fx.random(), z: (i / N) * 2 * LONG - LONG })), m = new Matrix4(), p = new Vector3(), s = new Vector3();
  return (dt: number, eye: Vector3, vel: Vector3, strength: number) => {
    const speed = vel.length(), n = Math.round(N * strength);
    mesh.count = speed > 1 ? n : 0;
    if (!mesh.count) return;
    const q = lookQuat(vel);
    for (let i = 0; i < n; i++) {
      const l = lines[i];
      l.z += speed * dt; if (l.z > LONG * 0.3) { l.z -= LONG * 1.6; l.a = fx.random() * 6.283; l.r = 13 + 30 * fx.random(); }
      p.set(Math.cos(l.a) * l.r, Math.sin(l.a) * l.r, l.z);
      const w = Math.max(0.02, p.length() * 0.0016);
      mesh.setMatrixAt(i, m.compose(p.applyQuaternion(q).add(eye), q, s.set(w, w, speed * 0.035)));
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}
