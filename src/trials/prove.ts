/** Proves a level can be beaten: the test pilot flies it under the real rules with a player's controls. Run with prove.mjs. */
import { Vector3 } from 'three';
import { createSim } from '@/ai';
// Only this offline tool looks inside the bots' folder: it has to nudge the racing line between tries.
import { buildLine, createFollower, type Pace, type RoutePoint } from '@/ai/route';
import { plainLoadout } from '@/ai/sim';
import { clamp, lookQuat } from '@/core/math';
import { Rng } from '@/core/noise';
import { SPECS } from '@/flight';
import { courseOf, type Gate } from './course';
import { Recorder } from './ghost';
import { levelOf } from './levels';
import { Run } from './run';

export interface Proof { time: number; gates: number[]; ghost: number[]; runs: number; good: number; why: Record<string, number> }
interface Plan { pace: Pace; /** Sideways and up, metres, for each gate. */ shift: [number, number][]; cut: boolean }
interface Flown { plan: Plan; ok: boolean; time: number; got: number; gates: number[]; ghost: number[]; /** How far from the middle it went through each gate, sideways and up. */ off: [number, number][] }

/** Same level and number of tries, same answer. */
export function prove(n: number, leg = 0, tries = 24, jet: 'f22' = 'f22'): Proof | null {
  const c = courseOf(levelOf(n), leg), sim = createSim(c.spec), g = sim.game, rng = new Rng(n * 31 + leg), why: Record<string, number> = {}, low = c.level.rules.includes('ceiling'), over = c.level.rules.includes('inverted');
  const start = c.line.at(c.start), way = c.line.dir(c.start);
  let runs = 0, good = 0;
  const point = (gate: Gate, [side, up]: [number, number]): RoutePoint => ({
    pos: gate.pos.clone().add(new Vector3(-gate.dir.z * side, up, gate.dir.x * side)), dir: gate.dir, radius: gate.roll === undefined ? gate.radius : 8, roll: gate.roll ?? (over ? Math.PI : undefined),
  });
  const fly = (plan: Plan): Flown => {
    runs++;
    g.world.reset(); g.booms.length = 0; g.jets.clear(); g.time = 0;
    g.rules = { boostRefill: !c.level.rules.includes('gateBoost'), brake: !c.level.rules.includes('noBrake'), groundAssist: false, wind: new Vector3(), holdInverted: over };
    const pts: RoutePoint[] = [{ pos: start, dir: way, radius: 5, roll: over ? Math.PI : undefined }, ...c.gates.map((x, i) => point(plan.cut && x.alt ? x.alt : x, plan.shift[i])), { pos: c.line.at(c.end + 400), dir: c.line.dir(c.end + 400), radius: 30 }];
    const follow = createFollower(buildLine(g.world, pts, { width: 25, floor: low ? 9 : 12, ceiling: low ? 24 : undefined }), plan.pace);
    const me = sim.add({ id: 'bot', team: 'blue', loadout: plainLoadout(jet) }, { think: (gg, s, _dt, out) => follow.think(gg, s, out) });
    g.me = me;
    g.respawn('bot', start, lookQuat(way), SPECS[jet].cruise);
    const run = new Run(c, g.world), tape = new Recorder();
    run.sync(me); tape.add(0, me); run.wind(g.rules.wind);
    let bad = '', time = 0;
    const off: [number, number][] = [];
    while (!run.done && !bad && run.t < 260) {
      sim.tick(() => {
        const at = run.next;
        for (const e of run.tick(me, 1 / 60)) {
          if (e.t === 'gate' || e.t === 'missed') { const x = plan.cut && c.gates[at].alt || c.gates[at]; off[at] = [(me.pos.z - x.pos.z) * x.dir.x - (me.pos.x - x.pos.x) * x.dir.z, me.pos.y - x.pos.y]; }
          if (e.t === 'missed') bad = `gate ${e.n + 1} ${e.why}`; else if (e.t === 'failed') bad = `${e.why} before gate ${run.next + 1}`; else if (e.t === 'launch') bad = 'over the ceiling'; else if (e.t === 'finish') time = e.time;
        }
        run.wind(g.rules.wind); tape.add(run.t, me);
      });
      if (!me.alive && !bad) bad = `crash before gate ${run.next + 1}`;
    }
    const ok = time > 0 && !bad;
    if (ok) good++; else why[bad || 'too slow'] = (why[bad || 'too slow'] ?? 0) + 1;
    return { plan, ok, time: ok ? time : run.t, got: run.next - (bad.startsWith('gate') ? 1 : 0), gates: [...run.times], ghost: tape.data, off };
  };
  const better = (a: Flown, b: Flown) => (a.ok !== b.ok ? a.ok : a.ok ? a.time < b.time : a.got > b.got || (a.got === b.got && a.time < b.time));
  const straight = (nerve: number, cut: boolean): Plan => ({ pace: { nerve, look: 0.32, save: 60 }, shift: c.gates.map(() => [0, 0]), cut });
  let best: Flown | null = null;
  const attempt = (p: Plan) => { const r = fly(p); if (!best || better(r, best)) best = r; };
  for (const cut of c.cut ? [false, true] : [false]) for (const nerve of [0.8, 1, 0.65]) attempt(straight(nerve, cut));
  while (runs < tries) {
    const from: Flown = best!, p: Plan = { pace: { ...from.plan.pace }, cut: from.plan.cut, shift: from.plan.shift.map((s) => [...s] as [number, number]) }, wild = 1 - (0.7 * runs) / tries;
    if (rng.next() < 0.55) {
      p.pace.nerve = clamp(p.pace.nerve + rng.range(-0.12, 0.14) * wild, 0.35, 1.5);
      p.pace.look = clamp(p.pace.look + rng.range(-0.06, 0.06) * wild, 0.16, 0.6);
      p.pace.save = clamp(p.pace.save + rng.range(-25, 25) * wild, 8, 98);
    }
    // Learn from the last run: where it went wide to the left, aim further right, as a person would.
    if (!from.ok || rng.next() < 0.3) {
      const gain = rng.range(0.25, 0.9);
      from.off.forEach(([side, up], i) => { const r = c.gates[i].roll === undefined ? c.gates[i].radius : 9; if (Math.hypot(side, up) > r * 0.45) p.shift[i] = [clamp(p.shift[i][0] - side * gain, -18, 18), clamp(p.shift[i][1] - up * gain, -12, 12)]; });
    }
    // Nudge a few gates: round the trouble if it has not finished yet, anywhere once it has.
    if (rng.next() < 0.6) for (let k = 0; k < 4; k++) {
      const i = from.ok ? rng.int(c.gates.length) : clamp(from.got - 1 + rng.int(3), 0, c.gates.length - 1), room = c.gates[i].roll === undefined ? c.gates[i].radius * 0.45 : 3;
      p.shift[i] = [clamp(p.shift[i][0] + rng.range(-room, room) * wild, -18, 18), clamp(p.shift[i][1] + rng.range(-room, room) * wild * 0.6, -12, 12)];
    }
    attempt(p);
  }
  sim.dispose();
  const b = best as Flown | null;
  if (!b?.ok) { console.log(n, leg, JSON.stringify(why)); return null; }
  return { time: b.time, gates: b.gates, ghost: b.ghost, runs, good, why };
}
