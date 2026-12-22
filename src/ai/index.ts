import type { Pilot, Settings } from '@/contracts';
import { clamp, forwardOf, rightOf, upOf, Vector3 } from '@/core/math';
const f = new Vector3(), r = new Vector3(), u = new Vector3(), to = new Vector3();
/** STUB for builder 6: follows the route and stays off the ground. `cruiseOnly` is the hands-off autopilot. */
export function createPilot(_skill: Settings['difficulty'], cruiseOnly = false): Pilot {
  let i = -1;
  return {
    think(g, me, _dt, out) {
      forwardOf(me.quat, f); rightOf(me.quat, r); upOf(me.quat, u);
      const route = g.world.route;
      if (route.length && !cruiseOnly) {
        if (i < 0) { i = 0; route.forEach((p, k) => { if (p.distanceTo(me.pos) < route[i].distanceTo(me.pos)) i = k; }); }
        while (i < route.length - 1 && route[i].distanceTo(me.pos) < 260) i++;
        to.copy(route[i]).sub(me.pos);
      } else to.set(f.x, 0, f.z).multiplyScalar(300);
      const ahead = g.world.height(me.pos.x + f.x * 260, me.pos.z + f.z * 260) + 60;
      if (me.pos.y + to.y < ahead) to.y = ahead - me.pos.y;
      to.normalize();
      out.aimX = clamp(to.dot(r) * 3, -1, 1); out.aimY = clamp(to.dot(u) * 3, -1, 1);
      out.throttle = 1; out.roll = 0; out.boost = out.gun = out.fire = false;
    },
  };
}
