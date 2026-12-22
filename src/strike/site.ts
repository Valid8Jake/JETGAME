import { Vector3 } from 'three';
import type { LevelSpec } from '@/contracts';
/**
 * Where everything in the strike mission is. The map builder and the mission builder both read this and neither moves it alone.
 * Things with y = 0 stand on the ground: ask world.height(). The map places a structure for each id named here.
 */
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/* ----------------------------------------------------------- the carrier */
/** Bow points along yaw 0, which is -Z, toward the coast. Deck is 24 m above the sea. Structure 'carrier'. */
export const CARRIER = { x: 0, z: 8200, yaw: 0, deck: 24, length: 330, width: 78 };
/** Where a jet sits before launch, one per player, and where the stroke ends. Nose along yaw 0. */
export const CATAPULTS = [
  { x: 13, z: 8128, yaw: 0, endZ: 8044 },
  { x: -13, z: 8128, yaw: 0, endZ: 8044 },
];
/** The angled landing strip. `yaw` is the way you fly in; x, z is the third wire, where a good landing touches. */
export const LANDING = { x: -5, z: 8282, yaw: 0.14, halfWidth: 13, length: 214, glide: 0.075 };
/** The four wires, first one met first, as distances back (+) or forward (-) of LANDING along the strip. */
export const WIRES = [24, 12, 0, -12];

/* ------------------------------------------------------------- the river */
/** Up the frozen river. y is the height to fly; the riverbed lies about 45 m under it. */
export const RIVER = [v(0, 60, 2600), v(-380, 66, 1500), v(420, 78, 300), v(-260, 92, -900), v(-900, 108, -2000), v(-180, 126, -3100), v(560, 146, -4100), v(420, 160, -5000)];
/** Past both ends: out into the bay, and the valley under the lake behind the dam. */
const BAY = v(140, 43, 3700), LAKE = [v(395, 166, -6000), v(180, 182, -7000)];
const STEPS = 14;
/** Smooth curve through the points. Plain arithmetic only, so it is the same on every machine. */
function smooth(p: Vector3[], from: number, to: number): Vector3[] {
  const out: Vector3[] = [], at = (i: number) => p[Math.max(0, Math.min(p.length - 1, i))];
  for (let i = from; i < to; i++) for (let k = 0; k < STEPS; k++) {
    const t = k / STEPS, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    const f = (q: 'x' | 'y' | 'z') => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
    out.push(v(f('x'), f('y'), f('z')));
  }
  out.push(at(to).clone());
  return out;
}
const whole = [BAY, ...RIVER, ...LAKE];
/** The river's true middle, a point about every 85 m, mouth to dam. It passes through every point of RIVER. Fly this one. */
export const RIVER_PATH = smooth(whole, 1, RIVER.length);
/** The same line carried on into the bay and under the lake. For the map. */
export const VALLEY_PATH = smooth(whole, 0, whole.length - 1);
export const RIVER_DEPTH = 45;
const gone = [0];
for (let i = 1; i < RIVER_PATH.length; i++) gone.push(gone[i - 1] + RIVER_PATH[i].distanceTo(RIVER_PATH[i - 1]));
/** Metres from the mouth to the dam bowl. */
export const RIVER_LENGTH = gone[gone.length - 1];
/** The point `s` metres up from the mouth. For the ice wave, bots and the clock. */
export function riverAt(s: number, out = new Vector3()): Vector3 {
  let i = 1;
  while (i < gone.length - 1 && gone[i] < s) i++;
  return out.lerpVectors(RIVER_PATH[i - 1], RIVER_PATH[i], Math.max(0, Math.min(1, (s - gone[i - 1]) / (gone[i] - gone[i - 1]))));
}
/** Two rail bridges and the ice arch: the point of RIVER_PATH each one crosses, and its clear height over the ice. */
export const CROSSINGS = [
  { id: 'bridge-1', at: 19, clear: 72 },
  { id: 'ice-arch', at: 47, clear: 70 },
  { id: 'bridge-2', at: 68, clear: 72 },
];

