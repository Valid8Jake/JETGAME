import type { Action, Binding, DeviceId, Profile, Settings } from '@/contracts';
import { WEAPONS } from '@/combat/weapons';
import { SPECS } from '@/flight/specs';
import { clash } from '@/input/codes';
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
const OPTIONS: Partial<Record<keyof Settings, readonly unknown[]>> = {
  difficulty: ['easy', 'normal', 'ace'], aimHelp: [0, 1, 2], missileCam: ['off', 'corner', 'full'], walk: ['always', 'first', 'skip'], pixels: ['chunky', 'fine'], fps: [0, 60, 120],
  flash: ['soft', 'full'], palette: ['normal', 'cb'], hudSize: [0, 1, 2],
};
const level = (v: unknown, normal: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(10, Math.round(v))) : normal);
const isSlot = (b: unknown): b is Binding | null => b === null || (typeof (b as Binding)?.code === 'string' && (b as Binding).code.length > 0);
/** Takes each setting on its own, so one bad value never costs the rest. */
export function cleanSettings(raw: unknown): Settings {
  const d = defaultSettings(), p = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>, out = d as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(p)) {
    const key = k as keyof Settings;
    if (OPTIONS[key]?.includes(v) || (typeof v === 'boolean' && typeof d[key] === 'boolean')) out[k] = v;
  }
  d.shake = level(p.shake, d.shake);
  for (const k of Object.keys(d.volume)) d.volume[k] = level(p.volume?.[k], d.volume[k]);
  for (const dev of Object.keys(d.bindings) as DeviceId[]) for (const where of ['air', 'foot'] as const) {
    const saved = p.bindings?.[dev]?.[where];
    if (!saved || typeof saved !== 'object') continue;
    // The grenade used to sit on weapon 3.
    if (where === 'foot' && Array.isArray(saved.station3) && !saved.grenade) { const [a, b] = saved.station3; if (a?.code !== 'Digit3') saved.grenade = [a ?? null, b?.code === 'Digit3' ? null : b ?? null]; delete saved.station3; }
    // Actions added since it was saved keep their default.
    for (const [a, s] of Object.entries(saved)) if (Array.isArray(s) && s.length === 2 && s.every(isSlot)) d.bindings[dev][where][a as Action] = [s[0], s[1]];
    // Unless the player already gave that key another job.
    const row = d.bindings[dev][where];
    for (const [a, s] of Object.entries(row) as [Action, [Binding | null, Binding | null]][]) if (!(a in saved)) for (const i of [0, 1] as const) if (s[i] && clash(row, a, s[i])) s[i] = null;
  }
  return d;
}
/** Broken or old data never blocks the game: anything unreadable falls back to the default. */
export function loadProfile(): Profile {
  const d = defaultProfile();
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Profile> | null;
    if (p?.v !== 1) return d;
    const l = p.loadout, ok = !!l && SPECS[l.jet]?.stage1 && Array.isArray(l.stations) && l.stations.length === 4 && l.stations.every((w) => Object.hasOwn(WEAPONS, w)) && Object.hasOwn(SPECS, l.jet);
    return {
      ...d, ...p, v: 1, callsign: typeof p.callsign === 'string' && p.callsign.trim() ? p.callsign : d.callsign, walked: p.walked === true,
      trials: Object.fromEntries(Object.entries(p.trials && typeof p.trials === 'object' ? p.trials : {}).filter(([, r]) => r && Object.hasOwn(SPECS, r.jet) && Number.isFinite(r.best))), loadout: ok ? { ...d.loadout, ...l, callsign: typeof l.callsign === 'string' ? l.callsign : d.loadout.callsign, skin: { ...d.loadout.skin, ...l.skin } } : d.loadout, settings: cleanSettings(p.settings),
    };
  } catch { return d; }
}
export function saveProfile(p: Profile) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private window: play on without saving */ }
}
