/** The wire: how two browsers reach each other. Everything above this file is the same whichever link is used. */
// Loaded with the page, not on demand: a tab opened before an update could not fetch it any more.
import { Peer, type DataConnection } from 'peerjs';
import type { Transport } from '@/contracts';

/** A Transport that can also lose its friend and get them back on the same code. */
export interface Link extends Transport {
  /** A friend is connected and messages can flow. Fires again after a reconnect. */
  onOpen(f: () => void): void;
  /** Host: the friend is gone, so the code may let someone in again, also from a new tab. */
  free?(): void;
}
/** `secret` names one browser tab, so a stranger with the code cannot take a friend's place while they are connected. */
export type LinkMaker = (secret: string) => Link;

/** No vowels, so codes never spell a word, and no letters that look alike. */
export const LETTERS = 'BCDFGHJKLMNPRSTVWXZ';
export function newCode(): string {
  const r = crypto.getRandomValues(new Uint32Array(4));
  return [...r].map((n) => LETTERS[n % LETTERS.length]).join('');
}
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

/** Bump when messages change, so an old tab gets a clear answer instead of odd behaviour. */
const VERSION = 1;
const PREFIX = `low-level-${VERSION}-`;
export const FULL = 'That game already has two players.';
const NO_ROOM = 'No game with that code. Check it with your friend.';
const NO_SERVER = 'Cannot reach the matchmaking server. Check your connection.';
const NO_PATH = 'Found your friend, but the two networks will not connect. Try another network or a phone hotspot.';

/** Shared bookkeeping for the two links below. */
function hooks() {
  let message: (m: unknown) => void = () => {}, closed = () => {}, opened = () => {};
  return {
    message: (m: unknown) => message(m), closed: () => closed(), opened: () => opened(),
    on: { onMessage: (f: (m: unknown) => void) => void (message = f), onClose: (f: () => void) => void (closed = f), onOpen: (f: () => void) => void (opened = f) },
  };
}

/** Direct browser to browser over PeerJS. Its free server only introduces the two players. */
export function peerLink(secret: string, server?: string): Link {
  const h = hooks();
  let peer: Peer | null = null, conn: DataConnection | null = null, fast: RTCDataChannel | null = null, owner: string | null = null, shut = false, retry = 0;
  const [host, port] = (server ?? '').split(':');
  const options = server ? { host, port: Number(port) || 443, path: '/', secure: port === '443' || !port } : {};

  const drop = () => { const c = conn; conn = null; fast = null; c?.close(); };
  /** Take `c` as the live connection. */
  const adopt = (c: DataConnection) => {
    const old = conn;
    conn = c;
    old?.close();
    // PeerJS channels always resend. Jet positions must not, so they get a lossy channel beside it.
    try {
      const ch = c.peerConnection.createDataChannel('fast', { ordered: false, maxRetransmits: 0, negotiated: true, id: 101 });
      ch.onmessage = (e) => { if (conn === c) read(e.data); };
      ch.onopen = () => { if (conn === c) fast = ch; };
      ch.onclose = () => { if (fast === ch) fast = null; };
    } catch { /* The reliable channel carries positions instead. */ }
    c.on('data', (d) => { if (conn === c) read(d); });
    const end = () => { if (conn !== c) return; conn = null; fast = null; h.closed(); };
    c.on('close', end); c.on('error', end);
    h.opened();
  };
  const read = (d: unknown) => { let m: unknown; try { m = JSON.parse(String(d)); } catch { return; } h.message(m); };

  return {
    ...h.on,
    async host() {
      for (let tries = 0; ; tries++) {
        const code = newCode();
        try {
          await new Promise<void>((ok, no) => {
            const p = (peer = new Peer(PREFIX + code, options));
            const late = setTimeout(() => { p.destroy(); no(new Error(NO_SERVER)); }, 12000);
            p.once('open', () => { clearTimeout(late); ok(); });
            p.on('error', (e) => { if (!p.open) { clearTimeout(late); no(e); } });
          });
        } catch (e) {
          peer?.destroy(); peer = null;
          if (shut) throw new Error('Cancelled');
          if ((e as { type?: string }).type === 'unavailable-id' && tries < 5) continue;
          throw new Error(NO_SERVER);
        }
        if (shut) { peer?.destroy(); throw new Error('Cancelled'); }
        const p = peer!;
        // Stay reachable, or a friend who drops could not come back.
        p.on('disconnected', () => { clearTimeout(retry); if (!shut) retry = window.setTimeout(() => { if (!shut && p.disconnected && !p.destroyed) p.reconnect(); }, 1000); });
        p.on('connection', (c) => c.once('open', () => {
          const who = String((c.metadata as { secret?: string } | undefined)?.secret ?? '');
          if (owner !== null && who !== owner) { void c.send(JSON.stringify({ k: 'no', why: FULL })); setTimeout(() => c.close(), 1500); return; }
          owner = who;
          adopt(c);
        }));
        return code;
      }
    },
    async join(code) {
      drop(); peer?.destroy();
      if (shut) throw new Error('Cancelled');
      const p = (peer = new Peer(options));
      await new Promise<void>((ok, no) => {
        let found = false;
        const fail = (why: string) => { clearTimeout(late); p.destroy(); no(new Error(why)); };
        const late = setTimeout(() => fail(found ? NO_PATH : NO_SERVER), 15000);
        p.on('error', (e) => fail(e.type === 'peer-unavailable' ? NO_ROOM : e.type === 'browser-incompatible' ? 'This browser cannot play online.' : NO_SERVER));
        p.once('open', () => {
          found = true;
          const c = p.connect(PREFIX + cleanCode(code), { reliable: true, metadata: { secret } });
          c.once('open', () => { clearTimeout(late); adopt(c); ok(); });
        });
      });
    },
    send(msg, reliable) {
      const s = JSON.stringify(msg);
      if (!reliable && fast?.readyState === 'open') { if (fast.bufferedAmount < 16000) fast.send(s); return; }
      if (conn?.open) void conn.send(s);
    },
    free() { owner = null; },
    close() { shut = true; clearTimeout(retry); drop(); peer?.destroy(); peer = null; },
  };
}