/* --------------------------------------------------------------- the dam */
/** Kessa Dam closes the gorge at the end of the river. Faces down the river, toward +Z. Structure 'dam'. The frozen lake is part of it and drops when the middle goes. */
export const DAM = { x: 420, z: -5200, yaw: 0, span: 300, top: 235, base: 112 };
/** The wall is separate columns side by side. Break one low down and all of it falls. For breaking it one by one: x = DAM.x + i * pitch, i from -half to half. */
export const DAM_COLUMNS = { half: 8, pitch: 18, lakeTop: 224 };
/** Where the face of column i is at height y, for aiming a boom at it. */
export const damFace = (i: number, y: number) => v(DAM.x + i * DAM_COLUMNS.pitch, y, DAM.z + (i * i * 26) / 64 + 17 - Math.max(0, Math.floor((y - DAM.base) / 15)) * 3);
/** The three places to break the wall, by column. Each end drains the lake a little; the middle column holds up all the ice. */
export const WALL = { west: -5, mid: 0, east: 5 };
/** What to aim at. The ends are weak at the foot. The turbine hall shields the foot of the middle, so there it is the gates, up on the crest between the guns. */
export const wallAim = (p: Part) => (p === 'mid' ? v(DAM.x, DAM.top, DAM.z - 9) : damFace(WALL[p], DAM.base + 27).add(v(0, 0, 2)));
export type Part = keyof typeof WALL;
/** Turbine hall at the foot of the dam. Structure 'hall'. The flood is meant to drown it. */
export const HALL = { x: 420, z: -5124, yaw: 0, roof: 34 };
/** The jammer's mast, beside the hall and clear of both ends of the wall. */
export const JAMMER = { x: HALL.x + 64, z: HALL.z };
/** Open ground before the dam, big enough to circle in. */
export const BOWL = { x: 455, z: -4680, radius: 290 };
/** Guns on the rock at each end of the crest. Structures 'gun-1', 'gun-2'. */
export const GUNS = [v(228, 0, -5166), v(612, 0, -5166)];

/* ------------------------------------------------- the rims and the river */
/** A place on the ice `s` metres up from the mouth, 62 m off the middle. `side` 1 = right going up. */
function BARGE(s: number, side: 1 | -1): Vector3 {
  const a = riverAt(s - 20), b = riverAt(s + 20), len = Math.hypot(b.x - a.x, b.z - a.z);
  return v((a.x + b.x) / 2 - ((b.z - a.z) / len) * 62 * side, 0, (a.z + b.z) / 2 + ((b.x - a.x) / len) * 62 * side);
}
/** Relay dishes on the rims. Each one aims the gun barge below it: break the dish and that gun goes quiet. Structures 'radar-1' to 'radar-4'. */
export const RADARS = [v(620, 0, 900), v(-1150, 0, -1500), v(180, 0, -2700), v(900, 0, -3800)];
/** Gun barges frozen into the river, in the same order as the dishes that aim them, close in to one bank. Structures 'gun-3' to 'gun-6'. */
export const BARGES = [BARGE(2200, 1), BARGE(4900, -1), BARGE(6050, 1), BARGE(7450, -1)];

/* ------------------------------------------------------------- the coast */
/** Orrin, at the river mouth. Structures 'orrin-1' and up, 'church', 'pier', 'lighthouse'. */
export const ORRIN = { x: -470, z: 2360, radius: 190, ground: 9 };
/** Tern's lamp at the top of the lighthouse. y is the height above the sea. */
export const HARBOUR_LAMP = v(-255, 41, 2700);
/** The stranded fleet: ten groups of four boats. Structures 'boat-1' to 'boat-10', one per group. */
export const BOATS = [v(-210, 0, 7150), v(260, 0, 6900), v(-420, 0, 6350), v(150, 0, 6100), v(520, 0, 5700), v(-190, 0, 5350), v(330, 0, 4950), v(-520, 0, 4700), v(110, 0, 4350), v(-240, 0, 3850)];

export const STRIKE_LEVEL: LevelSpec = { map: 'snow', seed: 41, route: RIVER_PATH, routeWidth: 95 };
