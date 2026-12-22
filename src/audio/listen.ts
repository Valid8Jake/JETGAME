/** Turns game events into sound. The game never has to ask. */
import { Vector3 } from 'three';
import type { Broken, Boom, Game, GameEvent, JetState, Soldier } from '@/contracts';
import { step, metaOf } from './ids';
import type { Mixer } from './mixer';
import type { Music } from './music/player';

const at = (p: number[]) => new Vector3().fromArray(p);
const heavy = (a: number[]) => a[0] * a[1] * a[2];
/** Lit windows and lamps. */
const GLASS = new Set(['#ffe08a', '#fff0b8']);
/** A launch: seconds from the trigger until the motor lights (as baked into its own sound), how heavy it is, and how loud the layers are. */
const LAUNCH: Record<string, [delay: number, pitch: number, gain: number]> = {
  heat: [0.05, 1.12, 0.75], radar: [0.16, 0.96, 1], long: [0.3, 0.8, 1.15], swarm: [0, 1.25, 0.6], rocket: [0, 1.35, 0.55], tank: [0.1, 1, 0.9], antirad: [0.12, 1.02, 1], cruise: [0.4, 0.72, 0.9], sam: [0, 0.85, 1.1],
};
/** What a shot in the air sounds like as it goes by. */
const FLYING: Record<string, 'missile.motor' | 'cruise.motor' | 'bomb.fall'> = { cruise: 'cruise.motor', laser: 'bomb.fall', bunker: 'bomb.fall' };
/** This machine's player on foot, or null when flying or riding. */
export const walker = (g: Game): Soldier | null => { const s = g.soldiers.get(`${g.me?.id ?? g.setup.me}-foot`); return s && !s.riding ? s : null; };
/** Which of the three guns a jet carries. The heavy one is slow enough to hear each round. */
const gunOf = (j?: JetState) => (j?.loadout as { gun?: string } | undefined)?.gun ?? 'vulcan';
const u = new Vector3(), w = new Vector3();
/** Reads a colour well enough to tell wood, brick, ice and grey steel apart. */
export function stuff(b: Broken['blocks'][number]): 'wood' | 'brick' | 'concrete' | 'metal' | 'ice' | 'glass' {
  if (GLASS.has(b.color.toLowerCase()) && Math.min(...b.size) <= 0.35) return 'glass';
  const n = parseInt(b.color.replace('#', '').padEnd(6, '0').slice(0, 6), 16) || 0, r = n >> 16, g = (n >> 8) & 255, l = n & 255, max = Math.max(r, g, l), sat = max ? (max - Math.min(r, g, l)) / max : 0, vol = heavy(b.size), thin = Math.min(...b.size) < 0.6;
  if (/ice/.test(b.structure) || (l >= r && l > 190 && sat < 0.35 && sat > 0.06 && !/dam|bridge/.test(b.structure))) return 'ice';
  if (/boat|ship|carrier|radar|gun|mast|crane|pylon/.test(b.structure)) return vol > 60 || sat < 0.25 ? 'metal' : 'wood';
  if (/dam|bunker|hall|bridge|tower|wall|pier/.test(b.structure) && vol > 12) return 'concrete';
  if (sat < 0.2) return thin ? 'metal' : 'concrete';
  if (r > g && g > l && sat > 0.3) return vol < 6 || thin ? 'wood' : 'brick';
  return vol > 40 ? 'concrete' : 'brick';
}

export class Ears {
  private off: (() => void) | null = null; private g: Game | null = null;
  private rolled = -9; private fell = -99; private pushed = -9; private burst = 0; private station = -1; private siren = -99;
  private steps = new Map<string, { x: number; z: number; gone: number }>(); private shot = ''; private shotDist = 0;
  private guns = new Map<string, { until: number; on: boolean; asked: number }>(); private streak = 0; private lastHit = 0; private lastBreak = 0; private lastTrigger = false;
  /** Time of the last thing that makes this a fight. */
  heat = -99;
  constructor(private m: Mixer, private music: Music) {}

