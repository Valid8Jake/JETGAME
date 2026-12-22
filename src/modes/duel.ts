/**
 * 1v1. The rows in duel/rules.ts say what a rule changes; this runs the match.
 *
 * Who decides what online: each machine respawns the jets it owns and takes them down when they leave the fight.
 * Only the host keeps score and starts rounds, with `score` and `stage` ("round 3"). Each machine works out its
 * own win or lose from the score.
 */
import type { Game, GameEvent, HudMarker, HudModel, JetState, MatchSetup, Mode, ModeDef, ResultsParams } from '@/contracts';
import { giveOrder } from '@/ai';
import { combatRules, roundsFor, WEAPONS } from '@/combat';
import { clamp, lerp, Vector3 } from '@/core/math';
import { SPECS } from '@/flight';
import { AMBER, CREAM, MINT, RED } from '@/ui/kit';
import { behind, escape, fairSpawn, headOn, type Place, tailChase } from './duel/places';
import { HEAD, LADDER, LOW, LOW_FOR, PAIRS, RIM, RING_HURT, ringAt, ringMoves, RULES, RUN } from './duel/rules';
import { shareDuel } from './duel/state';
import { createWall } from './duel/wall';
export { fairSpawn, headOn } from './duel/places';
export { RULES, type RuleDef } from './duel/rules';

/** The results screen's own params, plus what its big button does. See src/menus/screens/duel.ts. */
export interface DuelResults extends ResultsParams {
  mode: 'duel';
  again: { label: string; screen: string; params: Record<string, unknown> };
}

/** Online, levels finish loading at different times. The 1v1 screen says here how to tell that both are in. */
export const link = { together: (_g: Game) => true };

/** OUTRO leaves room for the replay of the winning kill, which starts from `end`. BREAK is the pause between rounds. */
const EDGE = 7600, CEILING = 6000, OUTRO = 4.6, BREAK = 3;
/** Seconds outside the fight before the jet is lost and the point with it, so nobody can lead and leave. */
const LEAVE = 12;
/** One life each: the first clean hit wins, unless both go down within this many seconds of each other.
 *  Longer than news takes to cross the network, so being the host is no help. TIES in a row, then the earlier hit counts. */
const JUDGE = 0.25, TIES = 2;
/** Longest a dead line goes unnoticed, seconds: QUIET in src/net/session.ts and a beat. */
const SILENT = 5;
/** Joust: seconds to turn round after a pass, and the longest a pass can take. */
const TURN = 4.5, PASS = 40;

/** Running facts for one player, for the results screen. */
interface Tally { longest: number; shots: number; hits: number; cobras: number; closest: number }
interface Moment { score: number; text: string }
const metres = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);
const weaponName = (w: string) => (w === 'gun' ? 'gun' : (WEAPONS[w as keyof typeof WEAPONS]?.name ?? 'missile').toLowerCase());

