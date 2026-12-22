import { BufferAttribute, BufferGeometry, Camera, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion, Sphere, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Boom, Broken, MapId, World } from '@/contracts';
import { makeToon } from '@/render/toon';
import { palm } from '@/world/compound/palm';
import type { FxCore } from './index';

const FALLERS = 48;
/** Same pull the falling blocks use in src/world/structures.ts, so dust rises as they land. */
const BLOCK_FALL = 14;
const EARTH: Record<MapId, { dust: string; pale: string; clod: string }> = {
  islands: { dust: '#a98f63', pale: '#cdb98c', clod: '#6b4a45' }, canyon: { dust: '#c8693f', pale: '#e8a06c', clod: '#7a3426' },
  snow: { dust: '#dfe6f4', pale: '#ffffff', clod: '#7d86a6' }, strait: { dust: '#8c948f', pale: '#dcebea', clod: '#3b3f4c' }, compound: { dust: '#b39a78', pale: '#d8c4a0', clod: '#5d4a4a' },
};
/** Tree 1 m tall that can topple: crown takes the instance colour, trunk stays dark. */
function treeShape(pine: boolean): BufferGeometry {
  const paint = (g: BufferGeometry, r: number, gr: number, b: number) => { const n = g.index ? g.toNonIndexed() : g, c = new Float32Array(n.attributes.position.count * 3); for (let i = 0; i < c.length; i += 3) c.set([r, gr, b], i); n.setAttribute('color', new BufferAttribute(c, 3)); return n; };
  const trunk = paint(new CylinderGeometry(0.03, 0.05, 0.5, 5).translate(0, 0.25, 0), 0.45, 0.34, 0.42);
  const crown = pine
    ? [0, 1, 2].map((i) => paint(new ConeGeometry(0.24 * (1 - i * 0.2), 0.42, 7).translate(0, 0.33 + i * 0.21, 0), 1, 1, 1))
    : [[0, 0.62, 0, 0.36], [0.2, 0.53, 0.06, 0.26], [-0.12, 0.56, 0.17, 0.25], [-0.08, 0.52, -0.18, 0.27]].map(([x, y, z, r]) => paint(new IcosahedronGeometry(r, 1).translate(x, y, z), 1, 1, 1));
  return mergeGeometries([trunk, ...crown]);
}
/** Below this height a falling tree on the compound map is thorn scrub; the palms are all taller. */
const PALM_FROM = 5;
interface Faller { palm: boolean; x: number; y: number; z: number; h: number; c: Color; colour: string; axis: Vector3; angle: number; turn: number; vel: Vector3 | null; age: number }

