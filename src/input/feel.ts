import { Vector3 } from 'three';
import type { Game, Input } from '@/contracts';
import { forwardOf } from '@/core/math';
import { gunOf } from '@/combat/weapons';
import { host } from './host';
/** What the player feels in their hands, and the gun that fires by itself where there is no button for it. */
export interface Feel { tick(out: Input): void; onTarget(): boolean; game(): Game | null; dispose(): void }
const f = new Vector3(), d = new Vector3();
export function createFeel(buzz: (strong: number, weak: number, ms: number) => void): Feel {
  let g: Game | null = null, off: (() => void) | null = null, boosting = false, gunWait = 0, deck = false;
  const watch = () => {
    const now = host()?.game ?? null;
    if (now === g) return;
    off?.(); off = null; g = now; boosting = false; deck = !!now?.me?.onDeck;
    if (!now) return;
    off = now.bus.on((e) => {
      const me = now.me?.id;
      if (e.t === 'hit' && e.target === me) buzz(Math.min(1, 0.35 + e.dmg / 60), 0.4, 180);
      else if (e.t === 'down' && e.target === me) buzz(1, 1, 500);
      else if (e.t === 'down' && e.by === me) buzz(0.7, 0.5, 260);
      else if (e.t === 'cobra' && e.by === me) buzz(0.8, 0.6, 700);
      else if (e.t === 'fire' && e.by === me && (e.weapon === 'rifle' || e.weapon === 'pistol')) buzz(0.12, 0.45, 60);
      else if (e.t === 'fire' && e.by === me && e.weapon !== 'gun') buzz(0.5, 0.3, 140);
    });
  };
  return {
    game: () => g,
    tick(out) {
      watch();
      if (!g?.me) return;
      const me = g.me, boost = out.boost && me.boost > 0 && me.alive;
      if (boost && !boosting) buzz(0.5, 0.7, 220);
      boosting = boost;
      if (out.gun && me.alive && --gunWait <= 0) { gunWait = 6; buzz(0.12, 0.45, 110); }
      if (me.onDeck && !deck) buzz(1, 0.6, 450);
      deck = me.onDeck;
    },
    onTarget() {
      watch();
      const me = g?.me;
      if (!g || !me?.alive || me.onDeck) return false;
      forwardOf(me.quat, f);
      const gun = gunOf(me);
      const near = (pos: Vector3, vel: Vector3 | null, size: number) => {
        let dist = d.copy(pos).sub(me.pos).length();
        if (dist > gun.range * 1.3 || dist < 1) return false;
        // Where the shells would meet it: something flying away has to be closer.
        if (vel) dist = d.addScaledVector(vel, dist / gun.speed).length();
        if (dist > gun.range * 0.94) return false;
        return d.angleTo(f) < 0.035 + size / dist;
      };
      for (const j of g.jets.values()) if (j.team !== me.team && j.alive && !(j.safe > 0) && near(j.pos, j.vel, 4)) return true;
      for (const t of g.targets.values()) if (t.team !== me.team && t.hull > 0 && t.kind !== 'jet' && near(t.pos, null, t.radius * 0.6)) return true;
      return false;
    },
    dispose() { off?.(); },
  };
}
