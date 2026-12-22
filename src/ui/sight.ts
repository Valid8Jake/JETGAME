import { type Camera, Vector3 } from 'three';
import type { CameraRig, Game, HudModel } from '@/contracts';
import { combatRules, gunOf, gunSight } from '@/combat';
import { damp, forwardOf } from '@/core/math';
import { fmtFt, toKt } from '@/core/units';
import { AMBER, at, bar, CREAM, h, INK, MINT, mono, RED, SHADOW } from './kit';

/** Where a point in the world sits on the picture: -1..1 across the 1440 x 810 stage, more when the window is wider or taller than it. */
export function onStage(p: Vector3, cam: Camera, out: Vector3): { behind: boolean } {
  out.copy(p).applyMatrix4(cam.matrixWorldInverse);
  const behind = out.z > 0;
  out.applyMatrix4(cam.projectionMatrix);
  const box = document.querySelector('#view') ?? document.documentElement, scale = Math.min(box.clientWidth / 1440, box.clientHeight / 810);
  out.x *= box.clientWidth / scale / 1440; out.y *= box.clientHeight / scale / 810;
  return { behind };
}
const svg = (size: number, body: string) => {
  const t = document.createElement('template'), r = size / 2;
  t.innerHTML = `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="${-r} ${-r} ${size} ${size}" style="position:absolute;left:${-r}px;top:${-r}px">${body}</svg>`;
  return t.content.firstElementChild as SVGSVGElement;
};
const lines = (d: string, colour: string, w = 3) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w + 4}"/><path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}"/>`;
const dot = (colour: string) => `<rect x="-4" y="-4" width="8" height="8" fill="${INK}"/><rect x="-2" y="-2" width="4" height="4" fill="${colour}"/>`;
const ticks = (from: number, to: number) => `M${-to} 0H${-from}M${from} 0H${to}M0 ${-to}V${-from}M0 ${from}V${to}`;

/**
 * The crosshair. The chase camera sits above and behind the jet, so the middle of the picture is not where the gun
 * points. This is drawn on the gun's own line, as far out as whatever it would hit.
 */
export function createSight(g: () => Game | null) {
  // Cream and open: nothing in reach. Red and closed in: hold the gun and it hits. The shape changes too, for anyone who cannot tell the colours apart.
  const idle = svg(72, lines(ticks(12, 26), CREAM) + dot(CREAM)), hot = svg(72, lines(`${ticks(28, 34)}M-26 0L0 -26L26 0L0 26Z`, RED));
  const plain = svg(72, lines(ticks(8, 16), CREAM, 2) + dot(CREAM)), tick = svg(72, lines('M-22 -22L-12 -12M22 -22L12 -12M-22 22L-12 12M22 22L12 12', AMBER));
  const text = (s: Record<string, string | number>) => mono('', 34, { textShadow: SHADOW, whiteSpace: 'nowrap', ...s });
  const kt = text({}), alt = text({ textAlign: 'right' }), boost = bar(1, AMBER, 96, 8), hull = bar(1, MINT, 96, 8);
  const left = at({ left: -330, top: -20, width: 100 }, kt, boost), right = at({ left: 230, top: -20, width: 100 }, h('div', { display: 'flex', justifyContent: 'flex-end' }, alt), hull);
  const root = at({ left: 0, top: 0 }, left, right);
  root.dataset.sight = '';
  root.append(idle, hot, plain, tick);
  const p = new Vector3(), f = new Vector3(), end = new Vector3(), v = new Vector3();
  let near = 1 / 900, want = near, look = 0, hits = 0, off = () => {}, on: Game | null = null;
  const listen = (game: Game) => {
    off(); on = game;
    off = game.bus.on((e) => { if (e.t === 'hit' && e.by === game.me.id && e.target !== e.by && e.weapon === 'gun') hits = 0.14; });
  };
  const show = (el: HTMLElement | SVGSVGElement, yes: boolean) => { const d = yes ? '' : 'none'; if (el.style.display !== d) el.style.display = d; };
  const put = (el: HTMLElement, t: string) => { if (el.textContent !== t) el.textContent = t; };
  return {
    root,
    update(dt: number, m: HudModel, rig: CameraRig, busy: boolean) {
      const game = g();
      if (!game) return;
      if (game !== on) listen(game);
      hits = Math.max(0, hits - dt);
      const me = game.me, armed = !m.hideWeapons && combatRules(game).weapons;
      if (busy || m.hideFlight || !me.alive || me.onDeck || rig.missile?.full) { show(root, false); return; }
      const s = armed ? gunSight(game, me) : null;
      forwardOf(me.viewQuat, f); p.copy(me.viewPos).addScaledVector(f, 8);
      if (s) want = 1 / Math.max(40, s.mark.pos.distanceTo(me.pos));
      else if (look-- <= 0) { look = 3; const wall = game.world.sweep(p, end.copy(p).addScaledVector(f, gunOf(game.me).range), 0.3); want = 1 / Math.max(40, wall?.dist ?? gunOf(game.me).range); }
      // Eased as one over the distance, which is how far the crosshair moves on the picture.
      near = damp(near, want, 12, dt);
      const { behind } = onStage(p.addScaledVector(f, 1 / near), rig.camera, v);
      if (behind || Math.abs(v.x) > 1.4 || Math.abs(v.y) > 0.96) { show(root, false); return; }
      show(root, true);
      root.style.transform = `translate(${Math.round(720 + v.x * 720)}px, ${Math.round(405 - v.y * 405)}px)`;
      show(plain, !armed); show(idle, armed && !s?.sure); show(hot, !!s?.sure); show(tick, hits > 0);
      // The cockpit has its own gauges, and the numbers would cover them.
      const outside = rig.view === 'chase';
      show(left, outside); show(right, outside && !rig.missile); // The missile window reaches this far in. The panel still has the height.
      if (!outside) return;
      put(kt, `${toKt(me.speed)} KT`); put(alt, `${fmtFt(me.pos.y - game.world.height(me.pos.x, me.pos.z))} FT`);
      (boost.firstChild as HTMLElement).style.width = `${me.boost}%`;
      const bit = hull.firstChild as HTMLElement; bit.style.width = `${Math.max(0, me.hull)}%`; bit.style.background = me.hull < 35 ? RED : MINT;
    },
    dispose() { off(); root.remove(); },
  };
}
