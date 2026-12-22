import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { App, Loadout, MatchSetup, Session } from '@/contracts';
import { screens } from '@/engine/content';
import { createLobby } from '@/menus/screens/duel';

const load = (callsign: string, jet: Loadout['jet'] = 'f22'): Loadout => ({ jet, skin: { pattern: 'plain', main: '#fff', second: '#fff', tips: '#fff' }, callsign, stations: ['heat', 'radar', 'heat', 'laser'] });

/** Two machines and a link with delay between them. */
function pair() {
  const wire: (() => void)[] = [];
  const side = (role: 'host' | 'guest', l: Loadout) => {
    const starts = new Set<(s: MatchSetup) => void>(), changes = new Set<() => void>();
    const s = { role, state: 'connected', code: 'KFTP', me: role === 'host' ? 'p1' : 'p2', mate: null as Session['mate'], onStart: (f: (s: MatchSetup) => void) => { starts.add(f); return () => starts.delete(f); }, onChange: (f: () => void) => { changes.add(f); return () => changes.delete(f); } };
    const played: MatchSetup[] = [], went: string[] = [], walk: ((l: Loadout) => void)[] = [];
    const app = { session: s, profile: { loadout: l, callsign: l.callsign, walked: false, settings: { walk: 'skip' } }, play: async (x: MatchSetup) => void played.push(x), go: (id: string, p: { done?: (l: Loadout) => void } = {}) => { went.push(id); if (p.done) walk.push(p.done); } } as unknown as App;
    return { s, app, l, played, went, walk, starts, changes, fire: () => [...changes].forEach((f) => f()) };
  };
  const a = side('host', load('Ann')), b = side('guest', load('Bo', 'su35'));
  for (const [x, y] of [[a, b], [b, a]] as const) {
    Object.assign(x.s, {
      setReady(l: Loadout, ready: boolean) { wire.push(() => { y.s.mate = { id: x.s.me, callsign: l.callsign, loadout: l, ready }; y.fire(); }); },
      start(m: MatchSetup) { wire.push(() => [...y.starts].forEach((f) => f({ ...m, me: 'p2' }))); [...x.starts].forEach((f) => f(m)); },
    });
  }
  return { a, b, flush() { for (let i = 0; wire.length && i < 200; i++) wire.shift()!(); } };
}

describe('1v1 lobby', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it('flies only when both have pressed Fight, and again for the rematch', () => {
    const { a, b, flush } = pair();
    let la = createLobby(a.app, () => {}), lb = createLobby(b.app, () => {});
    // Neither knows the other until a first word arrives, and pressing before that still counts.
    expect(a.s.mate).toBeNull();
    la.press(); flush(); expect(a.played).toHaveLength(0);
    lb.press(); flush();
    expect([a.played.length, b.played.length]).toEqual([1, 1]);
    expect(a.played[0].players).toEqual(b.played[0].players);
    expect([a.played[0].me, b.played[0].me]).toEqual(['p1', 'p2']);
    // One press must not be enough, though both were ready a match ago.
    la = createLobby(a.app, () => {}); la.press(true); flush(); expect(a.played).toHaveLength(1);
    lb = createLobby(b.app, () => {}); lb.press(true); flush();
    expect([a.played.length, b.played.length]).toEqual([2, 2]);
  });
  it('waits for both seats, and flies with what they chose on the way', () => {
    const { a, b, flush } = pair();
    const has = screens.has.bind(screens);
    vi.spyOn(screens, 'has').mockImplementation((id) => id === 'walkout' || has(id));
    for (const x of [a, b]) (x.app.profile.settings as { walk: string }).walk = 'always';
    const la = createLobby(a.app, () => {}), lb = createLobby(b.app, () => {});
    lb.press(); la.press(); flush(); la.left(); lb.left();
    expect([a.went, b.went]).toEqual([['walkout'], ['walkout']]);
    b.walk[0](load('Bo', 'f16')); flush(); expect(a.played).toHaveLength(0);
    a.walk[0](load('Ann', 'f15')); flush();
    expect(b.played[0].players.map((p) => p.loadout.jet)).toEqual(['f15', 'f16']);
    expect(a.played[0].players).toEqual(b.played[0].players);
  });
  it('starts once, whoever sits last, and ignores a lobby that was left', () => {
    for (const last of ['a', 'b'] as const) {
      const two = pair(), { a, b, flush } = two, first = last === 'a' ? 'b' : 'a';
      vi.spyOn(screens, 'has').mockReturnValue(true);
      for (const x of [a, b]) (x.app.profile.settings as { walk: string }).walk = 'always';
      const la = createLobby(a.app, () => {}), lb = createLobby(b.app, () => {}), start = vi.spyOn(a.s as unknown as Session, 'start');
      la.press(); lb.press(); flush(); start.mockClear();
      two[first].walk[0](two[first].l); flush(); two[last].walk[0](two[last].l); flush();
      expect(start).toHaveBeenCalledTimes(1);
      expect([a.played.length, b.played.length, a.went.length, b.went.length]).toEqual([1, 1, 1, 1]);
      expect(la.over && lb.over).toBe(true);
      vi.restoreAllMocks();
    }
  });
  it('counts someone who stepped back to the lobby as seated', () => {
    const { a, b, flush } = pair();
    vi.spyOn(screens, 'has').mockReturnValue(true);
    for (const x of [a, b]) (x.app.profile.settings as { walk: string }).walk = 'always';
    const la = createLobby(a.app, () => {}), lb = createLobby(b.app, () => {});
    la.press(); lb.press(); flush(); la.resume(); flush();
    b.walk[0](b.l); flush();
    expect([a.played.length, b.played.length]).toEqual([1, 1]);
  });
  it('starts 20 s after the first is seated', () => {
    const { a, b, flush } = pair();
    vi.spyOn(screens, 'has').mockReturnValue(true);
    for (const x of [a, b]) (x.app.profile.settings as { walk: string }).walk = 'always';
    createLobby(a.app, () => {}).press(); createLobby(b.app, () => {}).press(); flush();
    b.walk[0](b.l); flush();
    vi.advanceTimersByTime(19000); flush(); expect(a.played).toHaveLength(0);
    vi.advanceTimersByTime(1500); flush();
    expect([a.played.length, b.played.length]).toEqual([1, 1]);
  });
  it('comes back to the 1v1 screen if the mate leaves on the way', () => {
    const { a, b, flush } = pair();
    vi.spyOn(screens, 'has').mockReturnValue(true);
    for (const x of [a, b]) (x.app.profile.settings as { walk: string }).walk = 'always';
    createLobby(a.app, () => {}).press(); createLobby(b.app, () => {}).press(); flush();
    a.s.state = 'idle'; a.s.mate = null; a.fire();
    expect(a.went).toEqual(['walkout', 'duel']);
  });
});
