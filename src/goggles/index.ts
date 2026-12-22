import type { App, Goggles } from '@/contracts';
/** Stand-in until chunk 18 lands: no goggles, looking straight ahead. */
export function createGoggles(_app: App): Goggles {
  return { on: false, steady: false, pose: { live: false, yaw: 0, pitch: 0, roll: 0 }, recentre() {} };
}
