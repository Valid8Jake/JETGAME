/** Time trials: start lights, the race against the clock and the ghost, instant restart, medals. */
import { Vector3 } from 'three';
import type { Game, HudModel, JetState, MapLook, MatchSetup, Mode, ModeDef, ResultsParams } from '@/contracts';
import { lookQuat, upOf } from '@/core/math';
import { fmtTime, toFt } from '@/core/units';
import { SPECS } from '@/flight';
import { courseOf, type Course } from './course';
import { Recorder } from './ghost';
import { levelOf, LEVELS, medalFor, type Medal } from './levels';
import { bestOf, ghostOf, isOpen, record, theApp } from './records';
import { CEILING, Run, type RunEvent } from './run';
import { GhostJet, Scenery } from './scenery';

const CREAM = '#fff3d0', MINT = '#8df5bd', RED = '#ff7a4d', PURPLE = '#c77dff', YELLOW = '#ffb23e';
export const MEDAL_COLOUR: Record<Medal, string> = { bronze: '#c98a5a', silver: '#cfd6e6', gold: '#ffcf4a', purple: PURPLE };
export const MEDAL_NAME: Record<Medal, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', purple: 'Purple' };
const ORDER: Medal[] = ['bronze', 'silver', 'gold', 'purple'], PACE = { bronze: 1.45, silver: 1.2, gold: 1.08, purple: 1.02 };
interface SavedRun { time: number; gates: number[]; ghost: number[] }
const saved = import.meta.glob('./runs/*.json') as Record<string, () => Promise<{ default: SavedRun[] }>>;

/** What Pole Position brings from one map to the next. */
interface Carry { level: number; leg: number; t: number; times: number[]; ghosts: number[][]; boost: number }
let carry: Carry | null = null;
export const forgetCarry = () => { carry = null; };

const FIRST_LIGHTS = 3.2, QUICK_LIGHTS = 1.3, HOLD = 0.25, FAILED: Record<Extract<RunEvent, { t: 'failed' }>['why'], string> = { missed: 'MISSED GATE', touched: 'TOUCHED', crashed: 'CRASHED', avalanche: 'BURIED', upright: 'WRONG WAY UP' };
/** Five-note scale, up and up, so a clean run plays a tune. */
const NOTES = [0, 3, 5, 7, 10], pitchOf = (n: number) => 2 ** ((NOTES[n % 5] + 12 * (Math.floor(n / 5) % 3)) / 12) * 0.5;

const NIGHT = {
  sky: ['#3b2f63', '#252252', '#17173f', '#0d0e2c'], cloudLight: '#4a4378', cloudDark: '#1f1c45', sun: '#7f8fd8', sunSize: 0.045, sunPower: 0.42, shade: '#1f1b46', fog: '#231f4c', fogNear: 500, fogFar: 5200,
} satisfies Partial<MapLook>;
const legOf = (s: MatchSetup) => Math.max(0, levelOf(s.trial).legs.findIndex((l) => l.map === s.map));
const def: ModeDef = {
  id: 'trial',
  level: (s) => courseOf(levelOf(s.trial), legOf(s)).spec,
  create: (setup) => new Trial(setup),
};
export default def;

class Trial implements Mode {
  readonly scenery;
  private level; private leg; private c: Course;
  private g!: Game; private view: Scenery; private run!: Run; private tape = new Recorder();
  private phase: 'lights' | 'race' | 'over' = 'lights';
  private left = FIRST_LIGHTS; private wait = FIRST_LIGHTS; private beeps = 0; private wasBoost = true;
  /** Seconds the restart button has been down. Far below 0 until it is let go again. */
  private held = 0; private over = 0; private dead = 0;
  private note = { text: '', left: 0 };
  private ghost: GhostJet | null = null; private pace: GhostJet | null = null; private paceMedal: Medal = 'bronze';
  private paceGates: number[] = []; private bestGates: number[] = [];
  private from: Carry | null; private delta: number | null = null; private clean = 0; private tries = 0;
  private result: ResultsParams | null = null; private medal: Medal | null = null;
  private stopped = false;

  constructor(private setup: MatchSetup) {
    this.level = levelOf(setup.trial); this.leg = legOf(setup); this.c = courseOf(this.level, this.leg);
    this.view = new Scenery(this.c); this.scenery = this.view.root;
    this.from = this.leg > 0 && carry?.level === this.level.n && carry.leg === this.leg ? carry : null;
  }

