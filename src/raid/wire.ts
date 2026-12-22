/** Sends the soldiers this machine owns to the other one, and eases the ones it receives. */
import type { FootWeapon, Game, Soldier } from '@/contracts';
import { damp } from '@/core/math';

const GUNS: FootWeapon[] = ['rifle', 'pistol', 'grenade', 'charge'];
type Row = [id: string, n: number[], riding: string | null, inside: string | null];
const r = (v: number) => Math.round(v * 1000) / 1000, SIZE = 18;
const pack = (s: Soldier): Row => [s.id, [r(s.pos.x), r(s.pos.y), r(s.pos.z), r(s.vel.x), r(s.vel.y), r(s.vel.z), r(s.yaw), r(s.pitch), r(s.health), GUNS.indexOf(s.weapon),
  (s.crouch ? 1 : 0) | (s.aiming ? 2 : 0) | (s.alive ? 4 : 0) | (s.onGround ? 8 : 0), s.mood, r(s.down), r(s.reload), s.ammo, s.spare, s.grenades, s.charges], s.riding, s.inside];
interface Seen { x: number; y: number; z: number; yaw: number; at: number }
export interface Wire { pack(whole: boolean): unknown; read(data: unknown, time: number, whole: boolean, own?: boolean): void; tick(dt: number): void }

/** Numbers about the mission itself that a machine joining late needs. null when there is nothing to tell. */
export interface Extra { pack(): number[] | null; read(n: number[]): void }
const EXTRA = '#';

/** `mine` is called when the host hands this machine its own soldier back after a reload of the page. */
export function createWire(g: Game, me: string, mine: (id: string) => Soldier, extra?: Extra): Wire {
  const seen = new Map<string, Seen>();
  let n = 0;
  const put = (s: Soldier, [, v, riding, inside]: Row, snap: boolean) => {
    const f = v[10], was = s.alive;
    if (snap || s.riding !== riding || Math.hypot(s.pos.x - v[0], s.pos.z - v[2]) > 6) { s.pos.set(v[0], v[1], v[2]); s.yaw = v[6]; s.viewPos.copy(s.pos); s.viewYaw = s.yaw; }
    s.vel.set(v[3], v[4], v[5]); s.pitch = v[7]; s.health = v[8]; s.weapon = GUNS[v[9]] ?? 'rifle';
    s.crouch = !!(f & 1); s.aiming = !!(f & 2); s.alive = !!(f & 4); s.onGround = !!(f & 8);
    s.mood = v[11] as Soldier['mood']; s.down = v[12]; s.reload = v[13]; s.ammo = v[14]; s.spare = v[15]; s.grenades = v[16]; s.charges = v[17]; s.riding = riding; s.inside = inside;
    if (was && !s.alive && !s.down) s.down = 0.01;
    seen.set(s.id, { x: v[0], y: v[1], z: v[2], yaw: v[6], at: g.time });
  };
  return {
    pack(whole) {
      n++;
      const rows: Row[] = [];
      for (const s of g.soldiers.values()) {
        // Players 20 times a second, everyone else every other time.
        if (whole || (s.local && (s.kind === 'player' || n % 2 === 0))) rows.push(pack(s));
      }
      const more = whole ? extra?.pack() : null;
      if (more) rows.push([EXTRA, more, null, null]);
      return rows.length ? rows : null;
    },
    read(data, _time, whole, own = false) {
      if (!Array.isArray(data)) return;
      for (const row of data as Row[]) {
        if (whole && Array.isArray(row) && row[0] === EXTRA) { if (Array.isArray(row[1]) && row[1].every(Number.isFinite)) extra?.read(row[1]); continue; }
        if (!Array.isArray(row) || !Array.isArray(row[1]) || row[1].length !== SIZE || !row[1].every(Number.isFinite)) continue;
        let s = g.soldiers.get(row[0]);
        if (row[0] === me) { if (!whole || !own) continue; s = mine(me); }
        if (s && (whole || !s.local)) put(s, row, whole);
      }
    },
    tick(dt) {
      for (const s of g.soldiers.values()) {
        const t = seen.get(s.id);
        if (s.local || !t || s.riding || !s.alive) continue;
        // Where they should be by now, a little ahead of the last news, walked to rather than jumped to.
        const age = Math.min(0.3, g.time - t.at);
        s.pos.x = damp(s.pos.x + s.vel.x * dt, t.x + s.vel.x * age, 10, dt); s.pos.y = damp(s.pos.y + s.vel.y * dt, t.y + s.vel.y * age, 14, dt); s.pos.z = damp(s.pos.z + s.vel.z * dt, t.z + s.vel.z * age, 10, dt);
        const d = t.yaw - s.yaw; s.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-14 * dt));
      }
    },
  };
}