export function createDuel(setup: MatchSetup): Mode {
  const rule = RULES.find((x) => x.id === (setup.rule ?? 'classic')) ?? RULES[0], { id: kind } = rule;
  const oneLife = rule.respawn === null, cat = kind === 'catmouse', rounds = oneLife || cat;
  const mine = setup.players.find((p) => p.id === setup.me) ?? setup.players[0], other = setup.players.find((p) => p !== mine)!;
  const blue = setup.players.find((p) => p.team === 'blue') ?? setup.players[0], red = setup.players.find((p) => p !== blue)!;
  const names = callsigns(setup);
  /** Kills or rounds won. In cat and mouse, tenths of a second survived. */
  const points: Record<string, number> = {}, tally: Record<string, Tally> = {}, deaths: Record<string, number> = {};
  for (const p of setup.players) { points[p.id] = deaths[p.id] = 0; tally[p.id] = { longest: 0, shots: 0, hits: 0, cobras: 0, closest: Infinity }; }
  /** Seconds until back, for whoever is out. Infinity waits for the next round. */
  const out = new Map<string, number>();
  const cobraAt = new Map<string, number>();
  /** Nearest each shot has come to the player it is not from. Counted only if it did not hit. */
  const near = new Map<string, { who: string; d: number }>();
  const wall = kind === 'ring' ? createWall() : null;
  let g: Game, off = () => {}, best: Moment | null = null, over = 0, ended = false, lastKill = -99, pass = Infinity;
  /** When both were in and the fight began. */
  let began = -1;
  /** The round being flown, when it started, and whether it still counts. Then the one to start next, and in how long. */
  let round = 0, t0 = 0, live = false, next = 0, pause = 0;
  /** One life each: who is down this round, and seconds until it is settled. */
  const fallen = new Map<string, number>();
  let judge = 0, ties = 0;
  /** Joust: who has used their shot, whether the two have been far apart this pass, and when they passed. */
  const spent = new Set<string>();
  let apart = false, crossed = -1;
  /** Online: a player's line is down, and seconds since the friend's jet last did anything new. See hold(). */
  let gap = false, still = 0;
  const heard = new Vector3();
  const places: Record<string, Place> = {}, away: Record<string, number> = {}, told = new Map<string, string>();
  let run: ReturnType<typeof escape> | null = null;
  const jet = (id: string): JetState | undefined => g.jets.get(id);
  const foe = (id: string) => (id === mine.id ? other.id : mine.id);
  const mouse = () => (round % 2 === 0 ? blue.id : red.id);
  const elapsed = () => g.time - t0;
  const show = (n: number) => (cat ? (n / 10).toFixed(1) : String(n));
  const remember = (score: number, text: string) => { if (!best || score > best.score) best = { score, text }; };
  const speedOf = (s: JetState) => SPECS[s.loadout.jet].cruise;

  /** Why a jet may not stay where it is, and for how long it can. */
  function astray(s: JetState): { why: string; for: number } | null {
    if (cat && s.id === mouse() && (g.world.map === 'canyon' ? s.pos.y > RIM : s.pos.y - g.world.height(s.pos.x, s.pos.z) > LOW)) return { why: 'STAY LOW', for: LOW_FOR };
    if (s.pos.y > CEILING) return { why: 'TOO HIGH, GO DOWN', for: LEAVE };
    return Math.hypot(s.pos.x, s.pos.z) > (cat && g.world.map === 'canyon' ? 12000 : EDGE) ? { why: 'TURN BACK', for: LEAVE } : null;
  }
  function lose(s: JetState, weapon: string) {
    s.hull = 0; s.alive = false;
    g.bus.emit({ t: 'down', target: s.id, by: s.id, weapon, dist: 0, pos: s.pos.toArray(), streak: 0 });
  }

  /* ------------------------------------------------------- weapons */
  const rung = (id: string) => LADDER[Math.min(points[id], LADDER.length - 1)];
  /** Weapon ladder: hang the weapon this player has reached. The same on both machines, as the score is. */
  function climb() {
    for (const p of setup.players) {
      const s = jet(p.id), w = rung(p.id);
      if (!s || !w || s.loadout.stations.every((x) => x === w)) continue;
      s.loadout.stations = [w, w, w, w];
      s.ammo = s.loadout.stations.map((x) => roundsFor(x, SPECS[s.loadout.jet].rounds)) as JetState['ammo'];
      s.station = 0; s.lock = { targetId: null, progress: 0 };
    }
  }
  /** Take away what a rule does not allow. Every tick, because stations reload. */
  function disarm() {
    const { noGun } = combatRules(g), none = (s: JetState) => { for (let k = 0; k < 4; k++) s.ammo[k] = 0; };
    for (const p of setup.players) {
      const s = jet(p.id);
      if (!s) continue;
      // On the ladder the gun is the last step, or nobody would need the others.
      if (kind === 'joust' || (cat && p.id === mouse()) || (kind === 'ladder' && rung(p.id))) noGun.add(p.id); else noGun.delete(p.id);
      if (!s.local) continue;
      // Same jet on both sides, so the hunter needs something to catch up with.
      if (cat && p.id !== mouse()) s.boost = 100;
      // With flares a match took a quarter of an hour: every step has to land a missile.
      if (kind === 'ladder') s.flares = 0;
      if (kind === 'ladder' && !rung(p.id)) none(s);
      else if (cat && p.id === mouse()) none(s);
      else if (kind === 'guns') { none(s); s.flares = 0; }
      else if (kind === 'joust') { none(s); s.flares = 0; s.station = 0; if (!spent.has(p.id) && live) s.ammo[0] = 1; }
    }
  }

  /* -------------------------------------------------------- rounds */
  function setPlaces() {
    const [a, b] = cat ? tailChase(g.world) : headOn(g.world, rule.gap), swap = rounds && round % 2 === 1;
    places[blue.id] = swap ? b : a; places[red.id] = swap ? a : b;
  }
  /** `move` is false for the first round, and for someone who comes back in the middle of one. */
  function begin(n: number, at: number, move: boolean) {
    round = n; t0 = at; live = true; next = n + 1; pause = 0;
    spent.clear(); told.clear(); fallen.clear(); judge = 0; apart = false; crossed = -1; run = null;
    if (cat && n % 2 === 0) for (const id of Object.keys(points)) points[id] = 0;
    setPlaces();
    const prey = cat && elapsed() < 1 ? jet(mouse()) : undefined;
    if (prey) prey.safe = HEAD;
    if (!move) return;
    out.clear(); near.clear();
    for (const p of setup.players) { const s = jet(p.id), to = places[p.id]; if (s?.local) g.respawn(p.id, to.pos, to.quat, speedOf(s)); }
  }
  /**
   * The round's clock stops while either player's line is down: nobody can hurt the jet of someone who is gone.
   * The game takes a few seconds to notice a dead line. Its last move is when it really went, so those seconds are given back.
   * True while the round must wait.
   */
  function hold(dt: number): boolean {
    const down = !link.together(g), late = down && !gap ? Math.min(still, SILENT) : 0;
    if (down) {
      if (live) t0 += Math.min(dt + late, elapsed());
      if (crossed >= 0) crossed += dt;
      still = 0;
    } else {
      const s = jet(other.id);
      // A jet with no news flies on along its last course, to the bit. A real one never does for long.
      still = s && !s.local && s.alive && s.vel.equals(heard) ? still + dt : 0;
      if (s) heard.copy(s.vel);
      // Back again: the host's clock is the one that counts.
      if (gap && g.isHost && g.online) { if (live) g.bus.emit({ t: 'stage', name: `round ${round}`, at: t0 }); else tellScore(); }
    }
    return (gap = down);
  }
  const stopRound = () => { if (live) { live = false; pause = BREAK; } };
  const tellScore = () => g.bus.emit({ t: 'score', blue: points[blue.id], red: points[red.id] });
  /** Host only: the run is over. */
  function endRun() {
    points[mouse()] = clamp(Math.floor(elapsed() * 10), 0, RUN * 10);
    stopRound(); tellScore(); check();
  }
  /** On both machines, so that either can finish it: one down gives the other the round, both down at once gives it to nobody. */
  function settle(dt: number) {
    if (!judge || (judge -= dt) > 0) return;
    judge = 0; stopRound();
    const [first, second] = [...fallen];
    if (second && ties < TIES) { ties++; return; }
    ties = 0;
    if (!g.isHost) return;
    // Down on the very same tick: take turns, so nobody's jet is always the unlucky one.
    points[foe(second && second[1] === first[1] ? (round % 2 ? red.id : blue.id) : first[0])]++;
    tellScore();
    check();
  }
  /** Host only, every tick: what ends a round besides someone going down. */
  function referee() {
    if (!live) { pause -= 1 / 60; if (pause <= 0) g.bus.emit({ t: 'stage', name: `round ${next}`, at: g.time }); return; }
    if (judge) return;
    const t = elapsed();
    // Never let the clock decide while the line may be dead.
    if (cat && (still < 0.5 || still > SILENT) && (t >= RUN || (round % 2 === 1 && Math.floor(t * 10) > points[foe(mouse())]))) endRun();
    if (kind === 'joust') {
      const flying = [...g.shots.values()].some((s) => s.weapon !== 'gun'), since = crossed < 0 ? 0 : g.time - crossed;
      // Nobody hit: same again from the other ends.
      if (since > (flying ? TURN + 4 : TURN) || t > PASS) { live = false; pause = 0; }
    }
  }
  function watchPass() {
    const a = jet(blue.id), b = jet(red.id);
    if (!a || !b || crossed >= 0) return;
    const d = a.pos.distanceTo(b.pos);
    if (d > 2500) apart = true;
    else if (apart && d < 1500 && (a.pos.x - b.pos.x) * (a.vel.x - b.vel.x) + (a.pos.y - b.pos.y) * (a.vel.y - b.vel.y) + (a.pos.z - b.pos.z) * (a.vel.z - b.vel.z) > 0) crossed = g.time;
  }

  /* --------------------------------------------------------- score */
  /** Someone went down. True the first time for each life. */
  function fell(id: string): boolean {
    if (out.has(id) || !(id in points)) return false;
    out.set(id, oneLife || (cat && id === mouse()) ? Infinity : rule.respawn!); deaths[id]++;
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
    if (e.t === 'spawn') { out.delete(e.id); const s = jet(e.id); if (s) s.safe = cat && e.id === mouse() ? HEAD : rule.protect; return; }
    if (e.t === 'score') {
      // The host has the last word. Its own copy is already right.
      if (remote) {
        // After a dropped line the last score comes again. That is no news, and ends no run.
        const fresh = points[blue.id] !== e.blue || points[red.id] !== e.red;
        points[blue.id] = e.blue; points[red.id] = e.red;
        if (cat && fresh) stopRound();
        check();
      }
      if (kind === 'ladder') climb();
      return;
    }
    if (e.t === 'stage') {
      const n = /^round (\d+)$/.exec(e.name);
      if (!n || !rounds || over) return;
      const k = Number(n[1]), at = e.at ?? g.time;
      // The round we are in, told again after a dropped line: only its clock may have moved.
      if (began >= 0 && next === k + 1) t0 = at; else begin(k, at, began >= 0 && k !== round);
      return;
    }
    if (e.t === 'down') { wentDown(e, remote); return; }
    if (over) return;
    if (e.t === 'fire') { if (e.weapon !== 'gun') spent.add(e.by); else if (tally[e.by]) tally[e.by].shots++; }
    else if (e.t === 'hit') {
      if (e.by === e.target) return;
      if (e.weapon === 'gun' && tally[e.by]) tally[e.by].hits++;
      // One clean hit wins a joust, and a step of the ladder. The damage itself is taken off right after this.
      const s = jet(e.target);
      if ((kind === 'joust' || (kind === 'ladder' && e.weapon !== 'gun' && e.weapon !== 'crash')) && live && s?.local && s.alive && s.safe <= 0) s.hull = Math.min(s.hull, 0.01);
    }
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
    const counts = !over && (!rounds || live);
    if (cat) { if (e.target === mouse()) { if (g.isHost && counts) endRun(); else stopRound(); } return; }
    if (oneLife) { if (counts) { fallen.set(e.target, g.time); judge ||= JUDGE; } return; }
    // Fly into a hill and the point goes to the other side all the same.
    if (!g.isHost || !counts) return;
    points[foe(e.target)]++;
    tellScore();
    check();
  }
  /** Cat and mouse is settled after both have run, or after a few pairs of runs that nobody won. */
  const settled = () => (cat ? !live && round % 2 === 1 && (points[blue.id] !== points[red.id] || round >= PAIRS * 2 - 1) : Object.values(points).some((n) => n >= rule.goal));
  function check() {
    if (over || ended || !settled()) return;
    over = OUTRO;
    const a = tally[mine.id];
    g.bus.emit({ t: 'end', result: won() ? 'win' : 'lose', stats: { kills: points[mine.id], deaths: points[other.id], longest: a.longest, cobras: a.cobras } });
  }
  const won = () => points[mine.id] > points[other.id], drawn = () => points[mine.id] === points[other.id];
  function finish() {
    ended = true;
    const a = tally[mine.id], b = tally[other.id];
    const row = (label: string, f: (t: Tally) => string) => ({ label, values: [f(a), f(b)] });
    const p: DuelResults = {
      mode: 'duel', won: won(), title: drawn() ? 'A draw' : won() ? 'You win' : 'You lose', sub: `${show(points[mine.id])} : ${show(points[other.id])}`,
      heads: [names[mine.id], names[other.id]],
      rows: [
        { label: cat ? 'Time on the run' : oneLife ? 'Rounds' : 'Kills', values: [mine.id, other.id].map((id) => show(points[id]) + (cat ? ' s' : '')) },
        row('Longest shot', (t) => (t.longest ? metres(t.longest) : 'None')),
        kind === 'joust' ? { label: 'Passes', values: [String(round + 1), String(round + 1)] } : row('Gun hits', (t) => `${t.shots ? Math.min(100, Math.round((t.hits / t.shots) * 100)) : 0}%`),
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

  /* ---------------------------------------------------------- bots */
  /** What a rule wants from a bot, beyond fighting whoever it sees. */
  function tellBots() {
    for (const s of g.jets.values()) {
      if (!s.bot || !s.local || !s.alive) continue;
      let want = 'free';
      if (kind === 'ring' && live) {
        // Turn for the middle early enough to be inside when it closes.
        const d = Math.hypot(s.pos.x, s.pos.z), edge = ringAt(elapsed() + 7);
        if (d > edge * (told.get(s.id) === 'in' ? 0.5 : 0.8)) want = 'in';
      } else if (cat && s.id === mouse()) {
        // It runs, and breaks off only to dodge.
        want = [...g.shots.values()].some((x) => x.target === s.id && x.pos.distanceTo(s.pos) < 750) ? 'free' : 'run';
      }
      else if (cat && g.world.map === 'canyon') {
        // The hunter follows the river until it is close, or it loses the mouse behind the first bend.
        const prey = jet(mouse()), d = prey?.alive ? s.pos.distanceTo(prey.pos) : 0;
        want = d > (told.get(s.id) === 'follow' ? 450 : 900) ? 'follow' : 'free';
      }
      if (told.get(s.id) === want) continue;
      told.set(s.id, want);
      if (want === 'run' || want === 'follow') {
        run ??= escape(g.world);
        let k = 0;
        if (!run.loop) run.points.forEach((p, i) => { if (p.pos.distanceTo(s.pos) < run!.points[k].pos.distanceTo(s.pos)) k = i; });
        giveOrder(s, { do: 'route', points: run.points.slice(k && k + 1), loop: run.loop });
      }
      else if (want === 'in') {
        const spot = (k: number) => { const x = s.pos.x * k, z = s.pos.z * k; return { pos: new Vector3(x, Math.max(g.world.height(x, z) + 160, Math.min(s.pos.y, 900)), z), radius: 80 }; };
        giveOrder(s, { do: 'route', points: [spot(0.5), spot(0), spot(-0.5)] });
      } else giveOrder(s, { do: 'free' });
    }
  }

  return {
    scenery: wall?.root,
    start(game) {
      g = game;
      shareDuel(g, () => ({ rule: kind, round, live, time: live ? elapsed() : 0, mouse: cat ? mouse() : null, ring: kind === 'ring' ? ringAt(live ? elapsed() : 0) : null, spent, passed: crossed >= 0 }));
      setPlaces();
      // Own copy of what hangs on the jet: the ladder changes it in flight.
      for (const p of setup.players) g.addJet({ id: p.id, team: p.team, loadout: { ...p.loadout, stations: kind === 'joust' ? ['heat', 'heat', 'heat', 'heat'] : [...p.loadout.stations] }, bot: p.bot });
      if (kind === 'ladder') climb();
      for (const p of setup.players) { const at = places[p.id]; g.respawn(p.id, at.pos, at.quat, speedOf(jet(p.id)!)); }
      // After the opening spawns, so nobody starts protected.
      off = g.bus.on(onEvent);
    },
    tick(dt) {
      if (ended) return;
      if (over) { over -= dt; if (over <= 0) { over = 0; finish(); } return; }
      if (began < 0) {
        if (link.together(g)) { began = g.time; if (!rounds) { live = true; t0 = began; } }
        else {
          // Nobody gets a head start on a slower computer.
          for (const p of setup.players) { const s = jet(p.id); if (s?.local && s.alive) { s.pos.copy(places[p.id].pos); s.quat.copy(places[p.id].quat); } }
          return;
        }
      }
      settle(dt);
      if (over) return;
      if (rounds && !hold(dt)) { if (g.isHost) referee(); else if (!live) pause = Math.max(0, pause - dt); }
      if (over) return;
      closeCalls();
      if (kind === 'joust' && live) watchPass();
      disarm();
      tellBots();
      for (const p of setup.players) {
        const s = jet(p.id);
        if (!s) continue;
        const bad = s.alive && (!rounds || live) ? astray(s) : null;
        away[p.id] = bad ? (away[p.id] ?? 0) + dt : 0;
        if (s.local && bad && away[p.id] > bad.for) { away[p.id] = 0; lose(s, 'left'); }
        if (kind === 'ring' && live && s.local && s.alive && Math.hypot(s.pos.x, s.pos.z) > ringAt(elapsed())) {
          s.hull -= RING_HURT * dt;
          if (s.hull <= 0) lose(s, 'ring');
        }
        // Never leave anyone stuck, even if the news of their end went missing.
        if (s.local && !s.alive && !out.has(p.id)) fell(p.id);
        const left = out.get(p.id);
        if (left === undefined || left === Infinity) continue;
        out.set(p.id, Math.max(0, left - dt));
        if (left - dt <= 0 && s.local) {
          const them = jet(foe(p.id)) ?? null;
          const at = cat && them ? behind(g.world, them) : fairSpawn(g.world, them, setup.seed * 100 + deaths[p.id] * 2 + (p === blue ? 0 : 1));
          g.respawn(p.id, at.pos, at.quat, speedOf(s));
        }
      }
    },
    frame() {
      if (!wall) return;
      const t = live ? elapsed() : 0;
      wall.set(ringAt(t), Math.hypot(g.me.viewPos.x, g.me.viewPos.z) > ringAt(t));
    },
    stop() { off(); wall?.dispose(); },
    hud(): HudModel {
      const me = g.me, him = jet(other.id), markers: HudMarker[] = [], t = live ? elapsed() : 0;
      if (him?.alive && me.alive) {
        const lock = kind !== 'guns' && !(cat && mouse() === mine.id) && me.lock.targetId === him.id ? me.lock.progress : 0, far = `${(me.pos.distanceTo(him.pos) / 1000).toFixed(1)} KM`;
        markers.push({
          id: him.id, pos: him.viewPos, colour: him.safe > 0 ? CREAM : RED, size: lock >= 1 ? 92 : Math.round(lerp(46, 92, clamp(lock, 0, 1))),
          label: him.safe > 0 ? `PROTECTED  ${far}` : lock >= 1 ? `LOCK  ${far}` : far,
        });
      }
      const point = Math.max(points[mine.id], points[other.id]) === rule.goal - 1, back = out.get(mine.id), bad = me.alive ? astray(me) : null;
      const running = cat && live ? mouse() : '', now = (id: string) => (id === running ? clamp(Math.floor(t * 10), 0, RUN * 10) : points[id]);
      const m: HudModel = { title: `${show(now(mine.id))} : ${show(now(other.id))}`, sub: point ? (oneLife ? 'MATCH POINT' : kind === 'ladder' ? 'LAST WEAPON' : 'MATCH POINT') : `FIRST TO ${rule.goal}`, markers };
      const start = began >= 0 && g.time - t0 < 2 && live, prey = cat && mouse() === mine.id;
      if (cat) m.sub = `${prey ? 'YOU RUN' : 'YOU HUNT'}${round % 2 ? `   ${show(points[foe(mouse())])} TO BEAT` : ''}`;
      if (kind === 'ladder') { const w = rung(mine.id); m.topLeft = [w ? WEAPONS[w].name.toUpperCase() : 'GUN ONLY', `WEAPON ${Math.min(points[mine.id], LADDER.length - 1) + 1} OF ${LADDER.length}`]; }
      if (kind === 'guns') m.topLeft = ['GUN ONLY'];
      if (kind === 'joust') m.topLeft = [`PASS ${round + 1}`, spent.has(mine.id) ? 'SHOT USED' : 'ONE SHOT'];
      if (kind === 'ring') {
        const r = ringAt(t), outside = me.alive && live && Math.hypot(me.pos.x, me.pos.z) > r;
        m.topLeft = [`RING ${(r / 1000).toFixed(1)} KM`, ringMoves(t) ? 'CLOSING' : ''];
        if (outside) { m.alert = 'GET BACK IN THE RING'; markers.push({ id: 'ring', pos: new Vector3(0, me.pos.y, 0), label: 'MIDDLE', colour: AMBER }); }
      }
      if (over || ended) { m.sub = drawn() ? 'A DRAW' : won() ? 'YOU WIN' : 'YOU LOSE'; m.subColour = won() ? MINT : RED; m.alert = undefined; }
      else if (rounds && began >= 0 && !live) m.alert = pause > 0 ? `${cat ? (round % 2 ? 'RUN AGAIN' : 'SWAP') : ties ? 'BOTH DOWN, AGAIN' : 'NEXT ROUND'} IN ${Math.max(1, Math.ceil(pause))}` : undefined;
      else if (back !== undefined) m.alert = back === Infinity ? undefined : `BACK IN ${Math.max(1, Math.ceil(back))}`;
      else if (me.threat) m.alert = 'MISSILE';
      else if (bad) m.alert = `${bad.why}  ${Math.max(0, Math.ceil(bad.for - (away[mine.id] ?? 0)))}`;
      else if (start) m.alert = !cat ? 'FIGHT' : prey ? 'RUN' : 'HUNT';
      else if (kind === 'joust' && crossed >= 0) m.alert = 'TURN ROUND';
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
