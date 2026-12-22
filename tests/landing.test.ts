import { Vector3 } from 'three'; import { expect, it } from 'vitest';
import type { Game, Input, JetId } from '@/contracts'; import { newJet, resetJet, stepJet, SPECS } from '@/flight'; import { blankInput } from '@/input/defaults';
import { padThrottle, shape, shapeStick } from '@/input/reader'; import { hash2 } from '@/core/noise'; import { clamp, forwardOf, lookQuat, rightOf, upOf } from '@/core/math';
import { pastWires, wireAt } from '@/strike/deck'; import { glideY, lined, onStrip, PATTERN, patternStep, stripAt } from '@/strike/route'; import { createWorld } from '@/world'; import def from '@/modes/strike'; import { defaultProfile } from '@/engine/profile';
/** Carrier landings flown the way a person does: a quarter second late, with shaky thumbs, on real stick pushes. */
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
it.each(['f22', 'f18', 'su35'] as JetId[])('%s lands on the carrier with a controller, also with the speed stick let go', (jetId) => {
  const pr = defaultProfile(), w = createWorld(def.level({ mode: 'strike', map: 'snow', seed: 41, me: 'p1', players: [{ id: 'p1', team: 'blue', loadout: pr.loadout, bot: false }] } as any));
  const f = new Vector3(), r = new Vector3(), u = new Vector3();
  for (const lazy of [false, true]) {
    let first = 0; const N = 20;
    for (let n = 0; n < N; n++) {
      const s = newJet('p1', 'blue', { ...pr.loadout, jet: jetId }, true, false);
      const g = { world: w, bus: { emit() {} }, fx: { shake() {}, explosion() {} }, boom() {}, settings: { autoLevel: true }, rules: { boostRefill: true, brake: true, groundAssist: true, wind: new Vector3(), holdInverted: false } } as unknown as Game;
      const start = PATTERN[1].clone().add(new Vector3((hash2(n, 1, 9) - .5) * 300, (hash2(n, 2, 9) - .5) * 80, (hash2(n, 3, 9) - .5) * 300)); resetJet(s, start, lookQuat(new Vector3(0, 0, 1)), 210);
      let step = 2, passes = 0, done = false; const lag: number[][] = [], jx = [0, 0];
      for (let k = 0; k < 60 * 240 && s.alive && !done; k++) {
        const final = step === PATTERN.length; s.gear = final && s.speed < 200;
        // What the player sees now, acted on a quarter second later.
        forwardOf(s.quat, f); rightOf(s.quat, r); upOf(s.quat, u);
        const on = onStrip(s.pos).on, to = final ? stripAt(on + 260, 0, glideY(on + 260) - (on > -260 ? 6 : 0)) : PATTERN[step].clone(); to.sub(s.pos);
        lag.push([wrap(Math.atan2(to.x, -to.z) - Math.atan2(f.x, -f.z)), Math.atan2(to.y, Math.hypot(to.x, to.z)) - Math.asin(clamp(f.y, -1, 1)), Math.atan2(-r.y, u.y), s.speed]);
        const [turn, climb, bank, speed] = lag[Math.max(0, lag.length - 15)];
        if (k % 12 === 0) for (let q = 0; q < 2; q++) jx[q] = (hash2(n * 7 + q, k, 5) - .5) * 0.16;
        // Real stick pushes, through the same shaping as the controller. `curve` undoes the curve roughly as a thumb learns to.
        const thumb = (v: number) => Math.sign(v) * Math.min(1, Math.abs(v)) ** 0.67 * 0.87 + (Math.abs(v) > 0.03 ? Math.sign(v) * 0.1 : 0);
        const T = SPECS[jetId].turn / 57.3; let x: number, y: number;
        { const wantBank = clamp(turn * 2.4, -1.15, 1.15); x = thumb(clamp((wantBank - bank) * 0.8, -1, 1)); const rate = Math.max(0, Math.abs(turn) * 1.3 / T - 0.3) * Math.abs(Math.sin(bank)) * (Math.sign(turn) === Math.sign(bank) ? 1 : 0) + climb * 1.6 / T * Math.cos(bank); y = thumb(clamp(rate, -1, 1)); }
        x = clamp(x + jx[0], -1, 1); y = clamp(y + jx[1], -1, 1);
        // Lazy: lets go of the speed stick on final. Careful: brakes until about 125.
        const push = !final ? (step >= 2 && speed > 175 ? -0.3 : 0.0) : lazy ? 0 : speed > 130 ? -0.7 : speed < 110 ? 0.4 : 0;
        const i: Input = blankInput(), left = shape(push, 0.1);
        i.throttle = padThrottle(left, s);
        { const [a, b] = shapeStick(x, y, 0.1); i.stick = true; i.roll = a; i.aimY = b; }
        stepJet(g, s, i, 1 / 60);
        const wire = wireAt(s);
        if (wire && step === PATTERN.length) { done = true; if (!passes) first++; break; }
        if (pastWires(s) && lined(forwardOf(s.quat, f)) > 0.5 && step === PATTERN.length) { passes++; step = 0; }
        step = patternStep(s.pos, forwardOf(s.quat, f), step);
      }
    }
    expect(first).toBe(N);
  }
}, 60000);
