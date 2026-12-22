import { describe, expect, it } from 'vitest';
import { createPilot, createSim, plainLoadout } from '@/ai';
import { createCombat } from '@/combat';
import type { DuelRule, GameEvent, MapId, MatchSetup, Settings } from '@/contracts';
import { createDuel, type DuelResults } from '@/modes/duel';

type Skill = Settings['difficulty'];
/** A whole 1v1 between two bots, with no screen. */
function match(rule: DuelRule, o: { map?: MapId; seed?: number; a?: Skill; b?: Skill; secs?: number } = {}) {
  const map = o.map ?? 'islands', seed = o.seed ?? 7, sim = createSim({ map, seed }), g = sim.game, plain = g.addJet, log: GameEvent[] = [];
  const seat = (id: string, team: 'blue' | 'red') => ({ id, team, bot: true, loadout: { ...plainLoadout('f22'), callsign: id } });
  const setup: MatchSetup = { mode: 'duel', map, seed, rule, me: 'p1', players: [seat('p1', 'blue'), seat('p2', 'red')] };
  let done: DuelResults | null = null, inside = false;
  g.setup = setup; g.rule = rule; g.finish = (_s, p) => { done = p as unknown as DuelResults; };
  g.addJet = (j) => { if (inside) return plain(j); inside = true; const s = sim.add(j, createPilot((j.id === 'p1' ? o.a : o.b) ?? 'normal')); inside = false; return s; };
  const mode = createDuel(setup);
  mode.start(g);
  // In this order, as the engine does: the mode hears a hit before its damage is taken off.
  const c = createCombat(g);
  g.bus.on((e) => log.push(e));
  for (let i = 0; i < (o.secs ?? 900) * 60 && !done; i++) sim.tick(() => { c.tick(1 / 60); mode.tick(1 / 60); });
  sim.dispose();
  const downs = log.filter((e) => e.t === 'down');
  return { done: done as DuelResults | null, time: Math.round(g.time), rounds: log.filter((e) => e.t === 'stage').length, shots: log.filter((e) => e.t === 'fire' && e.weapon !== 'gun').length, how: downs.map((e) => `${e.t === 'down' && `${e.target}<${e.by === e.target ? 'self' : e.by}:${e.weapon}`}`) };
}

describe('bots in every kind of 1v1', () => {
  it.each(['classic', 'guns', 'ladder', 'ring', 'joust', 'catmouse'] as DuelRule[])('%s runs from start to finish', (rule) => {
    const r = match(rule, { map: rule === 'catmouse' ? 'canyon' : 'islands' });
    expect(r.done).not.toBeNull();
    if (rule === 'guns') expect(r.shots).toBe(0);
  }, 60000);
  it('an ace wins the joust from either side, and not every pass ends in a tie', () => {
    for (const [a, b, won] of [['ace', 'easy', true], ['easy', 'ace', false]] as [Skill, Skill, boolean][]) {
      const r = match('joust', { a, b });
      expect(r.done!.won).toBe(won); expect(r.how.length).toBeLessThan(r.rounds * 2);
    }
  }, 60000);
  it('goes the same way twice', () => expect(match('joust')).toEqual(match('joust')), 60000);
});
