/** The 20 levels. Names, lengths, gate counts and words come from the design (levels.json); the courses are drawn here. */
import type { MapId, TrialRule } from '@/contracts';
import design from './levels.json';
import times from './medals.json';

export type Medal = 'bronze' | 'silver' | 'gold' | 'purple';
export const TIERS = ['Rookie', 'Pilot', 'Ace', 'Legend', 'Impossible'] as const;

/** One map's worth of course. Only Pole Position has more than one. */
export interface Leg {
  map: MapId;
  /** Metres from the start line to the last gate, and how many gates. */
  length: number; gates: number;
  /** Islands and snow: a recipe for path.ts and where the start line is. */
  recipe?: string; start?: { x: number; z: number; yaw: number; y: number };
  /** Canyon: where the start line is, in metres along it, and whether it is flown the other way. */
  from?: number; back?: boolean;
  /** Canyon: gates down the short cut count as well as those the long way round. */
  shortCut?: boolean;
  /** Half-width the ground must leave clear. */
  width: number;
  /** Height of the gates over the ground. Without it they sit at the recipe's own heights. */
  hover?: number;
  /** Islands: metres to raise the gates over the recipe's heights, which also set how low the ground is pressed. */
  lift?: number;
  /** Gates sit up to this far either side of the middle, and this far above or below. */
  sway: number; bob: number;
  radius: number;
}
export interface Level {
  n: number; id: string; name: string; tier: 0 | 1 | 2 | 3 | 4; where: string; twist: string; km: number; gates: number;
  rules: TrialRule[]; legs: Leg[];
  /** A missed gate ends the run instead of costing 3 seconds. */
  strict: boolean;
  medals: Record<Medal, number>;
  /** Seconds the saved bot run took. */
  ace: number;
}

