import type { Action, App, Loadout, MatchSetup } from '@/contracts';
import { allPads, readPad } from '@/input';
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
  /** The player went back: the steps being unwound must not start up again. */
  left?: boolean;
}
const LIMIT = 20;
export const myLoadout = (app: App) => (app.profile.loadout = tidy(app.profile.loadout));
/** Tell the friend what is on the jet now. */
export function share(app: App, ready = false) { if (app.session.role !== 'solo') app.session.setReady(myLoadout(app), ready); }
function launch(app: App, p: Boarding) {
  if (p.away) return;
  p.away = true; app.profile.walked = true; app.save();
  const mine = myLoadout(app);
  guard(app);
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

const STEPS = new Set(['walkout', 'board', 'seat']);
const showing = () => (typeof document === 'undefined' ? undefined : [...document.querySelectorAll<HTMLElement>('#stage .screen')].pop()?.dataset.screen);
/** A match that will not load ends up at the menu. Say so where the player was, with a way to try again, instead of losing the flight. */
export function guard(app: App) {
  const from = Date.now();
  const look = () => {
    if (app.game) return;
    const now = showing();
    if (now === 'main') app.go('stuck');
    // Online the seat waits for the friend, so keep an eye on it for as long as it shows.
    else if (now === 'seat' || (now === undefined && Date.now() - from < 60000)) setTimeout(look, 100);
  };
  if (typeof document !== 'undefined') setTimeout(look);
}
/** Leave the way to the jet altogether, back to the screen it was opened from. One step at a time would lead round and round between seat, ladder and walk-out. */
export function abandon(app: App, p: Boarding) {
  if (p.seated || p.left) return;
  p.left = true;
  for (let i = 0; i < 6 && (i === 0 || STEPS.has(showing() ?? '')); i++) app.back();
}

/** Watches one action held on keys, mouse button on `el`, touch, or any controller, through the player's own bindings. */
export function holder(app: App, action: Action, el: HTMLElement) {
  const list = (d: 'mouse' | 'ps5' | 'dji') => { const row = app.profile.settings.bindings[d]?.air; return (row?.[action]?.some((b) => b && !b.hold) ? row[action]! : d === 'dji' && action === 'use' ? (row?.boost ?? []) : []).flatMap((b) => (b && !b.hold ? [b.code] : [])); };
  const down = new Set<string>();
  const kd = (e: KeyboardEvent) => {
    const press = document.activeElement === el && (e.code === 'Space' || e.code === 'Enter');
    if (press || list('mouse').includes(e.code)) { e.preventDefault(); down.add(e.code); }
  };
  const ku = (e: KeyboardEvent) => void down.delete(e.code), off = () => down.clear();
  const pd = (e: PointerEvent) => { e.preventDefault(); down.add('pointer'); }, pu = () => void down.delete('pointer');
  addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', off); el.addEventListener('pointerdown', pd); addEventListener('pointerup', pu); addEventListener('pointercancel', pu);
  return {
    held(): boolean {
      return down.size > 0 || allPads().some((g) => {
        const p = readPad(g);
        return list(p.kind === 'dji' ? 'dji' : 'ps5').some((c) => (c.startsWith('Axis') ? (p.axes[+c.slice(4, -1)] ?? 0) * (c.endsWith('-') ? -1 : 1) > 0.5 : p.down.has(c)));
      });
    },
    dispose() { removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('blur', off); removeEventListener('pointerup', pu); removeEventListener('pointercancel', pu); },
  };
}
/** Name of the button to hold. A DJI controller has no "use", so its boost button climbs in too. */
export const holdName = (app: App, a: 'use' | 'boost') => (app.input.active === 'touch' ? 'here' : app.input.prompt(app.input.active === 'dji' ? 'boost' : a));
/**
 * Escape on the way to the jet. Menus also send one for the controller's Back buttons, and those are flying buttons here:
 * Fire on a DJI, Circle beside the button you hold. So at the ladder and in the seat (`strict`) only the keyboard goes back.
 */
export function onEscape(app: App, f: () => void, strict = false): () => void {
  const k = (e: KeyboardEvent) => {
    if (e.code !== 'Escape' || e.defaultPrevented) return;
    e.preventDefault();
    if ((e as unknown as { nav?: boolean }).nav && (strict || app.input.active === 'dji')) return;
    f();
  };
  addEventListener('keydown', k);
  return () => removeEventListener('keydown', k);
}
