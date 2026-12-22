import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { CameraRig, Game, InputHub } from '@/contracts';
import { clamp, damp, forwardOf, lerp, lookQuat, rightOf, smoothstep, upOf } from '@/core/math';
import { DEG } from '@/core/units';
import { createDirector, type Director, type FxCore } from '@/fx';
import { createMissileCam } from './missile';
import { createReplay } from './replay';

/** Half the cockpit's fixed view height, as an angle. In the goggles the world uses it too, so panel and world turn together. */
const GOGGLES_FOV = 2 * Math.atan(0.7) / DEG;
/** How far to roll a view about its own axis to level the horizon, and how much that means: 0 looking straight up or down, 1 at the horizon. */
export function levelRoll(view: Quaternion): { angle: number; sure: number } {
  const r = rightOf(view, new Vector3()).y, u = upOf(view, new Vector3()).y;
  return { angle: Math.atan2(-r, u), sure: smoothstep(0.15, 0.45, Math.hypot(r, u)) };
}
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
/** The pilot's eye in the jet's own axes. src/cockpit builds round this point. */
export const COCKPIT_EYE = { forward: 4.6, up: 1.25 };
/**
 * Up for the chase camera: mostly the horizon, with some of the jet's bank. Upside down it follows the jet fully,
 * so there is never a moment when the two cancel out.
 */
export function chaseUp(jetUp: Vector3, out: Vector3): Vector3 {
  return out.copy(Y).lerp(jetUp, lerp(0.45, 1, smoothstep(0.1, -0.65, jetUp.y))).normalize();
}
/** Turn `up` about `ahead` part of the way to `want`, always the short way round. */
export function rollToward(up: Vector3, want: Vector3, ahead: Vector3, part: number): Vector3 {
  const flat = (v: Vector3) => v.addScaledVector(ahead, -v.dot(ahead));
  const w = flat(want.clone());
  if (w.lengthSq() < 1e-6) return up;
  w.normalize(); flat(up);
  if (up.lengthSq() < 1e-6) return up.copy(w);
  up.normalize();
  const angle = Math.atan2(ahead.dot(up.clone().cross(w)), clamp(up.dot(w), -1, 1));
  return up.applyAxisAngle(ahead, angle * part).normalize();
}

