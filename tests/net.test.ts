import { Quaternion, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Boom, Game, GameEvent, JetState, Loadout, MatchSetup } from '@/contracts';
import { createBus } from '@/engine/bus';
import { newJet, resetJet } from '@/flight';
import { cleanCode, newCode, type Link } from '@/net/link';
import { createSession, nameFor, type NetSession } from '@/net/session';
import { BEHIND, Clock, Track } from '@/net/smooth';

const LOADOUT: Loadout = { jet: 'f22', callsign: 'A', skin: { pattern: 'plain', main: '#fff', second: '#fff', tips: '#fff' }, stations: ['heat', 'radar', 'laser', 'bunker'] };
const SETUP: MatchSetup = { mode: 'free', map: 'islands', seed: 7, me: 'p1', players: [{ id: 'p1', team: 'blue', loadout: LOADOUT, bot: false }, { id: 'p2', team: 'red', loadout: LOADOUT, bot: false }] };

/** A pretend internet: one room, set delay, and a cable to pull. */
function net(lag = 100, loss = 0) {
  let host: End | null = null, guest: End | null = null, n = 0;
  const wire = { cut: false, posts: 0 };
  class End implements Link {
    m: (m: unknown) => void = () => {}; c = () => {}; o = () => {}; to: End | null = null;
    onMessage(f: (m: unknown) => void) { this.m = f; } onClose(f: () => void) { this.c = f; } onOpen(f: () => void) { this.o = f; }
    async host() { host = this; return 'BCDF'; }
    async join(code: string) {
      if (code !== 'BCDF' || !host || wire.cut) throw new Error('No game');
      guest = this; this.to = host; host.to = this; host.o(); this.o();
    }
    send(m: unknown, reliable: boolean) {
      const to = this.to; if (!to) return;
      wire.posts++;
      // Every nth position goes missing, the same way each run.
      if (!reliable && loss && ++n % Math.round(100 / loss) === 0) return;
      const s = JSON.stringify(m);
      setTimeout(() => { if (to.to === this && !wire.cut) to.m(JSON.parse(s)); }, reliable ? lag : lag + (n * 7) % 30);
    }
    close() { const t = this.to; this.to = null; if (t) { t.to = null; t.c(); } }
  }
  return { wire, make: () => new End(), pull() { wire.cut = true; const g = guest!, h = host!; g.to = null; h.to = null; g.c(); h.c(); } };
}

/** Enough of the engine's match to run a session against: same order of work in a tick. */
function fly(s: NetSession, setup: MatchSetup, path: (t: number, s: JetState) => void) {
  const bus = createBus(), heard: { e: GameEvent; remote: boolean }[] = [], host = s.role !== 'guest';
  let seq = 0;
  const g = {
    bus, setup, time: 0, isHost: host, online: true, jets: new Map(), targets: new Map(), booms: [] as Boom[], settings: { difficulty: 'normal' },
    world: { height: () => 0, sweep: () => null, route: [] }, shots: new Map(),
    rules: { boostRefill: true, brake: true, groundAssist: true, wind: new Vector3(), holdInverted: false },
    boom(b: Omit<Boom, 'seq'>) { if (host) bus.emit({ t: 'boom', boom: { ...b, seq: ++seq } }); else bus.emit({ t: 'boomAsk', boom: { ...b, seq: 0 } }); },
  } as unknown as Game;
  bus.on((e, remote) => {
    heard.push({ e, remote });
    if (e.t === 'boom' && e.boom.seq === g.booms.length + 1) g.booms.push(e.boom);
    else if (e.t === 'boomAsk' && host && remote) bus.emit({ t: 'boom', boom: { ...e.boom, seq: ++seq } });
    else if (e.t === 'spawn' && remote) resetJet(g.jets.get(e.id)!, new Vector3().fromArray(e.pos), new Quaternion().fromArray(e.quat), 200);
  });
  for (const p of setup.players) { const j = newJet(p.id, p.team, p.loadout, p.id === setup.me, false); g.jets.set(p.id, j); if (j.local) path(0, j); }
  const me = g.jets.get(setup.me)!, detach = s.attach(g);
  return {
    g, me, heard, detach, mate: g.jets.get(setup.me === 'p1' ? 'p2' : 'p1')!, frozen: false,
    tick() { if (this.frozen) return; path(g.time + 1 / 60, me); g.time += 1 / 60; s.tick!(1 / 60); },
  };
}
type Flight = ReturnType<typeof fly>;