  start(g: Game) {
    this.g = g;
    for (const p of this.setup.players) if (p.id === this.setup.me) g.addJet({ id: p.id, team: p.team, loadout: p.loadout, local: true });
    const { rules } = this.level;
    g.rules.groundAssist = false;
    g.rules.brake = !rules.includes('noBrake'); g.rules.boostRefill = !rules.includes('gateBoost'); g.rules.holdInverted = rules.includes('inverted');
    // Moonlight. The renderer reads the map's look just after this.
    if (rules.includes('night')) Object.assign(g.world.look, NIGHT);
    this.ready(this.from ? 1.6 : FIRST_LIGHTS);
    // Started half way through Pole Position, for example from "Fly again": go back to the first map.
    if (this.leg > 0 && !this.from) { g.finish('trial-go', { n: this.level.n }); return; }
    const book = theApp()?.profile, best = book ? bestOf(book, this.level) : null, mine = book && ghostOf(book, this.level, this.leg);
    const jet = this.setup.players.find((p) => p.id === this.setup.me)!.loadout.jet;
    if (mine) { this.ghost = new GhostJet(mine, book!.trials[this.level.id].jet, '#cfc6e8'); this.scenery.add(this.ghost.root); this.bestGates = book!.trials[this.level.id].splits; }
    const medal = best === null ? null : medalFor(this.level, best);
    this.paceMedal = ORDER[Math.min(3, medal ? ORDER.indexOf(medal) + 1 : 0)];
    // The saved test run, slowed to the pace of the next medal.
    void saved[`./runs/${this.level.id}.json`]?.().then(({ default: legs }) => {
      if (this.stopped) return;
      const slow = this.level.n >= 19 && this.paceMedal === 'purple' ? 1 : PACE[this.paceMedal], before = legs.slice(0, this.leg).reduce((s, l) => s + l.time, 0);
      this.paceGates = legs[this.leg].gates.map((t) => (before + t) * slow);
      this.pace = new GhostJet(legs[this.leg].ghost, jet, MEDAL_COLOUR[this.paceMedal], 1 / slow);
      this.scenery.add(this.pace.root);
    }).catch(() => {});
  }

  /** Back to the start line with the lights off. Nothing is loaded, so it is immediate. */
  private ready(lights: number) {
    const g = this.g, me = g.me;
    if (g.booms.length) g.resetWorld();
    this.run = new Run(this.c, g.world, this.from?.t ?? 0); this.tape = new Recorder();
    this.phase = 'lights'; this.left = this.wait = lights; this.beeps = 0; this.wasBoost = true; this.over = 0; this.dead = 0; this.delta = null; this.clean = 0; this.note.left = 0;
    this.g.rules.wind.set(0, 0, 0);
    this.rails(me);
    g.respawn(me.id, me.pos.clone(), me.quat.clone(), this.speed);
    me.ammo = [0, 0, 0, 0];
  }
  private get speed() { return SPECS[this.g.me.loadout.jet].cruise; }
  /** Before the start the jet rolls in by itself, and crosses the line as the lights go out. */
  private rails(me: JetState) {
    const s = this.c.start - this.speed * this.left, d = this.c.line.dir(s, a);
    this.c.line.at(s, me.pos);
    me.quat.copy(lookQuat(d)); me.vel.copy(d).multiplyScalar(this.speed); me.speed = this.speed;
    me.boost = this.from?.boost ?? 100; me.hull = 100; me.alive = true; me.g = 1;
  }
  private restart() {
    this.tries++;
    this.g.sound.play('trial.restart');
    if (this.from) { this.g.finish('trial-go', { n: this.level.n }); return; }
    this.ready(QUICK_LIGHTS);
  }
  private say(text: string, seconds = 1.4) { this.note.text = text; this.note.left = seconds; }

