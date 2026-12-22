import type { MapDef, StructureDef, StructurePlacement } from '@/contracts';
import { clamp, lerp, smoothstep } from '@/core/math';
import { fbm, hash2, noise2, ridged } from '@/core/noise';
import { barn, church, coaster, fishingBoat, group, house, jetty, lighthouse, quay, sailBoat, truck, viaduct } from '../kits/harbour';
import { arch, archFeet } from '../kits/rock';
import { roundTree } from '../kits/trees';

/**
 * Autumn islands: 14 km of water and wooded hills to 340 m, ringed by far mountains. Matches design/art/dogfight.png.
 * The places are fixed so players learn them: a sound running north to south, the village and lighthouse on its east
 * shore, the rock arch at its north end. The seed changes coasts, hills, woods, farms and boats.
 */
type Isle = [x: number, z: number, rx: number, rz: number, high: number];
const ISLES: Isle[] = [
  [2150, 1500, 1750, 2500, 330], [-2750, 500, 1500, 2000, 300], [-1100, -3300, 1500, 1150, 330], [2500, -2900, 1500, 1150, 260],
  [-1050, 2450, 620, 300, 90], [-820, 1000, 330, 210, 60], [-500, 4900, 1250, 620, 220], [-3600, 4200, 1250, 1050, 260],
  [3300, 5000, 1300, 850, 260], [5400, 900, 950, 1700, 300], [-5600, -1500, 1000, 1700, 300], [5300, -3400, 900, 1100, 260],
  [900, -5400, 1300, 750, 300], [-4100, -4700, 1100, 850, 300], [-5700, 2900, 700, 900, 220], [320, -2620, 260, 180, 70],
];
/** Steep sea rocks: x, z, spread, height. */
const ROCKS: [number, number, number, number][] = [[80, -1370, 95, 46], [455, -1660, 110, 62], [520, -1540, 60, 24], [-420, -260, 60, 22], [-360, -190, 34, 11], [-150, 1650, 46, 13], [1050, -1750, 90, 40]];
const ARCHES: [string, number, number, number, number, number, number][] = [['arch-1', 260, -1500, 0.35, 64, 58, 20], ['arch-2', -1650, 3300, 1.2, 80, 60, 22]];
/** Harbour town. Local X runs along the shore, local Z out to sea; ground and quay are built to fit. */
const TOWN = { x: 690, z: 560, yaw: -1.4 };
const LIGHT = { x: 215, z: 760 };
/** Road bridge between two headlands over the west channel. High enough to fly under. */
const BRIDGE = { x: -1010, z: 1660, yaw: 1.32, spans: 6, span: 46, high: 38 };

/** Always open water, whatever the seed does to the coasts: x, z, radius. Harbour mouth, both arches, the way up the sound. */
const OPEN: [number, number, number][] = [[330, 640, 330], [260, -1500, 210], [-1650, 3300, 230], [60, 1500, 300], [30, 2500, 330], [-60, 3500, 380], [-20, -350, 330]];

