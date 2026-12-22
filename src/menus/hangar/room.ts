import { Group, Mesh, PlaneGeometry, Vector3 } from 'three';
import type { GameRenderer, MapLook, WeaponId } from '@/contracts';
import { makeToon } from '@/render';
import { Parts } from './build';
import { store } from './stores';
/** Room, metres: doors at z = DOOR, open side to the camera, stand centred on 0,0. Sizes measured off design/art/hangar-bg.png. */
export const HALF = 30, DOOR = -26, BACK = 40, ROOF = 16.5, RING = 12;
export const LOOK: MapLook = {
  groundGLSL: 'return vec3(.3);', water: { deep: '#000000', mid: '#000000', glint: '#000000' },
  sky: ['#ffd98c', '#e9b98f', '#8e7cb4', '#6f62a0'], cloudLight: '#ffeab8', cloudDark: '#7a6ca6', wisps: 0.95, bank: 0.55,
  sunDir: [0.22, 0.93, 0.28], sun: '#fff0dc', sunSize: 0.05, sunPower: 0.95, shade: '#7c729e', fog: '#c9979a', fogNear: 160, fogFar: 1500,
};
export const LAMPS: Parameters<GameRenderer['setLamps']>[0] = [
  { pos: new Vector3(-17, 8, 14), colour: '#ff9a6a', range: 34, power: 0.35 }, { pos: new Vector3(22, 9, -4), colour: '#6a9cff', range: 40, power: 0.5 },
  { pos: new Vector3(0, 9, -21), colour: '#ffb46a', range: 26, power: 0.4 }, { pos: new Vector3(-24, 10, -12), colour: '#7a6cff', range: 30, power: 0.35 },
  { pos: new Vector3(0, 13, 6), colour: '#ffe2b0', range: 30, power: 0.25 },
];
const GOLD = '#ffb52e', NAVY = '#2b2858', BEAM = '#6d5fae', RUST = '#b8562f';