type Draft = Omit<Leg, 'length' | 'gates' | 'map' | 'bob' | 'sway'> & Partial<Leg>;
const at = (x: number, z: number, deg: number, y: number) => ({ x, z, yaw: (deg * Math.PI) / 180, y });
/** Yaw 0 flies toward -Z, 90 toward -X. */
const COURSES: Record<string, { rules?: TrialRule[]; legs: Draft[] }> = {
  'first-light': { legs: [{ width: 60, radius: 55, start: at(-600, 3600, 0, 70), recipe: 'S1100 R45/1200@60 S500 L80/1000@85 S500 R75/1000@60 S900 L40/1200@70 S500' }] },
  'river-run': { legs: [{ width: 42, radius: 38, lift: 14, start: at(2600, 4300, 20, 24), recipe: 'S700 L55/520 R95/480 S250 L100/460 S200 R105/440 S300 L80/500 S250 R70/520@30 S700@24' }] },
  'red-door': { legs: [{ width: 60, radius: 42, hover: 42, from: 600, sway: 8, bob: 6 }] },
  'boat-race': { legs: [{ width: 60, radius: 28, lift: 11, sway: 14, start: at(-900, 5200, 0, 20), recipe: 'S600 R40/600 L80/600 R80/600 L75/560 S300 R110/560 S300 L60/480 R90/480 L90/480 R45/600 S400' }] },
  'rock-arch': { legs: [{ width: 55, radius: 34, start: at(3200, 4200, 40, 60), recipe: 'S600 L50/600@34 S500 R100/500@90 S300 L70/500@34 S500 L60/420@80 R130/420@34 S500 L90/420@110 S300 R60/500@34 S600' }] },
  switchback: { legs: [{ width: 60, radius: 34, hover: 40, from: 3600, sway: 16, bob: 6 }] },
  'snow-line': { legs: [{ width: 75, radius: 38, hover: 46, sway: 10, bob: 8, start: at(0, 2200, 0, 90), recipe: 'S700 R60/700@150 L90/600@260 S300 R110/520@400 L80/500@520 S400@560 R140/520@520 S400@420 L70/560@320 R60/560@230 L90/520@140 S700@80' }] },
  'two-bridges': { legs: [{ width: 60, radius: 32, hover: 34, from: 3100, sway: 18, bob: 6 }] },
  'the-split': { legs: [{ width: 60, radius: 30, hover: 38, from: 1000, shortCut: true, sway: 22, bob: 8 }] },
  'under-100': { rules: ['ceiling'], legs: [{ width: 60, radius: 24, hover: 17, sway: 12, start: at(-1500, 1800, 0, 70), recipe: 'S700 L50/600@90 R95/520@120 S300 L110/440@150 R70/440@170 S400@190 L60/440@210 R120/420@240 L100/420@260 S300 R60/500@230 L80/440@200 S600@170' }] },
  'night-shift': { rules: ['night'], legs: [{ width: 60, radius: 30, hover: 40, from: 21500, back: true, sway: 18, bob: 8 }] },
  crosswind: { rules: ['wind'], legs: [{ width: 60, radius: 28, sway: 14, bob: 8, start: at(-4200, 3600, 0, 50), recipe: 'S900 R70/700@70 S500 L60/600@40 S600 R100/520@60 S600@90 R50/600@45 S500 L120/460@60 S500 R95/480@35 S700 L60/600@50 S500 R80/520@40 S800' }] },
  'tunnel-vision': { legs: [{ width: 60, radius: 26, hover: 34, from: 5000, sway: 18, bob: 5 }] },
  'upside-down': { rules: ['inverted'], legs: [{ width: 80, radius: 32, hover: 55, sway: 8, bob: 6, start: at(1800, 1600, 0, 110), recipe: 'S900 L50/900@160 S500 R90/750@230 S700 L80/700@300 S500@340 R70/750@380 S800@330 L95/700@280 S600 R60/800@240 S900@200' }] },
  'no-brakes': { rules: ['noBrake'], legs: [{ width: 60, radius: 26, hover: 38, from: 23000, back: true, sway: 22, bob: 8 }] },
  'last-drop': { rules: ['gateBoost'], legs: [{ width: 60, radius: 26, sway: 12, bob: 10, start: at(4600, 4800, 60, 70), recipe: 'S1300 R60/700@40 S900 R80/520@90 S900 L70/520@45 S800 L110/480@120 S1000@50 R120/460@60 S900 R60/600@35 S900 L90/500@80 S700 L70/520@40 S1300@60' }] },
  thread: { legs: [{ width: 60, radius: 11, hover: 40, from: 2000, sway: 16, bob: 6 }] },
  avalanche: { rules: ['chase'], legs: [{ width: 70, radius: 24, hover: 38, sway: 16, bob: 8, start: at(-1200, -13500, 180, 900), recipe: 'S900@860 L70/620@780 R110/480@700 S500@650 L100/440@590 R120/420@520 S500@470 L80/420@420 R60/460@380 S500@340 L95/400@290 R125/400@240 S400@210 L70/440@180 R60/480@140 S800@80' }] },
  'knife-edge': { rules: ['oneTouch'], legs: [{ width: 60, radius: 17, hover: 42, from: 23300, back: true, sway: 14, bob: 6 }] },
  'pole-position': { rules: ['oneTouch'], legs: [
    { map: 'islands', width: 55, radius: 22, sway: 12, bob: 10, start: at(-3000, 4200, -20, 45), recipe: 'S700 R70/560@60 L100/480@32 S400 R110/420@70 S300 L90/420@36 R80/420@50 L60/480 S700@40' },
    { map: 'canyon', width: 60, radius: 18, hover: 40, from: 11600, sway: 18, bob: 8 },
    { map: 'snow', width: 65, radius: 20, hover: 40, sway: 14, bob: 8, start: at(2500, 1500, 0, 120), recipe: 'S600 L60/520@190 R110/430@280 L95/420@360 S300@400 R120/420@360 L80/420@300 R60/460@250 S700@200' },
  ] },
};
const RATIO = { bronze: 1.45, silver: 1.2, gold: 1.08, purple: 1.02 };

export const LEVELS: Level[] = design.map((d, i) => {
  const c = COURSES[d.id], tier = Math.floor(i / 4) as Level['tier'], legs = c.legs.length;
  const ace = (times as Record<string, number>)[d.id] ?? d.medals.purple / 1.02;
  const round = (v: number) => Math.ceil(v * 100) / 100;
  return {
    n: d.level, id: d.id, name: d.name, tier, twist: d.twist, km: d.lengthKm, gates: d.gates,
    where: legs > 1 ? 'All three' : { islands: 'Islands', canyon: 'Canyon', snow: 'Snow' }[d.env] ?? d.env,
    rules: c.rules ?? [], strict: d.level > 16, ace,
    medals: { bronze: round(ace * RATIO.bronze), silver: round(ace * RATIO.silver), gold: round(ace * RATIO.gold), purple: round(ace * (d.level >= 19 ? 1 : RATIO.purple)) },
    legs: c.legs.map((l) => ({ map: d.env as MapId, sway: 0, bob: 0, ...l, length: (d.lengthKm * 1000) / legs, gates: d.gates / legs })),
  };
});
export const levelOf = (n: number | undefined): Level => LEVELS[Math.max(1, Math.min(20, n ?? 1)) - 1];
export function medalFor(l: Level, time: number): Medal | null {
  for (const m of ['purple', 'gold', 'silver', 'bronze'] as const) if (time <= l.medals[m] + 1e-9) return m;
  return null;
}