const def: MapDef = {
  id: 'islands', name: 'Autumn islands',
  create(spec) {
    const S = spec.seed, route = spec.route ?? [], clear = spec.routeWidth ?? 45, reach = clear * 4;
    const near = routeFinder(route, reach);
    const tc = Math.cos(TOWN.yaw), ts = Math.sin(TOWN.yaw);
    const bc = Math.cos(BRIDGE.yaw), bs = Math.sin(BRIDGE.yaw), half = (BRIDGE.spans * BRIDGE.span) / 2;
    // Shallow rocks for the feet of every arch, those a level brings along included.
    const feet = [...ARCHES.map(([, x, z, yaw, gap]) => ({ x, z, yaw, gap })), ...(spec.structures ?? []).filter((p) => p.def.id.startsWith('arch-')).map((p) => ({ x: p.x, z: p.z, yaw: p.yaw, gap: Number(p.def.id.split('-')[1]) }))]
      .flatMap(({ x, z, yaw, gap }) => { const [d, r] = archFeet(gap); return [-d, d].map((k) => [x + k * Math.cos(yaw), z - k * Math.sin(yaw), r, 9]); });
    const rocks = [...ROCKS, ...feet, [LIGHT.x, LIGHT.z, 78, 15]];
    const natural = (x: number, z: number): number => {
      const wx = x + 520 * (noise2(x * 0.0011, z * 0.0011, S + 90) - 0.5), wz = z + 520 * (noise2(x * 0.0011, z * 0.0011, S + 91) - 0.5);
      let f = -1, high = 0, sum = 0;
      for (const [ix, iz, rx, rz, hi] of ISLES) {
        const dx = (wx - ix) / rx, dz = (wz - iz) / rz, d2 = dx * dx + dz * dz;
        if (d2 > 3) continue;
        const v = 1 - Math.sqrt(d2), w = Math.max(0, v + 0.74) ** 2;
        if (v > f) f = v;
        high += hi * w; sum += w;
      }
      high = sum ? high / sum : 100;
      f += (fbm(wx * 0.0013 + 11.3, wz * 0.0013 - 4.7, 3, S) - 0.5) * 1.05;
      for (const [ox, oz, r] of OPEN) { const d2 = (x - ox) ** 2 + (z - oz) ** 2; if (d2 < r * r * 5.3) f = Math.min(f, Math.sqrt(d2) / r * 0.55 - 0.6); }
      let h = f * 90;
      if (f > 0) h = high * Math.min(1.1, f * 1.5) * (0.42 + 0.95 * ridged(wx * 0.0011, wz * 0.0011, 3, S + 5)) + 13 * fbm(x * 0.008, z * 0.008, 2, S + 7) * smoothstep(0, 0.12, f);
      h = clamp(h, -15 + 2 * noise2(x * 0.01, z * 0.01, S + 8), 340 + (h - 340) * 0.2);
      const far = smoothstep(6800, 9500, Math.hypot(x, z) + 1900 * (fbm(x * 0.0005, z * 0.0005, 3, S + 22) - 0.5));
      return far > 0 ? lerp(h, 240 + 760 * ridged(x * 0.00042, z * 0.00042, 4, S + 21), far) : h;
    };
    const base = (x: number, z: number): number => {
      let h = natural(x, z);
      if (Math.abs(x) < 1900 && Math.abs(z) < 2300) {
        // The town's shelf: level streets, then a slope up into the woods, and a harbour deep enough for boats.
        let dx = x - TOWN.x, dz = z - TOWN.z;
        if (dx * dx + dz * dz < 1100 * 1100) {
          const a = dx * tc - dz * ts, s = dx * ts + dz * tc;
          // Hills climb gently away from the town, so woods show behind the roofs instead of a cliff.
          h = Math.min(h, 12 + 0.42 * Math.max(0, Math.hypot(a, s + 60) - 170));
          const k = 1 - smoothstep(0.62, 1, Math.hypot(a / 330, (s + 40) / 300));
          if (k > 0) h = lerp(h, s > -7 ? lerp(2.2, -10, smoothstep(-7, 6, s)) : 2.2 + 0.075 * Math.max(0, -s - 34) + 0.0011 * Math.max(0, -s - 110) ** 2, k);
        }
        // Headlands for the road bridge, open water between them.
        dx = x - BRIDGE.x; dz = z - BRIDGE.z;
        if (dx * dx + dz * dz < 420 * 420) {
          const a = Math.abs(dx * bc - dz * bs), s = Math.abs(dx * bs + dz * bc);
          if (s < 130) {
            const k = 1 - smoothstep(60, 130, s);
            if (a < half) h = lerp(h, Math.min(h, lerp(-11, BRIDGE.high, smoothstep(half - 34, half, a))), k);
            h = Math.max(h, lerp(-15, BRIDGE.high + 0.3, 1 - smoothstep(34, 125, Math.hypot(Math.max(0, half + 22 - a, a - half - 60), s))));
          }
        }
      }
      for (const [rx, rz, r, hi] of rocks) {
        const dx = x - rx, dz = z - rz, d2 = dx * dx + dz * dz;
        if (d2 < r * r) { const u = Math.sqrt(d2) / r + 0.3 * (noise2(x * 0.045, z * 0.045, S + 31) - 0.5); h = Math.max(h, lerp(-15, hi, 1 - smoothstep(0.28, 0.92, u))); }
      }
      // Keep a course flyable: press the ground down near the line.
      const n = near(x, z);
      if (n) h = Math.min(h, n.y - 34 + smoothstep(clear, reach, n.d) * 380);
      return h;
    };

    /* ------------------------------------------------ things that stand on it */
    const structures: StructurePlacement[] = [], bare: { x: number; z: number; r: number }[] = [];
    const add = (id: string, d: StructureDef, x: number, y: number, z: number, yaw: number) => {
      let r = 0, top = 0;
      for (const b of d.blocks) { r = Math.max(r, Math.hypot(b.pos[0], b.pos[2])); top = Math.max(top, b.pos[1] + b.size[1] / 2); }
      const n = near(x, z);
      if (n && n.d < r + 22 && n.y < y + top + 25) {
        // A course may go through an arch, never into anything else.
        if (!d.id.startsWith('arch-') || n.d > 12 || Math.abs(n.dx * Math.cos(yaw) - n.dz * Math.sin(yaw)) > 0.45) return;
      }
      structures.push({ id, def: d, x, y, z, yaw });
    };
    for (const [id, x, z, yaw, gap, rise, deep] of ARCHES) { add(id, arch(gap, rise, deep), x, 0, z, yaw); bare.push({ x, z, r: gap / 2 + 60 }); }
    add('lighthouse', lighthouse(), LIGHT.x, base(LIGHT.x, LIGHT.z), LIGHT.z, TOWN.yaw);
    bare.push({ x: LIGHT.x, z: LIGHT.z, r: 80 });
    add('bridge-1', viaduct(BRIDGE.spans, BRIDGE.span, BRIDGE.high), BRIDGE.x, 0, BRIDGE.z, BRIDGE.yaw);
    for (const k of [-1, 1]) bare.push({ x: BRIDGE.x + k * half * bc, z: BRIDGE.z - k * half * bs, r: 34 });

    /** From the town's own axes to the world. */
    const town = (id: string, d: StructureDef, a: number, s: number, y: number | null, turn = 0) => {
      const x = TOWN.x + a * tc + s * ts, z = TOWN.z - a * ts + s * tc;
      const g = base(x, z);
      // A course can flood the shelf: then that street is not there.
      if (y === null && g < 1.5) return;
      add(id, d, x, y ?? g, z, TOWN.yaw + turn);
    };
    town('quay', quay(204), 0, 0, 0);
    town('jetty-1', jetty(66), -62, 0, 0); town('jetty-2', jetty(90, 5), 12, 0, 0); town('jetty-3', jetty(54), 78, 0, 0);
    let n = 0;
    for (const [s, from, count, gap] of [[-26, -96, 4, 15], [-26, -28, 4, 15], [-26, 42, 4, 15], [-58, -104, 4, 16], [-58, 52, 4, 16], [-92, -92, 3, 19], [-92, 58, 3, 18], [-124, -52, 3, 20], [-128, 22, 3, 21]] as const) {
      const parts = Array.from({ length: count }, (_, i) => ({ def: house(S * 13 + n * 7 + i, s === -26 && i === 1 ? 3 : 0), x: (i - (count - 1) / 2) * gap, z: (hash2(n, i, S + 40) - 0.5) * 4 }));
      town(`village-${++n}`, group(`row-${S}-${n}`, parts), from + ((count - 1) * gap) / 2, s, null);
    }
    town('church', church(), -8, -78, null);
    town('shed-1', barn(S), -128, -24, null); town('shed-2', barn(S + 1), 122, -24, null);
    town('truck-1', truck(1), -40, -13, 2.4, 1.5); town('truck-2', truck(2), 34, -13, 2.4, -1.6); town('truck-3', truck(3), 104, -42, null, 1.4);
    bare.push({ x: TOWN.x - 62 * ts, z: TOWN.z - 62 * tc, r: 150 });
    town('boat-1', fishingBoat(1), -54, 30, 0, 0.05); town('boat-2', fishingBoat(2), -70, 48, 0, Math.PI); town('boat-3', sailBoat(1), 22, 36, 0, 0.06);
    town('boat-4', fishingBoat(4), 4, 62, 0, Math.PI - 0.05); town('boat-5', sailBoat(2), 86, 28, 0, -0.04); town('boat-6', coaster(S), 27, 78, 0, 0.03);

    // Boats out on the water and farms on the gentle ground, found by trying spots in a fixed order.
    const apart = (x: number, z: number, d: number) => structures.every((p) => Math.hypot(p.x - x, p.z - z) > d);
    const spot = (i: number, k: number, r: number, cz = 0): [number, number] => [(hash2(i, k, S + 50) - 0.5) * 2 * r, cz + (hash2(i, k, S + 51) - 0.5) * 2 * r];
    for (let i = 0, k = 7; i < 400 && k <= 18; i++) {
      const [x, z] = spot(i, 1, k < 13 ? 2300 : 5200);
      if ([[0, 0], [70, 0], [-70, 0], [0, 70], [0, -70]].some(([a, b]) => base(x + a, z + b) > -5) || !apart(x, z, 330)) continue;
      const d = k % 4 === 0 ? coaster(S + k) : k % 2 ? sailBoat(S + k) : fishingBoat(S + k), had = structures.length;
      add(`boat-${k}`, d, x, 0, z, hash2(i, 2, S + 52) * 6.283);
      if (structures.length > had) k++;
    }
    for (let i = 0, k = 1; i < 1600 && k <= 9; i++) {
      const [x, z] = spot(i, 3, k < 6 ? 2600 : 5000), h = base(x, z);
      if (h < 6 || h > 90 || [[26, 0], [-26, 0], [0, 26], [0, -26]].some(([a, b]) => Math.abs(base(x + a, z + b) - h) > 4.4) || !apart(x, z, 520)) continue;
      const yaw = hash2(i, 4, S + 53) * 6.283, c = Math.cos(yaw), s = Math.sin(yaw);
      const at = (px: number, pz: number) => base(x + px * c + pz * s, z - px * s + pz * c) - h;
      const had = structures.length;
      add(`farm-${k}`, group(`farm-${S}-${k}`, [{ def: house(S + k * 3), x: -14, y: at(-14, 0), z: 0 }, { def: barn(S + k), x: 12, y: at(12, -6), z: -6, turn: 1 }, { def: truck(k), x: -2, y: at(-2, 12), z: 12 }]), x, h, z, yaw);
      if (structures.length > had) { bare.push({ x, z, r: 36 }); k++; }
    }

    const field = (o: { x: number; z: number; r: number }) => `distance(p.xz, vec2(${o.x.toFixed(1)}, ${o.z.toFixed(1)})) / ${o.r.toFixed(1)}`;
    const streets = { x: TOWN.x - 56 * ts, z: TOWN.z - 56 * tc, r: 150 };
    return {
      base, water: 0,
      look: {
        groundGLSL: /* glsl */ `
          float a = fbm(p.xz * .012), b = vnoise(p.xz * .11), s = 1. - n.y;
          vec3 c = mix(vec3(.55, .49, .24), vec3(.72, .60, .27), smoothstep(.38, .62, a));
          c = mix(c, vec3(.42, .43, .23), step(.63, a * .7 + b * .3));
          c *= .93 + .12 * step(.5, b);
          float town = ${field(streets)} + (b - .5) * .16;
          c = mix(c, vec3(.74, .62, .47) * (.94 + .1 * step(.5, vnoise(p.xz * .5))), step(town, .86) * step(p.y, 14.));
          vec3 rock = mix(vec3(.52, .40, .42), vec3(.66, .52, .47), step(.5, fbm(vec2(p.x + p.z, p.y * 3.) * .03)));
          c = mix(c, rock, smoothstep(.2, .3, s + (b - .5) * .1));
          // Beyond the planted trees, paint their crowns on the slopes so woods run on to the horizon.
          float d = distance(p, cameraPosition), w = smoothstep(.39, .44, fbm(p.xz * .0045 + 3.)) * step(s, .32) * step(6., p.y) * smoothstep(1500., 2200., d) * (1. - step(420., p.y));
          vec2 cell = floor(p.xz / 13.); float h = hash(cell);
          vec3 leaf = h < .3 ? vec3(.86, .45, .16) : h < .55 ? vec3(.72, .20, .17) : h < .8 ? vec3(.89, .62, .20) : vec3(.55, .32, .24);
          c = mix(c, leaf * (.7 + .4 * vnoise(p.xz * .2)), w * step(.25, hash(cell + 9.)));
          c = mix(c, mix(rock, vec3(.78, .66, .66), step(.55, fbm(p.xz * .004))), smoothstep(380., 560., p.y));
          c = mix(vec3(.86, .74, .47), c, smoothstep(1.2, 4., p.y + b * 2.));
          return c;`,
        water: { deep: '#22356e', mid: '#2f6f8c', glint: '#fff0cf' },
        sky: ['#f7c78a', '#e2a493', '#b880a4', '#7d6596'], cloudLight: '#ffe9bd', cloudDark: '#8672a8', wisps: 0.62, bank: 0.62, puffs: 26,
        sunDir: [-0.62, 0.36, -0.6], sun: '#ffe3ae', sunSize: 0.105, sunPower: 1.12, shade: '#6c5c96', fog: '#d3a59c', fogNear: 1800, fogFar: 12500,
      },
      trees: [
        roundTree('maple', ['#d9552b', '#e88a2c', '#efb13a', '#c23a2c', '#a92b30', '#e07a28', '#e6a033'], [12, 20]),
        roundTree('oak', ['#8a6248', '#8f3a34', '#d59a35'], [13, 21]),
        roundTree('evergreen', ['#33504f', '#3f5f4d'], [11, 17]),
      ],
      treeCell: 13.5,
      treeAt(x, z, h, slope) {
        if (h < 4.5 || h > 330 || slope > 0.3) return { chance: 0, kind: 0 };
        for (const o of bare) { const dx = x - o.x, dz = z - o.z; if (dx * dx + dz * dz < o.r * o.r) return { chance: 0, kind: 0 }; }
        // Thickest along the sound, where most of the flying is.
        const wood = fbm(x * 0.0045 + 3, z * 0.0045 + 3, 3, S + 60) + 0.13 * (1 - smoothstep(900, 2000, Math.abs(x))), k = noise2(x * 0.02, z * 0.02, S + 61);
        return { chance: smoothstep(0.34, 0.47, wood) * 0.92 + 0.03, kind: k > 0.86 ? 2 : k < 0.24 ? 1 : 0 };
      },
      structures,
      spawn: (team, i) => (team === 'blue' ? { x: i * 60 - 180, z: 3600 + i * 40, alt: 260, yaw: 0 } : { x: i * 60 - 180, z: -3600 - i * 40, alt: 260, yaw: Math.PI }),
    };
  },
};
export default def;

