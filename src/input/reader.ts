import type { Action, Binding, FootInput, Input, JetState, ViewInput } from '@/contracts';
import { SPECS } from '@/flight/specs';
import type { Row } from './codes';
/** Turns "what is pushed right now" on one device into actions, through its bindings. No DOM and no clock: every read is one 60 Hz tick. */
export interface Snap {
  /** Codes that are down. */
  down: ReadonlySet<string>;
  /** Codes tapped since the last tick, even if already let go. The wheel only ever shows up here. */
  tapped?: ReadonlySet<string>;
  /** Sticks, -1..1 after the dead zone: left x, left y, right x, right y, then any others. */
  axes: readonly number[];
}
const TICK = 1 / 60, HOLD = 0.35, HOLD_LONG = 1;
/** Slow in the middle, full at the edge. */
export const shape = (v: number, dead: number) => (Math.abs(v) <= dead ? 0 : Math.sign(v) * Math.min(1, (Math.abs(v) - dead) / (1 - dead)) ** 1.5);

/** The same for a whole stick: the dead zone and the edge are round, so a diagonal is as smooth and as strong as a straight push. */
export function shapeStick(x: number, y: number, dead: number, power = 1.5): [number, number] {
  const m = Math.hypot(x, y);
  if (m <= dead) return [0, 0];
  // Worn or small sticks stop just short of the edge.
  const k = Math.min(1, (m - dead) / (0.97 - dead)) ** power / m;
  return [x * k, y * k];
}

/** Speed stick, -1..1, that rests at an easy cruise (0.5) instead of idle, with no jump on the way to full or to the brake. */
export const restAtCruise = (t: number) => (t >= 0 ? 0.5 + t / 2 : t > -0.3 ? 0.5 + t / 0.6 : (t + 0.3) / 0.7);

/** What the speed stick asks for. A helicopter hovers when you let go, and with the wheels down for the carrier a jet settles at landing speed, because a cruise is too fast for the wires. */
export const padThrottle = (t: number, me?: Pick<JetState, 'gear' | 'loadout'> | null) => (me && (me.gear || SPECS[me.loadout.jet].heli) ? t : restAtCruise(t));