/** Shows what a boom broke: trees topple or fly, earth and water leap up, buildings shed rubble and raise dust where they land. */
export function createBreaks(fx: FxCore, world: World) {
  const earth = EARTH[world.map], mat = makeToon({ vertexColors: true, shadow: true });
  const pool = (geo: BufferGeometry) => { const m = new InstancedMesh(geo, mat, FALLERS); m.count = 0; m.frustumCulled = false; m.boundingSphere = new Sphere(new Vector3(), 1e9); m.setColorAt(0, new Color()); fx.scene.add(m); return m; };
  const usual = pool(world.map === 'compound' ? treeShape(false).translate(0, -0.3, 0) : treeShape(world.map === 'snow')), palms = world.map === 'compound' ? pool(palm('', [], [0, 0]).geometry()) : null;
  const list: Faller[] = [], r = fx.random, m = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3();
  const side = (k: number) => (r() - 0.5) * 2 * k;
  const dust = (at: Vector3, size: number, n: number, colour = earth.dust, up = 0.6) => {
    for (let i = 0; i < n; i++) { const a = r() * 6.283, k = 0.5 + r(); fx.puff({ pos: p.copy(at).add(s.set(side(size * 0.4), size * 0.15, side(size * 0.4))), vel: s.set(Math.cos(a) * size * k, size * up * r(), Math.sin(a) * size * k), size: size * (0.2 + 0.2 * r()), grow: size * 0.4, life: 1 + 1.3 * r(), colour: i % 3 ? colour : earth.pale, thick: 0.7, drag: 1.8 }); }
  };
  const splash = (x: number, z: number, size: number) => {
    const y = world.water ?? 0;
    for (let i = 0; i < 26; i++) { const k = i / 26; fx.puff({ pos: p.set(x + side(size * 0.25), y + size * 0.1, z + side(size * 0.25)), vel: s.set(side(size * 0.45), size * (0.9 + 2.3 * k), side(size * 0.45)), size: size * (0.17 + 0.15 * r()), grow: size * 0.16, life: 1 + 0.9 * r(), colour: ['#ffffff', '#dfe9ff', '#a9bfe6'][i % 3], thick: 0.95, glow: 0.85, drag: 0.7, fall: 13 }); }
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; fx.puff({ pos: p.set(x + Math.cos(a) * size * 0.4, y + 0.4, z + Math.sin(a) * size * 0.4), vel: s.set(Math.cos(a) * size * 1.5, size * 0.3, Math.sin(a) * size * 1.5), size: size * 0.13, grow: size * 0.2, life: 0.9, colour: '#ffffff', glow: 0.9, thick: 0.8, fall: 4 }); }
    fx.mark('foam', p.set(x, y + 0.5, z), size * 2.2, 2, '#e8f0ff');
    fx.later(0.35, () => fx.mark('foam', new Vector3(x, y + 0.4, z), size * 1.5, 1.8, '#c4d6f6'));
  };
  const leaves = (at: Vector3, h: number, colour: string) => { fx.chunks(at, s.set(0, 5, 0), colour, h * 0.05, 7); dust(at, h * 0.3, 2, earth.dust, 0.3); };

  fx.onUpdate((dt: number, _c: Camera) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const t = list[i]; t.age += dt; let land = false;
      if (t.vel) { t.vel.y -= 18 * dt; t.x += t.vel.x * dt; t.y += t.vel.y * dt; t.z += t.vel.z * dt; t.angle += t.turn * dt; land = t.vel.y < 0 && t.y < world.height(t.x, t.z); }
      // A felled trunk starts slowly and slams down.
      else { t.turn += (0.35 + Math.sin(t.angle) * 5) * dt; t.angle += t.turn * dt; land = t.angle > 1.5; }
      if (land || t.age > 5) {
        const at = t.vel ? new Vector3(t.x, t.y, t.z) : new Vector3(0, t.h * 0.6, 0).applyQuaternion(q.setFromAxisAngle(t.axis, t.angle)).add(p.set(t.x, t.y, t.z));
        if (world.water !== null && world.ground(at.x, at.z) < world.water) splash(at.x, at.z, 2.5); else leaves(at, t.h, t.colour);
        list.splice(i, 1);
      }
    }
    for (const mesh of palms ? [usual, palms] : [usual]) {
      let n = 0;
      for (const t of list) if (t.palm === (mesh === palms)) { mesh.setMatrixAt(n, m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(t.axis, t.angle), s.setScalar(t.h))); mesh.setColorAt(n++, t.c); }
      mesh.count = n;
      if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; }
    }
  });
  fx.onDispose(() => { for (const k of palms ? [usual, palms] : [usual]) { k.dispose(); k.geometry.dispose(); } mat.dispose(); });

  return (b: Boom, broken: Broken) => {
    const at = new Vector3(b.x, b.y, b.z), R = b.radius, small = b.kind === 'clip' || R < 4;
    if (!small) fx.explosion(at, Math.min(30, R * 1.1), broken.water ? 0.15 : broken.ground ? 0.4 : 1);
    if (broken.water) splash(b.x, b.z, Math.min(30, R));
    if (broken.ground) {
      const g = at.clone(); g.y = world.ground(b.x, b.z) + R * 0.3;
      fx.chunks(g, new Vector3(0, 13 + R * 0.55, 0), earth.clod, R * 0.075, 18);
      fx.chunks(g, new Vector3(0, 8 + R * 0.4, 0), earth.dust, R * 0.05, 14);
      // A spout of earth, then a skirt of dust rolling outwards.
      for (let i = 0; i < 20; i++) fx.puff({ pos: p.copy(g).add(s.set(side(R * 0.3), 0, side(R * 0.3))), vel: s.set(side(R * 0.5), R * (1 + 2.1 * (i / 20)), side(R * 0.5)), size: R * (0.2 + 0.16 * r()), grow: R * 0.25, life: 1.1 + r(), colour: i % 2 ? earth.dust : earth.clod, to: earth.dust, thick: 0.85, drag: 0.9, fall: 9 });
      dust(g, R * 0.9, 16);
    }
    // Trees: close ones are thrown, the rest topple away from the blast. The nearest get the full show.
    const trees = broken.trees.map((t) => ({ t, d: Math.hypot(t.x - b.x, t.z - b.z) })).sort((x, y) => x.d - y.d);
    trees.forEach(({ t, d }, i) => {
      if (i > 90) return;
      const dx = d > 0.1 ? (t.x - b.x) / d : 1, dz = d > 0.1 ? (t.z - b.z) / d : 0;
      if (list.length >= FALLERS || (i > 8 && i % 3 === 0)) { leaves(p.set(t.x, t.y + t.height * 0.5, t.z).clone(), t.height, t.color); return; }
      const thrown = !small && d < R * 0.75, push = R * (1.4 - d / R);
      list.push({ palm: !!palms && t.height >= PALM_FROM, x: t.x, y: t.y, z: t.z, h: t.height, c: new Color(t.color), colour: t.color, axis: new Vector3(dz, 0, -dx), angle: 0.02, turn: thrown ? 2 + 4 * r() : 0.5 + (small ? 1.6 : 0.8) * r(), vel: thrown ? new Vector3(dx * push * 0.9, 11 + push * (0.5 + 0.5 * r()), dz * push * 0.9) : null, age: 0 });
      if (small || i < 12) fx.chunks(p.set(t.x, t.y + t.height * 0.6, t.z), new Vector3(dx * 6, 7, dz * 6), t.color, t.height * 0.045, small ? 10 : 4);
    });
    // Blocks: rubble where they were, dust and spray where they land.
    const blocks = [...broken.blocks].sort((x, y) => y.size[0] * y.size[1] * y.size[2] - x.size[0] * x.size[1] * x.size[2]);
    blocks.slice(0, 60).forEach((k, i) => {
      const big = Math.min(9, Math.cbrt(k.size[0] * k.size[1] * k.size[2]));
      if (!k.fell) {
        const away = k.pos.clone().sub(at).normalize().multiplyScalar(9).add(new Vector3(0, 7, 0));
        fx.chunks(k.pos, away, k.color, big * 0.24, i < 24 ? 7 : 3);
        if (i < 24) for (let n = 0; n < 2; n++) fx.puff({ pos: k.pos, vel: s.set(side(big), big * 0.5 * r(), side(big)), size: big * 0.4, grow: big * 0.5, life: 1.2 + r(), colour: '#b8a9b4', to: '#cfc2c8', thick: 0.6 });
        return;
      }
      if (i < 40) fx.puff({ pos: k.pos, vel: s.set(side(2), -3, side(2)), size: big * 0.4, grow: big * 0.35, life: 1.4, colour: '#b8a9b4', thick: 0.5 });
      const h = world.height(k.pos.x, k.pos.z), drop = Math.max(0, k.pos.y - h);
      if (i < 30) fx.later(Math.sqrt((2 * drop) / BLOCK_FALL), () => {
        const land = new Vector3(k.pos.x, h, k.pos.z);
        if (world.water !== null && h <= world.water + 0.01) splash(k.pos.x, k.pos.z, Math.min(12, big * 1.5));
        else { dust(land, big * 1.6, 6, '#b8a48c', 0.5); fx.chunks(land, new Vector3(0, 6, 0), k.color, big * 0.16, 4); }
        const near = Math.max(30, land.distanceTo(fx.eye)); fx.shake(Math.min(0.5, (big * 4) / near));
      });
    });
  };
}
