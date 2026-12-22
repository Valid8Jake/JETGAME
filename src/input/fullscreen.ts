/**
 * Full screen from a button or one key, anywhere in the game.
 * Browsers use Esc to leave full screen. Chrome and Edge let us keep Esc, so there it only pauses, and holding it leaves.
 * Everywhere else one Esc does both, and the way back into the match brings full screen back.
 */
export const FULL_KEY = 'KeyB';
type Keep = { keyboard?: { lock?(keys: string[]): Promise<void>; unlock?(): void } };
export interface Fullscreen {
  /** False on iPhones, which only allow it for video. */
  readonly can: boolean; readonly on: boolean;
  /** False if the browser said no, as it does for a press on a controller. */
  toggle(): Promise<boolean>;
  /** Just switched on purpose: the mouse may come loose for a moment, which must not count as pause. */
  readonly moving: boolean;
}
let mine = false, again = false, until = 0;
const enter = async () => {
  until = performance.now() + 900;
  try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { until = 0; return false; }
  mine = true; again = false;
  await (navigator as Keep).keyboard?.lock?.(['Escape']).catch(() => {});
  return true;
};
export const fullscreen: Fullscreen = {
  get can() { return !!document.fullscreenEnabled; },
  get on() { return !!document.fullscreenElement; },
  get moving() { return performance.now() < until; },
  async toggle() {
    if (!fullscreen.can) return false;
    if (!fullscreen.on) return enter();
    mine = again = false; until = performance.now() + 900;
    (navigator as Keep).keyboard?.unlock?.();
    try { await document.exitFullscreen(); return true; } catch { return false; }
  },
};
/** `taken` says the player gave the key another job, which then wins. `lost` runs when the browser ended full screen in the middle of a flight. */
export function wireFullscreen(o: { flying(): boolean; taken(): boolean; lost(): void }) {
  const key = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (e.code !== FULL_KEY || e.repeat || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName ?? '') || o.taken()) return;
    e.preventDefault(); void fullscreen.toggle();
  };
  const change = () => {
    if (fullscreen.on || !mine) return;
    mine = false;
    (navigator as Keep).keyboard?.unlock?.();
    if (o.flying()) { again = true; o.lost(); }
  };
  addEventListener('keydown', key); document.addEventListener('fullscreenchange', change);
  return {
    /** Call from the click that goes back to flying. */
    resume() { if (again && !fullscreen.on) void enter(); again = false; },
    dispose() { removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', change); },
  };
}
