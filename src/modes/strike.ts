import { Group, Quaternion, Vector3 } from 'three';
import type { Game, GameEvent, HudMarker, HudModel, JetState, Loadout, Mode, ModeDef, ResultsParams, Target } from '@/contracts';
import { forwardOf, lookQuat, smoothstep } from '@/core/math';
import { fmtClock, fmtKm } from '@/core/units';
import { SKINS } from '@/jets/skins';
import { AMBER, MINT, RED } from '@/ui/kit';
import { giveOrder } from '@/ai';
import { combatRules } from '@/combat';
import { host } from '@/input';
import { nameFor } from '@/net';
import { catapult, FAST, holdTrap, HOLD, launch, pastWires, startTrap, stopped, type Trap, wireAt } from '@/strike/deck';
import { alongRiver, glideY, lined, onStrip, PATTERN, patternStep, RIVER_LENGTH, riverAt, TOUCH } from '@/strike/route';
import { BARGES, CROSSINGS, DAM, DAM_COLUMNS, damFace, GUNS, HALL, HARBOUR_LAMP, JAMMER, ORRIN, type Part, RADARS, RIVER_PATH, STRIKE_LEVEL, wallAim } from '@/strike/site';
import { createStorm } from '@/strike/storm';
import { OPENING, Radio, SAY, type StageName, TITLES } from '@/strike/story';
import { createWave, DROWNED, FORCE, frontAt, reaches, type Wave } from '@/strike/wave';
import { createWingman, nearest } from '@/strike/wing';

/** The storm closes the strait this many seconds after the launch. */
export const STORM = 480;
/** Where Orrin's pier leaves the shore. */
const PIER = 2600;
const DT = 1 / 60, BACK = 10, MOUTH = 2650, HUNT = 75, SEARCH = 9;
const SIDES: Part[] = ['west', 'mid', 'east'], NAMES: Record<Part, string> = { west: 'WEST END', mid: 'MIDDLE GATES', east: 'EAST END' };
export const FINCH: Loadout = { jet: 'f18', skin: { ...SKINS.arctic }, callsign: 'Finch', stations: ['heat', 'heat', 'bunker', 'bunker'] };
/** The last stage events, and what the results say. */
const ENDINGS = { won: 'Forty boats home', down: 'Both jets down', storm: 'The storm closed the strait' };
const HUNTER: Loadout = { jet: 'su35', skin: { ...SKINS.midnight }, callsign: 'Hunter', stations: ['heat', 'heat', 'heat', 'heat'] };
/** This mission always carries something for the roof and something for the cloud. */
export function fitOut(l: Loadout): Loadout {
  const s = [...l.stations] as Loadout['stations'];
  if (!s.some((w) => w === 'laser' || w === 'bunker')) s[3] = 'bunker';
  if (!s.includes('heat')) s[0] = 'heat';
  return { ...l, stations: s };
}

interface Seat { j: JetState; n: number; flying: boolean; down: number; finch: boolean; trap: Trap | null; aside: boolean; wire: number; step: number; trail: { pos: Vector3; quat: Quaternion }[]; kills: number; sites: number; holes: number; lost: number; bolters: number }

