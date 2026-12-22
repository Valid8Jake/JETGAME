import { expect, it } from 'vitest';
import { Vector3 } from 'three';
import { createSim } from '@/ai';
import { createGuards, peek } from '@/ai/foot';
import { newSoldier } from '@/raid';
import { SITE } from '@/world/compound';

const make = () => {
  const sim = createSim(SITE.level), g = sim.game, squad = createGuards(g, { site: SITE, seed: 4, skill: 'normal', mates: ['mate-foot'] });
  const run = (sec: number, until?: () => boolean) => { for (let i = 0; i < sec * 60; i++) { if (until?.()) return true; squad.tick(1 / 60); (g as { time: number }).time += 1 / 60; } return false; };
  return { sim, g, squad, run };
};
it('every guard stands on something at its post and can move there', () => {
  const { g, squad, run, sim } = make();
  run(40);
  for (const q of peek(squad).guards.values()) { expect(q.state, q.s.id).toBe('patrol'); expect(Math.abs(q.s.pos.y - q.post.at.y), q.s.id).toBeLessThan(0.3); if (!q.post.route) expect(q.s.pos.distanceTo(q.post.at), q.s.id).toBeLessThan(1); }
  expect(g.soldiers.size).toBe(SITE.posts.length); sim.dispose();
});
it('the partner gets through every door once it is open, and back to the helicopter', () => {
  const { g, squad, run, sim } = make(), m = newSoldier({ id: 'mate-foot', team: 'blue', kind: 'mate', at: SITE.pads[1], local: true });
  g.soldiers.set(m.id, m);
  for (const p of SITE.posts) g.soldiers.get(p.id)!.alive = false;
  const walk = (name: string, at: { x: number; y: number; z: number; yaw: number }) => { const to = new Vector3(at.x, at.y, at.z); squad.order(m.id, { do: 'go', at }); expect(run(30, () => m.pos.distanceTo(to) < 0.6), name).toBe(true); };
  for (const d of SITE.doors) {
    walk(`beside ${d.id}`, d.stacks[0]);
    g.boom({ kind: 'blast', x: d.x, y: d.y + d.height / 2, z: d.z, radius: d.width * 0.55, dig: 0, power: 2, by: 'p1' });
    walk(`through ${d.id}`, { x: d.x - Math.sin(d.yaw) * 1.5, y: d.y, z: d.z - Math.cos(d.yaw) * 1.5, yaw: d.yaw });
  }
  walk('pad', SITE.pads[0]); sim.dispose();
});
