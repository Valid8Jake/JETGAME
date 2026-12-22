import type { App, Loadout, MatchSetup } from '@/contracts';
import { tidy } from './sets';
export const myLoadout = (app: App) => (app.profile.loadout = tidy(app.profile.loadout));
/** Straight into the air. If the level will not load, say so with a way to try again, instead of dropping the player at the menu. */
export function fly(app: App, setup?: MatchSetup) {
  app.save();
  void start(app, () => app.play(setup ?? { mode: 'free', map: 'islands', seed: 7, me: 'p1', players: [{ id: 'p1', team: 'blue', loadout: myLoadout(app), bot: false }] }));
}
/**
 * How a mode asks for the loadout before a flight: the mode gives the match for whatever ends up on the jet.
 * `note` may say what the mode will change, such as a bomb it cannot do without. The button that flies is highlighted, so the last loadout is one press away.
 */
export interface Outfit { setup(mine: Loadout): MatchSetup; note?(mine: Loadout): string | null }
export const outfit = (app: App, o: Outfit) => app.go('hangar', { ...o });
/** The same match once more, from the screen that said it would not load. */
export const retry = (app: App) => void start(app, async () => app.restart());
async function start(app: App, go: () => Promise<void>) { await go(); if (!app.game) app.go('stuck'); }
/** Escape in the hangar. Menus also send one for a controller's Back button, which on a DJI is its trigger, so that one is ignored. */
export function onEscape(app: App, f: () => void): () => void {
  const k = (e: KeyboardEvent) => {
    if (e.code !== 'Escape' || e.defaultPrevented) return;
    e.preventDefault();
    if ((e as unknown as { nav?: boolean }).nav && app.input.active === 'dji') return;
    f();
  };
  addEventListener('keydown', k);
  return () => removeEventListener('keydown', k);
}
