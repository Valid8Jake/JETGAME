import type { MapDef, StructurePlacement } from '@/contracts';
import { clamp, lerp, smoothstep } from '@/core/math';
import { fbm, noise2, ridged } from '@/core/noise';
import { BOATS, BOWL, CARRIER, CATAPULTS, CROSSINGS, DAM, DAM_COLUMNS, GUNS, HALL, HARBOUR_LAMP, LANDING, ORRIN, RADARS, RIVER_DEPTH, RIVER_PATH, SAMS, VALLEY_PATH, WIRES } from '@/strike/site';
import { carrier, landingStrip } from '../kits/carrier';
import { dam, hall, jammer } from '../kits/dam';
import { boats, church, gunPost, hamlet, iceArch, launcher, lighthouse, pier, radar, railBridge } from '../kits/kessa';
import { pineTree } from '../kits/trees';

interface Seg { ax: number; az: number; dx: number; dz: number; l2: number; y0: number; y1: number; w0: number; w1: number }
/** How far the valley shapes the land, and how near a second stretch must be to blend in. */
const REACH = 1150, BLEND = 130, CAP = 420, BIN = 160;
interface Near { d: number; bed: number; half: number; cap: number }

/** Distance to a long winding line, fast: each square of the map remembers the few pieces that can matter there. */
function valley(line: { x: number; y: number; z: number; half: number }[]) {
  const segs: Seg[] = [], bins = new Map<number, Seg[]>(), none: Seg[] = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 160));
    for (let k = 0; k < n; k++) {
      const s = k / n, e = (k + 1) / n, ax = lerp(a.x, b.x, s), az = lerp(a.z, b.z, s), dx = (b.x - a.x) / n, dz = (b.z - a.z) / n;
      segs.push({ ax, az, dx, dz, l2: dx * dx + dz * dz || 1, y0: lerp(a.y, b.y, s), y1: lerp(a.y, b.y, e), w0: lerp(a.half, b.half, s), w1: lerp(a.half, b.half, e) });
    }
  }
  const along = (g: Seg, x: number, z: number) => clamp(((x - g.ax) * g.dx + (z - g.az) * g.dz) / g.l2, 0, 1);
  const dist = (g: Seg, x: number, z: number, t: number) => Math.hypot(x - g.ax - g.dx * t, z - g.az - g.dz * t);
  const out: Near = { d: 1e9, bed: 0, half: 0, cap: 1e9 }, ds = new Float64Array(4096), ts = new Float64Array(4096);
  /** The answer is reused by the next call. */
  return (x: number, z: number): Near => {
    const i = Math.floor(x / BIN), j = Math.floor(z / BIN), k = (i + 32768) * 65536 + (j + 32768);
    let list = bins.get(k);
    if (!list) {
      const cx = (i + 0.5) * BIN, cz = (j + 0.5) * BIN, all = segs.map((g) => dist(g, cx, cz, along(g, cx, cz)));
      let min = 1e9;
      for (const v of all) min = Math.min(min, v);
      list = min > REACH + BIN ? none : segs.filter((_, n) => all[n] < min + BIN * 1.42 + CAP);
      bins.set(k, list);
    }
    out.d = 1e9; out.cap = 1e9;
    for (let n = 0; n < list.length; n++) { ts[n] = along(list[n], x, z); ds[n] = dist(list[n], x, z, ts[n]); if (ds[n] < out.d) out.d = ds[n]; }
    let sum = 0, bed = 0, half = 0;
    for (let n = 0; n < list.length; n++) {
      const far = ds[n] - out.d;
      if (far > CAP) continue;
      const g = list[n], y = g.y0 + (g.y1 - g.y0) * ts[n], w = g.w0 + (g.w1 - g.w0) * ts[n];
      // Never let another stretch's ground stand in this one's way.
      out.cap = Math.min(out.cap, y + 4 + 2.6 * Math.max(0, ds[n] - w));
      if (far < BLEND) { const q = (1 - far / BLEND) ** 2; sum += q; bed += y * q; half += w * q; }
    }
    if (sum) { out.bed = bed / sum; out.half = half / sum; }
    return out;
  };
}
const f1 = (n: number) => n.toFixed(1);

/**
 * The Kessa range: sea to the south (+Z), a coast, and a gorge cut through high snow mountains.
 * With the strike's route, or none, it is the mission's world with the dam, bridges, town and ships.
 * With any other route it cuts a clear valley along that route and builds nothing.
 */
