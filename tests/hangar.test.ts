import { afterEach, describe, expect, it, vi } from 'vitest';
import type { App, JetId, Loadout } from '../src/contracts';
import { fits, WEAPONS } from '../src/combat/weapons';
import { defaultProfile, loadProfile } from '../src/engine/profile';
import { fly, onEscape, retry } from '../src/menus/hangar/flow';
import { READY_SETS, refusal, savedOf, tidy, useSaved } from '../src/menus/hangar/sets';
const load = (o: Partial<Loadout> = {}): Loadout => ({ jet: 'f15', skin: { pattern: 'plain', main: '#fff', second: '#fff', tips: '#fff' }, callsign: 'A', stations: ['heat', 'radar', 'laser', 'bunker'], ...o });
describe('loadouts', () => {
  it('ready-made sets only use weapons that are open and fit', () => {
    for (const s of READY_SETS) s.stations.forEach((id, i) => { expect(WEAPONS[id].stage1).toBe(true); expect(fits(id, i)).toBe(true); });
  });
  it('keeps five named loadouts, and the one in use is what is on the jet', () => {
    const p = { ...defaultProfile(), loadout: load({ jet: 'f15' }) }, s = savedOf(p);
    expect(s.list).toHaveLength(5); expect(s.list[0].loadout.jet).toBe('f15'); expect(new Set(s.list.map((x) => x.name)).size).toBe(5);
    s.list[0].loadout = tidy(load({ jet: 'f16', gun: 'heavy' })); p.loadout = structuredClone(s.list[0].loadout);
    useSaved(p, 2); expect(p.saved!.at).toBe(2); expect(p.loadout.callsign).toBe('A');
    useSaved(p, 2 - 2); expect(p.loadout).toMatchObject({ jet: 'f16', gun: 'heavy' });
    useSaved(p, -1); expect(p.saved!.at).toBe(4);
    for (const x of s.list) x.loadout.stations.forEach((id, i) => { expect(fits(id, i)).toBe(true); expect(WEAPONS[id].stage1).toBe(true); });
  });
  it('mends saved loadouts that are broken, one at a time', () => {
    const good = { name: '  My   very long loadout name ', loadout: load({ jet: 'su35' }) };
    const p = { ...defaultProfile(), saved: { at: 9, list: [null, good, { name: 7, loadout: { jet: 'x' } }] } } as unknown as ReturnType<typeof defaultProfile>, s = savedOf(p);
    expect(s.at).toBe(0); expect(s.list).toHaveLength(5); expect(s.list[1]).toMatchObject({ name: 'My very long l', loadout: { jet: 'su35', gun: 'vulcan' } });
    expect(s.list.every((x) => x.name && x.loadout.stations.length === 4)).toBe(true);
    expect(tidy(load({ gun: 'laser' as never })).gun).toBe('vulcan');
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