export class Reader {
  /** Seconds each code has been down. */
  private age = new Map<string, number>();
  /** Codes that must be let go before they count: held since a menu, say. */
  private stale = new Set<string>();
  /** Codes let go this tick, with how long they were down. */
  private gone = new Map<string, number>();
  private snap: Snap = { down: new Set(), axes: [] };
  private levelFor = 0;
  row: Row = {};
  private value(code: string): number {
    if (code.startsWith('Axis')) return Math.max(0, (this.snap.axes[+code.slice(4, -1)] ?? 0) * (code.endsWith('-') ? -1 : 1));
    return this.snap.down.has(code) && !this.stale.has(code) ? 1 : 0;
  }
  /** Ignore whatever is down now until it is let go. */
  settle(down: Iterable<string>) { this.stale = new Set(down); this.age.clear(); this.gone.clear(); this.levelFor = 0; }
  stopLevel() { this.levelFor = 0; }
  isStale(code: string) { return this.stale.has(code); }
  step(snap: Snap) {
    this.snap = snap; this.gone.clear();
    for (const c of this.stale) if (!snap.down.has(c)) this.stale.delete(c);
    const live = new Set<string>();
    for (const slots of Object.values(this.row)) for (const b of slots ?? []) if (b) live.add(b.code);
    for (const c of live) {
      const on = c.startsWith('Axis') ? this.value(c) > 0.5 : this.value(c) > 0;
      if (on) this.age.set(c, (this.age.get(c) ?? -TICK) + TICK); else { const t = this.age.get(c); if (t !== undefined) this.gone.set(c, t); this.age.delete(c); }
    }
  }
  private each(a: Action): Binding[] { return ((this.row[a] ?? []) as (Binding | null)[]).filter((b): b is Binding => !!b); }
  bound(a: Action) { return this.each(a).length > 0; }
  /** 0..1, how far it is pushed. */
  amount(a: Action): number { return Math.max(0, ...this.each(a).filter((b) => !b.hold).map((b) => this.value(b.code))); }
  held(a: Action): boolean { return this.each(a).some((b) => { const t = this.age.get(b.code); return t !== undefined && (!b.hold || t >= HOLD); }); }
  hit(a: Action): boolean {
    return this.each(a).some((b) => this.hitOne(a, b));
  }
  private hitOne(a: Action, b: Binding): boolean {
    const wait = a === 'recentre' ? HOLD_LONG : HOLD, t = this.age.get(b.code);
    if (b.hold) return t !== undefined && t >= wait && t - TICK < wait;
    return t === 0 || (t === undefined && !!this.snap.tapped?.has(b.code) && !this.stale.has(b.code));
  }
  /** Like hit, but a button that also has a hold job waits to be let go, so holding it does not do both. */
  private tap(a: Action): boolean {
    return this.each(a).some((b) => {
      const shared = !b.hold && Object.values(this.row).some((s) => s?.some((o) => o?.hold && o.code === b.code));
      return shared ? (this.gone.get(b.code) ?? HOLD) < HOLD || (!this.age.has(b.code) && !this.stale.has(b.code) && !!this.snap.tapped?.has(b.code)) : this.hitOne(a, b);
    });
  }
  /** A whole stick direction as -1..1. The binding names the push that counts as plus. */
  axis(a: 'aimX' | 'aimY'): number {
    const b = this.each(a)[0];
    return b?.code.startsWith('Axis') ? (this.snap.axes[+b.code.slice(4, -1)] ?? 0) * (b.code.endsWith('-') ? -1 : 1) : 0;
  }
  /** Buttons only. Several devices can add to the same `out`. */
  buttons(out: Input, view: ViewInput) {
    out.boost ||= this.held('boost'); out.gun ||= this.held('gun'); out.use ||= this.held('use');
    out.fire ||= this.hit('fire'); out.fireHeld ||= this.held('fire'); out.swap ||= this.hit('swap'); out.flare ||= this.hit('flare');
    // One press rolls the wings level: it stays on for a second, long enough to finish.
    if (this.hit('level')) this.levelFor = 1;
    if (this.amount('rollLeft') + this.amount('rollRight') > 0.05) this.levelFor = 0;
    out.level ||= this.levelFor > 0 || this.held('level'); this.levelFor -= TICK;
    if (!out.pick) out.pick = ([1, 2, 3, 4] as const).find((n) => this.hit(`station${n}`)) ?? 0;
    view.view ||= this.hit('view'); view.pause ||= this.hit('pause'); view.recentre ||= this.hit('recentre');
    // Holding the fire button already rides the missile, so it must not also switch the small window off.
    const cam = this.each('missileCam').some((b) => b.hold && this.each('fire').some((f) => f.code === b.code));
    view.missileCam ||= !cam && this.hit('missileCam');
    view.lookBehind ||= this.held('lookBehind'); view.lookTarget ||= this.held('lookTarget');
  }
  foot(out: FootInput) {
    const m = (v: number, w: number) => (Math.abs(w) > Math.abs(v) ? w : v);
    out.moveX = m(out.moveX, this.amount('rollRight') - this.amount('rollLeft')); out.moveY = m(out.moveY, this.amount('go') - this.amount('brake'));
    for (const k of ['sprint', 'crouch', 'aim', 'shoot'] as const) out[k] ||= this.held(k);
    for (const k of ['jump', 'reload', 'swap', 'grenade'] as const) out[k] ||= this.tap(k);
    if (!out.pick) out.pick = ([1, 2, 3, 4] as const).find((n) => this.tap(`station${n}`)) ?? 0;
    out.use ||= this.held('use');
  }
}
