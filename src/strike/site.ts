import { Vector3 } from 'three';
import type { LevelSpec } from '@/contracts';
/** Where everything in the strike mission is. The map builder and the mission builder both read this and neither moves it alone. */
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** Bow points along yaw 0, which is -Z, toward the coast. Deck is 24 m above the sea. */
export const CARRIER = { x: 0, z: 8200, yaw: 0, deck: 24, length: 330, width: 78 };
/** Up the frozen river. y is the height to fly; the riverbed lies about 45 m under it. */
export const RIVER = [v(0, 60, 2600), v(-380, 66, 1500), v(420, 78, 300), v(-260, 92, -900), v(-900, 108, -2000), v(-180, 126, -3100), v(560, 146, -4100), v(420, 160, -5000)];
/** Kessa Dam closes the gorge at the end of the river. Faces down the river, toward +Z. */
export const DAM = { x: 420, z: -5200, yaw: 0, span: 300, top: 235, base: 112 };
/** Turbine hall at the foot of the dam: the target. */
export const HALL = { x: 420, z: -5130, yaw: 0 };
/** Search radars on the rims. They only see jets above RADAR_FLOOR metres over the river. */
export const RADARS = [v(620, 0, 900), v(-1150, 0, -1500), v(180, 0, -2700), v(900, 0, -3800)];
export const RADAR_FLOOR = 90;
export const STRIKE_LEVEL: LevelSpec = { map: 'snow', seed: 41, route: RIVER, routeWidth: 95 };
