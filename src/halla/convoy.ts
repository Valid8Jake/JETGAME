/** The *Patience* and the boats that chase her. The host moves them by writing Target.pos, which travels online by itself. */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Group, Mesh, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Fx, Game, Target } from '@/contracts';
import { clamp, damp, lerp } from '@/core/math';
import { hash2 } from '@/core/noise';
import { makeToon } from '@/render/toon';
import { lane, laneX, laneYaw, SPAN } from './site';

export const SHIP = { id: 'patience', half: 36, wide: 9, high: 24, speed: 22, fast: 36 };
/** Raiders are guns on the water: their ids start with "gun", so combat lets them shoot at jets. */
export const BOATS = 6;
export const boatId = (i: number) => `gun-boat-${i + 1}`;
const side = (i: number) => (i % 2 ? 1 : -1) * (20 + 7 * Math.floor(i / 2)), row = (i: number) => Math.floor(i / 2) * 46 + (i % 2) * 17;
/** She is far enough under the arch for it to come down behind her. */
export const THROUGH = SPAN.z - 65;

/** Is the way through z clear for her? Looks at ice, mines and anything else that stands in the channel. */
export const clearAt = (g: Game, from: number, to: number) => !g.world.sweep(lane(from, 13), lane(to, 13), 9.5);

export interface Way { v: number; stuck: boolean; stuckFor: number }
/** One tick of the ship. Every machine looks at what is ahead of her; only the host moves her. */
export function stepShip(g: Game, t: Target, way: Way, stop: number, top: number, look: boolean, dt: number) {
  const z = t.pos.z;
  if (look) way.stuck = !clearAt(g, z - SHIP.half, z - SHIP.half - 30);
  way.stuckFor = way.stuck ? way.stuckFor + dt : 0;
  const want = way.stuck || z <= stop + 0.5 ? 0 : Math.min(top, 2 + (z - stop) * 0.4);
  way.v = damp(way.v, want, want < way.v ? 1.6 : 0.5, dt);
  if (!g.isHost) return;
  t.pos.z = Math.max(stop, z - way.v * dt); t.pos.x = laneX(t.pos.z);
}

export function addBoats(g: Game, z: number) {
  for (let i = 0; i < BOATS; i++) g.targets.set(boatId(i), { id: boatId(i), kind: 'truck', team: 'red', pos: lane(z + 1150 + row(i), 4, side(i)), radius: 9, hull: 90 });
}
export const boats = (g: Game) => { const out: Target[] = []; for (let i = 0; i < BOATS; i++) { const t = g.targets.get(boatId(i)); if (t && t.hull > 0) out.push(t); } return out; };
/** Beyond this the arch can no longer stop a boat. */
const PASSED = SPAN.z - 40;
export const boatsPast = (g: Game) => boats(g).filter((b) => b.pos.z < PASSED);
/** They feel their way through the narrows, then open up behind her. Once it falls they run at the gap. */
const NARROWS = 17, CHASE = 34, RUSH = 50;
/** Seconds until the first and the last boat still south of the arch are through it, or null when none is left there. */
export function timeToDrop(g: Game): { first: number; last: number } | null {
  const left = boats(g).filter((b) => b.pos.z >= PASSED).map((b) => (b.pos.z - PASSED) / NARROWS);
  return left.length ? { first: Math.min(...left), last: Math.max(...left) } : null;
}
/** They hang back until she is under the arch, then come on through. Returns the ones that have run into a fallen arch. */
export function stepBoats(g: Game, ship: Target, shut: boolean, dt: number): Target[] {
  const wreck: Target[] = [], past = ship.pos.z < THROUGH;
  for (let i = 0; i < BOATS; i++) {
    const t = g.targets.get(boatId(i));
    if (!t || t.hull <= 0) continue;
    const want = ship.pos.z + (past ? 190 : 600) + row(i), z = t.pos.z - clamp((t.pos.z - want) * 0.3, 0, !past ? 42 : t.pos.z < PASSED ? CHASE : shut ? RUSH : NARROWS) * dt;
    t.pos.set(laneX(z) + side(i), 4, z);
    if (shut && Math.abs(z - SPAN.z) < 40) wreck.push(t);
  }
  return wreck;
}

