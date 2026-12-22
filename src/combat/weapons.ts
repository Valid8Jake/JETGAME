import { DEG } from '@/core/units';
import type { GunId, JetId, JetState, WeaponId } from '@/contracts';
export interface WeaponSpec {
  id: WeaponId; name: string; blurb: string;
  /** Cell in public/art/weapons.png, 5 across. */
  cell: number;
  /** Weapons bay bars 0-6: Range, Turning, Damage. */
  bars: [number, number, number];
  range: number; speed: number; /** deg/s */ turn: number; damage: number;
  /** Seconds in the circle; 0 = no lock. */
  lock: number;
  targets: 'air' | 'ground' | 'both';
  /** Dropped, not launched. */
  drop?: boolean;
  /** What it does to the world when it goes off. */
  boom: { radius: number; dig: number; power: number };
  stage1: boolean;
}
const w = (id: WeaponId, cell: number, name: string, blurb: string, bars: WeaponSpec['bars'], range: number, speed: number, turn: number, damage: number, lock: number, targets: WeaponSpec['targets'], boom: [number, number, number], stage1 = false, drop = false): WeaponSpec =>
  ({ id, cell, name, blurb, bars, range, speed, turn, damage, lock, targets, boom: { radius: boom[0], dig: boom[1], power: boom[2] }, stage1, drop });
/** BUILD-SPEC section 6 table plus the design's words and bars. Blast numbers are stage one additions. */
export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  heat: w('heat', 0, 'Heat seeker', 'Short range. Locks on to engine heat and turns hard.', [2, 6, 3], 1500, 440, 95, 40, 1.1, 'air', [9, 0.6, 2], true),
  radar: w('radar', 1, 'Radar missile', 'Medium range. Keep your nose on them until it hits.', [4, 4, 4], 3000, 460, 65, 55, 1.1, 'both', [12, 0.7, 2], true),
  long: w('long', 2, 'Long lance', 'Reaches 8 km, but a hard turn beats it.', [6, 2, 5], 8000, 620, 30, 75, 2, 'air', [14, 0.7, 2], true),
  swarm: w('swarm', 3, 'Swarm pod', 'Seven small missiles that fan out, then home in.', [2, 5, 4], 1200, 340, 80, 9, 1.1, 'both', [6, 0.5, 2], true),
  rocket: w('rocket', 4, 'Rocket pod', 'Nineteen unguided rockets. Point and hold.', [1, 0, 4], 1400, 480, 0, 12, 0, 'both', [8, 0.7, 2], true),
  tank: w('tank', 5, 'Tank buster', 'Climbs, then dives on trucks and armour.', [3, 3, 5], 3500, 300, 60, 90, 1.1, 'ground', [14, 0.8, 3], true),
  antirad: w('antirad', 6, 'SAM killer', 'Flies itself at any radar that is switched on.', [5, 3, 4], 5000, 560, 50, 80, 0.6, 'ground', [14, 0.8, 3], true),
  cruise: w('cruise', 7, 'Cruise missile', 'Hugs the ground. You can steer it by camera.', [6, 3, 6], 9000, 210, 45, 150, 1.1, 'ground', [30, 1.1, 3], true),
  laser: w('laser', 8, 'Laser bomb', 'Falls where you, or your wingman, point the laser.', [2, 3, 5], 4000, 0, 25, 120, 0, 'ground', [24, 1, 3], true, true),
  bunker: w('bunker', 9, 'Bunker buster', 'Punches through concrete. Heavy, so the jet turns slower.', [1, 1, 6], 4000, 0, 8, 300, 0, 'ground', [34, 2, 5], true, true),
};
export const WEAPON_ORDER = Object.keys(WEAPONS) as WeaponId[];
export const STATION_NAMES = ['Wingtip', 'Outer wing', 'Inner wing', 'Belly'];
/** Wingtips take only the two light missiles, and the bunker buster hangs only under the belly. */
export const fits = (id: WeaponId, station: number) => (station === 0 ? id === 'heat' || id === 'radar' : id !== 'bunker' || station === 3);
/** Missiles in one swarm launch, and rockets in one pod. */
export const SWARM = 7, POD = 19;
/** Rounds at a station, both sides together. */
export const roundsFor = (id: WeaponId, perStation: number, _jet?: JetId) => (id === 'bunker' ? 2 : perStation);

export interface GunSpec {
  id: GunId; name: string; blurb: string;
  /** Loadout bars 0-6: Fire rate, Range, Damage. */
  bars: [number, number, number];
  /** Rounds a second. */
  rate: number; range: number; speed: number; damage: number; /** Radians. */ spread: number;
}
/** Close to the same damage a second (72, 77 and 84), so the choice is how you like to shoot. */
export const GUNS: Record<GunId, GunSpec> = {
  vulcan: { id: 'vulcan', name: 'Rotary cannon', blurb: 'Fast, steady fire that is good at everything.', bars: [4, 4, 3], rate: 18, range: 900, speed: 1500, damage: 4, spread: 0.22 * DEG },
  heavy: { id: 'heavy', name: 'Heavy cannon', blurb: 'Slow, hard hits from further away. Make each one count.', bars: [2, 6, 6], rate: 7, range: 1200, speed: 1500, damage: 11, spread: 0.12 * DEG },
  twin: { id: 'twin', name: 'Twin guns', blurb: 'A wide spray for close fights. Easy to hit with.', bars: [6, 2, 2], rate: 30, range: 600, speed: 1300, damage: 2.8, spread: 0.5 * DEG },
};
export const GUN_ORDER = Object.keys(GUNS) as GunId[];
/** The gun a jet carries. Old saves, bots and older builds do not name one, and get the first. */
export const gunOf = (s?: JetState): GunSpec => GUNS[s?.loadout.gun ?? 'vulcan'] ?? GUNS.vulcan;