/** A hard, steady turn with a climb: 210 m/s, 60 degrees a second. */
const turning = (t: number, s: JetState) => {
  const w = Math.PI / 3, r = 210 / w, a = w * t;
  s.pos.set(Math.cos(a) * r, 300 + Math.sin(t) * 60, Math.sin(a) * r);
  s.vel.set(-Math.sin(a) * 210, Math.cos(t) * 60, Math.cos(a) * 210);
  s.quat.setFromAxisAngle(new Vector3(0, 1, 0), -a); s.speed = 210;
};
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
async function run(seconds: number, flights: Flight[], each?: () => void) {
  for (let i = 0; i < seconds * 60; i++) { for (const f of flights) f.tick(); each?.(); await wait(1000 / 60); }
}
async function pair(n = net()) {
  const a = createSession(n.make, 'a'), b = createSession(n.make, 'b');
  a.setReady(LOADOUT, false); b.setReady({ ...LOADOUT, callsign: 'B' }, false);
  const code = await a.host();
  const joined = b.join(code); await wait(500); await joined;
  return { a, b, n };
}
async function match(n = net()) {
  const p = await pair(n), setups: Record<string, MatchSetup> = {};
  p.a.onStart((s) => (setups.a = s)); p.b.onStart((s) => (setups.b = s));
  p.a.start(SETUP); await wait(300);
  return { ...p, setups, A: fly(p.a, setups.a, turning), B: fly(p.b, setups.b, turning) };
}
const crater = (x: number, by: string) => ({ kind: 'blast' as const, x, y: 0, z: 0, radius: 16, dig: 1, power: 3, by });

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] }); });
afterEach(() => { vi.useRealTimers(); });

