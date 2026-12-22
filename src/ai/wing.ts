/** Flying with a leader: a loose slot beside it, or nose to tail along its path when there are walls about. */
import type { Game, Input, JetState } from '@/contracts';
import { clamp, Vector3 } from '@/core/math';
import type { Fighter } from './fight';

export function createWing(side: 1 | -1) {
  const trail: Vector3[] = [], slot = new Vector3(), way = new Vector3(), d = new Vector3();
  let tight = 0;
  return {
    think(g: Game, me: JetState, lead: JetState, fly: Fighter, out: Input) {
      if (!trail.length || trail[trail.length - 1].distanceTo(lead.pos) > 500) { trail.length = 0; trail.push(lead.pos.clone()); }
      if (trail[trail.length - 1].distanceTo(lead.pos) > 12) { trail.push(lead.pos.clone()); if (trail.length > 160) trail.shift(); }
      way.copy(lead.vel); const speed = way.length(); way.divideScalar(speed || 1);
      // Room beside the leader? If not, go in line behind.
      const rx = -way.z, rz = way.x, h = Math.hypot(rx, rz) || 1;
      slot.copy(lead.pos).addScaledVector(way, -55);
      slot.x += (rx / h) * 48 * side; slot.z += (rz / h) * 48 * side; slot.y += 6;
      const wall = Math.max(g.world.height(slot.x, slot.z), g.world.height(slot.x + way.x * 250, slot.z + way.z * 250), g.world.height(slot.x + (rx / h) * 60 * side, slot.z + (rz / h) * 60 * side));
      tight = wall > slot.y - 25 ? 1.5 : Math.max(0, tight - 1 / 60);
      const far = me.pos.distanceTo(lead.pos);
      let along: number;
      if (tight > 0 && trail.length > 12 && far < 1800) {
        // Aim at the leader's own path a little ahead of me, and stay 130 m back.
        let i = 0, low = Infinity;
        trail.forEach((p, k) => { const q = p.distanceToSquared(me.pos); if (q < low) { low = q; i = k; } });
        const j = Math.min(trail.length - 1, i + Math.max(3, Math.round((me.speed * 0.45) / 12)));
        d.subVectors(trail[j], me.pos);
        if (d.lengthSq() < 900) d.copy(way);
        along = far - 130;
      } else {
        d.subVectors(slot, me.pos); along = d.dot(way);
        // Aim well ahead of the slot, so the two paths run together instead of crossing.
        d.addScaledVector(way, Math.max(120, speed * 1.3));
      }
      const catchUp = far > 600 ? 1e3 : along * 0.55;
      fly.go(g, me, d, speed + clamp(catchUp, -90, 160), out, true, 1.5);
      // Never sit on top of the leader.
      if (far < 26) { out.throttle = -0.6; out.boost = false; }
    },
  };
}
