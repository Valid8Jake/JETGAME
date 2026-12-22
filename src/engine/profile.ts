import type { Profile, Settings } from '@/contracts';
import { defaultBindings } from '@/input/defaults';
import { SKINS } from '@/jets/skins';
const KEY = 'low-level/1';
export const defaultSettings = (): Settings => ({
  v: 1, difficulty: 'normal', aimHelp: 1, missileCam: 'corner', killSlow: true, invertY: false, autoLevel: true, walk: 'always', hints: true,
  volume: { all: 8, kills: 10, guns: 8, engines: 7, warnings: 8, radio: 8, menus: 6, music: 5 },
  pixels: 'fine', fps: 0, shake: 7, flash: 'full', palette: 'normal', hudSize: 1, subtitles: true, speedLines: true, bindings: defaultBindings(),
});
export const defaultProfile = (): Profile => ({
  v: 1, callsign: 'Player 1', walked: false, trials: {}, settings: defaultSettings(),
  loadout: { jet: 'f22', skin: { ...SKINS.splinter }, callsign: 'Player 1', stations: ['heat', 'radar', 'heat', 'laser'] },
});
/** Broken or old data never blocks the game: anything unreadable falls back to the default. */
export function loadProfile(): Profile {
  const d = defaultProfile();
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Profile | null;
    if (p?.v !== 1) return d;
    return { ...d, ...p, loadout: { ...d.loadout, ...p.loadout }, settings: { ...d.settings, ...p.settings, volume: { ...d.settings.volume, ...p.settings?.volume }, bindings: { ...d.settings.bindings, ...p.settings?.bindings } } };
  } catch { return d; }
}
export function saveProfile(p: Profile) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private window: play on without saving */ }
}
