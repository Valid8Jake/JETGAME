import { describe, expect, it } from 'vitest';
import type { Input } from '@/contracts';
import { clash, clearBinding, codeName, resetBinding, setBinding, swapBinding } from '@/input/codes';
import { blankFoot, blankInput, blankView, defaultBindings } from '@/input/defaults';
import { Calibrator, readDji, STEP_TEXT } from '@/input/dji';
import { pickNext } from '@/input/nav';
import { Reader, restAtCruise, shape, shapeStick } from '@/input/reader';
import { cleanSettings, defaultSettings } from '@/engine/profile';

/** Reads one tick the way the hub does for a controller. */
const pad = (r: Reader, down: string[], raw = [0, 0, 0, 0], dead = 0.12) => {
  const out: Input = blankInput(), view = blankView();
  r.step({ down: new Set(down), axes: raw.map((v) => shape(v, dead)) });
  out.aimX = r.axis('aimX'); out.aimY = r.axis('aimY'); out.throttle = r.amount('go') - r.amount('brake'); out.roll = r.amount('rollRight') - r.amount('rollLeft');
  r.buttons(out, view);
  return { out, view };
};
const reader = (row = defaultBindings().ps5.air) => { const r = new Reader(); r.row = row; return r; };

describe('PS5 controller', () => {
  it('goes forward, idles in the middle, brakes back', () => {
    const r = reader();
    expect(pad(r, [], [0, -1, 0, 0]).out.throttle).toBe(1);
    expect(pad(r, [], [0, 0.09, 0, 0]).out.throttle).toBe(0);
    expect(pad(r, [], [0, 1, 0, 0]).out.throttle).toBe(-1);
  });
  it('climbs when the right stick is pulled back, and rolls with the left', () => {
    const { out } = pad(reader(), [], [1, 0, 0, 1]);
    expect([out.aimY, out.roll]).toEqual([1, 1]);
  });
  it('is gentle near the middle and full at the edge', () => { expect(shape(0.3, 0.12)).toBeLessThan(0.15); expect(shape(1, 0.12)).toBe(1); expect(shape(-1, 0.12)).toBe(-1); });
  it('fires once per press and knows it is still held', () => {
    const r = reader(), a = pad(r, ['Pad5']).out, b = pad(r, ['Pad5']).out;
    expect([a.fire, a.fireHeld, b.fire, b.fireHeld]).toEqual([true, true, false, true]);
  });
  it('holding fire does not switch the missile window', () => { const r = reader(); let n = 0; for (let i = 0; i < 90; i++) n += +pad(r, ['Pad5']).view.missileCam; expect(n).toBe(0); });
  it('holding R3 for a second centres the view once', () => { const r = reader(); let n = 0; for (let i = 0; i < 200; i++) n += +pad(r, ['Pad11']).view.recentre; expect(n).toBe(1); expect(pad(reader(), ['Pad11']).view.lookTarget).toBe(true); });
  it('ignores a button held since the menu until it is let go', () => {
    const r = reader(); r.settle(['Pad0']);
    expect(pad(r, ['Pad0']).out.use).toBe(false); pad(r, []); expect(pad(r, ['Pad0']).out.use).toBe(true);
  });
});

describe('controller sticks', () => {
  it('has a round dead zone and a round edge', () => {
    expect(shapeStick(0.07, 0.06, 0.1)).toEqual([0, 0]);
    const len = (v: number[]) => Math.hypot(v[0], v[1]), k = Math.SQRT1_2;
    for (const m of [0.2, 0.5, 0.8, 1]) expect(len(shapeStick(m * k, m * k, 0.1))).toBeCloseTo(len(shapeStick(m, 0, 0.1)), 6);
    expect(shapeStick(0, -1, 0.1)[1]).toBe(-1);
  });
  it('lets go of the speed stick into a cruise, with no jump on the way', () => {
    expect([1, 0, -1].map(restAtCruise)).toEqual([1, 0.5, -1]);
    for (let t = -1; t < 1; t += 0.01) { const d = restAtCruise(t + 0.01) - restAtCruise(t); expect(d).toBeGreaterThan(0); expect(d).toBeLessThan(0.02); }
  });
});

