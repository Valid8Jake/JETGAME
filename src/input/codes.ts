import type { Action, Binding, Bindings, DeviceId } from '@/contracts';
/** Names for keys and buttons, and the rules for changing a binding. No DOM in here, so tests can run it. */
export type Slots = [Binding | null, Binding | null];
export type Row = Bindings[DeviceId]['air'];
export type Where = 'air' | 'foot';

export const AIR_ACTIONS: [Action, string][] = [
  ['go', 'Go'], ['brake', 'Brake'], ['rollLeft', 'Roll left'], ['rollRight', 'Roll right'], ['boost', 'Boost'], ['gun', 'Gun'], ['fire', 'Fire weapon'], ['swap', 'Next weapon'],
  ['flare', 'Flares'], ['view', 'Change view'], ['lookBehind', 'Look behind'], ['lookTarget', 'See target'], ['missileCam', 'Missile cam'], ['level', 'Level out'], ['use', 'Get in, laser'], ['pause', 'Pause'],
];
/** station3 is the grenade on foot: stations 1 to 4 are rifle, pistol, grenade, charge there. */
export const FOOT_ACTIONS: [Action, string][] = [
  ['go', 'Forward'], ['brake', 'Back'], ['rollLeft', 'Step left'], ['rollRight', 'Step right'], ['shoot', 'Shoot'], ['aim', 'Aim'], ['reload', 'Reload'], ['swap', 'Next weapon'],
  ['station3', 'Grenade'], ['sprint', 'Sprint'], ['crouch', 'Crouch'], ['jump', 'Jump'], ['use', 'Use, breach'], ['pause', 'Pause'],
];
const HIDDEN: Partial<Record<Action, string>> = { station1: 'Weapon 1', station2: 'Weapon 2', station3: 'Weapon 3', station4: 'Weapon 4', recentre: 'Centre view', aimX: 'Turn', aimY: 'Climb and dive' };
const FOOT_HIDDEN: Partial<Record<Action, string>> = { station1: 'Rifle', station2: 'Pistol', station4: 'Charge', aimX: 'Look', aimY: 'Look up and down' };
export const actionName = (a: Action, where: Where = 'air') =>
  (where === 'air' ? AIR_ACTIONS : FOOT_ACTIONS).find(([k]) => k === a)?.[1] ?? (where === 'foot' ? FOOT_HIDDEN[a] : undefined) ?? HIDDEN[a] ?? a;
/** Can be moved but never left empty. */
const NEEDED: Action[] = ['go', 'brake', 'gun', 'fire', 'shoot', 'pause'];

const KEYS: Record<string, string> = {
  Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Side click 1', Mouse4: 'Side click 2', WheelUp: 'Wheel up', WheelDown: 'Wheel down',
  ShiftLeft: 'Shift', ShiftRight: 'Right Shift', Escape: 'Esc', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
  Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', CapsLock: 'Caps Lock', PageUp: 'Page up', PageDown: 'Page down',
};
const PS5 = ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'PS button', 'Touchpad'];
const XBOX = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Left stick click', 'Right stick click', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Home'];
const AXES: Record<string, string> = {
  'Axis0-': 'Left stick left', 'Axis0+': 'Left stick right', 'Axis1-': 'Left stick up', 'Axis1+': 'Left stick down',
  'Axis2-': 'Right stick left', 'Axis2+': 'Right stick right', 'Axis3-': 'Right stick up', 'Axis3+': 'Right stick down',
};
/** Letters as printed on this keyboard, filled in by the hub where the browser can tell us. */
export const printed = new Map<string, string>();
export function codeName(b: Binding | null | undefined, device: DeviceId): string {
  if (!b) return 'Not set';
  const c = b.code;
  let n: string;
  if (c.startsWith('Pad')) { const i = +c.slice(3); n = (device === 'ps5' ? PS5[i] : device === 'pad' ? XBOX[i] : undefined) ?? `Button ${i + 1}`; }
  else if (c.startsWith('Axis')) n = AXES[c] ?? `Switch ${+c.slice(4, -1) - 3}${c.endsWith('-') ? ' back' : ''}`;
  else n = KEYS[c] ?? printed.get(c)?.toUpperCase() ?? c.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Pad ');
  return b.hold ? `Hold ${n}` : n;
}
/** The browser keeps these for itself. */
export const cannotBind = (code: string) => /^(Tab|Control|Alt|Meta|OS|ContextMenu|F\d+$)/.test(code);

export const same = (a: Binding | null | undefined, b: Binding | null | undefined) => !!a && !!b && a.code === b.code && !!a.hold === !!b.hold;
/** Who else has this key, or null. */
export function clash(row: Row, a: Action, b: Binding): { action: Action; slot: 0 | 1 } | null {
  for (const [k, s] of Object.entries(row) as [Action, Slots][]) if (k !== a) for (const i of [0, 1] as const) if (same(s?.[i], b)) return { action: k, slot: i };
  return null;
}
const put = (row: Row, a: Action, slot: 0 | 1, b: Binding | null) => { const s: Slots = [...(row[a] ?? [null, null])] as Slots; s[slot] = b; row[a] = s; };
/** Sets a free key. The same key in both slots of one action just moves over. */
export function setBinding(row: Row, a: Action, slot: 0 | 1, b: Binding) {
  const other = (1 - slot) as 0 | 1;
  if (same(row[a]?.[other], b)) put(row, a, other, row[a]?.[slot] ?? null);
  put(row, a, slot, b);
}
/** Gives the other action what this one had. False, and nothing changed, if that would leave a needed action empty. */
export function swapBinding(row: Row, a: Action, slot: 0 | 1, b: Binding): boolean {
  const c = clash(row, a, b);
  if (!c) { setBinding(row, a, slot, b); return true; }
  const mine = row[a]?.[slot] ?? null;
  if (!mine && NEEDED.includes(c.action) && !row[c.action]?.[(1 - c.slot) as 0 | 1]) return false;
  put(row, c.action, c.slot, mine); put(row, a, slot, b);
  return true;
}
/** False if the action must always have something. */
export function clearBinding(row: Row, a: Action, slot: 0 | 1): boolean {
  if (NEEDED.includes(a) && !row[a]?.[(1 - slot) as 0 | 1]) return false;
  put(row, a, slot, null);
  return true;
}
/** Puts one action back to normal, taking its keys back from whoever has them now. False if that would leave a needed action empty. */
export function resetBinding(row: Row, a: Action, normal: Row): boolean {
  const next = structuredClone(row), want = structuredClone(normal[a] ?? [null, null]) as Slots;
  next[a] = [null, null];
  for (const i of [0, 1] as const) {
    const w = want[i];
    if (!w) continue;
    const c = clash(next, a, w);
    if (c) { if (NEEDED.includes(c.action) && !next[c.action]?.[(1 - c.slot) as 0 | 1]) return false; put(next, c.action, c.slot, null); }
    put(next, a, i, w);
  }
  Object.assign(row, next);
  return true;
}
/** What a key does, for the control pictures. */
export function jobsOf(row: Row, code: string, where: Where): { tap: string; hold: string } {
  const out = { tap: '', hold: '' };
  for (const [k, s] of Object.entries(row) as [Action, Slots][]) for (const b of s ?? []) if (b?.code === code) { const f = b.hold ? 'hold' : 'tap'; if (!out[f]) out[f] = actionName(k, where); }
  return out;
}
