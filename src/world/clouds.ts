import { Camera, Color, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { MapLook } from '@/contracts';
import { hash2 } from '@/core/noise';
import { makeToon } from '@/render/toon';
const SPAN = 9000, LUMPS = 9;
/** Heaps of round lumps that repeat across the sky. Stippled away close to the eye so you can fly through. For show only: they hide nothing from bots or locks. */
export function createClouds(look: MapLook, seed: number) {
  const root = new Group(), n = look.puffs ?? 0;
  if (!n) return { root, update() {}, dispose() {} };
  const mat = makeToon({
    shadow: false, uniforms: { uTop: { value: new Color(look.cloudLight).lerp(new Color('#ffffff'), 0.35) }, uUnder: { value: new Color(look.cloudDark).lerp(new Color(look.cloudLight), 0.35) } },
    surface: `float d = distance(wp, cameraPosition), e = dot(n, normalize(cameraPosition - wp));
      ivec2 bp = ivec2(gl_FragCoord.xy) & 3; int bm[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); float b = (float(bm[bp.y * 4 + bp.x]) + .5) / 16.;
      if (b > smoothstep(.0, .42, e) * smoothstep(40., 420., d) * (1. - smoothstep(3600., 4500., d)) * 1.02) discard;
      float up = n.y * .55 + dot(n, uSun) * .5 + (b - .5) * .22; col = up > .34 ? uTop : up > -.02 ? mix(uUnder, uTop, .55) : uUnder; glow = 1.; col /= 1.15;`,
  });
  const geo = new IcosahedronGeometry(1, 3), mesh = new InstancedMesh(geo, mat, n * LUMPS);
  geo.setAttribute('normal', geo.attributes.position.clone());
  mesh.frustumCulled = false; root.add(mesh);
  const m = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3(), eye = new Vector3();
  let lx = NaN, lz = NaN, wind = 0;
  const wrap = (v: number, c: number) => v - Math.floor((v - c) / SPAN + 0.5) * SPAN;
  return {
    root,
    update(dt: number, cam: Camera) {
      wind += dt * 6; root.position.x = wind;
      eye.setFromMatrixPosition(cam.matrixWorld); eye.x -= wind;
      if (Math.hypot(eye.x - lx, eye.z - lz) < 120) return;
      lx = eye.x; lz = eye.z;
      for (let i = 0; i < n; i++) {
        const h = (k: number) => hash2(i, k, seed + 500), x = wrap(h(1) * SPAN, lx), z = wrap(h(2) * SPAN, lz), y = 420 + 520 * h(3), size = 90 + 130 * h(4);
        for (let k = 0; k < LUMPS; k++) {
          const a = hash2(i * 16 + k, 7, seed) * 6.283, r = k ? size * (0.5 + 1.1 * hash2(i * 16 + k, 8, seed)) : 0, big = size * (k ? 0.45 + 0.35 * hash2(i * 16 + k, 9, seed) : 1);
          mesh.setMatrixAt(i * LUMPS + k, m.compose(p.set(x + Math.cos(a) * r, y + big * 0.5 - size * 0.3, z + Math.sin(a) * r * 0.7), q, s.set(big, big * 0.72, big)));
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { mesh.dispose(); geo.dispose(); mat.dispose(); },
  };
}
