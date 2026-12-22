import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { blankInput } from '@/input/defaults';
import { contact, heading, horizon, needle, rpmFor } from './readings';
const Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), X = new Vector3(1, 0, 0), O = new Vector3(), level = new Quaternion();
const turn = (axis: Vector3, deg: number) => new Quaternion().setFromAxisAngle(axis, (deg * Math.PI) / 180);
describe('cockpit readings', () => {
  it('sweeps a dial from lower left to lower right and stops at the ends', () => {
    expect(needle(0, 0, 900)).toBeCloseTo((-135 * Math.PI) / 180); expect(needle(450, 0, 900)).toBeCloseTo(0); expect(needle(5000, 0, 900)).toBeCloseTo((135 * Math.PI) / 180);
  });
  it('puts radar contacts left and right of the nose, whichever way you face', () => {
    expect(contact(O, level, new Vector3(1000, 0, -1000)).bearing).toBeCloseTo(Math.PI / 4);
    // Facing east, something to the north is on the left.
    const east = turn(Y, -90);
    expect(heading(east)).toBeCloseTo(Math.PI / 2);
    const c = contact(O, east, new Vector3(0, 500, -2000));
    expect(c.bearing).toBeCloseTo(-Math.PI / 2); expect(c.range).toBeCloseTo(2000);
  });
  it('keeps the horizon true', () => {
    expect(horizon(level, 1).off).toBeCloseTo(0);
    // Nose up: the horizon drops.
    const up = turn(X, 20);
    expect(horizon(up, 1).off).toBeLessThan(0);
    // Right bank tips the world's up to the left of the view; upside down puts it at the bottom.
    expect(horizon(turn(Z, -30), 1).nx).toBeCloseTo(-0.5); expect(horizon(turn(Z, 180), 1).ny).toBeCloseTo(-1);
  });
  it('runs the engine up with throttle and boost, and not on an empty tank', () => {
    const s = { input: blankInput(), boost: 50, cobra: 0 }, idle = rpmFor(s);
    s.input.throttle = 1; const go = rpmFor(s); s.input.boost = true; const full = rpmFor(s);
    expect(go).toBeGreaterThan(idle); expect(full).toBe(1);
    s.boost = 0; expect(rpmFor(s)).toBe(go);
  });
});
