import { describe, expect, it } from 'vitest';
import { createPilot, createSim, giveOrder, plainLoadout } from '@/ai';
import { combatRules, createCombat } from '@/combat';
import type { Target, WeaponId } from '@/contracts';
import { lookQuat, Vector3 } from '@/core/math';

const DT = 1 / 60;
const armed = (w: WeaponId) => ({ ...plainLoadout('f15'), stations: [w, w, w, w] as [WeaponId, WeaponId, WeaponId, WeaponId] });
/** One bot sent at one ground target. */
function raid(w: WeaponId, kind: Target['kind'], secs = 60) {
  const sim = createSim({ map: 'islands', seed: 7 }), g = sim.game;
  let x = 0, z = 0;
  // Fairly flat: open water for a ship, dry ground for the rest.
  for (let i = 0; i < 4000; i++) { x = -2500 + (i % 63) * 80; z = -2500 + Math.floor(i / 63) * 80; const h = g.world.ground(x, z); if ((kind === 'ship' ? h < -3 : h > 4 && h < 60) && [[40, 0], [-40, 0], [0, 40], [0, -40]].every(([a, b]) => Math.abs(g.world.ground(x + a, z + b) - h) < (kind === 'ship' ? 2 : 5))) break; }
  const pos = new Vector3(x, g.world.height(x, z) + 2, z), t: Target = { id: 't', kind, team: 'red', pos, radius: 5, hull: 80 };
  g.targets.set('t', t);
  const j = sim.add({ id: 'b', team: 'blue', loadout: armed(w) }, createPilot('normal')), c = createCombat(g);
  g.respawn('b', new Vector3(x, 600, z + 4500), lookQuat(new Vector3(0, 0, -1)), 210); giveOrder(j, { do: 'attack', target: 't' });
  let shots = 0, by = ''; g.bus.on((e) => { if (e.t === 'fire' && e.by === 'b' && e.weapon === w) shots++; if (e.t === 'down' && e.target === 't') by = e.weapon; });
  for (let i = 0; i < secs * 60 && t.hull > 0; i++) sim.tick(() => c.tick(DT));
  return { shots, by, alive: j.alive, time: Math.round(g.time) };
}
/** Two bots in the same jet, one with this weapon only, the other with heat seekers. */
function duel(w: WeaponId, seed: number, secs = 90) {
  const sim = createSim({ map: 'islands', seed }), g = sim.game, back = new Map<string, number>();
  const put = (id: string) => { const j = g.jets.get(id)!, p = g.world.spawn(j.team, 0); g.respawn(id, p.pos, p.quat, 210); j.safe = 2; };
  sim.add({ id: 'b', team: 'blue', loadout: armed(w) }, createPilot('ace')); sim.add({ id: 'r', team: 'red', loadout: armed('heat') }, createPilot('easy'));
  put('b'); put('r');
  const c = createCombat(g); let shots = 0, kills = 0, hits = 0;
  g.bus.on((e) => { if (e.t === 'fire' && e.by === 'b' && e.weapon === w) shots++; if (e.t === 'hit' && e.by === 'b' && e.weapon === w) hits++; if (e.t === 'down') { back.set(e.target, g.time + 2); if (e.by === 'b') kills++; } });
  for (let i = 0; i < secs * 60; i++) { sim.tick(() => c.tick(DT)); for (const [id, at] of back) if (g.time > at) { back.delete(id); put(id); } }
  return { shots, hits, kills };
}
/** Two bots with this and no gun, already going round each other close in. Seconds until one is down. */
function cramped(w: WeaponId, seed: number, secs = 150) {
  const sim = createSim({ map: 'islands', seed: 7 }), g = sim.game, x = 300 * seed, z = 900, y = g.world.height(x, z) + 500;
  sim.add({ id: 'b', team: 'blue', loadout: armed(w) }, createPilot('normal')); sim.add({ id: 'r', team: 'red', loadout: armed(w) }, createPilot('normal'));
  g.respawn('b', new Vector3(x, y, z), lookQuat(new Vector3(0, 0, -1)), 200); g.respawn('r', new Vector3(x + 190, y + 20, z), lookQuat(new Vector3(0, 0, 1)), 200);
  const c = createCombat(g); combatRules(g).noGun.add('b').add('r');
  let end = Infinity; g.bus.on((e) => { if (e.t === 'down') end = Math.min(end, g.time); });
  for (let i = 0; i < secs * 60 && end === Infinity; i++) sim.tick(() => { c.tick(DT); for (const j of g.jets.values()) j.flares = 0; });
  sim.dispose(); return end;
}
describe('bots and the other weapons', () => {
  it.each([['tank', 'truck'], ['antirad', 'radar'], ['cruise', 'ship'], ['rocket', 'truck'], ['swarm', 'truck']] as [WeaponId, Target['kind']][])('%s against a %s', (w, kind) => {
    const r = raid(w, kind);
    expect(r.shots).toBeGreaterThan(0); expect(r.by).not.toBe(''); expect(r.alive).toBe(true);
  }, 60000);
  it.each(['long', 'swarm', 'rocket'] as WeaponId[])('%s in a dogfight', (w) => {
    const r = [1, 2, 3, 4].map((seed) => duel(w, seed)), sum = (f: (x: ReturnType<typeof duel>) => number) => r.reduce((n, x) => n + f(x), 0);
    expect(sum((x) => x.shots)).toBeGreaterThan(0); expect(sum((x) => x.hits)).toBeGreaterThan(0); expect(sum((x) => x.kills)).toBeGreaterThan(0);
  }, 60000);
  // The weapon ladder. With long lances they used to circle for ever, too close to shoot.
  it.each(['long', 'radar', 'heat', 'swarm', 'rocket'] as WeaponId[])('%s and nothing else, starting too close', (w) => {
    for (const seed of [0, 1, 2]) expect(cramped(w, seed)).toBeLessThan(150);
  }, 60000);
});
