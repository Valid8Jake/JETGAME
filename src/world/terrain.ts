import { BufferAttribute, BufferGeometry, Camera, Color, Group, Mesh, ShaderMaterial, Sphere, Vector3 } from 'three';
import type { MapData } from '@/contracts';
import { light, LIGHT, NOISE } from '@/render/toon';


const N = 32, ROOT = 4096, LEVELS = 5; // smallest tile 128 m, 4 m cells
const STRIDE = N + 3;
interface Node { x: number; z: number; size: number; mesh: Mesh | null; stamp: number; dirty: boolean; kids: Node[] | null; used: number }
export interface Ground { ground(x: number, z: number): number; scorch(x: number, z: number): number; version(x: number, z: number, size: number): number }

/** Quadtree of ground tiles round the camera. Water is part of the same mesh, so shores never flicker. */
export function createTerrain(map: MapData, g: Ground, reach = 13000) {
  const root = new Group();
  const mat = new ShaderMaterial({
    uniforms: { ...light, uDeep: { value: new Color(map.look.water.deep) }, uMid: { value: new Color(map.look.water.mid) }, uGlint: { value: new Color(map.look.water.glint) } },
    vertexShader: `attribute vec2 extra; varying vec3 vW, vN; varying vec2 vE; void main(){ vW = position; vN = normal; vE = extra; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */ `varying vec3 vW, vN; varying vec2 vE; uniform vec3 uDeep, uMid, uGlint;
      ${NOISE} ${LIGHT}
      vec3 ground(vec3 p, vec3 n){ ${map.look.groundGLSL} }
      void main(){
        vec3 c; float d = distance(vW, cameraPosition);
        if (vE.x < 0.) {
          vec2 p = vW.xz; float t = uTime;
          float big = vnoise(p * .006 + t * .01) * .6 + vnoise(p * .023 - t * .02) * .4;
          c = big > .56 ? uMid : big > .4 ? mix(uDeep, uMid, .4) : uDeep;
          float shore = -vE.x;
          c = mix(c, uMid * 1.25 + .05, step(shore, 2.6) * .6);
          // Flat dashes of light, longer sideways to the eye, and a glitter road under the sun.
          vec3 v = normalize(vW - cameraPosition); vec2 f = normalize(v.xz); vec2 q = vec2(dot(p, vec2(-f.y, f.x)), dot(p, f));
          float s = max(1., d * .012);  s = exp2(floor(log2(s)));
          vec2 cell = vec2(floor(p.x / (7. * s) + hash(vec2(floor(p.y / (1.6 * s)), 3.)) * 9.), floor(p.y / (1.6 * s)));
          float tw = hash(cell + floor(t * 1.5 + hash(cell) * 7.) * .37);
          float glare = pow(max(0., dot(normalize(vec3(v.x, 0., v.z)), normalize(vec3(uSun.x, 0., uSun.z)))), 26.) * (1. - uNight * .6);
          float shade = sunlit(vW, vec3(0., 1., 0.));
          c *= mix(uShade * 1.1 + .35, vec3(1.), shade * .8 + .2);
          c *= mix(vec3(1.), vec3(.2, .22, .36), uNight);
          c = mix(c, uGlint, step(1. - .012 - glare * .5 * shade, tw) * (.75 + .25 * glare) * (1. - uNight * .55));
          c = mix(c, vec3(.96, .95, .9) * mix(vec3(1.), vec3(.3, .33, .5), uNight), step(shore, .28 + .3 * vnoise(p * .25 + t * .4)));
          c = addFog(c, vW);
        } else {
          vec3 n = normalize(vN);
          vec3 col = ground(vW, n);
          col = mix(col, vec3(.2, .15, .19), clamp(vE.y, 0., 1.) * .85);
          c = addFog(toonLight(col, n, vW, 0., 0.), vW);
        }
        gl_FragColor = vec4(c, 0.);
      }`,
  });
  mat.userData.shadow = true;
  const index: number[] = [];
  const V = N + 1, ring: number[] = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * V + i, b = a + 1, c = a + V, d = c + 1; if ((i + j) & 1) index.push(a, c, b, b, c, d); else index.push(a, c, d, a, d, b); }
  for (let i = 0; i < N; i++) ring.push(i);
  for (let j = 0; j < N; j++) ring.push(j * V + N);
  for (let i = N; i > 0; i--) ring.push(N * V + i);
  for (let j = N; j > 0; j--) ring.push(j * V);
  ring.forEach((a, k) => { const b = ring[(k + 1) % ring.length], sa = V * V + k, sb = V * V + ((k + 1) % ring.length); index.push(a, b, sa, b, sb, sa); });
  const indexAttr = new BufferAttribute(new Uint16Array(index), 1);
  const hs = new Float32Array(STRIDE * STRIDE);

  function build(n: Node) {
    const step = n.size / N, count = V * V + ring.length;
    const fresh = !n.mesh;
    const geo = n.mesh ? (n.mesh.geometry as BufferGeometry) : new BufferGeometry();
    const pos = fresh ? new Float32Array(count * 3) : (geo.attributes.position.array as Float32Array);
    const nor = fresh ? new Float32Array(count * 3) : (geo.attributes.normal.array as Float32Array);
    const ext = fresh ? new Float32Array(count * 2) : (geo.attributes.extra.array as Float32Array);
    for (let j = 0; j < STRIDE; j++) for (let i = 0; i < STRIDE; i++) hs[j * STRIDE + i] = g.ground(n.x + (i - 1) * step, n.z + (j - 1) * step);
    const water = map.water;
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const k = j * V + i, c = (j + 1) * STRIDE + i + 1, h = hs[c], y = water === null ? h : Math.max(h, water);
      const x = n.x + i * step, z = n.z + j * step;
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
      const nx = hs[c - 1] - hs[c + 1], nz = hs[c - STRIDE] - hs[c + STRIDE], ny = 2 * step, l = Math.hypot(nx, ny, nz);
      nor[k * 3] = nx / l; nor[k * 3 + 1] = ny / l; nor[k * 3 + 2] = nz / l;
      ext[k * 2] = water === null ? 100 : h - water; ext[k * 2 + 1] = g.scorch(x, z);
      if (y < lo) lo = y; if (y > hi) hi = y;
    }
    const drop = Math.max(6, step * 2.5);
    ring.forEach((a, r) => { const k = V * V + r; for (let q = 0; q < 3; q++) { pos[k * 3 + q] = pos[a * 3 + q]; nor[k * 3 + q] = nor[a * 3 + q]; } pos[k * 3 + 1] -= drop; ext[k * 2] = ext[a * 2]; ext[k * 2 + 1] = ext[a * 2 + 1]; });
    if (fresh) {
      geo.setAttribute('position', new BufferAttribute(pos, 3)); geo.setAttribute('normal', new BufferAttribute(nor, 3)); geo.setAttribute('extra', new BufferAttribute(ext, 2));
      geo.setIndex(indexAttr);
      n.mesh = new Mesh(geo, mat); n.mesh.matrixAutoUpdate = false; n.mesh.visible = false; root.add(n.mesh);
    } else for (const k of ['position', 'normal', 'extra']) geo.attributes[k].needsUpdate = true;
    const s = n.size / 2;
    geo.boundingSphere = new Sphere(new Vector3(n.x + s, (lo + hi) / 2, n.z + s), Math.hypot(s, s, (hi - lo) / 2 + drop));
    n.dirty = false;
  }
  const make = (x: number, z: number, size: number): Node => ({ x, z, size, mesh: null, stamp: 0, dirty: true, kids: null, used: 0 });
  const roots = new Map<string, Node>();
  let frame = 0;
  const queue: { n: Node; d: number }[] = [];
  const near = (n: Node, c: Vector3) => {
    const dx = Math.max(n.x - c.x, 0, c.x - n.x - n.size), dz = Math.max(n.z - c.z, 0, c.z - n.z - n.size);
    return Math.hypot(dx, dz, Math.max(0, c.y - 500) * 0.6);
  };
  const ask = (n: Node, d: number) => { if (!n.mesh || n.dirty) queue.push({ n, d: d / n.size - (n.mesh ? 2 : 0) }); };
  const show = (n: Node) => { if (n.mesh) { n.mesh.visible = true; n.used = frame; } };
  /** Draws children only once all four are ready, so there is never a hole. */
  const walk = (n: Node, c: Vector3, level: number) => {
    const d = near(n, c);
    n.used = frame;
    if (level < LEVELS && d < n.size * 1.35) {
      const h = n.size / 2;
      n.kids ??= [make(n.x, n.z, h), make(n.x + h, n.z, h), make(n.x, n.z + h, h), make(n.x + h, n.z + h, h)];
      if (n.kids.every((k) => k.mesh)) { for (const k of n.kids) walk(k, c, level + 1); return; }
      for (const k of n.kids) { k.used = frame; ask(k, near(k, c)); }
    }
    ask(n, d); show(n);
  };
  const free = (n: Node) => { n.kids?.forEach(free); n.kids = null; if (n.mesh) { root.remove(n.mesh); n.mesh.geometry.index = null; n.mesh.geometry.dispose(); n.mesh = null; } };
  const prune = (n: Node) => { if (!n.kids) return; if (n.kids.every((k) => frame - k.used > 240)) { n.kids.forEach(free); n.kids = null; } else n.kids.forEach(prune); };
  const each = (n: Node, f: (n: Node) => void) => { f(n); n.kids?.forEach((k) => each(k, f)); };
  const eye = new Vector3();
  return {
    root,
    /** Rebuild whatever overlaps a crater. */
    touch(x: number, z: number, r: number) {
      for (const top of roots.values()) each(top, (n) => { if (x + r > n.x - n.size / N && x - r < n.x + n.size * 1.04 && z + r > n.z - n.size / N && z - r < n.z + n.size * 1.04) n.dirty = true; });
    },
    /** `ms` is the time it may spend building tiles this frame. */
    update(cam: Camera, ms: number) {
      frame++;
      eye.setFromMatrixPosition(cam.matrixWorld);
      for (const m of root.children) m.visible = false;
      queue.length = 0;
      const r = Math.ceil(reach / ROOT), cx = Math.floor(eye.x / ROOT), cz = Math.floor(eye.z / ROOT);
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        const k = `${cx + i},${cz + j}`;
        let n = roots.get(k);
        if (!n) roots.set(k, (n = make((cx + i) * ROOT, (cz + j) * ROOT, ROOT)));
        if (near(n, eye) < reach) walk(n, eye, 0);
      }
      queue.sort((a, b) => a.d - b.d);
      const t = performance.now();
      let built = 0;
      for (const q of queue) { build(q.n); if (++built >= 1 && performance.now() - t > ms) break; }
      if (frame % 120 === 0) for (const [k, n] of roots) { if (frame - n.used > 600) { free(n); roots.delete(k); } else prune(n); }
      return queue.length - built;
    },
    dispose() { roots.forEach(free); mat.dispose(); },
  };
}
