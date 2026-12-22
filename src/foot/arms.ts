import type { FootInput, FootWeapon } from '@/contracts';
import { clamp, damp, Vector3 } from '@/core/math';
import { hash2 } from '@/core/noise';
import { DEG } from '@/core/units';
export const WEAPONS: FootWeapon[] = ['rifle', 'pistol', 'grenade', 'charge'];
/** Metres above the feet. */
export const EYE = { stand: 1.65, crouch: 1.05, down: 0.42 }, HEIGHT = { stand: 1.8, crouch: 1.2 };
/** What is in the hands: rounds, reloads, spread and kick. Decides when something goes off; index.ts decides what it hits. */
export interface GunSpec { mag: number; spare: number; gap: number; auto: boolean; dmg: number; range: number; /** Radians. */ hip: number; sight: number; kick: number; reload: number; /** Magazine out, magazine in, bolt: parts of the reload. */ steps: [number, number, number]; draw: number }
export const GUNS: Record<'rifle' | 'pistol', GunSpec> = {
  rifle: { mag: 30, spare: 120, gap: 0.1, auto: true, dmg: 26, range: 260, hip: 1.5 * DEG, sight: 0.12 * DEG, kick: 0.42 * DEG, reload: 2.1, steps: [0.18, 0.6, 0.86], draw: 0.42 },
  pistol: { mag: 12, spare: 48, gap: 0.13, auto: false, dmg: 34, range: 140, hip: 1.1 * DEG, sight: 0.18 * DEG, kick: 0.95 * DEG, reload: 1.45, steps: [0.15, 0.58, 0.85], draw: 0.28 },
};
export const GRENADE = { count: 2, speed: 17, lift: 3.2, fuse: 2.6, reach: 6.5, dmg: 130, windup: 0.24, whole: 0.62 }, CHARGE = { count: 1, reach: 2.3, fuse: 2.6, radius: 1.8, hurt: 4.5, dmg: 150 };
const isGun = (w: FootWeapon): w is 'rifle' | 'pistol' => w === 'rifle' || w === 'pistol';
export interface Arms {
  weapon: FootWeapon; before: FootWeapon;
  rounds: Record<'rifle' | 'pistol', { ammo: number; spare: number }>;
  grenades: number; charges: number;
  /** Seconds until the next round, and until the weapon is up. */
  wait: number; draw: number;
  /** Seconds into a reload or a throw. -1 = not doing it. */
  reload: number; throwing: number;
  /** Extra spread from firing, radians. */
  bloom: number;
  /** The view thrown up and sideways, easing back when you stop. */
  up: number; side: number;
  shots: number; trigger: boolean; dry: boolean;
}
export const newArms = (): Arms => ({
  weapon: 'rifle', before: 'rifle', rounds: { rifle: { ammo: GUNS.rifle.mag, spare: GUNS.rifle.spare }, pistol: { ammo: GUNS.pistol.mag, spare: GUNS.pistol.spare } },
  grenades: GRENADE.count, charges: CHARGE.count, wait: 0, draw: 0, reload: -1, throwing: -1, bloom: 0, up: 0, side: 0, shots: 0, trigger: false, dry: false,
});
export type Did = 'shot' | 'throw' | 'place' | 'empty' | 'draw' | 'out' | 'in' | 'bolt' | 'windup';
export const gunOf = (a: Arms): GunSpec | null => (isGun(a.weapon) ? GUNS[a.weapon] : null);
const has = (a: Arms, w: FootWeapon) => (w === 'grenade' ? a.grenades > 0 : w === 'charge' ? a.charges > 0 : true);
export function take(a: Arms, w: FootWeapon): boolean {
  if (w === a.weapon || !has(a, w) || a.throwing >= 0) return false;
  if (isGun(a.weapon)) a.before = a.weapon;
  a.weapon = w; a.reload = -1; a.draw = isGun(w) ? GUNS[w].draw : 0.25; a.wait = 0; a.trigger = true;
  return true;
}
/** Half angle of the cone rounds land in. */
export function spread(a: Arms, zoom: number, pace: number, air: boolean, low: number): number {
  const s = gunOf(a);
  if (!s) return 0;
  return (s.hip + (s.sight - s.hip) * zoom) * (1 - 0.25 * low) + a.bloom * (1 - 0.6 * zoom) + (pace * 0.22 * DEG + (air ? 2.2 * DEG : 0)) * (1 - 0.75 * zoom);
}
/** One tick. `ready` is false while sprinting or getting up from it. */
export function stepArms(a: Arms, i: FootInput, ready: boolean, zoom: number, dt: number, did: (d: Did) => void) {
  const pressed = i.shoot && !a.trigger;
  const s = gunOf(a), r = s ? a.rounds[a.weapon as 'rifle' | 'pistol'] : null;
  // While the trigger is held the part of a tick left over carries on, so ten a second is ten a second.
  a.wait = Math.max(a.trigger ? -dt : 0, a.wait - dt); if (Math.abs(a.wait) < 1e-9) a.wait = 0;
  a.draw = Math.max(0, a.draw - dt);
  a.bloom = damp(a.bloom, 0, 7, dt);
  // Rises quickly, and lets go softly once the firing stops.
  const ease = a.wait > 0 ? 1.5 : 7;
  a.up = damp(a.up, 0, ease, dt); a.side = damp(a.side, 0, ease, dt);

  if (a.throwing >= 0) {
    const t = a.throwing; a.throwing += dt;
    if (t < GRENADE.windup && a.throwing >= GRENADE.windup) { a.grenades--; did('throw'); }
    if (a.throwing >= GRENADE.whole) { a.throwing = -1; if (a.weapon === 'grenade' && !a.grenades) { take(a, a.before); did('draw'); } }
    a.trigger = i.shoot;
    return;
  }
  if (i.pick && take(a, WEAPONS[i.pick - 1])) did('draw');
  else if (i.swap) { let n = WEAPONS.indexOf(a.weapon); do n = (n + 1) % 4; while (!has(a, WEAPONS[n])); if (take(a, WEAPONS[n])) did('draw'); }
  else if ((i.grenade || (a.weapon === 'grenade' && pressed && !a.draw)) && a.grenades > 0) { a.throwing = 0; a.reload = -1; did('windup'); }
  else if (a.weapon === 'charge' && pressed && !a.draw && ready) did('place');
  else if (s && r) {
    if (a.reload >= 0) {
      const t = a.reload / s.reload; a.reload += dt;
      const now = a.reload / s.reload;
      (['out', 'in', 'bolt'] as const).forEach((n, k) => { if (t < s.steps[k] && now >= s.steps[k]) did(n); });
      // The rounds count from the moment the magazine is home, so a late swap does not waste it.
      if (t < s.steps[1] && now >= s.steps[1]) { const n = Math.min(s.mag - r.ammo, r.spare); r.ammo += n; r.spare -= n; }
      if (now >= 1) a.reload = -1;
    } else if (!a.draw) {
      if (((i.reload && r.ammo < s.mag) || (r.ammo === 0 && a.wait <= 0)) && r.spare > 0) a.reload = 0;
      else if (ready && a.wait <= 0 && (s.auto ? i.shoot : pressed)) {
        if (r.ammo > 0) {
          r.ammo--; a.shots++; a.wait += s.gap;
          did('shot');
          a.bloom = Math.min(2.4 * DEG, a.bloom + 0.32 * DEG);
          const k = s.kick * (1 - 0.35 * zoom) * (a.up > 2.6 * DEG ? 0.25 : 1);
          a.up += k; a.side = clamp(a.side + (hash2(a.shots, 3) - 0.5) * k * 0.9, -1.2 * DEG, 1.2 * DEG);
        } else if (pressed) did('empty');
      }
    }
  }
  a.trigger = i.shoot;
}
export const ammoOf = (a: Arms) => (isGun(a.weapon) ? a.rounds[a.weapon] : { ammo: a.weapon === 'grenade' ? a.grenades : a.charges, spare: 0 });

