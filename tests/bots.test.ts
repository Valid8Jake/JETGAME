import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createPilot, createSim, flyCourse, giveOrder, plainLoadout } from '@/ai';
import * as combat from '@/combat';
import type { JetState, LevelSpec, Settings } from '@/contracts';
import { lookQuat } from '@/core/math';
import { noise2 } from '@/core/noise';
import { STRIKE_LEVEL } from '@/strike/site';
import { CANYON, canyonAt } from '@/world/kits/canyon';
const winding = (seed: number, n: number, gap: number, wide: number) => Array.from({ length: n }, (_, i) => new Vector3((noise2(i * 0.8, seed, 3) - 0.5) * wide * 2, 70 + 20 * noise2(i * 0.5, seed, 9), -i * gap));

describe('route flying', () => {
  /** Down the middle of the real canyon: two bridges, three tunnels, 25 km. */
  const lane = (from: number, to: number) => { const out: Vector3[] = []; for (let q = from; q < to; q += 220) { const p = canyonAt(q).pos; out.push(new Vector3(p.x, 45, p.z)); } return out; };
  const run = (level: LevelSpec, skill: Settings['difficulty'], secs: number) => {
    const route = level.route!, sim = createSim(level), jet = sim.add({ id: 'bot', team: 'blue', loadout: plainLoadout('f22') }, createPilot(skill)), end = route[route.length - 1];
    let hits = 0, t = 0;
    sim.game.bus.on((e) => { if (e.t === 'hit') hits++; });
    sim.game.respawn('bot', route[0].clone(), lookQuat(route[1].clone().sub(route[0])), 200);
    while (t++ < secs * 60 && jet.alive && jet.pos.distanceTo(end) > 80) sim.tick();
    return { hits, alive: jet.alive, there: jet.pos.distanceTo(end) <= 80 };
  };
  it.each([1, 2, 3, 4, 5])('flies the whole canyon without a scratch, run %i', (seed) => {
    const skill = (['easy', 'normal', 'ace'] as const)[seed % 3];
    expect([skill, run({ map: 'canyon', seed, route: lane(300 + seed * 40, CANYON.length - 200) }, skill, 200)]).toEqual([skill, { hits: 0, alive: true, there: true }]);
  }, 60000);
  it('gets over a hill that stands in the way', () => { for (const seed of [1, 2, 3, 4, 5]) expect([seed, run({ map: 'canyon', seed, route: winding(seed, 20, 500, 500), routeWidth: 55 }, 'normal', 120)]).toEqual([seed, { hits: 0, alive: true, there: true }]); }, 60000);
  it('threads gates 22 m wide, and gives the same time twice', () => {
    const pts = lane(3000, 6300), level: LevelSpec = { map: 'canyon', seed: 9 };
    const fly = () => flyCourse(level, pts.map((pos) => ({ pos, radius: 11 })), { tries: 5 });
    const a = fly();
    expect(a.finished).toBe(true);
    expect(fly()).toEqual(a);
  }, 60000);
  it('goes through gates inverted when told to', () => {
    const pts = lane(3000, 5900), up: number[] = [];
    flyCourse({ map: 'canyon', seed: 9 }, pts.map((pos) => ({ pos, radius: 25, roll: Math.PI })), { tries: 1, onGate: (n, _g, me) => { if (n) up.push(new Vector3(0, 1, 0).applyQuaternion(me.quat).y); } });
    expect(up).toHaveLength(pts.length - 1);
    expect(Math.max(...up)).toBeLessThan(-0.7);
  }, 60000);
});

describe('wingman', () => {
  it('stays with its leader up the Kessa river', () => {
    const sim = createSim(STRIKE_LEVEL), r = STRIKE_LEVEL.route!, q = lookQuat(r[1].clone().sub(r[0])), end = r[r.length - 1];
    const lead = sim.add({ id: 'lead', team: 'blue', loadout: plainLoadout('f22') }, createPilot('normal')), wing = sim.add({ id: 'wing', team: 'blue', loadout: plainLoadout('f18') }, createPilot('normal'));
    giveOrder(lead, { do: 'route', points: r.map((pos) => ({ pos, radius: 30 })), top: 200 }); giveOrder(wing, { do: 'wing', leader: 'lead' });
    sim.game.respawn('lead', r[0].clone(), q, 200); sim.game.respawn('wing', r[0].clone().add(new Vector3(0, 0, 90)), q, 200);
    let hits = 0, far = 0;
    sim.game.bus.on((e) => { if (e.t === 'hit') hits++; });
    for (let t = 0; t < 7200 && lead.pos.distanceTo(end) > 100; t++) { sim.tick(); far = Math.max(far, wing.pos.distanceTo(lead.pos)); }
    expect(lead.pos.distanceTo(end)).toBeLessThan(101);
    expect(hits).toBe(0);
    expect(far).toBeLessThan(300);
  }, 60000);
});

/** Only once the real weapons are in. */
describe.skipIf(!('gunTarget' in combat))('dogfight', () => {
  const fight = (a: Settings['difficulty'], b: Settings['difficulty'], secs: number) => {
    let wins = 0, losses = 0;
    const log: string[] = [];
    // Six jets, each skill on each side.
    (['f16', 'f22', 'f15', 'su35', 'typhoon', 'f18'] as const).forEach((jet, i) => {
      const sim = createSim({ map: 'islands', seed: 1 + i }), g = sim.game, [ia, ib] = i % 2 ? ['p2', 'p1'] : ['p1', 'p2'], back = new Map<string, number>();
      const add = (id: string, skill: Settings['difficulty']) => sim.add({ id, team: id === 'p1' ? 'blue' : 'red', loadout: plainLoadout(jet) }, createPilot(skill));
      const put = (j: JetState) => { const p = g.world.spawn(j.team, 0); g.respawn(j.id, p.pos, p.quat, 210); j.safe = 3; };
      put(add(ia, a)); put(add(ib, b));
      const c = combat.createCombat(g);
      g.bus.on((e) => { if (e.t !== 'down') return; if (e.target === ia) losses++; else wins++; back.set(e.target, g.time + 2); log.push(`${e.target} ${e.weapon} ${g.time}`); });
      for (let t = 0; t < secs * 60; t++) { sim.tick(() => c.tick(1 / 60)); for (const [id, at] of back) if (g.time > at) { back.delete(id); put(g.jets.get(id)!); } }
    });
    return { wins, losses, log };
  };
  it('ace beats easy, clearly', () => { const r = fight('ace', 'easy', 100); expect(r.wins).toBeGreaterThan(r.losses * 1.8); }, 60000);
  it('normal beats easy', () => { const r = fight('normal', 'easy', 100); expect(r.wins).toBeGreaterThan(r.losses); }, 60000);
  it('goes the same way twice', () => expect(fight('ace', 'normal', 40).log).toEqual(fight('ace', 'normal', 40).log), 60000);
});
