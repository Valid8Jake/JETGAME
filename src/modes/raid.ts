import { Euler, type PerspectiveCamera, Vector3 } from 'three';
import type { Game, GameEvent, HudModel, JetState, Loadout, Mode, ModeDef, ResultsParams, Soldier } from '@/contracts';
import { createGuards, createSoldierViews } from '@/ai/foot';
import { clamp, lerp, lookQuat, Quaternion, smoothstep } from '@/core/math';
import { fmtClock, fmtKm } from '@/core/units';
import { createFoot } from '@/foot';
import { host } from '@/input';
import { standHeight } from '@/jets';
import { nameFor } from '@/net';
import { flyHeli, resetHeli, steerHeli, yawOf } from '@/raid/heli';
import { newSoldier } from '@/raid';
import { createPanel, type PanelModel, type Tag } from '@/raid/panel';
import { GOALS, OPENING, Radio, SAY, type StageName } from '@/raid/story';
import type { Foot, Guards, SoldierViews, Spot, Usable } from '@/raid/types';
import { createWire, type Wire } from '@/raid/wire';
import { AMBER, MINT, RED } from '@/ui/kit';
import { LAMPS, SITE } from '@/world/compound';

const DT = 1 / 60;
/** Seconds from the call to the bombs, and from those to the ones on the yard. */
export const RUN = 60, SECOND = 25;
/** This far from the middle is out of it. */
const CLEAR = 240, GLIDE = 0.7, PICKUP = 20, NEW_HELI = 6;
const ROTOR: Loadout['stations'] = ['rocket', 'rocket', 'rocket', 'rocket'];
export const heliLoadout = (l: Loadout, second = false): Loadout => ({ jet: 'uh60', callsign: l.callsign, stations: [...ROTOR], skin: second ? { pattern: 'plain', main: '#7b83b8', second: '#565d94', tips: '#e0563a' } : { pattern: 'plain', main: '#2a2f5c', second: '#20244a', tips: '#2fb6c4' } });
export const WREN: Loadout = { ...heliLoadout({ jet: 'uh60', callsign: 'Wren', stations: ROTOR, skin: { pattern: 'plain', main: '', second: '', tips: '' } }, true) };
/** Seconds at the front door before it opens for one. */
const ALONE = 18;
/** Rounds in a magazine taken off a guard. */
const ROUNDS = 30;
const FINCH: Loadout = { jet: 'f18', callsign: 'Finch', skin: { pattern: 'splinter', main: '#c3cbdc', second: '#5b6690', tips: '#ffb23e' }, stations: ['heat', 'heat', 'bunker', 'bunker'] };
const ENDINGS = { won: 'Harrow is finished', down: 'Both down', late: 'Too late' };
type Ending = keyof typeof ENDINGS;
export const footOf = (id: string) => `${id}-foot`;

