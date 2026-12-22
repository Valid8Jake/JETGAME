import type { MapDef, StructurePlacement } from '@/contracts';
import { clamp, lerp, smoothstep } from '@/core/math';
import { fbm, hash2, noise2 } from '@/core/noise';
import { CANYON, beside, blocksRoute, canyonAt, finder, hut, inShortCut, laneStrand, railBridge, roofed, spire, stoneBridge, tunnel, waterTower, type Near, type Strand } from '../kits/canyon';
import { bush, pineTree, roundTree } from '../kits/trees';
/** Thickness of one stripe of rock. The ground shader paints the same stripes. */
const BAND = 27;
/**
 * Red canyon: 24 km of winding river canyon through a red plateau, matching design/art/canyon.png.
 * The layout and everything that breaks is in kits/canyon.ts. A route that leaves the canyon gets a channel of its own.
 */
const def: MapDef = {
  id: 'canyon', name: 'Red canyon',
  create(spec) {
    const S = spec.seed, route = spec.route ?? [], width = spec.routeWidth ?? 45;
    const finders = [finder(laneStrand('main')), finder(laneStrand('cut'))];
    if (route.length > 1) {
      const st: Strand = { x: route.map((p) => p.x), z: route.map((p) => p.z), y: route.map((p) => Math.max(0, p.y - Math.max(45, width))), half: route.map(() => width + 2), wall: route.map(() => 115), tunnel: route.map(() => 0), skip: [], reach: width + 150 };
      // Tunnels and the short cut keep their own narrow walls.
      for (let i = 0; i < route.length - 1; i++) { const x = (route[i].x + route[i + 1].x) / 2, z = (route[i].z + route[i + 1].z) / 2; st.skip!.push(roofed(x, z) || inShortCut(x, z)); }
      finders.push(finder(st));
    }
    const n: Near = { d: 0, side: 1, half: 0, wall: 0, tunnel: 0, y: 0, along: 0 };
    const base = (x: number, z: number): number => {
      let hit = false, low = 1e9;
      for (let i = 0; i < finders.length; i++) if (finders[i](x, z, n)) {
        if (!hit) { hit = true; plateau(x, z); }
        low = Math.min(low, cut(x, z));
      }
      return hit ? Math.min(low, top) : (plateau(x, z), top);
    };
    let top = 0, warp = 0;
    /** Flat-topped country with a few stepped buttes standing on it. */
    const plateau = (x: number, z: number) => {
      warp = 0.65 * noise2(x * 0.0075, z * 0.0075, S + 1) + 0.35 * noise2(x * 0.026, z * 0.026, S + 2);
      const b = fbm(x * 0.00055 + 7, z * 0.00055, 3, S + 5), k = smoothstep(0.57, 0.6, b) * 75 + smoothstep(0.63, 0.66, b) * 70 + smoothstep(0.69, 0.71, b) * 60;
      top = 175 + 80 * noise2(x * 0.0011, z * 0.0011, S + 4) + 9 * noise2(x * 0.011, z * 0.011, S + 6) + k;
    };
    const cut = (x: number, z: number): number => {
      const rim = lerp(top, 92, n.tunnel);
      // Rock noise only ever eats outwards, so the promised width is always clear.
      const t = (n.d - n.half - warp * lerp(48, 6, n.tunnel)) / n.wall;
      let bed = n.y;
      if (n.d < n.half + 70) {
        const w = Math.min(n.half, 62), off = (noise2(n.along * 0.0042, 0, 77) - 0.5) * 0.9 * w, q = Math.abs(n.d * n.side - off) / w;
        bed += -4.5 + 8.5 * smoothstep(0.3, 1, q) + 6.5 * (noise2(x * 0.017, z * 0.017, S + 9) - 0.42) * (1 - 0.5 * q * (q < 1 ? 1 : 1 / q)) + 6 * smoothstep(1, 2, q);
      } else bed += 10;
      if (t <= 0) return Math.min(bed, n.y + 9);
      // Steep foot, a shoulder two thirds up, then a rounded rim.
      const u = Math.min(t, 1), f = u < 0.55 ? u * 1.33 : 0.7315 + (1 - 0.7315) * (1 - (1 - (u - 0.55) / 0.45) ** 1.6);
      let h = lerp(Math.min(bed, n.y + 9), rim, f);
      // Each stripe of rock steps back a little from the one below.
      const y = h / BAND, r = y - Math.floor(y);
      h += (smoothstep(0, 0.75, r) - r) * BAND * 0.42 * smoothstep(12, 40, h - n.y);
      // Low rims over a tunnel climb back to the plateau behind it.
      return n.tunnel > 0.01 && t > 1 ? lerp(h, top, smoothstep(1, 5, t)) : t >= 1 ? 1e9 : h;
    };
    const own: StructurePlacement[] = [railBridge('bridge-1', CANYON.bridges[0], base), stoneBridge('bridge-2', CANYON.bridges[1], base)];
    CANYON.tunnels.forEach(([a, b], i) => own.push(...tunnel(`tunnel-${i + 1}`, 'main', a, b, base)));
    CANYON.arches.main.forEach((s, i) => own.push(...tunnel(`rock-arch-${i + 1}`, 'main', s - 14, s + 14, base, false)));
    CANYON.arches.cut.forEach((s, i) => own.push(...tunnel(`cut-arch-${i + 1}`, 'cut', s - 14, s + 14, base, false)));
    // Pillars along the rims, on level rock only.
    for (let i = 0, k = 0; i * 260 < CANYON.length; i++) {
      const s = i * 260 + 200 * hash2(i, S, 31), side = hash2(i, S, 32) > 0.5 ? 1 : -1, p = beside(s, side * (canyonAt(s).half + 175 + 110 * hash2(i, S, 33))), y = base(p.x, p.z);
      if (y < 165 || Math.abs(base(p.x + 14, p.z) - y) + Math.abs(base(p.x, p.z + 14) - y) + Math.abs(base(p.x - 14, p.z - 14) - y) > 12) continue;
      own.push(spire(`spire-${++k}`, p.x, p.z, y, 26 + 34 * hash2(i, S, 34), i));
    }
    // River camp on the bank at the south mouth, and a smaller one at the north.
    [[1080, 1, 6], [1180, -1, 4], [CANYON.length - 900, 1, 5]].forEach(([s, side, count], c) => {
      for (let i = 0; i < count; i++) {
        const p = beside(s + i * 27, side * (canyonAt(s).half + 16 + 13 * (i % 2)));
        own.push(i === 1 ? waterTower(`camp-${c + 1}-tower`, p.x, p.z, base(p.x, p.z)) : hut(`camp-${c + 1}-hut-${i + 1}`, p.x, p.z, base(p.x, p.z), p.yaw + (side * Math.PI) / 2 + 0.3 * (hash2(i, c, 5) - 0.5), i + c * 10));
      }
    });
    const structures = own.filter((p) => !blocksRoute(p, route, 9));
    return {
      base, water: 0, structures,
      look: {
        groundGLSL: /* glsl */ `
          float a = vnoise(p.xz * .012), b = vnoise(p.xz * .07), s = 1. - n.y;
          float y = p.y / ${BAND.toFixed(1)} + (a - .5) * .34 + (b - .5) * .12, i = floor(y), f = y - i, h = hash(vec2(i, 3.));
          // Broad stripes in two oranges, each pair parted by a thin dark one.
          vec3 c = mix(vec3(.83, .33, .13), vec3(.93, .45, .17), step(.42 + .2 * h, f));
          c = mix(c, vec3(.97, .55, .23), step(.72, h) * step(.7, f));
          float line = .11 + .07 * h + .05 * (vnoise(vec2((p.x + p.z) * .05, i * 9.)) - .5);
          c = mix(c, vec3(.50, .18, .11), step(f, line));
          // Flat tops: sunny dust with patches of dry grass.
          vec3 flat_ = mix(vec3(.93, .56, .29), vec3(.86, .47, .24), step(.5, vnoise(p.xz * .03)));
          flat_ = mix(flat_, vec3(.66, .55, .26), step(.6, fbm(p.xz * .009 + 5.)) * step(.42, b));
          c = mix(c, flat_, step(s, .1 + .05 * b) * step(30., p.y));
          // River banks: pale sand, dark where it is wet.
          float bank = 1. - smoothstep(9., 14., p.y + (b - .5) * 5.);
          vec3 sand = mix(vec3(.86, .55, .36), vec3(.78, .45, .31), step(.5, vnoise(p.xz * .06)));
          sand = mix(vec3(.62, .33, .27), sand, step(1.6 + b, p.y));
          c = mix(c, sand, step(.5, bank) * step(s, .2));
          return c;`,
        water: { deep: '#14727f', mid: '#25a09a', glint: '#e6f6f0' }, sky: ['#a5dbe0', '#7cc4dc', '#5ea3d6', '#4c88c8'], cloudLight: '#ffffff', cloudDark: '#a9c6dd', wisps: 0.42, bank: 0.22, puffs: 5,
        sunDir: [0.62, 0.56, 0.3], sun: '#fff0d0', sunSize: 0.07, sunPower: 1.1, shade: '#8a4a72', fog: '#e8b795', fogNear: 2200, fogFar: 13000,
      },
      trees: [roundTree('cottonwood', ['#7f9a3a', '#a3a83c', '#5f8640', '#d0a93a'], [8, 13]), pineTree('juniper', ['#4f6b45', '#3f5f4d', '#64753f'], [5, 9]), bush('scrub', ['#8f8a42', '#a5883f', '#6d7a45'], [2.5, 5])],
      treeCell: 13,
      treeAt(x, z, h, slope) {
        if (slope > 0.16) return { chance: 0, kind: 0 };
        const w = noise2(x * 0.012, z * 0.012, S + 8), k = hash2(Math.floor(x), Math.floor(z), S + 12);
        if (h < 24) {
          // Along the banks only: the middle of the canyon stays open for flying.
          let edge = 0;
          for (const f of finders) if (f(x, z, n)) edge = edge === 0 ? n.d / n.half : Math.min(edge, n.d / n.half);
          if (edge < 0.8 || h < 1.8) return { chance: 0, kind: 0 };
          return { chance: smoothstep(0.3, 0.55, w) * 0.85, kind: k < 0.72 ? 0 : 2 };
        }
        if (h < 120) return { chance: 0.25 * w, kind: 2 };
        return { chance: 0.05 + 0.5 * smoothstep(0.5, 0.75, w), kind: k < 0.55 ? 1 : 2 };
      },
      spawn(team, i) {
        if (route.length > 1) { const e = team === 'blue', a = route[e ? 0 : route.length - 1], b = route[e ? 1 : route.length - 2]; return { x: a.x + i * 24, z: a.z, alt: a.y, yaw: Math.atan2(a.x - b.x, a.z - b.z) }; }
        const p = canyonAt(clamp(team === 'blue' ? 500 + i * 60 : CANYON.length - 500 - i * 60, 0, CANYON.length));
        return { x: p.pos.x + (i % 2 ? 30 : 0), z: p.pos.z, alt: 70, yaw: Math.atan2(-p.dir.x, -p.dir.z) + (team === 'blue' ? 0 : Math.PI) };
      },
    };
  },
};
export default def;
