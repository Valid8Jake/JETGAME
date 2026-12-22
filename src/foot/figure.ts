import { type BufferGeometry, Group, Mesh, Quaternion, type ShaderMaterial, Vector3 } from 'three';
import { clamp, damp, lerp, smoothstep } from '@/core/math';
import { makeToon } from '@/render';
import { Parts } from './parts';
/** Someone on foot seen from outside, from design/art/raid3.png to raid5.png. 1.8 m tall, feet at the origin, facing -Z. Ten meshes, shared by everyone in the same clothes. */
export interface Outfit { suit: string; vest: string | null; helmet: string | null; skin: string; boots: string; hair?: string; /** Tie and dark glasses. */ tie?: string; gun: 'rifle' | 'pistol' }
export const OUTFITS = {
  blue: { suit: '#4a6076', vest: '#25304a', helmet: '#2c3a50', skin: '#c98a63', boots: '#1c1730', gun: 'rifle' },
  guard: { suit: '#b98350', vest: '#4a3b45', helmet: '#e0403f', skin: '#c98a63', boots: '#1c1730', gun: 'rifle' },
  target: { suit: '#f2e6c8', vest: null, helmet: null, skin: '#d29a70', boots: '#3a2a2c', hair: '#2a2030', tie: '#e8553f', gun: 'pistol' },
} satisfies Record<string, Outfit>;
export interface Pose {
  /** m/s forward and to the right, in the figure's own directions. */
  speed: number; strafe: number;
  /** All 0..1. aim: gun at the shoulder. down: lying on the ground. reload: how far through, 0 = not. flinch: just been hit. */
  crouch: number; aim: number; down: number; reload: number; flinch: number;
  /** Radians, + up. */
  pitch: number;
}
export interface Figure { root: Group; pose(p: Partial<Pose>, dt: number): void; /** Tip of the barrel in the world. */ muzzle(out: Vector3): Vector3 }
type Kit = Record<'body' | 'upper' | 'lower' | 'thigh' | 'shin' | 'gun', BufferGeometry>;
const kits = new Map<string, Kit>(), inks: ShaderMaterial[] = [];
let next = 0;
const HIP = 0.9, THIGH = 0.43, SHIN = 0.43, ARM = 0.28, FORE = 0.27, DARK = '#1d1a38', STEEL = '#3a3760';
function kitOf(o: Outfit): Kit {
  const key = JSON.stringify(o), old = kits.get(key);
  if (old) return old;
  // Heights here are above the hips: the upper body turns about them.
  const b = new Parts().limb(o.suit, [0, 0.02, 0], [0, 0.5, 0], 0.16, 0.215, 10).ball(o.suit, [0, 0.52, 0], 0.215, [1.08, 0.5, 0.8]).ball(o.suit, [0, 0, 0], 0.175, [1.05, 0.75, 0.9]).box(o.vest ?? '#5a4038', [0, 0.05, 0], [0.38, 0.075, 0.33])
    .limb(o.skin, [0, 0.55, 0], [0, 0.68, 0], 0.07, 0.07).ball(o.skin, [0, 0.74, -0.01], 0.125, [0.95, 1.1, 1]);
  if (o.vest) b.box(o.vest, [0, 0.33, 0], [0.4, 0.36, 0.34]).box(o.vest, [0, 0.34, 0.2], [0.3, 0.32, 0.12]).box(DARK, [-0.09, 0.2, -0.19], [0.1, 0.13, 0.06]).box(DARK, [0.09, 0.2, -0.19], [0.1, 0.13, 0.06]);
  else b.box('#fff8e6', [0, 0.38, -0.165], [0.12, 0.26, 0.05]);
  if (o.tie) b.box(o.tie, [0, 0.36, -0.195], [0.045, 0.25, 0.02]);
  if (o.helmet) b.ball(o.helmet, [0, 0.79, 0.01], 0.165, [1, 0.8, 1.08]).box(o.helmet, [0, 0.76, 0.02], [0.33, 0.045, 0.35]).box('#2a2a4e', [0, 0.765, -0.145], [0.2, 0.06, 0.05]);
  else b.ball(o.hair ?? '#2a2030', [0, 0.8, 0.02], 0.135, [1, 0.72, 1.02]).box(DARK, [0, 0.755, -0.12], [0.2, 0.05, 0.04]);
  const g = new Parts();
  if (o.gun === 'rifle') g.box(DARK, [0, 0, 0], [0.055, 0.085, 0.3]).box(STEEL, [0, 0.005, -0.27], [0.05, 0.06, 0.26]).rod(DARK, [0, 0.01, -0.5], 0.014, 0.24).box(DARK, [0, -0.02, 0.24], [0.045, 0.1, 0.2]).box(DARK, [0, -0.11, -0.06], [0.036, 0.16, 0.07], [0.22, 0, 0]).box(DARK, [0, -0.09, 0.09], [0.036, 0.11, 0.045], [-0.3, 0, 0]).box(STEEL, [0, 0.07, -0.02], [0.03, 0.05, 0.09]);
  else g.box(DARK, [0, 0.02, -0.08], [0.036, 0.05, 0.22]).box(DARK, [0, -0.045, 0.005], [0.036, 0.11, 0.05], [-0.2, 0, 0]);
  const kit: Kit = {
    body: b.build(), gun: g.build(),
    upper: new Parts().limb(o.suit, [0, 0, 0], [0, -ARM, 0], 0.078, 0.062).ball(o.suit, [0, 0, 0], 0.084).build(),
    lower: new Parts().ball(o.suit, [0, 0, 0], 0.062).limb(o.suit, [0, 0, 0], [0, -FORE + 0.03, 0], 0.062, 0.048).ball(o.vest ? DARK : o.skin, [0, -FORE, 0], 0.055).build(),
    thigh: new Parts().limb(o.suit, [0, 0, 0], [0, -THIGH, 0], 0.1, 0.078).ball(o.suit, [0, 0, 0], 0.102).build(),
    shin: new Parts().ball(o.suit, [0, 0, 0], 0.079).limb(o.suit, [0, 0, 0], [0, -SHIN + 0.06, 0], 0.078, 0.06).box(o.boots, [0, -SHIN + 0.035, -0.045], [0.125, 0.13, 0.27]).build(),
  };
  kits.set(key, kit);
  return kit;
}
const DOWN = new Vector3(0, -1, 0), d = new Vector3(), n = new Vector3(), bend = new Vector3(), q = new Quaternion();
/** Bends two bones from `from` so the far end reaches `to`, with the joint pushed towards `pole`. */
function limb(a: Mesh, b: Mesh, from: Vector3, to: Vector3, la: number, lb: number, pole: Vector3) {
  d.copy(to).sub(from); const far = clamp(d.length(), 0.05, la + lb - 0.004); d.normalize();
  n.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
  const along = (la * la - lb * lb + far * far) / (2 * far), out = Math.sqrt(Math.max(0, la * la - along * along));
  bend.copy(from).addScaledVector(d, along).addScaledVector(n, out);
  a.position.copy(from); a.quaternion.setFromUnitVectors(DOWN, n.copy(bend).sub(from).normalize());
  b.position.copy(bend); b.quaternion.setFromUnitVectors(DOWN, n.copy(from).addScaledVector(d, far).sub(bend).normalize());
}
export function figure(outfit: Outfit): Figure {
  const kit = kitOf(outfit), mat = (inks[next % 6] ??= makeToon({ vertexColors: true, id: 64 + (next % 6), rim: 0.6 }));
  next++;
  const root = new Group(), tip = new Group(), top = new Group(), mesh = (k: keyof Kit, to: Group) => { const m = new Mesh(kit[k], mat); to.add(m); return m; };
  root.add(tip); tip.add(top);
  mesh('body', top);
  const gun = mesh('gun', top), arms = [0, 1].map(() => [mesh('upper', top), mesh('lower', top)]), legs = [0, 1].map(() => [mesh('thigh', tip), mesh('shin', tip)]);
  const now: Pose = { speed: 0, strafe: 0, crouch: 0, aim: 0, down: 0, reload: 0, flinch: 0, pitch: 0 }, a = new Vector3(), b = new Vector3(), pole = new Vector3();
  const long = outfit.gun === 'rifle';
  let step = 0, clock = next * 1.7;
  const pose = (p: Partial<Pose>, dt: number) => {
    // Eased here, so callers can pass plain on and off.
    for (const k of Object.keys(p) as (keyof Pose)[]) now[k] = k === 'reload' || k === 'flinch' ? p[k]! : damp(now[k], p[k]!, k === 'down' ? 9 : 14, dt);
    clock += dt;
    const { crouch, aim, down, reload, flinch } = now, pace = Math.hypot(now.speed, now.strafe), go = clamp(pace / 4.5, 0, 1.5) * (1 - down), run = smoothstep(4.8, 6.6, pace);
    step += (pace / lerp(1.5, 2.5, clamp(pace / 7, 0, 1))) * Math.PI * dt;
    const low = crouch * 0.42 + run * 0.05, bob = Math.abs(Math.sin(step)) * 0.045 * Math.min(1, go), hip = HIP - low - bob, breath = Math.sin(clock * 1.9) * 0.006;
    // Falling: over backwards onto the ground.
    tip.rotation.set(down * 1.5, 0, 0); tip.position.set(0, down * 0.16, down * -0.35);
    top.position.set(0, hip, 0);
    top.rotation.set(now.pitch * (1 - down) * lerp(0.35, 0.9, aim) - crouch * 0.12 - run * 0.22 + flinch * 0.28, flinch * 0.25 + Math.sin(step) * 0.07 * go * (1 - aim), 0, 'YXZ');
    const fx = pace > 0.05 ? now.strafe / pace : 0, fz = pace > 0.05 ? -now.speed / pace : 0, long2 = Math.min(0.42, 0.13 + pace * 0.055) * Math.min(1, go * 2);
    [-1, 1].forEach((s, i) => {
      const t = step + (i ? Math.PI : 0), swing = Math.sin(t) * long2, lift = Math.max(0, Math.cos(t)) * (0.09 + run * 0.2) * Math.min(1, go);
      a.set(s * 0.1, hip - 0.02, 0); b.set(s * (0.12 + crouch * 0.05) + fx * swing, 0.03 + lift, fz * swing + crouch * (i ? 0.2 : -0.16) + run * lift * 0.9);
      if (down > 0) b.lerp(pole.set(s * 0.2, hip - 0.82 + i * 0.14, -0.08), down);
      limb(legs[i][0], legs[i][1], a, b, THIGH, SHIN, pole.set(s * 0.15, 0, -1));
    });
    // The gun hangs across the body, or sits at the shoulder on the line of sight.
    const busy = reload > 0 ? smoothstep(0, 0.12, reload) * smoothstep(1, 0.88, reload) : 0, up = aim * (1 - busy * 0.45) * (1 - down);
    gun.position.set(lerp(0.05, long ? 0.12 : 0.05, up), lerp(long ? 0.24 : 0.12, long ? 0.55 : 0.6, up) + breath - down * 0.05, lerp(long ? -0.27 : -0.26, long ? -0.3 : -0.5, up) + flinch * 0.05);
    gun.rotation.set(lerp(long ? -0.35 : -0.7, 0, up) + busy * 0.5 - run * 0.1, lerp(long ? 0.75 : 0.1, 0, up), lerp(0, 0, up) - busy * 0.4, 'YXZ');
    q.setFromEuler(gun.rotation);
    const hand = (x: number, y: number, z: number, out: Vector3) => out.set(x, y, z).applyQuaternion(q).add(gun.position);
    a.set(0.225, 0.5, 0); limb(arms[1][0], arms[1][1], a, long ? hand(0.01, -0.09, 0.1, b) : hand(0, -0.05, 0.01, b), ARM, FORE, pole.set(0.7, -0.8, 0.35));
    a.set(-0.225, 0.5, 0);
    const grip = Math.sin(clamp((reload - 0.1) / 0.75, 0, 1) * Math.PI);
    if (long) hand(-0.01, -0.03 - grip * 0.2, -0.24 + grip * 0.2, b);
    else hand(-0.02, -0.06, 0.02, b).lerp(pole.set(-0.3, 0.02, -0.05), (1 - up) * (1 - busy));
    if (down > 0) b.lerp(pole.set(-0.55, 0.42, 0.05), down);
    limb(arms[0][0], arms[0][1], a, b, ARM, FORE, pole.set(-0.6, -0.8, 0.3));
  };
  pose({}, 0);
  return { root, pose, muzzle: (out) => { gun.updateWorldMatrix(true, false); return gun.localToWorld(out.set(0, 0.01, long ? -0.62 : -0.2)); } };
}
