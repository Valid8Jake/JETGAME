import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Game, GameEvent, Input, JetState, Soldier } from '@/contracts';
import { newJet } from '@/flight';
import { blankInput } from '@/input/defaults';
import { standHeight } from '@/jets';
import { alongWay, heliLoadout, wayAt, WAY_LENGTH, WREN } from '@/modes/raid';
import { newSoldier } from '@/raid';
import { flyHeli, steerHeli } from '@/raid/heli';
import { GOALS, OPENING, Radio, SAY } from '@/raid/story';
import { createWire } from '@/raid/wire';
import { createWorld } from '@/world';
import { SITE } from '@/world/compound';

const DT = 1 / 60, world = createWorld(SITE.level), stand = standHeight('uh60');
function rig(at: Vector3, yaw = 0) {
  const log: GameEvent[] = [], j = newJet('p1', 'blue', heliLoadout(WREN), true, false), off = () => {};
  j.pos.copy(at); j.quat.setFromAxisAngle(new Vector3(0, 1, 0), yaw); j.safe = 0;
  const g = { world, time: 0, me: j, rules: { groundAssist: true, wind: new Vector3() }, fx: { shake: off }, sound: { play: off }, bus: { emit: (e: GameEvent) => log.push(e) }, boom: off } as unknown as Game;
  const run = (s: number, f: (i: Input, j: JetState) => void) => { for (let k = 0; k < s * 60 && j.alive; k++) { Object.assign(j.input, blankInput()); f(j.input, j); flyHeli(g, j, j.input, DT); g.time += DT; } };
  return { g, j, log, run };
}
const pad = SITE.pads[0], over = new Vector3(pad.x, pad.y + 30, pad.z);

describe('the helicopter', () => {
  it('hangs still when you let go of everything', () => {
    const { j, run } = rig(over);
    run(6, () => {});
    expect(j.pos.distanceTo(over)).toBeLessThan(0.5);
    expect(j.alive).toBe(true);
  });
  it('sets itself down gently however long you hold down, and climbs away again', () => {
    const { j, run } = rig(over);
    run(14, (i) => { i.aimY = -1; });
    expect(j.onDeck).toBe(true);
    expect(Math.abs(j.pos.y - pad.y - stand)).toBeLessThan(0.2);
    const hull = j.hull;
    run(4, (i) => { i.aimY = 1; });
    expect(j.onDeck).toBe(false);
    expect(j.pos.y).toBeGreaterThan(pad.y + 20);
    expect(j.hull).toBe(hull);
  });
  it('breaks when flown flat out into the house', () => {
    const { j, log, run } = rig(new Vector3(0, SITE.ground + 5, 45));
    j.hull = 30;
    run(6, (i) => { i.throttle = 1; i.boost = true; i.aimY = -0.1; });
    expect(j.alive).toBe(false);
    expect(log.some((e) => e.t === 'down' && e.target === 'p1')).toBe(true);
  });
  it('finds its own way down the valley and on to either pad', () => {
    for (const p of SITE.pads) {
      const from = wayAt(0), { g, j, run } = rig(from, SITE.starts[0].yaw);
      run(75, (i) => {
        const d = alongWay(j.pos);
        if (d < WAY_LENGTH - 120) steerHeli(g, j, wayAt(d + 160), i);
        else { const far = Math.hypot(j.pos.x - p.x, j.pos.z - p.z); steerHeli(g, j, { x: p.x, y: far > 14 ? p.y + 16 : j.pos.y, z: p.z }, i, 40, true); }
      });
      expect(j.alive).toBe(true);
      expect(j.onDeck).toBe(true);
      expect(Math.hypot(j.pos.x - p.x, j.pos.z - p.z)).toBeLessThan(3);
    }
  });
  it('flies the same way twice', () => {
    const go = () => { const { j, run } = rig(over); run(5, (i, s) => { i.throttle = 0.8; i.aimX = Math.sin(s.pos.z * 0.05); i.aimY = 0.4; }); return [...j.pos.toArray(), ...j.quat.toArray()]; };
    expect(go()).toEqual(go());
  });
});

describe('the way in', () => {
  it('measures along itself', () => { for (const d of [0, 400, 1500, WAY_LENGTH - 200]) expect(Math.abs(alongWay(wayAt(d)) - d)).toBeLessThan(2); });
  it('keeps clear of the ground', () => { for (let d = 0; d < WAY_LENGTH - 60; d += 25) { const p = wayAt(d); expect(p.y - world.height(p.x, p.z)).toBeGreaterThan(8); } });
});

describe('the radio', () => {
  it('says every line in turn and leaves Wren out when a friend has the seat', () => {
    const heard = (wren: boolean) => { const r = new Radio(() => wren), out = new Set<string>(); r.say(...OPENING.ride, SAY.aboard); for (let k = 0; k < 60 * 60; k++) { r.tick(DT); if (r.now) out.add(r.now.who); } expect(r.now).toBeNull(); return out; };
    expect(heard(true).has('WREN')).toBe(true);
    expect(heard(false).has('WREN')).toBe(false);
  });
  it('has a goal for every stage', () => { for (const k of Object.keys(OPENING)) expect(GOALS[k as keyof typeof GOALS]).toBeTruthy(); });
});

describe('two machines', () => {
  const side = (mine: string) => { const soldiers = new Map<string, Soldier>(); for (const id of ['p1-foot', 'p2-foot', 'guard-1']) soldiers.set(id, newSoldier({ id, team: id === 'guard-1' ? 'red' : 'blue', kind: id === 'guard-1' ? 'guard' : 'player', at: { x: 0, y: 20, z: 0, yaw: 0 }, local: id === mine || (mine === 'p1-foot' && id === 'guard-1') })); const g = { soldiers, time: 0 } as unknown as Game; return { g, soldiers, wire: createWire(g, mine, (id) => soldiers.get(id)!) }; };
  it('each sends only its own people, and the other walks them there', () => {
    const a = side('p1-foot'), b = side('p2-foot'), s = a.soldiers.get('p1-foot')!;
    s.pos.set(3, 20, -2); s.health = 40; s.alive = false; s.down = 2;
    b.wire.read(JSON.parse(JSON.stringify(a.wire.pack(false))), 0, false);
    const seen = b.soldiers.get('p1-foot')!;
    for (let k = 0; k < 60; k++) { b.g.time += DT; b.wire.tick(DT); }
    expect(seen.health).toBe(40); expect(seen.alive).toBe(false); expect(seen.down).toBe(2);
    const back = b.wire.pack(false) as [string][];
    expect(back.map((r) => r[0])).toEqual(['p2-foot']);
  });
  it('a friend whose line was down keeps their own soldier, and one who reloaded takes the host\'s copy', () => {
    const a = side('p1-foot'), b = side('p2-foot'), s = b.soldiers.get('p2-foot')!, all = JSON.parse(JSON.stringify(a.wire.pack(true)));
    s.pos.set(9, 20, 9); s.riding = 'p2';
    b.wire.read(all, 0, true, false); expect(s.pos.x).toBe(9); expect(s.riding).toBe('p2');
    b.wire.read(all, 0, true, true); expect(s.pos.x).toBe(0); expect(s.riding).toBe(null);
  });
  it('ignores rubbish', () => { const b = side('p2-foot'); for (const x of [null, 5, [1], [['p1-foot', [1, 2], null, null]], [['p1-foot', Array(18).fill('x'), null, null]]]) b.wire.read(x, 0, false); expect(b.soldiers.get('p1-foot')!.pos.x).toBe(0); });
});
