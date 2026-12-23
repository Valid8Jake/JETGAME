import type { HeadPose } from '@/contracts';
import { clamp } from '@/core/math';
import { DEG } from '@/core/units';
/** What the goggles send, in degrees: + yaw turns right, + pitch looks up, + roll tips right. */
export interface HeadSample { yaw: number; pitch: number; roll: number }
export interface HeadFlips { flipTurn: boolean; flipTilt: boolean }
/** No data for this long counts as gone, ms. */
export const STALE = 500;
/** Coming back takes this long, ms, so the view never jumps. */
const RETURN = 300;
/** A longer gap between ticks than this means the page itself stood still, not the goggles, ms. */
const STALL = 250;
const wrap = (d: number) => d - 360 * Math.round(d / 360);

/** Turns raw goggles angles into the camera's: measured from the last re-centre, in radians, with the game's signs. */
export class Head {
  readonly pose: HeadPose = { live: false, yaw: 0, pitch: 0, roll: 0 };
  private centre: HeadSample | null = null;
  private last: HeadSample | null = null;
  private at = -Infinity;
  private since = -Infinity;
  private ticked = Infinity;
  constructor(private flips: HeadFlips) {}
  /** The next sample becomes straight ahead. */
  recentre() { this.centre = null; }
  /** Nobody listens any more: the view may ease back to the front. */
  stop() { this.last = this.centre = null; this.pose.live = false; }
  feed(s: HeadSample, now: number) {
    if (![s.yaw, s.pitch, s.roll].every(Number.isFinite)) return;
    if (!this.pose.live) this.since = now;
    this.at = this.ticked = now; this.last = s; this.centre ??= { ...s };
    this.tick(now);
  }
  /** Call often: notices when the goggles go quiet. */
  tick(now: number) {
    // A slow level load must not swing the view to the front and back.
    if (now - this.ticked > STALL) this.at += now - this.ticked;
    this.ticked = now;
    const { pose, last, centre } = this;
    pose.live = !!last && !!centre && now - this.at <= STALE;
    if (!pose.live) return;
    const k = this.since === -Infinity ? 1 : clamp((now - this.since) / RETURN, 0, 1), turn = this.flips.flipTurn ? 1 : -1, tilt = this.flips.flipTilt ? 1 : -1;
    pose.yaw = clamp(wrap(last!.yaw - centre!.yaw) * turn, -150, 150) * DEG * k;
    pose.pitch = clamp(wrap(last!.pitch - centre!.pitch), -85, 85) * DEG * k;
    pose.roll = clamp(wrap(last!.roll - centre!.roll) * tilt, -60, 60) * DEG * k;
  }
}
