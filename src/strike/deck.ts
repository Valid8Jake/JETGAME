/** Off the catapult and back on to the wires. While a jet is on the deck these poses replace flight. */
import { Quaternion, Vector3 } from 'three';
import type { JetState } from '@/contracts';
import { clamp, forwardOf, upOf, lerp, lookQuat, smoothstep } from '@/core/math';
import { standHeight } from '@/jets';
import { lined, onStrip, stripAt } from './route';
import { CARRIER, CATAPULTS, LANDING, WIRES } from './site';

/** Middle of a jet above the sea when it stands on the deck. */
const stand = (j: JetState) => CARRIER.deck + standHeight(j.loadout.jet);
export const HOLD = 4.2, SHOVE = 1.9, OFF_SPEED = 125;
const ahead = lookQuat(new Vector3(0, 0, -1)), up = lookQuat(new Vector3(0, 0.12, -1)), strip = lookQuat(new Vector3(-Math.sin(LANDING.yaw), 0, -Math.cos(LANDING.yaw)));
const f = new Vector3();

function place(j: JetState, x: number, y: number, z: number, q: Quaternion, speed: number) {
  j.pos.set(x, y, z); j.quat.copy(q); j.speed = speed;
  forwardOf(q, j.vel).multiplyScalar(speed);
  j.g = 1; j.cobra = 0;
}
export const catapult = (index: number) => { const c = CATAPULTS[index % CATAPULTS.length]; return new Vector3(c.x, CARRIER.deck + 2.4, c.z); };
/** Runs one jet's launch. True once it has left the bow and flies by itself. */
export function launch(j: JetState, index: number, t: number): boolean {
  const c = CATAPULTS[index % CATAPULTS.length], k = clamp((t - HOLD) / SHOVE, 0, 1);
  if (t >= HOLD + SHOVE) { place(j, c.x, stand(j) + 0.5, CARRIER.z - CARRIER.length / 2 - 4, up, OFF_SPEED); j.onDeck = false; j.gear = false; j.boost = 100; return true; }
  j.onDeck = j.gear = true;
  place(j, c.x, stand(j), lerp(c.z, c.endZ, k * k), ahead, k * OFF_SPEED);
  return false;
}

export interface Trap { t: number; wire: number; on: number; side: number; y: number; v: number; q: Quaternion }
export const FAST = 150, STOP = 1.9;
/** Over the wires, low, straight and slow enough? Returns the wire caught, 1 to 4, or 0. Generous on purpose. */
export function wireAt(j: JetState): number {
  const { on, side } = onStrip(j.pos), high = j.pos.y - CARRIER.deck;
  if (on < -42 || on > 55 || high < -1 || high > 9 || Math.abs(side) > LANDING.halfWidth + 5) return 0;
  // The hook hangs under the jet, so it has to be the right way up.
  if (upOf(j.quat, f).y < 0.7) return 0;
  if (lined(forwardOf(j.quat, f)) < 0.86 || j.speed > FAST || j.vel.y > 6) return 0;
  // The hook skids on to the next wire along.
  const i = WIRES.findIndex((w) => -w >= on - 4);
  return i < 0 ? WIRES.length : i + 1;
}
export const startTrap = (j: JetState, wire: number): Trap => ({ ...onStrip(j.pos), t: 0, wire, y: j.pos.y, v: j.speed, q: j.quat.clone() });
/** Wheels down, hook tight, stop. `aside` pulls over when the middle is taken, `park` then rolls to the bow out of the way. */
export function holdTrap(j: JetState, k: Trap, dt: number, aside: boolean, park: boolean) {
  k.t += dt;
  const u = Math.min(1, k.t / STOP), run = Math.min(k.v * STOP * 0.5, 135 - k.on), p = stripAt(k.on + run * (1 - (1 - u) * (1 - u)), lerp(k.side, aside ? 17 : 0, smoothstep(0.15, STOP, k.t) * (aside ? 1 : 0.6)), lerp(k.y, stand(j), smoothstep(0, 0.22, u)));
  const move = park ? smoothstep(STOP + 0.8, STOP + 8, k.t) : 0;
  const q = k.q.clone().slerp(strip, smoothstep(0, 0.5, u)).slerp(ahead, smoothstep(0, 0.3, move));
  place(j, lerp(p.x, 14, move), p.y, lerp(p.z, CARRIER.z - CARRIER.length / 2 + 42, move), q, k.v * (1 - u));
  j.onDeck = true;
}
export const stopped = (j: JetState) => Math.abs(j.pos.x - CARRIER.x) < 42 && Math.abs(j.pos.z - CARRIER.z) < CARRIER.length / 2 && j.pos.y > CARRIER.deck && j.pos.y < CARRIER.deck + 5 && j.speed < 3;
/** Low over the ship and past the last wire. */
export const pastWires = (j: JetState) => { const { on, side } = onStrip(j.pos); return Math.abs(side) < 70 && on > 60 && on < 300 && j.pos.y < CARRIER.deck + 45; };
