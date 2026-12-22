/** Two players, one code. Outlives screens and matches; hands each running match to a Bridge. */
import type { Loadout, MatchSetup, Session } from '@/contracts';
import { createBridge, type Bridge, type BridgeMessage } from './bridge';
import { defaultLink, FULL, type Link, type LinkMaker } from './link';

/** Seconds a dropped friend has to come back before a bot takes the seat. */
export const GRACE = 10;
/** Which build this page runs. Two different ones would drift apart. */
const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';
const TWO_BUILDS = 'You and your friend have different versions of the game. Both reload the page, then make a new code.';
/** Silence that counts as a lost line. Building a level blocks a slow computer for a while, so allow more then. */
const BEAT = 1000, QUIET = 4000, LOADING = 30000;
/** A closed tab cannot always say goodbye. Its seat looks taken until the host notices the silence, so knock for that long. */
const KNOCK = QUIET + 4000;

type Message =
  | { k: 'hi'; callsign: string; loadout: Loadout | null; ready: boolean; m: number; v?: string }
  | { k: 'me'; callsign: string; loadout: Loadout; ready: boolean }
  | { k: 'start'; m: number; setup: MatchSetup; live: boolean }
  | { k: 'in'; m: number; b: BridgeMessage }
  | { k: 'out'; m: number }
  | { k: 'ping'; at: number } | { k: 'pong'; at: number }
  | { k: 'no'; why: string } | { k: 'bye' } | { k: 'drop' };

export interface NetSession extends Session {
  /** Round trip in ms, or null before the first answer. */
  readonly ping: number | null;
  /** When the friend's time to come back runs out, on performance.now(), or 0. */
  readonly until: number;
  /** The setup last given to onStart belongs to a match that is already flying: play it at once. */
  readonly live: boolean;
  readonly bridge: Bridge | null;
  /** Why the friend could not stay, in words for the player. */
  readonly trouble: string | null;
}

/** Nobody picked a name yet: call them by their seat. */
export const nameFor = (name: string, seat: string) => (/^(Player \d)?$/i.test(name.trim()) ? `Player ${seat === 'p2' ? 2 : 1}` : name.trim().slice(0, 16));

/** One per tab, so a reload is known to be the same friend. */
function tabSecret(): string {
  try {
    const old = sessionStorage.getItem('net-secret');
    if (old) return old;
    const s = crypto.randomUUID();
    sessionStorage.setItem('net-secret', s);
    return s;
  } catch { return crypto.randomUUID(); }
}