/* -------------------------------------------------------------- the look */
type Box = [x: number, y: number, z: number, w: number, h: number, l: number, colour: string];
/** Boxes glued into one painted shape. Bow to -Z. */
function shape(boxes: Box[]): BufferGeometry {
  const c = new Color();
  const parts = boxes.map(([x, y, z, w, h, l, paint]) => {
    const b = new BoxGeometry(w, h, l).translate(x, y, z), n = b.attributes.position.count, col = new Float32Array(n * 3);
    c.set(paint); for (let i = 0; i < n; i++) c.toArray(col, i * 3);
    b.setAttribute('color', new BufferAttribute(col, 3));
    return b;
  });
  const out = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return out;
}
const RED = '#c2452f', BOOT = '#3a2a35', CREAM = '#efe4c8', DECK = '#8a5a44', STEEL = '#4c5160', GOLD = '#f2a63c';
function patience(): [BufferGeometry, BufferGeometry] {
  const hull: Box[] = [
    [0, 0, 4, 16, 5, 58, BOOT], [0, 4.2, 4, 16.6, 4.6, 58, RED], [0, 0, -28, 12, 5, 8, BOOT], [0, 4.7, -28, 12.6, 5.6, 8, RED], [0, 0.4, -33.5, 6.5, 5, 5, BOOT], [0, 5.6, -33.8, 7.4, 6.4, 5.6, RED],
    [0, 6.8, 4, 15.4, 0.8, 57, DECK], [0, 7.7, -28, 11.6, 0.8, 8, DECK], [0, 9.2, -34, 5.4, 1, 5, CREAM],
    // House at the stern, with a tall yellow funnel.
    [0, 11, 23, 14, 8, 14, CREAM], [0, 16.6, 22, 12, 4, 10, CREAM], [0, 19.2, 22, 15.4, 0.9, 11, RED], [0, 23, 27, 5, 8, 5, GOLD], [0, 27.4, 27, 5.6, 1.4, 5.6, BOOT], [0, 24, 19, 0.6, 9, 0.6, STEEL], [0, 26, 19, 5, 0.5, 0.5, STEEL],
    // The generator under its tarpaulin, and a winter of fuel and flour.
    [0, 11, -2, 11, 7.6, 13, '#4f7f78'], [0, 15.1, -2, 11.8, 0.8, 13.8, '#3c625e'], [-3.6, 9.5, 11, 6, 4.6, 7, '#b0803a'], [3.8, 9.2, 11, 6, 4, 7, '#7c8a5a'], [-3.6, 9.4, -15, 6, 4.4, 8, '#6f86a8'], [3.8, 10.2, -15, 6, 6, 8, '#a8563f'], [0, 9, -23, 7, 2, 4, '#7c8a5a'],
    // Derrick.
    [0, 15, 7.6, 1.4, 16, 1.4, GOLD], [0, 21, 0, 1, 1, 16, GOLD], [-8, 9.6, 18, 1.2, 1.8, 7, GOLD], [8, 9.6, 18, 1.2, 1.8, 7, GOLD],
  ];
  const lit: Box[] = [];
  for (let i = -2; i <= 2; i++) { lit.push([i * 2.3, 17, 16.9, 1.5, 1.7, 0.3, '#ffe9a8']); for (const s of [-1, 1]) lit.push([s * 7.1, 11.6, 23 + i * 2.6, 0.3, 1.5, 1.3, '#ffd98a']); }
  lit.push([0, 29, 19, 1.2, 1.2, 1.2, '#fff6d8'], [-8.7, 9, -20, 0.8, 0.8, 0.8, '#ff5a4a'], [8.7, 9, -20, 0.8, 0.8, 0.8, '#7dffb0'], [0, 11, -8.8, 3, 1.4, 0.4, '#ffb648']);
  return [shape(hull), shape(lit)];
}
function raider(): [BufferGeometry, BufferGeometry] {
  return [shape([
    [0, 0.8, 1, 6.4, 3, 18, '#2c2f3d'], [0, 1.1, -9.5, 4.6, 2.8, 4, '#2c2f3d'], [0, 1.4, -12.4, 2.4, 2.4, 3, '#2c2f3d'], [0, 2.3, 1, 6.6, 0.6, 18, '#a3392f'], [0, 4, 3, 4.4, 3, 6, '#5a6070'], [0, 5.9, 3.6, 4.8, 0.8, 5, '#2c2f3d'],
    [0, 3.4, -5, 2.4, 1.6, 2.4, '#454b5c'], [-0.5, 4.4, -7.4, 0.5, 0.5, 5, '#1f2130'], [0.5, 4.4, -7.4, 0.5, 0.5, 5, '#1f2130'], [0, 7.6, 5, 0.4, 3.4, 0.4, '#454b5c'], [-2, 2.6, 9.4, 1.4, 2.4, 2.2, '#1f2130'], [2, 2.6, 9.4, 1.4, 2.4, 2.2, '#1f2130'],
  ]), shape([[0, 4.4, -0.1, 3.8, 1, 0.3, '#ff7a4a'], [0, 9.4, 5, 0.9, 0.9, 0.9, '#ff4a3a']])];
}

