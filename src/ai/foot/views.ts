/** Draws everybody on foot who is seen from outside: guards, target, partner, friend. The same on every machine, from the soldier's state and the events alone. */
import { Group, Vector3 } from 'three';
import type { Soldier } from '@/contracts';
import type { CreateSoldierViews } from '@/raid/types';
import { type Figure, figure, type Outfit, OUTFITS } from '@/foot';
import { seedOf } from '../senses';

/** Seconds a guard lies there before a puff takes it away. */
const LIE = 9;
const SKINS = ['#c98a63', '#a86a48', '#e0ab82', '#8a5638'], pick = (id: string, n: number) => Math.abs(seedOf(id)) % n;
/** A few different people, still few enough shapes to share. */
export function outfitOf(s: Soldier): Outfit {
  if (s.kind === 'target') return OUTFITS.target;
  if (s.team === 'blue') return s.kind === 'mate' ? { ...OUTFITS.blue, skin: SKINS[1] } : OUTFITS.blue;
  return s.kind === 'tower' ? { ...OUTFITS.guard, suit: '#8a6248', vest: '#3a3448', skin: SKINS[3] } : { ...OUTFITS.guard, skin: SKINS[pick(s.id, 3)] };
}
interface Seen { who: Soldier; fig: Figure; flinch: number; lain: number; gone: boolean; reload: number }
const v = new Vector3(), up = new Vector3(0, 1.4, 0);

export const createSoldierViews: CreateSoldierViews = (g) => {
  const root = new Group(), all = new Map<string, Seen>();
  const drop = (id: string) => { const m = all.get(id); if (m) root.remove(m.fig.root); all.delete(id); };
  const off = g.bus.on((e) => {
    if (e.t === 'hit') { const m = all.get(e.target); if (m) m.flinch = 1; }
    else if (e.t === 'fell') {
      const m = all.get(e.target);
      if (!m) return;
      // A flash, a puff and they fall.
      m.flinch = 1; v.copy(m.who.viewPos).add(up);
      g.fx.puff({ pos: v, size: 0.5, grow: 5, life: 0.09, colour: '#fff3d0', lit: true });
      for (let i = 0; i < 5; i++) g.fx.puff({ pos: v, vel: new Vector3(Math.sin(i * 1.26) * 1.1, 0.5 + (i % 2) * 0.4, Math.cos(i * 1.26) * 1.1), size: 0.22, grow: 0.5, life: 0.5, colour: '#f0dcc0' });
    }
  });
  return {
    root,
    frame(dt, skip) {
      for (const [id, m] of all) if (g.soldiers.get(id) !== m.who) drop(id);
      for (const s of g.soldiers.values()) {
        let m = all.get(s.id);
        if (!m) { all.set(s.id, (m = { who: s, fig: figure(outfitOf(s)), flinch: 0, lain: 0, gone: false, reload: 0 })); root.add(m.fig.root); }
        if (s.alive) { m.lain = 0; m.gone = false; } else if (s.team === 'red' && !m.gone && (m.lain += dt) > LIE) {
          m.gone = true;
          for (let i = 0; i < 4; i++) g.fx.puff({ pos: v.copy(s.viewPos).setY(s.viewPos.y + 0.3), vel: new Vector3(Math.sin(i * 1.6), 0.7, Math.cos(i * 1.6)), size: 0.4, grow: 0.5, life: 0.6, colour: '#d8c0b0' });
        }
        const r = m.fig.root;
        r.visible = s.id !== skip && !s.riding && !m.gone;
        if (!r.visible) continue;
        r.position.copy(s.viewPos); r.rotation.y = s.viewYaw;
        m.flinch = Math.max(0, m.flinch - dt * 5);
        m.reload = s.reload > 0 ? Math.max(m.reload, s.reload) : 0;
        const c = Math.cos(s.viewYaw), n = Math.sin(s.viewYaw);
        m.fig.pose({
          speed: -s.vel.x * n - s.vel.z * c, strafe: s.vel.x * c - s.vel.z * n, crouch: s.crouch ? 1 : 0, aim: s.alive && (s.aiming || s.mood === 2) && Math.hypot(s.vel.x, s.vel.z) < 5.2 ? 1 : 0,
          down: s.alive ? 0 : 1, reload: m.reload ? Math.min(0.99, 1 - s.reload / m.reload + 0.01) : 0, flinch: m.flinch, pitch: s.pitch,
        }, dt);
      }
    },
    dispose() { off(); root.clear(); all.clear(); },
  };
};