  tick(dt: number) {
    const g = this.g, me = g.me;
    this.note.left -= dt;
    // Hold one button to go again, at any moment.
    this.held = me.input.use ? this.held + dt : 0;
    if (this.held > HOLD && this.phase !== 'lights') { this.held = -1e9; this.restart(); return; }
    if (this.phase === 'lights') {
      this.left -= dt;
      const lit = Math.min(5, Math.floor(((this.wait - this.left) / this.wait) * 6));
      if (lit > this.beeps) { this.beeps = lit; g.sound.play('trial.beep'); }
      if (me.input.boost && !this.wasBoost && this.left > 0.05 && !this.from) {
        g.sound.play('trial.false'); this.say('FALSE START', 1.6);
        this.left = this.wait = FIRST_LIGHTS; this.beeps = 0;
      }
      this.wasBoost = me.input.boost;
      if (this.left <= 0) {
        this.left = 0; this.rails(me); this.phase = 'race';
        this.run.sync(me); this.tape.add(0, me);
        g.sound.play('trial.go'); g.fx.flash(0.12);
      } else this.rails(me);
      return;
    }
    if (this.phase === 'over') {
      this.over += dt;
      if (this.result && this.over > 2) { const r = this.result; this.result = null; g.finish('results', r as unknown as Record<string, unknown>); }
      else if (!this.run.ok && (this.over > 1.3 || (this.over > 0.35 && (me.input.fire || me.input.boost)))) this.restart();
      return;
    }
    for (const e of this.run.tick(me, dt)) this.hear(e);
    this.run.wind(g.rules.wind);
    if (!this.run.done) this.tape.add(this.run.t - this.run.t0, me);
    me.threat = this.run.sams.length > 0;
    if (this.run.rules.includes('chase')) { const gap = this.run.s - this.run.front; g.sound.loop('trial.avalanche', gap < 900, { gain: Math.max(0, 1 - gap / 900) }); if (gap < 160) g.fx.shake(dt * 1.6); }
    // On the kinder levels a crash costs time, not the run.
    if (!me.alive && this.phase === 'race' && (this.dead += dt) > 1.1) {
      this.dead = 0;
      if (this.run.next === 0) { this.restart(); return; }
      const last = this.c.gates[this.run.next - 1];
      g.respawn(me.id, last.pos.clone(), lookQuat(last.dir), this.speed);
      me.boost = 40; me.ammo = [0, 0, 0, 0];
      this.run.sync(me);
    }
  }

  private hear(e: RunEvent) {
    const g = this.g, all = this.level.gates / this.level.legs.length * this.leg;
    if (e.t === 'gate') {
      const gate = this.c.gates[e.n], n = e.n + all, rival = this.bestGates[n] ?? this.paceGates[e.n];
      this.view.pop(e.alt ? gate.alt! : gate, true);
      g.sound.play('trial.gate', { pitch: pitchOf(e.n) });
      if (e.clean) this.clean++;
      if (rival !== undefined) { this.delta = e.time - rival; g.sound.play(this.delta < 0 ? 'trial.ahead' : 'trial.behind', { gain: 0.5 }); }
      g.bus.emit({ t: 'gate', by: g.me.id, n: n + 1, time: e.time });
    } else if (e.t === 'missed') {
      this.view.pop(this.c.gates[e.n], false);
      g.sound.play('trial.miss');
      if (!this.level.strict) this.say(`${e.why === 'upright' ? 'NOT UPSIDE DOWN' : 'MISSED'} +3.00`);
    } else if (e.t === 'failed') {
      this.phase = 'over'; this.over = 0;
      this.say(e.why === 'missed' ? `MISSED GATE ${this.run.next + 1 + all}` : FAILED[e.why], 9);
      g.sound.play('trial.fail');
    } else if (e.t === 'launch') { g.sound.play('trial.alarm'); this.say('MISSILE! GET LOW'); }
    else if (e.t === 'sam') { if (e.hit) { g.fx.explosion(g.me.pos, 8); g.fx.shake(1); this.say('HIT'); } }
    else if (e.t === 'gust') { g.sound.play('trial.gust'); this.say(e.side > 0 ? 'GUST FROM THE LEFT' : 'GUST FROM THE RIGHT'); }
    else if (e.t === 'finish') this.finished(e.time);
  }

