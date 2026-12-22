/** Falling snow, the snow cloud, Tern's lamp and the boat lamps that lead home. For show only. */
import { BoxGeometry, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, Quaternion, SphereGeometry, Vector3 } from 'three';
import type { MapLook } from '@/contracts';
import { damp } from '@/core/math';
import { hash2 } from '@/core/noise';
import { makeToon } from '@/render/toon';
import { PATTERN, stripAt } from './route';
import { CARRIER, HARBOUR_LAMP } from './site';
import type { StageName } from './story';

const FLAKES = 1100, BOX = 90;
/** snow 0..1, sight = where the fog closes, cloud 0..1 = how much of the sky is gone. */
const SKY: Record<StageName, { snow: number; near: number; far: number; cloud: number }> = {
  launch: { snow: 0.22, near: 2000, far: 13000, cloud: 0 }, coast: { snow: 0.25, near: 2000, far: 13000, cloud: 0 }, river: { snow: 0.3, near: 1700, far: 11000, cloud: 0 }, dam: { snow: 0.3, near: 1700, far: 10000, cloud: 0 },
  break: { snow: 0.45, near: 1300, far: 8000, cloud: 0.1 }, weather: { snow: 1, near: 120, far: 1700, cloud: 1 }, home: { snow: 0.7, near: 900, far: 7000, cloud: 0.45 },
};

export function createStorm(look: MapLook) {
  const root = new Group(), white = makeToon({ color: '#ffffff', glow: 1, shadow: false });
  const uSnow = { value: 0 }, uDrift = { value: new Vector3() }, uSmear = { value: new Vector3() }, uCloud = { value: 0 };
  const flakes = new InstancedMesh(new BoxGeometry(1, 1, 1), makeToon({
    color: '#fbfcff', glow: 1, shadow: false, uniforms: { uSnow, uDrift, uSmear },
    // Each flake wraps round the eye, and is smeared along the way the air rushes past.
    vertex: `vec3 c = mod(origin + uDrift - cameraPosition, ${BOX}.) - ${BOX / 2}.; float on = step(fract(origin.x * 7.31 + origin.z * 3.17), uSnow) * step(13., length(c)); wp = cameraPosition + c + (position * .075 + uSmear * position.z) * on;`,
  }), FLAKES);
  const m = new Matrix4(), q = new Quaternion(), one = new Vector3(1, 1, 1), v = new Vector3();
  for (let i = 0; i < FLAKES; i++) flakes.setMatrixAt(i, m.makeTranslation(hash2(i, 1) * BOX, hash2(i, 2) * BOX, hash2(i, 3) * BOX));
  // The inside of the cloud: a shell round the eye in the fog's own colour, stippled in and out.
  const shell = new Mesh(new SphereGeometry(1, 20, 12), makeToon({
    doubleSide: true, glow: 1, shadow: false, uniforms: { uCloud }, color: look.fog, vertex: `wp = cameraPosition + position * 6500.;`,
    surface: `ivec2 bp = ivec2(gl_FragCoord.xy) & 3; int bm[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); if ((float(bm[bp.y * 4 + bp.x]) + .5) / 16. > uCloud) discard; glow = 1.;`,
  }));
  const bulb = new SphereGeometry(1, 8, 6), lampMat = makeToon({ color: '#ffd27a', glow: 1, shadow: false }), lamp = new Mesh(bulb, lampMat);
  lamp.position.copy(HARBOUR_LAMP);
  // Boats line the way round to the stern, a lamp on each side.
  const spots: Vector3[] = [], path = [new Vector3(CARRIER.x + 700, 0, CARRIER.z - 2700), ...PATTERN, stripAt(-420, 0, 0)];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(len / 330));
    for (let k = 0; k < n; k++) for (const s of [-1, 1]) spots.push(new Vector3(a.x + ((b.x - a.x) * k) / n - ((b.z - a.z) / len) * 48 * s, 0, a.z + ((b.z - a.z) * k) / n + ((b.x - a.x) / len) * 48 * s));
  }
  const fleet = new Group(), lights = new InstancedMesh(bulb, lampMat, spots.length), hulls = new InstancedMesh(new BoxGeometry(5, 3, 15), makeToon({ id: 44 }), spots.length), cabins = new InstancedMesh(new BoxGeometry(3.6, 4, 4.5), makeToon({ color: '#f1e4cf', id: 44 }), spots.length);
  spots.forEach((p, i) => { hulls.setColorAt(i, new Color(['#b4483c', '#2f5a7a', '#3f6a58', '#c98a3a'][i % 4])); q.setFromAxisAngle(new Vector3(0, 1, 0), hash2(i, 5) * 6.28); hulls.setMatrixAt(i, m.compose(v.set(p.x, 1, p.z), q, one)); cabins.setMatrixAt(i, m.compose(v.set(p.x, 4, p.z), q, one)); });
  fleet.add(lights, hulls, cabins); fleet.visible = false;
  for (const o of [flakes, shell, lights]) o.frustumCulled = false;
  root.add(flakes, shell, lamp, fleet);
  const now = { ...SKY.launch };
  let t = 0;
  return {
    root,
    draw(dt: number, stage: StageName, vel: Vector3) {
      t += dt;
      const to = SKY[stage];
      for (const k of Object.keys(now) as (keyof typeof now)[]) now[k] = damp(now[k], to[k], 0.55, dt);
      uSnow.value = now.snow; uCloud.value = now.cloud; shell.visible = now.cloud > 0.04;
      uDrift.value.set(t * 5, -t * 7, t * 3); uSmear.value.copy(vel).multiplyScalar(0.007);
      // Every toon material shares these light values, so the haze closes in on the whole picture at once.
      white.uniforms.uFogR.value.set(Math.min(look.fogNear, now.near), Math.min(look.fogFar, now.far));
      lamp.scale.setScalar(stage === 'coast' || stage === 'launch' ? (t % 1.6 < 0.8 ? 8 : 1.5) : 2);
      fleet.visible = stage === 'home' || stage === 'weather';
      if (fleet.visible) { const on = 3 + 0.5 * Math.sin(t * 3); spots.forEach((p, i) => lights.setMatrixAt(i, m.compose(v.set(p.x, 11 + Math.sin(t + i), p.z), q.identity(), one.setScalar(on)))); one.setScalar(1); lights.instanceMatrix.needsUpdate = true; }
    },
    dispose() {
      white.uniforms.uFogR.value.set(look.fogNear, look.fogFar);
      root.traverse((o) => { const k = o as Mesh; (k.geometry as BufferGeometry | undefined)?.dispose(); (k.material as { dispose?(): void } | undefined)?.dispose?.(); });
    },
  };
}
