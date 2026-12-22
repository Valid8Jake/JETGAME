import { Camera, Scene, Vector3 } from 'three';
import type { Boom, Broken, Hit, LevelSpec, MapDef, World } from '@/contracts';
import { Registry } from '@/core/registry';
import { lookQuat } from '@/core/math';
import { createClouds } from './clouds';
import { createStructures } from './structures';
import { createTerrain } from './terrain';
import { createTrees } from './trees';

/** Add a file to maps/ and it is a map. */
export const maps = new Registry<MapDef>('maps', import.meta.glob('./maps/*.ts', { eager: true }) as Record<string, { default: MapDef | MapDef[] }>);
interface Crater { x: number; y: number; z: number; r: number; dig: number }
const BIN = 48, bin = (x: number, z: number) => (Math.floor(x / BIN) + 32768) * 65536 + (Math.floor(z / BIN) + 32768);

export function createWorld(spec: LevelSpec): World & { thud: (p: Vector3, size: number, colour: string) => void; busy: number } {
  const map = maps.get(spec.map).create(spec);
  const craters = new Map<number, Crater[]>();
  /** Each blast cuts a ball out of the ground, whatever stood above the hole drops into it, and flat ground gets a raised rim. */
  const ground = (x: number, z: number): number => {
    let h = map.base(x, z);
    const list = craters.size ? craters.get(bin(x, z)) : undefined;
    if (list) for (const c of list) {
      const d2 = (x - c.x) ** 2 + (z - c.z) ** 2, r2 = c.r * c.r;
      if (d2 < r2) {
        const s = Math.sqrt(r2 - d2) * c.dig, top = Math.min(h, c.y + s), bottom = c.y - s;
        h -= Math.max(0, Math.min(2 * s, top - bottom));
      } else if (Math.abs(h - c.y) < c.r * 0.6) {
        const e = (Math.sqrt(d2) - c.r) / (c.r * 0.45);
        if (e < 1) h += c.r * 0.09 * c.dig * (1 - e) * (1 - e);
      }
    }
    return h;
  };
  const scorch = (x: number, z: number): number => {
    const list = craters.size ? craters.get(bin(x, z)) : undefined;
    let v = 0;
    if (list) for (const c of list) v = Math.max(v, 1.35 - Math.hypot(x - c.x, z - c.z) / c.r / 1.1);
    return v;
  };
  const scene = new Scene(), w = map.water;
  const terrain = createTerrain(map, { ground, scorch, version: () => 0 });
  const trees = createTrees(map, ground, spec.seed);
  const blocks = createStructures([...map.structures, ...(spec.structures ?? [])], ground, map.look.blockGLSL);
  const clouds = createClouds(map.look, spec.seed);
  scene.add(terrain.root, trees.root, blocks.root, clouds.root);
  scene.matrixWorldAutoUpdate = true;
  const height = (x: number, z: number) => (w === null ? ground(x, z) : Math.max(w, ground(x, z)));
  const normal = (x: number, z: number, out: Vector3) => out.set(height(x - 2, z) - height(x + 2, z), 4, height(x, z - 2) - height(x, z + 2)).normalize();
  let first = true;
  const p = new Vector3();
  const world: ReturnType<typeof createWorld> = {
    scene, map: spec.map, spec, look: map.look, water: w, route: spec.route ?? [], height, ground, normal, busy: 0,
    thud: () => {},
    spawn(team, index) {
      const s = map.spawn(team, index);
      return { pos: new Vector3(s.x, Math.max(s.alt, height(s.x, s.z) + 80), s.z), quat: lookQuat(new Vector3(-Math.sin(s.yaw), 0, -Math.cos(s.yaw))) };
    },
    sweep(a, b, radius) {
      const len = a.distanceTo(b), n = Math.max(1, Math.ceil(len / 3));
      let best: Hit | null = null, far = Infinity;
      for (let i = 0; i <= n; i++) {
        p.lerpVectors(a, b, i / n);
        const g = ground(p.x, p.z), h = w === null ? g : Math.max(w, g);
        if (p.y - radius * 0.6 < h) {
          far = (len * i) / n;
          best = { pos: new Vector3(p.x, h, p.z), normal: normal(p.x, p.z, new Vector3()), what: w !== null && g < w ? 'water' : 'ground', dist: far };
          break;
        }
      }
      return blocks.sweep(a, b, radius, best ? far : Infinity) ?? trees.sweep(a, b, radius, far) ?? best;
    },
    near: blocks.near,
    apply(b: Boom): Broken {
      // A broken message from the other machine must not hang the page.
      if (![b.x, b.y, b.z, b.radius, b.dig, b.power].every(Number.isFinite) || b.radius > 500) return { trees: [], blocks: [], ground: false, water: false };
      const g = ground(b.x, b.z), wet = w !== null && g < w - 0.5, out: Broken = { trees: [], blocks: [], ground: false, water: wet && b.y < w! + b.radius };
      if (b.kind === 'blast' && b.dig > 0 && b.y - g < b.radius) {
        const c = { x: b.x, y: b.y, z: b.z, r: b.radius, dig: Math.min(2, b.dig) * 0.62 }, e = b.radius * 1.5;
        for (let i = Math.floor((b.x - e) / BIN); i <= Math.floor((b.x + e) / BIN); i++) for (let j = Math.floor((b.z - e) / BIN); j <= Math.floor((b.z + e) / BIN); j++) {
          const k = bin(i * BIN + 1, j * BIN + 1), l = craters.get(k);
          if (l) l.push(c); else craters.set(k, [c]);
        }
        terrain.touch(b.x, b.z, e);
        out.ground = !wet;
      }
      const reach = b.kind === 'clip' ? b.radius : b.radius * 1.35;
      for (const t of trees.fell(b.x, b.z, reach, (t) => {
        const y = Math.max(t.y, Math.min(t.y + t.h, b.y));
        return Math.hypot(t.x - b.x, y - b.y, t.z - b.z) < reach + t.r * 0.5;
      })) out.trees.push({ x: t.x, y: t.y, z: t.z, height: t.h, color: map.trees[t.kind].colors[t.color] });
      blocks.apply(b, out.blocks);
      return out;
    },
    reset() {
      const all = new Set([...craters.values()].flat());
      craters.clear();
      for (const c of all) terrain.touch(c.x, c.z, c.r * 1.5);
      trees.regrow(); blocks.mend();
    },
    standing: blocks.standing,
    update(dt, cam: Camera) {
      // The first call builds everything in sight, behind the loading moment.
      let left = terrain.update(cam, first ? 4000 : 4);
      if (first) for (let i = 0; i < 12 && left > 0; i++) left = terrain.update(cam, 4000);
      left += trees.update(cam, first ? 4000 : 2.5);
      world.busy = left; first = false;
      clouds.update(dt, cam);
      blocks.update(dt, p.setFromMatrixPosition(cam.matrixWorld), (q, s, c) => world.thud(q, s, c));
    },
    dispose() { terrain.dispose(); trees.dispose(); blocks.dispose(); clouds.dispose(); scene.clear(); },
  };
  return world;
}