const def: MapDef = {
  id: 'snow', name: 'Kessa range',
  create(spec) {
    const S = spec.seed, asked = spec.route ?? [], last = asked[asked.length - 1], end = RIVER_PATH[RIVER_PATH.length - 1];
    const kessa = asked.length < 2 || Math.hypot(last.x - end.x, last.z - end.z) < 1;
    /** Half-width of the gorge floor: a wide mouth, a bowl before the dam, a throat at the dam, a broad lake behind. */
    const width = (z: number) => 88 + 210 * smoothstep(2300, 3300, z) + (BOWL.radius - 78) * smoothstep(-4080, -4500, z) * smoothstep(-5130, -4860, z) - 20 * smoothstep(-4900, -5130, z) + 190 * smoothstep(-5260, -5800, z);
    const line = kessa ? VALLEY_PATH.map((p) => ({ x: p.x, y: p.y - RIVER_DEPTH, z: p.z, half: width(p.z) })) : asked.map((p) => ({ x: p.x, y: p.y - RIVER_DEPTH, z: p.z, half: spec.routeWidth ?? 70 }));
    const near = valley(line);

    const wild = (x: number, z: number): number => {
      const inland = smoothstep(2900, -300, z + 700 * (noise2(x * 0.0007, 3, S) - 0.5));
      // Turned and bent, so the noise's square grid never shows in the ridges.
      const px = 0.8 * x + 0.6 * z, pz = 0.8 * z - 0.6 * x, wx = px + 900 * (noise2(px * 0.0006, pz * 0.0006, S + 40) - 0.5), wz = pz + 900 * (noise2(px * 0.0006, pz * 0.0006, S + 41) - 0.5);
      let h = -5;
      if (inland > 0) {
        const r = ridged(wx * 0.00054, wz * 0.00054, 5, S);
        h = -5 + inland * (130 + r * (420 + 1150 * r) + 26 * fbm(x * 0.006, z * 0.006, 3, S + 3));
      }
      // Bare rocks out in the bay, well off the ships' line.
      if (inland < 0.2 && z < 7600) {
        const off = smoothstep(700, 1300, Math.abs(x)) * smoothstep(7600, 6400, z);
        if (off > 0) h = Math.max(h, -5 + off * 330 * Math.max(0, fbm(wx * 0.0016, wz * 0.0016, 3, S + 70) - 0.64));
      }
      // The line of the walls, higher than the wild land beside the river, so the gorge is always a gorge.
      const n = near(x, z);
      if (n.d > REACH) return h;
      const lift = 1 - smoothstep(420, REACH, n.d);
      h += 240 * lift * inland;
      // Ribs and gullies push the wall back, never forward into the clear strip.
      const rib = ridged(x * 0.0042, z * 0.0042, 3, S + 12), small = noise2(x * 0.021, z * 0.021, S + 13);
      const out = n.d - n.half, push = Math.max(0, out - (70 * rib + 16 * small) * smoothstep(0, 60, out) * (kessa ? smoothstep(60, 420, Math.hypot(x - DAM.x, z - DAM.z)) : 1));
      const wall = 250 * smoothstep(-6, 190, push) + 0.62 * Math.max(0, push - 120) + 1800 * smoothstep(600, REACH, n.d) + 14 * smoothstep(0, 40, push) * small;
      const drift = 2.2 * noise2(x * 0.013, z * 0.013, S + 14) * smoothstep(20, 70, n.d);
      return Math.min(h, n.bed + wall + drift, n.cap);
    };

    /** Level ground for things that stand on it. */
    const pads: { x: number; z: number; r: number; y: number }[] = [];
    const base = (x: number, z: number): number => {
      let h = wild(x, z);
      for (const p of pads) {
        const dx = x - p.x, dz = z - p.z, d2 = dx * dx + dz * dz, e = p.r * 1.9;
        if (d2 < e * e) h = lerp(p.y, h, smoothstep(p.r, e, Math.sqrt(d2)));
      }
      return h;
    };
    const structures: StructurePlacement[] = [];
    if (kessa) {
      const put = (id: string, d: StructurePlacement['def'], x: number, y: number, z: number, yaw = 0) => structures.push({ id, def: d, x, y, z, yaw });
      /** Ground in a structure's own axes. */
      const local = (x: number, y: number, z: number, yaw = 0) => { const c = Math.cos(yaw), s = Math.sin(yaw); return (a: number, b: number) => base(x + a * c + b * s, z - a * s + b * c) - y; };
      const facing = (x: number, z: number) => { let b = RIVER_PATH[0]; for (const p of RIVER_PATH) if (Math.hypot(p.x - x, p.z - z) < Math.hypot(b.x - x, b.z - z)) b = p; return Math.atan2(b.x - x, b.z - z); };
      const flat = (x: number, z: number, r: number, y = wild(x, z)) => { pads.push({ x, z, r, y }); return y; };
      const siteY = [...RADARS, ...SAMS].map((p) => flat(p.x, p.z, 15)), gunY = GUNS.map((p) => flat(p.x, p.z, 11, DAM.top + 1));
      flat(ORRIN.x, ORRIN.z, ORRIN.radius, ORRIN.ground); flat(HARBOUR_LAMP.x, HARBOUR_LAMP.z, 16, 5);

      put('dam', dam(local(DAM.x, DAM.base, DAM.z), DAM_COLUMNS.half, DAM_COLUMNS.pitch, DAM_COLUMNS.lakeTop - DAM.base), DAM.x, DAM.base, DAM.z, DAM.yaw);
      put('hall', hall(), HALL.x, DAM.base + 1, HALL.z, HALL.yaw);
      put('jammer', jammer(), HALL.x + 96, base(HALL.x + 96, HALL.z + 70), HALL.z + 70);
      GUNS.forEach((p, i) => put(`gun-${i + 1}`, gunPost(`gun-${i + 1}`), p.x, gunY[i], p.z));
      RADARS.forEach((p, i) => put(`radar-${i + 1}`, radar(`radar-${i + 1}`), p.x, siteY[i], p.z, facing(p.x, p.z)));
      SAMS.forEach((p, i) => put(`sam-${i + 1}`, launcher(`sam-${i + 1}`), p.x, siteY[i + RADARS.length], p.z, facing(p.x, p.z)));
      for (const c of CROSSINGS) {
        const p = RIVER_PATH[c.at], a = RIVER_PATH[c.at - 1], b = RIVER_PATH[c.at + 1], y = p.y - RIVER_DEPTH, yaw = Math.atan2(a.x - b.x, a.z - b.z), floor = local(p.x, y, p.z, yaw);
        put(c.id, c.id === 'ice-arch' ? iceArch(floor, 128, c.clear) : railBridge(c.id, floor, c.clear, 92, c.id === 'bridge-1', c.id === 'bridge-2'), p.x, y, p.z, yaw);
      }
      put('carrier', carrier(CARRIER, CATAPULTS.map((c) => ({ x: c.x - CARRIER.x, z: c.z - CARRIER.z, endZ: c.endZ - CARRIER.z }))), CARRIER.x, 0, CARRIER.z, CARRIER.yaw);
      put('strip', landingStrip({ deck: CARRIER.deck, halfWidth: LANDING.halfWidth, length: LANDING.length, wires: WIRES }), LANDING.x, 0, LANDING.z, LANDING.yaw);
      BOATS.forEach((p, i) => put(`boat-${i + 1}`, boats(i + 1), p.x, 0, p.z));
      const homes: [number, number, number][] = [[-110, -70, 0.2], [0, -95, -0.1], [-120, 30, 0.35], [-10, 0, 0.1], [95, -40, -0.3], [90, 60, -0.2]];
      homes.forEach(([x, z, yaw], i) => put(`orrin-${i + 1}`, hamlet(`orrin-${i + 1}`, local(ORRIN.x + x, ORRIN.ground, ORRIN.z + z, yaw), 6, i + 1), ORRIN.x + x, ORRIN.ground, ORRIN.z + z, yaw));
      put('church', church(), ORRIN.x - 50, base(ORRIN.x - 50, ORRIN.z + 95), ORRIN.z + 95, 0.15);
      let shore = ORRIN.z + 100; while (base(ORRIN.x + 40, shore) > 1.5 && shore < 3600) shore += 4;
      put('pier', pier(110), ORRIN.x + 40, 0, shore - 10);
      put('lighthouse', lighthouse(HARBOUR_LAMP.y - 5), HARBOUR_LAMP.x, 5, HARBOUR_LAMP.z);
    }

    // Painted ice follows the same line, but only where the bed is nearly level.
    const flats = line.filter((_, i) => i % Math.ceil(line.length / 90) === 0 || i === line.length - 1);
    const ice = flats.slice(1).map((b, i) => ({ a: flats[i], b })).filter(({ a, b }) => Math.abs(a.y - b.y) < 0.05 * Math.hypot(a.x - b.x, a.z - b.z) && Math.max(a.y, b.y) < 260);
    const iceTop = Math.max(0, ...ice.map(({ a, b }) => Math.max(a.y, b.y))) + 6;
    const homesNear = kessa ? `if (distance(p.xz, vec2(${f1(ORRIN.x)}, ${f1(ORRIN.z)})) < ${f1(ORRIN.radius)}) snow = mix(snow, vec3(.72, .70, .76), step(.62, fbm(p.xz * .06)));` : '';
    return {
      base, water: 0,
      look: {
        groundGLSL: /* glsl */ `
          float s = 1. - n.y, b = fbm(p.xz * .018), e = vnoise(p.xz * .13);
          vec3 snow = mix(vec3(.95, .95, .97), vec3(.80, .87, .97), smoothstep(.46, .6, b));
          snow = mix(snow, vec3(.70, .79, .94), step(.66, b * .8 + e * .2));
          ${homesNear}
          // Rock runs down the slope in long streaks, with snow caught between them.
          float u = abs(n.x) > abs(n.z) ? p.z : p.x;
          float run = fbm(vec2(u * .055 + vnoise(p.xz * .01) * 3., p.y * .009 + 4.)), fine = vnoise(vec2(u * .21, p.y * .03));
          vec3 rock = mix(vec3(.33, .31, .40), vec3(.50, .47, .52), step(.45, run)); rock = mix(rock, vec3(.68, .62, .60), step(.62, run * .75 + fine * .25));
          float bare = smoothstep(.20, .34, s + (run - .5) * .30 + (b - .5) * .22);
          vec3 c = mix(snow, rock, bare);
          ${ice.length ? `
          if (s < .1 && p.y < ${f1(iceTop)}) {
            const vec4 L[${ice.length}] = vec4[${ice.length}](${ice.map(({ a, b }) => `vec4(${f1(a.x)},${f1(a.z)},${f1(b.x - a.x)},${f1(b.z - a.z)})`).join(',')});
            float d = 1e9;
            for (int i = 0; i < ${ice.length}; i++) { vec2 q = p.xz - L[i].xy; d = min(d, length(q - L[i].zw * clamp(dot(q, L[i].zw) / dot(L[i].zw, L[i].zw), 0., 1.))); }
            float edge = d - 30. - 30. * vnoise(p.xz * .008) - 9. * vnoise(p.xz * .05);
            if (edge < 0.) {
              // Clear ice over dark water, dusted with snow, crossed by pale cracks.
              float dust = fbm(p.xz * .021 + 9.);
              vec3 w = mix(vec3(.17, .40, .55), vec3(.13, .30, .48), step(.5, vnoise(p.xz * .03)));
              vec2 g = p.xz * .02 + vec2(vnoise(p.xz * .035), vnoise(p.xz * .035 + 7.)) * 1.3; vec2 k = abs(fract(g) - .5);
              w = mix(w, vec3(.72, .86, .94), step(.478, max(k.x, k.y)));
              w = mix(w, vec3(.62, .78, .92), step(.52, dust)); w = mix(w, snow, step(.60, dust));
              c = mix(w, vec3(.88, .94, .99), step(-3., edge));
            }
          }` : ''}
          // Woods on slopes too far off to have real trees.
          float far = distance(p, cameraPosition), wood = smoothstep(.5, .54, fbm(p.xz * .004)) * step(s, .27) * step(7., p.y) * (1. - step(470., p.y)) * smoothstep(1600., 2250., far);
          c = mix(c, vec3(.16, .29, .36), wood * step(.45, hash(floor(p.xz / 14.))));
          return mix(vec3(.55, .55, .66), c, smoothstep(.6, 2.5, p.y + e * 1.5));`,
        water: { deep: '#1d2f66', mid: '#2b6289', glint: '#fff3dd' },
        sky: ['#f3d3b4', '#a9c0da', '#5f93c4', '#3c64a6'], cloudLight: '#fff4e2', cloudDark: '#8fa3cf', wisps: 0.58, bank: 0.5, puffs: 12,
        sunDir: [-0.66, 0.5, 0.42], sun: '#fff0cd', sunSize: 0.075, sunPower: 1.06, shade: '#5674c4', fog: '#b2c2de', fogNear: 2200, fogFar: 13500,
      },
      trees: [
        pineTree('fir', ['#1f3f4c', '#28505a', '#18343f', '#2c5a58'], [11, 21]),
        pineTree('snowy fir', ['#8fb0cc', '#b8cde2', '#5c8090'], [9, 16]),
      ],
      treeCell: 12.5,
      treeAt(x, z, h, slope) {
        if (h < 6 || h > 520 || slope > 0.27) return { chance: 0, kind: 0 };
        const wood = smoothstep(0.45, 0.58, fbm(x * 0.0052, z * 0.0052, 3, S + 9));
        if (!wood && slope > 0.1) return { chance: 0, kind: 0 };
        // Off the ice and out of the way of low jets, off the work yards and out of the streets.
        const n = near(x, z);
        if (n.d < n.half * 0.82) return { chance: 0, kind: 0 };
        for (const p of pads) if ((x - p.x) ** 2 + (z - p.z) ** 2 < p.r * p.r * 1.3) return { chance: 0, kind: 0 };
        if (kessa && z < DAM.z + 130 && z > DAM.z - 60 && Math.abs(x - DAM.x) < 220) return { chance: 0, kind: 0 };
        return { chance: wood * 0.88 + 0.03, kind: noise2(x * 0.03, z * 0.03, S + 8) > 0.72 ? 1 : 0 };
      },
      structures,
      spawn: (team, i) => (team === 'blue' ? { x: i * 60, z: 5600 + i * 60, alt: 180, yaw: 0 } : { x: BOWL.x + i * 60, z: BOWL.z, alt: 520, yaw: Math.PI }),
    };
  },
};
export default def;
