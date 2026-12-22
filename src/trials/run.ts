/** The rules of one run: clock, gates, penalties and each level's twist. No pictures or sound, so the test pilot flies the very same rules. */
import { Vector3 } from 'three';
import type { JetState, World } from '@/contracts';
import { clamp, damp, rightOf, upOf } from '@/core/math';
import { fromFt } from '@/core/units';
import { windAt, type Course, type Gate } from './course';

export const MISS_PENALTY = 3, CEILING = fromFt(100);
/** Half-size of a slot: across, then along. Little more than a jet is thick, and a bit longer than its wings. */
export const SLOT = [9, 18] as const;
/** How far off the slot's own angle a jet may be. */
const SLOT_BANK = 0.6;
export type EndWhy = 'missed' | 'touched' | 'crashed' | 'avalanche' | 'upright';
export type RunEvent =
  | { t: 'gate'; n: number; time: number; clean: boolean; alt: boolean }
  | { t: 'missed'; n: number; why: 'wide' | 'upright' | 'bank' }
  | { t: 'launch' } | { t: 'sam'; hit: boolean }
  | { t: 'gust'; side: number }
  | { t: 'finish'; time: number } | { t: 'failed'; why: EndWhy };
export interface Sam { pos: Vector3; vel: Vector3; age: number; blind: number }

export class Run {
  /** Seconds since the lights went out, penalties not included. */
  t = 0; penalty = 0; misses = 0;
  /** Next gate. */
  next = 0;
  /** Clock at each gate, penalties included. */
  times: number[] = [];
  /** Metres along the course. */
  s: number;
  done = false; ok = true;
  /** Seconds spent over the ceiling, for the warning. */
  high = 0; sams: Sam[] = [];
  /** Front of the avalanche, metres along the course. */
  front: number;
  readonly gates: Gate[];
  private last = new Vector3(); private hull = 100; private relaunch = 0; private gust = -1;
  constructor(readonly c: Course, private world: Pick<World, 'height'>, readonly t0 = 0) { this.gates = c.gates; this.s = c.start; this.front = c.start - 420; this.t = t0; }
  get time() { return this.t + this.penalty; }
  get rules() { return this.c.level.rules; }
  /** Call when the jet is put somewhere by hand. */
  sync(me: JetState) { this.last.copy(me.pos); this.hull = me.hull; this.s = this.c.line.nearest(me.pos, this.s - 600, this.s + 600); }
  wind(out: Vector3) { return windAt(this.c, this.s, out); }

  /** After the jet has moved. */
  tick(me: JetState, dt: number): RunEvent[] {
    const out: RunEvent[] = [], { level, line } = this.c;
    if (this.done) return out;
    this.t += dt;
    const fail = (why: EndWhy) => { this.done = true; this.ok = false; out.push({ t: 'failed', why }); };
    if (me.hull < this.hull - 0.01 && this.rules.includes('oneTouch')) fail('touched');
    else if (!me.alive && level.strict) fail('crashed');
    this.hull = me.hull;
    if (this.done || !me.alive) return out;
    this.s = line.nearest(me.pos, this.s - 200, this.s + 400);

    const g = this.gates[this.next], hit = this.cross(g, me), alt = g.alt && this.cross(g.alt, me);
    const pass = hit?.ok ? hit : alt?.ok ? alt : null;
    // Overshot by going round or over the top: the next gate counting means this one was missed.
    const skipped = !pass && this.next + 1 < this.gates.length && this.cross(this.gates[this.next + 1], me)?.ok;
    const frac = (hit ?? alt)?.frac ?? 1;
    if (pass) this.through(g, pass.clean, pass === alt, dt * (1 - pass.frac), me, out);
    else if ((hit && !(g.alt && this.onCut(me))) || (alt && this.onCut(me)) || skipped) {
      this.misses++;
      out.push({ t: 'missed', n: this.next, why: (hit ?? alt)?.why ?? 'wide' });
      if (level.strict) fail('missed');
      else {
        this.penalty += MISS_PENALTY;
        this.times.push(this.time - dt * (1 - frac));
        if (++this.next === this.gates.length) this.finish(this.times[this.next - 1], out);
        else if (skipped) this.through(this.gates[this.next], false, false, 0, me, out);
      }
    }
    this.last.copy(me.pos);
    if (this.done) return out;

    if (this.rules.includes('ceiling')) this.ceiling(me, dt, out);
    if (this.rules.includes('chase')) { this.slide(dt); if (this.front > this.s) fail('avalanche'); }
    if (this.rules.includes('wind')) { const i = this.c.gusts.findIndex((w) => this.s > w.from - 260 && this.s < w.to); if (i !== this.gust && (this.gust = i) >= 0) out.push({ t: 'gust', side: this.c.gusts[i].side }); }
    return out;
  }
  /** The avalanche would reach the end just after the bronze time. Get far ahead and it still keeps you in sight. */
  private slide(dt: number) { const { level, start, end } = this.c; this.front = Math.max(this.front + ((end - start + 420) * dt) / (level.ace * 1.46), this.s - 800); }

