/**
 * Bot fights: you and a wingman, or you and a mate, against five waves of bots.
 *
 * Who decides what online: each machine respawns the jet it flies. The host owns every bot, starts the waves and says
 * how it ended, all with `stage` events. Kills and jets left are counted on both machines from the same `down` events, and
 * the host's count goes over in `g.wire`, for a friend who rejoins or missed something.
 */
import type { Game, GameEvent, HudMarker, HudModel, JetId, JetState, Loadout, MatchSetup, Mode, ModeDef, ResultsParams, Settings, Skin, Target, World } from '@/contracts';
import { giveOrder } from '@/ai';
import { clamp, forwardOf, lerp, lookQuat, type Quaternion, Vector3 } from '@/core/math';
import { hash2 } from '@/core/noise';
import { fmtClock } from '@/core/units';
import { SPECS } from '@/flight';
import { SKINS } from '@/jets/skins';
import { fairSpawn } from '@/modes/duel';
import { host } from '@/input';
import { bothHere, nameFor } from '@/net';
import { AMBER, CREAM, MINT, RED } from '@/ui/kit';

/** Jets in each wave. The last one also brings their best pilot. */
export const WAVES = { solo: [1, 2, 2, 3, 3], pair: [2, 3, 3, 4, 4] };
/** Jets each player starts with, the first one included. */
export const JETS = 5;
/** The jet that comes with the last wave. */
export const LEADER = 'red-lead';
const GAP = 6, BACK = 3, WING_BACK = 12, PROTECT = 3, FAR = 4200, EDGE = 7600, CEILING = 6000, LEAVE = 12, OUTRO = 4.6;
/** How many bots go for one player at a time. The rest hang back behind them. */
const CROWD: Record<Settings['difficulty'], number> = { easy: 1, normal: 1, ace: 2 };
/** Hull the bots start with. On the easier two, one good missile is enough. */
const HULL: Record<Settings['difficulty'], number> = { easy: 40, normal: 50, ace: 85 };
const SOFTER: Record<Settings['difficulty'], Settings['difficulty']> = { easy: 'easy', normal: 'easy', ace: 'normal' };
const HARDER: Record<Settings['difficulty'], Settings['difficulty']> = { easy: 'normal', normal: 'ace', ace: 'ace' };
const RUST: Skin = { pattern: 'splinter', main: '#8d3b3b', second: '#3a2f4a', tips: '#ffb23e' };
const FLY: JetId[] = ['f16', 'su35', 'typhoon', 'f15'];

export const WINGMAN: Loadout = { jet: 'f18', skin: { ...SKINS.arctic }, callsign: 'Finch', stations: ['heat', 'radar', 'heat', 'radar'] };
/** Only their leader has radar missiles. A whole wave firing those head-on is no fight. */
const botLoad = (jet: JetId, callsign: string, skin: Skin, far: 'heat' | 'radar' = 'heat'): Loadout => ({ jet, callsign, skin: { ...skin }, stations: ['heat', far, 'heat', far] });