  private finished(time: number) {
    const g = this.g, l = this.level, times = [...(this.from?.times ?? []), ...this.run.times], ghosts = [...(this.from?.ghosts ?? []), this.tape.data];
    if (this.leg + 1 < l.legs.length) {
      carry = { level: l.n, leg: this.leg + 1, t: time, times, ghosts, boost: g.me.boost };
      this.phase = 'over'; g.fx.flash(0.5); g.sound.play('trial.finish');
      g.finish('trial-go', { n: l.n, leg: this.leg + 1 });
      return;
    }
    carry = null;
    this.phase = 'over'; this.over = 0;
    const app = theApp(), jet = g.me.loadout.jet, old = this.bestGates.length ? this.bestGates : null;
    this.medal = medalFor(l, time);
    const kept = app ? record(app.profile, l, { time, jet, splits: times.map((t) => Math.round(t * 100) / 100), ghosts }) : { best: true, before: null };
    app?.save();
    g.sound.play('trial.finish');
    if (this.medal) g.sound.play(`medal.${this.medal}`);
    const third = (k: number, t: number[]) => { const n = t.length / 3, at = (i: number) => (i ? t[Math.round(n * i) - 1] : 0); return at(k + 1) - at(k); };
    const up = LEVELS[l.n], open = up && (!app || isOpen(app.profile, up)), next = this.medal === 'purple' ? null : ORDER[this.medal ? ORDER.indexOf(this.medal) + 1 : 0];
    const col = (now: string, was: string) => (old ? [now, was] : [now]);
    this.result = {
      won: !!this.medal, title: this.medal ? MEDAL_NAME[this.medal] : 'Finished', sub: fmtTime(time),
      heads: old ? ['This run', 'Your best'] : ['This run'],
      rows: [
        { label: 'Time', values: col(fmtTime(time), kept.before === null ? '--' : fmtTime(kept.before)) },
        ...[0, 1, 2].map((k) => ({ label: l.legs.length > 1 ? ['Islands', 'Canyon', 'Snow'][k] : `Part ${k + 1}`, values: col(third(k, times).toFixed(2), old ? third(k, old).toFixed(2) : '--') })),
        ...(l.strict ? [] : [{ label: 'Missed gates', values: col(String(this.run.misses), '') }]),
        { label: 'Through the middle', values: col(`${this.clean} of ${this.c.gates.length}`, '') },
        ...(next ? [{ label: `${MEDAL_NAME[next]} needs`, values: col(fmtTime(l.medals[next]), '') }] : []),
      ],
      best: kept.before === null ? `First time on ${l.name}` : kept.best ? `New best, ${(kept.before - time).toFixed(2)} faster` : `${(time - kept.before).toFixed(2)} off your best`,
      next: open ? { label: 'Next level', screen: 'trial-go', params: { n: l.n + 1 } } : { label: 'All levels', screen: 'trials', params: { n: l.n } },
    };
  }

  frame(dt: number) {
    const g = this.g, me = g.me;
    this.view.update(dt, g, this.run);
    this.view.lights(this.phase === 'lights' ? this.beeps : null, me.viewPos, this.c.line.dir(this.c.start - this.speed * this.left, b));
    const t = this.phase === 'lights' ? 0 : this.run.t - this.run.t0;
    // In the dark the gates light the rock round them.
    if (this.run.rules.includes('night')) theApp()?.renderer.setLamps([...this.run.gates.slice(this.run.next, this.run.next + 4).map((x, i) => ({ pos: x.pos, colour: i ? '#46dccb' : '#ffb23e', range: 230, power: 1.5 })), { pos: me.viewPos, colour: '#ff9226', range: 90, power: me.input.boost ? 0.9 : 0.4 }]);
    this.ghost?.update(t, me.viewPos); this.pace?.update(t, me.viewPos);
  }

