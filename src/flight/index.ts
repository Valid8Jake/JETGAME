/** The arcade flight model, BUILD-SPEC section 5. */
import { Quaternion, Vector3 } from 'three';
import type { Game, Input, JetState, Loadout, Team } from '@/contracts';
import { roundsFor } from '@/combat/weapons';
import { clamp, damp, forwardOf, rightOf, smoothstep, upOf } from '@/core/math';
import { DEG } from '@/core/units';
import { blankInput } from '@/input/defaults';
import { forgetHover, hover } from './hover';
import { SPECS } from './specs';
export { isLanded } from './hover';
export { SPECS, JET_ORDER } from './specs';

const roundsOf = (l: Loadout) => l.stations.map((w) => roundsFor(w, SPECS[l.jet].rounds)) as JetState['ammo'];
export function newJet(id: string, team: Team, loadout: Loadout, local: boolean, bot: boolean): JetState {
  return {
    id, team, loadout, local, bot, pos: new Vector3(), quat: new Quaternion(), vel: new Vector3(), speed: 0, g: 1, boost: 100, hull: 100,
    ammo: roundsOf(loadout), station: 0, flares: 3, cobra: 0, lock: { targetId: null, progress: 0 }, threat: false, alive: true, onDeck: false, safe: 0, gear: false,
    noseWheel: true, hook: true, backSeat: null, input: blankInput(), viewPos: new Vector3(), viewQuat: new Quaternion(),
  };
}
export function resetJet(s: JetState, pos: Vector3, quat: Quaternion, speed: number) {
  s.pos.copy(pos); s.quat.copy(quat); s.speed = speed; forwardOf(quat, s.vel).multiplyScalar(speed);
  s.g = 1; s.boost = 100; s.hull = 100; s.ammo = roundsOf(s.loadout); s.flares = 3; s.cobra = 0; s.lock = { targetId: null, progress: 0 };
  s.threat = false; s.alive = true; s.onDeck = false; s.safe = 0; s.gear = false;
  extra.delete(s); forgetHover(s);
}

/** Per-jet memory the rest of the game does not need. */
interface Extra { px: number; py: number; roll: number; idle: number; /** The stick itself, eased before the jet answers it. */ sx: number; sy: number; sr: number; cobraWait: number; /** Seconds before a tree can hurt again. */ graze: number; /** 1 while the pilot has rolled by hand, 0 when the bank is only for looks. */ hand: number }
const extra = new WeakMap<JetState, Extra>();
const f = new Vector3(), r = new Vector3(), u = new Vector3(), v = new Vector3(), next = new Vector3(), n = new Vector3(), dq = new Quaternion();
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);