  attach(g: Game | null) {
    if (g === this.g) return;
    this.off?.(); this.off = null; this.g = g; this.guns.clear(); this.steps.clear(); this.streak = 0; this.heat = -99; this.rolled = this.pushed = -9; this.fell = this.siren = -99; this.station = -1;
    if (g) this.off = g.bus.on((e) => this.hear(e, g));
  }
  /** One gun for each jet, held for as long as rounds keep coming. */
  frame(g: Game, dt: number, still: boolean) {
    const { m } = this, now = m.now, onFoot = !!walker(g), carried = gunOf(g.me), slow = carried === 'heavy', heavy = g.me.loadout.jet === 'a10' && !slow, trigger = g.me.alive && g.me.input.gun && !still && !onFoot;
    this.inFlight(g, dt, still);
    this.others(g, still);
    if (g.me.alive && !onFoot) { if (this.station >= 0 && this.station !== g.me.station) m.play('weapon.swap'); this.station = g.me.station; }
    for (const [id, gun] of this.guns) {
      const j = g.jets.get(id), mine = id === g.me.id, on = !still && now < gun.until && (!j || j.alive);
      if (mine) { m.hold(heavy ? 'gun.heavy' : 'gun.fire', on && !slow, { tau: on ? 0.006 : 0.012, pitch: carried === 'twin' ? 1.22 : 1 }); m.hold('gun.low', on && !heavy && !slow, { tau: on ? 0.006 : 0.02, pitch: carried === 'twin' ? 1.22 : 1 }); if (on) this.burst += dt; if (on) m.duckBelow(['kill', 'warn', 'radio', 'guns', 'menu', 'engine'], 3, 0.15, 0.03); }
      else if (j) { const d = m.ear.distanceTo(j.viewPos); m.hold('gun.far', on && gunOf(j) !== 'heavy', { key: id, gain: m.fade(d, 220), pan: m.side(j.viewPos), tone: 12000 / (1 + d / 250), pitch: j.loadout.jet === 'a10' ? 0.68 : 0.94, tau: 0.01 }); }
      if (on !== gun.on) {
        gun.on = on;
        if (mine) { const pitch = heavy || slow ? 0.7 : 1; if (!slow) m.play(on ? 'gun.start' : 'gun.stop', { pitch }); if (!on) { m.play('gun.cases', { after: 0.12, pitch }); m.play('gun.tail', { pitch, gain: Math.min(1, 0.45 + this.burst * 0.6) }); this.burst = 0; } }
      }
    }
    // Trigger pulled and nothing came out.
    if (trigger && !this.lastTrigger) { const x = this.guns.get(g.me.id); this.guns.set(g.me.id, { until: x?.until ?? 0, on: x?.on ?? false, asked: now }); }
    const mine = this.guns.get(g.me.id);
    if (trigger && mine?.asked && now - mine.asked > 0.3) { if (mine.until < mine.asked) m.play('gun.empty'); mine.asked = 0; }
    this.lastTrigger = trigger;
  }