describe('on foot', () => {
  const foot = (r: Reader, down: string[], axes = [0, 0, 0, 0]) => { const out = blankFoot(); r.step({ down: new Set(down), axes }); r.foot(out); return out; };
  const pad = () => reader(defaultBindings().ps5.foot);
  it('walks with no curve on the stick', () => { expect(shapeStick(0.535, 0, 0.1, 1)[0]).toBeCloseTo(0.5, 6); expect(Math.hypot(...shapeStick(1, 1, 0.1, 1))).toBeCloseTo(1, 6); });
  it('a tap of Square reloads, a hold uses, never both', () => {
    let r = pad(), reload = 0, use = 0; const run = (n: number) => { for (let i = 0; i < 80; i++) { const o = foot(r, i < n ? ['Pad2'] : []); reload += +o.reload; use += +o.use; } };
    run(8); expect([reload, use]).toEqual([1, 0]);
    r = pad(); reload = use = 0; run(50); expect(reload).toBe(0); expect(use).toBeGreaterThan(20);
  });
  it('picks weapons on the D-pad and throws with R1, once each', () => {
    const r = pad(); expect(foot(r, ['Pad12']).pick).toBe(1); expect(foot(r, ['Pad12']).pick).toBe(0); foot(r, []);
    expect([['Pad15', 2], ['Pad13', 3], ['Pad14', 4]].map(([c]) => { const p = foot(r, [c as string]).pick; foot(r, []); return p; })).toEqual([2, 3, 4]);
    expect(foot(r, ['Pad5']).grenade).toBe(true); expect(foot(r, ['Pad5']).grenade).toBe(false);
  });
});

describe('mouse and keys', () => {
  it('catches a tap and a wheel click that end between two ticks', () => {
    const r = reader(defaultBindings().mouse.air), out = blankInput(), view = blankView();
    r.step({ down: new Set(), tapped: new Set(['KeyX', 'WheelDown']), axes: [] }); r.buttons(out, view);
    expect([out.flare, out.swap]).toEqual([true, true]);
  });
  it('keeps levelling for a moment after one press', () => {
    const r = reader(defaultBindings().mouse.air); let n = 0;
    for (let i = 0; i < 120; i++) { const out = blankInput(); r.step({ down: new Set(i === 0 ? ['KeyZ'] : []), axes: [] }); r.buttons(out, blankView()); n += +out.level; }
    expect(n).toBeGreaterThan(50); expect(n).toBeLessThan(70);
  });
});

describe('DJI setup', () => {
  /** A made-up controller: odd axis order, one stick running backwards, middle off by a bit, throttle that stays put, a spare switch. */
  const raw = (lx: number, ly: number, rx: number, ry: number) => [-1, ry * 0.8 + 0.05, -rx, 0.02 - ly * 0.9, lx];
  const learn = () => {
    const c = new Calibrator(), feed = (a: number[], n: number) => { for (let i = 0; i < n; i++) c.feed(a); };
    for (let i = 0; i < 260; i++) { const t = i / 12; c.feed(raw(Math.sin(t), Math.cos(t), Math.cos(t), Math.sin(t))); }
    expect(c.step).toBe('middle');
    feed(raw(0, 0, 0, 0), 80); expect(c.step).toBe('go');
    feed(raw(0, -1, 0, 0), 12); expect(c.step).toBe('brake');
    feed(raw(0, 1, 0, 0), 12); expect(c.step).toBe('climb');
    // The throttle stays where it was left.
    feed(raw(0, 0.9, 0, 1), 12); expect(c.step).toBe('right');
    feed(raw(0, 0.9, 1, 0), 12); expect(c.step).toBe('roll');
    feed(raw(1, 0.9, 0, 0), 12); expect(STEP_TEXT[c.step]).toBe('Sticks are ready.');
    return c;
  };
  it('learns every direction and gives the same Input as a PS5 controller', () => {
    const map = learn().result(false)!, dji = defaultBindings().dji.air, ps5 = defaultBindings().ps5.air;
    for (const s of [[0, 0, 0, 0], [1, -1, 0, 0], [-1, 1, 1, 1], [0, 0, -1, -1]]) {
      const a = pad(reader(dji), [], readDji(map, raw(s[0], s[1], s[2], s[3])), 0.18).out, b = pad(reader(ps5), [], s, 0.18).out;
      for (const k of ['aimX', 'aimY', 'roll', 'throttle'] as const) expect(a[k], `${k} at ${s}`).toBeCloseTo(b[k], 1);
    }
  });
  it('drone style swaps the sideways pushes only', () => {
    const map = learn().result(true)!, n = readDji(map, raw(1, -1, 0, 0));
    expect(n.map((v) => Math.round(v))).toEqual([0, -1, 1, 0]);
  });
});

