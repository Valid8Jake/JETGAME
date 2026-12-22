/**
 * 1v1. Every rule is one small settings object plus one hook. Stage one flies Classic.
 *
 * Who decides what online: each machine respawns the jets it owns, only the host keeps score, and each
 * machine works out its own win or lose from that score.
 */
import type { DuelRule, Game, GameEvent, HudMarker, HudModel, JetState, MatchSetup, Mode, ModeDef, ResultsParams, World } from '@/contracts';
import { WEAPONS } from '@/combat/weapons';
import { clamp, forwardOf, lerp, lookQuat, type Quaternion, Vector3 } from '@/core/math';
import { hash2 } from '@/core/noise';
import { SPECS } from '@/flight';
import { CREAM, MINT, RED } from '@/ui/kit';

export interface RuleDef {
  id: DuelRule; name: string; blurb: string; stage1: boolean;
  /** Points that win the match. */
  goal: number;
  /** Seconds out after going down, then seconds nothing can hurt you. */
  respawn: number; protect: number;
  /** Runs every tick, for rules that need more than scoring. */
  hook?(g: Game, dt: number): void;
}
const r = (id: DuelRule, name: string, blurb: string, goal: number, stage1 = false): RuleDef => ({ id, name, blurb, goal, stage1, respawn: 2, protect: 3 });
/** Names and lines from design/screens/Duel.dc.html. */
export const RULES: RuleDef[] = [
  r('classic', 'Classic', 'Head-on start. First to 5.', 5, true),
  r('guns', 'Guns only', 'No missiles, no flares. Pure flying.', 5),
  r('catmouse', 'Cat and mouse', 'One runs the canyon, one hunts. Then swap.', 1),
  r('ladder', 'Weapon ladder', 'Every kill hands you the next weapon.', 6),
  r('ring', 'Shrinking ring', 'Stay inside the circle as it closes.', 3),
  r('joust', 'Joust', 'One pass, one shot, turn around, again.', 3),
];

/** The results screen's own params, plus what its big button does. See src/menus/screens/duel.ts. */
export interface DuelResults extends ResultsParams {
  mode: 'duel';
  again: { label: string; screen: string; params: Record<string, unknown> };
}

/** Online, levels finish loading at different times. The 1v1 screen says here how to tell that both are in. */
export const link = { together: (_g: Game) => true };

type Place = { pos: Vector3; quat: Quaternion };
/** OUTRO leaves room for the replay of the winning kill, which starts from `end`. */
const START_GAP = 7200, EDGE = 7600, CEILING = 6000, OUTRO = 4.6;
/** Seconds outside the fight before the jet is lost and the point with it, so nobody can lead and leave. */
const LEAVE = 12;

/** Highest ground on the way from (x, z) for `far` metres along (dx, dz), looking a wing to each side. */
function ridge(w: World, x: number, z: number, dx: number, dz: number, far: number): number {
  let top = -Infinity;
  for (let d = 0; d <= far; d += 90) for (const side of [-45, 45]) top = Math.max(top, w.height(x + dx * d - dz * side, z + dz * d + dx * side));
  return top;
}
/** Nose to nose across the middle of the map, at the same height, above anything in the first 2.5 km. */
export function headOn(w: World): [Place, Place] {
  const half = START_GAP / 2;
  const alt = Math.max(260, 90 + Math.max(ridge(w, 0, half, 0, -1, 2500), ridge(w, 0, -half, 0, 1, 2500)));
  return [half, -half].map((z) => ({ pos: new Vector3(0, alt, z), quat: lookQuat(new Vector3(0, 0, -Math.sign(z))) })) as [Place, Place];
}
/**
 * A fair place to come back: pointed at the fight, nothing in the way, and out of the enemy's sight.
 * Behind a hill is best, behind their back is next, far away is the least.
 */
