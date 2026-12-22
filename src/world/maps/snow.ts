import type { MapDef } from '@/contracts';
import { clamp, lerp, smoothstep } from '@/core/math';
import { fbm, noise2, ridged } from '@/core/noise';
import { pineTree } from '../kits/trees';
/** Snow range. Working first version: sea to the south (+Z), peaks to the north, a valley cut along the route. Owned by the strike map builder. */
const def: MapDef = {
  id: 'snow', name: 'Snow range',
  create(spec) {
    const S = spec.seed, route = spec.route ?? [], half = spec.routeWidth ?? 70;
    const base = (x: number, z: number) => {
      const inland = smoothstep(2600, -600, z + 500 * (noise2(x * 0.0007, 3, S) - 0.5));
      let h = lerp(-40, 150 + 1000 * ridged(x * 0.00042, z * 0.00042, 5, S), inland) + 20 * fbm(x * 0.004, z * 0.004, 3, S + 3) * inland;
      for (let i = 0; i < route.length - 1; i++) {
        const a = route[i], b = route[i + 1], dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t), bed = Math.max(6, lerp(a.y, b.y, t) - 45);
        if (d < half * 9) h = Math.min(h, bed + 900 * smoothstep(half, half * 9, d) ** 1.1 + (inland < 1 ? -60 * (1 - inland) : 0));
      }
      return h;
    };
    return {
      base, water: 0,
      look: {
        groundGLSL: `float s = 1. - n.y, b = fbm(p.xz * .02), r = fbm(vec2(p.x + p.z, p.y * 2.2) * .02); vec3 snow = mix(vec3(.93, .93, .97), vec3(.82, .86, .95), step(.55, b)); vec3 rock = mix(vec3(.38, .34, .45), vec3(.52, .46, .52), step(.5, r)); return mix(snow, rock, smoothstep(.27, .36, s + (b - .5) * .16));`,
        water: { deep: '#1f3166', mid: '#2f5f8c', glint: '#fff3dd' }, sky: ['#ffd3a3', '#e3a9a6', '#a98bb8', '#5d6aa6'], cloudLight: '#fff0d8', cloudDark: '#8c86b8', wisps: 0.5, bank: 0.55,
        sunDir: [-0.55, 0.42, 0.6], sun: '#ffeccb', sunSize: 0.07, sunPower: 1.05, shade: '#6470b4', fog: '#c9b3c4', fogNear: 2000, fogFar: 13000,
      },
      trees: [pineTree('pine', ['#2f4f52', '#3b5e58', '#48665a', '#dfe6f0'], [10, 19])], treeCell: 13,
      treeAt: (x, z, h, slope) => ({ chance: h > 8 && h < 520 && slope < 0.3 ? 0.85 * smoothstep(0.42, 0.6, fbm(x * 0.004, z * 0.004, 2, S + 9)) : 0, kind: 0 }),
      structures: [],
      spawn: (team, i) => (team === 'blue' ? { x: i * 60, z: 5600 + i * 60, alt: 180, yaw: 0 } : { x: i * 60, z: -5000, alt: 700, yaw: Math.PI }),
    };
  },
};
export default def;