/** Chase and cockpit cameras, head look, shake, the missile cam and the final-kill replay. */
export function createCameraRig(hub: InputHub): CameraRig {
  const camera = new PerspectiveCamera(62, 16 / 9, 0.25, 16000);
  const up = new Vector3(0, 1, 0), f = new Vector3(), u = new Vector3(), r = new Vector3(), want = new Vector3(), look = new Vector3(), q = new Quaternion();
  /** Where the camera would be without shake and kick. */
  const base = new Vector3(), baseQ = new Quaternion(), kick = new Vector3(), kickV = new Vector3(), path = new Vector3();
  const head = { yaw: 0, pitch: 0, roll: 0 };
  let snap = true, shake = 0, t = 0, fov = 62, near = 1, tail = 0, level = 0, standing = false, deadFor = 0;
  let game: Game | null = null, director: Director | null = null, missiles: ReturnType<typeof createMissileCam> | null = null, replay: ReturnType<typeof createReplay> | null = null;

  const begin = (g: Game) => {
    game = g;
    const fx = g.fx as FxCore;
    director = createDirector(g, fx, hub, (away, metres) => kickV.addScaledVector(away, metres * 9));
    missiles = createMissileCam(g); replay = createReplay(g, fx, director);
    fx.onDispose(() => { missiles?.dispose(); replay?.dispose(); });
  };
  const cockpit = (dt: number, g: Game, back: boolean) => {
    base.copy(g.me.viewPos).addScaledVector(f, COCKPIT_EYE.forward).addScaledVector(u, COCKPIT_EYE.up);
    baseQ.copy(g.me.viewQuat);
    if (back) baseQ.multiply(q.setFromAxisAngle(Y, Math.PI));
    baseQ.multiply(q.setFromAxisAngle(Y, clamp(head.yaw, -150 * DEG, 150 * DEG))).multiply(q.setFromAxisAngle(X, head.pitch));
    if (g.goggles?.on && g.goggles.steady) {
      // Ease the short way round, so going upside down swings the cockpit over instead of snapping it.
      const { angle, sure } = levelRoll(baseQ), gap = angle - level;
      level += Math.atan2(Math.sin(gap), Math.cos(gap)) * sure * (snap ? 1 : 1 - Math.exp(-14 * dt));
      baseQ.multiply(q.setFromAxisAngle(Z, level));
    } else level = 0;
    baseQ.multiply(q.setFromAxisAngle(Z, head.roll));
  };
  const chase = (dt: number, g: Game, back: number, lookTarget: boolean) => {
    const me = g.me;
    // Standing on its tail the jet still travels forward, so the camera follows the path, not the nose.
    if (me.cobra > 0 && !standing && me.vel.lengthSq() > 1) path.copy(me.vel).setY(me.vel.y * 0.3).normalize();
    standing = me.cobra > 0;
    tail = damp(tail, me.cobra > 0 ? 1 : 0, me.cobra > 0 ? 14 : 3, dt);
    if (tail > 0.01) { f.lerp(path, tail).normalize(); u.lerp(Y, tail).normalize(); }
    chaseUp(u, want);
    if (snap) up.copy(want);
    rollToward(up, want, f, snap ? 1 : 1 - Math.exp(-3.5 * dt));
    const dist = lerp(27, 34, smoothstep(150, 340, me.speed)) + tail * 5;
    // In a tunnel or under a span the camera tucks in instead of sitting inside the wall.
    want.copy(me.viewPos).addScaledVector(f, -dist * back).addScaledVector(up, 8.5 - tail * 5);
    const wall = g.world.sweep(me.viewPos, want, 1.2);
    const room = wall?.what === 'block' ? clamp((wall.dist - 1.5) / me.viewPos.distanceTo(want), 0.25, 1) : 1;
    near = snap || room < near ? room : damp(near, room, 2.5, dt);
    if (near < 1) want.lerpVectors(me.viewPos, want, near);
    want.y = Math.max(want.y, g.world.height(want.x, want.z) + 2);
    if (snap) base.copy(want);
    else {
      // Ease in the jet's frame, so speed alone never leaves the camera behind.
      base.addScaledVector(me.vel, dt).addScaledVector(g.rules.wind, dt);
      base.lerp(want, 1 - Math.exp(-(near < 1 ? 16 : 7) * dt));
      base.y = Math.max(base.y, g.world.height(base.x, base.z) + 2);
    }
    look.copy(me.viewPos).addScaledVector(f, 60 * back * (1 - tail)).addScaledVector(up, 6 - tail * 3);
    const id = me.lock.targetId, target = lookTarget && id ? (g.jets.get(id)?.viewPos ?? g.targets.get(id)?.pos) : null;
    if (target) look.copy(target);
    baseQ.slerp(lookQuat(look.sub(base), up), snap ? 1 : 1 - Math.exp(-11 * dt));
  };
  /** After a crash: pull back and circle the smoke. */
  const downed = (dt: number, g: Game) => {
    deadFor += dt;
    const a = deadFor * 0.25 + 0.6, at = g.me.viewPos;
    want.set(at.x + Math.sin(a) * 62, at.y + 24, at.z + Math.cos(a) * 62);
    want.y = Math.max(want.y, g.world.height(want.x, want.z) + 8);
    base.lerp(want, 1 - Math.exp(-1.3 * dt));
    base.y = Math.max(base.y, g.world.height(base.x, base.z) + 3);
    up.lerp(Y, 1 - Math.exp(-3 * dt)).normalize();
    baseQ.slerp(lookQuat(look.copy(at).sub(base), up), 1 - Math.exp(-4 * dt));
  };

  const rig: CameraRig = {
    camera, view: 'chase', missile: null, hold: false,
    shake(a) { shake = Math.min(1.5, shake + a); },
    cut() { snap = true; missiles?.clear(); },
    update(dt, g, view, pose) {
      if (g !== game) begin(g);
      const me = g.me, real = director!.update(dt, camera, rig.view);
      rig.hold = director!.hold;
      t += real;
      if (view.view && !rig.missile?.full) { rig.view = rig.view === 'chase' ? 'cockpit' : 'chase'; snap = true; }
      // Goggles: straight through while live, eased back to centre when the data stops.
      const live = !!pose?.live, k = live ? 1 : 1 - Math.exp(-4 * real);
      head.yaw += ((live ? pose!.yaw : 0) - head.yaw) * k; head.pitch += ((live ? pose!.pitch : 0) - head.pitch) * k; head.roll += ((live ? pose!.roll : 0) - head.roll) * k;
      forwardOf(me.viewQuat, f); upOf(me.viewQuat, u);

      const inside = me.alive && rig.view === 'cockpit';
      if (!me.alive) downed(dt, g);
      else { deadFor = 0; if (inside) cockpit(dt, g, view.lookBehind); else chase(dt, g, view.lookBehind ? -1 : 1, view.lookTarget); }
      camera.position.copy(base); camera.quaternion.copy(baseQ);
      if (me.alive && !inside && Math.abs(head.yaw) + Math.abs(head.pitch) > 1e-3) camera.quaternion.multiply(q.setFromAxisAngle(Y, clamp(head.yaw, -60 * DEG, 60 * DEG))).multiply(q.setFromAxisAngle(X, clamp(head.pitch, -60 * DEG, 60 * DEG)));

      // Kick: a shove away from a blast that springs back. Runs in real time, so slow motion does not soften it.
      const amount = live || g.goggles?.on ? 0 : g.settings.shake / 7;
      for (let left = Math.min(real, 0.1); left > 0; left -= 1 / 120) { const h = Math.min(left, 1 / 120); kickV.addScaledVector(kick, -150 * h).multiplyScalar(Math.exp(-13 * h)); kick.addScaledVector(kickV, h); }
      if (inside) camera.quaternion.multiply(q.set(kick.y * 0.006 * amount, kick.dot(rightOf(me.viewQuat, r)) * 0.006 * amount, 0, 1).normalize());
      else { camera.position.addScaledVector(kick, amount); camera.position.y = Math.max(camera.position.y, g.world.height(camera.position.x, camera.position.z) + 1.5); }
      const agl = me.pos.y - g.world.height(me.pos.x, me.pos.z);
      const rough = me.alive && !me.onDeck && dt > 0 ? smoothstep(300, 345, me.speed) * 0.25 + smoothstep(25, 8, agl) * 0.25 : 0;
      shake = damp(shake, 0, 4, real);
      const a = (shake + rough) * amount * 0.006;
      camera.quaternion.multiply(q.set(Math.sin(t * 61) * a, Math.sin(t * 47 + 1) * a, Math.sin(t * 53 + 2) * a * 0.6, 1).normalize());
      const wide = me.alive ? lerp(58, 74, smoothstep(150, 340, me.speed)) : 58;
      fov = snap ? wide : damp(fov, wide, 4, dt);
      camera.fov = inside && g.goggles?.on ? GOGGLES_FOV : fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      snap = false;

      const cam = missiles!.update(dt, real, view.missileCam);
      // The small window sits where the goggles' edges blur. Holding fire still rides the missile.
      const shown = g.goggles?.on && !cam?.full ? null : cam;
      const again = replay!.update(dt, real);
      rig.missile = again ? { camera: again, full: true } : shown;
      missiles!.draw(again ? null : rig.missile);
    },
  };
  return rig;
}