export function fairSpawn(w: World, enemy: { pos: Vector3; quat: Quaternion } | null, seed: number): Place {
  const c = enemy ? enemy.pos : new Vector3(), nose = enemy ? forwardOf(enemy.quat) : new Vector3(0, 0, 1);
  const turn = hash2(seed, 17, 5) * Math.PI * 2, eye = new Vector3(), dir = new Vector3();
  let best: Place | null = null, bestScore = -Infinity;
  for (let i = 0; i < 24; i++) {
    const a = turn + (i / 12) * Math.PI * 2 + (i >= 12 ? 0.26 : 0), far = i < 12 ? 2600 : 3500;
    const x = c.x + Math.cos(a) * far, z = c.z + Math.sin(a) * far, off = Math.hypot(x, z);
    dir.set(c.x - x, 0, c.z - z).normalize();
    const here = w.height(x, z), top = ridge(w, x, z, dir.x, dir.z, 1500), alt = Math.max(here + 110, top + 70);
    // A line of sight that the ground cuts means they cannot see you arrive.
    let hidden = false;
    for (let t = 0.04; t < 0.96 && !hidden; t += 0.03) hidden = w.height(lerp(x, c.x, t), lerp(z, c.z, t)) > lerp(alt, c.y, t);
    const seen = nose.dot(eye.set(x - c.x, alt - c.y, z - c.z).normalize());
    const score = (hidden ? 3 : 0) - seen * 1.5 - Math.max(0, alt - here - 300) / 150 - Math.max(0, alt - 700) / 200 - Math.max(0, off - 5200) / 500 + hash2(seed, i, 6) * 0.2;
    if (score > bestScore) { bestScore = score; best = { pos: new Vector3(x, alt, z), quat: lookQuat(dir) }; }
  }
  return best!;
}

/** Running facts for one player, for the results screen. */
interface Tally { longest: number; shots: number; hits: number; cobras: number; closest: number }
interface Moment { score: number; text: string }
const metres = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
const weaponName = (w: string) => (w === 'gun' ? 'gun' : (WEAPONS[w as keyof typeof WEAPONS]?.name ?? 'missile').toLowerCase());

