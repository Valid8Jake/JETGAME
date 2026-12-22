import type { MapDef } from '@/contracts';
import { clamp, smoothstep } from '@/core/math';
import { fbm, noise2 } from '@/core/noise';
import { bush } from '../kits/trees';
/** Red canyon. Working first version: walls carved along the route. Owned by the canyon builder, who makes it match design/art/canyon.png. */
const def: MapDef = {
  id: 'canyon', name: 'Red canyon',
  create(spec) {
    const S = spec.seed, route = spec.route ?? [], half = spec.routeWidth ?? 55;
    /** Without a route the canyon winds along Z by itself. */
    const line = (z: number) => 520 * Math.sin(z * 0.0011) + 260 * Math.sin(z * 0.0027 + 1.3);
    const base = (x: number, z: number) => {
      let d = 1e9, floor = 0;
      if (route.length > 1) for (let i = 0; i < route.length - 1; i++) {
        const a = route[i], b = route[i + 1], dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        const q = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
        if (q < d) { d = q; floor = Math.min(a.y + (b.y - a.y) * t - 40, 40); }
      } else d = Math.abs(x - line(z)) * 0.85;
      d += 26 * (noise2(x * 0.02, z * 0.02, S) - 0.5);
      const mesa = 190 + 90 * fbm(x * 0.0009, z * 0.0009, 3, S + 4), t = smoothstep(half, half + 130, d), steps = 5;
      const s = Math.floor(t * steps) / steps + smoothstep(0.55, 1, (t * steps) % 1) / steps;
      return floor + 5 * fbm(x * 0.012, z * 0.012, 2, S + 2) + (mesa - floor) * Math.min(1, s);
    };
    return {
      base, water: null,
      look: {
        groundGLSL: `float b = fbm(vec2((p.x + p.z) * .01, p.y * .09)); float f = vnoise(p.xz * .1); vec3 c = mix(vec3(.62, .25, .20), vec3(.86, .45, .27), step(.5, b)); c = mix(c, vec3(.93, .62, .38), step(.66, b)); return mix(c, vec3(.80, .47, .30) * (.92 + .14 * step(.5, f)), smoothstep(.75, .9, n.y));`,
        water: { deep: '#22356e', mid: '#2f6f8c', glint: '#fff0cf' }, sky: ['#ffd9a0', '#f0a383', '#c0789a', '#6f5f9c'], cloudLight: '#ffe9bd', cloudDark: '#9a749f', wisps: 0.5, bank: 0.4,
        sunDir: [0.5, 0.5, -0.7], sun: '#ffe6bb', sunSize: 0.08, sunPower: 1.12, shade: '#6a4f8e', fog: '#e0a08a', fogNear: 1500, fogFar: 10000,
      },
      trees: [bush('scrub', ['#7d7a3e', '#94863f', '#5f6b41'], [3, 7])], treeCell: 17,
      treeAt: (x, z, _h, slope) => ({ chance: slope < 0.12 ? 0.28 * smoothstep(0.35, 0.6, noise2(x * 0.01, z * 0.01, S + 8)) : 0, kind: 0 }),
      structures: [],
      spawn: (team, i) => { const z = team === 'blue' ? 4000 + i * 80 : -4000 - i * 80; return { x: route.length ? route[0].x : line(z), z: route.length ? route[0].z : z, alt: 60, yaw: team === 'blue' ? 0 : Math.PI }; },
    };
  },
};
export default def;
