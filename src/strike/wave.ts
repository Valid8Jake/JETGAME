/** The ice wave that chases you down the river after the wall goes. Where it is depends only on time, so both machines agree. */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, Euler } from 'three';
import type { Fx, World } from '@/contracts';
import { clamp, lerp, smoothstep } from '@/core/math';
import { hash2 } from '@/core/noise';
import { makeToon } from '@/render/toon';
import { RIVER_LENGTH, riverAt } from './route';

const STEP = 30, ACROSS = 10, ICE = 170, WAIT = 2;
/** How hard the lake comes: 1 = the middle went and it all came at once. Breaking the ends first lets some of it down early. */
export const FORCE = { all: 1, some: 0.8, gentle: 0.55 };
/** Metres up the river the front has reached, `t` seconds after the wall starts to go. It gathers speed. */
export function frontAt(t: number, force = 1): number {
  const u = Math.max(0, t - WAIT), ramp = 8, pace = 0.5 + 0.56 * force, v0 = 175 * pace, v1 = 216 * pace;
  const run = u < ramp ? v0 * u + ((v1 - v0) * u * u) / (2 * ramp) : ((v0 + v1) / 2) * ramp + v1 * (u - ramp);
  return RIVER_LENGTH + 150 - run;
}
/** Seconds until the front gets to `s` metres up the river. */
export function reaches(s: number, force = 1): number { let t = 0; while (frontAt(t, force) > s && t < 300) t += 0.1; return t; }
/** Height of the water above the river bed, `behind` metres after the front has passed. */
export function depthAt(behind: number, front: number, force = 1): number {
  if (behind <= 0) return 0;
  const full = lerp(62, 34, clamp(front / RIVER_LENGTH, 0, 1));
  return force * (full * smoothstep(0, 70, behind) + 16 * Math.exp(-(((behind - 75) / 55) ** 2)));
}
/** Before the wall goes: water let into the bowl, `pool` metres deep at the hall and running out to nothing down the river. */
const poolAt = (s: number, pool: number) => pool * smoothstep(RIVER_LENGTH - 1000, RIVER_LENGTH - 260, s);
/** Water over the generators. */
export const DROWNED = 13;