/** Places for boats and trucks: open water, and flat dry ground. The same on every machine. */
export function convoy(w: World, seed: number): Target[] {
  const out: Target[] = [], want = { ship: 3, truck: 3 };
  if (w.water === null) want.ship = 0;
  const lowest = (x: number, z: number, r: number, f: (x: number, z: number) => number) => {
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 8; k++) { const h = f(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    return { lo, hi };
  };
  for (let i = 0; i < 900 && out.length < want.ship + want.truck; i++) {
    const a = hash2(seed, i, 71) * Math.PI * 2, r = 700 + 3200 * hash2(seed, i, 72), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (out.some((t) => Math.hypot(t.pos.x - x, t.pos.z - z) < 600)) continue;
    const n = { ship: 0, truck: 0 };
    for (const t of out) n[t.kind as 'ship' | 'truck']++;
    const ground = w.ground(x, z), wet = w.water !== null && ground < w.water, kind = wet ? 'ship' : 'truck';
    if (n[kind] >= want[kind]) continue;
    if (wet) { if (Math.max(ground, lowest(x, z, 45, w.ground).hi) > w.water! - 2) continue; }
    // Flat, and low enough that nothing but a pass over it is needed.
    else { const near = lowest(x, z, 9, w.ground); if (near.hi - near.lo > 2.2 || lowest(x, z, 140, w.ground).hi > ground + 45 || (w.water !== null && ground < w.water + 2)) continue; }
    out.push({ id: `${kind}-${n[kind] + 1}`, kind, team: 'red', pos: new Vector3(x, w.height(x, z) + 2, z), radius: kind === 'ship' ? 8 : 5, hull: kind === 'ship' ? 90 : 50 });
  }
  return out;
}

/** Height that clears everything for the next 1,800 m. */
function over(w: World, pos: Vector3, dir: Vector3): number {
  let top = -Infinity;
  for (let d = 0; d <= 1800; d += 90) for (const s of [-45, 45]) top = Math.max(top, w.height(pos.x + dir.x * d - dir.z * s, pos.z + dir.z * d + dir.x * s));
  return Math.max(320, top + 110);
}
/** Where player `n` starts. The canyon's own place is out where you are told to turn back, so there it is above the hills, nearer in. */
export function begin(w: World, n: number): { pos: Vector3; quat: Quaternion } {
  const at = w.spawn('blue', n), r = Math.hypot(at.pos.x, at.pos.z);
  if (r < EDGE - 900) return at;
  const pos = new Vector3((at.pos.x / r) * 4200 + n * 60, 0, (at.pos.z / r) * 4200 + n * 40), dir = new Vector3(-at.pos.x, 0, -at.pos.z).normalize();
  pos.y = over(w, pos, dir) + n * 25;
  return { pos, quat: lookQuat(dir) };
}

/** Where a wave comes in: far off, side by side, over the hills, pointed at the fight. */
export function arrive(w: World, at: Vector3, seed: number, i: number): { pos: Vector3; dir: Vector3 } {
  const a = hash2(seed, 5, 73) * Math.PI * 2, dir = new Vector3(), pos = new Vector3();
  for (let k = 0; k < 12; k++) {
    const b = a + k * 0.55;
    pos.set(at.x + Math.cos(b) * FAR, 0, at.z + Math.sin(b) * FAR);
    if (Math.hypot(pos.x, pos.z) < EDGE - 900) break;
  }
  dir.set(at.x - pos.x, 0, at.z - pos.z).normalize();
  const side = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 130, back = Math.ceil(i / 2) * 90;
  pos.x += -dir.z * side - dir.x * back; pos.z += dir.x * side - dir.z * back;
  pos.y = over(w, pos, dir) + i * 25;
  return { pos, dir };
}

interface Seat { id: string; j: JetState; bot: boolean; jets: number; down: number; away: number; kills: number; sites: number; lost: number; shots: number; hits: number; longest: number; cobras: number }
/** What the host sends of each player, in this order. The first four are what the match hangs on. */
const COUNTS = ['jets', 'lost', 'kills', 'sites', 'shots', 'hits', 'longest', 'cobras'] as const;
interface Tally { s: number[][]; down: number[]; bonus: boolean }
const metres = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

export function createBotFight(setup: MatchSetup): Mode {
  const crew = setup.players.slice(0, 2);
  if (crew.length < 2) crew.push({ id: 'finch', team: 'blue', loadout: WINGMAN, bot: true });
  const pair = crew.every((p) => !p.bot), waves = pair ? WAVES.pair : WAVES.solo, most = Math.max(...waves);
  const seats: Seat[] = [], reds: JetState[] = [], orders = new Map<string, string>();
  let g: Game, me: Seat, mate: Seat, off = () => {}, frame = 0;
  /** Counted from 0. `since` is when it was called, `sent` whether its jets are in the air. */
  let wave = 0, since = 0, sent = false, clearAt = -1, began = -1;
  let over: { won: boolean; at: number } | null = null, ended = false, bonus = false, left = 0;
  let best: { score: number; text: string } | null = null, lastKill = -99;
  const nose = new Vector3(), to = new Vector3();

  const seatOf = (id: string) => seats.find((s) => s.id === id);
  const flying = () => seats.filter((s) => s.j.alive);
  const enemies = () => reds.filter((j) => j.alive);
  const outside = (s: JetState) => Math.hypot(s.pos.x, s.pos.z) > EDGE || s.pos.y > CEILING;
  const call = (name: string) => { if (g.isHost) g.bus.emit({ t: 'stage', name, at: g.time }); };
  const remember = (score: number, text: string) => { if (!best || score > best.score) best = { score, text }; };
  const inWave = (n: number) => reds.slice(0, waves[n]).concat(n === waves.length - 1 ? [g.jets.get(LEADER)!] : []);

  function listen(e: GameEvent, remote: boolean) {
    if (e.t === 'stage') {
      const n = /^wave-(\d+)$/.exec(e.name);
      if (n) {
        const next = clamp(Number(n[1]) - 1, 0, waves.length - 1);
        // Back after a dropped line the host says the same wave again.
        if (next === wave && began >= 0 && since === (e.at ?? g.time)) return;
        const fresh = next !== wave;
        wave = next; since = e.at ?? g.time; sent = g.time - since > GAP + 0.5; clearAt = -1; began = Math.max(began, 0);
        // A cleared wave mends the jets and is worth one more, which brings back a player who had run out.
        if (fresh) for (const s of seats) {
          if (s.j.local && s.j.alive) s.j.hull = 100;
          if (!s.bot && s.jets++ <= 0) s.down = Math.max(s.down, BACK);
        }
      } else if (e.name === 'won' || e.name === 'lost') end(e.name === 'won');
      return;
    }
    if (e.t === 'spawn') { const s = seatOf(e.id); if (s) { s.down = 0; if (g.time > 0.5) s.j.safe = PROTECT; } return; }
    if (e.t === 'down') return wentDown(e, remote);
    if (over) return;
    if (e.t === 'fire' && e.weapon === 'gun') { const s = seatOf(e.by); if (s) s.shots++; }
    else if (e.t === 'hit' && e.weapon === 'gun') { const s = seatOf(e.by); if (s && s.id !== e.target) s.hits++; }
    else if (e.t === 'cobra') { const s = seatOf(e.by); if (s) s.cobras++; }
  }
  function wentDown(e: Extract<GameEvent, { t: 'down' }>, remote: boolean) {
    const j = g.jets.get(e.target), by = seatOf(e.by), lost = seatOf(e.target);
    if (remote && j) { j.alive = false; j.hull = 0; }
    if (lost) { if (lost.down <= 0) { lost.down = lost.bot ? WING_BACK : BACK; lost.lost++; if (!lost.bot && !over) lost.jets--; } return; }
    if (!by) return;
    if (!j) {
      by.sites++;
      left = [...g.targets.values()].filter((t) => t.hull > 0 && t.id !== e.target).length;
      // The whole convoy is worth a jet each.
      if (!left && !bonus && !over) { bonus = true; for (const s of seats) if (!s.bot) s.jets++; }
      return;
    }
    by.kills++; by.longest = Math.max(by.longest, e.dist);
    if (by !== me) return;
    const gap = g.time - lastKill; lastKill = g.time;
    if (e.target === LEADER) remember(90, 'You shot down their leader.');
    if (gap < 12) remember(80 - gap, `Two kills in ${gap.toFixed(1)} seconds.`);
    if (e.weapon === 'gun') remember(50 - e.dist / 100, `A gun kill from ${metres(e.dist)}.`);
    else remember(20 + e.dist / 200, `A kill from ${metres(e.dist)} away.`);
  }
  function end(won: boolean) {
    if (over) return;
    over = { won, at: g.time };
    g.bus.emit({ t: 'end', result: won ? 'win' : 'lose', stats: { kills: me.kills, deaths: me.lost, longest: me.longest, cobras: me.cobras } });
  }

  /** Host: who each bot goes for. Nobody gets the whole wave on their tail, except from aces. */
  function brief() {
    const busy = new Map<string, number>(), up = flying(), most = CROWD[g.settings.difficulty];
    let lead: JetState | null = null;
    for (const j of enemies()) {
      const open = up.filter((s) => (busy.get(s.id) ?? 0) < (s.bot ? 2 : most)).sort((a, b) => (busy.get(a.id) ?? 0) - (busy.get(b.id) ?? 0) || a.j.pos.distanceTo(j.pos) - b.j.pos.distanceTo(j.pos));
      // Stay on the same one while that is still fair.
      const prey = open.find((s) => orders.get(j.id) === s.id && (busy.get(s.id) ?? 0) <= (busy.get(open[0].id) ?? 0)) ?? open[0];
      if (prey) busy.set(prey.id, (busy.get(prey.id) ?? 0) + 1);
      const want = prey ? prey.id : lead ? `behind ${lead.id}` : 'roam';
      if (orders.get(j.id) !== want) { orders.set(j.id, want); giveOrder(j, prey ? { do: 'attack', target: prey.id } : lead ? { do: 'wing', leader: lead.id, side: hash2(setup.seed, reds.indexOf(j), 74) > 0.5 ? 1 : -1, quiet: true } : { do: 'free' }); }
      if (prey) lead ??= j;
    }
  }
  /** Host: waves and endings. */
  function story() {
    if (began < 0) return;
    if (!sent && g.time - since >= GAP) {
      sent = true; orders.clear();
      const at = (flying().find((s) => !s.bot) ?? flying()[0] ?? me).j.pos;
      inWave(wave).forEach((j, i) => { const p = arrive(g.world, at, setup.seed * 31 + wave * 7, i); g.respawn(j.id, p.pos, lookQuat(p.dir), SPECS[j.loadout.jet].cruise); j.hull = HULL[g.settings.difficulty]; });
    }
    if (seats.filter((s) => !s.bot).every((s) => s.jets <= 0)) { call('lost'); return; }
    if (sent && !enemies().length) {
      if (clearAt < 0) clearAt = g.time;
      // A breath, so the last kill can be enjoyed.
      if (wave === waves.length - 1) call('won');
      else if (g.time - clearAt > 1.5) call(`wave-${wave + 2}`);
    }
    if (frame % 60 === 0) brief();
  }
  /** Seats come back on the machine that flies them. */
  function seat(s: Seat, dt: number) {
    const j = s.j;
    s.away = j.alive && outside(j) ? s.away + dt : 0;
    if (j.local && s.away > LEAVE) { s.away = 0; j.hull = 0; j.alive = false; g.bus.emit({ t: 'down', target: j.id, by: j.id, weapon: 'left', dist: 0, pos: j.pos.toArray(), streak: 0 }); }
    // Never leave anyone stuck, even if the news of their end went missing.
    if (j.local && !j.alive && s.down <= 0) { s.down = s.bot ? WING_BACK : BACK; s.lost++; if (!s.bot) s.jets--; }
    // Seen flying again. The news of a friend's new jet can come before the jet does, which would leave the wait running and the next loss uncounted.
    if (j.alive) { s.down = 0; return; }
    if (!s.bot && s.jets <= 0) return;
    s.down -= dt;
    if (s.down > 0) return;
    s.down = 0.001;
    if (!j.local) return;
    const foe = enemies().sort((a, b) => a.pos.distanceTo(j.pos) - b.pos.distanceTo(j.pos))[0] ?? null, at = fairSpawn(g.world, foe, setup.seed * 100 + s.lost * 2 + seats.indexOf(s));
    g.respawn(j.id, at.pos, at.quat, SPECS[j.loadout.jet].cruise);
  }

  /**
   * The host's count wins. Straight away for a friend who rejoins. After that only once the two have disagreed for a while with
   * nothing changing, because news on its way makes them differ for a moment.
   */
  const counts = () => seats.map((s) => COUNTS.map((k) => Math.round(s[k])));
  let differs = '', differsAt = 0;
  function pack(whole: boolean): Tally | undefined {
    if (!g.isHost || (!whole && frame % 30 >= 3)) return undefined;
    return { s: counts(), down: seats.map((s) => s.down), bonus };
  }
  function read(data: unknown, whole: boolean) {
    const t = data as Tally;
    if (g.isHost || !Array.isArray(t?.s) || !Array.isArray(t.down) || t.s.length !== seats.length || !t.s.every((r) => Array.isArray(r) && r.length === COUNTS.length && r.every(Number.isFinite))) return;
    if (!whole) {
      const four = (rows: number[][]) => rows.map((x) => x.slice(0, 4)), now = JSON.stringify([four(t.s), t.bonus]), ours = JSON.stringify([four(counts()), bonus]), key = now + ours;
      if (now === ours) { differs = ''; return; }
      if (key !== differs) { differs = key; differsAt = g.time; return; }
      if (g.time - differsAt < 1.5) return;
    }
    differs = '';
    t.s.forEach((r, i) => COUNTS.forEach((k, n) => { seats[i][k] = r[n]; }));
    bonus = !!t.bonus;
    left = [...g.targets.values()].filter((x) => x.hull > 0).length;
    // Down when the line went: carry on waiting, instead of losing another jet for it.
    if (whole) seats.forEach((s, i) => { s.down = s.j.alive ? 0 : Math.max(0.5, Number(t.down[i]) || 0); });
  }

  function results(): ResultsParams {
    const row = (label: string, f: (s: Seat) => string | number) => ({ label, values: [me, mate].map((s) => String(f(s))) }), won = !!over?.won;
    return {
      won, title: won ? 'You win' : 'You lose', sub: won ? fmtClock(over!.at) : `Wave ${wave + 1} of ${waves.length}`, heads: [nameOf(me), nameOf(mate)],
      rows: [row('Jets shot down', (s) => s.kills), row('Boats and trucks', (s) => s.sites), row('Longest shot', (s) => (s.longest ? metres(s.longest) : 'None')), row('Gun hits', (s) => `${s.shots ? Math.min(100, Math.round((s.hits / s.shots) * 100)) : 0}%`), row('Jets lost', (s) => s.lost)],
      best: won && !me.lost ? 'Five waves, and not a jet lost.' : (best?.text ?? undefined),
    };
  }
  const nameOf = (s: Seat) => (s.bot && s.id === 'finch' ? 'Finch' : nameFor(s.j.loadout.callsign, s.id));

  return {
    start(game) {
      g = game;
      crew.forEach((p, n) => {
        const bot = p.bot, j = g.addJet({ id: p.id, team: 'blue', loadout: p.loadout, bot, local: bot ? g.isHost : undefined, skill: bot ? 'ace' : undefined });
        seats.push({ id: p.id, j, bot, jets: JETS, down: 0, away: 0, kills: 0, sites: 0, lost: 0, shots: 0, hits: 0, longest: 0, cobras: 0 });
        const at = begin(g.world, n);
        g.respawn(p.id, at.pos, at.quat, SPECS[p.loadout.jet].cruise);
      });
      me = seatOf(setup.me) ?? seats[0]; mate = seats.find((s) => s !== me)!;
      if (mate.bot) giveOrder(mate.j, { do: 'wing', leader: me.id, side: 1 });
      // Every bot is here from the start, out of the way, so a friend who joins late has the same jets.
      const red = (id: string, l: Loadout, skill?: Settings['difficulty']) => { const j = g.addJet({ id, team: 'red', loadout: l, bot: true, local: g.isHost, skill }); j.alive = false; j.hull = 0; j.pos.set(0, 3000, 0); reds.push(j); };
      for (let i = 0; i < most; i++) red(`red-${i + 1}`, botLoad(FLY[i % FLY.length], `Red ${i + 1}`, i % 2 ? SKINS.midnight : RUST), i % 2 ? g.settings.difficulty : SOFTER[g.settings.difficulty]);
      red(LEADER, botLoad('su35', 'Red leader', SKINS.tiger, 'radar'), HARDER[g.settings.difficulty]);
      for (const t of convoy(g.world, setup.seed)) g.targets.set(t.id, t);
      left = g.targets.size;
      off = g.bus.on(listen);
      g.wire = { pack, read: (data, _time, whole) => read(data, whole) };
    },
    tick(dt) {
      frame++;
      if (ended) return;
      if (over) { if (g.time - over.at > OUTRO) { ended = true; g.finish('results', { ...results() }); } return; }
      // Nobody misses the first wave on a slower computer.
      const app = host();
      if (began < 0 && g.isHost && (!g.online || !app || bothHere(g, app.session))) call('wave-1');
      if (!sent && !g.isHost && g.time - since > GAP + 0.5) sent = true;
      for (const s of seats) seat(s, dt);
      if (g.isHost) story();
    },
    stop() { off(); g.wire = undefined; },
    hud(): HudModel {
      const j = me.j, markers: HudMarker[] = [], km = (p: Vector3) => `${(p.distanceTo(j.pos) / 1000).toFixed(1)} KM`, foes = enemies();
      const m: HudModel = { title: `WAVE ${wave + 1} OF ${waves.length}`, sub: sent ? `${foes.length} LEFT` : '', markers };
      m.parts = [{ name: nameOf(me).slice(0, 8).toUpperCase(), value: String(me.kills) }, { name: nameOf(mate).slice(0, 8).toUpperCase(), value: String(mate.kills) }, { name: 'JETS', value: String(Math.max(0, me.jets)), colour: me.jets <= 1 ? RED : undefined }];
      if (left && !over) m.topLeft = [`Boats and trucks: ${left}`, 'Hit them all for a spare jet'];
      if (over) { m.title = over.won ? 'YOU WIN' : 'YOU LOSE'; m.titleColour = over.won ? MINT : RED; m.sub = `${me.kills + mate.kills} SHOT DOWN`; return m; }
      if (mate.j.alive) markers.push({ id: mate.id, pos: mate.j.viewPos, label: `${nameOf(mate).toUpperCase()}  ${km(mate.j.pos)}`, colour: MINT, size: 40 });
      if (j.alive) {
        for (const f of foes) {
          const lock = j.lock.targetId === f.id ? j.lock.progress : 0, who = f.id === LEADER ? 'LEADER  ' : '';
          markers.push({ id: f.id, pos: f.viewPos, colour: RED, size: lock >= 1 ? 92 : Math.round(lerp(46, 92, clamp(lock, 0, 1))), label: `${lock >= 1 ? 'LOCK  ' : who}${km(f.pos)}` });
        }
        // Ground targets only ahead, so they never crowd the edges.
        forwardOf(j.quat, nose);
        for (const t of g.targets.values()) if (t.hull > 0 && t.pos.distanceTo(j.pos) < 2600 && to.subVectors(t.pos, j.pos).normalize().dot(nose) > 0.6) markers.push({ id: t.id, pos: t.pos, colour: j.lock.targetId === t.id && j.lock.progress >= 1 ? CREAM : AMBER, size: 34, label: t.kind === 'ship' ? 'BOAT' : 'TRUCK' });
      }
      const wait = GAP - (g.time - since);
      if (!j.alive) { if (me.jets > 0) m.alert = `BACK IN ${Math.max(1, Math.ceil(me.down))}`; else { m.alert = 'OUT OF JETS'; m.hint = `Back in the next wave, if ${nameOf(mate)} clears this one`; } }
      else if (j.threat) m.alert = 'MISSILE';
      else if (me.away > 0) m.alert = `${j.pos.y > CEILING ? 'TOO HIGH, GO DOWN' : 'TURN BACK'}  ${Math.max(0, Math.ceil(LEAVE - me.away))}`;
      else if (!sent && wait > 0) m.alert = wave === waves.length - 1 ? `LAST WAVE, WITH THEIR LEADER  ${Math.ceil(wait)}` : `${waves[wave]} ${waves[wave] === 1 ? 'JET' : 'JETS'} COMING  ${Math.ceil(wait)}`;
      if (j.alive && j.safe > 0) m.hint = `PROTECTED ${Math.ceil(j.safe)}`;
      return m;
    },
  };
}

const def: ModeDef = {
  id: 'bots',
  level: (setup) => ({ map: setup.map, seed: setup.seed }),
  create: createBotFight,
};
export default def;
