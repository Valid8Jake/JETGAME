/** What a bot knows about other jets: what it could see out of the canopy, a moment late. */
import type { Game, JetState } from '@/contracts';
import { clamp, forwardOf, Vector3 } from '@/core/math';
import { hash2 } from '@/core/noise';
import type { SkillSpec } from './skill';

export const SIGHT = 7000, KEEP = 41;
/** Hills block sight. Skips the ends, so things standing on the ground can be seen. */
export function clearLine(g: Game, a: Vector3, b: Vector3): boolean {
  const n = Math.ceil(a.distanceTo(b) / 30);
  for (let i = 1; i < n - 1; i++) { const k = i / n; if (a.y + (b.y - a.y) * k < g.world.height(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k)) return false; }
  return true;
}
/** A steady number for a name, so two bots never fly alike but the same bot always does. */
export const seedOf = (id: string) => { let h = 7; for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0; return h; };

export interface Track {
  id: string; jet: JetState;
  /** Where the bot thinks it is, how it moves and where it points. */
  pos: Vector3; vel: Vector3; nose: Vector3;
  /** In sight now, and seconds since it last was. */
  seen: boolean; lost: number;
}
interface Memory extends Track { ring: { t: number; pos: Vector3; vel: Vector3; nose: Vector3 }[]; head: number; count: number; look: number; since: number; rough: number }
export function createEyes(id: string, skill: SkillSpec) {
  const all = new Map<string, Memory>(), f = new Vector3(), d = new Vector3(), seed = seedOf(id);
  const fresh = (jet: JetState, look: number): Memory => ({ id: jet.id, jet, pos: new Vector3(), vel: new Vector3(), nose: new Vector3(), seen: false, lost: 99, ring: Array.from({ length: KEEP }, () => ({ t: 0, pos: new Vector3(), vel: new Vector3(), nose: new Vector3() })), head: 0, count: 0, look, since: 0, rough: 0 });
  return {
    clear: () => all.clear(),
    get: (who: string): Track | null => { const m = all.get(who); return m && m.count ? m : null; },
    update(g: Game, me: JetState, dt: number) {
      forwardOf(me.quat, f);
      let k = 0;
      for (const j of g.jets.values()) {
        k++;
        if (j.team === me.team) continue;
        if (!j.alive) { all.delete(j.id); continue; }
        let m = all.get(j.id);
        if (!m) all.set(j.id, (m = fresh(j, g.time + k * 0.016)));
        if (g.time >= m.look) {
          m.look = g.time + 0.1;
          const dist = d.subVectors(j.pos, me.pos).length(), front = d.dot(f) / (dist || 1);
          // Hard to notice from behind, easy to keep an eye on once noticed.
          const could = dist < SIGHT && (m.lost < 1 || front > -0.1 || dist < 900) && clearLine(g, me.pos, j.pos);
          m.since = could ? m.since + 0.1 : 0;
          m.seen = could && m.since > skill.react;
        }
        if (m.seen) {
          if (m.lost > 0.5) m.count = 0;
          m.lost = 0;
          m.head = (m.head + 1) % KEEP; m.count = Math.min(KEEP, m.count + 1);
          const now = m.ring[m.head];
          now.t = g.time; now.pos.copy(j.pos); now.vel.copy(j.vel); forwardOf(j.quat, now.nose);
          // Act on what it saw a moment ago, carried forward: a sudden turn fools a slow pilot for longer.
          const back = Math.min(m.count - 1, Math.round(skill.react * 60 * 0.6)), old = m.ring[(m.head - back + KEEP) % KEEP];
          m.vel.copy(old.vel); m.nose.copy(old.nose); m.pos.copy(old.pos).addScaledVector(old.vel, g.time - old.t);
        } else {
          m.lost += dt;
          if (m.count) m.pos.addScaledVector(m.vel, dt * clamp(1 - m.lost / 5, 0, 1));
          // Gone for a while: the marker on the HUD still gives a rough idea, as it does for a player.
          if (m.lost > 6 && g.time > m.rough) {
            m.rough = g.time + 5;
            const n = Math.round(g.time), o = (a: number) => (hash2(n, a, seed) - 0.5) * 1200;
            m.pos.copy(j.pos).add(d.set(o(1), o(2) * 0.2, o(3))); m.vel.set(0, 0, 0); m.count = Math.max(1, m.count);
          }
        }
      }
      for (const who of all.keys()) if (!g.jets.has(who)) all.delete(who);
    },
    *known(): Generator<Track> { for (const m of all.values()) if (m.count) yield m; },
  };
}
export type Eyes = ReturnType<typeof createEyes>;
