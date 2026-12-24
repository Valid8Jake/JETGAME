import { describe, expect, it } from 'vitest';
import { createPilot, createSim, plainLoadout } from '@/ai';
import { createCombat } from '@/combat';
import type { GameEvent, MapId, MatchSetup, Settings } from '@/contracts';
import { arrive, begin, convoy, createBotFight, JETS, LEADER, WAVES, WINGMAN } from '@/modes/bots';
import { SKILLS } from '@/ai/skill';
import { createWorld } from '@/world';
import { Vector3 } from 'three';

const DT = 1 / 60;
/** The whole mode without a screen. `fly` puts a bot in the player's seat; without it the player sits still in the air and nothing shoots. */
function rig(o: { map?: MapId; seed?: number; difficulty?: Settings['difficulty']; pair?: boolean; guest?: boolean; fly?: Settings['difficulty'] } = {}) {
  const map = o.map ?? 'islands', seed = o.seed ?? 7, sim = createSim({ map, seed }, { difficulty: o.difficulty ?? 'normal' }), g = sim.game, plain = g.addJet, log: GameEvent[] = [];
  const setup: MatchSetup = { mode: 'bots', map, seed, me: 'p1', players: [{ id: 'p1', team: 'blue', loadout: { ...plainLoadout('f22'), callsign: 'Ace' }, bot: false }, o.pair ? { id: 'p2', team: 'blue', loadout: { ...plainLoadout('f15'), callsign: 'Mate' }, bot: false } : { id: 'finch', team: 'blue', loadout: WINGMAN, bot: true }] };
  g.setup = setup; let done: Record<string, unknown> | null = null;
  g.finish = (_s, p) => { done = p ?? null; };
  let inside = false;
  g.addJet = (j) => {
    if (inside) return plain(j);
    inside = true;
    const s = o.fly ? sim.add(j, createPilot(j.bot ? (j.skill ?? g.settings.difficulty) : o.fly)) : plain(j);
    inside = false; s.bot = !!j.bot;
    return s;
  };
  if (o.guest) { setup.me = 'p2'; g.isHost = false; g.setup = setup; }
  const mode = createBotFight(setup), combat = o.fly ? createCombat(g) : null;
  mode.start(g); g.bus.on((e) => log.push(e));
  return {
    g, mode, log, get done() { return done; },
    run(sec: number) { for (let i = 0; i < sec * 60 && !done; i++) { if (combat) sim.tick(() => { combat.tick(DT); mode.tick(DT); }); else { mode.tick(DT); g.time += DT; } } },
    kill(target: string, by: string, weapon = 'heat', dist = 900) { const j = g.jets.get(target); if (j) { j.alive = false; j.hull = 0; } else g.targets.get(target)!.hull = 0; g.bus.emit({ t: 'down', target, by, weapon, dist, pos: [0, 0, 0], streak: 1 }); },
    up: () => [...g.jets.values()].filter((j) => j.team === 'red' && j.alive).map((j) => j.id),
    stages: () => log.flatMap((e) => (e.t === 'stage' ? [e.name] : [])),
  };
}

