/** Turns game events into sound. The game never has to ask. */
import { Vector3 } from 'three';
import type { Broken, Boom, Game, GameEvent } from '@/contracts';
import { step, metaOf } from './ids';
import type { Mixer } from './mixer';
import type { Music } from './music/player';

const at = (p: number[]) => new Vector3().fromArray(p);
const heavy = (a: number[]) => a[0] * a[1] * a[2];
/** Reads a colour well enough to tell wood, brick, ice and grey steel apart. */
export function stuff(b: Broken['blocks'][number]): 'wood' | 'brick' | 'concrete' | 'metal' | 'ice' {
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
  private guns = new Map<string, { until: number; on: boolean; asked: number }>(); private streak = 0; private lastHit = 0; private lastBreak = 0; private lastTrigger = false;
  /** Time of the last thing that makes this a fight. */
  heat = -99;
  constructor(private m: Mixer, private music: Music) {}

  attach(g: Game | null) {
    if (g === this.g) return;
    this.off?.(); this.off = null; this.g = g; this.guns.clear(); this.streak = 0; this.heat = -99;
    if (g) this.off = g.bus.on((e) => this.hear(e, g));
  }
  /** One gun for each jet, held for as long as rounds keep coming. */
  frame(g: Game, still: boolean) {
    const { m } = this, now = m.now, trigger = g.me.alive && g.me.input.gun && !still;
    for (const [id, gun] of this.guns) {
      const j = g.jets.get(id), mine = id === g.me.id, on = !still && now < gun.until && (!j || j.alive);
      if (mine) { m.hold('gun.fire', on, { tau: on ? 0.006 : 0.012 }); if (on) m.duckBelow(['kill', 'warn', 'radio', 'guns', 'menu', 'engine'], 3, 0.15, 0.03); }
      else if (j) { const d = m.ear.distanceTo(j.viewPos); m.hold('gun.far', on, { key: id, gain: m.fade(d, 220), pan: m.side(j.viewPos), tone: 12000 / (1 + d / 250), pitch: 0.94, tau: 0.01 }); }
      if (on !== gun.on) {
        gun.on = on;
        if (mine) { m.play(on ? 'gun.start' : 'gun.stop'); if (!on) m.play('gun.cases', { after: 0.12 }); }
      }
    }
    // Trigger pulled and nothing came out.
    if (trigger && !this.lastTrigger) { const x = this.guns.get(g.me.id); this.guns.set(g.me.id, { until: x?.until ?? 0, on: x?.on ?? false, asked: now }); }
    const mine = this.guns.get(g.me.id);
    if (trigger && mine?.asked && now - mine.asked > 0.3) { if (mine.until < mine.asked) m.play('gun.empty'); mine.asked = 0; }
    this.lastTrigger = trigger;
  }

  kill(streak: number) {
    const { m } = this, k = Math.min(5, Math.max(1, streak)) - 1, p = m.play.bind(m);
    m.duckBelow(['kill'], 12, 0.62, 0.0035);
    p('kill.tick'); p('kill.crack', { after: 0.06 }); p('kill.boom', { after: 0.12 }); p('kill.break', { after: 0.4 });
    p('kill.chime', { after: 0.7, pitch: step(k) }); p('kill.roll', { after: 1.2 });
    this.music.lift(1.2, 8);
  }

  private hear(e: GameEvent, g: Game) {
    const { m } = this, me = g.me?.id ?? g.setup.me, now = m.now;
    switch (e.t) {
      case 'fire': {
        const mine = e.by === me;
        if (e.weapon === 'gun') {
          const gun = this.guns.get(e.by) ?? { until: 0, on: false, asked: 0 };
          gun.until = now + 0.14; this.guns.set(e.by, gun);
          if (mine || g.jets.has(e.by)) this.heat = Math.max(this.heat, now - 4);
          // Guns on the ground have no jet to hold a loop on.
          if (!g.jets.has(e.by) && now - this.lastHit > 0.12) { m.play('boom.small', { pos: at(e.pos), gain: 0.5, pitch: 1.5 }); }
          break;
        }
        const id = `fire.${e.weapon}`;
        if (metaOf(id)) m.play(id, mine ? {} : { pos: at(e.pos) });
        if (e.weapon === 'sam' || e.target) this.heat = now;
        break;
      }
      case 'hit': {
        if (e.target === me) { m.play('hit.me', { gain: Math.min(1.3, 0.55 + e.dmg / 50), pitch: e.dmg > 20 ? 0.85 : 1.1 }); m.duck('music', 4, 0.3); this.heat = now; break; }
        if (e.by !== me) break;
        this.heat = now;
        // Climbs the scale as the target weakens.
        const j = g.jets.get(e.target), t = g.targets.get(e.target), left = Math.max(0, Math.min(1, (j?.hull ?? t?.hull ?? 50) / (j ? 100 : 150)));
        if (now - this.lastHit > 0.035) { m.play('hit.tick', { pitch: step(Math.round((1 - left) * 7) - 2) }); this.lastHit = now; }
        break;
      }
      case 'down': {
        const pos = at(e.pos);
        if (e.target === me) { this.streak = 0; m.play('hit.me', { gain: 1.2, pitch: 0.7 }); m.play('boom.big', { gain: 1.1 }); m.play('kill.break', { after: 0.12, gain: 0.9 }); for (const b of ['engine', 'wind', 'music', 'others'] as const) m.duck(b, 9, 1.6, 0.05); }
        else if (e.by === me) { this.streak = Math.max(1, e.streak || this.streak + 1); this.kill(this.streak); this.heat = now; }
        else { m.play('boom.big', { pos }); m.play('kill.break', { pos, after: 0.3, gain: 0.7 }); }
        break;
      }
      case 'gone': {
        const p = at(e.pos), s = g.shots.get(e.id);
        // A miss that went close by is worth hearing.
        if (e.why !== 'hit' && e.why !== 'ground' && (s?.target === me || p.distanceTo(g.me.pos) < 120) && s?.by !== me) m.play('missile.pass', { gain: 1 / (1 + p.distanceTo(g.me.pos) / 150) });
        if (e.why === 'flare' || e.why === 'missed') m.play('boom.small', { pos: p, gain: 0.7 });
        break;
      }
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
      if (b.radius >= 5) { m.play(b.dig >= 1.8 ? 'boom.deep' : b.radius >= 20 ? 'boom.big' : b.radius >= 8 ? 'boom.mid' : 'boom.small', { pos, after }); }
      else if (now - this.lastBreak > 0.07) { m.play(k.water ? 'splash.small' : k.blocks.length || !k.ground ? 'gun.ricochet' : 'break.dirt', { pos, gain: 0.8, after }); this.lastBreak = now; }
      if (k.water && b.radius >= 5) m.play(b.radius >= 12 ? 'splash.big' : 'splash.small', { pos, after: after + 0.06 });
      else if (k.ground && b.radius >= 8) m.play('break.dirt', { pos, after: after + 0.18, pitch: 0.85 });
    }
    // A wood falling is a handful of trunks, not two hundred.
    const trees = [...k.trees].sort((x, y) => m.ear.distanceToSquared(new Vector3(x.x, x.y, x.z)) - m.ear.distanceToSquared(new Vector3(y.x, y.y, y.z)));
    trees.slice(0, b.kind === 'clip' ? 2 : 4).forEach((t, i) => m.play('break.tree', { pos: new Vector3(t.x, t.y, t.z), after: after + 0.08 + i * 0.13, pitch: Math.max(0.7, Math.min(1.3, 11 / Math.max(4, t.height))) ** 0.5, gain: i ? 0.75 : 1 }));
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
