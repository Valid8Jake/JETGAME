import type { JetState } from '@/contracts';
import type { RouteOptions, RoutePoint } from './route';
export type Order =
  /** Work it out: fight enemies in sight, else follow the level's route, else patrol. The default. */
  | { do: 'free' }
  /** Fly through these points. `top` is a speed limit, m/s. Fights nobody. */
  | ({ do: 'route'; points: RoutePoint[]; top?: number } & RouteOptions)
  /** Fly with a jet: cover it, take on whoever threatens it, come back. `side` 1 right, -1 left. `quiet` = formation only. */
  | { do: 'wing'; leader: string; side?: 1 | -1; quiet?: boolean }
  /** Go for one jet or ground target, by id. Falls back to 'free' once it is dead. */
  | { do: 'attack'; target: string }
  /** Hold the laser on a ground target for someone else's bomb, circling it. */
  | { do: 'mark'; target: string }
  /** Circle a place until something turns up. `radius` metres. */
  | { do: 'patrol'; at: Vector3Like; radius?: number }
  /** Fly straight and level, over the ground. */
  | { do: 'cruise' };
type Vector3Like = { x: number; y: number; z: number };
const orders = new WeakMap<JetState, Order>();
/** Tell a bot what to do. Works at any time; it starts on it at the next tick. Give it a new object to change its mind. */
export function giveOrder(jet: JetState, order: Order): void { orders.set(jet, order); }
const FREE: Order = { do: 'free' };
export const orderOf = (jet: JetState): Order => orders.get(jet) ?? FREE;
