import type { DeviceId } from '@/contracts';
import { type DjiMap, readDji } from './dji';
import { extras } from './extras';
import { shape, shapeStick } from './reader';
/** Plugged-in controllers, read through the browser's Gamepad API. */
export const allPads = (): Gamepad[] => { try { return (navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p?.connected); } catch { return []; } };
const SONY = /054c|dualsense|dualshock|playstation|wireless controller/i;
export const cleanName = (id: string) => id.replace(/\(.*?(vendor|standard).*?\)/i, '').replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, '').trim() || 'Controller';
export function kindOf(p: Gamepad): Exclude<DeviceId, 'mouse' | 'touch'> {
  if (extras.dji[p.id] || /dji/i.test(p.id) || p.mapping !== 'standard') return 'dji';
  return SONY.test(p.id) ? 'ps5' : 'pad';
}
export interface PadState { pad: Gamepad; kind: 'ps5' | 'pad' | 'dji'; down: Set<string>; /** Shaped, and in standard order. */ axes: number[]; /** For walking: round dead zone, no curve. */ flat: number[]; /** Before the dead zone. */ raw: number[]; map: DjiMap | null }
const DEAD = 0.1, SIDE_DEAD = 0.25, DJI_DEAD = 0.18;
export function readPad(p: Gamepad): PadState {
  const kind = kindOf(p), map = kind === 'dji' ? (extras.dji[p.id] ?? null) : null, down = new Set<string>();
  p.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.4) down.add(`Pad${i}`); });
  let raw: number[];
  if (kind === 'dji') {
    const sticks = map?.axes.map((a) => a.i) ?? [];
    raw = map ? [...readDji(map, p.axes), ...p.axes.map((v, i) => (sticks.includes(i) ? 0 : v))] : [0, 0, 0, 0];
  } else {
    raw = [0, 1, 2, 3].map((i) => p.axes[i] ?? 0);
    if (extras.swapSticks) raw = [raw[2], raw[3], raw[0], raw[1]];
  }
  // Steering is one round stick. The other keeps its two directions apart, so a push for speed does not lean on the rudder.
  const axes = kind === 'dji' ? raw.map((v) => shape(v, DJI_DEAD)) : [shape(raw[0], SIDE_DEAD), shape(raw[1], DEAD), ...shapeStick(raw[2], raw[3], DEAD)];
  const dead = kind === 'dji' ? DJI_DEAD : DEAD;
  return { pad: p, kind, down, map, raw, axes, flat: [...shapeStick(raw[0], raw[1], dead, 1), ...shapeStick(raw[2], raw[3], dead, 1), ...axes.slice(4)] };
}