/** Two tabs of the same browser with no network at all: add `?net=tab` to both. For building and testing. */
export function tabLink(secret: string): Link {
  const h = hooks(), mine = crypto.randomUUID();
  let ch: BroadcastChannel | null = null, to: string | null = null, owner: string | null = null;
  type Wire = { from: string; to?: string; k: 'knock' | 'open' | 'full' | 'data' | 'end'; secret?: string; d?: string };
  const post = (m: Omit<Wire, 'from'>) => ch?.postMessage({ ...m, from: mine });
  const listen = (code: string, f: (m: Wire) => void) => {
    ch?.close();
    ch = new BroadcastChannel(PREFIX + code);
    ch.onmessage = (e: MessageEvent<Wire>) => {
      const m = e.data;
      if (m.to && m.to !== mine) return;
      if (m.k === 'data') { if (m.from === to) h.message(JSON.parse(m.d!)); }
      else if (m.k === 'end') { if (m.from === to) { to = null; h.closed(); } }
      else f(m);
    };
  };
  return {
    ...h.on,
    host() {
      const code = newCode();
      listen(code, (m) => {
        if (m.k !== 'knock') return;
        if (owner !== null && owner !== m.secret) return post({ k: 'full', to: m.from });
        owner = m.secret!; to = m.from; post({ k: 'open', to }); h.opened();
      });
      return Promise.resolve(code);
    },
    join: (code) => new Promise((ok, no) => {
      const late = setTimeout(() => no(new Error(NO_ROOM)), 1500);
      listen(cleanCode(code), (m) => {
        clearTimeout(late);
        if (m.k === 'full') no(new Error(FULL));
        else if (m.k === 'open') { to = m.from; ok(); h.opened(); }
      });
      post({ k: 'knock', secret });
    }),
    send(msg) { if (to) post({ k: 'data', to, d: JSON.stringify(msg) }); },
    free() { owner = null; },
    close() { if (to) post({ k: 'end', to }); ch?.close(); ch = null; to = null; },
  };
}

/** A worse network, for testing: `lag` ms each way, up to `jitter` ms more, and `loss` percent of positions dropped. */
export function badLink(inner: Link, lag: number, jitter: number, loss: number): Link {
  // Timers of nearly equal length can fire out of order, so reliable messages leave through a queue.
  const queue: unknown[] = [];
  let clear = 0;
  return {
    ...inner,
    send(msg, reliable) {
      if (!reliable && Math.random() * 100 < loss) return;
      let at = performance.now() + lag + Math.random() * jitter;
      if (reliable) clear = at = Math.max(at, clear + 0.01);
      const copy = structuredClone(msg);
      if (reliable) queue.push(copy);
      setTimeout(() => { if (reliable) inner.send(queue.shift(), true); else inner.send(copy, false); }, at - performance.now());
    },
  };
}

/** Reads the address bar: `net=tab`, `peer=host:port`, and `lag`, `jitter`, `loss`. */
export function defaultLink(secret: string): Link {
  const q = new URLSearchParams(location.search), n = (k: string) => Number(q.get(k)) || 0;
  const link = q.get('net') === 'tab' ? tabLink(secret) : peerLink(secret, q.get('peer') ?? undefined);
  return n('lag') || n('jitter') || n('loss') ? badLink(link, n('lag'), n('jitter'), n('loss')) : link;
}
