import type { MapDef, StructureDef, StructurePlacement } from '@/contracts';
import { clamp, lerp, smoothstep } from '@/core/math';
import { fbm, hash2, noise2, ridged } from '@/core/noise';
import { bush } from '../kits/trees';
import { frontDoor, house, innerDoor } from './house';
import { palm } from './palm';
import { furniture } from './rooms';
import { GATE, HOUSE, SITE, TOWERS, valleyX, WALL, YARD } from './site';
import { aqueduct, barrier, carport, corner, crates, drums, gate, heap, hut, lampPost, lodge, outerWall, pole, shed, tower, truck, windTower } from './yard';
export { SITE, LAMPS, roomAt } from './site';

const AQUEDUCT = 1700;
/** Garden beds inside the walls: a palm in every slot, well away from where people walk. */
const BEDS = [[-62, -30, -50, -18], [44, 28, 60, 40], [28, -56, 46, -48], [-30, 52, -10, 58]];
/** Metres outside the wall; below 0 is inside. */
function outside(x: number, z: number): number {
  let m = -1e9;
  for (let i = 0; i < WALL.length; i++) { const [ax, az] = WALL[i], [bx, bz] = WALL[(i + 1) % WALL.length], l = Math.hypot(bx - ax, bz - az); m = Math.max(m, ((x - ax) * (bz - az) - (z - az) * (bx - ax)) / l * -1); }
  return m;
}
/** The raid: a winding desert valley at sundown with the walled salt works, Saltpan Nine, at its head. */
const def: MapDef = {
  id: 'compound', name: 'Saltpan Nine',
  create(spec) {
    const S = spec.seed, route = spec.route ?? [], width = spec.routeWidth ?? 40;
    /** How far a spot is up the valley side: 0 on the floor. */
    const side = (x: number, z: number) => {
      const bowl = Math.hypot(x, z * 0.9) - 430;
      if (z < 200) return bowl;
      const e = 8, slope = (valleyX(z + e) - valleyX(z - e)) / (2 * e), along = (Math.abs(x - valleyX(z)) - lerp(300, 105, smoothstep(300, 900, z))) / Math.hypot(1, slope);
      return Math.min(bowl, along);
    };
    const base = (x: number, z: number): number => {
      const o = Math.abs(x) < 70 && Math.abs(z) < 62 ? -1 : outside(x, z);
      if (o < 6) return YARD;
      const w = side(x, z), warp = (noise2(x * 0.006, z * 0.006, S + 1) - 0.5) * 90, u = Math.max(0, w + warp * smoothstep(0, 80, w) - 0);
      // Dunes on the floor, then a stony foot, then real mountains further off.
      let h = YARD + 1 + lerp(0.18, 1, smoothstep(330, 520, Math.hypot(x, z - 120))) * 7 * (noise2(x * 0.009, z * 0.009, S + 2) - 0.45) + 2.2 * (noise2(x * 0.033, z * 0.033, S + 3) - 0.5);
      if (u > 0) {
        const r = ridged(x * 0.0011 + 3, z * 0.0011, 4, S + 4), f = fbm(x * 0.012, z * 0.012, 2, S + 5);
        h += smoothstep(0, 260, u) * (70 + 75 * r) + smoothstep(120, 1500, u) * (90 + 620 * r * r) + smoothstep(10, 120, u) * 26 * (f - 0.4);
      }
      for (let i = 0; i < route.length - 1; i++) {
        const a = route[i], b = route[i + 1], dx = b.x - a.x, dz = b.z - a.z, k = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = Math.hypot(x - a.x - dx * k, z - a.z - dz * k);
        if (d < width + 160) h = Math.min(h, Math.max(YARD, lerp(a.y, b.y, k) - 24) + smoothstep(width, width + 160, d) * 260);
      }
      return lerp(YARD, h, smoothstep(6, 60, o));
    };

    const structures: StructurePlacement[] = [];
    const add = (id: string, d: StructureDef, x: number, z: number, yaw = 0, y = YARD) => structures.push({ id, def: d, x, y, z, yaw });
    const { x: hx, z: hz } = HOUSE;
    add('house', house(), hx, hz);
    for (const f of furniture()) add(f.id, f, hx, hz);
    for (const d of SITE.doors) add(d.structure, d.id === 'front' ? frontDoor() : innerDoor(), d.x, d.z, d.yaw, d.y);
    WALL.forEach(([ax, az], i) => {
      const [bx, bz] = WALL[(i + 1) % WALL.length], yaw = Math.atan2(-(bz - az), bx - ax);
      const run = (n: string, x0: number, z0: number, x1: number, z1: number) => add(`wall-${n}`, outerWall(Math.hypot(x1 - x0, z1 - z0), 60 + i), (x0 + x1) / 2, (z0 + z1) / 2, yaw);
      if (i === 0) { run('1a', ax, az, GATE.x0, GATE.z); run('1b', GATE.x1, GATE.z, bx, bz); } else run(`${i + 1}`, ax, az, bx, bz);
      add(`corner-${i + 1}`, corner(), ax, az, yaw);
    });
    add('gate', gate(), (GATE.x0 + GATE.x1) / 2, GATE.z);
    for (const t of TOWERS) add(t.id, tower(), t.x, t.z);
    add('lodge', lodge(18, 9, 3), -49, 2, Math.PI / 2);
    add('cookhouse', lodge(11, 7, 7), -27, -52);
    add('carport', carport(), 52, 4);
    add('wind-tower', windTower(), -43, -40);
    // Cover between the pad and the front door, matching SITE.cover.
    [[-9.5, 14, 1], [9, 13.8, 2], [-27, 9, 3], [30, 13, 5], [-11, -15.8, 6], [13.5, -17.2, 9], [29, -30, 8], [-25, 38, 11], [31, 44, 4]].forEach(([x, z, s], i) => add(`crates-${i + 1}`, crates(s), x, z));
    [[1.2, -1], [-18, 0], [18, 16]].forEach(([x, z], i) => add(`barrier-${i + 1}`, barrier(), x, z));
    [[24, -17, 1], [-31, -20, 2], [44, 20, 3], [-42, 9.6, 4], [36, -44, 5]].forEach(([x, z, s], i) => add(`drums-${i + 1}`, drums(s), x, z));
    [[52, -2, Math.PI / 2, 1], [52, 7, Math.PI / 2, 2], [37, -14, 0.25, 3], [30, 33, -0.2, 4], [-45, 40, 2.6, 5]].forEach(([x, z, a, s], i) => add(`truck-${i + 1}`, truck(s), x, z, a));
    [[-15, -11.2], [15, -11.2], [-20, 34], [17, 34]].forEach(([x, z], i) => add(`lamp-${i + 1}`, lampPost(), x, z));
    // Salt drying in heaps, inside and beside the ponds.
    [[33, -36, 1], [50, 33, 2], [-55, -22, 3], [-98, 118, 4], [-122, 168, 5], [96, 128, 6], [-92, 196, 7], [126, 186, 8]].forEach(([x, z, s], i) => add(`heap-${i + 1}`, heap(s), x, z, i * 0.4, base(x, z)));
    add('shed', shed(), -96, 60, 1.4, base(-96, 60));
    // Down the valley: the aqueduct you fly under, farms, and a line of poles beside the track.
    const clear = (x: number, z: number, r: number) => { for (let i = 0; i < route.length - 1; i++) { const a = route[i], b = route[i + 1], dx = b.x - a.x, dz = b.z - a.z, k = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1); if (Math.hypot(x - a.x - dx * k, z - a.z - dz * k) < r && lerp(a.y, b.y, k) < base(x, z) + 24) return false; } return true; };
    const slope = (valleyX(AQUEDUCT + 5) - valleyX(AQUEDUCT - 5)) / 10;
    add('aqueduct', aqueduct(5, 64, 72), valleyX(AQUEDUCT), AQUEDUCT, Math.atan(slope));
    for (let i = 0; i < 15; i++) {
      const z = 330 + i * 205 + 60 * hash2(i, 1, S), k = hash2(i, 2, S) > 0.5 ? 1 : -1;
      if (Math.abs(z - AQUEDUCT) < 60) continue;
      for (let j = 0; j < 1 + Math.floor(3 * hash2(i, 3, S)); j++) {
        const x = valleyX(z + j * 17) + k * (46 + 26 * hash2(i, j + 5, S)), zz = z + j * 17;
        if (clear(x, zz, 20)) add(`farm-${i + 1}-${j + 1}`, hut(i * 5 + j), x, zz, (k > 0 ? -1 : 1) * 1.57 + 0.5 * (hash2(i, j, S + 9) - 0.5), base(x, zz));
      }
    }
    for (let i = 0; i < 44; i++) { const z = 120 + i * 74, x = valleyX(z) + 19 + 12; if (Math.abs(z - AQUEDUCT) > 12 && clear(x, z, 9)) add(`pole-${i + 1}`, pole(), x, z, 0, base(x, z)); }

    const poly = WALL.map(([x, z]) => `vec2(${x.toFixed(1)},${z.toFixed(1)})`).join(',');
    return {
      base, water: null, structures,
      look: {
        groundGLSL: /* glsl */ `
          float s = 1. - n.y, a = vnoise(p.xz * .021), b = vnoise(p.xz * .16), y = p.z;
          vec3 sand = mix(vec3(.80, .47, .23), vec3(.88, .56, .29), step(.5, a * .7 + b * .3));
          sand = mix(sand, vec3(.70, .39, .22), step(.62, fbm(p.xz * .05 + 3.)));
          // Ripples, only close by.
          float near = 1. - smoothstep(40., 160., distance(p, cameraPosition));
          sand = mix(sand, sand * .86, near * step(.62, fract(p.z * .45 + vnoise(p.xz * .11) * 2.6)) * step(.4, a));
          float u = abs(n.x) > abs(n.z) ? p.z : p.x;
          float run = fbm(vec2(u * .035, p.y * .012 + a)), band = vnoise(vec2(p.y * .09 + a * 2., 3.));
          vec3 rock = mix(vec3(.50, .27, .24), vec3(.68, .39, .26), step(.45, run)); rock = mix(rock, vec3(.42, .22, .26), step(.66, band * .6 + run * .4));
          vec3 c = mix(sand, rock, smoothstep(.08, .2, s + (run - .5) * .14));
          // White salt pans on the flat floor outside the walls.
          vec2 q = p.xz; float pan = vnoise(q * .013 + 9.);
          vec2 g = abs(fract(q * .045 + .5 * vnoise(q * .04)) - .5);
          c = mix(c, mix(vec3(.90, .76, .72), vec3(.76, .58, .58), step(.46, max(g.x, g.y))), step(.66, pan) * step(s, .02) * step(p.y, ${(YARD + 4).toFixed(1)}) * step(70., length(q)));
          // Evaporation ponds either side of the track, each at its own stage: brine, pink brine, then crust.
          vec2 e_ = vec2(abs(q.x - 10.) - 62., q.y - 92.); vec2 cell = vec2(44., 34.), id = floor(e_ / cell), f_ = e_ - id * cell;
          if (e_.x > 0. && e_.y > 0. && id.x < 4. && id.y < 5.) {
            float bank = min(min(f_.x, cell.x - f_.x), min(f_.y, cell.y - f_.y)), h_ = hash(id + step(10., q.x) * 7.);
            vec3 brine = h_ < .3 ? vec3(.33, .52, .60) : h_ < .62 ? vec3(.80, .43, .47) : vec3(.92, .80, .77);
            brine = mix(brine, vec3(.97, .88, .83), step(.68, vnoise(q * .12 + 4.)) * .8); brine = mix(brine, vec3(.95, .85, .80), step(bank, 4. + b * 2.));
            c = mix(c, bank < 1.8 ? vec3(.60, .38, .33) : brine, step(s, .06));
          }
          // The track up the valley to the gate, with two worn ruts.
          float k = clamp((y - 350.) / 900., 0., 1.); k = k * k * (3. - 2. * k);
          float road = abs(q.x - 19. - k * (260. * sin(y * .0021 + .6) + 90. * sin(y * .0053)));
          if (y > 58.) { c = mix(c, vec3(.62, .37, .27), step(road, 4.4 + b)); c = mix(c, vec3(.52, .30, .25), step(abs(road - 1.7), .5)); }
          // The yard: packed dirt, worn slabs before the door, and the painted pads.
          const vec2 W[${WALL.length}] = vec2[${WALL.length}](${poly});
          if (abs(q.x) < 72. && abs(q.y) < 64.) {
            float o = -1e9;
            for (int i = 0; i < ${WALL.length}; i++) { vec2 e = W[(i + 1) % ${WALL.length}] - W[i], r = q - W[i]; o = max(o, (r.y * e.x - r.x * e.y) / length(e)); }
            if (o < 0.) {
              float dirt = fbm(q * .09);
              c = mix(vec3(.60, .42, .39), vec3(.68, .48, .41), step(.48, dirt)); c = mix(c, vec3(.53, .36, .37), step(.63, dirt * .7 + b * .3));
              if (abs(q.x - 19.) < 4. + b && q.y > 0.) c = mix(c, vec3(.50, .33, .34), .7);
              if (abs(q.x) < 4.5 && q.y < -14. && q.y > -21.) { vec2 t = abs(fract(q / 1.5) - .5); c = mix(vec3(.72, .52, .48), vec3(.55, .38, .40), step(.46, max(t.x, t.y))); }
              float d1 = length(q - vec2(0., 32.)), d2 = length(q - vec2(-34., 24.)), chip = step(.2, vnoise(q * 1.3));
              vec3 tar = mix(vec3(.36, .28, .36), vec3(.41, .32, .38), step(.5, dirt)), paint = vec3(.80, .69, .74);
              if (d1 < 13.) { c = tar; vec2 h = q - vec2(0., 32.); float H = max(step(abs(abs(h.x) - 2.6), .6) * step(abs(h.y), 4.2), step(abs(h.x), 2.6) * step(abs(h.y), .6)); c = mix(c, paint, max(step(abs(d1 - 11.4), .3), H) * chip); }
              if (d2 < 10.) { c = mix(c, tar, .7); c = mix(c, paint, step(abs(d2 - 8.8), .25) * chip); c = mix(c, vec3(.88, .45, .25), step(d2, 1.1) * chip); }
            }
          }
          return c;`,
        blockGLSL: /* glsl */ `
          // Weathered plaster on the house, floorboards inside it, damp stone on the outer walls. Crates and trucks in the yard stay plain.
          bool home = abs(wp.x) < 17.6 && abs(wp.z + 30.) < 11.6;
          float u_ = abs(n.x) > .5 ? wp.z : wp.x;
          if (home && n.y > .5 && wp.y < ${(YARD + 0.17).toFixed(2)}) {
            float row = floor(wp.z / .34), cut_ = fract(wp.x / 2.6 + hash(vec2(row, 5.)));
            col *= .84 + .2 * hash(vec2(row, floor(wp.x / 2.6 + hash(vec2(row, 5.)))));
            if (distance(wp, cameraPosition) < 14. && (fract(wp.z / .34) < .07 || cut_ < .012)) col *= .62;
          } else if (abs(n.y) < .5 && col.r > col.g * 1.12 && (home ? col.r > .4 : wp.x < -38. || wp.x > 46. || abs(wp.z) > 46.)) {
            float m_ = fbm(vec2(u_ * .34 + 7., wp.y * .42)), f_ = vnoise(vec2(u_ * 1.9, wp.y * 2.3));
            col = mix(col, col * vec3(.78, .74, .82), step(.53, m_ * .85 + f_ * .15));
            col = mix(col, min(col * vec3(1.16, 1.14, 1.08), vec3(1.)), step(m_ * .85 + f_ * .15, .4));
            // Grime creeping up from the ground.
            col *= 1. - .3 * step(wp.y - ${YARD.toFixed(1)} + f_ * .5, .75 + .5 * m_) * step(${(YARD - 1).toFixed(1)}, wp.y);
          }`,
        water: { deep: '#3a5a7a', mid: '#4f7f94', glint: '#ffe0b0' },
        sky: ['#f0a07a', '#b0709a', '#5a4a94', '#33357a'], cloudLight: '#f7b48c', cloudDark: '#6b5290', wisps: 0.62, bank: 0.4, puffs: 0,
        sunDir: [0.42, 0.25, -0.87], sun: '#ffc48a', sunSize: 0.075, sunPower: 1.05, shade: '#8a5f86', fog: '#d08a86', fogNear: 1500, fogFar: 11000,
      },
      trees: [palm('date-palm', ['#5f7a3a', '#4f6f42', '#7a823a'], [8, 13]), bush('camel-thorn', ['#8a7a42', '#77703f', '#9a8048'], [1.2, 2.6])],
      treeCell: 9,
      treeAt(x, z, h, slope) {
        const o = outside(x, z);
        if (o < 4) return { chance: BEDS.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1) ? 1 : 0, kind: 0 };
        if (slope > 0.1 || o < 9) return { chance: 0, kind: 0 };
        if (Math.abs(x - valleyX(z) - 19) < 9) return { chance: 0, kind: 0 };
        const w = noise2(x * 0.011, z * 0.011, S + 8), k = hash2(Math.floor(x), Math.floor(z), S + 12);
        // Palms gather where the old water ran.
        if (h < YARD + 12 && w > 0.62) return { chance: 0.3 * smoothstep(0.62, 0.8, w) + 0.06, kind: k < 0.75 ? 0 : 1 };
        return { chance: h < YARD + 60 ? 0.07 : 0.02, kind: o < 70 && k < 0.35 ? 0 : 1 };
      },
      spawn(team, i) {
        if (team === 'red') return { x: i * 40, z: -300, alt: YARD + 200, yaw: Math.PI };
        const s = SITE.starts[i % 2];
        return { x: s.x + (i >> 1) * 40, z: s.z, alt: s.y, yaw: s.yaw };
      },
    };
  },
};
export default def;
