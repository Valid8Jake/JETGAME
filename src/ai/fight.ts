/** Dogfighting: patrol, chase, attack, evade. "Avoid ground" lives in steer.ts and applies to all of them. */
import type { Game, Input, JetState, Shot, Target } from '@/contracts';
import { combatRules } from '@/combat/rules';
import { WEAPONS } from '@/combat/weapons';
import { clamp, forwardOf, Vector3 } from '@/core/math';
import { hash2, noise2 } from '@/core/noise';
import { DEG } from '@/core/units';
import { SPECS } from '@/flight';
import { duelState } from '@/modes/duel/state';
import { clearLine, seedOf, type Eyes, type Track } from './senses';
import type { SkillSpec } from './skill';
import { avoid, holdSpeed, newDodge, steer, swing } from './steer';

export type State = 'patrol' | 'chase' | 'attack' | 'evade' | 'extend';
const GUN_RANGE = 900, UP = new Vector3(0, 1, 0);

/** How good each weapon is for this job, 0 = no use. */
const AIR: Record<string, (dist: number) => number> = {
  heat: (d) => (d < 1350 ? 2 : 1), radar: (d) => (d > 1150 ? 2 : 1), long: (d) => (d > 2300 ? 2.5 : d > 1200 ? 1.5 : 0.4),
  // The swarm needs room to fan out, and is spent before it gets far.
  swarm: (d) => (d > 300 && d < 1050 ? 2.2 : 0.8), rocket: (d) => (d < 700 ? 0.7 : 0.1),
};
/** With nothing else to shoot, not even the gun: closer than the first it leaves, out to the second, and comes back in to shoot. */
const ROOM: Record<string, [number, number]> = { long: [1500, 4300], radar: [450, 2000], heat: [330, 1300], swarm: [300, 1150], rocket: [90, 700] };
const HARD: Record<string, number> = { bunker: 3, cruise: 2.8, laser: 2, tank: 1.2, rocket: 1 }, SOFT: Record<string, number> = { tank: 3, radar: 1.8, rocket: 1.6, swarm: 1.5, cruise: 1.3, laser: 1, bunker: 0.5 };
/** Fired from far off, so there is no reason to fly over the target behind them. */
const STANDOFF = new Set(['tank', 'antirad', 'cruise']);

