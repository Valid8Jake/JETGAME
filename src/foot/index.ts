/**
 * On foot: this machine's player. Moving, aiming, guns, grenades, the charge, health, picking a partner up, the gun in hand and the read-outs.
 * It also draws tracers, flashes, grenades and charges for everyone, from `fire` events. Types and who owns what: src/raid/types.ts.
 *
 * Whoever fires decides what was hit and emits `hit`. Whoever owns the soldier takes the health off and emits `fell`.
 */
import { Vector3 } from 'three';
import type { FootInput, Soldier } from '@/contracts';
import { clamp, damp, smoothstep } from '@/core/math';
import { hash2 } from '@/core/noise';
import { host, setFootHelp } from '@/input';
import type { CreateFoot, Foot, Usable } from '@/raid/types';
import { newSoldier } from '@/raid/soldier';
import { ammoOf, type Arms, CHARGE, type Did, EYE, GRENADE, gunOf, GUNS, HEIGHT, hitPerson, newArms, spread, stepArms, take } from './arms';
import { createEffects, say } from './effects';
import { createHands } from './hands';
import { createFootHud, type Prompt } from './hud';
import { type Look, type Mark, newLook, stepLook, wrap } from './look';
import { AIM, type Body, CROUCH, newBody, SPRINT, stepBody, WALK } from './move';
import { createThrown } from './thrown';

export { figure, OUTFITS, type Figure, type Outfit, type Pose } from './figure';
export { CHARGE, EYE, GRENADE, GUNS, HEIGHT, hitPerson } from './arms';
export { newBody, stepBody, type Body } from './move';

export const DOWN_FOR = 20, LIFT_FOR = 3, LIFT_REACH = 2.3, HEAL_AFTER = 5, HEAL_RATE = 30, MERCY = 2;
const TICK = 1 / 60;
interface Me {
  s: Soldier; body: Body; look: Look; arms: Arms;
  /** Sights up, 0..1. */
  zoom: number;
  /** A tap keeps these on. */
  run: boolean; low: boolean; runHeld: number; lowHeld: number;
  /** Seconds until the gun is up again after a sprint, and since last hurt. */
  raise: number; calm: number; sprint: boolean;
  /** Seconds left in which nothing hurts, after being picked up. Firing ends it. */
  mercy: number;
  /** Seconds Use has been held on something, and whether that press is spent. */
  use: number; spent: boolean; lifting: Soldier | null;
  step: number; eye: number;
  /** The tick before, to draw between the two. */
  was: { pos: Vector3; yaw: number; pitch: number; eye: number };
}
const aimDir = (yaw: number, pitch: number, out: Vector3) => out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