export function stepJet(g: Game, s: JetState, i: Input, dt: number): void {
  const spec = SPECS[s.loadout.jet], tr = spec.traits ?? {};
  let e = extra.get(s);
  if (!e) extra.set(s, (e = { px: 0, py: 0, roll: 0, idle: 0, sx: 0, sy: 0, sr: 0, cobraWait: 0, graze: 0, hand: 0 }));
  forwardOf(s.quat, f); rightOf(s.quat, r); upOf(s.quat, u);
  const agl = s.pos.y - g.world.height(s.pos.x, s.pos.z);

  // Speed: three throttle states, boost on top, hills cost a little and dives give a little.
  const boosting = i.boost && s.boost > 0 && s.cobra === 0;
  const th = g.rules.brake ? i.throttle : Math.max(0, i.throttle);
  let want = th > 0 ? spec.cruise * (0.6 + 0.4 * th) : th < 0 ? spec.cruise * (0.55 - 0.2 * -th) : spec.cruise * 0.55;
  if (spec.heli && th <= 0) want = 0;
  if (boosting) want = spec.boost;
  want *= f.y > 0 ? 1 - 0.12 * f.y * (tr.climb ?? 1) : 1 - 0.15 * f.y;
  const rate = boosting ? 1.4 : th < 0 ? 1.1 : want > s.speed ? 0.9 : 0.35;
  if (s.cobra === 0) s.speed = damp(s.speed, want, rate, dt);

  if (boosting) { s.boost = Math.max(0, s.boost - 28 * (tr.boostDrain ?? 1) * dt); e.idle = 0; }
  else if ((e.idle += dt) > 0.8 && g.rules.boostRefill) s.boost = Math.min(100, s.boost + 14 * (tr.boostRefill ?? 1) * (agl < 40 ? 2 : 1) * dt);

  if (spec.heli && !s.onDeck && hover(g, s, i, spec.turn, dt)) return;

  // Cobra: full brake and full pull, below 240 m/s, in four jets only.
  e.cobraWait = Math.max(0, e.cobraWait - dt);
  if (s.cobra === 0 && spec.cobra && th < -0.9 && i.aimY > 0.95 && s.speed < 240 && s.boost >= 40 && e.cobraWait === 0) {
    s.cobra = dt; s.boost -= 40; e.cobraWait = 8 + 1.9;
    g.bus.emit({ t: 'cobra', by: s.id });
  }
  const turn = spec.turn * DEG * (s.loadout.stations[3] === 'bunker' && s.ammo[3] > 0 ? 0.9 : 1);
  let grip = spec.grip;
  if (s.cobra > 0) {
    const up = spec.id === 'su35' ? 0.5 : 0.6, t = s.cobra;
    const pitchRate = t < up ? (110 * DEG) / up : t < 1.1 ? 0 : -(110 * DEG) / 0.8;
    s.quat.multiply(dq.setFromAxisAngle(X, pitchRate * dt));
    if (t < 1.1) { s.speed *= Math.exp((Math.log(0.35) / 1.1) * dt); grip = 0; }
    s.cobra = t + dt > 1.9 ? 0 : t + dt;
    s.g = 7;
  } else if (i.stick) byStick(g, s, i, e, turn, dt);
  else {
    e.sx = e.px; e.sy = e.py; e.sr = 0;
    // Nose chases the aim point, eased over about 0.12 s.
    e.px = damp(e.px, clamp(i.aimX, -1, 1), 8.3, dt);
    e.py = damp(e.py, clamp(i.aimY, -1, 1), 8.3, dt);
    const inverted = u.y < -0.5 && e.py > 0 ? 1.25 : 1;
    const slow = clamp(s.speed / (spec.cruise * 0.5), spec.heli ? 1 : 0.35, 1);
    let pitch = e.py * turn * inverted * slow;
    const yaw = -e.px * turn * slow;
    // Ground assist eases the nose up when terrain is close ahead. Off in trials.
    if (g.rules.groundAssist && s.speed > 40 && !s.onDeck) {
      const look = s.speed * 0.7, gx = s.pos.x + s.vel.x * 0.7, gz = s.pos.z + s.vel.z * 0.7;
      const clear = s.pos.y + s.vel.y * 0.7 - g.world.height(gx, gz);
      if (clear < 12) pitch += turn * 0.35 * smoothstep(12, -look * 0.15, clear) * Math.sign(u.y || 1);
    }
    // Aim is up and down on the screen while the bank is automatic, and along the wings once you roll by hand.
    const steepNow = Math.abs(f.y) > 0.9;
    if (e.hand > 0.02 || steepNow) s.quat.multiply(dq.setFromAxisAngle(X, pitch * Math.max(e.hand, steepNow ? 1 : 0) * dt));
    if (e.hand < 0.98 && !steepNow) s.quat.premultiply(dq.setFromAxisAngle(n.set(-f.z, 0, f.x).normalize(), pitch * (1 - e.hand) * dt * (u.y < -0.2 ? -1 : 1)));
    // Turning is done in the horizon plane, so a banked turn stays level.
    if (steepNow) s.quat.multiply(dq.setFromAxisAngle(Y, yaw * dt));
    else s.quat.premultiply(dq.setFromAxisAngle(Y, (yaw * dt * (u.y < -0.2 ? -1 : 1)) / Math.max(0.5, Math.hypot(f.x, f.z))));
    // Bank: by hand, or automatic up to 80 degrees in proportion to the turn.
    const bank = Math.atan2(-r.y, u.y);
    let rollRate: number;
    if (Math.abs(i.roll) > 0.05) { rollRate = i.roll * 200 * DEG; e.hand = damp(e.hand, 1, 12, dt); }
    else {
      // Upside down on purpose: settle on 180 degrees and lean from there.
      const over = g.rules.holdInverted && Math.abs(bank) > Math.PI / 2 && !i.level;
      if (over) e.hand = 1;
      const aim = over ? Math.PI + clamp(e.px, -1, 1) * 60 * DEG : clamp(e.px, -1, 1) * 80 * DEG;
      const steep = Math.abs(f.y) > 0.85;
      const auto = g.settings.autoLevel || s.bot || i.level || over || Math.abs(e.px) > 0.05;
      // Leave deliberate inverted flight alone while the pilot is pulling through.
      const hold = !over && Math.abs(bank) > 2 && e.py > 0.2 && !i.level;
      rollRate = steep || !auto || hold ? 0 : clamp((over ? Math.atan2(Math.sin(aim - bank), Math.cos(aim - bank)) : aim - bank) * 3.4, -3.4, 3.4);
      if (!steep && auto && !hold && !over && Math.abs(aim - bank) < 0.5) e.hand = damp(e.hand, 0, 4, dt);
      else if (!auto) e.hand = 1;
    }
    e.roll = damp(e.roll, rollRate, 9, dt);
    s.quat.multiply(dq.setFromAxisAngle(Z, -e.roll * dt)).normalize();
    s.g = damp(s.g, 1 + (Math.hypot(pitch, yaw) * s.speed) / 9.81 / 5.5, 6, dt);
  }

  // Velocity slides toward the nose: a little drift, no stalls.
  forwardOf(s.quat, f);
  v.copy(s.vel).normalize();
  if (s.vel.lengthSq() < 1) v.copy(f);
  v.lerp(f, 1 - Math.exp(-grip * dt)).normalize();
  s.vel.copy(v).multiplyScalar(s.speed);
  if (s.onDeck) { if (s.vel.y < 0) s.vel.y = 0; }

  next.copy(s.pos).addScaledVector(s.vel, dt).addScaledVector(g.rules.wind, dt);
  if (!s.onDeck) {
    const hit = g.world.sweep(s.pos, next, 2.2);
    e.graze = Math.max(0, e.graze - dt);
    // Online, a felled tree takes a moment to come back from the host, so one tree only hurts once.
    const free = hit?.what === 'tree' && e.graze > 0 && next.y > g.world.height(next.x, next.z) + 1;
    if (hit && !free) { if (hit.what === 'tree') e.graze = 0.4; return void strike(g, s, hit.what, hit.normal, hit.pos); }
  }
  s.pos.copy(next);
}

