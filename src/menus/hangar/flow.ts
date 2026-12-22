import type { Action, App, Loadout, MatchSetup } from '@/contracts';
import { tidy, withLoadouts } from './sets';
/**
 * How a mode uses the walk-out: `app.go('walkout', { setup, done })`.
 * `done(loadout)` is called once, when the player is seated; the mode then starts the match. Without `done`, app.play is called here.
 * With no setup at all (Hangar, Get in) it ends in free flight. The same params object travels walkout, board, seat.
 */
export interface Boarding {
  setup?: MatchSetup; done?: (l: Loadout) => void;
  /** When someone was first ready, and whether this player is seated. Kept here so it outlives each screen. */
  first?: number; seated?: boolean; away?: boolean;
}
const LIMIT = 20;
export const myLoadout = (app: App) => (app.profile.loadout = tidy(app.profile.loadout));
/** Tell the friend what is on the jet now. */
export function share(app: App, ready = false) { if (app.session.role !== 'solo') app.session.setReady(myLoadout(app), ready); }
function launch(app: App, p: Boarding) {
  if (p.away) return;
  p.away = true; app.profile.walked = true; app.save();
  const mine = myLoadout(app);
  if (p.done) { p.done(mine); return; }
  if (!p.setup) { void app.play({ mode: 'free', map: 'islands', seed: 7, me: 'p1', players: [{ id: 'p1', team: 'blue', loadout: mine, bot: false }] }); return; }
  const mate = app.session.mate;
  void app.play(withLoadouts(p.setup, { [p.setup.me]: mine, ...(mate ? { [mate.id]: mate.loadout } : {}) }));
}
const online = (app: App, p: Boarding) => !!p.setup && !p.done && app.session.role !== 'solo' && app.session.state === 'connected' && !!app.session.mate;
/** The player is in the seat with engines running. */
export function seated(app: App, p: Boarding) {
  if (p.seated) return;
  p.seated = true;
  if (online(app, p)) { share(app, true); watch(app, p); } else launch(app, p);
}
/** Call every frame on the way to the jet. Starts when both are in, or 20 s after the first. Returns seconds left once someone is ready. */
export function watch(app: App, p: Boarding, now = performance.now()): number | null {
  if (p.away) return null;
  if (!online(app, p)) { if (p.seated) launch(app, p); return null; }
  const mate = app.session.mate!.ready;
  if (!mate && !p.seated) { p.first = undefined; return null; }
  p.first ??= now;
  const left = LIMIT - (now - p.first) / 1000;
  if ((mate && p.seated) || left <= 0) launch(app, p);
  return Math.max(0, Math.ceil(left));
}

/** Watches one action held on keys, mouse button on `el`, touch, or a pad, through the player's own bindings. */
export function holder(app: App, action: Action, el: HTMLElement) {
  const codes = (d: 'mouse' | 'ps5' | 'pad') => (app.profile.settings.bindings[d]?.air[action] ?? []).flatMap((b) => (b ? [b.code] : []));
  const down = new Set<string>();
  const kd = (e: KeyboardEvent) => {
    const press = document.activeElement === el && (e.code === 'Space' || e.code === 'Enter');
    if (press || codes('mouse').includes(e.code)) { e.preventDefault(); down.add(e.code); }
  };
  const ku = (e: KeyboardEvent) => void down.delete(e.code), off = () => down.clear();
  const pd = (e: PointerEvent) => { e.preventDefault(); down.add('pointer'); }, pu = () => void down.delete('pointer');
  addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', off); el.addEventListener('pointerdown', pd); addEventListener('pointerup', pu); addEventListener('pointercancel', pu);
  return {
    held(): boolean {
      if (down.size) return true;
      const pad = navigator.getGamepads?.().find((g) => g?.connected);
      return !!pad && [...codes('ps5'), ...codes('pad')].some((c) => c.startsWith('Pad') && (pad.buttons[+c.slice(3)]?.value ?? 0) > 0.4);
    },
    dispose() { removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('blur', off); removeEventListener('pointerup', pu); removeEventListener('pointercancel', pu); },
  };
}
export function onEscape(f: () => void): () => void {
  const k = (e: KeyboardEvent) => { if (e.code === 'Escape' && !e.defaultPrevented) { e.preventDefault(); f(); } };
  addEventListener('keydown', k);
  return () => removeEventListener('keydown', k);
}
