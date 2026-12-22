import { Vector3 } from 'three';
import type { NewSoldier } from './types';
export const newSoldier: NewSoldier = ({ id, team, kind, at, local }) => ({
  id, team, kind, local, pos: new Vector3(at.x, at.y, at.z), yaw: at.yaw, pitch: 0, vel: new Vector3(), health: 100,
  weapon: 'rifle', ammo: 30, spare: 120, grenades: 2, charges: 1, crouch: false, aiming: false, alive: true, inside: null,
  mood: 0, down: 0, reload: 0, onGround: true, riding: null, viewPos: new Vector3(at.x, at.y, at.z), viewYaw: at.yaw,
});
