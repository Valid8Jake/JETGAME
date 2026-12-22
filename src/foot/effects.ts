import { BoxGeometry, InstancedMesh, Matrix4, OctahedronGeometry, Quaternion, Vector3 } from 'three';
import type { Game } from '@/contracts';
import { metaOf } from '@/audio/ids';
import { makeToon } from '@/render';
/** Stand-ins from sounds the game already has, used until src/audio has its own under the name on the left. */
const ALT: Record<string, [id: string, gain: number, pitch: number]> = {
  'fire.rifle': ['kill.crack', 0.42, 1.5], 'fire.pistol': ['kill.crack', 0.38, 1.9], 'fire.grenade': ['weapon.swap', 0.6, 0.8], 'fire.charge': ['ground.arm', 1, 1],
  'foot.out': ['weapon.swap', 1, 1.3], 'foot.in': ['ground.arm', 0.7, 1.5], 'foot.bolt': ['weapon.swap', 1.2, 1.7], 'foot.empty': ['gun.empty', 1, 1], 'foot.draw': ['weapon.swap', 0.7, 1], 'foot.windup': ['ground.switch', 0.8, 1.2],
  'foot.bounce': ['ground.switch', 0.6, 1.6], 'foot.beep': ['trial.beep', 0.5, 1.5], 'foot.bang': ['boom.small', 1.3, 1], 'foot.hurt': ['hit.me', 0.7, 1.1], 'foot.down': ['hit.me', 1.2, 0.7], 'foot.up': ['ground.harness', 1, 1.1],
  'foot.step': ['ground.boot.concrete', 0.5, 1],
};
export function say(g: Pick<Game, 'sound'>, id: string, pos?: Vector3, gain = 1, pitch = 1) {
  const alt = metaOf(id) ? null : ALT[id];
  g.sound.play(alt ? alt[0] : id, { pos, gain: gain * (alt?.[1] ?? 1), pitch: pitch * (alt?.[2] ?? 1) });
}
interface Tracer { pos: Vector3; dir: Vector3; left: number }
const MAX = 40, SPEED = 260, LONG = 2.6;
/** Muzzle flash, tracer, puff where it lands, and sound, for every shot anyone fires. */
export function createEffects(g: Game) {
  const box = new BoxGeometry(0.035, 0.035, 1), mat = makeToon({ color: '#ffd98a', glow: 1, shadow: false }), mesh = new InstancedMesh(box, mat, MAX), list: Tracer[] = [];
  mesh.count = 0; mesh.frustumCulled = false; g.world.scene.add(mesh);
  // The flash itself: a solid star for about three frames, turned a different way each time.
  const star = new OctahedronGeometry(1, 0), hot = makeToon({ color: '#fff0b8', glow: 1, shadow: false }), flash = new InstancedMesh(star, hot, 24 * 2), lit: { pos: Vector3; dir: Vector3; size: number; turn: number; left: number }[] = [];
  flash.count = 0; flash.frustumCulled = false; g.world.scene.add(flash);
  let turns = 0;
  const m = new Matrix4(), q = new Quaternion(), roll = new Quaternion(), s = new Vector3(), a = new Vector3(), b = new Vector3(), d = new Vector3(), n = new Vector3(), side = new Vector3(), BACK = new Vector3(0, 0, 1);
  let muzzle: ((out: Vector3) => void) | null = null, mine = '';
  const off = g.bus.on((e) => {
    if (e.t !== 'fire' || (e.weapon !== 'rifle' && e.weapon !== 'pistol')) return;
    a.fromArray(e.pos); d.fromArray(e.dir).normalize();
    b.copy(a).addScaledVector(d, 200);
    // Stop the streak at whoever was hit, else at the wall.
    const who = e.target ? g.soldiers.get(e.target) : undefined, wall = who ? null : g.world.sweep(a, b, 0.01), reach = who ? who.pos.distanceTo(a) : wall?.dist ?? 200;
    const end = b.copy(a).addScaledVector(d, reach).clone(), own = e.by === mine && muzzle;
    if (own) muzzle!(a); else a.addScaledVector(d, 0.7).addScaledVector(side.set(-d.z, 0, d.x), 0.12).setY(a.y - 0.12);
    d.copy(end).sub(a); const len = d.length(); d.normalize();
    if (len > 3) { if (list.length >= MAX) list.shift(); list.push({ pos: a.clone(), dir: d.clone(), left: len }); }
    if (lit.length >= 24) lit.shift();
    lit.push({ pos: a.clone(), dir: new Vector3().fromArray(e.dir).normalize(), size: (own ? 0.1 : 0.16) * (e.weapon === 'pistol' ? 0.8 : 1), turn: (turns += 1.9), left: 0.05 });
    g.fx.puff({ pos: a, size: own ? 0.03 : 0.08, grow: 0.5, life: 0.16, colour: '#b7a0c4' });
    if (wall) {
      const colour = wall.what === 'water' ? '#dff2ff' : wall.what === 'tree' ? '#8a7a4a' : '#c9b8b4';
      for (let i = 0; i < 3; i++) g.fx.puff({ pos: end, vel: n.copy(wall.normal).multiplyScalar(1.2 + i * 0.9).addScaledVector(side, (i - 1) * 0.5), size: 0.06 + 0.03 * i, grow: 0.35, life: 0.3 + 0.1 * i, colour });
      g.fx.chunks(end, n.copy(wall.normal).multiplyScalar(2), colour, 0.025, 2);
    } else if (who) {
      // Cartoon only: a pale flash and a few bright flecks. No blood.
      g.fx.puff({ pos: end, size: 0.1, grow: 1.4, life: 0.08, colour: '#ffffff', lit: true });
      g.fx.chunks(end, n.copy(d).multiplyScalar(-1.5), '#ffe9a8', 0.03, 3);
    }
    // The audio module plays fire.<weapon> by itself once it has one.
    if (!metaOf(`fire.${e.weapon}`)) say(g, `fire.${e.weapon}`, own ? undefined : a);
  });
  return {
    /** Where this player's own shots seem to come from. */
    muzzleOf(id: string, f: (out: Vector3) => void) { mine = id; muzzle = f; },
    step(pos: Vector3, gain: number) { say(g, 'foot.step', undefined, gain); if (gain >= 1) g.fx.puff({ pos, size: 0.08, grow: 0.3, life: 0.35, colour: g.world.look.fog }); },
    frame(dt: number) {
      for (let i = list.length - 1; i >= 0; i--) { const t = list[i], go = Math.min(t.left, SPEED * dt); t.pos.addScaledVector(t.dir, go); t.left -= go; if (t.left <= 0) list.splice(i, 1); }
      mesh.count = list.length;
      list.forEach((t, i) => { const l = Math.min(LONG, t.left); mesh.setMatrixAt(i, m.compose(a.copy(t.pos).addScaledVector(t.dir, l / 2), q.setFromUnitVectors(BACK, t.dir), s.set(1, 1, Math.max(0.01, l)))); });
      if (list.length) mesh.instanceMatrix.needsUpdate = true;
      flash.count = 0;
      for (const f of lit) {
        q.setFromUnitVectors(BACK, f.dir);
        // One long spike forward, one flat star across it.
        flash.setMatrixAt(flash.count++, m.compose(a.copy(f.pos).addScaledVector(f.dir, f.size * 1.1), q, s.set(f.size * 0.45, f.size * 0.45, f.size * 2)));
        flash.setMatrixAt(flash.count++, m.compose(a, q.multiply(roll.setFromAxisAngle(BACK, f.turn)), s.set(f.size * 1.5, f.size * 0.5, f.size * 0.5)));
        f.left -= dt;
      }
      for (let i = lit.length - 1; i >= 0; i--) if (lit[i].left <= 0) lit.splice(i, 1);
      if (flash.count) flash.instanceMatrix.needsUpdate = true;
    },
    dispose() { off(); g.world.scene.remove(mesh, flash); mesh.dispose(); flash.dispose(); box.dispose(); star.dispose(); mat.dispose(); hot.dispose(); },
  };
}
export type Effects = ReturnType<typeof createEffects>;