export function createDuel(setup: MatchSetup): Mode {
  const rule = RULES.find((x) => x.id === (setup.rule ?? 'classic')) ?? RULES[0];
  const mine = setup.players.find((p) => p.id === setup.me) ?? setup.players[0], other = setup.players.find((p) => p !== mine)!;
  const blue = setup.players.find((p) => p.team === 'blue') ?? setup.players[0];
  const names = callsigns(setup);
  const points: Record<string, number> = {}, tally: Record<string, Tally> = {}, deaths: Record<string, number> = {};
  for (const p of setup.players) { points[p.id] = deaths[p.id] = 0; tally[p.id] = { longest: 0, shots: 0, hits: 0, cobras: 0, closest: Infinity }; }
  /** Seconds until back, for whoever is out. */
  const out = new Map<string, number>();
  const cobraAt = new Map<string, number>();
  /** Nearest each shot has come to the player it is not from. Counted only if it did not hit. */
  const near = new Map<string, { who: string; d: number }>();
  let g: Game, off = () => {}, best: Moment | null = null, over = 0, ended = false, lastKill = -99, pass = Infinity;
  /** When both were in and the fight began. */
  let began = -1;
  const places: Record<string, Place> = {}, away: Record<string, number> = {};
  const outside = (s: JetState) => Math.hypot(s.pos.x, s.pos.z) > EDGE || s.pos.y > CEILING;
  const jet = (id: string): JetState | undefined => g.jets.get(id);
  const foe = (id: string) => (id === mine.id ? other.id : mine.id);
  const remember = (score: number, text: string) => { if (!best || score > best.score) best = { score, text }; };
  const setScore = (id: string, n: number) => { points[id] = n; };

  /** Someone went down. True the first time for each life. */
  function fell(id: string): boolean {
    if (out.has(id) || !(id in points)) return false;
    out.set(id, rule.respawn); deaths[id]++;
    return true;
  }
  function killed(e: Extract<GameEvent, { t: 'down' }>) {
    const by = foe(e.target);
    if (e.by !== by) return;
    tally[by].longest = Math.max(tally[by].longest, e.dist);
    if (by !== mine.id) return;
    const spun = g.time - (cobraAt.get(by) ?? -99), pair = g.time - lastKill;
    lastKill = g.time;
    const what = weaponName(e.weapon);
    if (spun < 7) remember(100 - spun, `Cobra, then a ${what} kill in ${spun.toFixed(1)} seconds.`);
    if (pair < 12) remember(80 - pair, `Two kills in ${pair.toFixed(1)} seconds.`);
    if (e.weapon === 'gun') remember(50 - e.dist / 100, `A gun kill from ${metres(e.dist)}.`);
    else remember(30 + e.dist / 200, `A ${what} from ${metres(e.dist)}.`);
  }
  function onEvent(e: GameEvent, remote: boolean) {
    if (e.t === 'spawn') { out.delete(e.id); const s = jet(e.id); if (s) s.safe = rule.protect; return; }
    if (e.t === 'score') {
      // The host has the last word. Its own copy is already right.
      if (remote) { setScore(blue.id, e.blue); setScore(foe(blue.id), e.red); check(); }
      return;
    }
    if (e.t === 'down') { wentDown(e, remote); return; }
    if (over) return;
    if (e.t === 'fire' && e.weapon === 'gun') { const t = tally[e.by]; if (t) t.shots++; }
    else if (e.t === 'hit' && e.weapon === 'gun') { const t = tally[e.by]; if (t && e.by !== e.target) t.hits++; }
    else if (e.t === 'cobra') { const t = tally[e.by]; if (t) { t.cobras++; cobraAt.set(e.by, g.time); } }
    else if (e.t === 'gone') {
      const n = near.get(e.id);
      if (n && e.why !== 'hit') tally[n.who].closest = Math.min(tally[n.who].closest, n.d);
      near.delete(e.id);
    }
  }
  /** Runs after the end too: online the last score can overtake the last kill. */
  function wentDown(e: Extract<GameEvent, { t: 'down' }>, remote: boolean) {
    if (!fell(e.target)) return;
    if (remote) { const s = jet(e.target); if (s) { s.alive = false; s.hull = 0; } }
    killed(e);
    // Fly into a hill and the point goes to the other side all the same.
    if (!g.isHost || over) return;
    points[foe(e.target)]++;
    g.bus.emit({ t: 'score', blue: points[blue.id], red: points[foe(blue.id)] });
    check();
  }
  function check() {
    if (over || ended || !Object.values(points).some((n) => n >= rule.goal)) return;
    over = OUTRO;
    const a = tally[mine.id];
    g.bus.emit({ t: 'end', result: won() ? 'win' : 'lose', stats: { kills: points[mine.id], deaths: points[other.id], longest: a.longest, cobras: a.cobras } });
  }
  const won = () => points[mine.id] > points[other.id];
  function finish() {
    ended = true;
    const a = tally[mine.id], b = tally[other.id];
    const row = (label: string, f: (t: Tally) => string) => ({ label, values: [f(a), f(b)] });
    const p: DuelResults = {
      mode: 'duel', won: won(), title: won() ? 'You win' : 'You lose', sub: `${points[mine.id]} : ${points[other.id]}`,
      heads: [names[mine.id], names[other.id]],
      rows: [
        { label: 'Kills', values: [String(points[mine.id]), String(points[other.id])] },
        row('Longest shot', (t) => (t.longest ? metres(t.longest) : 'None')),
        row('Gun hits', (t) => `${t.shots ? Math.min(100, Math.round((t.hits / t.shots) * 100)) : 0}%`),
        row('Cobras', (t) => String(t.cobras)),
        row('Closest call', (t) => (t.closest < 1000 ? metres(t.closest) : 'None')),
      ],
      best: best?.text ?? (a.closest < 60 ? `Missed by ${metres(a.closest)}, and still flying.` : undefined),
      again: { label: 'Rematch', screen: 'duel', params: { rematch: true, setup } },
    };
    g.finish('results', p as unknown as Record<string, unknown>);
  }
  /** Missiles and passes that nearly got you. */
  function closeCalls() {
    for (const s of g.shots.values()) {
      if (s.weapon === 'gun' || !(s.by in points)) continue;
      const who = foe(s.by), j = jet(who);
      if (!j?.alive) continue;
      const d = j.pos.distanceTo(s.pos), n = near.get(s.id);
      if (!n) near.set(s.id, { who, d }); else if (d < n.d) n.d = d;
    }
    const a = jet(mine.id), b = jet(other.id);
    if (!a?.alive || !b?.alive) { pass = Infinity; return; }
    const d = a.pos.distanceTo(b.pos);
    // A pass counts once they are clear of each other and both still flying.
    if (d < 250) pass = Math.min(pass, d);
    else if (pass < Infinity) { for (const t of Object.values(tally)) t.closest = Math.min(t.closest, pass); pass = Infinity; }
  }
  const speedOf = (s: JetState) => SPECS[s.loadout.jet].cruise;

  return {
    start(game) {
      g = game;
      const [near, far] = headOn(g.world);
      for (const p of setup.players) g.addJet({ id: p.id, team: p.team, loadout: p.loadout, bot: p.bot });
      for (const p of setup.players) { const at = (places[p.id] = p === blue ? near : far); g.respawn(p.id, at.pos, at.quat, speedOf(jet(p.id)!)); }
      // After the opening spawns, so nobody starts protected.
      off = g.bus.on(onEvent);
    },
    tick(dt) {
      if (ended) return;
      if (over) { over -= dt; if (over <= 0) { over = 0; finish(); } return; }
      if (began < 0) {
        if (link.together(g)) began = g.time;
        else {
          // Nobody gets a head start on a slower computer.
          for (const p of setup.players) { const s = jet(p.id); if (s?.local && s.alive) { s.pos.copy(places[p.id].pos); s.quat.copy(places[p.id].quat); } }
          return;
        }
      }
      closeCalls();
      for (const p of setup.players) {
        const s = jet(p.id);
        if (!s) continue;
        away[p.id] = s.alive && outside(s) ? (away[p.id] ?? 0) + dt : 0;
        if (s.local && away[p.id] > LEAVE) {
          away[p.id] = 0; s.hull = 0; s.alive = false;
          g.bus.emit({ t: 'down', target: s.id, by: s.id, weapon: 'left', dist: 0, pos: s.pos.toArray(), streak: 0 });
        }
        // Never leave anyone stuck, even if the news of their end went missing.
        if (s.local && !s.alive && !out.has(p.id)) fell(p.id);
        const left = out.get(p.id);
        if (left === undefined) continue;
        out.set(p.id, Math.max(0, left - dt));
        if (left - dt <= 0 && s.local) {
          const at = fairSpawn(g.world, jet(foe(p.id)) ?? null, setup.seed * 100 + deaths[p.id] * 2 + (p === blue ? 0 : 1));
          g.respawn(p.id, at.pos, at.quat, speedOf(s));
        }
      }
      rule.hook?.(g, dt);
    },
    stop() { off(); },
    hud(): HudModel {
      const me = g.me, him = jet(other.id), markers: HudMarker[] = [];
      if (him?.alive && me.alive) {
        const lock = me.lock.targetId === him.id ? me.lock.progress : 0, far = `${(me.pos.distanceTo(him.pos) / 1000).toFixed(1)} KM`;
        markers.push({
          id: him.id, pos: him.viewPos, colour: him.safe > 0 ? CREAM : RED, size: lock >= 1 ? 92 : Math.round(lerp(46, 92, clamp(lock, 0, 1))),
          label: him.safe > 0 ? `PROTECTED  ${far}` : lock >= 1 ? `LOCK  ${far}` : far,
        });
      }
      const point = Math.max(points[mine.id], points[other.id]) === rule.goal - 1, back = out.get(mine.id);
      const lost = outside(me), high = me.pos.y > CEILING;
      const m: HudModel = { title: `${points[mine.id]} : ${points[other.id]}`, sub: point ? 'MATCH POINT' : `FIRST TO ${rule.goal}`, markers };
      if (over || ended) { m.sub = won() ? 'YOU WIN' : 'YOU LOSE'; m.subColour = won() ? MINT : RED; }
      else if (back !== undefined) m.alert = `BACK IN ${Math.max(1, Math.ceil(back))}`;
      else if (me.threat) m.alert = 'MISSILE';
      else if (lost) m.alert = `${high ? 'TOO HIGH, GO DOWN' : 'TURN BACK'}  ${Math.max(0, Math.ceil(LEAVE - (away[mine.id] ?? 0)))}`;
      else if (began >= 0 && g.time - began < 2) m.alert = 'FIGHT';
      if (!over && back === undefined && me.safe > 0) m.hint = `PROTECTED ${Math.ceil(me.safe)}`;
      return m;
    },
  };
}
/** Names for the two players. Two people who never changed theirs are Player 1 and Player 2. */
export function callsigns(setup: Pick<MatchSetup, 'players'>): Record<string, string> {
  const [a, b] = setup.players, na = a.loadout.callsign.trim() || 'Player 1', nb = b?.loadout.callsign.trim() || 'Player 2';
  return { [a.id]: na, ...(b ? { [b.id]: nb !== na ? nb : na === 'Player 1' ? 'Player 2' : `${nb} 2` } : {}) };
}

const def: ModeDef = {
  id: 'duel',
  level: (setup) => ({ map: setup.map, seed: setup.seed }),
  create: createDuel,
};
export default def;
