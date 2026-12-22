/** Joins a running match on this machine to the same match on the other one. */
import { Quaternion, Vector3 } from 'three';
import { createPilot } from '@/ai';
import type { Boom, Game, GameEvent, JetState, Pilot } from '@/contracts';
import { Clock, Track, type Sample } from './smooth';

/** 20 updates a second for a player's jet, 10 for bots and targets, in 60 Hz ticks. */
const EVERY = 3, SLOW = 6;
/** Nobody hangs in the air for ever: ask again every RETRY ms, and give up after PATIENCE. */
const RETRY = 4000;
export const PATIENCE = 30000;
/** Host only decides these, so the guest's copies are not sent. `end` is each machine's own business. */
const HOST_ONLY = new Set<GameEvent['t']>(['score', 'stage', 'boom']);
const NEVER = new Set<GameEvent['t']>(['broken', 'end']);
/** Not worth replaying after a gap: the moment has gone. */
const FLEETING = new Set<GameEvent['t']>(['fire', 'flare', 'lase', 'cobra', 'hit', 'gone', 'steer']);

export type JetRow = number[];
export interface Row { id: string; n: JetRow; lock: string | null }
type TargetRow = [id: string, x: number, y: number, z: number, hull: number];
export type BridgeMessage =
  | { k: 'here'; fresh: boolean }
  | { k: 'sync'; fresh: boolean; booms: Boom[]; time: number; seat: Row | null; jets: Row[]; targets: TargetRow[]; keep: GameEvent[]; x?: unknown }
  | { k: 'ev'; n: number; e: GameEvent; old?: boolean }
  | { k: 'got'; n: number }
  | { k: 's'; t: number; j: Row[]; g: TargetRow[]; x?: unknown };

interface Full extends Sample { row: Row }
const r3 = (v: number) => Math.round(v * 1000) / 1000, r5 = (v: number) => Math.round(v * 1e5) / 1e5;

export function pack(s: JetState, life: number): Row {
  const i = s.input, flag = (on: boolean, bit: number) => (on ? 1 << bit : 0);
  return {
    id: s.id, lock: s.lock.targetId,
    n: [life, ...s.pos.toArray().map(r3), ...s.quat.toArray().map(r5), ...s.vel.toArray().map(r3), r3(s.speed), r3(s.g), r3(s.boost), r3(s.hull), ...s.ammo, s.station, s.flares, r3(s.cobra), r3(s.lock.progress),
      flag(s.alive, 0) | flag(s.onDeck, 1) | flag(s.noseWheel, 2) | flag(s.hook, 3) | flag(s.threat, 4) | flag(i.boost, 5) | flag(i.gun, 6) | flag(i.fireHeld, 7) | flag(i.use, 8) | flag(s.gear, 9),
      r3(i.aimX), r3(i.aimY), r3(i.roll), r3(i.throttle), r3(s.safe)],
  };
}
const ROW = 29;
const sound = (r: Row) => !!r && typeof r.id === 'string' && Array.isArray(r.n) && r.n.length === ROW && r.n.every(Number.isFinite);
const poseOf = (row: Row, t: number): Full => ({ t, life: row.n[0], pos: new Vector3(row.n[1], row.n[2], row.n[3]), quat: new Quaternion(row.n[4], row.n[5], row.n[6], row.n[7]), vel: new Vector3(row.n[8], row.n[9], row.n[10]), row });
/** Everything except where it is. */
function unpack(row: Row, s: JetState) {
  const n = row.n, f = n[23], on = (b: number) => (f & (1 << b)) !== 0;
  s.speed = n[11]; s.g = n[12]; s.boost = n[13]; s.hull = n[14]; s.ammo = [n[15], n[16], n[17], n[18]]; s.station = n[19]; s.flares = n[20]; s.cobra = n[21];
  s.lock.targetId = row.lock; s.lock.progress = n[22];
  s.alive = on(0); s.onDeck = on(1); s.noseWheel = on(2); s.hook = on(3); s.threat = on(4); s.gear = on(9);
  s.input.boost = on(5); s.input.gun = on(6); s.input.fireHeld = on(7); s.input.use = on(8);
  s.input.aimX = n[24]; s.input.aimY = n[25]; s.input.roll = n[26]; s.input.throttle = n[27]; s.safe = n[28];
}

