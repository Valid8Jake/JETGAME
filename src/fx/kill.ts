import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { Game, GameEvent, InputHub, JetState } from '@/contracts';
import { forwardOf, smoothstep, upOf } from '@/core/math';
import { createBreaks } from './breaks';
import { createCard, type Card } from './card';
import type { FxCore } from './index';
import { createMoment, KILL, worldSpeed, type Moment } from './moment';
import { killLine, skillLines } from './names';
import { createSpeedLines } from './speed';
import { createWreck, ENDINGS, type Ending, type Wreck } from './wreck';

type Down = Extract<GameEvent, { t: 'down' }>;
/** What the last kill looked like, kept for the replay. */
export interface LastKill { time: number; by: string; target: JetState; pos: Vector3; ending: Ending }
interface Running { m: Moment; e: Down; pos: Vector3; wreck: Wreck | null; line: string; extras: string[]; unhush: () => void; lead: boolean; close?: boolean }
export interface Director {
  card: Card;
  /** Call first each frame with the world's step. Returns the real step. */
  update(dt: number, cam: PerspectiveCamera, view: 'chase' | 'cockpit'): number;
  /** Hold the picture still, online only. */
  hold: boolean;
  last: LastKill | null;
  /** Break a jet up for show, without a kill card. */
  wreck(j: Pick<JetState, 'loadout' | 'vel'>, pos: Vector3, quat: Quaternion, ending: Ending, delay: number): Wreck;
}
/** Which way it goes, by how it died. Never the same twice in a row. */
export function pickEnding(weapon: string, last: Ending | null, roll: number): Ending {
  const pool = (weapon === 'gun' ? ['half', 'half', 'dive', 'wing'] : weapon === 'crash' ? ['apart', 'half'] : ['apart', 'apart', 'wing', 'dive']) as Ending[];
  const left = pool.filter((e) => e !== last);
  return (left.length ? left : ENDINGS.filter((e) => e !== last))[Math.floor(roll * 0.9999 * (left.length || 3))];
}