export function createConvoyView() {
  const root = new Group(), skin = makeToon({ id: 46, vertexColors: true, rim: 0.4 }), glow = makeToon({ id: 46, vertexColors: true, glow: 1, shadow: false });
  const shapes = [patience(), raider()], build = (k: number) => { const m = new Group(); m.add(new Mesh(shapes[k][0], skin), new Mesh(shapes[k][1], glow)); m.visible = false; root.add(m); return m; };
  const ship = build(0), fleet = Array.from({ length: BOATS }, () => build(1)), at = new Vector3(), v = new Vector3();
  let foam = 0, n = 0, sink = 0;
  /** White water off both bows and a trail behind. */
  const wake = (fx: Fx, m: Group, long: number, wide: number, speed: number) => {
    if (speed < 3) return;
    const c = Math.cos(m.rotation.y), s = Math.sin(m.rotation.y), k = clamp(speed / 30, 0.3, 1);
    for (const e of [-1, 1]) {
      const x = e * wide * 0.7, z = -long * 0.86;
      fx.puff({ pos: at.set(m.position.x + x * c + z * s, 1, m.position.z - x * s + z * c), vel: v.set(e * 8 * c, 5 * k, -e * 8 * s), size: 2.4 * k, grow: 5, life: 0.8, colour: '#e4f1f0' });
    }
    const z = long, x = (hash2(++n, 3) - 0.5) * wide * 1.6;
    fx.puff({ pos: at.set(m.position.x + x * c + z * s, 0.8, m.position.z - x * s + z * c), vel: v.set(0, 1, 0), size: 3 * k, grow: 5, life: 2.2, colour: n % 2 ? '#dbeceb' : '#b4ced0' });
  };
  const ride = (m: Group, x: number, z: number, t: number, i: number, k: number) => {
    // Guests get her place ten times a second, so everything glides to where it should be.
    if (!m.visible || Math.abs(m.position.z - z) > 120) m.position.set(x, 0, z);
    m.visible = true;
    m.position.set(lerp(m.position.x, x, k), Math.sin(t * 1.1 + i) * 0.7, lerp(m.position.z, z, k));
    m.rotation.set(Math.sin(t * 0.8 + i) * 0.02, laneYaw(m.position.z), Math.sin(t * 1.3 + i * 2) * 0.03, 'YXZ');
  };
  return {
    root,
    /** Where she is drawn, for the marker. */
    ship: ship.position,
    draw(g: Game, dt: number, way: Way, eye: Vector3) {
      const p = g.targets.get(SHIP.id), k = 1 - Math.exp(-9 * dt), t = g.time;
      if (!p) { ship.visible = false; return; }
      ride(ship, p.pos.x, p.pos.z, t, 0, k);
      if (p.hull <= 0) { sink += dt; ship.position.y = -sink * 5; ship.rotation.x = -Math.min(0.5, sink * 0.12); } else sink = 0;
      const puff = dt > 0 && (foam += dt) > 0.11;
      if (puff) foam = 0;
      const near = (m: Group) => m.position.distanceTo(eye) < 1700;
      if (puff && near(ship)) {
        wake(g.fx, ship, SHIP.half, SHIP.wide, way.v);
        const hurt = p.hull < 45, c = Math.cos(ship.rotation.y), s = Math.sin(ship.rotation.y);
        g.fx.puff({ pos: at.set(ship.position.x + 27 * s, 29, ship.position.z + 27 * c), vel: v.set(3, 6, 5), size: 1.6, grow: 4, life: 2.4, colour: '#4a4654' });
        if (hurt && n % 2) g.fx.puff({ pos: at.set(ship.position.x - 8 * s, 14, ship.position.z - 8 * c), vel: v.set(2, 9, 4), size: 3, grow: 8, life: 2.6, colour: '#2f2b3a' });
      }
      fleet.forEach((m, i) => {
        const b = g.targets.get(boatId(i));
        if (!b || b.hull <= 0) { m.visible = false; return; }
        ride(m, b.pos.x, b.pos.z, t, i + 1, k); m.rotation.x += 0.05;
        if (!puff || !near(m)) return;
        wake(g.fx, m, 11, 4, 30);
        // They shoot at her too: a flash on the bow and a splash somewhere near her.
        if (b.pos.z - p.pos.z < 760 && hash2(++n, i, 7) > 0.8) {
          g.fx.puff({ pos: at.set(m.position.x, 5, m.position.z - 12), size: 1.4, grow: 8, life: 0.09, colour: '#ffe2a0', lit: true });
          const a = hash2(n, i, 8) - 0.5; g.fx.puff({ pos: at.set(ship.position.x + a * 70, 2, ship.position.z + 20 + 40 * hash2(n, i, 9)), vel: v.set(0, 17, 0), size: 1.8, grow: 4, life: 0.8, colour: '#e4f1f0' });
        }
      });
    },
    dispose() { shapes.flat().forEach((s) => s.dispose()); skin.dispose(); glow.dispose(); },
  };
}
