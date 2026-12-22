import { PerspectiveCamera, Vector3 } from 'three';
import type { Game, Shot } from '@/contracts';
import { WEAPONS } from '@/combat/weapons';
import { damp, lookQuat } from '@/core/math';
import { fmtKm } from '@/core/units';
import { pin } from '@/fx/card';
import { AMBER, at, css, h, INK, mono, RED } from '@/ui/kit';

const TICK = 1 / 60;
/** Seconds of holding fire before it fills the screen, so a quick tap never does. */
export const RIDE_AFTER = 0.35;
/** The picture stays on the blast this long. */
export const LINGER = 0.8;
/** Not missiles you ride: gun rounds, their SAMs, and rockets, which ripple for as long as fire is held. */
const NEVER = new Set(['gun', 'sam', 'rocket']);
/** The newest of my missiles, those with a target first. src/combat steers the cruise missile by the same rule. */
export function pickShot(shots: Iterable<Shot>, me: string): Shot | null {
  let best: Shot | null = null;
  for (const s of shots) if (s.by === me && !NEVER.has(s.weapon) && (s.target || !best?.target)) best = s;
  return best;
}

/** The seven of a swarm pod are X.1 to X.7 and are watched together. Anything else is watched alone. */
export const flightOf = (id: string, weapon: string) => (weapon === 'swarm' ? id.replace(/\.\d+$/, '') : id);
export const flightShots = (shots: Iterable<Shot>, flight: string) => [...shots].filter((s) => flightOf(s.id, s.weapon) === flight);
/** Where to look for a group: the middle, the shared heading, and how far it has spread. */
export function middleOf(list: Shot[], pos: Vector3, vel: Vector3): number {
  pos.set(0, 0, 0); vel.set(0, 0, 0);
  for (const s of list) { pos.add(s.pos); vel.add(s.vel); }
  pos.divideScalar(list.length); vel.divideScalar(list.length);
  return Math.max(...list.map((s) => s.pos.distanceTo(pos)));
}