export function createFighter(id: string, skill: SkillSpec) {
  const seed = seedOf(id), dodge = newDodge(), noticed = new Map<string, number>();
  const f = new Vector3(), d = new Vector3(), los = new Vector3(), rel = new Vector3(), a = new Vector3();
  let state: State = 'patrol', shotAt = -99, stationAt = -99, flareAt = -99, circling = 0, extendTo = -1, jink = 0, jinkAt = -99, cobraAt = -99, cobraUntil = -1, passing = 0, cramped = 0, leaving = 0, lockedAt = -1, burstAt = -99;
  const roll = (n: number) => hash2(n, Math.floor(jinkAt * 7), seed);

  /** Fly along `d`, round whatever is in the way. */
  const go = (g: Game, me: JetState, dir: Vector3, speed: number, out: Input, boost = true, ahead = 1.6) => {
    if (dir.lengthSq() < 1e-6) forwardOf(me.quat, dir);
    dir.normalize();
    const danger = avoid(g, me, dodge, (_p, o) => o.copy(dir), ahead);
    if (danger) { swing(dir, dodge.h, dodge.v); speed = Math.min(speed, SPECS[me.loadout.jet].cruise * 0.8); }
    steer(me, dir, out);
    holdSpeed(g, me, speed, out, boost && !danger);
    return !danger;
  };
  /** The same in a fight, with no more stick than this pilot dares to use. Never when the ground is in the way. */
  const turn: typeof go = (g, me, dir, speed, out, boost, ahead) => {
    const clear = go(g, me, dir, speed, out, boost, ahead);
    if (clear) { out.aimX = clamp(out.aimX, -skill.pull, skill.pull); out.aimY = clamp(out.aimY, -skill.pull, skill.pull); }
    return clear;
  };
  /** The missile that matters most, once the pilot has had time to notice it. */
  const incoming = (g: Game, me: JetState): { shot: Shot; dist: number; eta: number } | null => {
    let best: { shot: Shot; dist: number; eta: number } | null = null;
    for (const s of g.shots.values()) {
      if (s.target !== me.id) continue;
      const since = noticed.get(s.id);
      if (since === undefined) { noticed.set(s.id, g.time); continue; }
      if (g.time - since < skill.react) continue;
      const dist = a.subVectors(me.pos, s.pos).length(), closing = Math.max(50, a.normalize().dot(rel.subVectors(s.vel, me.vel)));
      if (!best || dist / closing < best.eta) best = { shot: s, dist, eta: dist / closing };
    }
    if (noticed.size > 40) for (const k of noticed.keys()) if (!g.shots.has(k)) noticed.delete(k);
    return best;
  };
  /** Choose a station for this job. True once it is selected. */
  const arm = (g: Game, me: JetState, ok: (w: string) => number, out: Input): boolean => {
    let slot = -1, top = 0;
    me.loadout.stations.forEach((w, k) => { const v = me.ammo[k] > 0 ? ok(w) + (k === me.station ? 0.3 : 0) : 0; if (v > top) { top = v; slot = k; } });
    if (slot < 0) return false;
    if (slot === me.station) return true;
    // Changing over loses the lock, so do not dither.
    if (g.time - stationAt > 1) { stationAt = g.time; out.pick = (slot + 1) as Input['pick']; }
    return false;
  };
  const launch = (g: Game, me: JetState, target: string, out: Input) => {
    if (me.lock.targetId !== target || me.lock.progress < 1) { lockedAt = -1; return; }
    if (lockedAt < 0) lockedAt = g.time;
    // Nothing on the ground dodges, and a joust is over in one pass: no need to hold back there.
    const jet = g.jets.has(target) && duelState(g)?.rule !== 'joust';
    if (g.time - shotAt < skill.patience || (jet && g.time - lockedAt < skill.settle)) return;
    for (const s of g.shots.values()) if (s.target === target && (s.by === me.id || (jet && !skill.gang && g.jets.get(s.by)?.team === me.team))) return;
    shotAt = g.time; out.fire = true;
  };
  const wander = (g: Game, dir: Vector3, wide = skill.wobble) => swing(dir, (noise2(g.time * 0.8, 1, seed) - 0.5) * 2 * wide, (noise2(g.time * 0.8, 2, seed) - 0.5) * 2 * wide);

  const self = {
    get state() { return state; },
    go,
    /** Missile on the way? Deal with it and say so. */
    evade(g: Game, me: JetState, out: Input): boolean {
      const m = incoming(g, me);
      if (!m) return false;
      const cruise = SPECS[me.loadout.jet].cruise;
      // Flares work inside 700 m, and not in the last 0.4 s.
      if (me.flares > 0 && m.dist < 640 && m.eta > 0.45 && g.time - flareAt > 1.2) {
        flareAt = g.time;
        // Even good pilots miss one now and then. Rookies often do.
        if (hash2(Math.round(g.time * 60), 5, seed) < skill.flares) out.flare = true;
      }
      if (m.eta > 3.2) return false;
      state = 'evade';
      forwardOf(me.quat, f);
      los.subVectors(m.shot.pos, me.pos).normalize();
      // Put it on the wing first; then, at the last moment, turn hard into it so that it cannot follow.
      d.copy(f).addScaledVector(los, -f.dot(los));
      if (d.lengthSq() < 0.02) d.crossVectors(los, UP);
      d.normalize();
      if (m.eta < 1.3) d.addScaledVector(los, 1.6);
      d.y += m.shot.pos.y > me.pos.y ? -0.15 : 0.15;
      turn(g, me, d, m.eta < 1.3 ? cruise * 0.9 : cruise * 1.4, out);
      return true;
    },
    /** Fight one jet. */
    chase(g: Game, me: JetState, t: Track, out: Input) {
      const spec = SPECS[me.loadout.jet], now = g.time;
      forwardOf(me.quat, f);
      los.subVectors(t.pos, me.pos);
      const dist = Math.max(1, los.length());
      los.divideScalar(dist);
      const off = Math.acos(clamp(los.dot(f), -1, 1)), closing = -rel.subVectors(t.vel, me.vel).dot(los), theirs = Math.acos(clamp(-los.dot(t.nose), -1, 1));
      // Its nose is on me from behind.
      const hunted = t.seen && theirs < 16 * DEG && dist < 1000 && off > 75 * DEG;

      if (cobraUntil > now || me.cobra > 0) { out.throttle = -1; out.boost = false; out.aimX = 0; out.aimY = 1; out.roll = 0; out.gun = off < 4 * DEG && dist < GUN_RANGE; state = 'evade'; return; }
      if (hunted) {
        state = 'evade';
        if (now - jinkAt > 1.1 + roll(1) * 0.8) { jinkAt = now; jink = roll(2) < 0.5 ? -1 : 1; }
        // Aces let a close pursuer fly past.
        if (skill.cobra && spec.cobra && me.boost >= 40 && dist > 90 && dist < 330 && closing > 20 && me.speed < 238 && now - cobraAt > 12 && me.pos.y - g.world.height(me.pos.x, me.pos.z) > 90) { cobraAt = now; cobraUntil = now + 0.15; }
        // Break toward it, out of plane, and slow down so that it slides past.
        d.copy(los).addScaledVector(UP, jink * 0.7).addScaledVector(a.crossVectors(f, UP), 0.25 * jink);
        turn(g, me, d, dist < 350 ? spec.cruise * 0.5 : spec.cruise * 0.8, out, false);
        return;
      }
      const duel = duelState(g), joust = duel?.rule === 'joust' ? duel : null;
      if (joust && joust.spent.has(me.id) && !joust.passed && t.seen) {
        // The one shot is gone: get off their line, a different way each pass, and keep the speed up.
        state = 'extend';
        const way = hash2(joust.round, 11, seed) * Math.PI * 2;
        d.crossVectors(los, UP).normalize().multiplyScalar(Math.cos(way)).addScaledVector(UP, Math.sin(way) * 0.6).addScaledVector(los, 0.35);
        go(g, me, d, spec.boost, out);
        return;
      }
      // One kind of weapon and no gun: fight at the range where that weapon works.
      const only = combatRules(g).noGun.has(me.id) && !joust ? me.loadout.stations.find((w) => AIR[w]) : undefined;
      const room = only && me.loadout.stations.every((w) => w === only || !AIR[w]) ? ROOM[only] : null;
      if (room) {
        cramped = dist < room[0] && off > 20 * DEG ? cramped + 1 / 60 : Math.max(0, cramped - 1 / 30);
        // Someone just as fast on its tail means no more room is coming: turn and fight, then try again.
        if (leaving && (dist > room[1] || now > leaving)) { leaving = 0; cramped = -5; }
        else if (!leaving && cramped > (only === 'long' ? 0.5 : 3 + 3 * hash2(1, 2, seed))) leaving = now + 14;
        if (leaving) {
          state = 'extend';
          d.copy(los).multiplyScalar(-1).setY(0).normalize().add(f); d.y = clamp((g.world.height(me.pos.x, me.pos.z) + 450 - me.pos.y) / 600, -0.3, 0.4);
          go(g, me, d, spec.boost, out);
          return;
        }
      }
      // Going round and round without a shot: leave, climb, and come back from somewhere else.
      circling = dist < 1300 && off > 35 * DEG ? circling + 1 / 60 : Math.max(0, circling - 1 / 20);
      if (circling > 9 + 5 * hash2(1, 1, seed)) { circling = 0; extendTo = now + 3; }
      if (now < extendTo) {
        state = 'extend';
        d.copy(los).multiplyScalar(-0.7).add(f); d.y = me.pos.y > 1200 ? -0.35 : 0.65;
        go(g, me, d, spec.boost, out);
        return;
      }
      const mine = [...g.shots.values()].some((s) => s.by === me.id && s.weapon === 'radar' && s.target === t.id);
      state = off < 25 * DEG && dist < 2600 ? 'attack' : 'chase';
      // Follow the line to it, and how fast that line is turning, so the nose arrives on time.
      rel.subVectors(t.vel, me.vel).addScaledVector(los, closing).multiplyScalar(0.34 / dist).clampLength(0, 0.8);
      d.copy(los).add(rel).normalize();
      // Far off, cut the corner.
      if (dist > 1500 && !mine) d.copy(t.pos).addScaledVector(t.vel, Math.min(3, dist / 900)).sub(me.pos).normalize();
      wander(g, d);
      // Two jets nose to nose: both break to their own right.
      if (dist < Math.max(170, closing * 0.95) && closing > 200) passing = now + 0.45;
      if (now < passing) swing(d, 0.4, 0.12);
      if (me.pos.y > 1900) d.y -= 0.3;

      let want: number;
      if (dist > 1600) want = me.boost > 30 || out.boost ? spec.boost : spec.cruise;
      else if (off > 50 * DEG) want = spec.cruise * 0.62;
      else want = clamp(t.vel.length() + (dist - (only === 'rocket' ? 150 : 280)) * 0.35, spec.cruise * 0.45, me.boost > 25 && dist > 500 ? spec.boost : spec.cruise);
      // Gentle only in a close fight with a gun. Far off it has to be able to turn back before the edge, and with no gun it would never get a shot.
      const clear = (room || dist > 1300 ? go : turn)(g, me, d, want, out);
      if (!t.seen || t.jet.safe > 0) return;

      const free = g.rule !== 'guns';
      if (free && arm(g, me, (w) => AIR[w]?.(dist) ?? 0, out)) {
        const w = WEAPONS[me.loadout.stations[me.station]];
        // Close in the gun is better; at the edge of its range a missile runs out of puff.
        // Joust: whoever dares to shoot from further off usually wins, but nobody does it the same way every pass.
        if (joust) { if (dist > 180 && dist < 450 + 500 * hash2(joust.round, 12, seed) + 1100 * (skill.nerve - 0.5)) launch(g, me, t.id, out); }
        else if (w.id === 'rocket') out.fire = out.fireHeld = clear && dist < 650 && off < 1.5 * DEG + Math.atan((SPECS[t.jet.loadout.jet].halfSpan * 1.6) / dist);
        else if (dist > 260 && dist < w.range * (closing > 0 ? 0.92 : 0.62)) launch(g, me, t.id, out);
      }
      const real = a.subVectors(t.pos, me.pos).normalize().dot(f), width = Math.atan(SPECS[t.jet.loadout.jet].halfSpan / dist);
      const on = clear && dist < skill.reach && Math.acos(clamp(real, -1, 1)) < 2.2 * DEG + width + skill.wobble * 0.6;
      // In bursts, with a rest between them long enough to get away.
      if (on && now - burstAt > skill.burst + skill.rest) burstAt = now;
      out.gun = on && now - burstAt < skill.burst;
    },
    /** Attack something on the ground: missiles or gun from a dive, or a level bomb run for anything built of blocks. */
    strike(g: Game, me: JetState, t: Target, out: Input) {
      const spec = SPECS[me.loadout.jet], cruise = spec.cruise, high = t.structure || t.kind === 'bunker' ? 330 : 380;
      forwardOf(me.quat, f);
      los.subVectors(t.pos, me.pos);
      const flat = Math.hypot(los.x, los.z), dist = Math.max(1, los.length());
      const heading = Math.atan2(me.vel.x, -me.vel.z), bearing = Math.atan2(los.x, -los.z), miss = Math.atan2(Math.sin(bearing - heading), Math.cos(bearing - heading));
      const armed = arm(g, me, (w) => (w === 'antirad' ? (t.kind === 'sam' || t.kind === 'radar' ? 4 : 0) : ((t.structure || t.kind === 'bunker' ? HARD : SOFT)[w] ?? 0)), out);
      const w = WEAPONS[me.loadout.stations[me.station]];
      state = 'attack';
      const falling = [...g.shots.values()].some((s) => s.by === me.id && WEAPONS[s.weapon as 'laser']?.drop);
      if (now(g) < extendTo) {
        // Fly on, get some room, turn round. Keep the laser on until the bomb is down.
        out.use = falling;
        d.copy(me.vel).setY(0).normalize(); d.y = clamp((t.pos.y + high + 80 - me.pos.y) / 300, -0.3, 0.5);
        go(g, me, d, cruise, out, false, 2);
        return;
      }
      if ([...g.shots.values()].some((s) => s.by === me.id && s.target === t.id && STANDOFF.has(s.weapon))) return self.circle(g, me, t.pos, 2400, t.pos.y + high, out);
      if (flat < 900 && Math.abs(miss) > 0.6) { extendTo = g.time + 6; return void self.strike(g, me, t, out); }
      if (armed && w.drop) {
        // Level run. A bomb falls at 20 m/s², so work out how far it carries.
        d.set(los.x, 0, los.z).normalize(); d.y = clamp((t.pos.y + high - me.pos.y) / 350, -0.45, 0.45);
        const wide = Math.abs(miss) > 0.5;
        go(g, me, d, wide ? cruise * 0.7 : cruise * 0.85, out, false, 2);
        out.use = flat < 3600 && Math.acos(clamp(los.dot(f) / dist, -1, 1)) < 20 * DEG || me.lock.progress === 1 || falling;
        const drop = me.pos.y - t.pos.y, vy = me.vel.y - 4, time = drop > 20 ? (vy + Math.sqrt(vy * vy + 40 * drop)) / 20 : 0, carry = Math.hypot(me.vel.x, me.vel.z) * time;
        if (time > 0 && !wide && flat < carry + 12 && flat > carry - 60 && Math.abs(Math.sin(miss) * flat) < (w.id === 'laser' && me.lock.progress === 1 ? 120 : 14)) { out.fire = true; extendTo = g.time + 7; }
        else if (flat < carry - 60) extendTo = g.time + 6;
        return;
      }
      // Missile or gun: come down at it.
      d.copy(los).normalize();
      if (flat > 1700) d.y = clamp((t.pos.y + high - me.pos.y) / 400, -0.4, 0.4);
      // Something that stands still is easier to aim at.
      wander(g, d, skill.wobble * 0.6);
      const clear = go(g, me, d, cruise * 0.85, out, false, 1.9);
      if (dist < 420 || (!clear && dist < 900)) extendTo = g.time + 5;
      if (armed && w.id === 'rocket') out.fire = out.fireHeld = clear && dist < 1150 && Math.acos(clamp(los.dot(f) / dist, -1, 1)) < 2 * DEG + Math.atan(t.radius / dist);
      else if (armed) launch(g, me, t.id, out);
      out.gun = clear && dist < GUN_RANGE && Math.acos(clamp(los.dot(f) / dist, -1, 1)) < 2.5 * DEG + Math.atan(t.radius / dist);
    },
    /** Hold the laser on a ground target and circle it. */
    mark(g: Game, me: JetState, t: Target, out: Input) {
      los.subVectors(t.pos, me.pos);
      const flat = Math.hypot(los.x, los.z), on = me.lock.targetId === t.id && me.lock.progress === 1;
      // The laser only works with a bomb station selected; any will do.
      const k = me.loadout.stations.findIndex((w) => WEAPONS[w].drop);
      if (k >= 0 && k !== me.station && g.time - stationAt > 1) { stationAt = g.time; out.pick = (k + 1) as Input['pick']; }
      if (on || flat < 500) self.circle(g, me, t.pos, 1100, t.pos.y + 420, out);
      else { d.set(los.x, 0, los.z).normalize(); d.y = clamp(flat > 1500 ? (t.pos.y + 420 - me.pos.y) / 400 : los.y / flat, -0.6, 0.5); go(g, me, d, SPECS[me.loadout.jet].cruise * 0.8, out, false, 2); }
      out.use = flat < 3900 && clearLine(g, me.pos, t.pos);
      state = 'attack';
    },
    circle(g: Game, me: JetState, at: { x: number; y: number; z: number }, radius: number, height: number, out: Input) {
      state = 'patrol';
      const x = me.pos.x - at.x, z = me.pos.z - at.z, r = Math.hypot(x, z) || 1, side = seed & 1 ? 1 : -1, pull = clamp((r - radius) / (radius * 0.6), -1, 1);
      // Round the circle, leaning in when outside it and out when inside.
      d.set((-z / r) * side - (x / r) * pull * 1.6, 0, (x / r) * side - (z / r) * pull * 1.6).normalize();
      d.y = clamp((Math.max(height, g.world.height(me.pos.x, me.pos.z) + 120) - me.pos.y) / 400, -0.35, 0.45);
      go(g, me, d, SPECS[me.loadout.jet].cruise * 0.8, out, false, 2.2);
    },
    /** Who to fight: near, in front, and above all whoever is on a friend's tail or mine. */
    choose(g: Game, me: JetState, eyes: Eyes, near: Vector3, reach: number, friend?: JetState): Track | null {
      let best: Track | null = null, top = -Infinity;
      forwardOf(me.quat, f);
      for (const t of eyes.known()) {
        const dist = t.pos.distanceTo(me.pos);
        if (t.pos.distanceTo(near) > reach) continue;
        let score = -dist / 1000 + los.subVectors(t.pos, me.pos).normalize().dot(f) * 0.8 + (t.seen ? 1 : 0);
        for (const who of [me, friend]) if (who && a.subVectors(who.pos, t.pos).normalize().dot(t.nose) > 0.94 && who.pos.distanceTo(t.pos) < 1500) score += 2;
        if (score > top) { top = score; best = t; }
      }
      return best;
    },
  };
  const now = (g: Game) => g.time;
  return self;
}
export type Fighter = ReturnType<typeof createFighter>;
