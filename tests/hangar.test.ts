import { describe, expect, it, vi } from 'vitest';
import type { App, Loadout, MatchSetup } from '../src/contracts';
import { fits, WEAPONS } from '../src/combat/weapons';
import { type Boarding, seated, watch } from '../src/menus/hangar/flow';
import { choices, nextFor, READY_SETS, refusal, setIndex, tidy, withLoadouts } from '../src/menus/hangar/sets';
const load = (o: Partial<Loadout> = {}): Loadout => ({ jet: 'f15', skin: { pattern: 'plain', main: '#fff', second: '#fff', tips: '#fff' }, callsign: 'A', stations: ['heat', 'radar', 'laser', 'bunker'], ...o });
describe('loadouts', () => {
  it('ready-made sets only use weapons that are open and fit', () => {
    for (const s of READY_SETS) s.stations.forEach((id, i) => { expect(WEAPONS[id].stage1).toBe(true); expect(fits(id, i)).toBe(true); });
    expect(new Set(READY_SETS.map((s) => s.stations.join())).size).toBe(3);
    expect(setIndex(READY_SETS[2].stations)).toBe(2);
  });
  it('cycling a station visits every choice and comes back', () => {
    for (let i = 0; i < 4; i++) { let id = choices(i)[0]; const seen = new Set([id]); for (let k = 1; k < choices(i).length; k++) seen.add((id = nextFor(id, i))); expect(seen.size).toBe(choices(i).length); expect(nextFor(id, i)).toBe(choices(i)[0]); }
  });
  it('says why a weapon cannot hang somewhere', () => {
    expect(refusal('laser', 0)).toMatch(/Wingtips/); expect(refusal('bunker', 1)).toMatch(/belly/); expect(refusal('cruise', 3)).toMatch(/later/); expect(refusal('bunker', 3)).toBeNull();
  });
  it('mends locked jets and weapons from old saves', () => {
    const l = tidy(load({ jet: 'sr71', stations: ['laser', 'bunker', 'swarm', 'cruise'] }));
    expect(l.jet).toBe('f22'); l.stations.forEach((id, i) => { expect(fits(id, i)).toBe(true); expect(WEAPONS[id].stage1).toBe(true); });
  });
});
describe('starting the match', () => {
  const setup: MatchSetup = { mode: 'duel', map: 'islands', seed: 1, me: 'p1', players: [{ id: 'p1', team: 'blue', loadout: load(), bot: false }, { id: 'p2', team: 'red', loadout: load(), bot: false }] };
  const fake = (mate?: { ready: boolean }) => {
    const session = { role: mate ? 'host' : 'solo', state: mate ? 'connected' : 'idle', mate: mate ? { id: 'p2', callsign: 'B', loadout: load({ jet: 'su35' }), ready: mate.ready } : null, setReady: vi.fn() };
    return { app: { profile: { loadout: load({ jet: 'f16' }), walked: false }, session, play: vi.fn(), save: vi.fn() } as unknown as App, session };
  };
  it('puts picked loadouts in and leaves the original alone', () => { expect(withLoadouts(setup, { p1: load({ jet: 'f18' }) }).players[0].loadout.jet).toBe('f18'); expect(setup.players[0].loadout.jet).toBe('f15'); });
  it('hands over to the mode once', () => { const { app } = fake(), done = vi.fn(), p: Boarding = { setup, done }; seated(app, p); seated(app, p); watch(app, p); expect(done).toHaveBeenCalledTimes(1); expect(app.play).not.toHaveBeenCalled(); });
  it('waits for the mate, then starts with both loadouts', () => {
    const { app, session } = fake({ ready: false }), p: Boarding = { setup }; seated(app, p); expect(app.play).not.toHaveBeenCalled();
    session.mate!.ready = true; watch(app, p);
    const s = vi.mocked(app.play).mock.calls[0][0]; expect(s.players.map((x) => x.loadout.jet)).toEqual(['f16', 'su35']);
  });
  it('starts 20 s after the first one is ready', () => { const { app } = fake({ ready: true }), p: Boarding = { setup }; expect(watch(app, p, 0)).toBe(20); watch(app, p, 19000); expect(app.play).not.toHaveBeenCalled(); watch(app, p, 20100); expect(app.play).toHaveBeenCalledTimes(1); });
});
