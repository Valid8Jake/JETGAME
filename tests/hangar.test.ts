import { afterEach, describe, expect, it, vi } from 'vitest';
import type { App, JetId, Loadout } from '../src/contracts';
import { fits, WEAPONS } from '../src/combat/weapons';
import { defaultProfile, loadProfile } from '../src/engine/profile';
import { fly, onEscape, retry } from '../src/menus/hangar/flow';
import { choices, nextFor, READY_SETS, refusal, setIndex, tidy } from '../src/menus/hangar/sets';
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
    expect(refusal('laser', 0)).toMatch(/Wingtips/); expect(refusal('bunker', 1)).toMatch(/belly/); expect(refusal('cruise', 0)).toMatch(/Wingtips/); expect(refusal('cruise', 3)).toBeNull(); expect(refusal('bunker', 3)).toBeNull();
  });
  it('mends locked jets and weapons from old saves', () => {
    const l = tidy(load({ jet: 'zeppelin' as JetId, stations: ['laser', 'bunker', 'swarm', 'cruise'] }));
    expect(l.jet).toBe('f22'); l.stations.forEach((id, i) => { expect(fits(id, i)).toBe(true); expect(WEAPONS[id].stage1).toBe(true); });
  });
});
describe('into the air', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const fake = (works: boolean) => { const app = { game: null as unknown, profile: { loadout: load({ jet: 'uh60' }) }, save: vi.fn(), go: vi.fn(), play: vi.fn(async () => { if (works) app.game = {}; }), restart: vi.fn() }; return app; };
  it('goes straight to a flight with a jet that may fly', async () => {
    const app = fake(true); fly(app as unknown as App); await Promise.resolve();
    expect(app.play).toHaveBeenCalledTimes(1); expect(app.play.mock.calls[0 as never]).toMatchObject([{ mode: 'free', players: [{ loadout: { jet: 'f22' } }] }]); expect(app.go).not.toHaveBeenCalled();
  });
  it('offers another try when the level will not load', async () => {
    const app = fake(false); fly(app as unknown as App); await new Promise((r) => setTimeout(r)); expect(app.go).toHaveBeenCalledWith('stuck');
    app.go.mockClear(); retry(app as unknown as App); await new Promise((r) => setTimeout(r)); expect(app.restart).toHaveBeenCalledTimes(1); expect(app.go).toHaveBeenCalledWith('stuck');
  });
  it('a DJI trigger does not leave the hangar, other Back buttons and Escape do', () => {
    const heard: Record<string, (e: unknown) => void> = {}, back = vi.fn(), app = { input: { active: 'dji' } };
    vi.stubGlobal('addEventListener', (k: string, f: (e: unknown) => void) => { heard[k] = f; });
    onEscape(app as unknown as App, back);
    const esc = (nav: boolean) => heard.keydown({ code: 'Escape', nav, defaultPrevented: false, preventDefault() {} });
    esc(true); expect(back).not.toHaveBeenCalled(); esc(false); app.input.active = 'pad'; esc(true); expect(back).toHaveBeenCalledTimes(2);
  });
  it('a save from before the walk-out went still loads', () => {
    const old = { ...defaultProfile(), walked: true, callsign: 'Ann', settings: { ...defaultProfile().settings, walk: 'first', shake: 3 } };
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(old) });
    const p = loadProfile(); expect(p.callsign).toBe('Ann'); expect(p.settings.shake).toBe(3); expect('walk' in p.settings).toBe(false);
  });
});