export function createWave(world: World) {
  const root = new Group(), n = Math.ceil((RIVER_LENGTH + 180) / STEP) + 1, bed: number[] = [], half: [number, number][] = [];
  const p = new Vector3(), a = new Vector3(), b = new Vector3();
  const bedAt = (s: number) => { const i = clamp(s / STEP, 0, n - 1), k = Math.floor(i); return lerp(bed[k], bed[Math.min(n - 1, k + 1)], i - k); };
  // How wide the gorge is at the height the water will reach.
  for (let i = 0; i < n; i++) {
    const s = i * STEP;
    riverAt(s, p);
    bed.push(world.height(p.x, p.z));
    const reach = (side: number) => { let w = 20; while (w < 420) { riverAt(s, a, side * w); if (world.height(a.x, a.z) > bed[i] + 70) break; w += 14; } return w + 10; };
    half.push([reach(-1), reach(1)]);
  }
  const pos = new Float32Array(n * ACROSS * 3), uv = new Float32Array(n * ACROSS * 2), index: number[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < ACROSS; j++) {
    const k = i * ACROSS + j, u = (j / (ACROSS - 1)) * 2 - 1;
    riverAt(i * STEP, p, u < 0 ? u * half[i][0] : u * half[i][1]);
    pos.set([p.x, bed[i], p.z], k * 3); uv.set([i * STEP, u], k * 2);
    if (i && j) index.push(k, k - 1, k - ACROSS - 1, k, k - ACROSS - 1, k - ACROSS);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setIndex(index); g.computeVertexNormals();
  const uFront = { value: 1e6 }, uFull = { value: 40 }, uPool = { value: 0 }, uForce = { value: 1 };
  const water = new Mesh(g, makeToon({
    doubleSide: true, flat: true, shadow: false, uniforms: { uFront, uFull, uPool, uForce },
    vertex: `float bh = uv.x - uFront; float rise = uForce * (uFull * smoothstep(0., 70., bh) + 16. * exp(-pow((bh - 75.) / 55., 2.)) * step(0., bh)), pool = uPool * smoothstep(${(RIVER_LENGTH - 1000).toFixed(1)}, ${(RIVER_LENGTH - 260).toFixed(1)}, uv.x);
      float chop = sin(wp.x * .06 + uTime * 2.6) * 1.6 + sin(wp.z * .045 - uTime * 3.1) * 1.8;
      wp.y += bh <= 0. ? (pool < .3 ? -60. : pool + chop * .25) : max(rise, pool) + chop * smoothstep(0., 90., bh) + 5. * sin(uv.y * 9. + uTime * 4.) * exp(-pow((bh - 60.) / 70., 2.)); vL = vec3(bh, uv.y, 0.);`,
    surface: `float ice = vnoise(wp.xz * .055 + vec2(0., uTime * .25)), foam = step(0., lp.x) * (1. - smoothstep(40., 260., lp.x)), edge = smoothstep(.72, .98, abs(lp.y));
      col = mix(vec3(.16, .30, .50), vec3(.24, .46, .62), step(.45, vnoise(wp.xz * .025)));
      col = mix(col, vec3(.70, .84, .95), step(.62 - .35 * foam, ice)); col = mix(col, vec3(.97, .98, 1.), step(.80 - .62 * foam - .3 * edge, vnoise(wp.xz * .11 + 7.)));`,
  }));
  water.frustumCulled = false;
  const ice = new InstancedMesh(new BoxGeometry(1, 0.6, 1.3), makeToon({ id: 42 }), ICE);
  ice.frustumCulled = false; ice.count = 0;
  for (let i = 0; i < ICE; i++) ice.setColorAt(i, new Color(['#f4f8ff', '#cfe2f4', '#a9cbe6', '#e6eef8'][i % 4]));
  root.add(water, ice); root.visible = false;
  const m = new Matrix4(), q = new Quaternion(), e = new Euler(), s = new Vector3();
  let clock = 0;
  return {
    root, bedAt,
    /** Height of the water surface at a place on the river, or -Infinity where it has not arrived. */
    level(at: { s: number; off: number }, front: number, force = 1, pool = 0) { const d = Math.max(depthAt(at.s - front, front, force), poolAt(at.s, pool)), i = clamp(Math.round(at.s / STEP), 0, n - 1); return d > 0.3 && at.off < Math.max(...half[i]) ? bedAt(at.s) + d : -Infinity; },
    draw(t: number, dt: number, fx: Fx, eye: Vector3, force = 1, pool = 0) {
      const front = t > WAIT ? frontAt(t, force) : 1e6;
      root.visible = t > WAIT || pool > 0.3;
      if (!root.visible) return;
      uFront.value = front; uPool.value = pool; uForce.value = force; uFull.value = lerp(62, 34, clamp(front / RIVER_LENGTH, 0, 1));
      // Slabs of ice ride the crest, rolling over each other.
      ice.count = front > -200 && front < 1e5 ? Math.round(ICE * force) : 0;
      for (let i = 0; i < ice.count; i++) {
        const h = hash2(i, 1), behind = 12 + 190 * h * h, at = clamp(front + behind, 0, RIVER_LENGTH + 150), k = Math.round(clamp(at / STEP, 0, n - 1)), side = hash2(i, 2) * 2 - 1, size = 3 + 9 * hash2(i, 3), spin = t * (0.8 + 1.6 * hash2(i, 4)) + i;
        riverAt(at, a, side * 0.85 * half[k][side < 0 ? 0 : 1]);
        a.y = bedAt(at) + depthAt(at - front, front, force) + 2 + 3 * Math.sin(spin * 1.7);
        ice.setMatrixAt(i, m.compose(a, q.setFromEuler(e.set(spin, i, spin * 0.6)), s.setScalar(size)));
      }
      ice.instanceMatrix.needsUpdate = true;
      riverAt(front + 30, b);
      if (front > 0 && front < 1e5 && dt > 0 && b.distanceTo(eye) < 2600 && (clock += dt) > 0.05) {
        clock = 0;
        for (let i = 0; i < 5; i++) {
          const r = hash2(Math.round(t * 60), i), side = r * 2 - 1, k = Math.round(clamp(front / STEP, 0, n - 1));
          riverAt(front + 10, a, side * half[k][side < 0 ? 0 : 1]); a.y = bedAt(front) + force * 26 + force * 44 * hash2(i, Math.round(t * 60));
          fx.puff({ pos: a, vel: new Vector3(0, 14, 0), size: 18 + 20 * r, grow: 22, life: 1.7, colour: i ? '#f4f8ff' : '#c4d6ea' });
        }
      }
    },
    dispose() { g.dispose(); (water.material as { dispose(): void }).dispose(); ice.geometry.dispose(); (ice.material as { dispose(): void }).dispose(); ice.dispose(); },
  };
}
export type Wave = ReturnType<typeof createWave>;
