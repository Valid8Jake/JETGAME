import type { FootInput } from '@/contracts';
import { clamp, damp, smoothstep, Vector3 } from '@/core/math';
import { DEG } from '@/core/units';
/**
 * Looking round. A mouse turns exactly as far as it moves. A stick sets a turning speed that starts and stops softly,
 * is slow and fine near the middle, and gathers pace when held at the edge. Nothing ever swings back to the middle.
 */
export const STICK = { yaw: 175 * DEG, pitch: 105 * DEG, curve: 1.9, extra: 0.65, build: 0.45, start: 16, stop: 26 };
/** Someone worth helping the aim onto: middle of the chest. */
export interface Mark { id: string; pos: Vector3; size: number }
export interface Look { yaw: number; pitch: number; rx: number; ry: number; held: number; mark: { id: string; yaw: number; pitch: number } | null; pull: number; aimed: boolean }
export const newLook = (yaw = 0): Look => ({ yaw, pitch: 0, rx: 0, ry: 0, held: 0, mark: null, pull: 0, aimed: false });
export const wrap = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
const bearing = (eye: Vector3, p: Vector3) => { const x = p.x - eye.x, y = p.y - eye.y, z = p.z - eye.z, d = Math.hypot(x, z); return { yaw: Math.atan2(-x, -z), pitch: Math.atan2(y, d), dist: Math.hypot(d, y) }; };
export type LookIn = Pick<FootInput, 'lookX' | 'lookY' | 'stickX' | 'stickY' | 'moveX' | 'moveY'>;
/**
 * `zoom` 0..1 is how far the sights are up, `help` the aim help setting. Help only ever works with a stick or thumb:
 * the view slows over a guard, keeps up a little as either of you moves, and closes a small gap as the sights come up.
 */
export function stepLook(l: Look, i: LookIn, eye: Vector3, zoom: number, help: 0 | 1 | 2, marks: Mark[], dt: number) {
  const push = Math.min(1, Math.hypot(i.stickX, i.stickY)), stick = push > 0 || Math.hypot(l.rx, l.ry) > 0.01;
  let best: Mark | null = null, off = Infinity, at = { yaw: 0, pitch: 0, dist: 1 };
  if (help) for (const m of marks) {
    const b = bearing(eye, m.pos);
    if (b.dist > 90 || b.dist < 0.6) continue;
    // Measured in body widths, so near and far feel alike.
    const o = Math.hypot(wrap(b.yaw - l.yaw) * Math.cos(l.pitch), b.pitch - l.pitch) / Math.max(m.size / b.dist, 0.7 * DEG);
    if (o < off) { off = o; best = m; at = b; }
  }
  const k = [0, 0.6, 1][help], close = best ? smoothstep(3.2, 1, off) : 0;

  // The stick: a round curve, so slanted pushes are not faster or stickier than straight ones.
  l.held = push > 0.96 ? Math.min(1, l.held + dt / STICK.build) : Math.max(0, l.held - dt / 0.12);
  const fine = (1 - 0.45 * zoom) * (1 - 0.5 * k * close), g = push > 0 ? (push ** STICK.curve / push) * fine : 0;
  const wx = i.stickX * g * STICK.yaw * (1 + STICK.extra * l.held * (1 - zoom)), wy = i.stickY * g * STICK.pitch;
  const rate = (now: number, want: number) => (Math.abs(want) < Math.abs(now) ? STICK.stop : STICK.start);
  l.rx = damp(l.rx, wx, rate(l.rx, wx), dt); l.ry = damp(l.ry, wy, rate(l.ry, wy), dt);
  if (!push && Math.hypot(l.rx, l.ry) < 0.004) l.rx = l.ry = 0;
  const still = 1 - 0.35 * zoom;
  l.yaw -= l.rx * dt + i.lookX * still; l.pitch += l.ry * dt + i.lookY * still;

  const busy = stick || Math.hypot(i.moveX, i.moveY) > 0.15, hands = !i.lookX && !i.lookY && busy;
  if (best && l.mark?.id === best.id && hands && off < 2.6) {
    l.yaw += clamp(wrap(at.yaw - l.mark.yaw), -0.05, 0.05) * 0.45 * k; l.pitch += clamp(at.pitch - l.mark.pitch, -0.05, 0.05) * 0.45 * k;
  }
  l.mark = best ? { id: best.id, yaw: at.yaw, pitch: at.pitch } : null;
  // Sights coming up on someone nearly under them: ease across the last few degrees.
  if (zoom > 0.05 && !l.aimed) { l.aimed = true; l.pull = 0.2; } else if (zoom < 0.02) l.aimed = false;
  if (l.pull > 0) {
    l.pull -= dt;
    const dy = wrap(at.yaw - l.yaw), dp = at.pitch - l.pitch;
    if (best && stick && Math.hypot(dy, dp) < 4 * k * DEG) { const e = 1 - Math.exp(-13 * dt); l.yaw += dy * e; l.pitch += dp * e; }
  }
  l.yaw = wrap(l.yaw); l.pitch = clamp(l.pitch, -85 * DEG, 85 * DEG);
}