  /** The shot nearest the listener: its motor, its turbojet or its whistle, bending as it goes by. */
  private inFlight(g: Game, dt: number, still: boolean) {
    const { m } = this;
    let best = null as null | { id: string; weapon: string; pos: Vector3; vel: Vector3 }, d = 900;
    for (const s of g.shots.values()) { const far = s.pos.distanceTo(m.ear); if (far < d) { d = far; best = s; } }
    const kind = best ? FLYING[best.weapon] ?? 'missile.motor' : null, closing = best && best.id === this.shot && dt > 0 ? Math.max(-500, Math.min(500, (this.shotDist - d) / dt)) : 0;
    this.shot = best?.id ?? ''; this.shotDist = d;
    for (const id of ['missile.motor', 'cruise.motor', 'bomb.fall'] as const) m.hold(id, !still && id === kind, best && id === kind ? { gain: m.fade(d, id === 'bomb.fall' ? 45 : 70), pan: m.side(best.pos), tone: 15000 / (1 + d / 200), pitch: (1 + closing / 900) * (id === 'bomb.fall' ? Math.max(0.7, 1.25 - Math.abs(best.vel.y) / 500) : 1), tau: 0.06 } : { tau: 0.05 });
  }
  /** Boots near you that are not yours. Hearing a guard before you see one is half the game. */
  private others(g: Game, still: boolean) {
    const mine = walker(g);
    if (!mine || still) return;
    for (const s of g.soldiers.values()) {
      if (s === mine) continue;
      const t = this.steps.get(s.id) ?? { x: s.pos.x, z: s.pos.z, gone: 0 }, by = Math.hypot(s.pos.x - t.x, s.pos.z - t.z);
      t.x = s.pos.x; t.z = s.pos.z; this.steps.set(s.id, t);
      if (!s.alive || s.riding || by > 2 || s.pos.distanceToSquared(this.m.ear) > 26 ** 2) { t.gone = 0; continue; }
      if ((t.gone += by) > 1.05) { t.gone = 0; this.step(g, s, s.crouch ? 0.5 : 1.4, s.pos); }
    }
  }
  /** A boot coming down, on whatever is under it. */
  step(g: Game, s: Soldier, gain = 1, pos?: Vector3) {
    const bare = !s.inside && s.pos.y - g.world.height(s.pos.x, s.pos.z) < 0.25;
    this.m.play(!bare ? 'foot.step' : g.world.map === 'snow' ? 'foot.step.snow' : 'foot.step.sand', { gain, pos });
  }
  /** One explosion, all its layers: air drawn in, the bang, what comes down after, and the roll of it across the country. */
  private bang(id: 'boom.mid' | 'boom.big' | 'boom.deep', pos: Vector3 | undefined, after: number, gain = 1, bits = true) {
    const { m } = this, now = m.now + after, large = id !== 'boom.mid';
    // Sound arrives after the flash, and that gap has room for the build-up. Up close there is none.
    if (large && after > 0.2) m.play('boom.suck', { pos, after: after - 0.2, gain });
    m.play(id, { pos, after, gain });
    m.play(!large ? 'real.near' : m.ear.distanceTo(pos ?? m.ear) > 900 ? 'real.far' : 'real.blast', { pos, after, gain });
    if (bits) m.play('boom.debris', { pos, after: after + (large ? 0.35 : 0.2), gain: gain * (large ? 1 : 0.7), pitch: large ? 0.92 : 1.05 });
    if (Math.abs(now - this.rolled) > 0.3) { this.rolled = now; m.play('boom.tail', { pos, after: after + 0.12, gain: gain * (large ? 1 : 0.6), pitch: id === 'boom.deep' ? 0.8 : large ? 0.95 : 1.15 }); }
  }
  /** The push and the roll that go with a launch. */
  private launch(weapon: string, pos?: Vector3) {
    const l = LAUNCH[weapon], { m } = this;
    // Rockets leave fourteen a second: one push for every few.
    if (!l || m.now - this.pushed < (weapon === 'rocket' ? 0.2 : 0.05)) return;
    this.pushed = m.now;
    m.play('launch.hit', { pos, after: l[0], pitch: l[1], gain: l[2] });
    m.play('launch.tail', { pos, after: l[0] + 0.08, pitch: l[1], gain: l[2] });
    if (weapon !== 'rocket' && weapon !== 'swarm') m.play('real.rocket', { pos, after: l[0], pitch: l[1], gain: l[2] });
    if (!pos) m.duck('engine', 3, l[0] + 0.5, 0.03);
  }
  /** Kessa Dam lets go: it cracks, it groans, it comes down, and then the lake does. */
  private dam(pos: Vector3, after: number) {
    const { m } = this;
    this.fell = m.now;
    m.play('dam.crack', { pos, after }); m.play('dam.groan', { pos, after: after + 0.25 }); m.play('boom.deep', { pos, after: after + 0.9, gain: 0.9 });
    m.play('dam.slabs', { pos, after: after + 1 }); m.play('boom.tail', { pos, after: after + 1.6, pitch: 0.75 }); m.play('real.crack', { pos, after }); m.play('real.thunder', { pos, after: after + 1.1, pitch: 0.8 }); m.play('dam.flood', { pos, after: after + 1.9 });
    m.duck('music', 7, after + 4.5, 0.1); m.duck('engine', 3.5, after + 4.5, 0.1); m.duck('wind', 3.5, after + 4.5, 0.1);
  }

  kill(streak: number) {
    const { m } = this, k = Math.min(5, Math.max(1, streak)) - 1, p = m.play.bind(m);
    m.duckBelow(['kill'], 12, 0.62, 0.0035);
    p('kill.tick'); p('kill.suck'); p('kill.crack', { after: 0.06 }); p('kill.boom', { after: 0.12 }); p('real.kill', { after: 0.12 }); p('kill.sub', { after: 0.13 }); p('kill.break', { after: 0.4 }); p('kill.debris', { after: 0.62 });
    p('kill.chime', { after: 0.7, pitch: step(k) }); p('kill.roll', { after: 1.2 });
    this.music.lift(1.2, 8);
  }

