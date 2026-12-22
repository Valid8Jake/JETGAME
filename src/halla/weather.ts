/** The storm over the strait: a dome of cloud with a hole in the middle, rain, lightning and waterspouts. Where the spouts are depends only on time. */
import { BackSide, BoxGeometry, BufferGeometry, Color, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, type Object3D, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import type { Fx, MapLook } from '@/contracts';
import { clamp, damp, smoothstep } from '@/core/math';
import { hash2 } from '@/core/noise';
import { light, makeToon, NOISE } from '@/render/toon';
import { EYE, laneX } from './site';
import type { StageName } from './story';

/* ------------------------------------------------------------ waterspouts */
export const SPOUT = { core: 24, reach: 135, gone: 40 };
/** Where each one wanders: how far it swings across, how far up and down the channel, how fast, and in which stages it is about. */
const WALKS: { z: number; dz: number; dx: number; rate: number; stages: StageName[] }[] = [
  { z: 5500, dz: 260, dx: 330, rate: 0.16, stages: ['swell'] }, { z: 4850, dz: 200, dx: 420, rate: -0.13, stages: ['swell'] }, { z: 4250, dz: 180, dx: 300, rate: 0.19, stages: ['swell'] },
  { z: 1330, dz: 120, dx: 130, rate: 0.12, stages: ['sisters'] }, { z: 420, dz: 70, dx: 150, rate: 0.17, stages: ['door'] },
];
export interface Spout { i: number; x: number; z: number }
const wave = (t: number) => { const u = t - Math.floor(t), s = u < 0.5 ? u * 4 - 1 : 3 - u * 4; return s * (1.5 - 0.5 * s * s); };
/** Waterspouts and who has bombed one. */
export function createSpouts() {
  const broken = new Map<number, number>();
  return {
    at(stage: StageName, t: number): Spout[] {
      const out: Spout[] = [];
      WALKS.forEach((w, i) => { if (w.stages.includes(stage) && t > (broken.get(i) ?? -1)) { const z = w.z + w.dz * wave(t * w.rate * 0.31 + i * 0.37); out.push({ i, x: laneX(z) + w.dx * wave(t * w.rate * 0.5 + i * 0.21), z }); } });
      return out;
    },
    /** A blast in a spout's foot takes the spin out of it for a while. */
    blast(stage: StageName, t: number, x: number, z: number, r: number): Spout | null {
      const hit = this.at(stage, t).find((s) => Math.hypot(s.x - x, s.z - z) < 32 + r);
      if (hit) broken.set(hit.i, t + SPOUT.gone);
      return hit ?? null;
    },
  };
}
export type Spouts = ReturnType<typeof createSpouts>;

/* --------------------------------------------------------------- the look */
interface Mood { cover: number; rain: number; near: number; far: number; sun: string; shade: string; fog: string }
const STORM = { cover: 1, rain: 0.8, near: 500, far: 5200, sun: '#a9bdb2', shade: '#4a5f7a', fog: '#6f878a' };
const MOODS: Record<StageName, Mood> = {
  swell: { ...STORM, rain: 1, far: 4600 }, floes: STORM,
  sisters: { ...STORM, rain: 0.6, far: 4200, sun: '#7488a0', shade: '#35446e', fog: '#465a72' }, door: { ...STORM, rain: 1, far: 4600, sun: '#8298a0', shade: '#3d5072', fog: '#566d7c' },
  kite: { ...STORM, rain: 0.3 }, harbour: { ...STORM, rain: 0.35, far: 5200, sun: '#66799e', shade: '#313f70', fog: '#43547a' },
};
const DROPS = 900, BOX = 80, BOLT = 14;

export function createWeather(look: MapLook, scene: Object3D) {
  const root = new Group();
  const u = { uCover: { value: 1 }, uFlash: { value: 0 }, uAt: { value: new Vector3(0, 0.3, -1) }, uHaze: { value: new Color(STORM.fog) }, uTime: light.uTime };
  const dome = new Mesh(new SphereGeometry(1, 32, 16), new ShaderMaterial({
    side: BackSide, depthWrite: false, uniforms: u,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position * 14000., 1.); }',
    fragmentShader: /* glsl */ `varying vec3 vD; uniform float uCover, uFlash, uTime; uniform vec3 uAt, uHaze; ${NOISE}
      void main(){
        vec3 d = normalize(vD); float y = d.y; vec2 p = d.xz / (max(y, 0.) + .28);
        // Long torn rolls of cloud, all turning slowly the same way.
        vec2 q = p * 1.5 + vec2(uTime * .012, uTime * .02); float a = fbm(q + fbm(q * 1.7) * 1.3), b = fbm(p * 4.2 - uTime * .03);
        ivec2 bp = ivec2(gl_FragCoord.xy) & 3; int bm[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); float s = (float(bm[bp.y * 4 + bp.x]) + .5) / 16.;
        // With the cover off, a ring of cloud still stands round the horizon.
        float top = mix(.15, 1.3, uCover) + (a - .5) * .3 * (1.2 - uCover);
        if (y > top - .05 * s) discard;
        float k = floor((a * .7 + b * .3 + (s - .5) * .07) * 6.) / 6.;
        vec3 c = mix(uHaze * .36, uHaze * 1.06, smoothstep(.22, .82, k));
        c = mix(uHaze, c, smoothstep(.0, .16, y));
        // The rim of the hole catches the evening sun.
        c = mix(c, vec3(1., .84, .62), (1. - uCover) * smoothstep(top - .11, top, y) * .75);
        c += vec3(.75, .86, 1.) * uFlash * smoothstep(.55, 1., dot(d, normalize(uAt))) * (.35 + k);
        gl_FragColor = vec4(c, 0.);
      }`,
  }));
  dome.renderOrder = -1;
  const uRain = { value: 0 }, uDrift = { value: new Vector3() }, uSmear = { value: new Vector3() };
  const rain = new InstancedMesh(new BoxGeometry(1, 1, 1), makeToon({
    color: '#cfe0e2', glow: 0.8, shadow: false, uniforms: { uRain, uDrift, uSmear },
    // Each drop wraps round the eye and is drawn out along the way the air rushes past.
    vertex: `vec3 c = mod(origin + uDrift - cameraPosition, ${BOX}.) - ${BOX / 2}.; float on = step(fract(origin.x * 7.31 + origin.z * 3.17), uRain) * step(12., length(c)); wp = cameraPosition + c + (vec3(position.x * .035, 0., position.z * .035) + uSmear * position.y) * on;`,
  }), DROPS), m = new Matrix4();
  for (let i = 0; i < DROPS; i++) rain.setMatrixAt(i, m.makeTranslation(hash2(i, 1) * BOX, hash2(i, 2) * BOX, hash2(i, 3) * BOX));
  const bolt = new InstancedMesh(new BoxGeometry(1, 1, 1), makeToon({ color: '#f2f6ff', glow: 1, shadow: false }), BOLT * 2);
  bolt.visible = false;
  // A spout is a tall funnel, bent and spinning, stippled at its edges.
  const uBend = { value: 0 };
  const funnel = new CylinderGeometry(1, 1, 1, 14, 18, true).translate(0, 0.5, 0), spoutMat = makeToon({
    color: '#9fb8bb', shadow: false, doubleSide: true, uniforms: { uBend },
    vertex: `float h = position.y, r = 9. + 15. * pow(h, .8) + 60. * h * h * h + 14. * exp(-h * 26.), a = uTime * 2.; vec2 o = position.xz * r + vec2(sin(h * 5. + a * .5 + origin.x), cos(h * 4. + a * .4)) * 26. * h; wp = vec3(origin.x + o.x, h * 560. - 4., origin.z + o.y); nn = normalize(vec3(position.x, .1, position.z));`,
    surface: `float tw = atan(lp.z, lp.x) / 6.283, f = vnoise(vec2(fract(tw + lp.y * 2.4 - uTime * .9) * 12., lp.y * 22. - uTime * 2.2));
      ivec2 bp = ivec2(gl_FragCoord.xy) & 3; int bm[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); float st = (float(bm[bp.y * 4 + bp.x]) + .5) / 16.;
      if (st > .55 + f * .6 - smoothstep(.8, 1., lp.y)) discard;
      col = mix(vec3(.36, .47, .52), vec3(.80, .88, .87), step(.52, f)); glow = .35;`,
  });
  const spouts = new InstancedMesh(funnel, spoutMat, 4);
  for (const o of [dome, rain, bolt, spouts]) { o.frustumCulled = false; root.add(o); }
  /** The colour of the light on the sea. The sea is not there yet when a match begins, so it is looked up later. */
  const shine = new Color(look.water.glint); let glint: Color | undefined;
  const findSea = () => scene.traverse((o) => { const w = ((o as Mesh).material as ShaderMaterial | undefined)?.uniforms?.uGlint; if (w) glint = w.value as Color; });
  const keep = { sun: light.uSunCol.value.clone(), shade: light.uShade.value.clone(), fog: light.uFog.value.clone() };
  const fine = { sun: new Color(look.sun).multiplyScalar(look.sunPower), shade: new Color(look.shade), fog: new Color(look.fog) };
  const now = { cover: 1, rain: 1, near: 500, far: 4600, sun: new Color(MOODS.swell.sun), shade: new Color(MOODS.swell.shade), fog: new Color(MOODS.swell.fog) };
  const to = { sun: new Color(), shade: new Color(), fog: new Color() }, eye = new Vector3();
  let t = 0, flash = 0, boltAge = 9, next = 6, n = 0, dust = 0;
  return {
    root,
    /** Lightning from the cloud to a point. */
    strike(at: Vector3) {
      let x = at.x + (hash2(++n, 1) - 0.5) * 260, z = at.z + (hash2(n, 2) - 0.5) * 260, y = 900;
      const q = bolt.quaternion.clone(), up = new Vector3(0, 1, 0), d = new Vector3();
      for (let i = 0; i < BOLT * 2; i++) {
        const fork = i >= BOLT, k = (i % BOLT) + 1, f = k / BOLT, x0 = x, y0 = y, z0 = z;
        if (i === BOLT) { x = at.x + 60; z = at.z + 40; y = 420; }
        const wild = fork ? 90 : 70 * (1 - f);
        x = fork ? x + (hash2(n, i, 3) - 0.2) * 60 : at.x + (x0 - at.x) * (1 - 1 / (BOLT - k + 1)) + (hash2(n, i, 3) - 0.5) * wild;
        z = fork ? z + (hash2(n, i, 4) - 0.4) * 60 : at.z + (z0 - at.z) * (1 - 1 / (BOLT - k + 1)) + (hash2(n, i, 4) - 0.5) * wild;
        y = fork ? y - 24 : 900 + (at.y - 900) * f;
        d.set(x - x0, y - y0, z - z0); const len = i === BOLT ? 0 : d.length(), w = fork ? 1.6 : 4;
        bolt.setMatrixAt(i, m.compose(new Vector3((x + x0) / 2, (y + y0) / 2, (z + z0) / 2), q.setFromUnitVectors(up, d.normalize()), new Vector3(w, len, w)));
      }
      bolt.instanceMatrix.needsUpdate = true; boltAge = 0; flash = 1;
      u.uAt.value.set(at.x - eye.x, 500, at.z - eye.z);
    },
    draw(dt: number, stage: StageName, vel: Vector3, at: Vector3, list: Spout[], fx: Fx, lights: number, soft: boolean) {
      t += dt; eye.copy(at);
      // The eye of the storm is a place. It closes behind you once the Kite is down.
      const inside = stage === 'harbour' ? 0 : smoothstep(EYE.r * 1.15, EYE.r * 0.62, Math.hypot(at.x - EYE.x, at.z - EYE.z)), mood = MOODS[stage];
      to.sun.set(mood.sun).lerp(fine.sun, inside); to.shade.set(mood.shade).lerp(fine.shade, inside); to.fog.set(mood.fog).lerp(fine.fog, inside);
      now.cover = damp(now.cover, mood.cover * (1 - inside), 0.7, dt); now.rain = damp(now.rain, mood.rain * (1 - inside), 1, dt);
      now.near = damp(now.near, mood.near + (look.fogNear - mood.near) * inside, 0.7, dt); now.far = damp(now.far, mood.far + (look.fogFar - mood.far) * inside, 0.7, dt);
      const k = 1 - Math.exp(-0.8 * dt);
      for (const c of ['sun', 'shade', 'fog'] as const) now[c].lerp(to[c], k);
      // Every material shares these light values, so the whole picture changes at once.
      const lit = flash * (soft ? 0.12 : 0.4);
      light.uSunCol.value.copy(now.sun); light.uShade.value.copy(now.shade).addScalar(lit); light.uFog.value.copy(now.fog).addScalar(lit * 0.5); light.uFogR.value.set(now.near, now.far);
      if (!glint) findSea();
      glint?.copy(shine).lerp(now.sun, now.cover * 0.85);
      u.uCover.value = now.cover; u.uFlash.value = flash * (soft ? 0.4 : 1); u.uHaze.value.copy(now.fog).lerp(new Color('#3f4d74'), lights * 0.15);
      rain.visible = now.rain > 0.02; uRain.value = now.rain; uDrift.value.set(t * 9, -t * 60, t * 4); uSmear.value.copy(vel).multiplyScalar(-0.011).add(new Vector3(-0.12, 0.8, -0.05));
      // Distant lightning, for show.
      if ((next -= dt) < 0) { next = 4 + 7 * hash2(++n, 9); if (now.cover > 0.5) { flash = Math.max(flash, 0.75); u.uAt.value.set(hash2(n, 5) - 0.5, 0.15, hash2(n, 6) - 0.5); } }
      boltAge += dt; bolt.visible = boltAge < 0.1 || (boltAge > 0.16 && boltAge < 0.3); flash = damp(flash, 0, 5, dt);
      spouts.count = list.length; spouts.visible = list.length > 0;
      list.forEach((s, i) => spouts.setMatrixAt(i, m.makeTranslation(s.x, 0, s.z)));
      if (list.length) spouts.instanceMatrix.needsUpdate = true;
      if (dt > 0 && (dust += dt) > 0.07) {
        dust = 0;
        for (const s of list) if (Math.hypot(s.x - at.x, s.z - at.z) < 2200) { const a = hash2(++n, 7) * 6.283; fx.puff({ pos: new Vector3(s.x + Math.cos(a) * 20, 3, s.z + Math.sin(a) * 20), vel: new Vector3(-Math.sin(a) * 26, 16, Math.cos(a) * 26), size: 7, grow: 14, life: 0.9, colour: n % 2 ? '#dfeceb' : '#a9c3c6' }); }
      }
    },
    get cover() { return clamp(now.cover, 0, 1); },
    dispose() {
      glint?.copy(shine); light.uSunCol.value.copy(keep.sun); light.uShade.value.copy(keep.shade); light.uFog.value.copy(keep.fog); light.uFogR.value.set(look.fogNear, look.fogFar);
      root.traverse((o) => { const k = o as Mesh; (k.geometry as BufferGeometry | undefined)?.dispose(); (k.material as { dispose?(): void } | undefined)?.dispose?.(); });
    },
  };
}