/** Nearest point of a course (open: repeat the first point to close a lap), looked up through a grid because the ground asks this tens of thousands of times a second. */
function routeFinder(route: { x: number; y: number; z: number }[], reach: number) {
  type Leg = { x: number; y: number; z: number; dx: number; dy: number; dz: number; l2: number };
  const CELL = 256, grid = new Map<number, Leg[]>(), key = (i: number, j: number) => (i + 32768) * 65536 + j + 32768, legs: Leg[] = [];
  for (let i = 0; i + 1 < route.length; i++) {
    const a = route[i], b = route[i + 1], dx = b.x - a.x, dz = b.z - a.z;
    legs.push({ x: a.x, y: a.y, z: a.z, dx, dy: b.y - a.y, dz, l2: dx * dx + dz * dz || 1 });
  }
  for (const l of legs) {
    const n = Math.ceil(Math.sqrt(l.l2) / 128), seen = new Set<number>();
    for (let k = 0; k <= n; k++) {
      const x = l.x + (l.dx * k) / (n || 1), z = l.z + (l.dz * k) / (n || 1), r = reach + 130;
      for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const q = key(i, j);
        if (seen.has(q)) continue;
        seen.add(q);
        const list = grid.get(q);
        if (list) list.push(l); else grid.set(q, [l]);
      }
    }
  }
  const out = { d: 0, y: 0, dx: 0, dz: 0 };
  /** Null when no part of the course is within reach. dx, dz is the way it runs. */
  return (x: number, z: number): typeof out | null => {
    if (!grid.size) return null;
    const list = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return null;
    let best = reach * reach, hit = false;
    for (const l of list) {
      const t = clamp(((x - l.x) * l.dx + (z - l.z) * l.dz) / l.l2, 0, 1), px = x - l.x - l.dx * t, pz = z - l.z - l.dz * t, d2 = px * px + pz * pz;
      if (d2 < best) { best = d2; hit = true; const n = Math.sqrt(l.l2); out.d = Math.sqrt(d2); out.y = l.y + l.dy * t; out.dx = l.dx / n; out.dz = l.dz / n; }
    }
    return hit ? out : null;
  };
}