  private through(g: Gate, clean: boolean, alt: boolean, early: number, me: JetState, out: RunEvent[]) {
    const time = this.time - early;
    this.times.push(time);
    if (this.rules.includes('gateBoost')) me.boost = Math.min(100, me.boost + (clean ? 34 : 24));
    else if (clean) me.boost = Math.min(100, me.boost + 6);
    // A rough landing earlier need not haunt the whole run.
    if (me.hull < 100 && !this.c.level.strict) this.hull = me.hull = Math.min(100, me.hull + 8);
    out.push({ t: 'gate', n: this.next, time, clean, alt });
    if (++this.next === this.gates.length) this.finish(time, out);
    void g;
  }
  private finish(time: number, out: RunEvent[]) { this.done = true; out.push({ t: 'finish', time }); }
  /** Nearer the short cut than the long way round. */
  private onCut(me: JetState) {
    const { line, cut } = this.c;
    return !!cut && cut.line.at(cut.line.nearest(me.pos, this.s - 1500, this.s + 1500), p).distanceTo(me.pos) < line.at(line.nearest(me.pos, this.s - 200, this.s + 400), q).distanceTo(me.pos);
  }

  /** Did this tick's move go through the plane of a gate, and was it good? */
  private cross(g: Gate, me: JetState): { ok: boolean; clean: boolean; frac: number; why: 'wide' | 'upright' | 'bank' } | null {
    const a = d.subVectors(this.last, g.pos).dot(g.dir), b = d.subVectors(me.pos, g.pos).dot(g.dir);
    if (a >= 0 || b < 0) return null;
    const frac = a / (a - b);
    d.lerpVectors(this.last, me.pos, frac).sub(g.pos);
    const off = d.length();
    if (off > 420) return null;
    upOf(me.quat, u); rightOf(me.quat, r);
    let ok = off < g.radius, why: 'wide' | 'upright' | 'bank' = 'wide';
    if (g.roll !== undefined) {
      const x = -d.x * g.dir.z + d.z * g.dir.x, y = d.y, c = Math.cos(g.roll), s = Math.sin(g.roll);
      ok = Math.abs(x * c - y * s) < SLOT[1] - 4 && Math.abs(x * s + y * c) < SLOT[0] - 1.5;
      const e = Math.atan2(-r.y, u.y) - g.roll, off90 = Math.abs(Math.atan2(Math.sin(e * 2), Math.cos(e * 2)) / 2);
      if (ok && off90 > SLOT_BANK) { ok = false; why = 'bank'; }
    }
    if (ok && this.rules.includes('inverted') && u.y > -0.2) { ok = false; why = 'upright'; }
    return { ok, clean: off < g.radius / 3, frac, why };
  }

  private ceiling(me: JetState, dt: number, out: RunEvent[]) {
    const agl = me.pos.y - this.world.height(me.pos.x, me.pos.z), over = agl > CEILING;
    this.high = over ? this.high + dt : Math.max(0, this.high - dt * 2);
    this.relaunch -= dt;
    if (this.high > 0.9 && this.relaunch <= 0 && this.sams.length < 3) {
      this.relaunch = 2.5;
      // From the ridge ahead, off to one side.
      const s = Math.min(this.c.line.length - 1, this.s + 1100), side = this.sams.length % 2 ? 1 : -1, at = this.c.line.at(s), dir = this.c.line.dir(s);
      at.x += -dir.z * 260 * side; at.z += dir.x * 260 * side; at.y = this.world.height(at.x, at.z) + 4;
      this.sams.push({ pos: at, vel: new Vector3(0, 260, 0), age: 0, blind: 0 });
      out.push({ t: 'launch' });
    }
    for (let i = this.sams.length - 1; i >= 0; i--) {
      const m = this.sams[i];
      m.age += dt; m.blind = over ? 0 : m.blind + dt;
      const v = damp(m.vel.length(), 430, 1.2, dt);
      // Below the ceiling for a second and it loses you, then flies straight on.
      if (m.age > 0.7 && m.blind < 1) { d.subVectors(me.pos, m.pos); const lead = clamp(d.length() / 430, 0, 2); d.addScaledVector(me.vel, lead).normalize().multiplyScalar(v); m.vel.lerp(d, 1 - Math.exp(-2.6 * dt)); }
      m.vel.setLength(v); m.pos.addScaledVector(m.vel, dt);
      const near = m.pos.distanceTo(me.pos) < 14;
      if (near) { me.hull = Math.max(1, me.hull - 45); this.hull = me.hull; me.speed *= 0.6; }
      if (near || m.age > 9 || m.pos.y < this.world.height(m.pos.x, m.pos.z)) { this.sams.splice(i, 1); if (near || m.age <= 9) out.push({ t: 'sam', hit: near }); }
    }
  }
}
const d = new Vector3(), p = new Vector3(), q = new Vector3(), u = new Vector3(), r = new Vector3();
