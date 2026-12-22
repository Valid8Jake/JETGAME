import { afterEach, describe, expect, it, vi } from 'vitest';
import type { App, Loadout, MatchSetup, Session } from '@/contracts';
import '@/engine/content';
import { createLobby } from '@/menus/screens/duel';

const load = (callsign: string, jet: Loadout['jet'] = 'f22'): Loadout => ({ jet, skin: { pattern: 'plain', main: '#fff', second: '#fff', tips: '#fff' }, callsign, stations: ['heat', 'radar', 'heat', 'laser'] });

/** Two machines and a link with delay between them. */
function pair() {
  const wire: (() => void)[] = [];
  const side = (role: 'host' | 'guest', l: Loadout) => {
    const starts = new Set<(s: MatchSetup) => void>(), changes = new Set<() => void>();
    const s = { role, state: 'connected', code: 'KFTP', me: role === 'host' ? 'p1' : 'p2', mate: null as Session['mate'], onStart: (f: (s: MatchSetup) => void) => { starts.add(f); return () => starts.delete(f); }, onChange: (f: () => void) => { changes.add(f); return () => changes.delete(f); } };
    const played: MatchSetup[] = [], went: string[] = [];
    const app = { session: s, profile: { loadout: l, callsign: l.callsign, settings: {} }, game: {}, save() {}, play: async (x: MatchSetup) => void played.push(x), go: (id: string) => void went.push(id) } as unknown as App;
    return { s, app, l, played, went, starts, changes, fire: () => [...changes].forEach((f) => f()) };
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
  afterEach(() => { vi.restoreAllMocks(); });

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
  it('flies with what each last had on the jet', () => {
    const { a, b, flush } = pair(), la = createLobby(a.app, () => {}), lb = createLobby(b.app, () => {});
    a.app.profile.loadout = load('Ann', 'f15'); b.app.profile.loadout = load('Bo', 'f16');
    lb.press(); la.press(); flush();
    expect(b.played[0].players.map((p) => p.loadout.jet)).toEqual(['f15', 'f16']);
    expect(a.played[0].players).toEqual(b.played[0].players);
  });
  it('starts exactly once, whoever is ready last', () => {
    for (const last of ['a', 'b'] as const) {
      const { a, b, flush } = pair(), la = createLobby(a.app, () => {}), lb = createLobby(b.app, () => {}), start = vi.spyOn(a.s as unknown as Session, 'start');
      flush();
      const [one, two] = last === 'a' ? [lb, la] : [la, lb];
      one.press(); flush(); expect(start).not.toHaveBeenCalled();
      two.press(); flush(); a.fire(); b.fire(); flush();
      expect(start).toHaveBeenCalledTimes(1);
      expect([a.played.length, b.played.length]).toEqual([1, 1]);
      expect(la.over && lb.over).toBe(true);
    }
  });
  it('changing your mind, or leaving for the hangar, takes the ready back', () => {
    const { a, b, flush } = pair(), la = createLobby(a.app, () => {}), lb = createLobby(b.app, () => {});
    lb.press(); flush(); lb.press(); flush(); la.press(); flush(); expect(a.played).toHaveLength(0);
    la.left(); flush(); lb.press(); flush();
    expect([a.played.length, b.played.length]).toEqual([0, 0]);
    // Back from the hangar with another jet.
    a.app.profile.loadout = load('Ann', 'f18'); createLobby(a.app, () => {}).press(); flush();
    expect([a.played.length, b.played.length]).toEqual([1, 1]);
    expect(b.played[0].players[0].loadout.jet).toBe('f18');
  });
});
