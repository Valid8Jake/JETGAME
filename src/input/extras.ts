import { type DjiMap, isDjiMap } from './dji';
/** Controller choices that are not part of the shared Settings: kept on this device, next to the profile. */
export interface Extras {
  v: 1;
  /** Learned sticks, per controller name. */
  dji: Record<string, DjiMap>;
  /** How a PS5 or similar controller flies. 'stick': one stick banks and climbs like a real jet and stays where you put it. 'auto': it points the nose, the jet banks and levels itself, the other stick rolls. */
  padStyle: 'stick' | 'auto';
  swapSticks: boolean; vibrate: boolean;
  /** 1..10, 5 = normal. */
  padSpeed: number; mouseSpeed: number;
  /** Letting go of go and brake coasts instead of cruising. */
  coast: boolean;
  /** First-flight hints already followed. */
  taught: boolean;
  /** The same for the helicopter, which flies differently. */
  taughtHeli: boolean;
}
const KEY = 'low-level/input/1';
const fresh = (): Extras => ({ v: 1, dji: {}, padStyle: 'stick', swapSticks: false, vibrate: true, padSpeed: 5, mouseSpeed: 5, coast: false, taught: false, taughtHeli: false });
function load(): Extras {
  const d = fresh();
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Extras> | null;
    if (p?.v !== 1) return d;
    const yes = (k: 'swapSticks' | 'vibrate' | 'coast' | 'taught' | 'taughtHeli') => { if (typeof p[k] === 'boolean') d[k] = p[k]; };
    yes('swapSticks'); yes('vibrate'); yes('coast'); yes('taught'); yes('taughtHeli');
    if (p.padStyle === 'auto') d.padStyle = 'auto';
    for (const k of ['padSpeed', 'mouseSpeed'] as const) if (Number.isFinite(p[k])) d[k] = Math.max(1, Math.min(10, Math.round(p[k]!)));
    for (const [id, m] of Object.entries(p.dji ?? {})) if (isDjiMap(m)) d.dji[id] = m;
  } catch { /* unreadable: start from the defaults */ }
  return d;
}
export const extras: Extras = load();
export function saveExtras() { try { localStorage.setItem(KEY, JSON.stringify(extras)); } catch { /* private window */ } }