/** Rides just behind your newest missile: a window top right, or the whole screen while fire is held. */
export function createMissileCam(g: Game) {
  const camera = new PerspectiveCamera(56, 16 / 9, 0.25, 16000), out = { camera, full: false };
  const p = new Vector3(), dir = new Vector3(), aim = new Vector3(), up = new Vector3(0, 1, 0), v = new Vector3(), blast = new Vector3(), side = new Vector3(), vel = new Vector3(), Y = new Vector3(0, 1, 0);
  let id: string | null = null, weapon = '', target: string | undefined, linger = 0, held = 0, armed = false, shut = false, left = 0, seen = g.time, fresh = true, dist = 0, spread = 0, goneWhy: string | null = null, tapFull = false, was = '';

  const stage = document.querySelector<HTMLElement>('#stage'), root = at({ inset: 0, pointerEvents: 'none' });
  const name = mono('', 28), km = mono('', 28, { color: RED }), row = { display: 'flex', justifyContent: 'space-between', padding: '8px 14px', background: INK };
  // The frame sits round the picture the renderer draws: 512 x 288, 32 from the stage's top right.
  const small = at({ right: 32, top: 32, width: 512 }, h('div', { aspectRatio: '16 / 9', boxSizing: 'border-box', border: `4px solid ${AMBER}` }), css(document.createElement('div'), row));
  small.lastElementChild!.append(name, km);
  const tip = at({ right: 32, top: 378, padding: '6px 14px', background: INK, fontSize: 28, lineHeight: 1 }, 'Keep holding fire to ride it');
  const line = mono('', 30, { position: 'absolute', left: 0, top: 15, width: 1440, textAlign: 'center' }), bracket = pin(210, RED);
  // Bars run past the stage so they reach the edges of a wide window.
  const full = at({ inset: 0 }, bracket.el, at({ left: -2000, right: -2000, top: 0, height: 60, background: INK }), at({ left: -2000, right: -2000, bottom: 0, height: 60, background: INK }), line);
  small.dataset.missile = 'window'; tip.dataset.missile = 'tip';
  root.append(small, tip, full); small.style.display = tip.style.display = full.style.display = 'none';
  stage?.append(root);

  const targetPos = () => (target ? (g.jets.get(target)?.viewPos ?? g.targets.get(target)?.pos ?? null) : null);
  const off = g.bus.on((e) => { 
    if (e.t !== 'gone' || !id || flightOf(e.id, weapon) !== id) return;
    // A swarm is over when its last missile is. One hit among them is what counts.
    if (goneWhy !== 'hit' || e.why === 'hit') { goneWhy = e.why; blast.fromArray(e.pos); }
    if (!flightShots(g.shots.values(), id).some((s) => s.id !== e.id)) linger = LINGER;
  });
  /** Behind and a little above, looking past the missile at what it wants. */
  const place = (dt: number) => {
    const want = targetPos();
    aim.copy(dir);
    if (want) { v.copy(want).sub(p); dist = v.length(); if (dist > 1 && v.normalize().dot(dir) > 0.2) aim.lerp(v, 0.6).normalize(); }
    // Level with the horizon, except in a steep dive, where "up" is carried along so the picture never spins.
    if (Math.abs(dir.y) < 0.8) up.lerp(Y, fresh ? 1 : 1 - Math.exp(-4 * dt)); else up.addScaledVector(dir, -up.dot(dir));
    up.normalize();
    const group = weapon === 'swarm', from = v.copy(p).addScaledVector(dir, group ? -22 - spread * 1.6 : -8).addScaledVector(up, group ? 6 : 2.1);
    from.y = Math.max(from.y, g.world.height(from.x, from.z) + 0.8);
    camera.position.copy(from);
    const q = lookQuat(aim, up); if (fresh) camera.quaternion.copy(q); else camera.quaternion.slerp(q, 1 - Math.exp(-9 * dt));
    fresh = false;
  };
  const cam = {
    update(dt: number, real: number, toggle: boolean): { camera: PerspectiveCamera; full: boolean } | null {
      // Time left over since the last 60 Hz step, so the picture moves as smoothly as the missile's model.
      left += dt - (g.time - seen); seen = g.time; left = ((left % TICK) + TICK) % TICK;
      const mode = g.settings.missileCam, fire = g.me.input.fireHeld && g.me.alive;
      if (toggle) { shut = !shut; tapFull = false; }
      held = fire ? held + real : 0; if (!fire) armed = false;
      const best = pickShot(g.shots.values(), g.me.id);
      if (best && flightOf(best.id, best.weapon) !== id && (linger <= 0 || !out.full)) {
        id = flightOf(best.id, best.weapon); weapon = best.weapon; linger = 0; goneWhy = null; fresh = true; up.set(0, 1, 0);
        armed = fire; tapFull = mode === 'full'; dist = 0;
      }
      const all = id ? flightShots(g.shots.values(), id) : [], s = all.length ? (all.find((x) => x.target) ?? all[0]) : null;
      if (!s && linger <= 0) { id = null; out.full = false; tapFull = false; return null; }
      if (s && linger <= 0) {
        target = s.target;
        spread = middleOf(all, p, vel);
        p.addScaledVector(vel, -TICK * (1 - left / TICK));
        if (vel.lengthSq() > 1) dir.copy(vel).normalize();
        place(dt);
      } else {
        // Hold on the blast from a safe distance. A missile that lost its target keeps watching where it went.
        linger -= real;
        if (!goneWhy) blast.copy(p);
        const back = goneWhy === 'missed' ? 14 : 34;
        side.copy(dir).multiplyScalar(-back).addScaledVector(up, back * 0.25).add(blast);
        side.y = Math.max(side.y, g.world.height(side.x, side.z) + 3);
        camera.position.lerp(side, 1 - Math.exp(-14 * real));
        camera.quaternion.slerp(lookQuat(v.copy(blast).sub(camera.position), up), 1 - Math.exp(-10 * real));
      }
      out.full = !shut && g.me.alive && ((armed && held > RIDE_AFTER) || tapFull) && mode !== 'off';
      camera.fov = damp(camera.fov, out.full ? 62 : 56, 6, real); camera.updateMatrixWorld();
      // C opens the window even when the setting is off, and shuts it otherwise.
      return (mode === 'off') === shut || out.full ? out : null;
    },
    draw(now: { full: boolean } | null) {
      const key = now ? (now.full ? 'full' : 'small') : '';
      if (key !== was) { was = key; small.style.display = key === 'small' ? '' : 'none'; tip.style.display = key === 'small' && g.settings.hints ? '' : 'none'; full.style.display = key === 'full' ? '' : 'none'; }
      if (!now) return;
      const label = (WEAPONS[weapon as keyof typeof WEAPONS]?.name ?? 'Missile').toUpperCase(), at = linger > 0 ? null : targetPos(), end = goneWhy === 'hit' ? 'HIT' : goneWhy === 'flare' ? 'FOOLED BY A FLARE' : goneWhy === 'missed' ? 'MISSED' : '';
      const far = linger > 0 ? end : at ? `${fmtKm(dist)} KM` : '';
      if (name.textContent !== label) { name.textContent = label; line.textContent = `${label}. ${weapon === 'cruise' ? 'STEER IT IN, ' : ''}LET GO TO FLY AGAIN`; }
      if (km.textContent !== far) km.textContent = far;
      bracket.show(now.full ? at : null, camera, far);
    },
    clear() { id = null; linger = 0; held = 0; out.full = false; armed = tapFull = false; },
    dispose() { off(); root.remove(); },
  };
  return cam;
}
