/** Everything that follows a jet's state: engines, wind, the pilot, other jets and the cockpit warnings. */
import { Vector3 } from 'three';
import type { Camera } from 'three';
import type { Game, JetId, JetState } from '@/contracts';
import { clamp, damp, smoothstep } from '@/core/math';
import { SPECS } from '@/flight/specs';
import { walker } from './listen';
import type { Mixer } from './mixer';

/** rumble, body, whine, burner levels, then pitch of the whole engine and of the whine. */
interface Family { rumble: number; body: number; whine: number; burner: number; pitch: number; blade: number; rotor?: boolean; howl?: number; loud?: number }
const FAMILY: Record<'small' | 'twin' | 'attack' | 'spy' | 'heli', Family> = {
  small: { rumble: 0.42, body: 0.4, whine: 0.075, burner: 0.62, pitch: 1.14, blade: 1.18 },
  twin: { rumble: 0.6, body: 0.42, whine: 0.055, burner: 0.75, pitch: 0.94, blade: 0.92 },
  attack: { rumble: 0.4, body: 0.34, whine: 0.13, burner: 0.4, pitch: 0.9, blade: 1.42 },
  spy: { rumble: 0.72, body: 0.46, whine: 0.04, burner: 0.95, pitch: 0.76, blade: 0.72 },
  heli: { rumble: 0.35, body: 0.2, whine: 0.06, burner: 0, pitch: 0.8, blade: 1.3, rotor: true },
};
const small: JetId[] = ['f16', 'f35', 'typhoon', 'mig29'];
/** A little of its own for each jet we fly. */
const TINT: Partial<Record<JetId, [number, number]>> = { f22: [0.98, 0.96], f15: [0.92, 1], f16: [0.98, 0.98], f18: [1.05, 1.12], typhoon: [1.05, 1.06], su35: [0.88, 0.88], f35: [0.84, 0.86], f14: [0.96, 1.08], a10: [1.02, 0.9], f117: [1.1, 0.8], sr71: [1, 1], su57: [0.93, 1.02], mig29: [0.95, 1.16] };
/** Where a jet leaves its family: one huge engine, moaning fans, a jet built to be quiet, two engines made for three times the speed of sound. `loud` is how it is heard from outside. */
const OWN: Partial<Record<JetId, Partial<Family>>> = {
  f35: { rumble: 0.6, body: 0.5, burner: 0.78, loud: 1.1 }, f14: { rumble: 0.56, body: 0.5, whine: 0.08, burner: 0.82 }, a10: { rumble: 0.34, body: 0.26, whine: 0.1, burner: 0.16, howl: 0.42, loud: 0.5 },
  f117: { rumble: 0.34, body: 0.3, whine: 0.05, burner: 0.2, loud: 0.45 }, sr71: { rumble: 0.8, body: 0.5, burner: 1.05, loud: 1.35 }, su57: { rumble: 0.62, body: 0.48, burner: 0.8 }, mig29: { rumble: 0.56, body: 0.52, whine: 0.09, burner: 0.8 },
};
export function familyOf(id: JetId): Family {
  const f = FAMILY[SPECS[id]?.heli ? 'heli' : id === 'a10' || id === 'f117' ? 'attack' : id === 'sr71' ? 'spy' : small.includes(id) ? 'small' : 'twin'], [p, b] = TINT[id] ?? [1, 1];
  return { ...f, pitch: f.pitch * p, blade: f.blade * b, ...OWN[id] };
}
interface Other { near: boolean; dist: number; passed: number }
const v = new Vector3(), w = new Vector3();

export class Engines {
  private thrust = 0; private burn = 0; private boosting = false; private wasDeck = false; private sonic = false; private g = 1;
  private beep = 0; private low = 0; private hull = 0; private creak = 0; private breath = 0; private boostLow = false; private threat = false; private deckSpeed = 0; private slammed = false;
  private others = new Map<string, Other>(); private ears = new Vector3(); private earVel = new Vector3(); private fresh = true;
  constructor(private m: Mixer) {}
  reset() { this.fresh = true; this.others.clear(); this.thrust = this.burn = 0; this.boosting = this.sonic = this.boostLow = this.threat = this.slammed = false; this.low = this.hull = 0; }