describe('codes', () => {
  it('are four letters that survive typing', () => {
    for (let i = 0; i < 50; i++) { const c = newCode(); expect(c).toMatch(/^[A-Z]{4}$/); expect(cleanCode(` ${c.toLowerCase()} `)).toBe(c); }
  });
});
describe('smoothing', () => {
  it('does not glide across a respawn', () => {
    const t = new Track(), p = new Vector3(), q = new Quaternion(), v = new Vector3();
    const s = (at: number, life: number, x: number) => t.push({ t: at, life, pos: new Vector3(x, 0, 0), quat: new Quaternion(), vel: new Vector3() });
    s(0, 1, 0); s(0.05, 1, 0); t.read(0.04, 1 / 60, p, q, v);
    s(0.1, 2, 5000); t.read(0.07, 1 / 60, p, q, v);
    expect(p.x).toBe(5000);
    s(0.12, 1, 0); t.read(0.09, 1 / 60, p, q, v);
    expect(p.x).toBe(5000);
  });
  it('keeps a steady clock when updates arrive unevenly', () => {
    const c = new Clock(); let last = NaN, worst = 0;
    for (let i = 0; i < 600; i++) { if (i % 3 === 0) c.arrive(i / 60 + 50 - 0.1 - ((i * 7) % 5) * 0.008, i / 60); const t = c.advance(i / 60, 1 / 60); if (i > 120) worst = Math.max(worst, Math.abs(t - last - 1 / 60)); last = t; }
    expect(worst).toBeLessThan(0.002);
    expect(last).toBeCloseTo(599 / 60 + 50 - 0.1 - BEHIND, 1);
  });
});
describe('lobby', () => {
  it('introduces both players and passes on each change of ready', async () => {
    const { a, b } = await pair();
    expect([a.state, b.state, a.me, b.me, a.mate?.callsign, b.mate?.callsign]).toEqual(['connected', 'connected', 'p1', 'p2', 'B', 'A']);
    const seen: boolean[] = []; a.onChange(() => seen.push(a.mate!.ready));
    b.setReady(LOADOUT, true); b.setReady(LOADOUT, false); b.setReady(LOADOUT, true); await wait(300);
    expect(seen).toEqual([true, false, true]);
  });
  it('gives each machine its own seat, every time the host starts', async () => {
    const { a, b } = await pair(), got: string[] = [];
    a.onStart((s) => got.push(s.me)); b.onStart((s) => got.push(s.me));
    a.start(SETUP); await wait(200); a.start(SETUP); await wait(200);
    expect(got).toEqual(['p1', 'p2', 'p1', 'p2']);
  });
  it('explains a wrong code', async () => { const b = createSession(net().make, 'b'); await expect(b.join('ZZZZ')).rejects.toThrow('No game'); expect(b.state).toBe('idle'); });
  it('calls an unnamed player by their seat', () => { expect([nameFor('Player 1', 'p2'), nameFor('', 'p1'), nameFor(' Kite ', 'p2')]).toEqual(['Player 2', 'Player 1', 'Kite']); });
  it('brings a guest along whose screen does not listen for a start', async () => {
    const { a, b } = await pair(); let got: MatchSetup | null = null; b.onStray!((s) => { got = s; }); a.onStart(() => {});
    a.start(SETUP); await wait(300); expect(got!.me).toBe('p2');
  });
  it('stays connected between matches', async () => {
    const { a, b, A, B } = await match(); await run(1, [A, B]); A.detach(); B.detach(); await wait(1000);
    expect([a.state, b.state]).toEqual(['connected', 'connected']);
  });
});
describe('a match at 100 ms', () => {
  it.each([[0], [10]])('shows the other jet within 2 m of its path, losing %i%% of updates', async (loss) => {
    const { A, B } = await match(net(100, loss)); await run(2, [A, B]);
    let worst = 0, late = 0; const truth = newJet('x', 'blue', LOADOUT, false, false);
    await run(6, [A, B], () => {
      let best = Infinity, when = 0;
      for (let d = 0.1; d < 0.4; d += 0.002) { turning(A.g.time - d, truth); const m = truth.pos.distanceTo(B.mate.pos); if (m < best) { best = m; when = d; } }
      worst = Math.max(worst, best); late = Math.max(late, when);
    });
    expect(worst).toBeLessThan(2);
    expect(late).toBeLessThan(0.25);
  });
  it('gives both the same damage in the same order', async () => {
    const { A, B } = await match(); await run(0.5, [A, B]);
    let i = 0;
    await run(2, [A, B], () => { i++; if (i % 7 === 0) A.g.boom(crater(i, 'p1')); if (i % 5 === 0) B.g.boom(crater(-i, 'p2')); });
    await run(0.5, [A, B]);
    expect(A.g.booms.length).toBe(24 + 17);
    expect(B.g.booms).toEqual(A.g.booms);
    expect(A.g.booms.map((b) => b.seq)).toEqual(A.g.booms.map((_, n) => n + 1));
  });
  it('passes events once, and score only from the host', async () => {
    const { A, B } = await match(); await run(0.5, [A, B]);
    A.g.bus.emit({ t: 'score', blue: 1, red: 0 }); B.g.bus.emit({ t: 'score', blue: 9, red: 9 }); B.g.bus.emit({ t: 'flare', by: 'p2' }); A.g.bus.emit({ t: 'end', result: 'win', stats: {} });
    await run(0.5, [A, B]);
    const far = (f: Flight) => f.heard.filter((h) => h.remote).map((h) => h.e.t);
    expect(far(B)).toEqual(['score']); expect(far(A)).toEqual(['flare']);
  });
  it('keeps a downed jet down until it respawns, then moves it at once', async () => {
    const { A, B } = await match(); await run(1, [A, B]);
    B.me.alive = false; B.g.bus.emit({ t: 'down', target: 'p2', by: 'p1', weapon: 'gun', dist: 1, pos: [0, 0, 0], streak: 0 });
    await run(0.15, [A, B]);
    let flickers = 0; await run(0.5, [A, B], () => { if (A.mate.alive) flickers++; });
    expect(flickers).toBe(0);
    B.me.alive = true; B.g.bus.emit({ t: 'spawn', id: 'p2', pos: B.me.pos.toArray(), quat: [0, 0, 0, 1] });
    await run(0.5, [A, B]); expect(A.mate.alive).toBe(true);
  });
});
describe('losing the connection', () => {
  it('comes back within 10 s with nothing missing', async () => {
    const { a, b, n, A, B } = await match(); await run(1, [A, B]);
    A.g.boom(crater(1, 'p1')); n.pull();
    expect([a.state, b.state]).toEqual(['lost', 'lost']);
    A.g.boom(crater(2, 'p1')); B.g.boom(crater(3, 'p2'));
    await run(3, [A, B]); n.wire.cut = false; await run(2, [A, B]);
    expect([a.state, b.state]).toEqual(['connected', 'connected']);
    expect(A.g.booms).toHaveLength(3); expect(B.g.booms).toEqual(A.g.booms);
    expect(A.mate.local).toBe(false); expect(A.mate.pos.distanceTo(B.me.pos)).toBeLessThan(80);
  });
  it('notices a line that goes quiet', async () => {
    const { a, n, A, B } = await match(); await run(1, [A, B]); n.wire.cut = true; await run(6, [A, B]);
    expect(a.state).toBe('lost');
  });
  it('hands the seat to a bot after 10 s and lets both finish', async () => {
    const { a, b, n, A, B } = await match(); await run(1, [A, B]); n.pull(); await run(9.5, [A, B]);
    expect(A.mate.bot).toBe(false);
    await run(1, [A, B]);
    expect([A.mate.local, A.mate.bot, B.mate.local, B.mate.bot, B.g.isHost]).toEqual([true, true, true, true, true]);
    expect([a.state, b.state]).toEqual(['waiting', 'idle']);
    B.g.boom(crater(5, 'p2')); B.g.boom(crater(6, 'p2')); expect(B.g.booms.map((x) => x.seq)).toEqual([1, 2]);
  });
  it('lets a friend reload the page and take the same seat', async () => {
    const { a, b, n, A, B } = await match(); await run(1, [A, B]);
    A.g.boom(crater(1, 'p1')); B.g.boom(crater(2, 'p2')); A.g.bus.emit({ t: 'score', blue: 2, red: 1 }); await run(1, [A, B]);
    n.pull(); b.leave(); n.wire.cut = false; B.frozen = true;
    // The old page is gone; a new one opens on the same link.
    const c = createSession(n.make, 'b'); let setup: MatchSetup | null = null; c.onStart((s) => (setup = s));
    c.setReady(LOADOUT, false); const j = c.join('BCDF'); await run(1, [A]); await j;
    expect(c.live).toBe(true);
    const C = fly(c, setup!, (_t, s) => { s.pos.addScaledVector(s.vel, 1 / 60); }); const where = A.mate.pos.clone();
    await run(1, [A, C]);
    expect(a.state).toBe('connected'); expect(C.g.booms).toEqual(A.g.booms);
    expect(C.heard.some((h) => h.e.t === 'score' && h.e.blue === 2)).toBe(true);
    expect(C.me.pos.distanceTo(where)).toBeLessThan(400); expect(A.mate.local).toBe(false);
    expect(C.g.time).toBeGreaterThan(2);
  });
  it('tells a friend how it ended when that happened while their line was down', async () => {
    const { n, A, B, b } = await match(); await run(1, [A, B]); n.pull(); await run(1, [A, B]);
    A.g.bus.emit({ t: 'score', blue: 5, red: 2 }); A.g.bus.emit({ t: 'stage', name: 'won', at: A.g.time }); A.detach();
    n.wire.cut = false; await run(4, [B]);
    expect(B.heard.some((h) => h.remote && h.e.t === 'stage' && h.e.name === 'won')).toBe(true);
    expect(B.heard.some((h) => h.remote && h.e.t === 'score' && h.e.blue === 5)).toBe(true);
    expect([b.state, b.bridge!.alone, B.mate.bot]).toEqual(['connected', true, true]);
  });
  it('gives the seat back even after the bot has had it', async () => {
    const { a, n, A, B } = await match(); await run(1, [A, B]); n.pull(); B.frozen = true; await run(11, [A]);
    n.wire.cut = false; expect(A.mate.bot).toBe(true); A.mate.hull = 40;
    const c = createSession(n.make, 'b'); let setup: MatchSetup | null = null; c.onStart((s) => (setup = s));
    c.setReady(LOADOUT, false); const j = c.join('BCDF'); await run(1, [A]); await j;
    const C = fly(c, setup!, () => {}); await run(1, [A, C]);
    expect([a.state, A.mate.local, A.mate.bot, A.g.online, C.me.hull]).toEqual(['connected', false, false, true, 40]);
  });
  it('counts what happened while the line was down, even if more happens as it comes back', async () => {
    const { a, n, A, B } = await match(); await run(1, [A, B]); n.pull();
    B.g.bus.emit({ t: 'down', target: 'p2', by: 'p2', weapon: 'crash', dist: 0, pos: [0, 0, 0], streak: 0 });
    n.wire.cut = false; let k = 0;
    // The gun is held all the way through.
    await run(3, [A, B], () => { if (++k % 6 === 0) B.g.bus.emit({ t: 'fire', by: 'p2', weapon: 'gun', id: `g${k}` } as unknown as GameEvent); });
    expect(a.state).toBe('connected');
    expect(A.heard.filter((h) => h.remote && h.e.t === 'down')).toHaveLength(1);
  });
  it('brings the clocks together after one machine stalls', async () => {
    const { A, B } = await match(); await run(1, [A, B]);
    B.frozen = true; await run(2, [A]); B.frozen = false; await run(14, [A, B]);
    expect(Math.abs(A.g.time - B.g.time)).toBeLessThan(0.4);
    expect(A.mate.pos.distanceTo(B.me.pos)).toBeLessThan(80);
  });
  it('tells a new page how far the stage had got', async () => {
    const { a, b, n, A, B } = await match(); await run(1, [A, B]);
    const at = A.g.time; A.g.bus.emit({ t: 'stage', name: 'break', at }); await run(3, [A, B]);
    n.pull(); b.leave(); n.wire.cut = false;
    const c = createSession(n.make, 'other tab'); let setup: MatchSetup | null = null; c.onStart((s) => (setup = s));
    c.setReady(LOADOUT, false); const j = c.join('BCDF'); await run(1, [A]); await j;
    const C = fly(c, setup!, () => {}); let age = NaN;
    C.g.bus.on((e) => { if (e.t === 'stage') age = C.g.time - e.at!; });
    await run(1, [A, C]);
    expect(a.state).toBe('connected'); expect(age).toBeGreaterThan(3); expect(age).toBeLessThan(7);
  });
  it('sends two different versions of the game away with a reason', async () => {
    const n = net(), a = createSession(n.make, 'a', 'one'), b = createSession(n.make, 'b', 'two');
    a.setReady(LOADOUT, false); b.setReady(LOADOUT, false); await a.host();
    const j = expect(b.join('BCDF')).rejects.toThrow('different versions'); await wait(2000); await j;
    expect([a.state, a.trouble?.includes('reload'), b.state]).toEqual(['waiting', true, 'idle']);
  });
});
describe('a start that goes wrong', () => {
  it('ignores a second start once the first is flying', async () => {
    const { a, b, n } = await match(); void n;
    // Nobody listens any more, as when the lobby has closed for the match.
    const c = await pair(), got: MatchSetup[] = []; void a; void b;
    const offA = c.a.onStart((s) => got.push(s)), offB = c.b.onStart((s) => got.push(s));
    c.a.start(SETUP); await wait(300); offA(); offB();
    const A = fly(c.a, got[0], turning), B = fly(c.b, got[1], turning);
    c.a.start(SETUP); await run(1, [A, B]);
    expect([c.a.bridge!.together, c.b.bridge!.together]).toEqual([true, true]);
  });
  it('brings back a friend who is waiting in an older match', async () => {
    const { a, b } = await pair(), got: MatchSetup[] = [];
    const offB = b.onStart((s) => got.push(s)); a.onStart(() => {});
    a.start(SETUP); await wait(300); offB();
    const B = fly(b, got[0], turning); let went = ''; B.g.finish = (to) => { went = to; };
    // The host's lobby starts a second match and flies that one, and the news of it is lost.
    const l = a.start; l({ ...SETUP, seed: 8 }); const A = fly(a, { ...SETUP, seed: 8 }, turning);
    await run(6, [A, B]);
    expect(went).toBe('net');
  });
  it('gives up with a reason when the friend never arrives', async () => {
    const { a } = await pair(); let set: MatchSetup | null = null; a.onStart((s) => (set = s)); a.start(SETUP);
    const A = fly(a, set!, turning); let why = ''; A.g.finish = (_to, p) => { why = String(p?.message); };
    await run(29, [A]); expect(why).toBe(''); await run(2, [A]); expect(why).toMatch(/did not start/);
  });
});