  private hear(e: GameEvent, g: Game) {
    const { m } = this, me = g.me?.id ?? g.setup.me, now = m.now;
    switch (e.t) {
      case 'fire': {
        const mine = e.by === me;
        // src/foot plays these two where the thing leaves the hand.
        if (e.weapon === 'grenade' || e.weapon === 'charge') break;
        if (e.weapon === 'rifle' || e.weapon === 'pistol') {
          const own = e.by === `${me}-foot`, pos = at(e.pos);
          m.play(`fire.${e.weapon}`, own ? {} : { pos }); m.play('real.rifle', { pos: own ? undefined : pos, pitch: e.weapon === 'pistol' ? 1.3 : 1.08, gain: e.weapon === 'pistol' ? 0.7 : 1 });
          this.heat = Math.max(this.heat, own ? now - 4 : now);
          // Passing within a couple of metres of your head.
          if (!own && walker(g)) { u.fromArray(e.dir).normalize(); const along = w.copy(m.ear).sub(pos).dot(u); if (along > 3 && w.addScaledVector(u, -along).length() < 2.2) m.play('foot.snap', { after: Math.min(0.2, along / 800) }); }
          break;
        }
        if (e.weapon === 'gun') {
          const gun = this.guns.get(e.by) ?? { until: 0, on: false, asked: 0 };
          const slow = gunOf(g.jets.get(e.by)) === 'heavy';
          gun.until = now + (slow ? 0.25 : 0.14); this.guns.set(e.by, gun);
          if (slow) m.play('gun.cannon', mine ? {} : { pos: at(e.pos) });
          if (mine || g.jets.has(e.by)) this.heat = Math.max(this.heat, now - 4);
          // Guns on the ground have no jet to hold a loop on.
          if (!g.jets.has(e.by) && now - this.lastHit > 0.12) { m.play('boom.small', { pos: at(e.pos), gain: 0.5, pitch: 1.5 }); }
          break;
        }
        const id = `fire.${e.weapon}`;
        if (metaOf(id)) m.play(id, mine ? {} : { pos: at(e.pos) });
        this.launch(e.weapon, mine ? undefined : at(e.pos));
        if (e.weapon === 'sam' || e.target) this.heat = now;
        break;
      }
      case 'hit': {
        if (e.target === me) { m.play('hit.me', { gain: Math.min(1.3, 0.55 + e.dmg / 50), pitch: e.dmg > 20 ? 0.85 : 1.1 }); m.duck('music', 4, 0.3); this.heat = now; break; }
        if (e.by !== me && e.by !== `${me}-foot`) break;
        this.heat = now;
        // Climbs the scale as the target weakens.
        const j = g.jets.get(e.target), t = g.targets.get(e.target), s = g.soldiers.get(e.target), left = Math.max(0, Math.min(1, (j?.hull ?? t?.hull ?? s?.health ?? 50) / (j || s ? 100 : 150)));
        if (now - this.lastHit > 0.035) { m.play('hit.tick', { pitch: step(Math.round((1 - left) * 7) - 2) }); this.lastHit = now; }
        break;
      }
      case 'down': {
        const pos = at(e.pos);
        if (e.target === me) { this.streak = 0; m.play('hit.me', { gain: 1.2, pitch: 0.7 }); this.bang('boom.big', undefined, 0, 1.1, false); m.play('kill.sub'); m.play('kill.break', { after: 0.12, gain: 0.9 }); m.play('kill.debris', { after: 0.4 }); for (const b of ['engine', 'wind', 'music', 'others'] as const) m.duck(b, 9, 1.6, 0.05); }
        else if (e.by === me) { this.streak = Math.max(1, e.streak || this.streak + 1); this.kill(this.streak); this.heat = now; }
        else { this.bang('boom.big', pos, Math.min(0.5, m.ear.distanceTo(pos) / 1400)); m.play('kill.break', { pos, after: 0.45, gain: 0.7 }); }
        break;
      }
      case 'gone': {
        const p = at(e.pos), s = g.shots.get(e.id);
        // A miss that went close by is worth hearing.
        if (e.why !== 'hit' && e.why !== 'ground' && (s?.target === me || p.distanceTo(g.me.pos) < 120) && s?.by !== me) m.play('missile.pass', { gain: 1 / (1 + p.distanceTo(g.me.pos) / 150) });
        if (e.why === 'flare' || e.why === 'missed') m.play('boom.small', { pos: p, gain: 0.7 });
        break;
      }
      case 'fell': if (e.by === `${me}-foot`) { m.play('kill.tick', { gain: 0.8 }); if (e.head) m.play('kill.chime', { gain: 0.55, pitch: step(2) }); } break;
      case 'raid':
        // A siren that is already going is not started again.
        if (e.do === 'alarm') { this.heat = now; if (now - this.siren > 20) { this.siren = now; m.play('raid.alarm'); m.play('raid.alarm', { after: 8, gain: 0.7 }); } }
        else if (e.do === 'file') m.play('raid.file', { pos: e.pos && e.by !== `${me}-foot` ? at(e.pos) : undefined });
        else if (e.do === 'in' || e.do === 'out') m.play('raid.board', { pos: e.pos && !e.by.startsWith(me) && !e.id.startsWith(me) ? at(e.pos) : undefined });
        else if (e.do === 'jets') { m.play('radio.line'); this.heat = now; }
        break;
      case 'flare': m.play('flare', e.by === me ? {} : { pos: g.jets.get(e.by)?.pos }); break;
      case 'lase': if (e.by === me) m.hold('lase', e.on); break;
      case 'cobra': m.play('jet.cobra', e.by === me ? {} : { pos: g.jets.get(e.by)?.pos }); break;
      case 'spawn': if (e.id === me && g.time > 0.5) m.play('jet.spawn'); break;
      case 'stage': this.music.stage(e.name); this.heat = -99; break;
      case 'broken': this.broke(e.boom, e.broken); break;
      case 'end': this.music.set('none', true); m.play(e.result, { after: 0.35 }); this.music.hush(5.2); break;
    }
  }
  private broke(b: Boom, k: Broken) {
    const { m } = this, pos = new Vector3(b.x, b.y, b.z), d = m.ear.distanceTo(pos), after = Math.min(0.5, d / 1400), now = m.now;
    if (b.kind === 'blast') {
      // Grenades and charges bring their own bang; only what they break is heard here.
      if (b.by.endsWith('-foot') && b.radius < 5) { /* foot.bang */ }
      // Lightning: the storm plays the crack, this is the roll of it.
      else if (b.by === 'sky') { m.play('real.crack', { pos, after }); m.play('real.thunder', { pos, after: after + 0.5 }); }
      else if (b.radius >= 8 || b.dig >= 1.8) this.bang(b.dig >= 1.8 ? 'boom.deep' : b.radius >= 20 ? 'boom.big' : 'boom.mid', pos, after, 1, !k.water);
      else if (b.radius >= 5) m.play('boom.small', { pos, after });
      else if (now - this.lastBreak > 0.07) { m.play(k.water ? 'splash.small' : k.blocks.length || !k.ground ? 'gun.ricochet' : 'break.dirt', { pos, gain: 0.8, after }); this.lastBreak = now; }
      if (k.water && b.radius >= 5) m.play(b.radius >= 12 ? 'splash.big' : 'splash.small', { pos, after: after + 0.06 });
      else if (k.ground && b.radius >= 8) m.play('break.dirt', { pos, after: after + 0.18, pitch: 0.85 });
    }
    // A wood falling is a handful of trunks, not two hundred.
    const trees = [...k.trees].sort((x, y) => m.ear.distanceToSquared(new Vector3(x.x, x.y, x.z)) - m.ear.distanceToSquared(new Vector3(y.x, y.y, y.z)));
    trees.slice(0, b.kind === 'clip' ? 2 : 4).forEach((t, i) => m.play('break.tree', { pos: new Vector3(t.x, t.y, t.z), after: after + 0.08 + i * 0.13, pitch: Math.max(0.7, Math.min(1.3, 11 / Math.max(4, t.height))) ** 0.5, gain: i ? 0.75 : 1 }));
    // Great pieces of the dam moving is its own moment, once.
    if (now - this.fell > 14 && k.blocks.reduce((n, x) => n + (x.structure === 'dam' ? heavy(x.size) : 0), 0) > 4000) { this.dam(pos, after); return; }
    // What was hit goes at once; what lost its footing follows.
    const piles = new Map<string, { n: number; vol: number; pos: Vector3; fell: boolean; kind: ReturnType<typeof stuff> }>();
    for (const x of k.blocks) { const kind = stuff(x), key = `${kind}${x.fell}`, p = piles.get(key) ?? { n: 0, vol: 0, pos: new Vector3(), fell: x.fell, kind }; p.n++; p.vol += heavy(x.size); p.pos.add(x.pos); piles.set(key, p); }
    [...piles.values()].sort((x, y) => y.vol - x.vol).slice(0, 4).forEach((p) => {
      p.pos.divideScalar(p.n);
      const big = Math.min(1, Math.log10(1 + p.vol) / 4);
      m.play(`break.${p.kind}`, { pos: p.pos, after: after + (p.fell ? 0.32 : 0.05), gain: 0.55 + 0.75 * big, pitch: 1.25 - 0.45 * big });
      // A great collapse lands more than once.
      if (p.fell && p.vol > 2500) { m.play(`break.${p.kind}`, { pos: p.pos, after: after + 1.1, gain: 0.6, pitch: 0.72 }); m.play('boom.deep', { pos: p.pos, after: after + 1.4, gain: 0.45, pitch: 0.9 }); }
    });
  }
}
