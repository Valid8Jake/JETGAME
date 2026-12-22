/** Flies bots with no picture and no waiting, for medal times and tests. Same flight model, world and 60 Hz as the game. */
import { blankFoot } from '@/input/defaults';
import type { Bus, Game, GameEvent, Input, JetId, JetState, LevelSpec, Loadout, MatchSetup, Pilot, Settings } from '@/contracts';
import { lookQuat, Vector3 } from '@/core/math';
import { newJet, resetJet, SPECS, stepJet } from '@/flight';
import { createWorld } from '@/world';
import { buildLine, createFollower, type Pace, type RouteOptions, type RoutePoint } from './route';

export const TICK = 1 / 60;
const nothing = () => {};
export const plainLoadout = (jet: JetId): Loadout => ({ jet, skin: { pattern: 'plain', main: '#8a93a6', second: '#5d6478', tips: '#d9552b' }, callsign: 'BOT', stations: ['heat', 'radar', 'laser', 'laser'] });

/** A match without a screen. `pilots` fly the jets given to `add`. Call `tick()` 60 times for each second. */
export function createSim(level: LevelSpec, o: { difficulty?: Settings['difficulty'] } = {}) {
  const world = createWorld(level), ears = new Set<(e: GameEvent, remote: boolean) => void>(), pilots = new Map<string, Pilot>();
  const bus: Bus = { emit: (e, remote = false) => { for (const f of [...ears]) f(e, remote); }, on: (f) => { ears.add(f); return () => ears.delete(f); } };
  const game: Game = {
    phase: 'play', settings: { difficulty: o.difficulty ?? 'normal', autoLevel: true, aimHelp: 0 } as Settings,
    sound: { play: nothing, loop: nothing, duck: nothing, unlock: async () => {}, update: nothing },
    shots: new Map(), soldiers: new Map(), world, me: undefined as unknown as JetState, jets: new Map(), targets: new Map(), bus, time: 0, isHost: true,
    setup: { mode: 'free', map: level.map, seed: level.seed, players: [], me: '' } as MatchSetup, online: false,
    fx: { puff: nothing, explosion: nothing, ring: nothing, chunks: nothing, shake: nothing, flash: nothing, update: nothing, dispose: nothing },
    booms: [], timeScale: 1, footInput: blankFoot(), rules: { boostRefill: true, brake: true, groundAssist: true, wind: new Vector3(), holdInverted: false },
    boom(b) {
      const boom = { ...b, seq: game.booms.length + 1 };
      game.booms.push(boom);
      bus.emit({ t: 'boom', boom });
      bus.emit({ t: 'broken', boom, broken: world.apply(boom) });
    },
    addJet(j) { const s = newJet(j.id, j.team, j.loadout, true, !!j.bot); game.jets.set(j.id, s); game.me ??= s; return s; },
    resetWorld() { world.reset(); game.booms.length = 0; },
    model: () => null,
    removeJet(id) { game.jets.delete(id); pilots.delete(id); },
    respawn(id, pos, quat, speed) { const s = game.jets.get(id); if (s) { resetJet(s, pos, quat, speed); bus.emit({ t: 'spawn', id, pos: pos.toArray(), quat: quat.toArray() }); } },
    finish: nothing,
  };
  return {
    game,
    add(j: Parameters<Game['addJet']>[0], pilot: Pilot): JetState { pilots.set(j.id, pilot); return game.addJet({ ...j, bot: true }); },
    /** `after` runs where combat and the mode run in the game: after every jet has moved. */
    tick(after?: () => void) {
      for (const s of game.jets.values()) { s.safe = Math.max(0, s.safe - TICK); pilots.get(s.id)?.think(game, s, TICK, s.input); if (s.alive) stepJet(game, s, s.input, TICK); }
      after?.();
      game.time += TICK;
    },
    dispose() { world.dispose(); },
  };
}

