/** Learns a controller that does not follow the standard layout: which axis is which, its middle and its ends. Pure, so recorded sticks can test it. */
export interface AxisMap { i: number; mid: number; /** Raw value at the plus end, and at the minus end. */ plus: number; minus: number }
/** In the standard order: left x, left y, right x, right y. Plus is right, and back. */
export interface DjiMap { v: 1; axes: [AxisMap, AxisMap, AxisMap, AxisMap]; drone: boolean }
export type Step = 'corners' | 'middle' | 'go' | 'brake' | 'climb' | 'right' | 'roll' | 'done';
export const STEP_TEXT: Record<Step, string> = {
  corners: 'Move both sticks round every corner, a couple of times.', middle: 'Now put both sticks in the middle and let go.',
  go: 'Push the left stick forward.', brake: 'Pull the left stick back.', climb: 'Pull the right stick back.', right: 'Push the right stick right.', roll: 'Push the left stick right.', done: 'Sticks are ready.',
};
const REST = 50;
export class Calibrator {
  step: Step = 'corners';
  private lo: number[] = []; private hi: number[] = []; private mid: number[] = []; private still = 0; private last: number[] = [];
  private pushed = 0; private sticks: number[] = [];
  private found: Partial<Record<'go' | 'climb' | 'right' | 'roll', { i: number; s: number }>> = {};
  /** Feed raw axes at about 60 a second. */
  feed(a: readonly number[]) {
    a.forEach((v, i) => { this.lo[i] = Math.min(this.lo[i] ?? v, v); this.hi[i] = Math.max(this.hi[i] ?? v, v); });
    const moving = a.some((v, i) => Math.abs(v - (this.last[i] ?? v)) > 0.02);
    this.last = [...a];
    this.still = moving ? 0 : this.still + 1;
    if (this.step === 'corners') { if (this.wide().length >= 4 && this.still === 0) this.pushed++; if (this.pushed > 90) this.go('middle'); return; }
    if (this.step === 'middle') {
      // Resting on an end is not the middle. A switch that got flipped does rest there, so four good ones are enough.
      const mid = this.wide().filter((i) => a[i] > this.lo[i] + 0.25 * (this.hi[i] - this.lo[i]) && a[i] < this.hi[i] - 0.25 * (this.hi[i] - this.lo[i]));
      if (this.still >= REST && mid.length >= 4) { this.mid = [...a]; this.sticks = mid; this.go('go'); }
      return;
    }
    if (this.step === 'done') return;
    const push = (i: number) => { const d = a[i] - this.mid[i]; return d / Math.max(0.2, d > 0 ? this.hi[i] - this.mid[i] : this.mid[i] - this.lo[i]); };
    if (this.step === 'brake') { const g = this.found.go!; if (push(g.i) * g.s < -0.7 && ++this.pushed > 6) this.go('climb'); return; }
    const used = Object.values(this.found).map((f) => f.i), free = this.sticks.filter((i) => !used.includes(i));
    const best = free.sort((x, y) => Math.abs(push(y)) - Math.abs(push(x)))[0];
    if (best === undefined || Math.abs(push(best)) < 0.7) { this.pushed = 0; return; }
    if (++this.pushed <= 6) return;
    this.found[this.step] = { i: best, s: Math.sign(push(best)) };
    this.go(({ go: 'brake', climb: 'right', right: 'roll', roll: 'done' } as const)[this.step]);
  }
  private go(s: Step) { this.step = s; this.pushed = 0; this.still = 0; }
  private wide() { return this.lo.map((_, i) => i).filter((i) => this.hi[i] - this.lo[i] > 0.9); }
  result(drone: boolean): DjiMap | null {
    if (this.step !== 'done') return null;
    const f = this.found, one = (p: { i: number; s: number }, flip = 1): AxisMap => { const s = p.s * flip; return { i: p.i, mid: this.mid[p.i], plus: s > 0 ? this.hi[p.i] : this.lo[p.i], minus: s > 0 ? this.lo[p.i] : this.hi[p.i] }; };
    return { v: 1, drone, axes: [one(f.roll!), one(f.go!, -1), one(f.right!), one(f.climb!)] };
  }
}
/** Raw axes to the standard four, then every axis that is not a stick from number 4 on. Drone style swaps the sideways pushes. */
export function readDji(map: DjiMap, raw: readonly number[]): number[] {
  const n = map.axes.map(({ i, mid, plus, minus }) => {
    const d = (raw[i] ?? mid) - mid, up = Math.sign(d) === Math.sign(plus - mid), span = Math.abs((up ? plus : minus) - mid) || 1;
    return Math.max(-1, Math.min(1, (Math.abs(d) / span) * (d === 0 ? 0 : up ? 1 : -1)));
  });
  if (map.drone) [n[0], n[2]] = [n[2], n[0]];
  return n;
}
export const isDjiMap = (m: unknown): m is DjiMap => {
  const x = m as DjiMap | null;
  return x?.v === 1 && Array.isArray(x.axes) && x.axes.length === 4 && x.axes.every((a) => a && [a.i, a.mid, a.plus, a.minus].every(Number.isFinite));
};