/** Rates in the same units as the automatic steering, so switching devices or layouts in the air is smooth. */
const STICK = {
  /** Fastest roll, radians a second, and how quickly hand and jet answer. Two steps in a row give a soft start and a soft stop. */
  roll: 185 * DEG, hand: 16, rollIn: 7.5, pitchIn: 7,
  /** Letting go stops the roll sooner than it began, so the bank ends up where you meant it. */
  handOff: 26, rollOut: 14,
  /** Rudder, and the turn a banked wing gives with no pull at all, as parts of the jet's full turn rate. */
  rudder: 0.35, lift: 0.34,
  /** How fast the nose sinks when the wings hold nothing up, radians a second at upside down. */
  sink: 7 * DEG,
};
/**
 * Flying by stick: the jet stays at the bank and climb you leave it in. A banked wing turns the jet by itself, pulling tightens
 * the turn up to the same limit as automatic steering, and steep banks let the nose sink a little.
 * The approach (rates that build up under a limit, lift that follows the bank) is learned from vazgriz/FlightSim, MIT; the code is our own.
 */
function byStick(g: Game, s: JetState, i: Input, e: Extra, turn: number, dt: number) {
  const spec = SPECS[s.loadout.jet], slow = clamp(s.speed / (spec.cruise * 0.5), spec.heli ? 1 : 0.35, 1), flat = Math.hypot(f.x, f.z);
  e.sx = damp(e.sx, clamp(i.aimX, -1, 1), STICK.hand, dt); e.sy = damp(e.sy, clamp(i.aimY, -1, 1), STICK.hand, dt); const easing = Math.abs(i.roll) < Math.abs(e.sr) || i.roll * e.sr < 0;
  e.sr = damp(e.sr, clamp(i.roll, -1, 1), easing ? STICK.handOff : STICK.hand, dt);
  e.px = damp(e.px, e.sx, STICK.pitchIn, dt); e.py = damp(e.py, e.sy, STICK.pitchIn, dt);
  const free = 1 - Math.abs(e.py), pitch = e.py * turn * slow, yaw = -e.px * STICK.rudder * turn * slow;
  // The wing's sideways lift. Fades as the pull takes over, so the two together never beat the jet's turn rate.
  const carve = r.y * STICK.lift * turn * slow * free;
  let nose = s.onDeck || g.rules.holdInverted ? 0 : -STICK.sink * 0.5 * (1 - u.y) * flat * free;
  if (g.rules.groundAssist && s.speed > 40 && !s.onDeck) {
    const clear = s.pos.y + s.vel.y * 0.7 - g.world.height(s.pos.x + s.vel.x * 0.7, s.pos.z + s.vel.z * 0.7);
    if (clear < 12) nose += turn * 0.35 * smoothstep(12, -s.speed * 0.105, clear);
  }
  // Level out: once the wings are nearly there, the nose comes to the horizon too.
  if (i.level && u.y > 0.7) nose += clamp(-Math.asin(clamp(f.y, -1, 1)) * 2, -0.5 * turn, 0.5 * turn) * free;
  s.quat.multiply(dq.setFromAxisAngle(X, pitch * dt)).multiply(dq.setFromAxisAngle(Y, yaw * dt));
  if (flat > 0.05) s.quat.premultiply(dq.setFromAxisAngle(n.set(-f.z / flat, 0, f.x / flat), nose * flat * dt));
  s.quat.premultiply(dq.setFromAxisAngle(Y, carve * dt));
  let roll = e.sr * STICK.roll;
  if (Math.abs(i.roll) < 0.02 && flat > 0.35) {
    const bank = Math.atan2(-r.y, u.y);
    if (i.level) roll = clamp(-bank * 2.6, -1.9, 1.9);
    // Nearly level counts as level: a small bank is trimmed out slowly, never pulled out of your hand.
    else if (g.settings.autoLevel && !g.rules.holdInverted) roll += -bank * 0.8 * smoothstep(9 * DEG, 4 * DEG, Math.abs(bank)) * free;
  }
  e.roll = damp(e.roll, roll, easing ? STICK.rollOut : STICK.rollIn, dt);
  // From here the automatic steering would take over as from a hand roll.
  e.hand = 1;
  s.quat.multiply(dq.setFromAxisAngle(Z, -e.roll * dt)).normalize();
  s.g = damp(s.g, 1 + (Math.hypot(pitch, yaw, carve) * s.speed) / 9.81 / 5.5, 6, dt);
}