/** Where a line meets an upright person, or null. The head is the top 0.32 m. */
export function hitPerson(from: Vector3, dir: Vector3, feet: Vector3, tall: number, reach: number, grow = 0): { dist: number; head: boolean } | null {
  let best: { dist: number; head: boolean } | null = null;
  const cx = feet.x - from.x, cz = feet.z - from.z;
  // Head: a ball.
  const hy = feet.y + tall - 0.17 - from.y, u = cx * dir.x + hy * dir.y + cz * dir.z, hr = 0.17 + grow, off = cx * cx + hy * hy + cz * cz - u * u;
  if (u > 0 && off < hr * hr) { const d = u - Math.sqrt(hr * hr - off); if (d < reach) best = { dist: Math.max(0, d), head: true }; }
  // Body: an upright tube.
  const a = dir.x * dir.x + dir.z * dir.z, br = 0.29 + grow;
  if (a > 1e-9) {
    const b = cx * dir.x + cz * dir.z, q = b * b - a * (cx * cx + cz * cz - br * br);
    if (q >= 0) {
      const root = Math.sqrt(q), t1 = (b + root) / a, d = Math.max(0, (b - root) / a), y = from.y + dir.y * d - feet.y;
      if (t1 > 0 && d < reach && y >= 0 && y <= tall - 0.3 && (!best || d < best.dist)) best = { dist: d, head: false };
    }
  }
  return best;
}