  /** Returns how shut in the listener is, 0 outside .. 1 in the cockpit. */
  update(dt: number, g: Game, cam: Camera, still: boolean): number {
    const { m } = this, me = g.me, spec = SPECS[me.loadout.jet], fam = familyOf(me.loadout.jet), now = m.now;
    const e = cam.matrixWorld.elements; v.set(e[12], e[13], e[14]);
    if (!this.fresh && dt > 0) { w.copy(v).sub(this.ears).divideScalar(dt); if (w.length() < 900) this.earVel.lerp(w, 0.2); } else { this.earVel.copy(me.vel); this.fresh = false; }
    this.ears.copy(v);
    // On foot, your aircraft is just another thing in the world: heard from where it stands, and it warns nobody.
    const foot = walker(g), inside = !foot && me.alive && v.distanceTo(me.viewPos) < 5 ? 1 : 0;
    const run = me.alive && !still, far = v.distanceTo(me.viewPos), away = 1 / (1 + (far / (foot ? 45 : 90)) ** 2), pan = foot ? m.side(me.viewPos) : 0, dull = foot ? 9000 / (1 + far / 60) : 20000, fly = run && !foot;

    // Your engine. Smoothed twice: here, and by the desk.
    const boost = run && me.input.boost && me.boost > 0 && me.cobra === 0, th = me.input.throttle;
    const want = !run ? 0 : boost ? 1 : 0.3 + 0.45 * Math.max(0, th) - 0.08 * Math.max(0, -th);
    this.thrust = damp(this.thrust, want, want > this.thrust ? 3.2 : 2.2, dt);
    this.burn = damp(this.burn, boost ? 1 : 0, boost ? 9 : 5, dt);
    const t = this.thrust, load = smoothstep(2, 8, me.g), pitch = fam.pitch * (0.72 + 0.5 * t - 0.05 * load);
    m.hold('engine.rumble', run, { gain: fam.rumble * (0.35 + 0.65 * t) * away, pitch, pan });
    m.hold('engine.body', run, { gain: fam.body * (0.12 + 0.8 * t * t + 0.18 * load) * away, pitch: pitch * 1.02, tone: Math.min(dull, 700 + 3600 * t), pan });
    m.hold('engine.whine', run, { gain: fam.whine * (0.5 + 0.7 * t) * (inside ? 2.4 : 1) * away, pitch: fam.blade * (0.55 + 0.55 * t), tone: Math.min(dull, 9000), pan });
    m.hold('engine.burner', run, { gain: fam.burner * this.burn * away, pitch: 0.82 + 0.2 * this.burn, pan });
    m.hold('engine.howl', run && !!fam.howl, { gain: (fam.howl ?? 0) * (0.35 + 0.65 * t) * away, pitch: 0.72 + 0.5 * t - 0.04 * load, pan });
    // A rotor turns at one speed; pulling and climbing make the blades slap harder, not faster.
    const agl = me.pos.y - g.world.height(me.pos.x, me.pos.z);
    m.hold('engine.rotor', run && !!fam.rotor, { gain: (0.85 + 0.35 * load + 0.25 * t) * away, pitch: 0.97 + 0.05 * t, tone: dull, pan });
    m.hold('rotor.wash', run && !!fam.rotor && agl < 30, { gain: smoothstep(30, 3, agl) * away, pan, tone: dull });
    if (!fam.rotor) {
      // Boost in layers: the intake gulps, it lights, the bottom drops, and the roar rolls off behind you.
      if (boost && !this.boosting) { const p = fam.pitch; m.play('boost.rise', { pitch: p }); m.play('jet.boost', { pitch: p, after: 0.06 }); m.play('boost.sub', { pitch: p, after: 0.06 }); m.play('boost.tail', { pitch: p, after: 0.2 }); }
      if (!boost && this.boosting && run) m.play('jet.boostEnd', { pitch: fam.pitch });
    }
    this.boosting = boost;

    // Air. Wind says how fast, ground rush says how low.
    const q = clamp(me.speed / 340, 0, 1.3), slip = me.speed > 1 ? 1 - clamp(w.set(0, 0, -1).applyQuaternion(me.quat).dot(me.vel) / me.speed, 0, 1) : 0;
    m.hold('wind.air', fly && !me.onDeck, { gain: (0.05 + 0.5 * q * q + 0.35 * load * q + slip * 0.8) * (inside ? 0.8 : 1), pitch: 0.55 + 0.6 * q, tone: 900 + 6000 * q });
    m.hold('wind.ground', fly && !fam.rotor && !me.onDeck, { gain: smoothstep(26, 5, agl) * smoothstep(50, 200, me.speed), pitch: 0.8 + 0.4 * q });
    m.hold('jet.brake', fly && !fam.rotor && !me.onDeck && th < -0.15 && me.speed > spec.cruise * 0.36, { gain: clamp(-th, 0, 1) * q * 1.3 });
    const fast = me.speed > 330;
    if (fast && !this.sonic && fly) m.play('jet.sonic');
    this.sonic = fast || (this.sonic && me.speed > 315);

    // The pilot, above 6 G.
    this.g = damp(this.g, me.g, 6, dt);
    this.creak -= dt; this.breath -= dt;
    if (fly && me.cobra === 0 && this.g > 6) {
      if (this.creak <= 0) { m.play('jet.creak', { gain: smoothstep(5, 9, this.g) + 0.3 }); this.creak = 0.8 + ((now * 7.3) % 1) * 1.3; }
      if (this.breath <= 0) { m.play('jet.breath'); this.breath = 1.5; }
    }

    // Deck: the slam on the way off, the hook on the way back. Also heard if a mode plays them itself, but never twice.
    if (me.onDeck && !this.wasDeck) { if (me.speed > 30) this.once('deck.hook', now); this.slammed = false; }
    if (me.onDeck && !this.slammed && me.speed - this.deckSpeed > 0.2 && me.speed > 8 && me.speed < 60) { this.once('deck.catapult', now); this.slammed = true; }
    if (me.onDeck) this.slammed ||= me.speed > 60;
    this.wasDeck = me.onDeck; this.deckSpeed = me.speed;
    m.hold('deck.wind', !still && me.alive && me.onDeck && me.speed < 60);

    this.cockpit(dt, g, fly, agl);
    this.passing(dt, g, still);
    return inside;
  }
  private played = new Map<string, number>();
  /** True if this may sound now. Stops a mode and this file both playing the same thing. */
  allow(id: string, now: number) { const t = this.played.get(id); if (t !== undefined && now - t < 1.5 && now >= t) return false; this.played.set(id, now); return true; }
  private once(id: string, now: number) { if (this.allow(id, now)) this.m.play(id); }

