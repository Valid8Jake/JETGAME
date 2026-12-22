/** STAND-IN by raid mode, so everyone can start. The compound map thread owns this file and replaces it. */
import type { BlockDef, MapDef, StructurePlacement } from '@/contracts';
import { smoothstep } from '@/core/math';
import { fbm } from '@/core/noise';
import { SITE } from '@/world/compound';
const def: MapDef = {
  id: 'compound', name: 'Compound',
  create(spec) {
    const G = SITE.ground, W = SITE.walls, way = SITE.approach;
    const off = (x: number, z: number) => {
      let d = Math.max(0, Math.max(Math.abs(x) - W.maxX, Math.abs(z) - W.maxZ) - 40);
      for (let i = 1; i < way.length; i++) {
        const [ax, , az] = way[i - 1], [bx, , bz] = way[i], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
        d = Math.min(d, Math.max(0, Math.hypot(x - ax - dx * t, z - az - dz * t) - 90));
      }
      return d;
    };
    const base = (x: number, z: number) => {
      const inside = Math.max(Math.abs(x) - W.maxX, Math.abs(z) - W.maxZ);
      if (inside < 12) return G;
      const k = smoothstep(12, 90, inside), hills = smoothstep(0, 700, off(x, z));
      return G + k * (fbm(x * 0.006, z * 0.006, 3, spec.seed) - 0.5) * 14 + hills * 420 * fbm(x * 0.0015, z * 0.0015, 4, spec.seed + 5);
    };
    const structures: StructurePlacement[] = [], put = (id: string, blocks: BlockDef[], x: number, y: number, z: number, yaw = 0) => structures.push({ id, def: { id, blocks }, x, y, z, yaw });
    const wall = '#b9806a', F = 0.3, H = 3.4, box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: string, strength: number, anchor = false): BlockDef => ({ pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], size: [x1 - x0, y1 - y0, z1 - z0], color, strength, anchor });
    // Outer wall with a gate gap towards the valley.
    for (let i = 0; i < 24; i++) for (const s of [-1, 1]) {
      const a = -48 + i * 4;
      put(`wall-x${s}-${i}`, [box(-2, -1, -0.4, 2, 4.5, 0.4, '#7d6a86', 3, true)], a + 2, G, s * 48.4);
      put(`wall-z${s}-${i}`, [box(-0.4, -1, -2, 0.4, 4.5, 2, '#7d6a86', 3, true)], s * 48.4, G, a + 2);
    }
    const house: BlockDef[] = [box(-16.4, -1, -40.4, 16.4, F, -19.6, '#6d5560', 5, true)];
    // A wall along one axis with a door gap at `gap`.
    const run = (alongX: boolean, at: number, a: number, b: number, gap?: [number, number, number]) => {
      for (let p = a; p < b - 0.01;) {
        const hole = gap && p < gap[0] + gap[1] / 2 && p >= gap[0] - gap[1] / 2 - 0.01, stop = hole ? gap[0] + gap[1] / 2 : Math.min(b, p + 2, gap && p < gap[0] ? gap[0] - gap[1] / 2 : b);
        const y = hole ? F + gap![2] : F;
        house.push(alongX ? box(p, y, at - 0.15, stop, F + H, at + 0.15, wall, 3) : box(at - 0.15, y, p, at + 0.15, F + H, stop, wall, 3));
        p = stop;
      }
    };
    run(true, -20, -16, 16, [0, 2.6, 2.8]); run(true, -40, -16, 16); run(false, -16, -40, -20); run(false, 16, -40, -20);
    run(true, -27, -16, -2); run(true, -27, 2, 16); run(true, -33, -16, 16, [0, 1.6, 2.4]);
    for (const s of [-2, 2]) { run(false, s, -27, -20, [-24, 1.3, 2.4]); run(false, s, -33, -27, [-30, 1.3, 2.4]); }
    for (let x = -16; x < 16; x += 4) for (let z = -40; z < -20; z += 4) house.push(box(x, F + H, z, x + 4, F + H + 0.4, z + 4, '#8d5f5a', 3));
    put('house', house, 0, G, 0);
    for (const d of SITE.doors) put(d.structure, [-1, 1].map((s) => ({ pos: [(s * d.width) / 4, d.height / 2, 0], size: [d.width / 2 - 0.02, d.height, 0.12], color: '#4a2f3c', strength: 2, anchor: true }) as BlockDef), d.x, d.y, d.z, d.yaw);
    put('desk', [box(-1.6, 0, -0.5, 1.6, 0.95, 0.5, '#7a4632', 2, true)], 0, G + F, -37);
    SITE.cover.forEach((c, i) => put(`crate-${i + 1}`, [box(-1.1, 0, -0.6, 1.1, 1.2, 0.6, '#4c6350', 2, true)], c.x, G, c.z + 1.2));
    for (const p of SITE.posts) if (p.kind === 'tower') put(p.structure!, [...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(a * 1.4 - 0.15, -0.5, b * 1.4 - 0.15, a * 1.4 + 0.15, 7, b * 1.4 + 0.15, '#3d3040', 2, true))), box(-1.8, 6.75, -1.8, 1.8, 7, 1.8, '#5b4450', 2)], p.x, G, p.z);
    return {
      base, water: null,
      look: {
        groundGLSL: `vec3 c = mix(vec3(.78,.45,.24), vec3(.62,.33,.22), smoothstep(.4,.6,fbm(p.xz*.02))); return mix(c, vec3(.42,.27,.33), smoothstep(.2,.4,1.-n.y));`,
        water: { deep: '#2b6b8f', mid: '#3d86a0', glint: '#fff3dd' }, sky: ['#f6a860', '#c9729a', '#6a57a8', '#41408c'], cloudLight: '#ffc58a', cloudDark: '#9a78b0', wisps: 0.6, bank: 0.45,
        sunDir: [0.15, 0.17, -0.97], sun: '#ffd9a0', sunSize: 0.1, sunPower: 1.1, shade: '#6a5aa8', fog: '#c98a78', fogNear: 1500, fogFar: 9000,
      },
      trees: [], treeCell: 40, treeAt: () => ({ chance: 0, kind: 0 }), structures,
      spawn: (_t, i) => ({ x: SITE.starts[i % 2].x, z: SITE.starts[i % 2].z, alt: SITE.starts[i % 2].y, yaw: SITE.starts[i % 2].yaw }),
    };
  },
};
export default def;
