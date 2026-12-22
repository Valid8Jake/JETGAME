import { Mesh, Vector3 } from 'three';
import type { Game, Soldier } from '@/contracts';
import { makeToon } from '@/render';
import { CHARGE, GRENADE, HEIGHT } from './arms';
import { say } from './effects';
import { Parts } from './parts';
interface Item { kind: 'grenade' | 'charge'; by: string; pos: Vector3; was: Vector3; vel: Vector3; left: number; mesh: Mesh; still: boolean; beep: number }
/** Grenades in the air and charges on walls. Every machine shows them; the one whose soldier threw it sets it off. */
export function createThrown(g: Game) {
  const items: Item[] = [], mat = makeToon({ vertexColors: true, id: 61 });
  const shape = {
    grenade: new Parts().ball('#4d6b45', [0, 0, 0], 0.055, [1, 1.2, 1]).box('#1c1730', [0, 0.07, 0], [0.035, 0.035, 0.035]).box('#ffb23e', [0.03, 0.05, 0], [0.012, 0.07, 0.02]).build(),
    charge: new Parts().box('#d8a24a', [0, 0, 0.035], [0.3, 0.2, 0.07]).box('#1c1730', [0, 0, 0.075], [0.31, 0.04, 0.02]).box('#1c1730', [0.06, 0, 0.08], [0.09, 0.12, 0.03]).box('#ff7a4d', [0.06, 0.03, 0.1], [0.03, 0.03, 0.02]).build(),
  };
  const a = new Vector3(), b = new Vector3(), chest = new Vector3();
  const off = g.bus.on((e) => {
    if (e.t !== 'fire' || (e.weapon !== 'grenade' && e.weapon !== 'charge') || ![...e.pos, ...e.dir].every(Number.isFinite)) return;
    const mesh = new Mesh(shape[e.weapon], mat), pos = new Vector3().fromArray(e.pos), vel = new Vector3().fromArray(e.dir);
    if (e.weapon === 'charge') mesh.lookAt(vel);
    mesh.position.copy(pos); g.world.scene.add(mesh);
    items.push({ kind: e.weapon, by: e.by, pos, was: pos.clone(), vel, left: e.weapon === 'grenade' ? GRENADE.fuse : CHARGE.fuse, mesh, still: e.weapon === 'charge', beep: 0 });
    say(g, `fire.${e.weapon}`, pos);
  });
  /** Who is caught, worked out before the walls come down. Friends are spared, the thrower is not. */
  const splash = (i: Item, team: Soldier['team'], reach: number, dmg: number) => {
    for (const s of [...g.soldiers.values()]) {
      if (!s.alive || s.riding || (s.team === team && s.id !== i.by)) continue;
      chest.set(s.pos.x, s.pos.y + (s.crouch ? HEIGHT.crouch : HEIGHT.stand) * 0.6, s.pos.z);
      const d = chest.distanceTo(i.pos);
      if (d > reach) continue;
      // Behind something solid it only rings your ears. A charge goes through what it sits on.
      const wall = i.kind === 'grenade' && g.world.sweep(a.copy(i.pos).setY(i.pos.y + 0.15), chest, 0.01);
      g.bus.emit({ t: 'hit', target: s.id, by: i.by, dmg: dmg * Math.min(1, 1.35 * (1 - d / reach)) * (wall ? 0.15 : 1) * (s.id === i.by ? 0.6 : 1), pos: i.pos.toArray(), weapon: i.kind });
    }
    for (const t of g.targets.values()) if (t.team !== team && t.hull > 0 && !t.structure && t.pos.distanceTo(i.pos) < reach * 0.6 + t.radius) g.bus.emit({ t: 'hit', target: t.id, by: i.by, dmg: dmg * 0.6, pos: i.pos.toArray(), weapon: i.kind });
  };
  const burst = (i: Item) => {
    const who = g.soldiers.get(i.by), nade = i.kind === 'grenade';
    g.fx.explosion(i.pos, nade ? 2.6 : 2); say(g, 'foot.bang', i.pos, 1, nade ? 1 : 0.8);
    if (!who?.local) return;
    splash(i, who.team, nade ? GRENADE.reach : CHARGE.hurt, nade ? GRENADE.dmg : CHARGE.dmg);
    g.boom({ kind: 'blast', x: i.pos.x, y: i.pos.y, z: i.pos.z, radius: nade ? 3 : CHARGE.radius, dig: nade ? 0.4 : 0, power: nade ? 2 : 3, by: i.by });
  };
  return {
    tick(dt: number) {
      for (let k = items.length - 1; k >= 0; k--) {
        const i = items[k];
        i.was.copy(i.pos); i.left -= dt;
        if (i.kind === 'charge') { const n = Math.floor(i.left / (i.left < 1 ? 0.12 : 0.4)); if (n !== i.beep) { i.beep = n; say(g, 'foot.beep', i.pos, 1, i.left < 1 ? 1.3 : 1); } }
        else {
          if (i.still && g.world.height(i.pos.x, i.pos.z) < i.pos.y - 0.2 && !g.world.sweep(i.pos, a.copy(i.pos).setY(i.pos.y - 0.2), 0.06)) i.still = false;
          if (!i.still) {
            i.vel.y -= 15 * dt; b.copy(i.pos).addScaledVector(i.vel, dt);
            const h = g.world.sweep(i.pos, b, 0.06);
            if (h) {
              const into = i.vel.dot(h.normal), hard = -into;
              i.pos.copy(h.pos).addScaledVector(h.normal, h.what === 'block' ? 0.01 : 0.06);
              if (into < 0) i.vel.addScaledVector(h.normal, -1.38 * into);
              i.vel.multiplyScalar(0.72);
              if (hard > 1.5) say(g, 'foot.bounce', i.pos, Math.min(1, hard / 8));
              if (i.vel.length() < 0.7 && h.normal.y > 0.6) { i.still = true; i.vel.set(0, 0, 0); }
            } else i.pos.copy(b);
          }
        }
        if (i.left <= 0) { items.splice(k, 1); g.world.scene.remove(i.mesh); burst(i); }
      }
    },
    frame(k: number) {
      for (const i of items) { i.mesh.position.lerpVectors(i.was, i.pos, k); if (i.kind === 'grenade' && !i.still) { i.mesh.rotation.x -= 0.22; i.mesh.rotation.z += 0.13; } }
    },
    count: () => items.length,
    dispose() { off(); for (const i of items) g.world.scene.remove(i.mesh); shape.grenade.dispose(); shape.charge.dispose(); mat.dispose(); },
  };
}