export const createFoot: CreateFoot = (g, o) => {
  const fx = createEffects(g), thrown = createThrown(g), hands = createHands(g), hud = createFootHud();
  const eye = new Vector3(), dir = new Vector3(), far = new Vector3(), v = new Vector3(), chips = new Map<string, number>(), seen = new Map<string, boolean>(), marks: Mark[] = [];
  let me: Me | null = null, since = 0, clock = 0, prompt: Prompt | null = null, onto = false;
  const tallOf = (s: Soldier) => (s.crouch ? HEIGHT.crouch : HEIGHT.stand);
  const eyeOf = (u: Me, out: Vector3) => out.copy(u.body.pos).setY(u.body.pos.y + u.eye);
  const foes = (s: Soldier) => [...g.soldiers.values()].filter((t) => t.team !== s.team && t.alive && !t.riding);
  const buzz = (a: number, b: number, ms: number) => host()?.input.vibrate(a, b, ms);
  const key = () => (host()?.input.active === 'touch' ? '' : host()?.input.prompt('use') ?? 'E');

  /* ---- shooting */
  const fire = (u: Me) => {
    const { s, arms: a } = u, spec = gunOf(a)!;
    const cone = spread(a, u.zoom, Math.hypot(u.body.vel.x, u.body.vel.z), !u.body.grounded, u.body.low);
    // More rounds land near the middle than at the edge.
    const r = cone * hash2(a.shots, 1, clock) ** 0.7, turn = hash2(a.shots, 2, clock) * 2 * Math.PI, pitch = u.look.pitch + a.up;
    aimDir(u.look.yaw + a.side + (Math.cos(turn) * r) / Math.max(0.2, Math.cos(pitch)), pitch + Math.sin(turn) * r, dir);
    eyeOf(u, eye); far.copy(eye).addScaledVector(dir, spec.range);
    const wall = g.world.sweep(eye, far, 0.01);
    let reach = wall?.dist ?? spec.range, who: { id: string; head: boolean; soldier: boolean } | null = null;
    for (const t of foes(s)) { const h = hitPerson(eye, dir, t.pos, tallOf(t), reach, 0.02 * g.settings.aimHelp); if (h) { reach = h.dist; who = { id: t.id, head: h.head, soldier: true }; } }
    for (const t of g.targets.values()) {
      if (t.team === s.team || t.hull <= 0 || t.structure || t.kind === 'jet') continue;
      const along = v.copy(t.pos).sub(eye).dot(dir), off = v.lengthSq() - along * along, rr = (t.radius * 0.6) ** 2, d = along - Math.sqrt(Math.max(0, rr - off));
      if (along > 0 && off < rr && d < reach) { reach = Math.max(0, d); who = { id: t.id, head: false, soldier: false }; }
    }
    g.bus.emit({ t: 'fire', by: s.id, weapon: s.weapon, id: `${s.id}:${clock}`, pos: eye.toArray(), dir: dir.toArray(), target: who?.id });
    buzz(spec.auto ? 0.18 : 0.35, 0.5, 60);
    far.copy(eye).addScaledVector(dir, reach);
    if (who) {
      const dmg = spec.dmg * (who.head ? 2 : 1) * (1 - 0.4 * smoothstep(60, 180, reach)) * (who.soldier ? 1 : 0.35);
      hud.mark(who.head);
      g.bus.emit({ t: 'hit', target: who.id, by: s.id, dmg, pos: far.toArray(), weapon: s.weapon });
    } else if (wall?.what === 'block') {
      // Glass goes with one round, planks after a dozen. Brick and concrete only take explosives.
      let name = '', need = 0;
      g.world.near(wall.pos.x, wall.pos.y, wall.pos.z, 0.06, (b) => { if (b.structure === wall.structure && b.strength <= 1) { name = `${b.structure}:${b.index}`; need = Math.min(b.hx, b.hy, b.hz) < 0.12 ? 1 : 12; } });
      if (name) {
        const n = (chips.get(name) ?? 0) + 1;
        chips.set(name, n);
        if (n >= need) { chips.delete(name); g.boom({ kind: 'blast', x: wall.pos.x, y: wall.pos.y, z: wall.pos.z, radius: 0.12, dig: 0, power: 1, by: s.id }); }
      }
    }
  };
  const act = (u: Me, d: Did) => {
    const { s, arms: a } = u;
    if (d === 'shot') { s.weapon = a.weapon; fire(u); return; }
    eyeOf(u, eye); aimDir(u.look.yaw, u.look.pitch, dir);
    if (d === 'throw') {
      v.copy(dir).multiplyScalar(GRENADE.speed).addScaledVector(u.body.vel, 0.6); v.y += GRENADE.lift;
      // Never let go of it on the far side of a wall.
      const clear = !g.world.sweep(eye, far.copy(eye).addScaledVector(dir, 0.5), 0.08);
      g.bus.emit({ t: 'fire', by: s.id, weapon: 'grenade', id: `${s.id}:${clock}`, pos: eye.addScaledVector(dir, clear ? 0.3 : 0).toArray(), dir: v.toArray() });
    } else if (d === 'place') {
      // The wider second try is for aiming exactly at the gap between two doors.
      far.copy(eye).addScaledVector(dir, CHARGE.reach);
      const thin = g.world.sweep(eye, far, 0.02), h = thin?.what === 'block' ? thin : g.world.sweep(eye, far, 0.14);
      if (h?.what !== 'block') { say(g, 'foot.empty'); hud.note('Get closer to a wall or door'); return; }
      a.charges--; take(a, a.before);
      g.bus.emit({ t: 'fire', by: s.id, weapon: 'charge', id: `${s.id}:${clock}`, pos: h.pos.toArray(), dir: h.normal.toArray() });
    } else say(g, `foot.${d}`);
  };

  /* ---- hurt, down and up again */
  const off = g.bus.on((e) => {
    const u = me;
    if (e.t === 'fell' && u && e.by === u.s.id && e.target !== u.s.id) { hud.mark(e.head, true); buzz(0.4, 0.4, 120); return; }
    if (e.t === 'raid' && e.do === 'pickup') {
      if (!u || e.id !== u.s.id || u.s.alive) return;
      u.s.alive = true; u.s.health = 50; u.s.down = 0; u.calm = 0; u.mercy = MERCY; u.low = false; say(g, 'foot.up');
      return;
    }
    if (e.t !== 'hit' || !u || e.target !== u.s.id || !u.s.alive || u.s.riding || u.mercy > 0) return;
    const { s } = u, from = g.soldiers.get(e.by)?.pos ?? v.fromArray(e.pos);
    s.health = Math.max(0, s.health - e.dmg); u.calm = 0;
    hud.hurt(Math.atan2(s.pos.x - from.x, s.pos.z - from.z), e.dmg);
    buzz(Math.min(1, 0.3 + e.dmg / 50), 0.4, 140); g.fx.shake(Math.min(0.5, e.dmg * 0.012)); say(g, 'foot.hurt');
    if (s.health > 0) return;
    s.alive = false; s.down = TICK; s.aiming = u.sprint = u.run = false; s.reload = 0; u.lifting = null; u.arms.reload = u.arms.throwing = -1;
    g.bus.emit({ t: 'fell', target: s.id, by: e.by, weapon: e.weapon ?? 'rifle', head: false, pos: s.pos.toArray() });
    buzz(1, 1, 450); say(g, 'foot.down');
  });

  /* ---- one tick */
  const findMarks = (u: Me) => {
    marks.length = 0; eyeOf(u, eye);
    foes(u.s).forEach((t, k) => {
      const chest = new Vector3(t.pos.x, t.pos.y + tallOf(t) * 0.68, t.pos.z);
      // Checking for walls costs a sweep each, so they take turns.
      if ((clock + k * 3) % 8 === 0 || !seen.has(t.id)) seen.set(t.id, chest.distanceTo(eye) < 90 && !g.world.sweep(eye, chest, 0.01));
      if (seen.get(t.id)) marks.push({ id: t.id, pos: chest, size: 0.36 });
    });
  };
  /** Nearest partner on the ground, then the nearest thing the mission put here that is in front. */
  const reach = (u: Me): { mate: Soldier | null; thing: Usable | null } => {
    let mate: Soldier | null = null, thing: Usable | null = null, best = LIFT_REACH;
    for (const m of g.soldiers.values()) if (m.team === u.s.team && m !== u.s && !m.alive && m.down > 0 && m.down < DOWN_FOR && !m.riding) { const d = m.pos.distanceTo(u.body.pos); if (d < best) { best = d; mate = m; } }
    if (mate) return { mate, thing };
    eyeOf(u, eye); aimDir(u.look.yaw, u.look.pitch * 0.5, dir); best = Infinity;
    for (const x of o.uses()) {
      v.set(...x.pos); const d = Math.min(v.distanceTo(eye), v.distanceTo(u.body.pos));
      if (d > x.reach || d > best || (d > 1 && v.sub(eye).normalize().dot(dir) < 0.35)) continue;
      best = d; thing = x;
    }
    return { mate, thing };
  };
  const tick = (u: Me, i: FootInput, dt: number) => {
    const { s, body: b, arms: a, look: l } = u;
    u.was.pos.copy(b.pos); u.was.yaw = l.yaw; u.was.pitch = l.pitch; u.was.eye = u.eye;
    findMarks(u); eyeOf(u, eye);
    stepLook(l, i, eye, u.zoom, g.settings.aimHelp, s.alive ? marks : [], dt);
    b.yaw = l.yaw;
    if (!s.alive) {
      s.down += dt; b.vel.x = b.vel.z = 0;
      stepBody(b, { x: 0, y: 0, speed: 0, crouch: true, jump: false }, g.world, dt);
      u.eye = damp(u.eye, EYE.down, 7, dt); u.zoom = damp(u.zoom, 0, 14, dt); share(u);
      return;
    }
    u.calm += dt; u.mercy = i.shoot ? 0 : Math.max(0, u.mercy - dt);
    if (u.calm > HEAL_AFTER) s.health = Math.min(100, s.health + HEAL_RATE * dt);

    const { mate, thing } = reach(u), hold = mate ? LIFT_FOR : thing?.hold ?? 0;
    if (!i.use || (!mate && !thing) || mate !== u.lifting) { u.use = 0; if (!i.use) u.spent = false; }
    u.lifting = i.use && !u.spent ? mate : null;
    if (i.use && !u.spent && (mate || thing)) {
      u.use += dt;
      if (u.use >= hold) {
        u.spent = true; u.use = 0; u.lifting = null;
        if (mate) g.bus.emit({ t: 'raid', do: 'pickup', id: mate.id, by: s.id }); else thing!.done(s);
      }
    }
    prompt = mate ? { text: 'Pick up', at: v.copy(mate.pos).setY(mate.pos.y + 0.9).clone(), part: u.use / LIFT_FOR, hold: true } : thing ? { text: thing.label, at: new Vector3(...thing.pos), part: hold ? u.use / hold : 0, hold: hold > 0 } : null;

    // A tap leaves crouch or sprint on; holding works as holding.
    if (i.crouch) { if (!u.lowHeld) { u.low = !u.low; if (u.low) u.run = false; } u.lowHeld += dt; } else { if (u.lowHeld > 0.4) u.low = false; u.lowHeld = 0; }
    if (i.sprint) { if (!u.runHeld) { u.run = !u.run; if (u.run) u.low = false; } u.runHeld += dt; } else { if (u.runHeld > 0.4) u.run = false; u.runHeld = 0; }
    const ahead = i.moveY > 0.5 && i.moveY > Math.abs(i.moveX) * 0.7, busy = i.shoot || i.aim || a.throwing >= 0 || !!u.lifting;
    if (!i.sprint && (!ahead || busy)) u.run = false;
    u.sprint = (u.run || i.sprint) && ahead && !busy && !u.low && b.low < 0.5;
    u.raise = u.sprint ? 0.16 : Math.max(0, u.raise - dt);
    let jump = i.jump;
    if (jump && u.low) { u.low = false; jump = false; }

    const up = i.aim && !!gunOf(a) && !a.draw && a.reload < 0 && a.throwing < 0 && !u.raise && !u.lifting;
    u.zoom = up ? Math.min(1, damp(u.zoom, 1.05, 13, dt)) : Math.max(0, damp(u.zoom, -0.05, 14, dt));
    const stood = b.grounded;
    stepBody(b, { x: i.moveX, y: i.moveY, speed: u.lifting ? 0 : u.sprint ? SPRINT : u.low ? CROUCH : u.zoom > 0.3 ? AIM : WALK, crouch: u.low || !!u.lifting, jump: jump && !u.lifting }, g.world, dt);
    // People do not stand inside each other.
    for (const m of g.soldiers.values()) if (m !== s && m.alive && !m.riding && Math.abs(m.pos.y - b.pos.y) < 1.5) { const dx = b.pos.x - m.pos.x, dz = b.pos.z - m.pos.z, d = Math.hypot(dx, dz); if (d < 0.6 && d > 1e-4) { const k = Math.min(0.03, 0.6 - d) / d; b.pos.x += dx * k; b.pos.z += dz * k; } }
    u.eye = damp(u.eye, EYE.stand + (EYE.crouch - EYE.stand) * b.low, 16, dt);
    // Steps up and down are eased, so stairs do not jolt.
    if (stood && b.grounded) u.eye = clamp(u.eye - (b.pos.y - u.was.pos.y) * 0.8, EYE.down, 2);
    const pace = Math.hypot(b.vel.x, b.vel.z);
    if (b.grounded && pace > 0.8 && (u.step += (pace * dt) / (u.sprint ? 1.35 : b.low > 0.5 ? 0.75 : 0.95)) >= 1) { u.step -= 1; fx.step(b.pos, u.sprint ? 1 : b.low > 0.5 ? 0.35 : 0.65); }
    if (b.landed > 3) { fx.step(b.pos, 1); hands.dip(b.landed); }

    aimDir(l.yaw, l.pitch, dir); eyeOf(u, eye);
    const thumbs = host()?.input.active === 'touch';
    onto = thumbs && !!gunOf(a) && !u.sprint && foes(s).some((t) => seen.get(t.id) && hitPerson(eye, dir, t.pos, tallOf(t), 90, 0.06 + 0.05 * g.settings.aimHelp));
    // On a phone the gun fires by itself, so the pistol pulls its own trigger again too.
    stepArms(a, u.lifting ? { ...i, shoot: false, grenade: false } : onto && a.weapon === 'pistol' ? { ...i, shoot: i.shoot && !a.trigger } : i, !u.raise && !u.lifting, u.zoom, dt, (d) => act(u, d));
    share(u);
  };
  /** What the others may read. */
  const share = (u: Me) => {
    const { s, arms: a, body: b, look: l } = u, r = ammoOf(a), gun = gunOf(a);
    s.yaw = l.yaw; s.pitch = l.pitch; s.crouch = b.low > 0.5; s.onGround = b.grounded; s.aiming = u.zoom > 0.5; s.weapon = a.weapon;
    s.ammo = r.ammo; s.spare = r.spare; s.grenades = a.grenades; s.charges = a.charges; s.reload = gun && a.reload >= 0 ? Math.max(0, gun.reload - a.reload) : 0;
  };

  const foot: Foot = {
    active: true, hud: hud.root,
    spawn(id, at) {
      const s = g.soldiers.get(id) ?? newSoldier({ id, team: 'blue', kind: 'player', at, local: true }), body = newBody();
      body.pos = s.pos; body.vel = s.vel; body.pos.set(at.x, Math.max(at.y, g.world.ground(at.x, at.z)), at.z); body.vel.set(0, 0, 0); body.yaw = at.yaw;
      Object.assign(s, { health: 100, alive: true, down: 0, riding: null, local: true });
      s.viewPos.copy(s.pos); s.viewYaw = at.yaw;
      g.soldiers.set(id, s);
      me = { s, body, look: newLook(at.yaw), arms: newArms(), zoom: 0, run: false, low: false, runHeld: 0, lowHeld: 0, raise: 0, calm: 9, mercy: 0, sprint: false, use: 0, spent: true, lifting: null, step: 0, eye: EYE.stand, was: { pos: s.pos.clone(), yaw: at.yaw, pitch: 0, eye: EYE.stand } };
      share(me); fx.muzzleOf(id, hands.muzzle);
      return s;
    },
    tick(dt, input) {
      clock++; since -= dt; prompt = null; onto = false;
      if (me && !me.s.riding) tick(me, foot.active ? input : IDLE, dt);
      thrown.tick(dt);
    },
    frame(dt, camera) {
      since = clamp(since + dt, 0, TICK);
      const k = since / TICK, u = me, see = !!camera && !!u && !u.s.riding;
      fx.frame(dt); thrown.frame(k);
      hands.root.visible = see && u!.s.alive && foot.active;
      hud.root.style.display = u && !u.s.riding && foot.active ? '' : 'none';
      if (!u || !camera || !see) return;
      const w = u.was, a = u.arms, pace = Math.hypot(u.body.vel.x, u.body.vel.z);
      eye.lerpVectors(w.pos, u.body.pos, k); eye.y += w.eye + (u.eye - w.eye) * k;
      const yaw = w.yaw + wrap(u.look.yaw - w.yaw) * k, pitch = w.pitch + (u.look.pitch - w.pitch) * k;
      hands.frame(dt, camera, { eye, yaw: yaw + a.side, pitch: pitch + a.up, arms: a, zoom: u.zoom, sprint: u.sprint, pace, grounded: u.body.grounded, down: !u.s.alive, rx: u.look.rx });
      const mate = [...g.soldiers.values()].find((m) => m.team === u.s.team && m !== u.s && !m.alive && m.down > 0 && m.down < DOWN_FOR) ?? null;
      hud.frame(dt, camera, { s: u.s, spread: spread(a, u.zoom, pace, !u.body.grounded, u.body.low), zoom: u.zoom, gun: !!gunOf(a), prompt, key: key(), yaw, mate });
    },
    eye() { const u = me; if (!u) return { pos: [0, 0, 0], yaw: 0, pitch: 0 }; eyeOf(u, eye); return { pos: [eye.x, eye.y, eye.z], yaw: u.look.yaw, pitch: u.look.pitch }; },
    rounds(n) { if (me) { const r = me.arms.rounds.rifle; r.spare = Math.min(GUNS.rifle.spare, r.spare + n); share(me); } },
    prompt: () => (prompt ? `${key()} ${prompt.text}`.trim() : ''),
    dispose() { off(); fx.dispose(); thrown.dispose(); hands.dispose(); hud.root.remove(); setFootHelp(null); if (me) g.soldiers.delete(me.s.id); },
  };
  setFootHelp({ onTarget: () => onto && foot.active, canUse: () => (foot.active && prompt ? prompt.text.toUpperCase() : false), weapon: () => (me ? `${me.s.weapon.toUpperCase()} ${me.s.ammo}` : '') });
  return foot;
};
const IDLE: FootInput = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, turnX: 0, turnY: 0, sprint: false, crouch: false, aim: false, shoot: false, jump: false, reload: false, swap: false, use: false, pick: 0, grenade: false };
