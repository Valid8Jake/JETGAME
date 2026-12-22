/** Draws everybody on foot who is seen from outside: guards, target, partner, friend. The same on every machine, from the soldier's state alone. */
import { BoxGeometry, Group, Mesh } from 'three';
import type { CreateSoldierViews } from '@/raid/types';
import { makeToon } from '@/render';

export const createSoldierViews: CreateSoldierViews = (g) => {
  const root = new Group(), all = new Map<string, Mesh>(), box = new BoxGeometry(0.5, 1.8, 0.35).translate(0, 0.9, 0);
  const red = makeToon({ color: '#b0683c', id: 20, rim: 0.7 }), blue = makeToon({ color: '#3f5a78', id: 21, rim: 0.7 }), cream = makeToon({ color: '#f0e2c0', id: 22, rim: 0.7 });
  return {
    root,
    frame(_dt, skip) {
      for (const [id, m] of all) if (!g.soldiers.has(id)) { root.remove(m); all.delete(id); }
      for (const s of g.soldiers.values()) {
        let m = all.get(s.id);
        if (!m) { all.set(s.id, (m = new Mesh(box, s.kind === 'target' ? cream : s.team === 'red' ? red : blue))); root.add(m); }
        m.visible = s.id !== skip && !s.riding;
        m.position.copy(s.viewPos); m.rotation.set(s.alive ? 0 : 1.5, s.viewYaw, 0, 'YXZ'); m.scale.y = s.crouch ? 0.67 : 1;
      }
    },
    dispose() { box.dispose(); red.dispose(); blue.dispose(); cream.dispose(); },
  };
};