interface Seat { id: string; n: number; j: JetState; s: Soldier; bot: boolean; lost: number; downs: number; guards: number; ordered: string; left: number }
const W = SITE.walls, MID = new Vector3((W.minX + W.maxX) / 2, SITE.ground, (W.minZ + W.maxZ) / 2);
const euler = new Euler(0, 0, 0, 'YXZ');
const lookYaw = (q: Quaternion) => euler.setFromQuaternion(q, 'YXZ').y;
const inYard = (p: Vector3, extra = 0) => p.x > W.minX - extra && p.x < W.maxX + extra && p.z > W.minZ - extra && p.z < W.maxZ + extra;
const fromMid = (p: Vector3) => Math.hypot(p.x - MID.x, p.z - MID.z);
/** How far along the way in, metres, and the point at a distance. */
const WAY = SITE.approach.map((p) => new Vector3(...p)), LEGS = WAY.slice(1).map((p, i) => p.distanceTo(WAY[i]));
export const WAY_LENGTH = LEGS.reduce((a, b) => a + b, 0);
export function wayAt(d: number, out = new Vector3()): Vector3 {
  let k = clamp(d, 0, WAY_LENGTH);
  for (let i = 0; i < LEGS.length; i++) { if (k <= LEGS[i] || i === LEGS.length - 1) return out.lerpVectors(WAY[i], WAY[i + 1], k / LEGS[i]); k -= LEGS[i]; }
  return out;
}
export function alongWay(p: Vector3): number {
  let best = Infinity, at = 0, sum = 0;
  LEGS.forEach((len, i) => {
    const a = WAY[i], b = WAY[i + 1], t = clamp(((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2), 0, 1);
    const d = Math.hypot(p.x - lerp(a.x, b.x, t), p.z - lerp(a.z, b.z, t));
    if (d < best) { best = d; at = sum + t * len; }
    sum += len;
  });
  return at;
}

const def: ModeDef = {
  id: 'raid',
  level: () => SITE.level,
  create(setup): Mode {
    const crew = [...setup.players].slice(0, 2);
    if (crew.length < 2) crew.push({ id: 'mate', team: 'blue', loadout: WREN, bot: true });
    const seats: Seat[] = [], front = SITE.doors.find((d) => d.id === 'front')!, door = new Vector3(front.x, front.y, front.z), desk = new Vector3(...SITE.desk), roof = new Vector3(...SITE.roof);
    let g: Game, me: Seat, mate: Seat, foot: Foot, guards: Guards, bodies: SoldierViews, wire: Wire, radio: Radio, panel: ReturnType<typeof createPanel> | null = null, off = () => {};
    let stage: StageName = 'ride', since = 0, frame = 0, over: { how: Ending; at: number } | null = null, strikeAt = Infinity, bombed = 0, alarmed = false;
    /** The glide between the helicopter and your own eyes. k runs 0 to 1, out or in. */
    let glide: { t: number; out: boolean } | null = null;
    const said = new Set<string>(), v = new Vector3(), w = new Vector3(), eyeQ = new Quaternion(), tags: Tag[] = [];
    /** Pressing E both leaves a helicopter and opens doors, so it must be let go of in between. */
    let let_go = true;
    /** At the front door before the other one is. */
    let waiting = false, owned = -1;
    /** Doors with a charge ticking on them, and until when. */
    const charged = new Map<string, number>();
    /** Guards whose rounds you have taken, and until when the read-out says so. */
    const searched = new Set<string>();
    let took = 0;

    const once = (key: string, f: () => void) => { if (!said.has(key)) { said.add(key); f(); } };
    const seatOf = (id: string) => seats.find((s) => s.id === id || footOf(s.id) === id);
    const other = (s: Seat) => (s === me ? mate : me);
    const callOf = (s: Seat) => (s.bot && s.id === 'mate' ? 'Wren' : nameFor(s.j.loadout.callsign, s.id));
    /** Climbing is the same pull as in a jet. */
    const pull = (up: boolean) => { const back = up !== g.settings.invertY; return host()?.input.active === 'touch' ? (back ? 'Pull down' : 'Push up') : back ? 'Pull back' : 'Push forward'; };
    const key = (a: 'use') => (host()?.input.prompt(a) ?? 'E');
    const open = (id: string) => g.world.standing(id) < 0.5;
    const clear = (s: Seat) => !!s.s.riding && s.j.alive && !s.j.onDeck && fromMid(s.j.pos) > CLEAR;
    const sayOnce = (k: string, l: (typeof SAY)[keyof typeof SAY]) => once(k, () => radio.say(l));
    const go = (name: StageName) => { if (g.isHost && stage !== name) g.bus.emit({ t: 'stage', name, at: g.time }); };
    const finish = (how: Ending) => { if (g.isHost && !over) g.bus.emit({ t: 'stage', name: `end-${how}`, at: g.time }); };

    function enter(name: StageName, at: number) {
      if (name === stage) return;
      stage = name; since = at;
      radio.cut(...OPENING[name]);
      if (name === 'jets') { strikeAt = at + RUN; alarm(); }
      if (name === 'breach' || name === 'office') guards.alarm();
      g.sound.play(name === 'jets' || name === 'office' ? 'music.fight' : 'music.auto');
    }
    const alarm = () => { if (alarmed) return; alarmed = true; guards.alarm(); };
    function close(how: Ending, at: number) {
      if (over) return;
      over = { how, at };
      if (how === 'won') radio.cut(SAY.clear, SAY.won);
      g.bus.emit({ t: 'end', result: how === 'won' ? 'win' : 'lose', stats: { time: at, lost: me.downs } });
    }

    /** Ground beside the helicopter's open door, on the side nearer the building when there is room. */
    function doorstep(s: Seat): Spot {
      const yaw = yawOf(s.j), p = s.j.pos;
      // By the pilot's door, ahead of the rocket pods, so the way to the house is open in front of you.
      for (const side of [1, -1]) for (const far of [3, 3.8]) {
        const x = p.x + Math.cos(yaw) * far * side - Math.sin(yaw) * 4, z = p.z - Math.sin(yaw) * far * side - Math.cos(yaw) * 4, y = g.world.ground(x, z);
        let clear = true;
        g.world.near(x, y + 0.95, z, 0.55, () => { clear = false; });
        if (clear) return { x, y, z, yaw: Math.atan2(-(door.x - x), -(door.z - z)) };
      }
      return { x: p.x, y: g.world.ground(p.x, p.z), z: p.z, yaw };
    }
    /** You walk round a parked helicopter, not through it: the body, then the pods on its stubs. */
    function around(p: Vector3) {
      for (const { j } of seats) {
        if (!j.alive || !j.onDeck || Math.abs(p.y - j.pos.y) > 3) continue;
        const a = yawOf(j), sin = Math.sin(a), cos = Math.cos(a), dx = p.x - j.pos.x, dz = p.z - j.pos.z;
        let x = dx * cos - dz * sin, y = -dx * sin - dz * cos;
        if (y > -9.5 && y < 6.8 && Math.abs(x) < 1.75) x = x < 0 ? -1.75 : 1.75;
        else if (Math.abs(y) < 1.5 && Math.abs(x) < 4) y = y < 0 ? -1.5 : 1.5;
        else continue;
        p.x = j.pos.x + x * cos - y * sin; p.z = j.pos.z - x * sin - y * cos;
      }
    }
    function getOut(s: Seat) {
      const at = doorstep(s);
      if (s === me) {
        const kept = { health: s.s.health, ammo: s.s.ammo, spare: s.s.spare, grenades: s.s.grenades, charges: s.s.charges }, again = said.has('out');
        s.s = foot.spawn(footOf(s.id), at);
        if (again) Object.assign(s.s, kept);
        said.add('out');
        glide = { t: 0, out: true }; let_go = false;
      } else { s.s.pos.set(at.x, at.y, at.z); s.s.viewPos.copy(s.s.pos); s.s.yaw = s.s.viewYaw = at.yaw; s.s.vel.set(0, 0, 0); }
      s.s.riding = null;
      g.bus.emit({ t: 'raid', do: 'out', id: s.s.id, by: s.s.id, pos: [at.x, at.y, at.z], yaw: at.yaw });
    }
    function getIn(s: Seat) {
      if (s === me) { glide = { t: 0, out: false }; foot.active = false; let_go = false; }
      s.s.riding = s.j.id; s.s.vel.set(0, 0, 0);
      s.ordered = '';
      g.bus.emit({ t: 'raid', do: 'in', id: s.s.id, by: s.s.id, pos: s.j.pos.toArray() });
      if (s.bot && s === mate) radio.say(SAY.aboard);
    }
    /** Back on your feet at the helicopter, after nobody came. */
    function standUp(s: Seat) {
      const at = doorstep(s);
      if (s === me) { s.s = foot.spawn(footOf(s.id), at); radio.say(SAY.back); }
      else Object.assign(s.s, newSoldier({ id: s.s.id, team: 'blue', kind: s.s.kind, at, local: s.s.local }));
      s.s.down = 0; s.s.alive = true; s.s.health = 100; s.ordered = '';
      g.bus.emit({ t: 'raid', do: 'out', id: s.s.id, by: s.s.id, pos: [at.x, at.y, at.z], yaw: at.yaw });
    }

    /** Walk over a guard who is down and you take a magazine off them, if you have room for it. */
    function search() {
      if (!me.s.alive || me.s.spare > ROUNDS * 3) return;
      for (const s of g.soldiers.values()) {
        if (s.team !== 'red' || s.alive || searched.has(s.id) || s.pos.distanceTo(me.s.pos) > 1.8) continue;
        searched.add(s.id); foot.rounds(ROUNDS); took = g.time + 2; g.sound.play('foot.bolt');
        return;
      }
    }

    function uses(): Usable[] {
      const list: Usable[] = [], s = me.s;
      waiting = false;
      const near = (p: Spot, r: number) => Math.hypot(s.pos.x - p.x, s.pos.z - p.z) < r;
      for (const d of SITE.doors) {
        if (!near(d, 5) || open(d.structure) || (charged.get(d.id) ?? 0) > g.time) continue;
        const kick = (r: number) => () => { const b = { x: d.x, y: d.y + d.height / 2, z: d.z }; g.boom({ kind: 'blast', ...b, radius: r, dig: 0, power: 2, by: s.id }); };
        // The front door takes both of you, one each side, unless your partner cannot come.
        const o = mate.s, ready = d.id !== 'front' || !o.alive || !!o.riding || Math.hypot(o.pos.x - d.x, o.pos.z - d.z) < 5.5 || (stage === 'breach' && g.time - since > ALONE);
        waiting ||= !ready && near(d, 3.4);
        if (ready) list.push({ id: d.id, pos: [d.x, d.y + 1.1, d.z], reach: d.id === 'front' ? 3 : 2.2, label: d.id === 'front' ? 'Breach' : 'Kick', hold: 0, done: kick(d.width * 0.55) });
      }
      if (stage === 'papers' && !said.has('file')) list.push({ id: 'book', pos: SITE.desk, reach: 2.9, label: 'Take the book', hold: 0.8, done: () => { said.add('file'); g.bus.emit({ t: 'raid', do: 'file', id: s.id, by: s.id, pos: SITE.desk }); } });
      // The nearest bit of cabin, whichever side you come from.
      const p = me.j.pos, a = yawOf(me.j), dx = s.pos.x - p.x, dz = s.pos.z - p.z, ahead = clamp(-dx * Math.sin(a) - dz * Math.cos(a), -2, 4.5), over = dx * Math.cos(a) - dz * Math.sin(a) < 0 ? -1 : 1;
      const seat: [number, number, number] = [p.x + over * Math.cos(a) - ahead * Math.sin(a), p.y - standHeight('uh60') + 1.2, p.z - over * Math.sin(a) - ahead * Math.cos(a)];
      if ((stage === 'jets' || stage === 'yard' || stage === 'land') && me.j.alive && g.time - me.left > 1.5) list.push({ id: 'heli', pos: seat, reach: 3.8, label: 'Get in', hold: 0, done: () => getIn(me) });
      return list;
    }

    function listen(e: GameEvent, remote: boolean) {
      if (e.t === 'stage') { if (e.name.startsWith('end-')) close(e.name.slice(4) as Ending, e.at ?? g.time); else enter(e.name as StageName, e.at ?? g.time); }
      else if (e.t === 'raid') {
        const s = seatOf(e.id);
        if (e.do === 'alarm') { if (!alarmed) { alarm(); sayOnce('alarm', SAY.alarm); } }
        else if (e.do === 'file') { said.add('file'); go('jets'); }
        else if (e.do === 'jets') strikeAt = e.at ?? g.time;
        else if (e.do === 'out' && s) {
          s.left = g.time;
          if (remote && e.pos) { s.s.riding = null; s.s.alive = true; s.s.down = 0; s.s.pos.fromArray(e.pos); s.s.viewPos.copy(s.s.pos); s.s.yaw = s.s.viewYaw = e.yaw ?? 0; }
        } else if (e.do === 'in' && s) s.s.riding = s.j.id;
      } else if (e.t === 'fell') {
        const s = g.soldiers.get(e.target), by = seatOf(e.by), hurt = seatOf(e.target);
        if (s) { s.alive = false; s.health = 0; s.down = Math.max(s.down, 0.01); }
        if (by && !hurt) by.guards++;
        if (hurt) { hurt.downs++; if (!over) { if (hurt === me && !mate.s.riding) radio.cut(SAY.meDown); else if (hurt === mate) radio.cut(SAY.wrenDown); } }
        if (e.target === 'target') go('papers');
      } else if (e.t === 'fire') {
        if (e.weapon === 'charge') for (const d of SITE.doors) if (Math.hypot(e.pos[0] - d.x, e.pos[2] - d.z) < d.width) charged.set(d.id, g.time + 4);
        // A shot anywhere in the yard wakes everyone.
        if (g.isHost && !alarmed && seatOf(e.by) && fromMid(v.fromArray(e.pos)) < 160) g.bus.emit({ t: 'raid', do: 'alarm', id: e.by, by: e.by });
      } else if (e.t === 'down') {
        const s = seats.find((x) => x.j.id === e.target);
        if (s) { s.lost++; s.left = g.time; if (!over) radio.cut(SAY.heliDown); }
        else if (e.target.startsWith('tower-')) once(e.target, () => radio.say(SAY.tower));
      } else if (e.t === 'spawn') { const s = seats.find((x) => x.j.id === e.id); if (s) resetHeli(s.j); }
    }

    /** Conditions for the next stage. Host only. */
    function story() {
      const t = g.time - since, up = seats.filter((s) => s.s.alive && !s.s.riding), over_wall = seats.some((s) => inYard(s.j.pos, 6) && s.j.alive);
      if (stage === 'ride' && over_wall) go('land');
      // Your friend may still be on the way: one pair of boots is enough to move on after a while.
      else if (stage === 'land' && (seats.every((s) => !s.s.riding) || (up.some((s) => !s.bot) && t > 25))) go('yard');
      else if (stage === 'yard' || stage === 'breach') {
        if (open(front.structure)) go('office');
        else if (stage === 'yard' && up.some((s) => s.s.pos.distanceTo(door) < 9)) go('breach');
      } else if (stage === 'jets') {
        const people = seats.filter((s) => !s.bot);
        const gone = people.every(clear);
        // Everyone is out early: no need to wait for the minute.
        if (gone && !bombed && strikeAt - g.time > 5) g.bus.emit({ t: 'raid', do: 'jets', id: me.id, by: me.id, at: g.time + 4 });
        if (gone && bombed && g.time > strikeAt + 3) finish('won');
        else if (g.time > strikeAt + SECOND + 2 && !gone) finish('late');
      }
      if (!over && seats.every((s) => !s.s.riding && !s.s.alive)) finish('down');
    }

    const lens = new Vector3(), eyeAt = new Vector3(), aim = new Vector3();
    let lensOn = false;
    /** Nearer and higher than the jets' camera, and it looks down more the lower and slower you are, so you can see the pad. False in the cockpit. */
    function follow(cam: PerspectiveCamera, dt: number): boolean {
      const j = me.j, p = j.viewPos;
      if (!j.alive || cam.position.distanceTo(p) < 9) { lensOn = false; return false; }
      const e = lookYaw(j.viewQuat), slow = 1 - smoothstep(8, 45, j.speed), back = lerp(25, 21, slow), up = lerp(8.5, 11, slow);
      eyeAt.set(p.x + Math.sin(e) * back, p.y + up, p.z + Math.cos(e) * back);
      // Out and clear as the bombs arrive: the picture swings round to see the roof go.
      const watch = strikeAt - g.time < 3 && clear(me);
      if (watch) { aim.set(p.x - MID.x, 0, p.z - MID.z).normalize(); eyeAt.set(p.x + aim.x * 26 - aim.z * 12, p.y + 9, p.z + aim.z * 26 + aim.x * 12); }
      eyeAt.y = Math.max(eyeAt.y, g.world.height(eyeAt.x, eyeAt.z) + 2.5);
      if (!lensOn || lens.distanceTo(eyeAt) > 60) lens.copy(eyeAt);
      else { lens.addScaledVector(j.vel, dt); lens.lerp(eyeAt, 1 - Math.exp(-5 * dt)); }
      lensOn = true;
      if (watch) aim.set(MID.x, SITE.ground + 30, MID.z); else aim.set(p.x - Math.sin(e) * 34, p.y + lerp(1.5, -4, slow), p.z - Math.cos(e) * 34);
      cam.position.copy(lens); cam.quaternion.copy(lookQuat(aim.sub(lens)));
      cam.fov = watch ? 22 : lerp(66, 62, slow); cam.updateProjectionMatrix();
      return true;
    }

    /** Two jets from the west, over the roof at strikeAt, and once more over the yard. */
    function airstrike() {
      const t = g.time - strikeAt, second = t > SECOND - 6, k = second ? t - SECOND : t;
      const want = t > -5 && ((k > -5 && k < 7));
      for (let i = 0; i < 2; i++) {
        const id = `finch-${i + 1}`;
        let j = g.jets.get(id);
        if (!want || over) { if (j && k >= 7) g.removeJet(id); continue; }
        if (!j) { j = g.addJet({ id, team: 'blue', loadout: FINCH, bot: true }); j.safe = 1e6; j.quat.copy(lookQuat(v.set(1, 0, 0))); }
      }
      const drop = (x: number, y: number, z: number, r: number) => { if (g.isHost) g.boom({ kind: 'blast', x, y, z, radius: r, dig: 0.3, power: 5, by: 'finch-1' }); burn(x, y, z, r); };
      if (t >= 0) {
        const n = Math.floor(t / 0.22);
        while (bombed <= n && bombed < 6) { const i = bombed++; drop(roof.x + (i - 2.5) * 5.5, roof.y - (i % 2) * 4, roof.z + (i % 2 ? 4 : -4), 11); if (i === 0) radio.cut(SAY.bombs, SAY.second); }
        if (bombed < 6) bombed = Math.max(1, bombed);
      }
      if (t >= SECOND) {
        const n = Math.floor((t - SECOND) / 0.2);
        while (bombed - 6 <= n && bombed < 14) { const i = bombed++ - 6; drop(lerp(W.minX + 10, W.maxX - 10, (i % 4) / 3), SITE.ground + 1, i < 4 ? MID.z + 8 : MID.z + 28, 13); }
      }
    }
    /** Bombs hurt whoever this machine looks after. */
    function burn(x: number, y: number, z: number, r: number) {
      g.fx.explosion(new Vector3(x, y, z), r * 1.6); g.fx.shake(0.6);
      for (const s of g.soldiers.values()) {
        if (!s.local || !s.alive || s.riding) continue;
        const d = Math.hypot(s.pos.x - x, s.pos.y + 1 - y, s.pos.z - z);
        if (d < r + 3) g.bus.emit({ t: 'hit', target: s.id, by: 'finch-1', dmg: 260 * (1 - d / (r + 6)), pos: s.pos.toArray(), weapon: 'bunker' });
      }
    }

    /** Bot pilot for the second helicopter, and for a friend who left. */
    function autopilot(s: Seat) {
      const i = s.j.input, o = other(s), pad = SITE.pads[s.n], stand = standHeight('uh60');
      if (!s.s.riding) { i.throttle = 0; i.aimX = i.aimY = i.roll = 0; i.boost = false; return; }
      if (stage === 'jets' || said.has(`up-${s.id}`)) {
        // Wait for the other one, but not for ever.
        const wait = o.s.alive && !(o.s.riding && !o.j.onDeck) && g.time < strikeAt - 9;
        if (wait) { steerHeli(g, s.j, s.j.pos, i, 0, true); i.aimY = s.j.onDeck ? 0 : -0.3; return; }
        const d = alongWay(s.j.pos);
        if (inYard(s.j.pos, 4)) steerHeli(g, s.j, v.set(s.j.pos.x * 0.6, SITE.ground + 34, W.maxZ + 60), i, s.j.pos.y > W.top + 6 ? 62 : 0);
        else steerHeli(g, s.j, wayAt(d - 220, v), i);
        if (s.j.onDeck) i.aimY = 1;
        return;
      }
      if (stage === 'ride') {
        const lead = o.j.alive ? alongWay(o.j.pos) : 0, mine = alongWay(s.j.pos), far = lead - 45 - mine;
        // Off to one side and just behind, never in the way.
        wayAt(Math.min(mine + 170, WAY_LENGTH - 90), v); wayAt(Math.min(mine + 190, WAY_LENGTH - 70), w).sub(v).setY(0).normalize();
        aim.copy(v); aim.x += -w.z * 24; aim.z += w.x * 24; aim.y += 8;
        // Back to the middle of the valley where that way is blocked, as under the aqueduct.
        if (!g.world.sweep(s.j.pos, aim, 7)) v.copy(aim);
        steerHeli(g, s.j, v, i, clamp(34 + far * 0.5, 12, 78));
        if (far > 120) i.boost = true;
        return;
      }
      if (inYard(s.j.pos, 2) || Math.hypot(s.j.pos.x - pad.x, s.j.pos.z - pad.z) < 16) steerHeli(g, s.j, v.set(pad.x, s.j.pos.y > pad.y + 16 ? pad.y + 13 : s.j.pos.y, pad.z), i, 14, s.j.pos.y < pad.y + 17);
      else steerHeli(g, s.j, v.set(pad.x, pad.y + stand + 14, pad.z), i, 40);
    }

    /** Tells the bot partner what to do on foot. */
    function direct(s: Seat) {
      const o = other(s), id = s.s.id;
      const order = (k: string, f: () => void) => { if (s.ordered !== k) { s.ordered = k; f(); } };
      if (!s.s.alive) { s.ordered = ''; return; }
      if (stage === 'jets') {
        const at = doorstep(s);
        order('board', () => guards.order(id, { do: 'board', at }));
        if (Math.hypot(s.s.pos.x - s.j.pos.x, s.s.pos.z - s.j.pos.z) < 6.5 && s.j.alive) getIn(s);
      } else if (stage === 'breach') {
        // Whichever side the player is not on.
        const [a, b] = front.stacks, left = Math.hypot(o.s.pos.x - a.x, o.s.pos.z - a.z) > Math.hypot(o.s.pos.x - b.x, o.s.pos.z - b.z);
        order('stack', () => guards.order(id, { do: 'go', at: left ? a : b }));
      } else order(`follow-${o.s.id}`, () => guards.order(id, { do: 'follow', who: o.s.id }));
    }

    function seatTick(s: Seat) {
      const j = s.j;
      s.s.local = j.local;
      s.bot = j.local && s.id !== setup.me;
      if (s.s.riding) { s.s.pos.copy(j.pos); s.s.yaw = yawOf(j); s.s.inside = null; }
      if (!j.local) return;
      j.gear = true;
      // One pod of rockets a side, close in, so the cabin doors are clear.
      if (j.ammo[0]) { j.ammo[0] = j.ammo[1] = j.ammo[3] = 0; j.ammo[2] = 4; j.station = 2; }
      // A parked helicopter is left alone, so there is always a way home.
      if (!s.s.riding && j.onDeck) j.safe = Math.max(j.safe, 0.5);
      if (!j.alive) {
        if (g.time - s.left > NEW_HELI && !over) {
          const home = s.s.riding && stage !== 'ride' && stage !== 'land' && stage !== 'jets';
          const back = Math.max(0, Math.min(alongWay(j.pos), WAY_LENGTH - 120) - 380), p = wayAt(back, new Vector3()), on = wayAt(back + 60, new Vector3());
          p.y = Math.max(p.y, g.world.height(p.x, p.z) + 45);
          g.respawn(j.id, p, lookQuat(on.sub(p).setY(0)), home ? 0 : 30);
          resetHeli(j); j.safe = 4;
          if (!s.s.riding) { const pad = SITE.pads[s.n]; j.pos.set(pad.x, pad.y + standHeight('uh60'), pad.z); j.onDeck = true; resetHeli(j); }
        }
        return;
      }
      if (s.s.riding && j.onDeck && (stage === 'land' || stage === 'yard' || stage === 'breach' || stage === 'office' || stage === 'papers') && inYard(j.pos, 12) && !over) {
        if (s === me) { if (j.input.use && let_go && !glide) getOut(s); }
        else if (g.time - s.left > 1.2) getOut(s);
      }
      if (s.s.down > PICKUP && !over && other(s).s.alive) standUp(s);
      if (s.bot && !s.s.riding) direct(s);
    }

    function results(): ResultsParams & { again?: { label: string; screen: string; params: Record<string, unknown> } } {
      const cols = [me, mate], row = (label: string, f: (s: Seat) => string | number) => ({ label, values: cols.map((s) => String(f(s))) });
      const won = over!.how === 'won', clean = me.downs + mate.downs === 0;
      return {
        won, title: ENDINGS[over!.how], sub: won ? `Out in ${fmtClock(over!.at)}, with the book` : over!.how === 'late' ? 'Still in the yard' : 'The book is still there',
        heads: [callOf(me), callOf(mate)], rows: [row('Guards down', (s) => s.guards), row('Times hit the floor', (s) => s.downs), row('Helicopters lost', (s) => s.lost)],
        // Only the host can start a raid for two.
        ...(host()?.session.role === 'guest' && g.online ? { again: { label: 'Fly again', screen: 'net', params: { mode: 'raid', back: 'raid' } } } : {}),
        best: !won ? undefined : clean ? 'Neither of you went down once' : undefined,
      };
    }

    const mode: Mode = {
      get onFoot() { return !!me && !me.s.riding; },
      start(game) {
        g = game;
        crew.forEach((p, n) => {
          const bot = p.bot || p.id === 'mate', at = SITE.starts[n];
          const j = g.addJet({ id: p.id, team: 'blue', loadout: heliLoadout(p.loadout, n === 1), local: bot ? g.isHost : undefined });
          j.bot = bot;
          g.respawn(p.id, new Vector3(at.x, at.y, at.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), at.yaw), 30);
          resetHeli(j);
          const s = newSoldier({ id: footOf(p.id), team: 'blue', kind: bot ? 'mate' : 'player', at, local: j.local });
          s.riding = p.id;
          g.soldiers.set(s.id, s);
          seats.push({ id: p.id, n, j, s, bot, lost: 0, downs: 0, guards: 0, ordered: '', left: 0 });
        });
        me = seats.find((s) => s.id === setup.me)!; mate = other(me) === me ? seats[1] : seats.find((s) => s !== me)!;
        radio = new Radio(() => mate.id === 'mate', () => g.sound.play('radio'));
        radio.say(...OPENING.ride);
        for (const p of SITE.posts) if (p.kind === 'tower' && p.structure) g.targets.set(p.id, { id: p.id, kind: 'bunker', team: 'red', pos: new Vector3(p.x, p.y, p.z), radius: 3, hull: 60, structure: p.structure });
        foot = createFoot(g, { site: SITE, uses });
        foot.active = false;
        guards = createGuards(g, { site: SITE, seed: setup.seed, skill: g.settings.difficulty, mates: seats.map((s) => s.s.id) });
        bodies = createSoldierViews(g);
        g.world.scene.add(bodies.root);
        wire = createWire(g, footOf(me.id), (id) => { if (me.s.riding) { me.s = foot.spawn(id, doorstep(me)); said.add('out'); me.s.riding = null; foot.active = true; } return me.s; },
          // When the jets come, and how many bombs have gone: they may have been called early.
          { pack: () => (strikeAt < Infinity ? [strikeAt, bombed] : null), read: ([at, n]) => { strikeAt = at; if (n > bombed) { bombed = n; radio.cut(); } } });
        g.wire = wire;
        const stageEl = typeof document === 'undefined' ? null : document.querySelector('#stage');
        if (stageEl) { panel = createPanel(); stageEl.prepend(panel.root, foot.hud); foot.hud.style.display = 'none'; }
        off = g.bus.on(listen);
        host()?.renderer.setLamps(LAMPS.map((l) => ({ ...l, pos: new Vector3(l.pos.x, l.pos.y, l.pos.z) })));
      },
      fly(j) {
        const s = seats.find((x) => x.j === j);
        if (s) {
          if (s.bot) autopilot(s);
          else if (!s.s.riding || glide) { j.input.throttle = 0; j.input.aimX = j.input.aimY = j.input.roll = 0; j.input.gun = j.input.fire = j.input.boost = false; }
          flyHeli(g, j, j.input, DT);
          return true;
        }
        if (!j.id.startsWith('finch-')) return false;
        const n = Number(j.id.slice(6)) - 1, t = g.time - strikeAt, second = t > SECOND - 6, k = second ? t - SECOND : t, speed = 210;
        const x = second ? MID.x : roof.x, z = second ? MID.z + 18 : roof.z;
        j.pos.set(x + k * speed - n * 45, SITE.ground + 105 + k * k * 1.6 + n * 14, z + (n ? 38 : -8)); j.vel.set(speed, k * 3.2, 0); j.speed = speed;
        j.quat.copy(lookQuat(v.copy(j.vel))); j.input.boost = k > 0;
        return true;
      },
      tick(dt) {
        frame++;
        radio.tick(dt);
        for (const s of seats) seatTick(s);
        for (const s of g.soldiers.values()) if (s.team === 'red') s.local = g.isHost;
        if (glide) { glide.t += dt / GLIDE; if (glide.t >= 1) { foot.active = glide.out; glide = null; } }
        if (!me.s.riding) { if (!g.footInput.use) let_go = true; if (!let_go) g.footInput.use = false; foot.tick(dt, g.footInput); around(me.s.pos); search(); }
        else if (!me.j.input.use) let_go = true;
        // The other machine has gone: its people are this one's from here on.
        const mine = seats.filter((s) => s.s.local).length + (g.isHost ? 4 : 0);
        if (mine !== owned) { owned = mine; if (g.isHost) guards.adopt(); }
        if (g.isHost) guards.tick(dt);
        wire.tick(dt);
        if (strikeAt < Infinity) airstrike();
        if (stage === 'office' && !me.s.riding && me.s.inside === SITE.office) sayOnce('harrow', SAY.harrow);
        if (stage === 'jets' && !bombed) { const left = strikeAt - g.time; if (left < 30) sayOnce('half', SAY.halfway); if (left < 10) sayOnce('close', SAY.close); }
        if (over) { if (g.time - over.at > (over.how === 'won' ? 6 : 3.5)) g.finish('results', { ...results() }); }
        else if (g.isHost && frame % 6 === 0) story();
      },
      frame(dt) {
        const k = 1 - Math.exp(-24 * dt);
        for (const s of g.soldiers.values()) { if (s.viewPos.distanceToSquared(s.pos) > 25) s.viewPos.copy(s.pos); else s.viewPos.lerp(s.pos, k); const d = s.yaw - s.viewYaw; s.viewYaw += Math.atan2(Math.sin(d), Math.cos(d)) * k; }
        bodies.frame(dt, glide || me.s.riding ? null : me.s.id);
      },
      eye(cam, dt) {
        const on = !me.s.riding;
        // Getting in and out glides from the same picture you fly with.
        if (glide) follow(cam, dt);
        if (glide) {
          const a = smoothstep(0, 1, glide.out ? glide.t : 1 - glide.t), e = foot.eye(), from = cam.position.clone(), turn = cam.quaternion.clone(), fov = cam.fov;
          eyeQ.setFromEuler(cam.rotation.clone().set(e.pitch, e.yaw, 0, 'YXZ'));
          cam.position.lerpVectors(from, v.set(...e.pos), a); cam.quaternion.slerpQuaternions(turn, eyeQ, a);
          cam.fov = lerp(fov, 72, a); cam.updateProjectionMatrix();
          foot.frame(dt, null);
        } else if (on) foot.frame(dt, cam);
        else foot.frame(dt, null);
        if (foot.hud.style && (!on || glide || over)) foot.hud.style.display = 'none';
        const chased = !on && !glide && follow(cam, dt);
        cam.updateMatrixWorld();
        panel?.draw(words(), cam);
        return on || !!glide || chased;
      },
      hud(): HudModel {
        return { markers: [], hideFlight: !me.s.riding || !!glide };
      },
      stop() { off(); host()?.renderer.setLamps([]); g.wire = undefined; foot.dispose(); guards.dispose(); bodies.root.removeFromParent(); bodies.dispose(); panel?.dispose(); foot.hud.remove?.(); },
    };
    return mode;

    function words(): PanelModel {
      const m: PanelModel = { goal: GOALS[stage], tags }, on = !me.s.riding, eye = on ? me.s.pos : me.j.pos, t = g.time;
      tags.length = 0;
      if (radio.now && g.settings.subtitles !== false) { m.say = `${radio.now.who}: ${radio.now.text}`; m.high = on; }
      const tag = (pos: Vector3, text: string, colour?: string) => tags.push({ pos: pos.clone(), text, colour });
      const dist = (p: Vector3) => p.distanceTo(eye), metres = (p: Vector3) => { const d = dist(p); return d < 1000 ? `${Math.round(d)} M` : `${fmtKm(d)} KM`; };
      const o = mate.s, down = !o.alive && !o.riding;
      m.mate = { name: callOf(mate).toUpperCase().slice(0, 10), value: down ? `DOWN 0:${String(Math.max(0, Math.ceil(PICKUP - o.down))).padStart(2, '0')}` : metres(o.riding ? mate.j.pos : o.pos), bad: down };
      if (over) { m.goal = ''; m.mate = null; m.big = ENDINGS[over.how].toUpperCase(); m.bigColour = over.how === 'won' ? AMBER : RED; return m; }
      const pad = SITE.pads[me.n];
      if (stage === 'ride' && !on) tag(v.set(pad.x, pad.y + 6, pad.z), `Landing zone ${metres(v)}`);
      if (stage === 'jets') {
        const left = strikeAt - t;
        if (left > 0) { m.clock = `0:${String(Math.ceil(left)).padStart(2, '0')}`.replace('0:60', '1:00'); m.late = left < 11; }
        else if (left > -SECOND && !clear(me)) { m.clock = `0:${String(Math.ceil(left + SECOND)).padStart(2, '0')}`; m.late = true; m.clockSub = 'JETS COMING BACK FOR THE YARD'; }
        if (on) { if (dist(me.j.pos) > 8) tag(v.copy(me.j.pos).setY(me.j.pos.y + 2.4), `Helicopter ${Math.round(dist(me.j.pos))} M`); }
        else { m.steps = clear(me) ? (bombed ? '' : 'Clear. Watch the roof') : 'Take off and get clear'; if (me.j.onDeck) m.prompt = `${pull(true)} to take off`; }
      }
      if (!on && stage !== 'jets') {
        if (!me.j.alive) { m.big = 'HELICOPTER LOST'; m.bigColour = RED; m.bigSub = `NEW ONE IN ${Math.max(1, Math.ceil(NEW_HELI - (t - me.left)))}`; }
        else if (stage !== 'ride') {
          if (me.j.onDeck && inYard(me.j.pos, 12)) m.prompt = `${key('use')} Jump out`;
          else { tag(v.set(pad.x, pad.y + 2, pad.z), `Landing zone ${Math.round(dist(v))} M`); m.steps = me.j.speed > 22 ? 'Slow down over the pad' : `${pull(false)} to sink on to the pad`; }
        }
      }
      if (!on) return m;
      if (t < took) m.steps = `${ROUNDS} rounds taken`;
      if (!me.s.alive) {
        // The count and who can help are in the foot read-outs.
        return m;
      }
      // What you can use is written on it by the foot read-outs.
      const p = foot.prompt();
      if (p && !glide) m.prompt = undefined;
      else if (waiting && !glide) m.prompt = `Wait for ${callOf(mate)}${stage === 'breach' ? `, or go alone in ${Math.max(1, Math.ceil(ALONE - (t - since)))}` : ''}`;
      else if (stage === 'yard' || stage === 'breach') tag(v.copy(door).setY(front.y + front.height + 0.5), dist(door) > 14 ? `Front door ${Math.round(dist(door))} M` : stage === 'breach' ? 'Stack up' : 'Front door', AMBER);
      if (stage === 'office') { const x = g.soldiers.get('target'); if (x?.alive && x.pos.distanceTo(me.s.pos) < 14 && me.s.inside === x.inside) tag(v.copy(x.viewPos).setY(x.viewPos.y + 2.1), 'TARGET', RED); }
      if (stage === 'papers' && !p) tag(v.copy(desk).setY(desk.y + 0.6), `The book ${Math.round(dist(desk))} M`, MINT);
      return m;
    }
  },
};
export default def;