  private cockpit(dt: number, g: Game, run: boolean, agl: number) {
    const { m } = this, me = g.me, p = me.lock.targetId ? me.lock.progress : 0;
    m.hold('warn.lock', run && p > 0 && p < 1, { gain: 0.4 + 0.6 * p, pitch: 0.8 + 0.5 * p, tone: 900 + 2600 * p });
    m.hold('warn.locked', run && p >= 1, { tau: 0.008 });

    // Missile warning: quicker as it gets closer.
    let near = Infinity;
    for (const s of g.shots.values()) if (s.target === me.id && s.by !== me.id) near = Math.min(near, s.pos.distanceTo(me.pos));
    const hot = run && near < 6000, seen = run && me.threat;
    if (seen && !this.threat && !hot) m.play('warn.seen');
    this.threat = seen;
    this.beep -= dt;
    if (hot) {
      if (this.beep <= 0) { m.play('warn.missile', { pitch: near < 350 ? 1.122 : 1 }); this.beep = clamp(near / 3000, 0.1, 0.6); }
      m.duckBelow(['kill', 'warn', 'radio', 'guns', 'menu'], 4, 0.4, 0.05);
    } else this.beep = Math.min(this.beep, 0);

    // Too low: only when the way you are going meets the ground, not for flying low well.
    this.low -= dt;
    const T = 1.5, ax = me.pos.x + me.vel.x * T, az = me.pos.z + me.vel.z * T;
    const sinking = run && !SPECS[me.loadout.jet].heli && !me.onDeck && me.speed > 70 && me.cobra === 0 && agl > 2 && (me.pos.y + me.vel.y * T < g.world.height(ax, az) + 1 || me.pos.y + me.vel.y * T * 0.5 < g.world.height((me.pos.x + ax) / 2, (me.pos.z + az) / 2) + 1);
    if (sinking && this.low <= 0) { m.play('warn.low'); this.low = 0.75; }
    if (run && me.boost < 20 && !this.boostLow) { this.boostLow = true; m.play('warn.boost'); } else if (me.boost > 45) this.boostLow = false;
    this.hull -= dt;
    if (run && me.hull < 30 && this.hull <= 0) { m.play('warn.hull'); this.hull = 3.2; } else if (me.hull >= 30) this.hull = 0;
  }

