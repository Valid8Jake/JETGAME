/** Finch, the wingman you get when flying alone. He writes stick input like any pilot and never touches his jet directly. */
import { Vector3 } from 'three';
import { createPilot, giveOrder } from '@/ai';
import type { Game, Input, JetState, Pilot } from '@/contracts';
import { clamp, forwardOf, upOf } from '@/core/math';
import { SPECS } from '@/flight/specs';
import { bombAim } from '@/combat';
import { alongRiver, glideY, onStrip, PATTERN, patternStep, RIVER_LENGTH, riverAt, stripAt } from './route';
import { BOWL, CROSSINGS, DAM, RIVER_PATH } from './site';
import type { StageName } from './story';

export interface Orders {
  stage: StageName; lead: JetState;
  /** Surface of the ice wave below him, or -Infinity. */
  water: number;
  /** Go in and bomb this part of the wall. */
  attack: { id: string; pos: Vector3 } | null;
}
const f = new Vector3(), u = new Vector3(), d = new Vector3(), aim = new Vector3(), open = new Vector3(), p = new Vector3();
/** Radius of his circles inside the bowl. */
const RING = 185;
/** How far up the river the bridges and the arch stand. Finch tucks in for these. */
const GATES = CROSSINGS.map((c) => alongRiver(RIVER_PATH[c.at]).s);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function nearest(g: Game, me: JetState, team: JetState['team']): JetState | null {
  let best: JetState | null = null;
  for (const j of g.jets.values()) if (j.team === team && j.alive && !j.onDeck && (!best || j.pos.distanceToSquared(me.pos) < best.pos.distanceToSquared(me.pos))) best = j;
  return best;
}
/** Turn toward a point, lifting over anything solid on the way. */
export function steer(g: Game, me: JetState, to: Vector3, out: Input, clear = 26, open?: Vector3) {
  forwardOf(me.quat, f); upOf(me.quat, u); d.copy(to).sub(me.pos);
  const flat = Math.max(1, Math.hypot(d.x, d.z)), err = wrap(Math.atan2(-d.x, -d.z) - Math.atan2(-f.x, -f.z));
  let turn = -err * 2.6;
  if (open && Math.abs(err) > 1.1) {
    // A big turn between walls: swing round through the open side, not into the rock.
    const side = f.x * (open.z - me.pos.z) - f.z * (open.x - me.pos.x);
    if (Math.abs(side) > 25) turn = Math.sign(side);
  }
  let climb = Math.atan2(d.y, Math.max(flat, 120));
  for (const far of [70, 150, 260, 400]) {
    const k = Math.min(1, far / flat);
    // Look along the way he is going as well as the way he wants to go.
    for (const h of [g.world.height(me.pos.x + d.x * k, me.pos.z + d.z * k), far < 200 ? g.world.height(me.pos.x + f.x * far, me.pos.z + f.z * far) : -1e9]) climb = Math.max(climb, Math.min(1.1, Math.atan2(h + clear - me.pos.y, far)));
  }
  const pitch = climb - Math.asin(clamp(f.y, -1, 1));
  // Near straight up or down, heading means nothing: bring the nose back to the horizon first, the short way when upside down.
  const steep = clamp((0.95 - Math.abs(f.y)) * 5, 0, 1);
  out.aimX = clamp(turn, -1, 1) * steep;
  out.aimY = clamp(pitch * 3 * (u.y < 0 ? Math.min(-0.3, u.y) : Math.max(0.3, u.y)), -1, 1);
  out.roll = 0;
}
export function hold(me: JetState, want: number, out: Input) {
  const r = want / SPECS[me.loadout.jet].cruise;
  out.boost = r > 1.05 && me.boost > 15;
  out.throttle = me.speed > want * 1.12 ? -1 : r >= 0.6 ? clamp((r - 0.6) / 0.4, 0.01, 1) : r >= 0.55 ? 0 : -clamp((0.55 - r) / 0.2, 0, 1);
}
/** Fly the pattern round the ship and down to the wires. Returns the step it is on. */
export function flyHome(g: Game, me: JetState, step: number, out: Input): number {
  const at = patternStep(me.pos, forwardOf(me.quat, f), step);
  if (at === PATTERN.length) {
    const on = onStrip(me.pos).on + 240;
    steer(g, me, stripAt(on, 0, glideY(on) - (on > 0 ? 14 : 0)), out, -1e3);
    hold(me, 105, out);
  } else { steer(g, me, PATTERN[at], out); hold(me, at >= 2 ? 150 : 235, out); }
  return at;
}