export function createSession(make: LinkMaker = defaultLink, secret = '', build = BUILD): NetSession {
  const starts = new Set<(s: MatchSetup) => void>(), changes = new Set<() => void>();
  /** The match this host just left, kept to tell a friend whose line was down how it ended. */
  let past: Bridge | null = null;
  let link: Link | null = null, bridge: Bridge | null = null, heard = 0, pingMs: number | null = null, until = 0, visit = 0;
  let beat: ReturnType<typeof setInterval> | undefined, away: ReturnType<typeof setTimeout> | undefined;
  /** The match both machines are in, or about to be. */
  let match: { m: number; setup: MatchSetup; used: boolean } | null = null, count = 0, live = false;
  let stray: ((s: MatchSetup) => void) | null = null;
  let undelivered: MatchSetup | null = null, inbox: BridgeMessage[] = [];
  let mine: { callsign: string; loadout: Loadout; ready: boolean } | null = null;

  const now = () => performance.now();
  const send = (m: Message, reliable = true) => { if (s.state === 'connected') link?.send(m, reliable); };
  const changed = () => { for (const f of [...changes]) f(); };
  const hello = () => send({ k: 'hi', callsign: mine?.callsign ?? '', loadout: mine?.loadout ?? null, ready: mine?.ready ?? false, m: match?.m ?? 0, v: build });

  const deliver = (setup: MatchSetup) => {
    if (starts.size) for (const f of [...starts]) f(structuredClone(setup));
    else if (stray && !bridge && s.role === 'guest') stray(structuredClone(setup));
    else {
      undelivered = setup;
      // Still flying the old match when the host starts another: the lobby screen picks it up.
      if (bridge && s.role === 'guest') bridge.game.finish('net');
    }
  };

  const up = (l: Link) => {
    if (l !== link) return;
    clearTimeout(away); until = 0; heard = now(); pingMs = null;
    s.state = 'connected';
    hello();
    bridge?.relink();
    clearInterval(beat);
    let last = now();
    beat = setInterval(() => {
      const t = now();
      // If this page itself was stuck, their messages are still in the queue: read those before judging.
      if (t - last > BEAT * 2) heard = Math.max(heard, t - 1000);
      last = t;
      send({ k: 'ping', at: t });
      if (t - heard > (match && !(bridge?.together || bridge?.alone) ? LOADING : QUIET)) lost();
    }, BEAT);
    changed();
  };

  const lost = () => {
    if (s.state !== 'connected') return;
    clearInterval(beat);
    // Someone who closed the tab comes back from a new one.
    link?.free?.();
    if (!bridge && s.role === 'guest' && !s.mate) return void s.leave();
    s.state = 'lost'; until = now() + GRACE * 1000;
    if (s.mate) s.mate.ready = false;
    bridge?.hold();
    away = setTimeout(gone, GRACE * 1000);
    changed();
    if (s.role === 'guest') void comeBack(link!, s.code!);
  };
  /** Guest: keep knocking until the time runs out. */
  const comeBack = async (l: Link, code: string) => {
    while (l === link && s.state === 'lost') {
      try { await l.join(code); return; } catch { await new Promise((ok) => setTimeout(ok, 700)); }
    }
  };
  /** The friend is not coming back, or said goodbye. The host's code stays open. */
  const gone = () => {
    clearTimeout(away); clearInterval(beat); until = 0; pingMs = null;
    link?.free?.();
    bridge?.takeOver();
    s.mate = null;
    if (s.role === 'host') { s.state = 'waiting'; changed(); } else s.leave();
  };

  const receive = (l: Link, raw: unknown) => {
    if (l !== link || !raw || typeof raw !== 'object') return;
    const m = raw as Message;
    heard = now();
    if (s.state !== 'connected') return;
    switch (m.k) {
      case 'ping': return send({ k: 'pong', at: m.at });
      case 'pong': pingMs = Math.round(now() - m.at); return;
      case 'hi': case 'me': {
        if (m.k === 'hi' && m.v !== build) {
          trouble = TWO_BUILDS;
          send({ k: 'no', why: TWO_BUILDS });
          if (s.role === 'host') return gone();
          refused = new Error(TWO_BUILDS);
          return;
        }
        const old = s.mate, loadout = m.loadout ?? old?.loadout ?? match?.setup.players.find((p) => p.id !== s.me)?.loadout ?? mine?.loadout;
        if (loadout) s.mate = { id: s.me === 'p1' ? 'p2' : 'p1', callsign: nameFor(String(m.callsign ?? ''), s.me === 'p1' ? 'p2' : 'p1'), loadout, ready: !!m.ready };
        changed();
        // A friend whose page was reloaded knows nothing of the match we are in.
        if (m.k === 'hi' && s.role === 'host' && match && m.m !== match.m && (bridge || !match.used)) send({ k: 'start', m: match.m, setup: match.setup, live: match.used });
        return;
      }
      case 'start': {
        if (s.role !== 'guest' || !m.setup?.players?.some((p) => p.id === s.me)) return;
        match = { m: m.m, setup: { ...m.setup, me: s.me }, used: false }; live = m.live; inbox = [];
        return deliver(match.setup);
      }
      case 'in':
        if (m.m !== match?.m) {
          // The friend is waiting in a match we are not in. Bring them over.
          if (m.b.k === 'here' && s.role === 'host' && bridge && match) send({ k: 'start', m: match.m, setup: match.setup, live: true });
          return;
        }
        if (bridge) bridge.receive(m.b);
        // Our level is still loading. Positions go stale, the rest waits.
        else if (m.b.k !== 's' && !match.used) inbox.push(m.b);
        // Our match ended while their line was down: give them everything they missed, the ending included.
        else if (m.b.k === 'here' && past) { past.receive(m.b); send({ k: 'out', m: m.m }); }
        return;
      case 'out': if (m.m === match?.m) bridge?.takeOver(); return;
      case 'no': refused = new Error(m.why); if (m.why === TWO_BUILDS) { trouble = m.why; if (s.role === 'host') gone(); } return;
      case 'drop': return lost();
      case 'bye': return gone();
    }
  };
  let refused: Error | null = null, trouble: string | null = null;

  const open = (role: 'host' | 'guest'): Link => {
    s.leave();
    refused = null; trouble = null;
    const l = (link = make(secret || tabSecret()));
    s.role = role; s.me = role === 'host' ? 'p1' : 'p2'; s.state = 'waiting';
    l.onOpen(() => up(l));
    l.onMessage((m) => receive(l, m));
    l.onClose(() => { if (l === link) lost(); });
    return l;
  };

  const s: NetSession = {
    role: 'solo', state: 'idle', code: null, me: 'p1', mate: null,
    get ping() { return pingMs; }, get until() { return until; }, get live() { return live; }, get bridge() { return bridge; }, get trouble() { return trouble; },
    async host() {
      const l = open('host');
      changed();
      try {
        const code = await l.host();
        if (l !== link) throw new Error('Cancelled');
        s.code = code; changed();
        return code;
      } catch (e) { if (l === link) s.leave(); throw e; }
    },
    async join(code) {
      const l = open('guest');
      s.code = code.toUpperCase();
      changed();
      try {
        for (const since = now(); ; ) {
          refused = null;
          try {
            await l.join(s.code);
            // The host says hello, or says no.
            const t = now();
            while (l === link && !s.mate && !refused && now() - t < 8000) await new Promise((ok) => setTimeout(ok, 40));
          } catch (e) { refused = e as Error; }
          if (l !== link) throw refused ?? new Error('Cancelled');
          if ((refused as Error | null)?.message !== FULL || now() - since > KNOCK) break;
          clearInterval(beat); s.state = 'waiting';
          await new Promise((ok) => setTimeout(ok, 900));
          if (l !== link) throw new Error('Cancelled');
        }
        if (refused) throw refused;
        if (!s.mate) throw new Error('Your friend did not answer. Try again.');
      } catch (e) { if (l === link) s.leave(); throw e; }
    },
    leave() {
      const l = link, was = s.state;
      if (!l) return;
      send({ k: 'bye' });
      link = null;
      clearTimeout(away); clearInterval(beat);
      // Let the goodbye out first.
      if (was === 'connected') setTimeout(() => l.close(), 300); else l.close();
      bridge?.takeOver();
      s.role = 'solo'; s.state = 'idle'; s.code = null; s.me = 'p1'; s.mate = null;
      match = null; past = null; live = false; undelivered = null; inbox = []; until = 0; visit++; mine = mine && { ...mine, ready: false };
      changed();
    },
    setReady(loadout, ready) {
      mine = { callsign: loadout.callsign, loadout, ready };
      send({ k: 'me', ...mine });
      changed();
    },
    start(setup) {
      if (s.role === 'guest') return;
      // Already flying and nobody here to fly another: a stray second start would strand the friend in a match of their own.
      if (bridge && !starts.size) return;
      match = { m: ++count + visit * 1000, setup: { ...structuredClone(setup), me: 'p1' }, used: false }; live = false; inbox = [];
      send({ k: 'start', m: match.m, setup: match.setup, live: false });
      deliver(match.setup);
    },
    onStart(f) {
      starts.add(f);
      if (undelivered) { const u = undelivered; undelivered = null; queueMicrotask(() => { if (starts.has(f)) f(structuredClone(u)); else undelivered = u; }); }
      return () => void starts.delete(f);
    },
    onStray(f) { stray = f; },
    onChange(f) { changes.add(f); return () => void changes.delete(f); },
    tick(dt) { bridge?.tick(dt); },
    attach(g) {
      const seats = g.setup.players.filter((p) => !p.bot);
      if (s.role === 'solo' || seats.length < 2 || !seats.some((p) => p.id === g.setup.me)) { g.online = false; return () => {}; }
      const host = s.role === 'host';
      // Start again from the pause screen: take the friend along.
      if (host && (!match || match.used)) {
        match = { m: ++count + visit * 1000, setup: structuredClone(g.setup), used: false }; inbox = [];
        send({ k: 'start', m: match.m, setup: match.setup, live: true });
      }
      const here = match;
      if (!here) { g.online = false; return () => {}; }
      const b = createBridge(g, {
        host, mate: seats.find((p) => p.id !== g.setup.me)!.id, fresh: true, now,
        stuck: () => {
          const name = s.mate?.callsign ?? 'Your friend', message = `The match did not start. ${name}'s game never got there. Both of you try again.`;
          g.finish(g.setup.mode === 'duel' ? 'duel' : 'net', { mode: g.setup.mode, message });
        },
        send: (m, reliable) => { if (match === here) send({ k: 'in', m: here.m, b: m }, reliable); },
      });
      here.used = true;
      bridge = b; past = null;
      const early = inbox; inbox = [];
      for (const m of early) b.receive(m);
      if (s.state === 'waiting') b.takeOver();
      else if (s.state === 'lost') b.hold();
      changed();
      return () => {
        b.detach();
        if (bridge === b) bridge = null;
        past = host && match === here && !b.alone ? b : null;
        if (match === here) send({ k: 'out', m: here.m });
        changed();
      };
    },
  };
  // Closing or reloading the page: say so now, or the friend waits seconds to find out.
  if (typeof addEventListener === 'function') addEventListener('pagehide', () => send({ k: 'drop' }));
  return s;
}
