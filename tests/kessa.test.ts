import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Boom } from '@/contracts';
import { BARGES, BOATS, CARRIER, CATAPULTS, damFace, DAM, DAM_COLUMNS, GUNS, HALL, LANDING, RADARS, RIVER_DEPTH, RIVER_PATH, STRIKE_LEVEL } from '@/strike/site';
import { createWorld, maps } from '@/world';
const make = () => createWorld(STRIKE_LEVEL);
const placed = () => maps.get('snow').create(STRIKE_LEVEL).structures;
let seq = 0;
const boom = (x: number, y: number, z: number, radius: number, dig: number, power: number): Boom => ({ seq: ++seq, kind: 'blast', x, y, z, radius, dig, power, by: 't' });
const laser = (x: number, y: number, z: number) => boom(x, y, z, 24, 1, 3);
/** The stretch of river below the dam's own yard. */
const river = RIVER_PATH.filter((p) => p.z > HALL.z + 80);

describe('Kessa range', () => {
  it('leaves the river clear to fly from the sea to the bowl', () => {
    const w = make(), a = new Vector3(), b = new Vector3();
    for (let i = 1; i < river.length; i++) {
      expect(w.sweep(a.copy(river[i - 1]), b.copy(river[i]), 12)).toBeNull();
      for (const off of [-80, -40, 0, 40, 80]) expect(w.ground(river[i].x + off, river[i].z)).toBeLessThan(river[i].y - RIVER_DEPTH + 7);
    }
  });
  it('walls the river in, well above the way a jet flies up it', () => {
    const w = make(), inland = river.filter((p) => p.z < 1000 && p.z > -4000);
    for (const p of inland) for (const s of [-1, 1]) {
      let top = 0;
      for (let d = 0; d < 600; d += 10) top = Math.max(top, w.ground(p.x + s * d, p.z));
      expect(top).toBeGreaterThan(p.y - RIVER_DEPTH + 150);
    }
  });
  it('has every named structure whole at the start, and a stray blast nearby leaves the anchored ones up', () => {
    const w = make(), ids = ['dam', 'hall', 'bridge-1', 'bridge-2', 'ice-arch', 'carrier', 'strip', 'jammer', 'church', 'pier', 'lighthouse', ...RADARS.map((_, i) => `radar-${i + 1}`), ...BARGES.map((_, i) => `gun-${i + 3}`), ...GUNS.map((_, i) => `gun-${i + 1}`), ...BOATS.map((_, i) => `boat-${i + 1}`), ...[1, 2, 3, 4, 5, 6].map((i) => `orrin-${i}`)];
    for (const id of ids) expect(w.standing(id), id).toBe(1);
    // A harmless blast makes the world ask what still rests on the ground: everything must.
    for (const s of placed()) w.apply({ ...boom(s.x, s.y + 400, s.z, 395, 0, 0) });
    for (const id of ids) expect(w.standing(id), id).toBe(1);
  });
  it('loses the hall to two laser bombs, not one', () => {
    const w = make();
    const drop = (x: number) => { const h = w.sweep(new Vector3(x, 300, HALL.z), new Vector3(x, 60, HALL.z), 0.5)!; w.apply(laser(h.pos.x, h.pos.y, h.pos.z)); };
    drop(HALL.x - 18);
    expect(w.standing('hall')).toBeGreaterThan(0.4);
    expect(w.standing('hall')).toBeLessThan(0.85);
    drop(HALL.x + 18);
    expect(w.standing('hall')).toBeLessThan(0.4);
    expect(w.standing('dam')).toBeGreaterThan(0.95);
  });
  it('drops one column of the dam when its foot goes, and the lake with the middle one', () => {
    const w = make(), hit = (i: number) => { const p = damFace(i, DAM.base + 12); return w.apply(boom(p.x, p.y, p.z - 14, 15, 0, 5)); };
    const side = hit(-4), before = w.standing('dam');
    expect(side.blocks.filter((b) => b.fell).length).toBeGreaterThan(8);
    expect(before).toBeGreaterThan(0.85);
    hit(0);
    expect(before - w.standing('dam')).toBeGreaterThan(0.15);
    expect(w.sweep(new Vector3(DAM.x, 260, DAM.z - 400), new Vector3(DAM.x, 60, DAM.z - 400), 1)!.pos.y).toBeLessThan(150);
    for (let i = -DAM_COLUMNS.half; i <= DAM_COLUMNS.half; i++) hit(i);
    expect(w.standing('dam')).toBeLessThan(0.1);
  });
  it('drops a bridge when a tower goes, but only that half', () => {
    const w = make(), s = placed().find((q) => q.id === 'bridge-1')!;
    w.apply(laser(s.x + 55 * Math.cos(s.yaw), s.y + 12, s.z - 55 * Math.sin(s.yaw)));
    expect(w.standing('bridge-1')).toBeGreaterThan(0.35);
    expect(w.standing('bridge-1')).toBeLessThan(0.75);
  });
  it('gives the carrier a flat, clear deck', () => {
    const w = make(), top = (x: number, z: number) => w.sweep(new Vector3(x, 90, z), new Vector3(x, 5, z), 0.01)!.pos.y;
    for (let z = CARRIER.z - 160; z <= CARRIER.z + 160; z += 8) for (let x = -14; x <= 14; x += 7) expect(top(x, z)).toBeCloseTo(CARRIER.deck, 0);
    for (const c of CATAPULTS) expect(top(c.x, c.z)).toBeCloseTo(CARRIER.deck, 0);
    // In along the angled strip and off its end without touching anything.
    const f = new Vector3(-Math.sin(LANDING.yaw), 0, -Math.cos(LANDING.yaw)), at = (d: number, y: number) => new Vector3(LANDING.x, y, LANDING.z).addScaledVector(f, d);
    expect(w.sweep(at(-800, CARRIER.deck + 4 + 800 * LANDING.glide), at(0, CARRIER.deck + 4), 2.2)).toBeNull();
    expect(w.sweep(at(0, CARRIER.deck + 4), at(400, CARRIER.deck + 4), 2.2)).toBeNull();
  });
  it('cuts any other route clear and puts nothing on it', () => {
    const route = Array.from({ length: 40 }, (_, i) => new Vector3(1500 * Math.sin(i * 0.5), 120 + 90 * Math.sin(i * 0.9), 2000 - i * 260));
    const w = createWorld({ map: 'snow', seed: 11, route, routeWidth: 60 });
    expect(w.standing('dam')).toBe(0);
    for (let i = 1; i < route.length; i++) for (let k = 0; k < 8; k++) { const p = route[i - 1].clone().lerp(route[i], k / 8); expect(w.ground(p.x, p.z)).toBeLessThan(p.y - 30); }
  });
});
