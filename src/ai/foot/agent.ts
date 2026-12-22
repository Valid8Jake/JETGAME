/** The part guards and the partner share: walking a path, turning, aiming and shooting. */
import type { Game, Soldier } from '@/contracts';
import { clamp, damp, Vector3 } from '@/core/math';
import { Rng } from '@/core/noise';
import { type Body, eyeOf, facing, LOW, moveBody, TALL, turnBy, yawTo } from './body';
import type { Nav, Search } from './nav';
import { createSight, type Known } from './sight';
import type { FootSkill } from './skill';

export const WALK = 1.5, HURRY = 2.8, RUN = 5;
const e = new Vector3(), d = new Vector3(), p = new Vector3();
/** Distance along a ray to a standing or crouched body, or null. `head` when it goes in at the top. */
export function rayBody(from: Vector3, dir: Vector3, s: Soldier, grow = 0): { dist: number; head: boolean } | null {
  const r = 0.32 + grow, x = from.x - s.pos.x, z = from.z - s.pos.z, k = dir.x * dir.x + dir.z * dir.z, h = s.crouch ? LOW : TALL;
  if (k < 1e-6) return null;
  const m = x * dir.x + z * dir.z, q = m * m - k * (x * x + z * z - r * r);
  if (q < 0) return null;
  const t = (-m - Math.sqrt(q)) / k, y = from.y + dir.y * t - s.pos.y;
  if (t < 0 || y < -grow || y > h + grow) return null;
  return { dist: t, head: y > h - 0.32 };
}
export function createAgent(g: Game, nav: Nav, s: Soldier, skill: FootSkill, seed: number) {
  const rng = new Rng(seed), body: Body = { fall: 0, ground: false }, sight = createSight(skill, (seed % 7) * 0.014);
  let path: Vector3[] = [], ask: Search | null = null, ver = 0, speed = 0, want = 0, slow = 0, tries = 0, shots = 0, clip = 0, trigger = 0, turn = 6;
  const goal = new Vector3(), target = new Vector3();
  let going = false, face: Vector3 | null = null;
  const me = {
    s, sight, rng, body, skill,
    /** Got there, or as near as anyone can. */
    there: true, failed: false,
    /** Rounds left in the burst being fired. */
    get bursting() { return clip > 0; },
    get moving() { return going; },
    go(to: Vector3, pace: number) {
      want = pace;
      if (going && goal.distanceTo(to) < 0.5) return;
      if (!going && goal.distanceTo(to) < 0.3 && me.there && s.pos.distanceTo(to) < 0.6) return;
      goal.copy(to); going = true; me.there = me.failed = false; tries = 0; slow = 0; replan();
    },
    stop() { going = false; path = []; if (ask) ask.dropped = true; ask = null; me.there = true; },
    look(at: Vector3 | null, quick = 6) { if (at) { target.copy(at); face = target; turn = quick; } else face = null; },
    /** Turn to a heading without a point to look at. */
    heading(yaw: number, quick = 2) { facing(yaw, 0, target).multiplyScalar(20).add(eyeOf(s, e)); face = target; turn = quick; },
    /** Point at someone, allowing for what it last saw. Returns how far off the aim still is, radians. */
    aimAt(k: Known): number {
      p.copy(k.pos); p.y += k.who.crouch ? 0.75 : 1.2;
      me.look(p, 9); s.aiming = true;
      eyeOf(s, e);
      return Math.abs(turnBy(s.yaw, yawTo(p.x - e.x, p.z - e.z)));
    },
    burst(n: number) { clip = n; trigger = 0; },
    /** Fire the burst. Returns true when it is over. */
    fire(k: Known, dt: number): boolean {
      if (clip <= 0) return true;
      if (me.aimAt(k) > 0.12 || (trigger -= dt) > 0) return false;
      const eye = eyeOf(s, new Vector3()), dir = p.sub(eye).normalize().clone();
      // Never through a friend.
      for (const o of g.soldiers.values()) if (o !== s && o.team === s.team && o.alive && !o.riding) { const h = rayBody(eye, dir, o, 0.25); if (h && h.dist < k.pos.distanceTo(s.pos)) { trigger = 0.2; if (rng.next() < 0.3) clip--; return clip <= 0; } }
      const loose = skill.spread * (1 + 2 * clamp(1 - k.view / 2.2, 0, 1)) * (1 + clamp(Math.hypot(k.vel.x, k.vel.z) / 7, 0, 1) * 0.7) * (s.crouch ? 0.85 : 1) * (k.seen ? 1 : 1.6) * (k.who.health < 40 ? skill.mercy : 1);
      const a = rng.next() * Math.PI * 2, r = Math.sqrt(rng.next()) * loose, yaw = yawTo(dir.x, dir.z) + Math.cos(a) * r, pitch = Math.asin(clamp(dir.y, -1, 1)) + Math.sin(a) * r;
      facing(yaw, pitch, dir);
      const wall = g.world.sweep(eye, e.copy(eye).addScaledVector(dir, 90), 0.03);
      let far = wall ? wall.dist : 90, struck: Soldier | null = null, head = false;
      for (const o of g.soldiers.values()) { if (o === s || !o.alive || o.riding) continue; const h = rayBody(eye, dir, o); if (h && h.dist < far) { far = h.dist; struck = o; head = h.head; } }
      const muzzle = e.copy(eye).addScaledVector(dir, Math.min(0.6, far)); muzzle.y -= 0.12;
      g.bus.emit({ t: 'fire', by: s.id, weapon: s.weapon, id: `${s.id}-${++shots}`, pos: muzzle.toArray(), dir: dir.toArray() });
      // A guard's round never counts double: a player must not drop without a chance.
      if (struck && struck.team !== s.team) g.bus.emit({ t: 'hit', target: struck.id, by: s.id, dmg: skill.damage * (head && s.team === 'blue' ? 2 : 1), pos: eye.addScaledVector(dir, far).toArray(), weapon: s.weapon });
      trigger = s.weapon === 'pistol' ? 0.34 : 0.12;
      return --clip <= 0;
    },
    /** A round or two at a helicopter. Small damage, easily missed. */
    potshot(at: Vector3, id: string, dt: number) {
      me.look(at, 5); s.aiming = true; s.crouch = false;
      eyeOf(s, e); p.subVectors(at, e);
      const far = p.length();
      if (Math.abs(turnBy(s.yaw, yawTo(p.x, p.z))) > 0.15 || (trigger -= dt) > 0) return;
      p.normalize();
      const a = rng.next() * Math.PI * 2, r = Math.sqrt(rng.next()) * (skill.spread + 0.01), dir = facing(yawTo(p.x, p.z) + Math.cos(a) * r, Math.asin(clamp(p.y, -1, 1)) + Math.sin(a) * r, new Vector3());
      g.bus.emit({ t: 'fire', by: s.id, weapon: s.weapon, id: `${s.id}-${++shots}`, pos: d.copy(e).addScaledVector(dir, 0.6).toArray(), dir: dir.toArray() });
      if (r * far < 3) g.bus.emit({ t: 'hit', target: id, by: s.id, dmg: skill.damage * 0.12, pos: at.toArray(), weapon: s.weapon });
      trigger = shots % 5 ? 0.13 : rng.range(0.9, 1.8);
    },
    /** Move and turn. Returns the speed it hit the ground at, if it fell. */
    step(dt: number): number {
      let dx = 0, dz = 0;
      if (going && s.alive) {
        if (ver !== nav.version && !ask) replan();
        if (ask?.done) {
          path = ask.path ?? []; me.failed = !ask.whole; ask = null;
          if (!path.length) { going = false; me.there = me.failed = true; }
        }
        while (path.length && Math.hypot(path[0].x - s.pos.x, path[0].z - s.pos.z) < (path.length > 1 ? 0.3 : 0.12) && Math.abs(path[0].y - s.pos.y) < 1) { path.shift(); slow = 0; if (!path.length && !ask) { going = false; me.there = true; } }
        if (path.length) { dx = path[0].x - s.pos.x; dz = path[0].z - s.pos.z; }
      }
      const l = Math.hypot(dx, dz), pace = l > 1e-3 ? want * (s.crouch ? 0.5 : 1) : 0;
      speed = damp(speed, pace, 9, dt);
      if (l > 1e-3) { const v = Math.min(l / dt, speed) / l; dx *= v; dz *= v; }
      // Shoulder room.
      if (s.alive) for (const o of g.soldiers.values()) {
        if (o === s || !o.alive || o.riding || Math.abs(o.pos.y - s.pos.y) > 1.2) continue;
        const x = s.pos.x - o.pos.x, z = s.pos.z - o.pos.z, r = Math.hypot(x, z);
        if (r < 0.75) { const k = ((0.75 - r) / 0.75) * 2.4, side = s.id < o.id ? 1 : -1; dx += (r > 1e-3 ? x / r : side) * k + (l > 1e-3 ? -dz * 0.3 : 0); dz += (r > 1e-3 ? z / r : 0) * k + (l > 1e-3 ? dx * 0.3 : 0); }
      }
      const hard = dx || dz || !body.ground || !still(dt) ? moveBody(g.world, s, body, dx * dt, dz * dt, dt) : 0;
      if (!dx && !dz && body.ground) s.vel.set(0, 0, 0);
      // Going nowhere? Think again, then settle for here.
      if (going && path.length && Math.hypot(s.vel.x, s.vel.z) < want * 0.25) { if ((slow += dt) > 0.8) { slow = 0; if (++tries > 3) { me.failed = true; me.stop(); } else replan(); } } else slow = Math.max(0, slow - dt * 2);
      if (!s.alive) return hard;
      if (face) { eyeOf(s, e); d.subVectors(face, e); aim(yawTo(d.x, d.z), Math.atan2(d.y, Math.hypot(d.x, d.z)), dt); }
      else if (l > 0.05) aim(yawTo(dx, dz), 0, dt);
      return hard;
    },
  };
  let check = 0;
  /** Standing about needs no floor test every tick, only now and then in case it goes. */
  const still = (dt: number) => { check -= dt; if (check > 0) return true; check = 0.15; return false; };
  const replan = () => { if (ask) ask.dropped = true; ver = nav.version; ask = nav.ask(s.pos, goal); };
  const aim = (yaw: number, pitch: number, dt: number) => {
    s.yaw += clamp(turnBy(s.yaw, yaw), -turn * dt, turn * dt); s.pitch = damp(s.pitch, clamp(pitch, -1.2, 1.2), 12, dt);
  };
  return me;
}
export type Agent = ReturnType<typeof createAgent>;
