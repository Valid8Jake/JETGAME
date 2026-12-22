import type { MapDef, StructureDef, StructurePlacement } from '@/contracts';
import { clamp, lerp, smoothstep } from '@/core/math';
import { fbm, noise2, ridged } from '@/core/noise';
import { BERGS, EYE, FORTS, HALLA, HALLA_LIGHT, KITE, LAMP_UP, laneHalf, laneX, MINES, MOORINGS, QUAY_Z, SPAN, STACKS } from '@/halla/site';
import { church, hamlet, lighthouse } from '../kits/kessa';
import { arch, archFeet } from '../kits/rock';
import { berg, dark, fort, kite, lampTower, mine, quayside, seaGun, stack } from '../kits/strait';
import { pineTree } from '../kits/trees';

/** Depth of the channel. */
const BED = 13, REAR = -3215;
const f1 = (n: number) => n.toFixed(1);
/**
 * The Halla strait: open sea to the south, then a winding channel between dark column cliffs with moss on top,
 * a wide round basin where the eye of the storm sits, and the island town at the north end.
 */
const def: MapDef = {
  id: 'strait', name: 'Halla strait',
  create(spec) {
    const S = spec.seed;
    /** Shallow rocks that things stand on: x, z, reach, height. */
    const rocks: [number, number, number, number][] = [
      ...FORTS.map((f): [number, number, number, number] => [f.x, f.z + 12, 96, f.ground]),
      ...MOORINGS.map((m): [number, number, number, number] => [m.x, m.z, 46, KITE.ground]),
      [HALLA_LIGHT.x, HALLA_LIGHT.z, 48, HALLA_LIGHT.ground],
      ...[-1, 1].map((s): [number, number, number, number] => { const [d, r] = archFeet(SPAN.gap); return [SPAN.x + s * (d + 8), SPAN.z, r, 5]; }),
    ];
    const wild = (x: number, z: number): number => {
      const mid = laneX(z), half = laneHalf(z);
      // Metres back from the water's edge. Beyond the town the channel ends in hills.
      let back = Math.abs(x - mid) - half;
      if (z < REAR) back = Math.max(back, REAR - z);
      const land = 1 - smoothstep(2950, 3900, z + 500 * (noise2(x * 0.0011, 5, S) - 0.5));
      let h = -BED - 3 + 2 * noise2(x * 0.011, z * 0.011, S + 8);
      if (back > -60 && land > 0) {
        const rib = noise2(x * 0.013, z * 0.013, S + 3), small = noise2(x * 0.05, z * 0.05, S + 4), town = z < -2700 ? smoothstep(-2700, -3300, z) : 0;
        const push = Math.max(0, back - (46 * rib + 9 * small) * smoothstep(0, 40, back));
        const top = 96 + 120 * ridged(x * 0.0011, z * 0.0011, 3, S + 5) + 0.24 * Math.max(0, push - 90) + 26 * fbm(x * 0.006, z * 0.006, 2, S + 6);
        // Cliffs along the channel, a gentle slope behind the town.
        const cliff = top * smoothstep(-6, lerp(74, 760, town), push);
        h += land * (12 * smoothstep(-34, 6, back) + cliff);
      }
      for (const [rx, rz, r, hi] of rocks) {
        const dx = x - rx, dz = z - rz, d2 = dx * dx + dz * dz;
        if (d2 < r * r) { const u = Math.sqrt(d2) / r + 0.16 * (noise2(x * 0.06, z * 0.06, S + 31) - 0.5); h = Math.max(h, lerp(-BED - 3, hi, 1 - smoothstep(0.62, 0.97, u))); }
      }
      return h;
    };
    const base = (x: number, z: number): number => {
      const h = wild(x, z), d = Math.hypot(x - HALLA.x, z - HALLA.z);
      return d < HALLA.r * 1.7 && z < REAR + 60 ? lerp(HALLA.ground, h, smoothstep(HALLA.r, HALLA.r * 1.7, d)) * smoothstep(REAR + 26, REAR + 6, z) + h * (1 - smoothstep(REAR + 26, REAR + 6, z)) : h;
    };

    const structures: StructurePlacement[] = [];
    const put = (id: string, d: StructureDef, x: number, y: number, z: number, yaw = 0) => structures.push({ id, def: d, x, y, z, yaw });
    BERGS.forEach((z, i) => put(`berg-${i + 1}`, berg(`berg-${i + 1}`, i === 3 ? 330 : laneHalf(z) * 2 + 30, 5 + i, BED), laneX(z), 0, z));
    const m = mine(BED); MINES.forEach((p, i) => put(`mine-${i + 1}`, m, p.x, 0, p.z));
    FORTS.forEach((f, i) => {
      put(`fort-${i + 1}`, fort(`fort-${i + 1}`, i), f.x, f.ground, f.z); put(`lamp-${i + 1}`, lampTower(`lamp-${i + 1}`, LAMP_UP), f.lamp.x, f.ground, f.lamp.z);
      put(`gun-${i * 2 + 1}`, seaGun('sea-gun'), f.x - 30, f.ground, f.lamp.z); put(`gun-${i * 2 + 2}`, seaGun('sea-gun'), f.x + 30, f.ground, f.lamp.z);
    });
    put('span', arch(SPAN.gap, SPAN.rise, SPAN.deep, { rock: ['#4b4c59', '#565664', '#41424f', '#605e68'], turf: ['#6f8156', '#7f8a58', '#dfeae6'] }), SPAN.x, 0, SPAN.z, SPAN.yaw);
    put('kite', kite(KITE.y - KITE.ground, MOORINGS.map((p) => ({ x: p.x - KITE.x, z: p.z - KITE.z }))), KITE.x, KITE.ground, KITE.z);
    STACKS.forEach((p, i) => put(`stack-${i + 1}`, stack(`stack-${i + 1}`, p.high, 40 + i, BED), p.x, 0, p.z));
    const local = (x: number, z: number, yaw: number) => { const c = Math.cos(yaw), s = Math.sin(yaw); return (a: number, b: number) => base(x + a * c + b * s, z - a * s + b * c) - HALLA.ground; };
    const homes: [number, number, number][] = [[-120, 210, 0.1], [-30, 200, -0.08], [120, 205, 0.12], [-150, 110, 0.3], [-52, 96, 0.05], [58, 104, -0.1], [150, 100, -0.3], [-90, 10, 0.2], [20, 0, 0], [110, 8, -0.2]];
    homes.forEach(([x, z, yaw], i) => put(`halla-${i + 1}`, dark(hamlet(`halla-${i + 1}`, local(HALLA.x + x, HALLA.z + z, yaw), 6, 20 + i)), HALLA.x + x, HALLA.ground, HALLA.z + z, yaw));
    put('halla-church', dark(church()), HALLA.x + 42, HALLA.ground, HALLA.z + 190, 0.1);
    put('quay', quayside(168), HALLA.x, 0, QUAY_Z - 14);
    put('halla-light', dark(lighthouse(HALLA_LIGHT.up)), HALLA_LIGHT.x, HALLA_LIGHT.ground, HALLA_LIGHT.z);

    return {
      base, water: 0,
      look: {
        groundGLSL: /* glsl */ `
          float s = 1. - n.y, b = fbm(p.xz * .016), e = vnoise(p.xz * .12);
          vec3 moss = mix(vec3(.36, .43, .24), vec3(.50, .52, .27), smoothstep(.40, .60, b));
          moss = mix(moss, vec3(.58, .47, .27), step(.62, b * .7 + e * .3));
          vec3 snow = mix(vec3(.88, .92, .92), vec3(.74, .82, .87), smoothstep(.45, .6, b));
          moss = mix(moss, snow, step(.52, smoothstep(110., 300., p.y) * .8 + (b - .5) * .7));
          // Six-sided columns: hard upright stripes, broken by level shelves.
          float u = abs(n.x) > abs(n.z) ? p.z : p.x, col = floor(u / 7.5 + .6 * vnoise(p.xz * .03)), tone = hash(vec2(col, floor((p.y + 40. * hash(vec2(col, 3.))) / 46.)));
          vec3 rock = tone > .66 ? vec3(.40, .40, .47) : tone > .3 ? vec3(.31, .31, .39) : vec3(.24, .25, .33);
          rock = mix(rock, vec3(.17, .18, .26), step(.86, fract(u / 7.5 + .6 * vnoise(p.xz * .03))));
          rock = mix(rock, vec3(.36, .42, .28), step(.70, vnoise(vec2(u * .05, p.y * .06))) * step(.45, e));
          vec3 c = mix(moss, rock, smoothstep(.16, .26, s + (b - .5) * .08));
          float town = distance(p.xz, vec2(${f1(HALLA.x)}, ${f1(HALLA.z + 60)}));
          c = mix(c, mix(vec3(.55, .52, .47), vec3(.86, .90, .90), step(.5, b + (e - .5) * .3)), step(town, 235. + 40. * e) * step(p.y, 16.));
          float d = distance(p, cameraPosition), wood = smoothstep(.52, .56, fbm(p.xz * .0042)) * step(s, .25) * step(20., p.y) * smoothstep(1600., 2250., d);
          c = mix(c, vec3(.15, .27, .25), wood * step(.45, hash(floor(p.xz / 14.))));
          return mix(vec3(.20, .22, .27), c, smoothstep(1.5, 4.5, p.y + e * 2.));`,
        water: { deep: '#123648', mid: '#1f6470', glint: '#ffedc2' },
        // The fine evening inside the eye. Everywhere else the mission draws the storm over it.
        sky: ['#ffd99a', '#f0b48a', '#b7a6a8', '#5f86a8'], cloudLight: '#fff0cc', cloudDark: '#8f86a0', wisps: 0.35, bank: 0.3, puffs: 0,
        sunDir: [-0.55, 0.42, -0.72], sun: '#ffe2a6', sunSize: 0.085, sunPower: 1.08, shade: '#5b6f9a', fog: '#d9b795', fogNear: 1700, fogFar: 9000,
      },
      trees: [pineTree('spruce', ['#25453d', '#2f5546', '#1d3835', '#3c5c43'], [10, 19]), pineTree('rimed spruce', ['#7fa39b', '#9dbbb2'], [9, 15])],
      treeCell: 13,
      treeAt(x, z, h, slope) {
        if (h < 14 || h > 420 || slope > 0.22) return { chance: 0, kind: 0 };
        if (z < REAR + 60 && Math.hypot(x - HALLA.x, z - HALLA.z) < HALLA.r * 1.25) return { chance: 0, kind: 0 };
        for (const [rx, rz, r] of rocks) if ((x - rx) ** 2 + (z - rz) ** 2 < r * r) return { chance: 0, kind: 0 };
        const wood = smoothstep(0.46, 0.6, fbm(x * 0.0048, z * 0.0048, 3, S + 9));
        return { chance: wood * 0.85 + 0.02, kind: h > 190 + 60 * noise2(x * 0.02, z * 0.02, S + 7) ? 1 : 0 };
      },
      structures,
      spawn: (team, i) => (team === 'blue' ? { x: i * 60, z: 6400 + i * 60, alt: 240, yaw: 0 } : { x: clamp(EYE.x + i * 60, -900, 900), z: EYE.z, alt: 520, yaw: Math.PI }),
    };
  },
};
export default def;