function strike(g: Game, s: JetState, what: string, normal: Vector3, at: Vector3) {
  n.copy(normal);
  const into = -v.copy(s.vel).normalize().dot(n);
  const loss = what === 'tree' ? 14 : 16 + into * 120;
  if (what === 'tree') {
    // Clipping a tree knocks it over and hurts, but you fly on.
    g.boom({ kind: 'clip', x: at.x, y: at.y, z: at.z, radius: 5, dig: 0, power: 1, by: s.id });
    s.pos.addScaledVector(s.vel, 1 / 60);
  } else {
    s.pos.addScaledVector(n, 1.5);
    if (into > 0) s.vel.addScaledVector(n, 1.5 * into * s.speed);
    s.speed *= 0.85;
    // Turn the nose along the new path so a graze skips off instead of grinding in.
    const dir = v.copy(s.vel).normalize();
    forwardOf(s.quat, f);
    s.quat.premultiply(dq.setFromUnitVectors(f, dir)).normalize();
  }
  g.fx.shake(1);
  const dead = into > 0.42 && what !== 'tree';
  g.bus.emit({ t: 'hit', target: s.id, by: s.id, dmg: dead ? 999 : loss, pos: s.pos.toArray(), weapon: 'crash' });
  s.hull = dead ? 0 : s.hull - (loss * 100) / SPECS[s.loadout.jet].hull;
  if (s.hull <= 0) {
    s.hull = 0; s.alive = false;
    g.fx.explosion(s.pos, 14);
    g.boom({ kind: 'blast', x: s.pos.x, y: s.pos.y, z: s.pos.z, radius: 12, dig: 0.8, power: 2, by: s.id });
    g.bus.emit({ t: 'down', target: s.id, by: s.id, weapon: 'crash', dist: 0, pos: s.pos.toArray(), streak: 0 });
  }
}
