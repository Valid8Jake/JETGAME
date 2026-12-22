import { Group, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { Game, JetModel, World } from '@/contracts';
import { damp, forwardOf, lookQuat } from '@/core/math';
import type { Director, FxCore, LastKill } from '@/fx';
import { buildJet } from '@/jets';
import { at, INK, mono } from '@/ui/kit';

const KEEP = 5, LEAD = 1.2, LENGTH = 3, SPEED = 0.8;
interface Pose { t: number; pos: Vector3; quat: Quaternion }
export type Tape = Map<string, Pose[]>;
/** Where a jet was at a moment on the tape. False before it starts or once it ends. */
export function poseAt(list: Pose[] | undefined, t: number, pos: Vector3, quat: Quaternion): boolean {
  if (!list?.length || t < list[0].t || t > list[list.length - 1].t) return false;
  let i = 1; while (i < list.length - 1 && list[i].t < t) i++;
  const b = list[Math.min(i, list.length - 1)], a = list[Math.max(0, i - 1)], k = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
  pos.lerpVectors(a.pos, b.pos, k); quat.slerpQuaternions(a.quat, b.quat, k);
  return true;
}
/** Three places to watch from. The best sees the kill, stays out of the ground and is close, in that order. */
export function bestView(world: Pick<World, 'sweep' | 'height'>, kill: Vector3, way: Vector3): Vector3 {
  const side = new Vector3(way.z, 0, -way.x); if (side.lengthSq() < 0.01) side.set(1, 0, 0); side.normalize();
  const spots = [
    kill.clone().addScaledVector(side, 58).addScaledVector(way, 18).add(new Vector3(0, 9, 0)),
    kill.clone().addScaledVector(way, 75).addScaledVector(side, -16).add(new Vector3(0, 14, 0)),
    kill.clone().addScaledVector(side, -45).addScaledVector(way, 30).add(new Vector3(0, -22, 0)),
  ];
  let best = spots[0], top = -Infinity;
  spots.forEach((s, i) => {
    const under = Math.max(0, world.height(s.x, s.z) + 5 - s.y); s.y += under;
    const score = (world.sweep(s, kill, 0.5) ? -100 : 0) - under * 0.4 - i;
    if (score > top) { top = score; best = s; }
  });
  return best;
}

/** Tapes the last few seconds and shows the match-winning kill again, once, from the best of three cameras. */
export function createReplay(g: Game, fx: FxCore, director: Director) {
  const tape: Tape = new Map(), camera = new PerspectiveCamera(48, 16 / 9, 0.5, 16000), root = new Group();
  const p = new Vector3(), q = new Quaternion(), look = new Vector3(), way = new Vector3();
  const stage = document.querySelector<HTMLElement>('#stage'), bars = at({ inset: 0, pointerEvents: 'none', display: 'none' },
    at({ left: -2000, right: -2000, top: 0, height: 60, background: INK }), at({ left: -2000, right: -2000, bottom: 0, height: 60, background: INK }), mono('REPLAY. PRESS ANYTHING TO SKIP', 30, { position: 'absolute', left: 0, top: 15, width: 1440, textAlign: 'center' }));
  stage?.append(bars);
  let kill: LastKill | null = null, wait = 0, clock = 0, playing = false, boomed = false, actors: { id: string; model: JetModel; frames: Pose[] }[] = [], unhush = () => {};
  const skip = () => { if (playing && clock > 0.25) stop(); };
  const stop = () => {
    if (playing) { removeEventListener('keydown', skip); removeEventListener('pointerdown', skip); }
    playing = false; kill = null; bars.style.display = 'none'; unhush(); root.removeFromParent(); root.clear(); actors = [];
  };
  const start = () => {
    const k = kill!, ids = [k.by, k.target.id];
    actors = ids.flatMap((id) => { const j = g.jets.get(id), frames = tape.get(id); if (!j || !frames?.length) return []; const model = buildJet(j.loadout.jet, j.loadout.skin); model.setBurn(0.7); root.add(model.root); return [{ id, model, frames: [...frames] }]; });
    if (actors.length < 2) return stop();
    forwardOf(poseAt(actors[1].frames, k.time - 0.1, p, q) ? q : k.target.quat, way);
    camera.position.copy(bestView(g.world, k.pos, way)); camera.lookAt(k.pos);
    playing = true; clock = 0; boomed = false; g.world.scene.add(root); bars.style.display = ''; director.card.clear();
    addEventListener('keydown', skip); addEventListener('pointerdown', skip);
  };
  const off = g.bus.on((e) => { if (e.t === 'end' && e.result === 'win' && director.last && g.time - director.last.time < 1.5) { kill = director.last; wait = 1.3 - (g.time - kill.time); } });
  return {
    update(dt: number, real: number): PerspectiveCamera | null {
      if (!playing) {
        for (const j of g.jets.values()) {
          let l = tape.get(j.id); if (!l) tape.set(j.id, (l = []));
          if (dt > 0 && j.alive && (!l.length || g.time - l[l.length - 1].t > 0.015)) l.push({ t: g.time, pos: j.viewPos.clone(), quat: j.viewQuat.clone() });
          while (l.length && g.time - l[0].t > KEEP) l.shift();
        }
        if (!kill || (wait -= real) > 0) return null;
        start(); if (!playing) return null;
      }
      clock += real;
      const pads = navigator.getGamepads?.() ?? [];
      if (clock > LENGTH || (clock > 0.4 && pads.some((x) => x?.buttons.some((b) => b.pressed)))) { stop(); return null; }
      const k = kill!, t = k.time - LEAD + clock * SPEED;
      for (const id of g.jets.keys()) { const m = g.model?.(id); if (m) m.root.visible = false; }
      for (const a of actors) {
        const on = poseAt(a.frames, t, p, q) && !(a.id === k.target.id && t >= k.time);
        a.model.root.visible = on;
        if (on) { a.model.root.position.copy(p); a.model.root.quaternion.copy(q); if (a.id === k.target.id) look.copy(p); }
      }
      if (!boomed && t >= k.time) { boomed = true; look.copy(k.pos); fx.blast(k.pos, 15, undefined, true); director.wreck(k.target, k.pos, k.target.quat, k.ending, 0.15); unhush = fx.hush(k.pos, 40); }
      if (t >= k.time) look.lerpVectors(look, k.pos, 0.1);
      camera.quaternion.slerp(lookQuat(p.copy(look).sub(camera.position)), 1 - Math.exp(-12 * real));
      camera.fov = damp(camera.fov, t < k.time ? 40 : 52, 3, real); camera.updateMatrixWorld();
      return camera;
    },
    dispose() { off(); stop(); bars.remove(); },
  };
}
