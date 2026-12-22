/** Plays the score live, note by note, a third of a second ahead, so it can turn on the beat. */
import { clamp } from '@/core/math';
import type { Bank } from '../bank';
import { db, glide, type Mixer } from '../mixer';
import { BAR, BATTLE, CALL, DRIVE, DRIVE2, DRUMS, ROAD, STABS, STEP, TUNE, WALK, type Mood } from './score';

const AHEAD = 0.34;
const LOUD: Record<Mood, number> = { menu: 1.35, cruise: 0.95, race: 0.85, fight: 0.5, hold: 0.85, home: 1.1, none: 0 };
/** Stage names that say what the music should do, for the strike mission and anything like it. */
export function moodOf(stage: string): Mood | null {
  const s = stage.toLowerCase();
  if (/dam|hall|bomb|attack run|target|sisters/.test(s)) return 'hold';
  if (/break|escape|weather|outrun|fight|intercept|door|kite/.test(s)) return 'fight';
  if (/home|land|trap|deck|carrier|harbour/.test(s)) return 'home';
  if (/launch|coast|river|cruise|canyon|swell|floes/.test(s)) return 'cruise';
  return null;
}
export class Music {
  mood: Mood = 'none'; private old: Mood | null = null; private oldUntil = 0;
  private bars: Partial<Record<Mood, number>> = {}; private beat = 0; private at = 0; private want: Mood = 'none'; private rush = false;
  private forced: Mood | null = null; private staged: Mood | null = null; private quietUntil = 0; private liftFrom = 0; private liftUntil = 0; private crash = false;
  private outs = new Map<Mood, GainNode>(); private hall: ConvolverNode; private send: GainNode; private echo: DelayNode; private echoIn: GainNode; private liftGain: GainNode;
  /** 0..1, how hard you are flying. Brings the drums and arpeggio up. */
  drive = 0;
  constructor(private m: Mixer, private bank: Bank) {
    const c = m.ctx, to = m.bus.music.input;
    this.liftGain = c.createGain(); this.liftGain.connect(to);
    this.hall = c.createConvolver(); this.hall.normalize = false; this.send = c.createGain(); this.send.gain.value = 0.3; this.send.connect(this.hall).connect(this.liftGain);
    this.echo = c.createDelay(1); this.echo.delayTime.value = STEP * 3; this.echoIn = c.createGain(); const back = c.createGain(); back.gain.value = 0.36;
    this.echoIn.connect(this.echo).connect(back).connect(this.echo); this.echo.connect(this.liftGain);
    for (const k of Object.keys(LOUD) as Mood[]) { const g = c.createGain(); g.gain.value = 0; g.connect(this.liftGain); g.connect(this.send); this.outs.set(k, g); }
  }
  /** Ask for a mood. It changes on the next bar, or half bar when it matters. */
  set(mood: Mood, rush = false) { if (mood !== this.want) { this.want = mood; this.rush = rush; } else this.rush ||= rush; }
  /** A mode's own choice, until 'auto'. */
  force(mood: string) { this.forced = mood === 'auto' ? null : ((mood in LOUD ? mood : null) as Mood | null); }
  stage(name: string) { this.staged = moodOf(name); }
  leave() { this.forced = this.staged = null; }
  /** What the match calls for. The bomb run and a mode's own choice beat everything. */
  follow(mode: string, danger: boolean) {
    // On foot it is quiet and tense until someone starts shooting, whatever the stage is called.
    if (mode === 'foot') { const mood = this.forced ?? (danger ? 'fight' : 'hold'); if (mood !== this.want) this.set(mood, true); return; }
    const rest: Mood = mode === 'trial' ? 'race' : 'cruise', set = this.forced ?? this.staged;
    const mood = this.forced ?? (set === 'hold' || set === 'home' ? set : danger ? 'fight' : set ?? rest);
    if (mood !== this.want) this.set(mood, mood === 'fight' || mood === 'hold');
  }
  hush(sec: number) { this.quietUntil = this.m.now + sec; }
  lift(after: number, sec: number) { this.liftFrom = this.m.now + after; this.liftUntil = this.liftFrom + sec; this.crash = true; }

