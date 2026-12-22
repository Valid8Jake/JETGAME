import { Vector3 } from 'three';
import type { LevelSpec } from '@/contracts';
import { clamp } from '@/core/math';
/**
 * Where everything in "Light for Halla" is. The map and the mission both read this.
 * The channel runs from the open sea (+Z) north to Halla. Its middle is x = laneX(z), so a place in it is just a z.
 */
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Middle of the channel and half its width, every STEP metres from SOUTH going north. */
const SOUTH = 4400, STEP = 400;
const MIDDLE = [0, 0, 0, 40, 20, -60, -40, 50, 60, 0, 40, 110, 90, 0, -110, -150, -110, -30, 40, 60, 60, 60];
const HALF = [2400, 1500, 640, 260, 175, 175, 175, 210, 330, 340, 230, 112, 190, 520, 900, 960, 800, 420, 250, 330, 300, 300];
/** Smooth curve through a list. Plain arithmetic, so every machine agrees. */
function curve(list: number[], z: number): number {
  const u = clamp((SOUTH - z) / STEP, 0, list.length - 1), i = Math.min(list.length - 2, Math.floor(u)), t = u - i;
  const a = list[Math.max(0, i - 1)], b = list[i], c = list[i + 1], d = list[Math.min(list.length - 1, i + 2)];
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
}
export const laneX = (z: number) => curve(MIDDLE, z);
export const laneHalf = (z: number) => Math.max(90, curve(HALF, z));
export const lane = (z: number, y = 0, side = 0) => v(laneX(z) + side, y, z);
/** Yaw of something steaming north along the channel. */
export const laneYaw = (z: number) => Math.atan2(laneX(z + 20) - laneX(z - 20), 40);

/** Where the jets come in, and where the ship waits for them. */
export const START = { z: 6500, y: 240 };
export const SHIP_START = 3350;

/** Bergs that plug the channel. The last one waits in the harbour mouth. Structures 'berg-1' to 'berg-4'. */
export const BERGS = [2700, 2200, 1700, -2650];
/** Mines moored along the south foot of the first three. Structures 'mine-1' and up. */
export const MINES = BERGS.slice(0, 3).flatMap((z, b) => [-2, -1, 0, 1, 2].map((k) => ({ berg: b, x: laneX(z) + k * 26, z: z + 30 + Math.abs(k) * 2 })));
export const MINE_BLAST = 42;

/** The two forts, one each side. `gun` posts stand on the same rock. Structures 'fort-1', 'lamp-1' and so on. */
export const FORT_Z = 700;
export const FORTS = [-1, 1].map((side) => ({ side, x: laneX(FORT_Z) + side * 205, z: FORT_Z, ground: 12, lamp: { x: laneX(FORT_Z) + side * 205, z: FORT_Z + 44 } }));
export const LAMP_UP = 46;
export const FORT_HOLD = 1120;

/** The rock arch over the channel. Structure 'span'. */
export const SPAN = { x: laneX(0), z: 0, yaw: 0, gap: 164, rise: 74, deep: 22 };
/** What to hit: a leg just above the water. */
export const LEG_X = SPAN.gap / 2 + 13;
export const legAim = (side: -1 | 1) => v(SPAN.x + side * LEG_X, 14, SPAN.z);

/** The station in the eye of the storm. Structure 'kite'. Its first four blocks are the winches. */
export const KITE = { x: laneX(-1600), z: -1600, y: 285, reach: 170, ground: 9 };
export const MOORINGS = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => ({ x: KITE.x + a * KITE.reach, z: KITE.z + b * KITE.reach }));
export const KITE_HOLD = -880;
export const EYE = { x: KITE.x, z: KITE.z, r: 1500 };

/** The town. Structures 'halla-1' and up, 'halla-church', 'quay', 'halla-light'. */
export const HALLA = { x: laneX(-3500) + 10, z: -3560, r: 210, ground: 8 };
export const QUAY_Z = -3190;
export const HALLA_LIGHT = { x: laneX(-3000) - 215, z: -3000, ground: 7, up: 38 };
/** Loose pillars of rock along the shores: scenery to break, and what the lightning finds. Structures 'stack-1' and up. */
export const STACKS = [[2950, -1, 60], [2450, 1, 52], [1950, -1, 66], [1330, 1, 58], [1180, -1, 48], [330, 1, 62], [260, -1, 54], [-520, -1, 60], [-700, 1, 70], [-2250, 1, 64], [-2380, -1, 50]].map(([z, side, high]) => ({ x: laneX(z) + side * (laneHalf(z) - 34), z, high }));

export const HALLA_LEVEL: LevelSpec = { map: 'strait', seed: 23 };
