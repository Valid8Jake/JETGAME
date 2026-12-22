/** "Light for Halla", the second strike mission: see docs/HALLA.md. Bring the Patience up the strait. She is the clock. */
import { BoxGeometry, Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { Game, GameEvent, HudMarker, HudModel, JetState, Loadout, Mode, ModeDef, ResultsParams, StructurePlacement, Target } from '@/contracts';
import { giveOrder } from '@/ai';
import { combatRules } from '@/combat';
import { lookQuat, smoothstep } from '@/core/math';
import { hash2 } from '@/core/noise';
import { fmtKm } from '@/core/units';
import { addBoats, boats, boatId, BOATS, boatsPast, clearAt, createConvoyView, SHIP, stepBoats, stepShip, THROUGH, timeToDrop, type Way } from '@/halla/convoy';
import { createFinch, FINCH } from '@/halla/finch';
import { createBeams, createLamps, lampPos, LIGHT_REACH, type Lamps } from '@/halla/lamps';
import { BERGS, FORT_HOLD, FORTS, HALLA, HALLA_LEVEL, HALLA_LIGHT, KITE, KITE_HOLD, lane, laneX, LAMP_UP, legAim, MINE_BLAST, MINES, MOORINGS, QUAY_Z, SHIP_START, STACKS, START } from '@/halla/site';
import { keepPlace, SHIP_AT, takePlace } from '@/halla/place';
import { OPENING, SAY, STAGES, type StageName, TITLES } from '@/halla/story';
import { createSpouts, createWeather, SPOUT, type Spouts } from '@/halla/weather';
import { host } from '@/input';
import { SKINS } from '@/jets/skins';
import { fitOut } from '@/modes/strike';
import { nameFor } from '@/net';
import { light, makeToon } from '@/render/toon';
import { type Line, Radio } from '@/strike/story';
import { AMBER, MINT, RED } from '@/ui/kit';
import { maps } from '@/world';
import { mooringOf } from '@/world/kits/strait';

const DT = 1 / 60, BACK = 10, DOCK = -3110;
/** Pass this close to the ship to be given new bombs, missiles and a patched hull. */
export const SUPPLY = 300;
/** Losing jets only costs time. Losing her is the end. */
const ENDINGS = { won: 'Halla has its lights back', sunk: 'The Patience went down' };
/** What each trouble takes off her hull in a second, out of 100. */
const HARM = { ice: 0.45, lamp: 0.35, far: 0.04, near: 0.14, kite: 0.32 }, HEAL = 0.35, TOUGH = { easy: 0.55, normal: 1, ace: 1.3 };
/** Why she was lost, for the results, and what to do about it next time. */
const LOST: Record<StageName, [string, string]> = {
  swell: ['Lost at sea', 'REACH HER SOONER'], floes: ['Crushed by the ice', 'OPEN THE ICE BEFORE SHE GETS TO IT'], sisters: ['Shot by the forts', 'BREAK BOTH LAMPS SOONER'],
  door: ['Sunk by the raider boats', 'DROP THE ARCH BEFORE THE BOATS PASS IT, OR SINK THEM FAST'], kite: ['Shot by the Kite', 'CUT ALL FOUR CABLES SOONER'], harbour: ['Crushed by the ice', 'OPEN THE HARBOUR SOONER'],
};
const KESTREL: Loadout = { jet: 'su35', skin: { ...SKINS.midnight }, callsign: 'Kestrel', stations: ['heat', 'heat', 'heat', 'heat'] };
const LEGS: (-1 | 1)[] = [-1, 1], legId = (k: -1 | 1) => (k < 0 ? 'leg-1' : 'leg-2');

/** Pools of warm light at the end, from the quay up through the town: x, y, z, reach. */
const GLOWS: [number, number, number, number][] = [[HALLA.x, 26, QUAY_Z + 6, 170], [HALLA_LIGHT.x, HALLA_LIGHT.ground + HALLA_LIGHT.up, HALLA_LIGHT.z + 14, 260], ...([[-120, 215], [20, 205], [140, 190], [-60, 90], [80, 95], [10, -10]].map(([x, z]): [number, number, number, number] => [HALLA.x + x, 44, HALLA.z + z, 175]))];

interface Seat { j: JetState; finch: boolean; down: number; full: number[]; supplied: number; boats: number; jets: number; work: number; lit: number; lost: number }

const def: ModeDef = {
  id: 'halla',
  level: () => HALLA_LEVEL,
  create(setup): Mode {
    const crew = [...setup.players].slice(0, 2), solo = crew.length < 2 || crew.some((p) => p.bot);
    if (crew.length < 2) crew.push({ id: 'finch', team: 'blue', loadout: FINCH, bot: true });
    const scenery = new Group(), seats: Seat[] = [], byId = new Map<string, Seat>(), finch = createFinch();
    let g: Game, me: Seat, mate: Seat, radio: Radio, ship: Target, off = () => {};
    let weather: ReturnType<typeof createWeather>, view: ReturnType<typeof createConvoyView>, beams: ReturnType<typeof createBeams>, windows: InstancedMesh | null = null;
    const lamps: Lamps = createLamps(), spouts: Spouts = createSpouts(), way: Way = { v: 0, stuck: false, stuckFor: 0 };
    let stage: StageName = 'swell', since = 0, frame = 0, progress = 0, over: { how: keyof typeof ENDINGS; at: number } | null = null, onFoot = false, bolts = 0;
    /** What has been broken. Filled only from `broken`, so a player who rejoins gets it all back. */
    const mines = new Set<number>(), cut = new Set<number>(), legs = new Map<number, number[]>([[-1, []], [1, []]]), gone = new Set<number>();
    let shut = -1, fell = -1, early = false, opened = false, spanRows: { side: number; row: number }[] = [], kiteBlocks = 0;
    /** Things that go off a moment after something else. Host only. */
    const later: { at: number; x: number; y: number; z: number; r: number; power: number; by: string }[] = [];
    /** The stage to pick up from after a loss. Only the host acts on it. */
    const who = crew.map((p) => p.loadout.callsign).join(), from = takePlace(who);
    const said = new Set<string>(), v = new Vector3(), w = new Vector3();

    const once = (key: string, ...l: Line[]) => { if (!said.has(key)) { said.add(key); radio.say(...l); } };
    const callOf = (s: Seat) => (s.finch ? 'Finch' : nameFor(s.j.loadout.callsign, s.j.id)), nameOf = (s: Seat) => callOf(s).toUpperCase();
    const reds = () => [...g.jets.values()].filter((j) => j.team === 'red' && j.alive);
    const legCut = (k: number) => legs.get(k)!.some((n) => n === 0);
    const past = (name: StageName) => STAGES.indexOf(stage) >= STAGES.indexOf(name);
    const did = (by: string, n = 1) => { progress = g.time; const s = byId.get(by); if (s) s.work += n; };
    /** The berg she is waiting for or coming to, or -1. */
    const nextBerg = () => BERGS.findIndex((z, i) => !gone.has(i) && z < ship.pos.z && (stage === 'harbour' ? i === 3 : i < 3));
    /** Only the host moves the story on. Everyone follows the event. */
    const go = (name: StageName) => { if (g.isHost && stage !== name) g.bus.emit({ t: 'stage', name, at: g.time }); };
    const finish = (how: keyof typeof ENDINGS) => { if (g.isHost && !over) g.bus.emit({ t: 'stage', name: how, at: g.time }); };
    const close = (how: keyof typeof ENDINGS) => {
      if (over) return;
      if (onFoot) { onFoot = false; host()?.back(); }
      over = { how, at: g.time };
      if (how === 'won') radio.cut(SAY.lights, SAY.supper);
      g.bus.emit({ t: 'end', result: how === 'won' ? 'win' : 'lose', stats: { time: g.time, lost: me.lost } });
    };

    const add = (id: string, kind: Target['kind'], pos: Vector3, radius: number, hull: number, structure?: string) => { if (!g.targets.has(id)) g.targets.set(id, { id, kind, team: 'red', pos, radius, hull, structure }); };
    /** Everything there is to shoot at in a stage, less what is already broken. */
    function targets() {
      for (const id of [...g.targets.keys()]) if (id !== SHIP.id && !(id.startsWith('gun-boat') && stage === 'door')) g.targets.delete(id);
      if (stage === 'floes') {
        BERGS.slice(0, 3).forEach((z, i) => { if (!gone.has(i)) add(`berg-${i + 1}`, 'bunker', lane(z, 14), 14, 200, `berg-${i + 1}`); });
        MINES.forEach((m, i) => { if (!mines.has(i) && !gone.has(m.berg)) add(`mine-${i + 1}`, 'truck', new Vector3(m.x, 3, m.z), 5, 12, `mine-${i + 1}`); });
      } else if (stage === 'sisters') {
        FORTS.forEach((f, i) => {
          if (!lamps.on[i]) return;
          add(`light-${i + 1}`, 'bunker', lampPos[i].clone(), 6, 1e7);
          for (const k of [1, 2]) add(`gun-${i * 2 + k}`, 'truck', new Vector3(f.x + (k * 2 - 3) * 30, f.ground + 6, f.lamp.z), 7, 200, `gun-${i * 2 + k}`);
        });
      } else if (stage === 'door') {
        for (const k of LEGS) if (!legCut(k)) add(legId(k), 'bunker', legAim(k), 11, 1e7);
        if (!said.has('boats')) { said.add('boats'); addBoats(g, ship.pos.z); }
      } else if (stage === 'kite') {
        MOORINGS.forEach((m, i) => { if (!cut.has(i)) add(`moor-${i + 1}`, 'bunker', new Vector3(m.x, KITE.ground + 4, m.z), 8, 1e7); });
        add('gun-kite', 'truck', new Vector3(KITE.x, KITE.y - 16, KITE.z), 9, 1e7);
      } else if (stage === 'harbour' && !gone.has(3)) add('berg-4', 'bunker', lane(BERGS[3], 14), 14, 200, 'berg-4');
    }

    function enter(name: StageName, at = g.time) {
      if (name === stage) return;
      const resumed = opened && at < 1;
      stage = name; since = at; progress = g.time;
      radio.cut(...OPENING[name]);
      finch.forget();
      // Whatever the last stage was about is behind her now. This also holds for a player who comes back late.
      if (past('sisters')) for (const i of [0, 1, 2]) gone.add(i);
      if (past('door')) lamps.on[0] = lamps.on[1] = false;
      if (resumed) { ship.pos.copy(lane(SHIP_AT[name], 8)); seats.forEach((s, n) => { if (s.j.local) rejoin(s, n ? 40 : -40); }); }
      targets();
      combatRules(g).flak = name === 'sisters' ? 0.6 : name === 'door' ? 0.2 : 0.4;
      for (const j of [...g.jets.values()]) if (j.team === 'red') g.removeJet(j.id);
      if (name === 'kite') for (let i = 0; i < 2; i++) {
        const j = g.addJet({ id: `kestrel-${i + 1}`, team: 'red', loadout: KESTREL, bot: true, skill: g.settings.difficulty === 'ace' ? 'normal' : 'easy' });
        if (g.isHost) { g.respawn(j.id, new Vector3(KITE.x + (i ? 700 : -700), 560 + i * 60, KITE.z - 2600), lookQuat(new Vector3(i ? -0.2 : 0.2, 0, 1)), 200); giveOrder(j, { do: 'patrol', at: { x: KITE.x, y: 400, z: KITE.z }, radius: 800 }); }
        // Two missiles each: enough to be hunted, not enough to be swamped.
        j.ammo.fill(0, 2);
      }
    }

    /** Ends a jet the same way flight does when it hits the ground. */
    function lose(j: JetState) {
      j.hull = 0; j.alive = false;
      g.bus.emit({ t: 'hit', target: j.id, by: j.id, dmg: 999, pos: j.pos.toArray(), weapon: 'crash' });
      g.bus.emit({ t: 'down', target: j.id, by: j.id, weapon: 'crash', dist: 0, pos: j.pos.toArray(), streak: 0 });
    }
    /** Back in the air behind the ship, looking up the strait. */
    function rejoin(s: Seat, side = 0) {
      const z = Math.min(START.z, ship.pos.z + 900), pos = lane(z, 190, side);
      g.respawn(s.j.id, pos, lookQuat(lane(z - 300, 190, side).sub(pos)), 190);
      s.j.safe = 3;
    }

    function listen(e: GameEvent) {
      if (e.t === 'stage') { if (e.name in ENDINGS) close(e.name as keyof typeof ENDINGS); else enter(e.name as StageName, e.at); }
      else if (e.t === 'boom') {
        const b = e.boom;
        if (b.by === 'before') { opened = true; return; }
        if (b.by === 'sky') { weather.strike(v.set(b.x, b.y, b.z)); g.sound.play('boom.deep', { pos: v.clone() }); return; }
        if (b.kind === 'blast' && b.radius > 5 && b.y < 40) { const hit = spouts.blast(stage, g.time, b.x, b.z, b.radius); if (hit) { g.fx.ring(v.set(hit.x, 4, hit.z), 70, 0.8); g.fx.explosion(v, 20); once('spout', SAY.spout); } }
      } else if (e.t === 'broken') broke(e);
      else if (e.t === 'spawn') { const s = byId.get(e.id); if (s) { s.down = 0; s.full = [...s.j.ammo]; if (s === me) onFoot = false; if (s.finch) finch.forget(); } }
      else if (e.t === 'down') {
        const s = byId.get(e.target), by = byId.get(e.by);
        if (s) { s.lost++; s.down = 0; if (!over) radio.cut(s === me ? SAY.youDown : SAY.finchDown);
          if (s === me && !over && mate.j.alive && host()) { onFoot = true; host()!.go('downed', { seconds: BACK, mate: callOf(mate) }); } }
        else if (e.target.startsWith('gun-boat')) { progress = g.time; if (by) by.boats++; }
        else if (e.target.startsWith('kestrel')) { progress = g.time; if (by) by.jets++; }
      }
    }

    function broke(e: Extract<GameEvent, { t: 'broken' }>) {
      const by = e.boom.by, chain = by === 'mine';
      for (const b of e.broken.blocks) {
        const [what, n] = b.structure.split('-'), i = Number(n) - 1;
        if (what === 'mine') {
          if (mines.has(i)) continue;
          mines.add(i); if (!chain) did(by); else once('chain', SAY.chain);
          const m = MINES[i];
          if (g.isHost) later.push({ at: g.time + 0.16, x: m.x, y: 3, z: m.z, r: MINE_BLAST, power: 2, by: 'mine' });
        } else if (what === 'lamp') {
          if (!lamps.on[i] || b.pos.y < FORTS[i].ground + LAMP_UP - 4) continue;
          lamps.on[i] = false; did(by); g.fx.flash(0.35); g.fx.explosion(lampPos[i], 18);
          for (const id of [`light-${i + 1}`, `gun-${i * 2 + 1}`, `gun-${i * 2 + 2}`]) g.targets.delete(id);
          if (stage === 'sisters' && lamps.left()) radio.say(SAY.lampOne);
        } else if (what === 'span') {
          const r = spanRows[b.index]; if (!r) continue;
          const rows = legs.get(r.side)!, was = legCut(r.side);
          rows[r.row]--;
          if (was || !legCut(r.side)) continue;
          g.targets.delete(legId(r.side as -1 | 1)); did(by);
          if (legCut(-r.side as -1 | 1)) {
            shut = g.time; g.fx.shake(1); early = ship.pos.z > THROUGH;
            if (stage === 'door') radio.cut(early ? SAY.early : SAY.shut);
          } else if (stage === 'door') radio.say(SAY.leg);
        } else if (what === 'kite') {
          const k = mooringOf(b.index, kiteBlocks);
          if (k < 0 || cut.has(k)) continue;
          cut.add(k); g.targets.delete(`moor-${k + 1}`); did(by); g.fx.shake(0.5);
          if (cut.size < 4 && stage === 'kite') radio.say(cut.size === 3 ? SAY.lastCable : SAY.cable);
        }
      }
      if (fell < 0 && (cut.size === 4 || g.world.standing('kite') < 0.45)) { fell = g.time; g.targets.delete('gun-kite'); g.fx.shake(1); g.fx.flash(0.5); }
      if (e.broken.blocks.some((b) => b.structure.startsWith('berg') || b.structure.startsWith('mine'))) BERGS.forEach((z, i) => {
        if (gone.has(i) || !clearAt(g, z + 70, z - 60)) return;
        gone.add(i); g.targets.delete(`berg-${i + 1}`); progress = g.time;
        MINES.forEach((m, k) => { if (m.berg === i) g.targets.delete(`mine-${k + 1}`); });
        if (!over) radio.say(SAY.berg);
      });
    }

    /** What is hurting her now, in hull a second. */
    function harm(): number {
      const z = ship.pos.z; let n = 0;
      if (way.stuckFor > 3) n += HARM.ice;
      if (stage === 'sisters' && z < 1750) n += HARM.lamp * lamps.left();
      for (const b of boats(g)) { const d = b.pos.z - z; if (d < 420) n += HARM.near; else if (d < 780) n += HARM.far; }
      if (stage === 'kite' && fell < 0 && z < -300) n += HARM.kite;
      return n;
    }
    const holdAt = () => (stage === 'swell' ? SHIP_START : stage === 'floes' || stage === 'sisters' ? FORT_HOLD : stage === 'door' || (stage === 'kite' && fell < 0) ? KITE_HOLD : DOCK);

    /** Breaks what was broken on the way here, then starts the stage. Host only. */
    function pickUp(name: StageName) {
      const blast = (x: number, y: number, z: number, radius: number) => g.boom({ kind: 'blast', x, y, z, radius, dig: 0, power: 3, by: 'before' });
      for (const z of BERGS.slice(0, 3)) for (let x = -60; x <= 60; x += 30) { const p = lane(z, 8, x); blast(p.x, p.y, p.z, 40); }
      if (STAGES.indexOf(name) > STAGES.indexOf('door')) for (const k of LEGS) { const p = legAim(k); blast(p.x, p.y, p.z, 24); }
      if (name === 'harbour') for (const m of MOORINGS) blast(m.x, 12, m.z, 20);
      go(name);
    }

    /** Conditions for the next stage. Host only. */
    function story() {
      const t = g.time - since, up = seats.filter((s) => s.j.alive), z = ship.pos.z;
      if (stage === 'swell') { if (t > 4 && up.some((s) => s.j.pos.distanceTo(ship.pos) < 700)) go('floes'); }
      else if (stage === 'floes') { if (gone.has(0) && gone.has(1) && gone.has(2) && z < BERGS[2] + 120) go('sisters'); }
      else if (stage === 'sisters') { if (!lamps.left()) go('door'); }
      else if (stage === 'door') { if (t > 2 && !boats(g).length) go('kite'); }
      else if (stage === 'kite') { if (fell >= 0 && g.time - fell > 5) go('harbour'); }
      else if (z <= DOCK + 1) finish('won');
      if (over) return;
      if (ship.hull <= 0) finish('sunk');
    }

    function flySeat(s: Seat) {
      const j = s.j;
      if (!j.alive) { s.down += DT; if (j.local && s.down >= BACK && !over) rejoin(s); return; }
      if (lamps.lit === j.id) s.lit += DT;
      if (!j.local) return;
      // She throws you a new load and a patch for the holes as you go by. Finch helps himself.
      const short = j.hull < 70 || j.ammo.some((n, i) => n < (s.full[i] ?? n)), empty = j.loadout.stations.every((k, i) => (k !== 'laser' && k !== 'bunker') || j.ammo[i] === 0);
      if (short && g.time - s.supplied > 6 && (j.pos.distanceTo(v.copy(ship.pos)) < SUPPLY || (j.bot && empty && g.time - s.supplied > 25))) {
        s.supplied = g.time; j.ammo = [...s.full] as JetState['ammo']; j.flares = Math.max(j.flares, 3); j.hull = 100;
        if (s === me) g.sound.play('hangar.weapon');
      }
      if (Math.abs(j.pos.z - ship.pos.z) < SHIP.half && Math.abs(j.pos.x - ship.pos.x) < SHIP.wide && j.pos.y < SHIP.high) return lose(j);
      if (j.bot) return;
      for (const p of spouts.at(stage, g.time)) {
        const dx = j.pos.x - p.x, dz = j.pos.z - p.z, d = Math.hypot(dx, dz) || 1;
        if (d > SPOUT.reach || j.pos.y > 520) continue;
        // Round and in, harder the closer you are.
        const k = 1 - d / SPOUT.reach, turn = 34 * k, pull = 22 * k * smoothstep(0, SPOUT.core, d);
        j.pos.x += ((-dz / d) * turn - (dx / d) * pull) * DT; j.pos.z += ((dx / d) * turn - (dz / d) * pull) * DT; j.pos.y += 16 * k * DT;
        if (frame % 12 === 0) { if (s === me) g.fx.shake(0.12 + 0.3 * k); if (d < SPOUT.core) g.bus.emit({ t: 'hit', target: j.id, by: 'storm', dmg: 5, pos: j.pos.toArray(), weapon: 'storm' }); }
      }
    }

    /** Every so often lightning finds one of the rock pillars near the ship. Host only. */
    function lightning() {
      const n = Math.floor(g.time / 13);
      if (n === bolts) return;
      bolts = n;
      if (stage === 'kite') return;
      const near = STACKS.map((p, i) => ({ ...p, i })).filter((p) => Math.abs(p.z - ship.pos.z) < 1100 && g.world.standing(`stack-${p.i + 1}`) > 0.5);
      const p = near[Math.floor(hash2(n, 5, 23) * near.length)];
      if (p) g.boom({ kind: 'blast', x: p.x, y: p.high * 0.72, z: p.z, radius: 13, dig: 0, power: 3, by: 'sky' });
    }

    /** Every window and street lamp in Halla, dark until the end. */
    function lightsOf(list: StructurePlacement[]): InstancedMesh {
      const at: { p: Vector3; q: Quaternion; s: Vector3; from: string }[] = [], up = new Vector3(0, 1, 0);
      for (const p of list) if (p.def.id.endsWith('-dark')) for (const b of p.def.blocks) if (b.color === '#2b2d3d') {
        const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
        at.push({ p: new Vector3(p.x + b.pos[0] * c + b.pos[2] * s, p.y + b.pos[1], p.z - b.pos[0] * s + b.pos[2] * c), q: new Quaternion().setFromAxisAngle(up, p.yaw), s: new Vector3(...b.size).addScalar(0.9), from: p.id });
      }
      // From the quay outward, so the light walks up through the town.
      at.sort((a, b) => a.p.distanceToSquared(ship.pos) - b.p.distanceToSquared(ship.pos));
      const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), makeToon({ color: '#ffd98a', glow: 1, shadow: false }), Math.max(1, at.length)), m = new Matrix4();
      at.forEach((l, i) => mesh.setMatrixAt(i, m.compose(l.p, l.q, g.world.standing(l.from) > 0.9 ? l.s : new Vector3())));
      mesh.count = 0; mesh.frustumCulled = false;
      return mesh;
    }

    /** The town glows, the lighthouse comes on, and somebody has kept their fireworks dry. */
    let fuse = 0, rockets = 0;
    function party(dt: number, lit: number) {
      GLOWS.forEach(([x, y, z, reach], i) => { light.uLampP.value[i].set(x, y, z, reach); light.uLampC.value[i].set(1, 0.68, 0.34).multiplyScalar(1.5 * smoothstep(i / 9, i / 9 + 0.15, lit)); });
      light.uLampN.value = GLOWS.length;
      if (lit < 0.75 || (fuse += dt) < 0.42) return;
      fuse = 0;
      const n = ++rockets, x = HALLA.x + (hash2(n, 1, 9) - 0.5) * 420, y = 190 + 90 * hash2(n, 2, 9), z = HALLA.z + 190 - 120 * hash2(n, 3, 9), colour = ['#ffd24a', '#ff7a4d', '#8df5bd', '#fff3d0', '#c9a6ff'][n % 5];
      for (let i = 0; i < 26; i++) { const a = i * 2.399, u = 1 - (2 * i + 1) / 26, r = Math.sqrt(1 - u * u); g.fx.puff({ pos: v.set(x, y, z), vel: w.set(Math.cos(a) * r, u, Math.sin(a) * r).multiplyScalar(58), size: 4.5, grow: -1.5, life: 1.3 + 0.5 * hash2(n, i, 4), colour, lit: true }); }
      g.sound.play('boom.small', { pos: new Vector3(x, y, z), gain: 0.7 });
    }

    function results(): ResultsParams {
      const cols = [me, mate], row = (label: string, f: (s: Seat) => string | number) => ({ label, values: cols.map((s) => String(f(s))) }), won = over!.how === 'won', hull = Math.round(ship.hull);
      const rows = [row('Mines, lamps, cables', (s) => s.work), row('Boats sunk', (s) => s.boats), row('Fighters down', (s) => s.jets), row('Time in the light', (s) => `${Math.round(s.lit)} s`), row('Jets lost', (s) => s.lost)];
      const best = !won ? undefined : hull > 90 ? 'Bree says there is not a scratch on her' : shut >= 0 && !early ? 'You shut the door behind her' : me.lost + mate.lost === 0 ? 'Two jets out, the same two jets back' : undefined;
      return { won, title: ENDINGS[over!.how], sub: won ? `Hull ${hull}%` : LOST[stage][0], heads: [callOf(me), callOf(mate)], rows, best };
    }

    return {
      scenery,
      start(game) {
        g = game;
        ship = { id: SHIP.id, kind: 'ship', team: 'blue', pos: lane(SHIP_START, 8), radius: 14, hull: 100 };
        g.targets.set(ship.id, ship);
        crew.forEach((p, n) => {
          const bot = p.bot || p.id === 'finch', j = g.addJet({ id: p.id, team: 'blue', loadout: bot ? p.loadout : fitOut(p.loadout), bot, local: bot ? g.isHost : undefined });
          const pos = lane(START.z + n * 40, START.y, n ? 60 : -20), s: Seat = { j, finch: bot, down: 0, full: [], supplied: 0, boats: 0, jets: 0, work: 0, lit: 0, lost: 0 };
          seats.push(s); byId.set(p.id, s);
          g.respawn(p.id, pos, lookQuat(new Vector3(0, -0.02, -1)), 200);
          s.full = [...j.ammo];
        });
        me = byId.get(setup.me)!; mate = seats.find((s) => s !== me)!;
        radio = new Radio(solo, () => g.sound.play('radio.line'));
        radio.say(...OPENING.swell);
        const placed = maps.get(HALLA_LEVEL.map).create(HALLA_LEVEL).structures ?? [], span = placed.find((p) => p.id === 'span')!;
        // The arch is cut on one side once a whole row of its rock is gone there.
        spanRows = span.def.blocks.map((b) => ({ side: b.pos[0] < 0 ? -1 : 1, row: Math.round((b.pos[1] + 14) / 8) }));
        for (const { side, row } of spanRows) { const rows = legs.get(side)!; if (row >= 1 && row <= 7) rows[row] = (rows[row] ?? 0) + 1; }
        kiteBlocks = placed.find((p) => p.id === 'kite')!.def.blocks.length;
        weather = createWeather(g.world.look, g.world.scene); view = createConvoyView(); beams = createBeams(); windows = lightsOf(placed);
        scenery.add(weather.root, view.root, beams.root, windows);
        const r = combatRules(g);
        r.drawn = (t) => !t.structure;
        // A Sister's guns see only what her own light is on.
        r.sight = (gun, j) => !gun.structure || (j.id === lamps.lit && lamps.on[(Number(gun.id.slice(4)) - 1) >> 1]);
        r.flak = 0.4;
        // The host says who is in the light, so both players see the same beam.
        g.wire = { pack: () => (g.isHost && stage === 'sisters' ? { lit: lamps.lit } : null), read: (d) => { if (!g.isHost && d) lamps.set((d as { lit: string | null }).lit); } };
        off = g.bus.on(listen);
      },
      tick() {
        frame++;
        radio.tick(DT);
        for (const s of seats) flySeat(s);
        if (over) { if (g.time - over.at > (over.how === 'won' ? 10 : 4)) { if (over.how !== 'won' && g.isHost) keepPlace(stage, who); g.finish('results', { ...results() }); } if (over.how !== 'won') return; }
        if (frame === 1 && from && g.isHost) pickUp(from);
        const t = g.time - since, z = ship.pos.z;
        stepShip(g, ship, way, holdAt(), stage === 'harbour' ? SHIP.fast : SHIP.speed, frame % 10 === 0, DT);
        if (stage === 'sisters') { if (g.isHost) lamps.think(g, DT); } else lamps.set(null);
        if (stage === 'door') for (const b of stepBoats(g, ship, shut >= 0 && g.time - shut > 0.8, g.isHost ? DT : 0)) if (g.isHost) {
          g.boom({ kind: 'blast', x: b.pos.x, y: 4, z: b.pos.z, radius: 7, dig: 0, power: 2, by: 'arch' });
          g.bus.emit({ t: 'down', target: b.id, by: 'arch', weapon: 'crash', dist: 0, pos: b.pos.toArray(), streak: 0 });
          g.fx.explosion(b.pos, 16);
        }
        if (g.isHost) {
          while (later.length && g.time >= later[0].at) { const b = later.shift()!; g.boom({ kind: 'blast', x: b.x, y: b.y, z: b.z, radius: b.r, dig: 0, power: b.power, by: b.by }); }
          if (!over) {
            const h = harm() * TOUGH[g.settings.difficulty];
            ship.hull = Math.max(0, Math.min(100, ship.hull + (h > 0 ? -h : HEAL) * DT));
            lightning(); story();
          }
        }
        if (onFoot && !document.querySelector('[data-screen="downed"]')) onFoot = false;
        for (const s of seats) if (s.j.bot && s.j.local && s.j.alive) finch.think(g, s.j, {
          stage, lead: (s === me ? mate : me).j, shipZ: z, stuckFor: way.stuckFor, berg: nextBerg(), lit: lamps.lit, lamps: lamps.on, legs: LEGS.filter((k) => !legCut(k)), moor: [0, 1, 2, 3].filter((i) => !cut.has(i)), quiet: g.time - Math.max(progress, since),
        });
        if (over) return;
        if (way.stuckFor > 18) once(`stuck${nextBerg()}`, SAY.stuck);
        if (ship.hull < 60) once('hurt', SAY.hurt);
        if (ship.hull < 28) once('bad', SAY.bad);
        if (stage === 'sisters' && t > 14 && lamps.lit) once('lit', lamps.lit === me.j.id ? SAY.litYou : SAY.litFinch);
        if (stage === 'door' && shut < 0 && z < THROUGH) once('now', SAY.now);
        if (stage === 'door' && z < THROUGH) {
          const time = timeToDrop(g);
          if (shut < 0 && time && time.first < 11) once('hurry', SAY.hurry);
          if (boatsPast(g).length) once('loose', SAY.loose);
        }
        if (stage === 'kite' && fell >= 0) once('fell', SAY.down);
        if (stage === 'kite' && t < 1) once('boatsOut', SAY.boatsOut);
      },
      frame(dt) {
        const lit = over?.how === 'won' ? smoothstep(0.4, 6, g.time - over.at) : 0;
        weather.draw(dt, stage, v.copy(me.j.vel), w.copy(me.j.viewPos), spouts.at(stage, g.time), g.fx, lit, g.settings.flash === 'soft');
        view.draw(g, dt, way, me.j.viewPos);
        beams.root.visible = stage === 'sisters' || stage === 'floes';
        if (beams.root.visible) beams.draw(g, lamps, dt);
        if (windows) windows.count = Math.floor(windows.instanceMatrix.count * lit);
        if (lit > 0) party(dt, lit);
      },
      stop() { off(); g.wire = undefined; weather.dispose(); view.dispose(); beams.dispose(); windows?.geometry.dispose(); windows?.dispose(); light.uLampN.value = 0; },
      hud,
    };

    function hud(): HudModel {
      const j = me.j, markers: HudMarker[] = [], m: HudModel = { markers, topLeft: [TITLES[stage]] }, o = mate.j, far = o.pos.distanceTo(j.pos), hull = Math.ceil(ship.hull), z = ship.pos.z;
      const goal = (text: string) => m.topLeft!.push(text), mark = (pos: Vector3, label: string, colour = AMBER, size = 46, id?: string) => markers.push({ pos, label, colour, size, id }), km = (p: Vector3) => `${fmtKm(p.distanceTo(j.pos))} KM`;
      m.parts = [
        { name: nameOf(mate).slice(0, 8), value: !o.alive ? `0:${String(Math.max(0, Math.ceil(BACK - mate.down))).padStart(2, '0')}` : `${fmtKm(far)} KM`, colour: !o.alive ? RED : undefined },
        { name: 'PATIENCE', value: `${hull}%`, colour: hull < 35 ? RED : undefined },
      ];
      if (radio.now) { const said = `${radio.now.who}: ${radio.now.text}`; if (g.settings.hints) m.hint = said; else m.topLeft!.push(said); }
      if (over) { m.title = ENDINGS[over.how].toUpperCase(); m.titleColour = over.how === 'won' ? AMBER : RED; if (over.how !== 'won') m.sub = LOST[stage][1]; m.hideWeapons = true; return m; }
      if (o.alive) mark(o.viewPos, nameOf(mate), MINT, Math.max(30, Math.min(150, 5200 / Math.max(20, far))), o.id);
      if (!j.alive && onFoot) { m.hideWeapons = true; m.hint = undefined; return m; }
      if (!j.alive) { m.title = 'JET LOST'; m.titleColour = RED; m.sub = `BACK IN ${Math.max(1, Math.ceil(BACK - me.down))}, BEHIND THE PATIENCE`; m.hideWeapons = true; return m; }
      const at = view.ship.lengthSq() ? view.ship : ship.pos, dry = j.loadout.stations.every((k, i) => (k !== 'laser' && k !== 'bunker') || j.ammo[i] === 0);
      if (at.distanceTo(j.pos) > 160) mark(new Vector3(at.x, 20, at.z), `PATIENCE ${km(at)}`, dry ? AMBER : MINT, 40);
      if (stage !== 'swell') m.meter = { label: way.stuck ? 'PATIENCE, STUCK' : 'PATIENCE', value: ship.hull / 100, colour: hull < 35 ? RED : harm() > 0 ? AMBER : MINT };
      if (g.time - me.supplied < 2 && me.supplied) { m.sub = 'PATCHED UP AND LOADED'; m.subColour = MINT; }
      else if (dry) m.sub = 'OUT OF BOMBS. PASS CLOSE TO THE PATIENCE';
      const bombIn = () => { const k = j.loadout.stations[j.station]; if (!m.sub && k !== 'laser' && k !== 'bunker') m.sub = 'SWAP TO YOUR BOMB'; };
      switch (stage) {
        case 'swell':
          goal('Reach the Patience'); goal('Go round the spouts');
          if (spouts.at(stage, g.time).some((p) => Math.hypot(p.x - j.pos.x, p.z - j.pos.z) < SPOUT.reach)) m.alert = 'WATERSPOUT, BREAK AWAY';
          break;
        case 'floes': {
          goal('Open the ice for her'); goal('Shoot a mine, or bomb the ice');
          const b = nextBerg();
          if (b < 0) break;
          const p = lane(BERGS[b], 24), left = MINES.map((x, i) => ({ ...x, i })).filter((x) => x.berg === b && !mines.has(x.i)).sort((a, c) => Math.abs(a.x - j.pos.x) - Math.abs(c.x - j.pos.x))[0];
          mark(p, `ICE ${km(p)}`, AMBER, 70, `berg-${b + 1}`);
          if (left && Math.hypot(left.x - j.pos.x, left.z - j.pos.z) < 2200) mark(new Vector3(left.x, 4, left.z), 'MINE', RED, 34, `mine-${left.i + 1}`);
          break;
        }
        case 'sisters': {
          const mine = lamps.lit === j.id;
          goal(mine ? 'Keep them looking at you' : 'Break the lamps'); goal('They only see one jet at a time');
          lampPos.forEach((p, i) => { if (lamps.on[i]) mark(p, `LAMP ${km(p)}`, AMBER, 46, `light-${i + 1}`); });
          if (mine) m.alert = 'YOU ARE IN THE LIGHT';
          else if (lamps.lit && lampPos.some((p) => p.distanceTo(j.pos) < LIGHT_REACH * 1.3)) { m.title = 'YOU ARE IN THE DARK'; m.titleColour = MINT; m.sub ??= 'THEIR GUNS CANNOT SEE YOU'; }
          break;
        }
        case 'door': {
          const n = boats(g).length, under = z < THROUGH, up = LEGS.filter((k) => !legCut(k)), loose = boatsPast(g), time = timeToDrop(g);
          goal(`Raider boats ${n} of ${BOATS}`);
          goal(!up.length ? (loose.length ? 'Sink the ones that got through' : 'It is shut. Watch them find out') : under ? (time ? 'Drop the arch on them' : 'Too late for the arch. Sink them') : up.length === 2 ? 'Break one leg of the arch' : 'Wait for her, then the other leg');
          if (time) for (const k of up) mark(legAim(k), `LEG ${km(legAim(k))}`, under || up.length === 2 ? AMBER : MINT, 56, legId(k));
          for (let i = 0; i < BOATS; i++) { const b = g.targets.get(boatId(i)); if (b && b.hull > 0 && b.pos.distanceTo(j.pos) < 2600) mark(b.pos, 'BOAT', RED, 30, b.id); }
          if (loose.length) { m.alert = `${loose.length} ${loose.length > 1 ? 'BOATS' : 'BOAT'} GOT THROUGH, SINK ${loose.length > 1 ? 'THEM' : 'IT'}`; }
          if (up.length && under && time) {
            // The number is how long there is to catch every boat, then how long to catch any.
            const all = time.first > 0.5 && !loose.length, s = Math.ceil(all ? time.first : time.last);
            m.title = `DROP THE ARCH: ${s}`; m.titleColour = s <= 10 || !all ? RED : AMBER;
            m.sub ??= all ? 'BEFORE THE BOATS GET THROUGH' : 'CATCH THE LAST OF THEM';
          }
          else if (up.length === 1) m.sub ??= `SHE IS THROUGH IN ${Math.max(1, Math.ceil((z - THROUGH) / SHIP.speed))}`;
          if (up.length && time) bombIn();
          break;
        }
        case 'kite': {
          goal(`Cables ${4 - cut.size} of 4`); goal('Bomb the winches or the cables');
          for (let i = 0; i < 4; i++) { const k = g.targets.get(`moor-${i + 1}`); if (k) mark(k.pos, `CABLE ${km(k.pos)}`, AMBER, 46, k.id); }
          for (const k of reds()) { const d = k.pos.distanceTo(j.pos); mark(k.viewPos, d < 1500 ? 'KESTREL' : `${fmtKm(d)} KM`, RED, Math.max(30, Math.min(120, 6000 / Math.max(20, d))), k.id); }
          if (j.threat) m.alert = 'MISSILE, FLARES';
          if (fell >= 0) { m.title = 'IT IS COMING DOWN'; m.titleColour = AMBER; } else bombIn();
          break;
        }
        case 'harbour':
          goal('Clear the harbour mouth'); goal(`Quay ${fmtKm(Math.max(0, z - DOCK))} km`);
          if (!gone.has(3)) { const p = lane(BERGS[3], 24); mark(p, `ICE ${km(p)}`, AMBER, 70, 'berg-4'); bombIn(); } else mark(new Vector3(laneX(DOCK), 30, DOCK), 'HALLA', AMBER, 60);
          break;
      }
      return m;
    }
  },
};
export default def;
