/** Bot pilots. They make the same Input a player makes, and see only what a player could see. How to use them: src/ai/README.md. */
import type { Pilot, Settings } from '@/contracts';
import { forwardOf, Vector3 } from '@/core/math';
import { buildLine, createFollower, type Follower, type RouteOptions, type RoutePoint } from './route';
import { orderOf } from './orders';
import { SKILLS } from './skill';
import { avoid, holdSpeed, newDodge, steer, swing } from './steer';
import { SPECS } from '@/flight';
export { giveOrder, type Order } from './orders';
export type { RouteOptions, RoutePoint } from './route';
export { createSim, flyCourse, type CourseOptions, type CourseRun } from './sim';

/** `cruiseOnly` is the hands-off autopilot. */
export function createPilot(skill: Settings['difficulty'], cruiseOnly = false): Pilot {
  const s = SKILLS[skill], dodge = newDodge(), d = new Vector3();
  let follow: Follower | null = null, made: unknown = null;
  return {
    think(g, me, _dt, out) {
      out.fire = out.gun = out.flare = out.swap = out.level = out.use = out.fireHeld = false; out.pick = 0;
      const order = orderOf(me);
      const route = (key: unknown, pts: RoutePoint[], o: RouteOptions, top?: number) => {
        if (made !== key) { made = key; follow = createFollower(buildLine(g.world, pts, o), { nerve: s.nerve, look: 0.32, save: 60, top }); }
        follow!.think(g, me, out);
      };
      if (!cruiseOnly && order.do === 'route' && order.points.length > 1) return route(order, order.points, order, order.top);
      if (!cruiseOnly && g.world.route.length > 1) return route(g.world, g.world.route.map((pos) => ({ pos, radius: 30 })), {});
      forwardOf(me.quat, d); d.y = 0; d.normalize();
      if (avoid(g, me, dodge, (_p, o) => o.copy(d), 2.5)) swing(d, dodge.h, dodge.v);
      steer(me, d, out); holdSpeed(g, me, SPECS[me.loadout.jet].cruise * 0.9, out, false);
    },
  };
}