const def: ModeDef = {
  id: 'strike',
  level: () => STRIKE_LEVEL,
  create(setup): Mode {
    const crew = [...setup.players].slice(0, 2), solo = crew.length < 2 || crew.some((p) => p.bot);
    if (crew.length < 2) crew.push({ id: 'finch', team: 'blue', loadout: FINCH, bot: true });
    const scenery = new Group(), seats: Seat[] = [], byId = new Map<string, Seat>();
    let g: Game, me: Seat, mate: Seat, radio: Radio, storm: ReturnType<typeof createStorm>, wave: Wave, off = () => {};
    let wing: ReturnType<typeof createWingman> | null = null;
    let stage: StageName = 'launch', since = 0, hold = 0, over: { won: boolean; why: string; at: number } | null = null, frame = 0, bombs: { at: number; x: number; y: number; z: number; r: number }[] = [];
    /** Parts of the wall that are open, and when each one went. Every machine sees the same bombs, so it works this out for itself. */
    const open = new Map<Part, number>();
    /** Depth of the water in the bowl, and how hard the lake comes when the rest goes. */
    let pool = 0, force = 1, finchs: Part | null = null;
    /** Things that fall a moment after something else. Host only. */
    const later: { at: number; x: number; y: number; z: number; r: number }[] = [];
    /** True while the "you are down" screen lies over the match. */
    let onFoot = false;
    const said = new Set<string>(), rearmed = new Set<string>(), prey = new Map<string, string>();
    const v = new Vector3(), fwd = new Vector3();

    const once = (key: string, f: () => void) => { if (!said.has(key)) { said.add(key); f(); } };
    const front = () => (wet() ? frontAt(breakAge(), force) : 1e6);
    const water = (j: JetState) => wave.level(alongRiver(j.pos), front(), force, pool);
    const hunters = () => [...g.jets.values()].filter((j) => j.team === 'red');
    const wet = () => stage === 'break' || stage === 'weather' || stage === 'home';
    const breakAge = () => (stage === 'break' ? g.time - since : wet() ? hold + g.time - since : 0);
    const callOf = (s: Seat) => (s.finch ? 'Finch' : nameFor(s.j.loadout.callsign, s.j.id));
    const nameOf = (s: Seat) => callOf(s).toUpperCase();
    /** Only the host moves the story on. Everyone follows the event. */
    const go = (name: StageName) => { if (g.isHost && stage !== name) g.bus.emit({ t: 'stage', name, at: g.time }); };
    const finish = (how: keyof typeof ENDINGS) => { if (g.isHost && !over) g.bus.emit({ t: 'stage', name: how, at: g.time }); };
    /** `end` stays on each machine, so the host's last stage event is what ends the mission for both. */
    const close = (how: keyof typeof ENDINGS) => {
      if (over) return;
      if (onFoot) { onFoot = false; host()?.back(); }
      over = { won: how === 'won', why: ENDINGS[how], at: g.time };
      if (over.won) radio.cut(SAY.supper);
      g.bus.emit({ t: 'end', result: over.won ? 'win' : 'lose', stats: { time: g.time, lost: me.lost } });
    };

    function enter(name: StageName, at = g.time) {
      if (name === stage) return;
      if (stage === 'break') hold = at - since;
      stage = name; since = at;
      radio.cut(...OPENING[name]);
      if (name === 'break') {
        for (const id of ['wall-west', 'wall-mid', 'wall-east']) g.targets.delete(id);
        // The guns ran on the turbines too.
        for (const t of [...g.targets.values()]) if (t.kind === 'truck') g.targets.delete(t.id);
        g.fx.shake(1); g.fx.flash(0.6);
        const ends = SIDES.filter((p) => p !== 'mid' && open.has(p)).length;
        force = ends === 2 && !open.has('mid') ? FORCE.gentle : ends ? FORCE.some : FORCE.all;
        const gentle = force === FORCE.gentle, drop = (at: number, x: number, y: number, z: number, r: number) => bombs.push({ at, x, y, z, r });
        // The water takes the hall and the jammer, then the wall goes one column after another: from the middle out, or in from the ends, where the middle holds.
        bombs = [];
        drop(1.4, HALL.x, DAM.base + 8, HALL.z, 34); drop(2.4, JAMMER.x, g.world.height(JAMMER.x, JAMMER.z) + 4, JAMMER.z, 14);
        const order = Array.from({ length: DAM_COLUMNS.half * 2 + 1 }, (_, k) => (k % 2 ? (k + 1) / 2 : -k / 2)).filter((i) => !gentle || Math.abs(i) > 2);
        if (gentle) order.reverse();
        order.forEach((i, k) => { const p = damFace(i, DAM.base + 12); drop(1.2 + k * (gentle ? 0.7 : 0.42), p.x, p.y, p.z - 14, 15); });
        // On its way down the ice crushes the barges. At full height it takes the crossings and Orrin's pier too.
        for (const p of BARGES) drop(reaches(alongRiver(p).s - 10, force), p.x, g.world.height(p.x, p.z) + 3, p.z, 16);
        if (!gentle) {
          for (const c of CROSSINGS) { const p = RIVER_PATH[c.at]; drop(reaches(alongRiver(p).s - 40, force), p.x, p.y - 15, p.z, 75); }
          for (let k = 0; k < 3; k++) drop(reaches(0, force) + 0.6 + k * 0.5, ORRIN.x + 40, 4, PIER + k * 45, 26);
        }
        bombs.sort((a, b) => a.at - b.at);
      }
      // Snow blinds radar missiles on both sides.
      combatRules(g).radar = name !== 'weather';
      if (name === 'weather') {
        g.targets.clear();
        const from = me.j.alive ? me.j : mate.j;
        for (let i = 0; i < 2; i++) {
          const j = g.addJet({ id: `hunter-${i + 1}`, team: 'red', loadout: HUNTER, bot: true });
          if (g.isHost) g.respawn(`hunter-${i + 1}`, v.set((i ? 1 : -1) * 900, 420 + i * 120, Math.min(8000, from.pos.z + 3600)).clone(), lookQuat(new Vector3(i ? -0.25 : 0.25, 0, -1)), 220);
          // Two missiles each: enough to be hunted, not enough to be swamped.
          j.ammo.fill(0, 2);
        }
      }
      if (name === 'home') { for (const j of hunters()) g.removeJet(j.id); radio.say(force === FORCE.gentle ? SAY.pierSafe : SAY.pierGone); }
    }

    /** Ends a jet the same way flight does when it hits the ground. */
    function lose(j: JetState) {
      j.hull = 0; j.alive = false; j.onDeck = false;
      g.bus.emit({ t: 'hit', target: j.id, by: j.id, dmg: 999, pos: j.pos.toArray(), weapon: 'crash' });
      g.bus.emit({ t: 'down', target: j.id, by: j.id, weapon: 'ice', dist: 0, pos: j.pos.toArray(), streak: 0 });
    }

    /** Back in the air near the other jet, with open air ahead. */
    function rejoin(s: Seat) {
      const o = s === me ? mate : me, at = alongRiver(o.j.pos), t = o.trail[0];
      let pos: Vector3, quat: Quaternion, speed = 200;
      if (stage === 'home' || !o.flying || !t) { pos = new Vector3(PATTERN[0].x - 300, 220, PATTERN[0].z - 1800); quat = lookQuat(new Vector3(0, 0, 1)); s.step = 0; }
      else if (at.s > 60 && at.off < 700 && stage !== 'weather') {
        // Between walls: on the middle of the river, along it. In the bowl that means well back down the gorge, with time to look round.
        const out = stage === 'break', k = out ? Math.max(0, Math.min(at.s + 150, front() - 420)) : Math.max(0, Math.min(at.s - 260, RIVER_LENGTH - 1150));
        pos = riverAt(k); quat = lookQuat(riverAt(k + (out ? -120 : 120)).sub(pos).setY(0));
        pos.y = Math.max(pos.y + 12, wave.level({ s: k, off: 0 }, front(), force, pool) + 45); speed = out ? 230 : 180;
      } else {
        const dir = forwardOf(t.quat, new Vector3()).setY(0);
        // No faster than the jet that flew this line, or its turns are too tight to follow.
        speed = Math.min(200, Math.max(140, o.j.speed));
        pos = t.pos.clone(); pos.y = Math.max(pos.y, g.world.height(pos.x, pos.z) + 40, water(o.j) + 45);
        quat = lookQuat(dir.lengthSq() > 0.01 ? dir : new Vector3(0, 0, -1));
      }
      s.trap = null; s.wire = 0;
      g.respawn(s.j.id, pos, quat, speed);
      s.j.safe = 3;
    }

    function listen(e: GameEvent) {
      if (e.t === 'stage') { if (e.name in ENDINGS) close(e.name as keyof typeof ENDINGS); else enter(e.name as StageName, e.at); }
      else if (e.t === 'gate') { const s = byId.get(e.by); if (s) s.wire = e.n; }
      else if (e.t === 'broken') breach(e);
      else if (e.t === 'spawn') { const s = byId.get(e.id); if (s) { s.down = 0; s.trail.length = 0; if (s === me) onFoot = false; } }
      else if (e.t === 'down') {
        const s = byId.get(e.target), by = byId.get(e.by);
        if (s) { s.lost++; s.down = 0; s.trap = null; if (!over) radio.cut(s === me ? SAY.youDown : SAY.finchDown);
          if (s === me && !over && mate.j.alive && host()) { onFoot = true; host()!.go('downed', { seconds: BACK, mate: callOf(mate) }); } }
        else if (by) { if (e.target.startsWith('hunter')) by.kills++; else by.sites++; }
        if (e.target.startsWith('radar-')) { g.targets.delete(`gun-${Number(e.target.slice(6)) + GUNS.length}`); once('dish', () => radio.say(SAY.dish)); }
        if (e.target.startsWith('hunter') && hunters().some((j) => j.alive && j.id !== e.target)) radio.say(SAY.oneDown);
      }
    }

    /** A bomb has broken part of the wall itself: the lake starts to come through. The collapse that follows does not count. */
    function breach(e: Extract<GameEvent, { t: 'broken' }>) {
      if (e.boom.by === 'dam') return;
      for (const b of e.broken.blocks) {
        // Only the concrete: not the ice on the lake, the frozen falls or the road on top.
        if (b.structure !== 'dam' || b.size[2] < 12 || b.size[1] < 12) continue;
        const i = Math.round((b.pos.x - DAM.x) / DAM_COLUMNS.pitch), part: Part = Math.abs(i) <= 2 ? 'mid' : i < 0 ? 'west' : 'east';
        if (open.has(part)) continue;
        open.set(part, g.time);
        g.targets.delete(`wall-${part}`);
        const by = byId.get(e.boom.by);
        if (by) by.holes++;
        g.fx.shake(0.7);
        if (wet()) continue;
        if (part === 'mid') { radio.cut(SAY.middle); continue; }
        radio.cut(open.has('west') && open.has('east') ? SAY.gentle : SAY.end);
        // The end of the wall takes the gun on the rock beside it down too.
        const n = part === 'west' ? 0 : 1, p = GUNS[n];
        if (g.world.standing(`gun-${n + 1}`) > 0.4) { once('gun', () => radio.say(SAY.gun)); if (g.isHost) later.push({ at: g.time + 1.8, x: p.x, y: g.world.height(p.x, p.z) + 3, z: p.z, r: 14 }); }
      }
    }

    function targets() {
      const add = (id: string, kind: Target['kind'], pos: Vector3, radius: number, hull: number, structure?: string) => g.targets.set(id, { id, kind, team: 'red', pos, radius, hull, structure });
      const on = (p: Vector3, up: number) => new Vector3(p.x, g.world.height(p.x, p.z) + up, p.z);
      RADARS.forEach((r, i) => add(`radar-${i + 1}`, 'radar', on(r, 9), 9, 60, `radar-${i + 1}`));
      [...GUNS, ...BARGES].forEach((r, i) => add(`gun-${i + 1}`, 'truck', on(r, 4), 7, 40, `gun-${i + 1}`));
      // The wall opens when its concrete breaks, so these never run out of hull.
      for (const p of SIDES) add(`wall-${p}`, 'bunker', wallAim(p), 12, 1e7);
    }

    /** Conditions for the next stage. Host only. */
    function story() {
      const t = g.time - since, up = seats.filter((s) => s.j.alive), near = (f: (s: Seat) => boolean) => up.some(f), clear = (s: Seat) => s.j.pos.z > MOUTH - 50;
      if ((pool >= DROWNED || (open.has('mid') && g.time - open.get('mid')! > 1.6)) && (stage === 'coast' || stage === 'river' || stage === 'dam')) return go('break');
      if (stage === 'launch' && seats.every((s) => !s.j.alive || s.j.pos.z < catapult(0).z - 140)) go('coast');
      else if (stage === 'coast' && near((s) => s.j.pos.z < MOUTH)) go('river');
      else if (stage === 'river' && near((s) => alongRiver(s.j.pos).s > RIVER_LENGTH - 950)) go('dam');
      else if (stage === 'break' && up.length && t > 8 && (up.every(clear) || (near(clear) && (t > 75 || (solo && clear(me)))))) go('weather');
      else if (stage === 'weather' && t > 1 && (t > HUNT || !hunters().some((j) => j.alive))) go('home');
      else if (stage === 'home') {
        const people = seats.filter((s) => !s.j.bot);
        const all = seats.every((s) => s.j.alive && stopped(s.j));
        // Finch gets half a minute to follow you down, so a slow wingman never holds up the ending.
        if (all || (people.every((s) => s.j.alive && s.trap && s.trap.t > 30))) finish('won');
      }
      if (!over && !up.length) finish('down');
      else if (!over && g.time > STORM) finish('storm');
    }

    function flySeat(s: Seat) {
      const j = s.j;
      if (!s.flying) {
        // Someone rejoining gets their old place back from the other machine: leave it alone.
        if (stage !== 'launch') { s.flying = true; if (j.local && j.onDeck) s.trap = startTrap(j, 3); return; }
        if (j.local) { if (launch(j, s.n, frame * DT)) s.flying = true; }
        else if (j.pos.z < catapult(0).z - 120) s.flying = true;
        return;
      }
      if (!j.alive) {
        s.down += DT;
        if (j.local && s.down >= BACK && !over) rejoin(s);
        return;
      }
      if (s.trap && j.local) { j.gear = true; return holdTrap(j, s.trap, DT, s.aside, s.finch); }
      if (frame % 6 === 0) { s.trail.push({ pos: j.pos.clone(), quat: j.quat.clone() }); if (s.trail.length > 18) s.trail.shift(); }
      if (!j.local) return;
      if (wet()) {
        const at = alongRiver(j.pos), top = wave.level(at, front(), force, pool);
        // Out in the bay the flood spreads and drops.
        if (at.s > (stage === 'break' ? 5 : 700) && j.pos.y < top - 1) return lose(j);
      }
      if (stage === 'weather') {
        // Snow blinds radar missiles, so put something useful in hand.
        if (j.loadout.stations[j.station] !== 'heat' && !rearmed.has(j.id)) { rearmed.add(j.id); j.station = Math.max(0, j.loadout.stations.indexOf('heat')); }
      }
      if (stage === 'home') {
        const wire = wireAt(j);
        if (wire) {
          s.trap = startTrap(j, wire); s.trail.length = 0; s.aside = s.finch || (s === me ? mate : me).j.onDeck;
          g.bus.emit({ t: 'gate', by: j.id, n: wire, time: g.time });
          g.fx.shake(0.8);
          if (s === me) radio.cut(SAY.trapped);
        } else if (pastWires(j) && lined(forwardOf(j.quat, fwd)) > 0.5 && s.step === PATTERN.length) { s.bolters++; s.step = 0; if (s === me) radio.cut(SAY.missed); }
        s.step = patternStep(j.pos, forwardOf(j.quat, fwd), s.step);
      }
      j.gear = stage === 'home' && s.step === PATTERN.length && j.speed < 200;
    }

    function results(): ResultsParams {
      const cols = [me, mate], row = (label: string, f: (s: Seat) => string | number) => ({ label, values: cols.map((s) => String(f(s))) });
      const rows = [row('Hunters down', (s) => s.kills), row('Dishes and guns', (s) => s.sites), row('Holes in the wall', (s) => s.holes), row('Jets lost', (s) => s.lost), row('Wire caught', (s) => (s.wire ? `${s.wire} of 4` : 'None'))];
      const won = !!over?.won;
      const best = !won ? undefined : force === FORCE.gentle ? 'You let the lake down gently. Orrin still has its pier' : me.lost + mate.lost === 0 ? 'Two jets out, the same two jets home' : me.wire === 3 ? 'Third wire. The one they all aim for' : undefined;
      return { won, title: over!.why, sub: won ? `${fmtClock(STORM - over!.at)} to spare` : 'Orrin is still waiting', heads: [callOf(me), callOf(mate)], rows, best };
    }

    return {
      scenery,
      start(game) {
        g = game;
        crew.forEach((p, n) => {
          // Finch is steered from here, not by the shared bot, so he knows the plan.
          const finch = p.bot || p.id === 'finch';
          const j = g.addJet({ id: p.id, team: 'blue', loadout: fitOut(p.loadout), local: finch ? g.isHost : undefined });
          j.bot = finch;
          g.respawn(p.id, catapult(n), lookQuat(new Vector3(0, 0, -1)), 0);
          j.onDeck = true;
          const s: Seat = { j, n, flying: false, down: 0, finch, trap: null, aside: false, wire: 0, step: 0, trail: [], kills: 0, sites: 0, holes: 0, lost: 0, bolters: 0 };
          seats.push(s); byId.set(p.id, s);
          if (finch && g.isHost) wing = createWingman(g.settings.difficulty);
        });
        me = byId.get(setup.me)!; mate = seats.find((s) => s !== me)!;
        radio = new Radio(solo, () => g.sound.play('radio'));
        radio.say(...OPENING.launch);
        storm = createStorm(g.world.look); wave = createWave(g.world);
        scenery.add(storm.root, wave.root);
        targets();
        // Six guns between the sea and the wall, so each one stings and none of them ends the run.
        combatRules(g).flak = 0.45;
        off = g.bus.on(listen);
      },
      tick() {
        frame++;
        radio.tick(DT);
        for (const s of seats) flySeat(s);
        if (stage === 'weather' && frame % 30 === 0) hunters().forEach((j, i) => {
          if (!j.local || !j.alive) return;
          // They feel their way through the cloud first, then take one jet each, or the one that is left.
          const own = seats[i % 2].j, foe = g.time - since < SEARCH ? null : own.alive ? own : nearest(g, j, 'blue'), want = foe?.id ?? 'nobody';
          if (prey.get(j.id) === want) return;
          prey.set(j.id, want);
          giveOrder(j, foe ? { do: 'attack', target: foe.id } : { do: 'cruise' });
        });
        if (over) {
          if (g.time - over.at > (over.won ? 5 : 3.5)) g.finish('results', { ...results() });
        }
        const t = g.time - since;
        const f = mate.finch ? mate : null;
        if (wing && f?.flying && f.j.alive && !f.trap) wing.think(g, f.j, { stage, lead: me.j, water: water(f.j), attack: finchs ? g.targets.get(`wall-${finchs}`) ?? null : null }, DT);
        // Each end lets in enough to cover half the turbines. The middle lets in everything.
        pool = 0;
        for (const [p, at] of open) pool += (p === 'mid' ? 26 : 7) * smoothstep(0.5, p === 'mid' ? 4 : 9, g.time - at);
        // Finch waits to see what you do, then takes the other end.
        if (f && stage === 'dam' && !(finchs && !open.has(finchs))) {
          const mine = open.has('west') ? 'east' : open.has('east') ? 'west' : me.j.pos.x > DAM.x ? 'west' : 'east', first = Math.min(...open.values());
          finchs = !open.has(mine) && (t > 40 || g.time - first > 9) ? mine : null;
        }
        // The screen that says you are down can be closed by a pause. Then the count goes on the flight display.
        if (onFoot && !document.querySelector('[data-screen="downed"]')) onFoot = false;
        while (later.length && g.time >= later[0].at) { const b = later.shift()!; g.boom({ kind: 'blast', x: b.x, y: b.y, z: b.z, radius: b.r, dig: 0, power: 5, by: 'dam' }); }
        if (stage === 'river' && alongRiver(me.j.pos).s > RIVER_LENGTH - 2300) once('arch', () => radio.say(SAY.arch));
        if (stage === 'dam') { if (t > 22) once('round', () => radio.say(SAY.round)); if (finchs) once('finch', () => radio.say(SAY.finchBombs)); }
        if (stage === 'weather' && t > 2 && !hunters().some((j) => j.alive)) once('both', () => radio.cut(SAY.bothDown));
        if (g.time > STORM - 60) once('late', () => radio.say(SAY.late));
        while (bombs.length && wet() && breakAge() >= bombs[0].at) { const b = bombs.shift()!; if (g.isHost) g.boom({ kind: 'blast', x: b.x, y: b.y, z: b.z, radius: b.r, dig: 0, power: 5, by: 'dam' }); }
        if (g.isHost && !over) story();
      },
      frame(dt) {
        storm.draw(dt, stage, v.copy(me.j.vel));
        wave.draw(breakAge(), dt, g.fx, me.j.viewPos, force, pool);
      },
      stop() { off(); storm.dispose(); wave.dispose(); },
      hud,
    };

    function hud(): HudModel {
      const j = me.j, t = g.time - since, left = STORM - g.time, markers: HudMarker[] = [];
      const m: HudModel = { markers, topLeft: [TITLES[stage]] };
      const goal = (text: string) => m.topLeft!.push(text);
      const o = mate.j, far = o.pos.distanceTo(j.pos);
      m.parts = [
        { name: nameOf(mate).slice(0, 8), value: !o.alive ? `0:${String(Math.max(0, Math.ceil(BACK - mate.down))).padStart(2, '0')}` : mate.wire && o.onDeck ? 'HOME' : `${fmtKm(far)} KM`, colour: !o.alive ? RED : undefined },
        { name: 'STORM', value: fmtClock(left), colour: left < 60 ? RED : undefined },
      ];
      if (radio.now) { const said = `${radio.now.who}: ${radio.now.text}`; if (g.settings.hints) m.hint = said; else m.topLeft!.push(said); }
      if (over) { m.title = over.why.toUpperCase(); m.titleColour = over.won ? AMBER : RED; return m; }
      if (o.alive && me.flying && !o.onDeck) markers.push({ pos: o.viewPos, label: nameOf(mate), colour: MINT, size: Math.max(30, Math.min(150, 5200 / Math.max(20, far))), id: o.id });
      if (!j.alive && onFoot) { m.hideWeapons = true; m.hint = undefined; return m; }
      if (!j.alive) { m.title = 'JET LOST'; m.titleColour = RED; m.sub = `BACK IN ${Math.max(1, Math.ceil(BACK - me.down))}, BEHIND ${nameOf(mate)}`; m.hideWeapons = true; return m; }
      const mark = (pos: Vector3, label: string, colour = AMBER, size = 46) => markers.push({ pos, label, colour, size });
      const km = (p: Vector3) => `${fmtKm(p.distanceTo(j.pos))} KM`;
      if (stage === 'river' || stage === 'dam' || stage === 'break') for (const x of g.targets.values()) {
        const dish = x.kind === 'radar', d = x.pos.distanceTo(j.pos);
        if (x.hull > 0 && (dish || x.kind === 'truck') && d < (dish ? 2200 : 1500) && !(dish && stage === 'break')) markers.push({ pos: x.pos, label: dish ? 'DISH' : 'GUN', colour: dish ? AMBER : RED, size: 36, id: x.id });
      }
      switch (stage) {
        case 'launch':
          m.hideWeapons = true;
          if (!me.flying) { const c = Math.ceil(HOLD - frame * DT); m.title = c > 3 ? 'STAND BY' : c > 0 ? String(c) : 'GO'; m.titleColour = AMBER; m.sub = `NORTHWIND, CATAPULT ${me.n + 1}`; }
          break;
        case 'coast':
          goal('Follow the lamp to the river');
          mark(HARBOUR_LAMP, `TERN'S LAMP ${km(HARBOUR_LAMP)}`);
          break;
        case 'river': {
          const at = alongRiver(j.pos);
          goal('Break the rim dishes to blind the guns'); goal(`Dam ${fmtKm(Math.max(0, RIVER_LENGTH - at.s))} km`);
          mark(riverAt(Math.min(RIVER_LENGTH, at.s + 750)), '', AMBER, 30);
          break;
        }
        case 'dam': {
          const ends = open.size;
          goal(!ends ? 'Break the wall to drown the turbines' : open.has('west') && open.has('east') ? 'Get ready to run' : 'Now the other end, or the middle');
          if (ends < 2) goal('Both ends: slower ice. Middle: all of it');
          for (const p of SIDES) { const w = g.targets.get(`wall-${p}`); if (w) markers.push({ pos: w.pos, label: `${NAMES[p]} ${km(w.pos)}`, colour: AMBER, size: 60, id: w.id }); }
          if (ends) m.meter = { label: 'HALL FLOODING', value: Math.min(1, pool / DROWNED), colour: MINT };
          const w = j.loadout.stations[j.station];
          if (w !== 'laser' && w !== 'bunker') m.sub = 'SWAP TO YOUR BOMB';
          break;
        }
        case 'break': {
          const at = alongRiver(j.pos), edge = front(), gap = edge - at.s, top = wave.level(at, edge, force, pool);
          goal('Down the river to the sea');
          if (at.s > 40) mark(riverAt(Math.max(-60, at.s - 750)), '', AMBER, 30);
          if (t < 4) { m.title = 'TURN AND RUN'; m.titleColour = AMBER; }
          else if (gap > 0) m.meter = { label: `ICE ${Math.round(gap / 10) * 10} M BEHIND`, value: 1 - gap / 1500, colour: gap < 350 ? RED : AMBER };
          else m.meter = { label: 'ICE UNDER YOU', value: 1, colour: RED };
          if (j.pos.y < top + 18 || (gap > 0 && gap < 260 && j.pos.y - g.world.height(j.pos.x, j.pos.z) < 72)) m.alert = 'CLIMB';
          break;
        }
        case 'weather': {
          goal('Heat seekers and guns only');
          for (const k of hunters()) if (k.alive) { const d = k.pos.distanceTo(j.pos); mark(k.viewPos, d < 1500 ? 'HUNTER' : `${fmtKm(d)} KM`, RED, Math.max(30, Math.min(120, 6000 / Math.max(20, d)))); }
          if (j.threat) m.alert = 'MISSILE, FLARES';
          break;
        }
        case 'home': {
          m.hideWeapons = true;
          if (me.trap) { m.title = me.wire ? `WIRE ${me.wire}` : ''; m.titleColour = MINT; if (me.trap.t > 3 && !stopped(o)) m.sub = `WAITING FOR ${nameOf(mate)}`; break; }
          if (me.step < PATTERN.length) { goal('Follow the boat lamps round the ship'); mark(PATTERN[me.step], `TURN ${me.step + 1} ${km(PATTERN[me.step])}`); break; }
          goal('Slow down and catch a wire');
          mark(TOUCH, km(TOUCH), MINT, 60);
          const { on, side } = onStrip(j.pos), high = j.pos.y - glideY(on), d = Math.max(60, -on), ok = 8 + d * 0.022;
          m.title = high > ok ? 'HIGH' : high < -ok ? 'LOW' : Math.abs(side) > 6 + d * 0.03 ? (side > 0 ? 'COME LEFT' : 'COME RIGHT') : 'ON THE LINE';
          m.titleColour = m.title === 'ON THE LINE' ? MINT : m.title === 'LOW' ? RED : AMBER;
          if (j.speed > FAST) m.sub = 'TOO FAST, BRAKE';
          break;
        }
      }
      return m;
    }
  },
};
export default def;