  hud(): HudModel {
    const g = this.g, me = g.me, l = this.level, run = this.run, n = l.gates, perLeg = n / l.legs.length, passed = run.next + perLeg * this.leg;
    const m: HudModel = { markers: [], hideWeapons: true, title: fmtTime(run.time), topLeft: [`GATE ${Math.min(passed + 1, n)} / ${n}`, `${l.name.toUpperCase()}, LEVEL ${l.n}`] };
    const gate = run.gates[run.next];
    if (this.phase === 'lights') { m.sub = this.tries ? '' : l.twist.toUpperCase(); m.hint = this.hint(true); }
    else if (this.delta !== null && this.phase === 'race') {
      m.sub = `${this.delta < 0 ? '-' : '+'}${Math.abs(this.delta).toFixed(2)} ON ${this.bestGates.length ? 'GHOST' : `${this.paceMedal.toUpperCase()} PACE`}`;
      m.subColour = this.delta < 0 ? MINT : RED;
    }
    if (this.phase === 'race') m.hint = run.t - run.t0 < 6 ? this.hint(false) : undefined;
    if (this.phase === 'over' && run.ok && this.medal) { m.sub = `${this.medal.toUpperCase()} MEDAL`; m.titleColour = m.subColour = MEDAL_COLOUR[this.medal]; }
    // Three parts: purple beats the medal run, green your own best, yellow neither.
    const times = [...(this.from?.times ?? []), ...run.times], cut = [0, Math.round(n / 3), Math.round((2 * n) / 3), n];
    m.parts = [0, 1, 2].map((k) => {
      const a = cut[k], b = cut[k + 1], part = (t: number[], off = 0) => (t.length >= b - off && a - off >= 0 ? t[b - 1 - off] - (a - off ? t[a - 1 - off] : 0) : null);
      const now = part(times);
      if (now === null) return { name: `PART ${k + 1}`, value: '--' };
      const mine = part(this.bestGates), slow = PACE[this.paceMedal], ace = l.legs.length > 1 ? null : part(this.paceGates.map((t) => (t / slow) * 1.02));
      return { name: `PART ${k + 1}`, value: now.toFixed(2), colour: ace !== null && now <= ace && (mine === null || now <= mine) ? PURPLE : mine === null || now <= mine ? MINT : YELLOW };
    });
    if (gate && this.phase !== 'over') {
      const tag = (x: typeof gate, label: string, colour: string) => m.markers.push({ pos: new Vector3(-x.dir.z, 0, x.dir.x).multiplyScalar(x.radius * 1.05).add(x.pos).add(c.set(0, x.radius * 0.5, 0)), label, colour, size: 0 });
      tag(gate, run.next === run.gates.length - 1 && this.leg === l.legs.length - 1 ? 'FINISH' : 'NEXT', YELLOW);
      if (gate.alt) tag(gate.alt, 'SHORT CUT', PURPLE);
    }
    if (this.phase === 'race' && me.alive) {
      const near = gate ? gate.pos.distanceTo(me.pos) : 1e9, up = upOf(me.quat, a).y;
      if (run.rules.includes('ceiling')) {
        const agl = me.pos.y - g.world.height(me.pos.x, me.pos.z);
        m.meter = { label: `${toFt(Math.max(0, agl))} FT OF 100`, value: Math.min(1, agl / (CEILING * 1.25)), colour: agl > CEILING ? RED : agl > CEILING * 0.8 ? YELLOW : MINT };
        if (agl > CEILING) m.alert = 'TOO HIGH';
      }
      if (run.rules.includes('inverted') && near < 700 && up > -0.2) m.alert = 'ROLL OVER';
      if (run.rules.includes('chase')) {
        const gap = Math.max(0, run.s - run.front);
        m.meter = { label: `AVALANCHE ${Math.round(gap / 10) * 10} M`, value: 1 - Math.min(1, gap / 900), colour: gap < 250 ? RED : gap < 600 ? YELLOW : CREAM };
      }
    }
    if (this.note.left > 0) m.alert = this.note.text;
    return m;
  }
  private hint(start: boolean): string {
    const key = theApp()?.input.prompt('use') || 'E', r = this.level.rules;
    if (start && this.tries) return `HOLD ${key} TO RESTART`;
    if (r.includes('inverted')) return 'FLY THROUGH EVERY GATE UPSIDE DOWN';
    if (this.level.id === 'knife-edge') return 'ROLL UNTIL YOUR WINGS LINE UP WITH THE GAP';
    if (this.level.legs[this.leg].shortCut) return 'PURPLE GATES MARK THE SHORT CUT';
    if (this.level.strict) return 'ONE MISSED GATE ENDS THE RUN';
    if (r.includes('gateBoost')) return 'FLY THROUGH THE MIDDLE FOR MORE BOOST';
    return `HOLD ${key} TO RESTART`;
  }
  stop() { this.stopped = true; if (this.level.rules.includes('night')) theApp()?.renderer.setLamps([]); this.g?.sound.loop('trial.avalanche', false); this.view.dispose(); }
}
const a = new Vector3(), b = new Vector3(), c = new Vector3();