describe('changing keys', () => {
  it('finds who has a key and swaps', () => {
    const r = defaultBindings().mouse.air;
    expect(clash(r, 'flare', { code: 'KeyF' })).toEqual({ action: 'fire', slot: 1 });
    expect(swapBinding(r, 'flare', 0, { code: 'KeyF' })).toBe(true);
    expect([r.flare![0]!.code, r.fire![1]!.code]).toEqual(['KeyF', 'KeyX']);
  });
  it('never leaves go, brake, gun, fire or pause empty', () => {
    const r = defaultBindings().mouse.air;
    expect(clearBinding(r, 'gun', 0)).toBe(false); expect(clearBinding(r, 'flare', 0)).toBe(true);
    expect(swapBinding(r, 'flare', 0, { code: 'Mouse0' })).toBe(false); expect(r.gun![0]!.code).toBe('Mouse0');
  });
  it('puts one action back and does not leave a key on two jobs', () => {
    const r = defaultBindings().mouse.air, d = defaultBindings().mouse.air;
    setBinding(r, 'flare', 0, { code: 'KeyP' }); setBinding(r, 'level', 0, { code: 'KeyX' });
    expect(resetBinding(r, 'flare', d)).toBe(true); expect(r.flare![0]!.code).toBe('KeyX'); expect(r.level![0]).toBeNull();
  });
  it('names buttons for the device in hand', () => {
    expect(codeName({ code: 'Pad0' }, 'ps5')).toBe('Cross'); expect(codeName({ code: 'Pad0' }, 'dji')).toBe('Button 1'); expect(codeName({ code: 'Pad5', hold: true }, 'ps5')).toBe('Hold R1'); expect(codeName(null, 'mouse')).toBe('Not set');
  });
  it('starts with no key on two jobs', () => {
    for (const d of Object.values(defaultBindings())) for (const row of [d.air, d.foot]) { const all = Object.values(row).flat().filter((b) => b).map((b) => `${b!.code}${b!.hold}`); expect(new Set(all).size).toBe(all.length); }
  });
});

describe('saved settings', () => {
  it('survives nonsense', () => { for (const bad of [null, 7, 'x', [], { volume: null, bindings: 5 }]) expect(cleanSettings(bad)).toEqual(defaultSettings()); });
  it('moves an old grenade key off weapon 3 and never doubles a key', () => {
    const { grenade: _g, station1: _s, ...old } = defaultBindings().mouse.foot, f = cleanSettings({ bindings: { mouse: { foot: { ...old, station3: [{ code: 'KeyH' }, { code: 'Digit3' }], reload: [{ code: 'Digit1' }, null] } } } }).bindings.mouse.foot;
    expect([f.grenade![0]!.code, f.station3![0]!.code, f.reload![0]!.code, f.station1![0]]).toEqual(['KeyH', 'Digit3', 'Digit1', null]);
  });
  it('keeps the good parts next to bad ones', () => {
    const s = cleanSettings({ difficulty: 'ace', fps: 'fast', shake: 99, volume: { all: 3, guns: 'loud' }, bindings: { mouse: { air: { flare: [{ code: 'KeyP' }, null], gun: ['bad'] } } } });
    expect([s.difficulty, s.fps, s.shake, s.volume.all, s.volume.guns, s.bindings.mouse.air.flare![0]!.code, s.bindings.mouse.air.gun![0]!.code]).toEqual(['ace', 0, 10, 3, 8, 'KeyP', 'Mouse0']);
  });
});

it('menu moves go to the nearest button that way', () => {
  const box = (left: number, top: number) => ({ left, top, right: left + 100, bottom: top + 40 }), all = [box(0, 60), box(300, 0), box(0, 400), box(130, 55)];
  expect([pickNext(box(0, 0), all, 'down'), pickNext(box(0, 0), all, 'right'), pickNext(box(0, 0), all, 'up')]).toEqual([0, 1, -1]);
});