describe('bot fights', () => {
  it('sends five waves, the last with their leader, then you win', () => {
    const r = rig();
    WAVES.solo.forEach((n, i) => {
      r.run(7);
      expect(r.up()).toHaveLength(n + (i === 4 ? 1 : 0));
      expect(r.mode.hud().title).toBe(`WAVE ${i + 1} OF 5`);
      for (const id of r.up()) r.kill(id, 'p1');
      r.run(2);
    });
    expect(r.stages()).toEqual(['wave-1', 'wave-2', 'wave-3', 'wave-4', 'wave-5', 'won']);
    r.run(6);
    expect(r.done).toMatchObject({ won: true, title: 'You win', heads: ['Ace', 'Finch'], best: 'Five waves, and not a jet lost.' });
    expect((r.done as unknown as { rows: unknown[] }).rows[0]).toEqual({ label: 'Jets shot down', values: ['12', '0'] });
    expect(r.log.filter((e) => e.t === 'end')).toHaveLength(1);
  });
  it('ends when you are out of jets', () => {
    const r = rig();
    for (let i = 0; i < JETS; i++) { r.run(4); expect(r.g.me.alive).toBe(true); r.kill('p1', 'red-1'); }
    r.run(6);
    expect(r.done).toMatchObject({ won: false, title: 'You lose' });
  });
  it('with a mate it goes on until both are out, and a cleared wave brings you back', () => {
    const r = rig({ pair: true });
    r.run(7); expect(r.up()).toHaveLength(WAVES.pair[0]);
    for (let i = 0; i < JETS; i++) { r.kill('p1', 'red-1'); r.run(4); }
    expect(r.g.me.alive).toBe(false); expect(r.done).toBeNull(); expect(r.mode.hud().alert).toBe('OUT OF JETS');
    for (const id of r.up()) r.kill(id, 'p2');
    r.run(6);
    expect(r.stages()).toEqual(['wave-1', 'wave-2']);
    expect(r.g.jets.get('p2')!.alive).toBe(true);
  });
  it('gives a friend who rejoins the count the host has', () => {
    const a = rig({ pair: true }), b = rig({ pair: true, guest: true });
    a.run(7); for (const id of a.up()) a.kill(id, 'p2'); a.run(8);
    for (let i = 0; i < 3; i++) { a.kill('p2', 'red-1'); a.run(4); }
    a.kill('p2', 'red-1');
    b.run(0.1); b.g.time = a.g.time; b.g.bus.emit(a.log.filter((e) => e.t === 'stage').at(-1)!, true);
    const p2 = b.g.jets.get('p2')!; p2.alive = false;
    b.g.wire!.read(JSON.parse(JSON.stringify(a.g.wire!.pack(true))), a.g.time, true);
    b.run(1);
    // Five to start with, one for the wave, four gone.
    for (const r of [a, b]) expect(r.mode.hud().parts!.map((x) => x.value).slice(0, 2).sort()).toEqual(['0', '2']);
    expect(b.mode.hud().parts![2].value).toBe('2'); expect(p2.alive).toBe(false);
    b.run(3); expect(b.mode.hud().parts![2].value).toBe('2');
  });
  it('counts every jet a friend loses, also when word of a new jet comes before the jet', () => {
    const r = rig({ pair: true, guest: true }), p1 = r.g.jets.get('p1')!; p1.local = false;
    for (let i = 0; i < 3; i++) { r.run(1); r.kill('p1', 'red-1'); r.run(2.9); r.g.bus.emit({ t: 'spawn', id: 'p1' } as GameEvent, true); r.run(0.2); p1.alive = true; }
    r.run(1);
    r.g.isHost = true;
    expect((r.g.wire!.pack(true) as { s: number[][] }).s[0][0]).toBe(JETS - 3);
  });
  it('puts a count right that went wrong on the way, but not one that is only late', () => {
    const a = rig({ pair: true }), b = rig({ pair: true, guest: true }), jets = () => b.mode.hud().parts![2].value;
    const both = (sec: number) => { for (let i = 0; i < sec * 20; i++) { a.run(0.05); b.run(0.05); const x = a.g.wire!.pack(false); if (x) b.g.wire!.read(x, a.g.time, false); } };
    both(1); a.kill('p2', 'red-1'); b.kill('p2', 'red-1'); expect(jets()).toBe('4');
    // This one the guest never hears of.
    both(4); a.kill('p2', 'red-1'); both(1); expect(jets()).toBe('4'); both(3); expect(jets()).toBe('3');
    // The guest knows first.
    b.kill('p2', 'red-1'); both(0.6); expect(jets()).toBe('2'); a.kill('p2', 'red-1'); both(3); expect(jets()).toBe('2');
  });
  it.each(['islands', 'canyon', 'snow'] as MapId[])('starts and brings waves in inside the area on %s', (map) => {
    const w = createWorld({ map, seed: 7 }), far = (p: Vector3) => Math.hypot(p.x, p.z);
    for (const n of [0, 1]) {
      const at = begin(w, n), dir = new Vector3(0, 0, -1).applyQuaternion(at.quat);
      expect(far(at.pos)).toBeLessThan(6700);
      expect(w.sweep(at.pos, at.pos.clone().addScaledVector(dir, 1500), 10)).toBeNull();
      for (let k = 0; k < 12; k++) for (let i = 0; i < 5; i++) expect(far(arrive(w, at.pos, k * 31, i).pos)).toBeLessThan(7600);
    }
    w.dispose();
  });
  it('gives a spare jet for the whole convoy', () => {
    const r = rig();
    r.run(1);
    for (const t of r.g.targets.values()) r.kill(t.id, 'finch');
    expect(r.mode.hud().parts![2].value).toBe(String(JETS + 1));
    expect(r.mode.hud().topLeft).toBeUndefined();
  });
  it.each(['islands', 'canyon', 'snow'] as MapId[])('has clear air and firm ground on %s', (map) => {
    for (const seed of [7, 8]) {
      const w = createWorld({ map, seed }), t = convoy(w, seed);
      expect(t.length).toBeGreaterThan(2);
      for (const x of t) expect(x.kind === 'ship').toBe(w.water !== null && w.ground(x.pos.x, x.pos.z) < w.water);
      for (let n = 0; n < 5; n++) for (let i = 0; i < 5; i++) { const p = arrive(w, new Vector3(0, 300, 3000), seed * 31 + n * 7, i); expect(w.sweep(p.pos, p.pos.clone().addScaledVector(p.dir, 1200), 10)).toBeNull(); }
      w.dispose();
    }
  });
  it('a beginner stands a chance on normal', () => {
    // Slow, a poor shot, and forgets the flares: far weaker than any bot used to be.
    const all = SKILLS as Record<string, typeof SKILLS.easy>;
    all.beginner = { react: 0.9, wobble: 0.11, nerve: 0.5, patience: 6, settle: 0, gang: true, flares: 0.2, pull: 1, burst: 99, rest: 0, reach: 846, cobra: false };
    let lost = 0, kills = 0;
    for (const seed of [7, 8, 9]) {
      const r = rig({ seed, map: (['islands', 'canyon', 'snow'] as const)[seed % 3], fly: 'beginner' as 'easy' }); r.g.settings.aimHelp = 1; r.run(600);
      expect(r.done).toMatchObject({ won: true });
      for (const e of r.log) if (e.t === 'down') { if (e.target === 'p1') lost++; else if (e.by === 'p1' && e.target.startsWith('red')) kills++; }
    }
    delete all.beginner;
    expect(lost).toBeLessThan(6); expect(kills).toBeGreaterThan(9);
  }, 120000);
  it('runs start to finish with real weapons, the same way twice', () => {
    const go = () => { const r = rig({ fly: 'ace', difficulty: 'easy' }); r.run(900); return { done: r.done, stages: r.stages(), end: r.g.time, lead: r.g.jets.has(LEADER) }; };
    const a = go();
    expect(a.done).not.toBeNull();
    expect(go()).toEqual(a);
  }, 120000);
});