  /** The three nearest other jets, with their pitch bending as they go by. */
  private passing(dt: number, g: Game, still: boolean) {
    const { m } = this, list: { s: JetState; d: number }[] = [];
    for (const s of g.jets.values()) if (s !== g.me) list.push({ s, d: s.viewPos.distanceTo(this.ears) });
    list.sort((a, b) => a.d - b.d);
    list.forEach(({ s, d }, i) => {
      const on = !still && s.alive && i < 3 && d < 3500, fam = familyOf(s.loadout.jet), burn = s.input.boost && s.boost > 0 ? 1 : 0;
      w.copy(s.viewPos).sub(this.ears).divideScalar(Math.max(1, d));
      const closing = -(s.vel.dot(w) - this.earVel.dot(w)), bend = clamp(1 + closing / 900, 0.62, 1.5), f = m.fade(d, 110), pan = m.side(s.viewPos), tone = clamp(16000 / (1 + d / 160), 380, 16000);
      // Louder from behind than from ahead, as jets are.
      const tail = 0.7 + 0.5 * w.dot(v.set(0, 0, -1).applyQuaternion(s.viewQuat));
      m.hold('engine.burner', on, { key: s.id, gain: fam.rotor ? 0 : f * tail * (0.7 + 0.6 * burn) * (fam.loud ?? 1), pitch: bend * fam.pitch, pan, tone, tau: 0.03 });
      m.hold('engine.rotor', on && !!fam.rotor, { key: s.id, gain: m.fade(d, 90) * 1.3, pitch: 1 + (bend - 1) * 0.6, pan, tone, tau: 0.03 });
      m.hold('engine.howl', on && !!fam.howl && d < 900, { key: s.id, gain: f * 0.8, pitch: bend, pan, tone, tau: 0.03 });
      m.hold('engine.whine', on && d < 700, { key: s.id, gain: f * 0.22, pitch: bend * fam.blade * 0.95, pan, tone, tau: 0.03 });
      let o = this.others.get(s.id);
      if (!o) this.others.set(s.id, (o = { near: false, dist: d, passed: 0 }));
      o.passed -= dt;
      // Take is baked with its loudest point 0.8 s in, so start it that long before the jet arrives.
      const rel = Math.max(1, closing);
      if (on && !fam.rotor && o.passed <= 0 && closing > 90 && d / rel < 0.8) { const miss = Math.sqrt(Math.max(0, d * d * (1 - Math.min(1, closing / Math.max(1, v.copy(s.vel).sub(this.earVel).length())) ** 2))); if (miss < 130) { const gain = 1 / (1 + miss / 60); m.play('jet.pass', { gain }); m.play('pass.wake', { gain: gain * (0.6 + 0.6 * burn), after: 0.78, pitch: fam.pitch }); if (s.speed > 335) m.play('jet.sonic', { gain: gain * 0.9, after: 0.8 }); o.passed = 4; } }
      o.dist = d;
    });
    for (const id of this.others.keys()) if (!g.jets.has(id)) { m.hold('engine.burner', false, { key: id }); m.hold('engine.whine', false, { key: id }); m.hold('engine.rotor', false, { key: id }); m.hold('engine.howl', false, { key: id }); this.others.delete(id); }
  }
}