/** Listens to the match and stages the kill, wrecks, breaking scenery, hit sparks and the cobra. One per match. */
export function createDirector(g: Game, fx: FxCore, hub: InputHub, kick: (away: Vector3, metres: number) => void): Director {
  const card = createCard(), breaks = createBreaks(fx, g.world), speed = createSpeedLines(fx), wrecks: Wreck[] = [], running: Running[] = [], recent = new Map<string, number>();
  const f = new Vector3(), u = new Vector3(), v = new Vector3(), hurtMate = new Map<string, number>();
  let clock = 0, lastEnding: Ending | null = null, lastFreeze = -9, cobraEnd = -9, missiles = 0, slowed = false, flashing = false, cam = new PerspectiveCamera();
  const enemyOf = (id: string) => (g.jets.get(id)?.team ?? g.targets.get(id)?.team) !== g.me.team;
  const knock = () => { fx.shake(0.22); hub.vibrate(0.15, 0.35, 60); };
  const addWreck = (j: Pick<JetState, 'loadout' | 'vel'>, pos: Vector3, quat: Quaternion, ending: Ending) => {
    const w = createWreck(fx, g.world, j.loadout, pos, quat, j.vel, ending, knock);
    wrecks.push(w); if (wrecks.length > 5) wrecks.shift()!.dispose();
    return w;
  };
  const d: Director = {
    card, hold: false, last: null,
    wreck(j, pos, quat, ending, delay) { const w = addWreck(j, pos, quat, ending); fx.later(delay, () => w.breakUp()); return w; },
    update(dt, camera, view) {
      cam = camera;
      const real = slowed && !g.online ? dt / g.timeScale : dt;
      clock += real;
      d.hold = false;
      let speedNow = 1;
      for (let i = running.length - 1; i >= 0; i--) {
        const k = running[i];
        for (const c of k.m.step(real)) cue(k, c);
        if (k.lead) { speedNow = Math.min(speedNow, worldSpeed(k.m.t, g.settings.killSlow)); if (g.online && k.m.t < KILL.flash) d.hold = true; }
        if (k.m.done) running.splice(i, 1);
      }
      if (!g.online && (slowed || speedNow < 1)) { g.timeScale = speedNow; slowed = speedNow < 1; }
      for (let i = wrecks.length - 1; i >= 0; i--) { wrecks[i].update(dt); if (wrecks[i].done) wrecks.splice(i, 1); }
      for (const j of g.jets.values()) if (j.alive && j.cobra > 0) vapour(j, dt);
      if (g.me.cobra > 0) cobraEnd = clock;
      card.overshot(overshooter(), cam);
      card.update(real, view === 'cockpit' && g.me.alive);
      speed(dt, fx.eye, g.me.vel, g.settings.speedLines && g.me.alive ? smoothstep(285, 330, g.me.speed) : 0);
      return real;
    },
  };
  const cue = (k: Running, c: keyof typeof KILL) => {
    const soft = g.settings.flash === 'soft';
    if (c === 'freeze') k.wreck?.white(k.lead);
    else if (c === 'flash') { if (k.lead) { if ((flashing = !soft && fx.limit.ask(2))) card.screen('white'); hub.vibrate(1, 1, 90); } }
    else if (c === 'flip') { if (k.lead && flashing) card.screen('flip'); }
    else if (c === 'clear') { card.screen(null); k.wreck?.white(false); }
    else if (c === 'boom') {
      const p = k.wreck?.pos ?? k.pos, near = p.distanceTo(fx.eye);
      fx.blast(p, k.wreck ? 15 : 12, k.wreck ? v.copy(g.jets.get(k.e.target)?.vel ?? v.set(0, 0, 0)).multiplyScalar(0.35).clone() : undefined, true);
      fx.shake(Math.min(1.2, 0.35 + 90 / Math.max(80, near)));
      kick(f.copy(fx.eye).sub(p).normalize(), Math.min(5, 1.5 + 250 / Math.max(80, near)));
      hub.vibrate(0.9, 0.35, 700);
      k.close = p.distanceTo(g.me.pos) < 150;
    } else if (c === 'breakup') { k.wreck?.breakUp(); if (k.close) card.soot(); }
    else if (c === 'card') card.kill(k.line, k.e.streak, k.extras, KILL.over - KILL.card);
    else if (c === 'normal') { k.unhush(); fx.mark('star', (k.wreck?.pos ?? k.pos).clone().addScaledVector(v.set(...g.world.look.sunDir).normalize(), 12), 26, 0.9, '#fff3d0'); }
  };
  const down = (e: Down) => {
    if (clock - (recent.get(e.target) ?? -9) < 0.5) return;
    recent.set(e.target, clock);
    const j = g.jets.get(e.target), mine = e.by === g.me.id && e.target !== g.me.id && enemyOf(e.target), pos = j ? j.pos.clone() : new Vector3().fromArray(e.pos);
    const ending = pickEnding(e.weapon, lastEnding, fx.random()); if (j) lastEnding = ending;
    const wreck = j ? addWreck(j, pos, j.quat, ending) : null;
    if (!mine) {
      // Someone else's, or your own: the same wreck, with nothing done to time or the screen.
      fx.explosion(pos, 14);
      if (wreck) fx.later(0.22, () => wreck.breakUp());
      return;
    }
    const facts = { cobraAgo: clock - cobraEnd, missilesFired: missiles, roundsLeft: g.me.ammo.reduce((a, b) => a + b, 0), savedMate: clock - (hurtMate.get(e.target) ?? -99) < 5 };
    // Two kills in a breath: the second skips the freeze, so the stick never feels stuck.
    const lead = clock - lastFreeze > 1; if (lead) lastFreeze = clock;
    running.push({ m: createMoment(), e, pos, wreck, line: killLine(g, e), extras: skillLines(e, facts), unhush: fx.hush(pos, 60), lead });
    if (j) d.last = { time: g.time, by: g.me.id, target: j, pos: pos.clone(), ending };
  };
  /** White mist torn off the wings while a jet stands on its tail. */
  let mist = 0;
  const vapour = (j: JetState, dt: number) => {
    if (j.cobra > 1.2 || (mist += dt) < 0.045) return; mist = 0;
    upOf(j.quat, u); forwardOf(j.quat, f);
    for (let i = 0; i < 2; i++) fx.puff({ pos: v.copy(j.pos).addScaledVector(u, 1 + 2 * fx.random()).add(new Vector3((fx.random() - 0.5) * 11, (fx.random() - 0.5) * 4, (fx.random() - 0.5) * 11)), vel: j.vel.clone().multiplyScalar(0.55), size: 0.6 + 0.7 * fx.random(), grow: 1.8, life: 0.45 + 0.5 * fx.random(), colour: '#f4eafc', to: '#b7a3d0', thick: 0.75, drag: 1.5 });
  };
  /** Someone who was right behind you when you pulled, and has now gone past. */
  const chasers = new Set<string>(); let pastUntil = -9, past: string | null = null;
  const overshooter = (): Vector3 | null => {
    const vel = v.copy(g.me.vel).normalize();
    for (const id of g.me.cobra > 0 || clock - cobraEnd < 1.5 ? chasers : []) { const o = g.jets.get(id); if (o?.alive && u.subVectors(o.pos, g.me.pos).dot(vel) > 5) { past = id; pastUntil = clock + 1.8; chasers.delete(id); } }
    const o = past && clock < pastUntil && g.me.alive ? g.jets.get(past) : null;
    return o?.alive ? o.viewPos : null;
  };

  const off = g.bus.on((e) => {
    if (e.t === 'broken') breaks(e.boom, e.broken);
    else if (e.t === 'down') down(e);
    else if (e.t === 'fire') { if (e.by === g.me.id && e.weapon !== 'gun') missiles++; }
    else if (e.t === 'spawn') { if (e.id === g.me.id) { missiles = 0; card.clear(); } recent.delete(e.id); }
    else if (e.t === 'cobra') {
      if (e.by !== g.me.id) return;
      card.cobra(g.settings.hints); hub.vibrate(0.4, 0.6, 500); chasers.clear();
      const dir = v.copy(g.me.vel).normalize();
      for (const o of g.jets.values()) if (o.team !== g.me.team && o.alive) { const s = u.subVectors(o.pos, g.me.pos), back = s.dot(dir); if (back < 0 && s.length() < 500) chasers.add(o.id); }
    } else if (e.t === 'hit') {
      const mate = g.jets.get(e.target); if (mate && e.target !== g.me.id && mate.team === g.me.team && e.by !== g.me.id) hurtMate.set(e.by, clock);
      if (e.weapon === 'crash') return;
      const at = new Vector3().fromArray(e.pos);
      for (let i = 0; i < 5; i++) fx.puff({ pos: at, vel: new Vector3((fx.random() - 0.5) * 40, (fx.random() - 0.3) * 40, (fx.random() - 0.5) * 40).addScaledVector(mate?.vel ?? v.set(0, 0, 0), 0.8), size: 0.25 + 0.3 * fx.random(), life: 0.25 + 0.2 * fx.random(), colour: '#fff3d0', to: '#ff9a2e', lit: true, drag: 1, fall: 10 });
      fx.puff({ pos: at, vel: mate?.vel, drag: 0.3, size: 1.1, grow: 3, life: 0.12, colour: '#fff8e0', lit: true });
      if (e.by === g.me.id && e.target !== g.me.id) { fx.shake(0.06); hub.vibrate(0, 0.25, 30); } else if (e.target === g.me.id) { fx.shake(Math.min(0.8, 0.2 + e.dmg * 0.012)); hub.vibrate(0.5, 0.5, 120); }
    }
  });
  fx.onDispose(() => { off(); for (const w of [...wrecks]) w.dispose(); if (slowed) g.timeScale = 1; card.dispose(); });
  return d;
}
