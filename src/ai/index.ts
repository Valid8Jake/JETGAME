/** Bot pilots. They make the same Input a player makes, and see only what a player could see. How to use them: src/ai/README.md. */
import type { Game, Input, JetState, Pilot, Settings } from '@/contracts';
import { forwardOf, Vector3 } from '@/core/math';
import { SPECS } from '@/flight';
import { createFighter, type Fighter } from './fight';
import { orderOf, type Order } from './orders';
import { buildLine, createFollower, type Follower, type RouteOptions, type RoutePoint } from './route';
import { createEyes, type Eyes } from './senses';
import { SKILLS, type Skill } from './skill';
import { avoid, holdSpeed, newDodge, steer, swing } from './steer';
import { createWing } from './wing';
export { giveOrder, type Order } from './orders';
export { buildLine, createFollower, type Pace, type RouteOptions, type RoutePoint } from './route';
export { createSim, flyCourse, plainLoadout, type CourseOptions, type CourseRun } from './sim';

/** Hands off: straight and level, over whatever comes. */
function createCruise() {
  const dodge = newDodge(), d = new Vector3();
  return (g: Game, me: JetState, out: Input) => {
    forwardOf(me.quat, d); d.y = 0;
    if (d.lengthSq() < 1e-4) d.set(me.vel.x, 0, me.vel.z || -1);
    d.normalize();
    if (avoid(g, me, dodge, (_p, o) => o.copy(d), 2.5)) swing(d, dodge.h, dodge.v);
    steer(me, d, out); holdSpeed(g, me, SPECS[me.loadout.jet].cruise * 0.9, out, false);
  };
}

/** `cruiseOnly` is the hands-off autopilot. */
export function createPilot(skill: Settings['difficulty'], cruiseOnly = false): Pilot {
  const cruise = createCruise();
  let brain: ReturnType<typeof createBrain> | null = null;
  return {
    think(g, me, dt, out) {
      out.fire = out.gun = out.flare = out.swap = out.level = out.use = out.fireHeld = out.boost = out.stick = false; out.pick = 0;
      if (me.onDeck) { out.aimX = out.aimY = out.roll = 0; out.throttle = 0; return; }
      if (cruiseOnly) return cruise(g, me, out);
      (brain ??= createBrain(me, skill, cruise)).think(g, me, dt, out);
    },
  };
}

function createBrain(jet: JetState, skill: Skill, cruise: ReturnType<typeof createCruise>) {
  const s = SKILLS[skill], eyes: Eyes = createEyes(jet.id, s), fly: Fighter = createFighter(jet.id, s);
  const home = new Vector3(), last = new Vector3(1e9, 0, 0);
  let follow: Follower | null = null, made: unknown = null, wing: ReturnType<typeof createWing> | null = null, wingOf: Order | null = null;
  const route = (g: Game, me: JetState, out: Input, key: unknown, pts: RoutePoint[], o: RouteOptions, top?: number) => {
    if (made !== key) { made = key; follow = createFollower(buildLine(g.world, pts, o), { nerve: s.nerve, look: 0.32, save: 60, top }); }
    follow!.think(g, me, out);
  };
  const free = (g: Game, me: JetState, out: Input) => {
    if (fly.evade(g, me, out)) return;
    const level = g.world.route, ahead = level.length > 1 && !follow?.done;
    const foe = fly.choose(g, me, eyes, me.pos, ahead ? 3000 : 1e6);
    if (foe && (!ahead || foe.seen)) return fly.chase(g, me, foe, out);
    if (ahead) return route(g, me, out, g.world, level.map((pos) => ({ pos, radius: 30 })), {});
    fly.circle(g, me, home, 1400, home.y, out);
  };
  return {
    think(g: Game, me: JetState, dt: number, out: Input) {
      if (!me.alive) { eyes.clear(); return; }
      // Just put in the air: this is the place to hang around.
      if (last.distanceTo(me.pos) > 200) { home.copy(me.pos).multiplyScalar(0.5); home.y = Math.max(me.pos.y, 220); eyes.clear(); }
      last.copy(me.pos);
      eyes.update(g, me, dt);
      const o = orderOf(me);
      switch (o.do) {
        case 'cruise': return cruise(g, me, out);
        case 'route': if (o.points.length > 1) return route(g, me, out, o, o.points, o, o.top); break;
        case 'patrol': {
          if (fly.evade(g, me, out)) return;
          const foe = fly.choose(g, me, eyes, me.pos, 4000);
          if (foe?.seen || (foe && foe.lost < 5)) return fly.chase(g, me, foe, out);
          return fly.circle(g, me, o.at, o.radius ?? 1200, Math.max(o.at.y, 150), out);
        }
        case 'attack': {
          if (fly.evade(g, me, out)) return;
          const foe = eyes.get(o.target), t = g.targets.get(o.target);
          if (foe) return fly.chase(g, me, foe, out);
          if (t && t.hull > 0 && t.team !== me.team) return fly.strike(g, me, t, out);
          break;
        }
        case 'mark': {
          if (fly.evade(g, me, out)) return;
          const t = g.targets.get(o.target);
          if (t && t.hull > 0) return fly.mark(g, me, t, out);
          break;
        }
        case 'wing': {
          const lead = g.jets.get(o.leader);
          if (!lead?.alive || lead === me) break;
          if (fly.evade(g, me, out)) return;
          if (!o.quiet) {
            const foe = fly.choose(g, me, eyes, lead.pos, 2600, lead);
            if (foe && foe.lost < 3 && me.pos.distanceTo(lead.pos) < 4000) return fly.chase(g, me, foe, out);
          }
          if (wingOf !== o) { wingOf = o; wing = createWing(o.side ?? 1); }
          return wing!.think(g, me, lead, fly, out);
        }
      }
      free(g, me, out);
    },
  };
}