export interface BridgeOptions {
  host: boolean;
  /** Seat the friend flies. */
  mate: string;
  /** First time this machine attaches to this match. False after a page reload or a restart. */
  fresh: boolean;
  send(m: BridgeMessage, reliable: boolean): void;
  now(): number;
  /** The friend never turned up in the level. */
  stuck(): void;
}
export interface Bridge {
  readonly game: Game;
  /** Both players are in the level. */
  readonly together: boolean;
  /** The friend's seat is flown by a bot here. */
  readonly alone: boolean;
  receive(m: BridgeMessage): void;
  /** Last thing in every 60 Hz tick. */
  tick(dt: number): void;
  /** The link is up again. */
  relink(): void;
  /** The link dropped: jets coast until they are back or a bot takes over. */
  hold(): void;
  /** Stop waiting. Bots take every seat the friend's machine was flying, and this machine decides everything. */
  takeOver(): void;
  detach(): void;
}

export function createBridge(g: Game, o: BridgeOptions): Bridge {
  const tracks = new Map<string, Track<Full>>(), lives = new Map<string, number>(), dead = new Map<string, number>();
  const pilots = new Map<string, Pilot>(), clock = new Clock(), targetsWere = new Map<string, string>(), targetsAt = new Map<string, number>();
  /** Reliable events the friend has not confirmed. */
  let waiting: { n: number; e: GameEvent; at: number }[] = [];
  let sent = 0, got = 0, confirmed = 0, ticks = 0, booms = g.booms.length;
  let mateHere = false, synced = o.host, held = false, alone = false, fresh = o.fresh;
  let asked = o.now(), since = o.now(), gaveUp = false;
  let score: GameEvent | null = null, stage: GameEvent | null = null;
  const track = (id: string) => { let t = tracks.get(id); if (!t) tracks.set(id, (t = new Track())); return t; };
  const lifeOf = (id: string) => lives.get(id) ?? 1;
  const send = (m: BridgeMessage, reliable = true) => o.send(m, reliable);

  const off = g.bus.on((e, remote) => {
    if (e.t === 'spawn') { lives.set(e.id, lifeOf(e.id) + 1); dead.delete(e.id); }
    if (e.t === 'down' && g.jets.get(e.target)?.local === false) dead.set(e.target, track(e.target).newest?.life ?? 0);
    if (e.t === 'score') score = e;
    if (e.t === 'stage') stage = e;
    // Left on our own as the guest: nobody else will order the damage now.
    if (alone && !o.host && !remote && e.t === 'boomAsk') { booms = Math.max(booms, g.booms.length) + 1; g.bus.emit({ t: 'boom', boom: { ...e.boom, seq: booms } }); return; }
    if (remote || alone || NEVER.has(e.t) || (o.host ? e.t === 'boomAsk' : HOST_ONLY.has(e.t))) return;
    // The jet's owner says where it respawns; the host may do it for anyone.
    if (e.t === 'spawn' && !o.host && !g.jets.get(e.id)?.local) return;
    const item = { n: ++sent, e, at: o.now() };
    waiting.push(item);
    // While the line is down or being set up again it waits for the replay: sent early, its number would hide the older ones.
    if ((o.host ? mateHere : synced) && !held) send({ k: 'ev', n: item.n, e });
  });

  const mine = (s: JetState) => s.local;
  const snapshot = () => {
    const slow = ticks % SLOW === 0, rows: Row[] = [];
    for (const s of g.jets.values()) if (mine(s) && (!s.bot || slow)) rows.push(pack(s, lifeOf(s.id)));
    const targets: TargetRow[] = [];
    if (o.host && slow) for (const t of g.targets.values()) {
      if (t.kind === 'jet') continue;
      const row: TargetRow = [t.id, r3(t.pos.x), r3(t.pos.y), r3(t.pos.z), r3(t.hull)], key = row.join();
      if (targetsWere.get(t.id) !== key) { targetsWere.set(t.id, key); targetsAt.set(t.id, g.time); }
      // Repeat a change for a second, in case an update is lost.
      if (g.time - (targetsAt.get(t.id) ?? -9) < 1) targets.push(row);
    }
    const x = g.wire?.pack(false);
    if (rows.length || targets.length || x) send({ k: 's', t: r3(g.time), j: rows, g: targets, ...(x ? { x } : {}) }, false);
  };
  const setTargets = (rows: TargetRow[]) => { for (const [id, x, y, z, hull] of rows) { const t = g.targets.get(id); if (t) { t.pos.set(x, y, z); t.hull = hull; } } };

  /** Straight and level, over the hills. Nothing can hurt it and it cannot crash. */
  const coast = (s: JetState, dt: number) => {
    s.pos.addScaledVector(s.vel, dt);
    const floor = g.world.height(s.pos.x, s.pos.z) + 60;
    if (s.pos.y < floor) s.pos.y += (floor - s.pos.y) * Math.min(1, dt * 2);
    s.vel.y *= Math.exp(-dt);
  };

  const tick = (dt: number) => {
    ticks++;
    if ((mateHere && synced) || held || alone) since = asked = o.now();
    else if (!gaveUp) {
      if (!o.host && o.now() - asked > RETRY) { asked = o.now(); send({ k: 'here', fresh }); }
      if (o.now() - since > PATIENCE) { gaveUp = true; o.stuck(); return; }
    }
    const play = clock.advance(g.time, dt);
    for (const s of g.jets.values()) {
      if (s.local) { pilots.get(s.id)?.think(g, s, dt, s.input); continue; }
      if (held) { if (s.alive && !s.onDeck) coast(s, dt); continue; }
      const t = tracks.get(s.id);
      if (!t || Number.isNaN(play)) continue;
      const from = t.read(play, dt, s.pos, s.quat, s.vel);
      if (!from) continue;
      unpack(from.row, s);
      if (dead.has(s.id)) { if (from.life > dead.get(s.id)!) dead.delete(s.id); else s.alive = false; }
      const newest = t.newest!;
      if (play - newest.t > 0.25 && s.alive && !s.onDeck) s.pos.y = Math.max(s.pos.y, g.world.height(s.pos.x, s.pos.z) + 10);
    }
    // Both machines run the same storm and the same wave, so the guest's clock follows the host's.
    if (!o.host && synced && !held && !alone && Math.abs(clock.lead) > 0.15) {
      const d = clock.lead > 3 ? clock.lead : Math.max(-dt * 0.2, Math.min(dt * 0.2, clock.lead));
      g.time += d; clock.shift(d);
    }
    if (mateHere && synced && !held && !alone && ticks % EVERY === 0) snapshot();
  };

  const seatRow = () => { const s = g.jets.get(o.mate); return s ? pack(s, lifeOf(s.id)) : null; };
  const giveBack = () => {
    const s = g.jets.get(o.mate);
    if (alone && s) { s.local = false; s.bot = false; pilots.delete(s.id); }
    alone = false; g.online = true;
  };
  const replay = () => {
    for (const w of waiting) if (!FLEETING.has(w.e.t) || o.now() - w.at < 1000) send({ k: 'ev', n: w.n, e: w.e, old: true });
  };
  const goodBoom = (b: Boom) => !!b && [b.x, b.y, b.z, b.radius, b.dig, b.power].every(Number.isFinite) && b.radius > 0 && b.radius <= 200;

  const bridge: Bridge = {
    game: g, tick,
    get together() { return mateHere && synced && !held; },
    get alone() { return alone; },
    receive(m) {
      if (m.k === 's') {
        if (alone || held || !synced || !Number.isFinite(m.t)) return;
        clock.arrive(m.t, g.time);
        for (const row of m.j) if (sound(row) && g.jets.get(row.id)?.local === false) track(row.id).push(poseOf(row, m.t));
        if (!o.host) setTargets(m.g);
        if (m.x) g.wire?.read(m.x, m.t, false);
      } else if (m.k === 'ev') {
        if (m.n <= got) return;
        got = m.n;
        send({ k: 'got', n: got });
        const e = m.e;
        if ((e.t === 'boom' || e.t === 'boomAsk') && !goodBoom(e.boom)) return;
        if (alone) return;
        g.bus.emit(e, true);
      } else if (m.k === 'got') { confirmed = Math.max(confirmed, m.n); waiting = waiting.filter((w) => w.n > confirmed); }
      else if (m.k === 'here') {
        // The friend's level is ready, or their link is back.
        mateHere = true; held = false;
        if (m.fresh) { got = 0; sent = 0; confirmed = 0; waiting = []; }
        if (!o.host) return;
        const seat = m.fresh || alone ? seatRow() : null;
        giveBack();
        tracks.get(o.mate)?.clear();
        const jets = [...g.jets.values()].filter((s) => s.id !== o.mate).map((s) => pack(s, lifeOf(s.id)));
        const targets = [...g.targets.values()].filter((t) => t.kind !== 'jet').map((t): TargetRow => [t.id, t.pos.x, t.pos.y, t.pos.z, t.hull]);
        send({ k: 'sync', fresh: m.fresh, booms: g.booms, time: g.time, seat, jets, targets, keep: [score, stage].filter((e) => e !== null), ...(g.wire ? { x: g.wire.pack(true) } : {}) });
        replay();
      } else if (m.k === 'sync') {
        if (o.host) return;
        mateHere = true; held = false;
        // The host counts from the start again.
        if (m.fresh) got = 0;
        for (const boom of m.booms) if (goodBoom(boom) && boom.seq > g.booms.length) g.bus.emit({ t: 'boom', boom }, true);
        // The time first: a stage counts from when it began.
        if (fresh && m.time > g.time) g.time = m.time;
        for (const e of m.keep) g.bus.emit(e, true);
        setTargets(m.targets);
        const me = g.jets.get(g.setup.me);
        // Rejoining: take the seat back exactly as it was left, bot flying included.
        if (m.seat && me && sound(m.seat) && (m.time > 1 || !fresh)) {
          const p = poseOf(m.seat, 0);
          me.pos.copy(p.pos); me.quat.copy(p.quat); me.vel.copy(p.vel); unpack(m.seat, me);
          lives.set(me.id, Math.max(lifeOf(me.id), p.life) + 1);
        }
        tracks.clear();
        for (const row of m.jets) { const s = g.jets.get(row.id); if (s && !s.local && sound(row)) { const p = poseOf(row, 0); s.pos.copy(p.pos); s.quat.copy(p.quat); s.vel.copy(p.vel); unpack(row, s); } }
        if (m.x) g.wire?.read(m.x, m.time, true, !!m.seat);
        synced = true; fresh = false;
        replay();
      }
    },
    relink() { if (!o.host) { synced = false; send({ k: 'here', fresh }); } else if (mateHere) held = true; },
    hold() { if (!alone) held = true; },
    takeOver() {
      if (alone) return;
      alone = true; held = false; mateHere = false; waiting = [];
      for (const s of g.jets.values()) if (!s.local) { s.local = true; s.bot = true; pilots.set(s.id, createPilot(g.settings.difficulty)); }
      // From here it plays like a solo match: pausing works again.
      g.isHost = true; g.online = false; tracks.clear(); dead.clear();
    },
    detach() {
      off();
    },
  };
  if (!o.host) send({ k: 'here', fresh });
  return bridge;
}
