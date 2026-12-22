import type { MapDef } from '@/contracts';
import { clamp, lerp, smoothstep } from '@/core/math';
import { fbm, noise2, ridged } from '@/core/noise';
import { arch } from '../kits/rock';
import { roundTree } from '../kits/trees';
/** Autumn islands: 14 km of water and wooded hills to 340 m, ringed by far mountains. Matches design/art/duel.png. */
const def: MapDef = {
  id: 'islands', name: 'Autumn islands',
  create(spec) {
    const S = spec.seed, route = spec.route ?? [], clear = spec.routeWidth ?? 45;
    const base = (x: number, z: number): number => {
      const wx = x + 420 * (noise2(x * 0.0006, z * 0.0006, S + 90) - 0.5), wz = z + 420 * (noise2(x * 0.0006, z * 0.0006, S + 91) - 0.5);
      const land = fbm(wx * 0.00036 + 11.3, wz * 0.00036 - 4.7, 3, S), k = land - 0.5;
      const r = Math.hypot(x, z);
      // Open water through the middle, islands round it, mountains past the edge.
      const centre = 1 - smoothstep(300, 1500, Math.abs(x + 500 * Math.sin(z * 0.0006)));
      let h = (k - 0.05 * centre) * 1050;
      if (h > 0) h = h * (0.35 + 0.9 * ridged(wx * 0.0011, wz * 0.0011, 3, S + 5)) + 14 * fbm(x * 0.008, z * 0.008, 2, S + 7) * smoothstep(0, 40, h);
      h = clamp(h, -45, 340 + (h - 340) * 0.2);
      const far = smoothstep(6800, 9500, r);
      if (far > 0) h = lerp(h, 240 + 760 * ridged(x * 0.00042, z * 0.00042, 4, S + 21), far);
      // Keep the course flyable: press the ground down near the line.
      for (let i = 0; i < route.length; i++) {
        const a = route[i], b = route[(i + 1) % route.length], dx = b.x - a.x, dz = b.z - a.z;
        const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
        if (d < clear * 4) h = Math.min(h, lerp(a.y, b.y, t) - 28 + smoothstep(clear, clear * 4, d) * 380);
      }
      return h;
    };
    const land = (x: number, z: number) => base(x, z);
    const arches: [string, number, number, number][] = [['arch-1', 260, -1500, 0.35]];
    return {
      base, water: 0,
      look: {
        groundGLSL: /* glsl */ `
          float a = fbm(p.xz * .012), b = vnoise(p.xz * .11), s = 1. - n.y;
          vec3 c = mix(vec3(.55, .49, .24), vec3(.72, .60, .27), smoothstep(.38, .62, a));
          c = mix(c, vec3(.42, .43, .23), step(.63, a * .7 + b * .3));
          c *= .93 + .12 * step(.5, b);
          vec3 rock = mix(vec3(.52, .40, .42), vec3(.66, .52, .47), step(.5, fbm(vec2(p.x + p.z, p.y * 3.) * .03)));
          c = mix(c, rock, smoothstep(.2, .3, s + (b - .5) * .1));
          // Beyond the planted trees, paint their crowns on the slopes so woods run on to the horizon.
          float d = distance(p, cameraPosition), w = smoothstep(.46, .5, fbm(p.xz * .0045 + 3.)) * step(s, .32) * step(6., p.y) * smoothstep(1500., 2200., d) * (1. - step(420., p.y));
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
        roundTree('maple', ['#d9552b', '#e88a2c', '#efb13a', '#c23a2c', '#a92b30', '#e07a28'], [9, 15]),
        roundTree('oak', ['#7b5a45', '#8f3a34', '#d59a35'], [10, 17]),
        roundTree('evergreen', ['#33504f', '#3f5f4d'], [9, 14]),
      ],
      treeCell: 12.5,
      treeAt(x, z, h, slope) {
        if (h < 5 || slope > 0.34) return { chance: 0, kind: 0 };
        const wood = fbm(x * 0.0045 + 3, z * 0.0045 + 3, 3, S + 60), k = noise2(x * 0.02, z * 0.02, S + 61);
        return { chance: smoothstep(0.4, 0.55, wood) * 0.92 + 0.03, kind: k > 0.86 ? 2 : k < 0.24 ? 1 : 0 };
      },
      structures: arches.map(([id, x, z, yaw]) => ({ id, def: arch(64, 58, 20), x, y: Math.min(land(x, z), -6), z, yaw })),
      spawn: (team, i) => (team === 'blue' ? { x: i * 60 - 180, z: 3600 + i * 40, alt: 260, yaw: 0 } : { x: i * 60 - 180, z: -3600 - i * 40, alt: 260, yaw: Math.PI }),
    };
  },
};
export default def;