export function buildRoom(): Group {
  const g = new Group();
  const floor = new Mesh(new PlaneGeometry(HALF * 2, BACK - DOOR).rotateX(-Math.PI / 2).translate(0, 0, (BACK + DOOR) / 2), makeToon({
    shadow: false,
    surface: /* glsl */ `
      vec2 p = wp.xz; float r = length(p), a = atan(p.y, p.x);
      float stain = fbm(vec2(p.x * .07 + fbm(p * .09) * 1.4, p.y * .19));
      col = mix(vec3(.36,.31,.43), vec3(.56,.48,.60), step(.47, stain) * .6 + step(.6, stain) * .4);
      col = mix(col, col * vec3(1.28,.98,.92), smoothstep(4., -26., p.x) * .8);
      col = mix(col, col * vec3(.80,1.06,1.34), smoothstep(4., 26., p.x));
      col = mix(col, vec3(.80,.62,.60), smoothstep(-6., -25., p.y) * smoothstep(20., 8., abs(p.x)) * .6);
      // The painted stand: ring, ticks round it, lane lines to the doors.
      vec3 paint = vec3(1.,.74,.24);
      if (r < ${RING.toFixed(1)}) col *= .86;
      float tick = fract(a / 6.28318 * 24.);
      if (abs(tick - .5) < .035 && r > 13. && r < 14.7) col = mod(floor(a / 6.28318 * 24.), 2.) < .5 ? paint * .92 : vec3(.17,.14,.27);
      if (abs(r - ${RING.toFixed(1)}) < .28) col = paint;
      if (abs(abs(p.x) - (17. - (p.y + 26.) * -.22)) < .13) col = paint;
      if (abs(p.y + 23.4) < .16 && fract(p.x / 6.) < .5) col = paint;`,
  }));
  g.add(floor);
  const wallMat = (shade: string) => makeToon({
    shadow: false,
    surface: /* glsl */ `
      vec2 q = abs(n.x) > .5 ? wp.zy : wp.xy;
      float m = fbm(q * .16 + fbm(q * .1) * 1.6);
      col = mix(vec3(.25,.22,.38), vec3(.43,.38,.55), step(.42, m) * .45 + step(.56, m) * .55);
      col *= ${shade};
      if (abs(n.x) > .5 && wp.y < 3.) col = mix(vec3(.62,.29,.18), vec3(.74,.38,.2), step(.5, m));
      if (abs(n.x) > .5) col *= 1. - .3 * step(.94, fract(q.x * .25));`,
  });
  const doorH = 13.6, half = 16.6;
  const back = new Parts().box('#ffffff', [-(HALF + half) / 2, ROOF / 2, DOOR - 0.5], [HALF - half, ROOF, 1]).box('#ffffff', [(HALF + half) / 2, ROOF / 2, DOOR - 0.5], [HALF - half, ROOF, 1]).box('#ffffff', [0, (ROOF + doorH) / 2, DOOR - 0.5], [half * 2, ROOF - doorH, 1]);
  g.add(new Mesh(back.build(), wallMat('vec3(1.)')));
  const sides = new Parts().box('#ffffff', [-HALF - 0.5, ROOF / 2, (BACK + DOOR) / 2], [1, ROOF, BACK - DOOR]).box('#ffffff', [HALF + 0.5, ROOF / 2, (BACK + DOOR) / 2], [1, ROOF, BACK - DOOR]).box('#ffffff', [0, ROOF / 2, BACK + 0.5], [HALF * 2, ROOF, 1]);
  g.add(new Mesh(sides.build(), wallMat('mix(mix(vec3(1.05,.95,1.), vec3(.78,.92,1.28), smoothstep(-22., 6., wp.z)), vec3(.82,.98,1.3), step(0., wp.x))')));

  const steel = new Parts();
  // Gold door frame.
  steel.box(GOLD, [-half, doorH / 2, DOOR + 0.2], [0.8, doorH, 0.8]).box(GOLD, [half, doorH / 2, DOOR + 0.2], [0.8, doorH, 0.8]).box(GOLD, [0, doorH, DOOR + 0.2], [half * 2 + 0.8, 0.5, 0.8]);
  for (let z = DOOR + 1; z < BACK; z += 10) for (const s of [-1, 1]) steel.box(NAVY, [s * (HALF - 0.6), ROOF / 2, z], [1.2, ROOF, 1.2]);
  // Roof trusses with zigzag webs.
  for (let z = DOOR + 1; z < 34; z += 10) {
    steel.box(BEAM, [0, 15.7, z], [HALF * 2, 0.3, 0.4]).box(BEAM, [0, 14.3, z], [HALF * 2, 0.24, 0.4]);
    for (let x = -HALF; x < HALF; x += 3) steel.bar(BEAM, [x, 14.3, z], [x + 1.5, 15.7, z], 0.07, 4);
  }
  for (const x of [-20, -10, 10, 20]) steel.box('#54498c', [x, 16.1, 7], [0.3, 0.3, BACK - DOOR]);
  steel.box('#3d3570', [0, ROOF + 0.3, (BACK + DOOR) / 2], [HALF * 2, 0.5, BACK - DOOR]);
  // Red tool chest, green crate, bins.
  steel.box('#d8352c', [-25, 1.2, 0], [4.4, 2.4, 2]).box('#4a4478', [-24, 2.7, 0], [1.6, 0.6, 1.2]);
  for (let i = 0; i < 4; i++) steel.box('#fff3d0', [-25, 0.5 + i * 0.52, 1.02], [4.1, 0.06, 0.05]);
  steel.box('#4a6b48', [25, 1.4, -7], [4.4, 2.8, 2.6]).box(RUST, [28, 1.2, -13], [3, 2.4, 6]).box(RUST, [-28, 1.4, -12], [3, 2.8, 6]);
  g.add(new Mesh(steel.build(), makeToon({ vertexColors: true, shadow: false })));

  const glow = new Parts();
  for (const x of [-13, 0, 13]) for (const z of [-15, 5]) glow.tube('#fff0b8', [x, 13.05, z], 1.25, 1.25, 0.12, undefined, 14);
  for (const x of [-29.3, 29.3]) glow.box('#ffe39a', [x, 13.4, 5], [0.25, 0.3, 50]);
  glow.box('#ffe34a', [0, 15.2, 17], [11, 0.16, 0.5]);
  // Wall signs: colour blocks only.
  glow.box('#25b8d8', [HALF - 0.1, 7.6, -13], [0.1, 3, 4]).box('#25b8d8', [-HALF + 0.1, 8, 14], [0.1, 3.4, 4.4]).box('#d9b238', [-HALF + 0.1, 8, 2.5], [0.1, 3.4, 6.4]);
  g.add(new Mesh(glow.build(), makeToon({ vertexColors: true, glow: 0.85, shadow: false })));
  const hats = new Parts();
  for (const x of [-13, 0, 13]) for (const z of [-15, 5]) hats.tube('#2f2a52', [x, 13.5, z], 1.35, 0.35, 0.8, undefined, 14).bar('#2f2a52', [x, 13.8, z], [x, 16, z], 0.05, 4);
  g.add(new Mesh(hats.build(), makeToon({ vertexColors: true, shadow: false })));

  // Outside: apron with centre line, sharp mountains, tower.
  const apron = new Mesh(new PlaneGeometry(1600, 900).rotateX(-Math.PI / 2).translate(0, -0.05, DOOR - 450), makeToon({
    shadow: false,
    surface: /* glsl */ `
      float s = fbm(vec2(wp.x * .02, wp.z * .07));
      col = mix(vec3(.33,.27,.36), vec3(.43,.34,.40), step(.5, s));
      if (abs(wp.x) < .55 && fract(wp.z / 14.) < .5) col = vec3(.92,.80,.60);`,
  }));
  const far = new Parts();
  for (const [x, z, r, h, t] of [[-128, -330, 52, 50, 0.5], [-80, -300, 50, 42, 0.9], [-26, -380, 44, 54, 0.4], [22, -320, 56, 43, 0.75], [86, -330, 46, 62, 0.55], [150, -350, 60, 46, 0.9], [-200, -380, 70, 56, 0.4], [230, -380, 76, 64, 0.8]] as const) far.cone('#7a5470', [x, h / 2 - 1, z], r, h, [0, t, 0], 4);
  far.box('#2b2a5c', [30, 11, -78], [5, 22, 5]).box('#2b2a5c', [30, 24, -78], [10, 4.5, 9]).box('#3b3870', [-35, 5, -86], [14, 10, 12]).box('#3b3870', [40, 4, -84], [18, 8, 12]);
  g.add(apron, new Mesh(far.build(), makeToon({ vertexColors: true, flat: true, shadow: false })));

  // Weapon rack on the left wall, seen while climbing in.
  const rack = new Parts();
  for (const y of [1.6, 3, 4.4]) rack.box('#1c1730', [-28.3, y, 3], [1, 0.12, 12]);
  rack.box('#3a4a78', [-28.3, 0.4, 3], [1.6, 0.8, 11]);
  g.add(new Mesh(rack.build(), makeToon({ vertexColors: true, shadow: false })));
  const row: WeaponId[][] = [['laser', 'bunker'], ['radar', 'long'], ['heat', 'antirad']];
  row.forEach((ids, i) => ids.forEach((id, k) => { const m = store(id, 9); m.scale.setScalar(1.25); m.position.set(-28, 1.95 + i * 1.4, k ? 6 : 0); g.add(m); }));
  return g;
}
/** Yellow trolley, 2.6 m long, with whatever is laid on it. */
export function trolley(): Group {
  const p = new Parts().box('#f0c22c', [0, 0.62, 0], [1, 0.14, 2.6]).box('#c98f1e', [0, 0.42, 0], [0.7, 0.26, 2.2]);
  for (const x of [-0.45, 0.45]) for (const z of [-1, 1]) p.tube('#1c1730', [x, 0.2, z], 0.2, 0.2, 0.14, [0, 0, Math.PI / 2]);
  p.bar('#f0c22c', [0, 0.6, 1.2], [0, 1.05, 1.9], 0.04).bar('#f0c22c', [-0.3, 1.05, 1.9], [0.3, 1.05, 1.9], 0.04);
  const g = new Group(); g.add(new Mesh(p.build(), makeToon({ vertexColors: true, id: 11 })));
  return g;
}
export function ladder(height: number): Group {
  const p = new Parts(), y = '#ffb52e';
  for (const x of [-0.27, 0.27]) p.bar(y, [x, 0, 0], [x, height, 0], 0.045);
  for (let h = 0.35; h < height; h += 0.34) p.bar('#ffd873', [-0.27, h, 0], [0.27, h, 0], 0.03);
  const g = new Group(); g.add(new Mesh(p.build(), makeToon({ vertexColors: true, id: 12 })));
  return g;
}