  update() {
    const now = this.m.now;
    this.hall.buffer ??= this.bank.echo('space.hall', 0);
    const lifted = now >= this.liftFrom && now < this.liftUntil;
    glide(this.liftGain.gain, lifted ? db(3.5) : 1, now, 0.25);
    if (this.at < now) { this.at = now + 0.06; }
    while (this.at < now + AHEAD) {
      if (this.beat % BAR === 0 || (this.rush && this.beat % 8 === 0)) this.turn();
      if (this.mood !== 'none') this.steps(this.mood, this.beat % BAR, this.at);
      if (this.old && this.at < this.oldUntil && this.old !== 'none') this.steps(this.old, this.beat % BAR, this.at); else this.old = null;
      this.beat++; this.at += STEP;
      if (this.beat % BAR === 0) { if (this.mood !== 'none') this.bars[this.mood] = (this.bars[this.mood] ?? 0) + 1; if (this.old) this.bars[this.old] = (this.bars[this.old] ?? 0) + 1; }
    }
  }
  private turn() {
    const next = this.at < this.quietUntil && this.want !== 'none' ? 'none' : this.want;
    if (next === this.mood) return;
    const t = this.at, a = this.outs.get(this.mood)!, b = this.outs.get(next)!, sec = next === 'none' ? 0.5 : STEP * 8;
    a.gain.setTargetAtTime(0, t, sec / 4);
    b.gain.setTargetAtTime(LOUD[next], t, next === 'fight' || next === 'hold' ? 0.02 : STEP * 2);
    this.old = this.mood; this.oldUntil = t + sec; this.mood = next; this.rush = false;
    if (next === 'fight') { this.bars.fight = 0; this.hit('mus.crash', t, 0.4, next); }
    if (next === 'menu' || next === 'home') this.bars[next] = 0;
  }
  private hit(id: string, t: number, g: number, mood: Mood, o: { note?: number; len?: number; pan?: number; echo?: number } = {}) {
    const buf = this.bank.get(id, 0);
    if (!buf || g <= 0.003) return;
    const c = this.m.ctx, s = c.createBufferSource(), a = c.createGain(), p = c.createStereoPanner(), rate = 2 ** ((o.note ?? 0) / 12);
    s.buffer = buf; s.playbackRate.value = rate; a.gain.value = g; p.pan.value = o.pan ?? 0;
    s.connect(a).connect(p).connect(this.outs.get(mood)!);
    if (o.echo) { const e = c.createGain(); e.gain.value = o.echo * LOUD[mood]; p.connect(e).connect(this.echoIn); }
    const t0 = Math.max(t, c.currentTime);
    s.start(t0);
    if (o.len) { a.gain.setValueAtTime(g, t0 + o.len); a.gain.setTargetAtTime(0, t0 + o.len, 0.05); s.stop(t0 + o.len + 0.35); }
    s.onended = () => { s.disconnect(); a.disconnect(); p.disconnect(); };
  }
  private kit(name: string, i: number, t: number, mood: Mood, g: number) {
    const d = DRUMS[name], v: Record<string, [string, number, number]> = { kick: ['mus.kick', 0.8, 0], snare: ['mus.snare', 0.42, 0.05], rim: ['mus.rim', 0.24, 0.2], hat: ['mus.hat', 0.15, -0.25], open: ['mus.open', 0.15, -0.25], shaker: ['mus.shaker', 0.07, 0.35], tom: ['mus.tom', 0.5, -0.3] };
    for (const k in d) { const x = d[k][i]; if (x === '.') continue; const [id, lvl, pan] = v[k]; this.hit(id, t, lvl * g * (x === 'x' ? 1 : 0.42) * (k === 'hat' && i % 4 ? 0.75 : 1), mood, { pan }); }
  }
  /** Schedules one sixteenth of one mood. */
  private steps(mood: Mood, i: number, t: number) {
    const bar = this.bars[mood] ?? 0, k = bar % 16, pass = Math.floor(bar / 16), d = clamp(this.drive, 0, 1), sw = i % 2 ? STEP * 0.06 : 0, at = t + sw;
    if (mood === 'hold') {
      if (i === 0 && bar % 4 === 0) this.hit('mus.drone', t, 0.5, mood);
      this.kit('hold', i, t, mood, 0.9);
      if (i === 0 && bar % 4 === 3) this.hit('mus.rise', t, 0.12, mood);
      if (i === 8 && bar % 2) this.hit('mus.bell', t, 0.09, mood, { note: bar % 4 === 1 ? 7 : 8, echo: 0.6, pan: 0.3 });
      return;
    }
    if (mood === 'fight') {
      const ch = BATTLE[k], b = k >= 8, line = b ? DRIVE2 : DRIVE, n = line[i];
      if (n !== null) this.hit('mus.grit', t, 0.36 * (i % 4 === 0 ? 1 : 0.8), mood, { note: ch.root + n - (ch.root > 4 ? 12 : 0), len: STEP * 1.5 });
      this.kit(b ? 'fightB' : 'fight', i, at, mood, 0.95);
      if (k % 8 === 7 && i >= 8) this.hit('mus.tom', t, 0.42 * (i % 2 ? 0.7 : 1), mood, { note: 5 - (i - 8), pan: (i - 12) / 6 });
      if (k % 8 === 0 && i === 0 && bar) this.hit('mus.crash', t, 0.26, mood);
      // Strings chop the chord, brass punches it.
      const m = ch.notes[[0, 1, 2, 3, 2, 1, 3, 2][(i >> (b ? 0 : 1)) % 8] % ch.notes.length];
      if (b || i % 2 === 0) this.hit('mus.bow', at, 0.17 * (i % 4 === 0 ? 1.2 : 0.8), mood, { note: m + (b ? 12 : 0), pan: i % 4 < 2 ? -0.4 : 0.4 });
      if (STABS[k % 4].includes(i)) for (const x of ch.notes.slice(0, 3)) this.hit('mus.low', t, 0.13, mood, { note: x + (x < -2 ? 12 : 0), len: STEP * 2.2 });
      if (pass % 2 === 1 || k >= 8) for (const [s, x, l] of CALL[k]) if (s === i) this.hit('mus.horn', t, 0.24, mood, { note: x - (x > 9 ? 12 : 0), len: l * STEP * 0.95, echo: 0.12 });
    } else {
      const ch = ROAD[k], quiet = mood === 'menu' || mood === 'home', race = mood === 'race', busy = race ? 0.75 + 0.25 * d : quiet ? 0.5 : 0.35 + 0.65 * d;
      if (i === 0) ch.notes.forEach((x, j) => this.hit(j < 2 ? 'mus.padLow' : 'mus.pad', t, (race ? 0.06 : 0.1) * (j < 2 ? 1.1 : 0.8), mood, { note: x + (j < 2 ? 12 : 0), len: STEP * 15.5, pan: (j - 1.5) * 0.3 }));
      // Bass: long and warm when calm, eighths when racing.
      const low = ch.root - (ch.root > 4 ? 12 : 0);
      if (race ? i % 2 === 0 : i === 0 || i === 6 || (i === 10 && k % 2 === 1)) this.hit('mus.bass', t, race ? 0.38 * (i % 4 ? 0.8 : 1) : 0.42, mood, { note: low + (race && i === 14 ? 12 : 0), len: STEP * (race ? 1.6 : 4.5) });
      // Arpeggio with a dotted echo behind it.
      if (quiet ? i % 4 === 2 : i % 2 === 0 || (race && i % 8 === 3)) { const j = WALK[((i >> 1) + k * 3) % 8] % ch.notes.length; this.hit('mus.pluck', at, (quiet ? 0.13 : 0.1 + 0.08 * busy) * (i % 4 ? 0.8 : 1), mood, { note: ch.notes[j] + (ch.notes[j] < 3 ? 12 : 0), pan: i % 8 < 4 ? -0.45 : 0.45, echo: 0.42 }); }
      if (mood === 'menu') this.kit('menu', i, at, mood, bar < 8 ? 0 : 0.7); else this.kit(quiet ? 'home' : race ? 'race' : 'cruise', i, at, mood, quiet ? 0.7 : 0.35 + 0.55 * busy);
      if (!quiet && k === 15 && i >= 12) this.hit('mus.tom', t, 0.3 * busy, mood, { note: 3 - (i - 12) * 2, pan: (i - 14) / 4 });
      // The tune rests every other time round, so it is always welcome back.
      const sings = mood === 'menu' ? pass % 2 === 1 || k >= 8 : mood === 'home' ? true : pass % 3 === 1 || (pass % 3 === 2 && k >= 8);
      if (sings) for (const [s, x, l] of TUNE[k]) if (s === i) { if (quiet) this.hit('mus.bell', t, 0.17, mood, { note: x - 12, echo: 0.35, pan: 0.12 }); if (mood !== 'menu') this.hit('mus.lead', t, race ? 0.13 : 0.15, mood, { note: x, len: l * STEP * 0.96, echo: 0.22 }); }
    }
    this.kill(mood, i, t, mood === 'fight' ? BATTLE[k].notes : ROAD[k].notes);
  }
  /** Eight seconds of being pleased with yourself. */
  private kill(mood: Mood, i: number, t: number, notes: number[]) {
    if (mood !== this.mood || t < this.liftFrom || t >= this.liftUntil) return;
    if (this.crash && i % 4 === 0) { this.crash = false; this.hit('mus.crash', t, 0.34, mood); for (const x of notes) this.hit('mus.horn', t, 0.13, mood, { note: x, len: STEP * (BAR - i) }); }
    else if (!this.crash && i === 0) for (const x of notes) this.hit('mus.horn', t, 0.11, mood, { note: x, len: STEP * 14 });
    this.hit('mus.bell', t, i % 4 ? 0.045 : 0.075, mood, { note: notes[(i * 3) % notes.length] + (i % 8 < 4 ? 0 : 12), pan: i % 2 ? 0.5 : -0.5, echo: 0.25 });
  }
}