export interface CourseRun {
  /** Passed every gate, alive, every lap. */
  finished: boolean;
  /** Seconds from the start line to the last gate. */
  time: number;
  /** Time at each gate, all laps in a row. */
  splits: number[];
  /** Gates flown past instead of through. */
  missed: number[];
  /** Times it touched anything. */
  touches: number;
  /** x, y, z, qx, qy, qz, qw ten times a second. */
  path: number[];
  pace: Pace;
}
export interface CourseOptions extends RouteOptions {
  jet?: JetId; laps?: number;
  /** Runs to try, each with a different nerve. The best comes back. Default 12. */
  tries?: number;
  /** Give up on a run after this long, seconds. Default 240. */
  limit?: number;
  /** Where the run starts. Default: up to 120 m before the first gate, as far back as there is room. */
  start?: Vector3;
  /** Speed at the start line. Default cruise. */
  speed?: number;
  /** Touching anything ends the run. */
  oneTouch?: boolean;
  /** Set the level's rules here: g.rules, listeners. Ground assist is already off. Called once for each run. */
  setup?(g: Game): void;
  /** After each tick, for wind and the like. Return false to end the run as a failure. */
  each?(g: Game, me: JetState): boolean | void;
  onGate?(n: number, g: Game, me: JetState, middle: boolean): void;
}
/** Fly a course with normal player controls and return the best run. The same call always gives the same answer. */
export function flyCourse(level: LevelSpec, gates: RoutePoint[], o: CourseOptions = {}): CourseRun {
  const jet = o.jet ?? 'f16', laps = o.laps ?? 1, tries = o.tries ?? 12;
  // Start a little before the first gate, lined up with it.
  const sim = createSim(level);
  const d0 = (o.start ? gates[0].pos.clone().sub(o.start) : gates[0].dir ?? gates[1].pos.clone().sub(gates[0].pos)).clone().normalize(), start = o.start?.clone() ?? gates[0].pos.clone();
  if (!o.start) for (const back of [120, 80, 40, 15]) { start.copy(gates[0].pos).addScaledVector(d0, -back); if (!sim.game.world.sweep(gates[0].pos, start, 14)) break; }
  const loop = laps > 1 || !!o.loop, pts = loop ? gates : [{ pos: start, dir: d0, radius: 5 }, ...gates];
  const line = buildLine(sim.game.world, pts, { ...o, loop });
  const fly = (pace: Pace): CourseRun => {
    // Every run starts from an unbroken world.
    sim.game.resetWorld();
    const g = sim.game, follow = createFollower(line, pace), run: CourseRun = { finished: false, time: 0, splits: [], missed: [], touches: 0, path: [], pace };
    g.jets.clear(); g.time = 0; g.rules = { boostRefill: true, brake: true, groundAssist: false, wind: new Vector3(), holdInverted: false };
    const me = sim.add({ id: 'bot', team: 'blue', loadout: plainLoadout(jet) }, { think: (gg, s, _dt, out: Input) => follow.think(gg, s, out) });
    g.me = me;
    g.respawn('bot', start, lookQuat(d0), o.speed ?? SPECS[jet].cruise);
    const off = g.bus.on((e) => { if (e.t === 'hit' && e.target === 'bot') run.touches++; });
    o.setup?.(g);
    const was = new Vector3(), dir = new Vector3(), at = new Vector3();
    let n = 0, fine = true;
    for (let t = 0; fine && t < (o.limit ?? 240) * 60; t++) {
      if (t % 6 === 0) run.path.push(...me.pos.toArray(), ...me.quat.toArray());
      was.copy(me.pos);
      sim.tick();
      if (o.each?.(g, me) === false || !me.alive || (o.oneTouch && run.touches)) fine = false;
      // Through the gate's plane this tick?
      const k = n % gates.length, gate = gates[k], ahead = gates[(k + 1) % gates.length];
      dir.copy(gate.dir ?? at.copy(k === gates.length - 1 && !loop ? gate.pos : ahead.pos).sub(k === gates.length - 1 && !loop ? gates[k - 1].pos : gate.pos)).normalize();
      const a = at.copy(was).sub(gate.pos).dot(dir), b = at.copy(me.pos).sub(gate.pos).dot(dir), r = gate.radius ?? 40;
      if (a < 0 && b >= 0 && at.copy(me.pos).distanceTo(gate.pos) < r + 250) {
        const miss = at.copy(was).lerp(me.pos, a / (a - b)).distanceTo(gate.pos), time = g.time - TICK * (1 - a / (a - b));
        if (miss > r) run.missed.push(n);
        run.splits.push(time); run.time = time;
        if (miss <= r) o.onGate?.(n, g, me, miss < r / 3);
        if (++n === gates.length * laps) { run.finished = fine && !run.missed.length; break; }
      }
    }
    off();
    return run;
  };
  const better = (a: CourseRun, b: CourseRun) => (a.finished !== b.finished ? a.finished : a.finished ? a.time < b.time : a.splits.length - a.missed.length > b.splits.length - b.missed.length);
  let best: CourseRun | null = null, at = { nerve: 0.8, look: 0.32, save: 60 } as Pace;
  const seen = new Set<string>();
  const attempt = (p: Pace) => {
    const key = `${p.nerve.toFixed(3)},${p.look.toFixed(3)},${p.save.toFixed(0)}`;
    if (seen.has(key)) return;
    seen.add(key);
    const r = fly(p);
    if (!best || better(r, best)) { best = r; at = p; }
  };
  attempt(at);
  // Climb from there: braver while it works, more careful when it does not.
  let step = 1;
  while (seen.size < tries && step > 0.05) {
    const from = at, had = best as CourseRun | null;
    const ways = [[0.16, 0, 0], [0, -0.08, 0], [0, 0.08, 0], [0, 0, -30], [0, 0, 30], [-0.16, 0, 0]];
    if (!had?.finished) ways.unshift(ways.pop()!);
    for (const [n, l, s] of ways) {
      if (seen.size >= tries) break;
      attempt({ nerve: Math.max(0.3, from.nerve + n * step), look: Math.max(0.18, from.look + l * step), save: Math.min(98, Math.max(10, from.save + s * step)) });
    }
    if (best === had) step /= 2;
  }
  sim.dispose();
  return best!;
}