export function createWingman(skill: Game['settings']['difficulty']) {
  const fighter: Pilot = createPilot(skill);
  let step = 0, turn = 0, wait = 0, run = false, prey = '';
  return {
    think(g: Game, me: JetState, o: Orders, dt: number) {
      const out = me.input, lead = o.lead;
      out.fire = out.swap = out.flare = out.gun = out.use = out.fireHeld = out.level = false; out.pick = 0;
      wait = Math.max(0, wait - dt);
      if (me.threat && me.flares > 0 && wait === 0) { out.flare = true; wait = 3; }
      const at = alongRiver(me.pos), leads = alongRiver(lead.pos), cruise = SPECS[me.loadout.jet].cruise;
      // Still between the walls when the snow closes in: get out first.
      const stage = o.stage === 'weather' && at.s > 60 && at.off < 700 ? 'break' : o.stage;
      // Behind the wall: over the top of it first, whatever comes next.
      if ((stage === 'dam' || stage === 'break') && me.pos.z < DAM.z + 45) {
        out.use = turn > 3; turn = Math.max(0, turn - dt);
        const past = run && !!o.attack;
        if (!past) { steer(g, me, aim.set(DAM.x, DAM.top + 110, BOWL.z), out, 60); hold(me, 150, out); return; }
      }
      switch (stage) {
        case 'launch': case 'coast': case 'river': {
          // On your wing: to the right and level.
          const over = me.pos.z > 2600, gap = over ? me.pos.z - lead.pos.z : leads.s - at.s;
          if (over) aim.set(clamp(lead.pos.x + 45, -400, 400), 60, me.pos.z - 400);
          else riverAt(at.s + 230, aim, lead === me ? 0 : GATES.some((s) => s > at.s - 60 && s < at.s + 620) ? 12 : 42).setY(aim.y + 5);
          steer(g, me, aim, out);
          hold(me, lead === me ? cruise : lead.alive ? clamp(lead.speed + (gap - 15) * 0.5, cruise * 0.5, cruise * 1.45) : cruise * 0.9, out);
          break;
        }
        case 'dam': {
          if (at.s < RIVER_LENGTH - 900) { steer(g, me, riverAt(at.s + 230, aim, 22), out); hold(me, cruise, out); break; }
          turn = Math.max(0, turn - dt);
          // Keep the laser on while a bomb is still falling.
          out.use = turn > 3;
          const st = me.loadout.stations.findIndex((w, i) => (w === 'laser' || w === 'bunker') && me.ammo[i] > 0);
          if (o.attack && turn === 0 && st >= 0) {
            if (!run) {
              // Out to the river end of the bowl first, for a straight run at the wall.
              const high = o.attack.pos.y > DAM.base + 90;
              riverAt(RIVER_LENGTH - (high ? 800 : 330), aim).setY(DAM.base + (high ? 215 : 85));
              if (Math.hypot(aim.x - me.pos.x, aim.z - me.pos.z) < 170) run = true;
              steer(g, me, aim, out, 30, open.set(BOWL.x, 0, BOWL.z)); hold(me, 140, out);
              break;
            }
            const w = o.attack, flat = Math.hypot(w.pos.x - me.pos.x, w.pos.z - me.pos.z);
            if (w.pos.y > DAM.base + 90) {
              // The gates: up over the crest, and let go on the way in. The bomb falls short of the wall's own height.
              const h = Math.max(1, me.pos.y - w.pos.y), reach = Math.hypot(me.vel.x, me.vel.z) * ((me.vel.y + Math.sqrt(Math.max(0, me.vel.y ** 2 + 40 * h))) / 20);
              steer(g, me, aim.set(w.pos.x, w.pos.y + 95, w.pos.z - 60), out, 60); hold(me, 140, out);
              if (me.station !== st) out.pick = (st + 1) as 1 | 2 | 3 | 4;
              out.use = !me.lock.targetId || me.lock.targetId === w.id;
              if (me.station === st && me.lock.targetId === w.id && h > 30 && Math.abs(reach - flat) < 25) { out.fire = true; turn = 8; run = false; }
              else if (flat < 30) { turn = 5; run = false; }
              break;
            }
            // Nose on the foot of the wall, laser on, let go when the bomb would land near enough for the laser to bring it in.
            steer(g, me, aim.set(w.pos.x, DAM.base + 34, w.pos.z), out, flat < 330 ? 60 : 42, open.set(BOWL.x, 0, BOWL.z)); hold(me, 140, out);
            if (me.station !== st) out.pick = (st + 1) as 1 | 2 | 3 | 4;
            // Caught something else in the beam: let go for a moment and point again.
            out.use = !me.lock.targetId || me.lock.targetId === w.id;
            const drop = me.station === st && me.lock.targetId === w.id ? bombAim(g, me) : null;
            if (drop && Math.hypot(drop.x - w.pos.x, drop.z - w.pos.z) < 60) { out.fire = true; turn = 8; run = false; }
            else if (flat < 170) { turn = 5; run = false; }
            break;
          }
          // Wide circles inside the bowl.
          const cx = BOWL.x, cz = BOWL.z, a = Math.atan2(me.pos.x - cx, me.pos.z - cz) + 0.9;
          steer(g, me, aim.set(cx + Math.sin(a) * RING, DAM.base + 72, cz + Math.cos(a) * RING), out, 26, open.set(cx, 0, cz)); hold(me, 145, out);
          break;
        }
        case 'break': {
          const y = (at.s > 100 ? riverAt(at.s - 260, p).y : 60) + 6;
          if (at.s > 60) riverAt(at.s - 260, aim, 18); else aim.set(me.pos.x * 0.8, 80, me.pos.z + 500);
          aim.y = Math.max(y, o.water + 26);
          forwardOf(me.quat, f);
          const away = at.s > 60 && f.x * (aim.x - me.pos.x) + f.z * (aim.z - me.pos.z) < 0;
          steer(g, me, aim, out, 26, riverAt(at.s, open)); hold(me, away ? 135 : cruise * (o.water > me.pos.y - 40 ? 1.4 : 1.12), out);
          break;
        }
        case 'weather': {
          const foe = nearest(g, me, 'red');
          // Finch covers you, and hunts on his own while you are down.
          const job = lead !== me && lead.alive ? 'wing' : foe?.id ?? '';
          if (job === 'wing') { if (prey !== job) giveOrder(me, { do: 'wing', leader: lead.id }); prey = job; }
          else if (foe && foe.id !== prey) giveOrder(me, { do: 'attack', target: (prey = foe.id) });
          else if (!foe && prey) { prey = ''; giveOrder(me, { do: 'patrol', at: { x: 0, y: 400, z: 5600 }, radius: 900 }); }
          fighter.think(g, me, dt, out);
          break;
        }
        case 'home': step = flyHome(g, me, step, out); break;
      }
    },
  };
}
