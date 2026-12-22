/** The desk: buses, volumes, ducking, voices in 3D, echo and the limiter. */
import { Vector3, type Camera } from 'three';
import type { Settings } from '@/contracts';
import { Rng } from '@/core/noise';
import { clamp } from '@/core/math';
import type { Bank } from './bank';
import { ALIAS, metaOf, SLIDER, type BusName } from './ids';

const BUSES = Object.keys(SLIDER) as BusName[];
/** Heard through the canopy when you sit in the cockpit. */
const OUTSIDE: BusName[] = ['world', 'guns', 'engine', 'others', 'wind'];
export const MOST = 32;
export const db = (d: number) => 10 ** (d / 20);
/** Slider 0..10 to level. 8 is where the mix was balanced. */
export const level = (v: number | undefined) => (clamp(v ?? 8, 0, 10) / 8) ** 1.7;
/** Moves a value without a click. Skips changes too small to hear. */
export function glide(p: AudioParam & { want?: number }, v: number, now: number, tau = 0.04) {
  if (p.want !== undefined && Math.abs(p.want - v) <= Math.abs(v) * 0.002) return;
  p.want = v; p.setTargetAtTime(v, now, tau);
}
interface Bus { input: GainNode; duck: GainNode; vol: GainNode; ducks: { by: number; until: number }[] }
export interface Voice { id: string; src: AudioBufferSourceNode; amp: GainNode; pan: StereoPannerNode; tone: BiquadFilterNode | null; rank: number; start: number; end: number; base: number; reach: number; pos: Vector3 | null }
interface Held { src: AudioBufferSourceNode; amp: GainNode; pan: StereoPannerNode; tone: BiquadFilterNode; off: number }
export interface PlayOptions { pos?: Vector3; gain?: number; pitch?: number; after?: number }

export class Mixer {
  readonly bus = {} as Record<BusName, Bus>;
  readonly voices: Voice[] = [];
  readonly held = new Map<string, Held>();
  readonly musicTone: BiquadFilterNode;
  readonly ear = new Vector3();
  /** For tests and the lab page: what has been played. */
  readonly log: string[] = [];
  private right = new Vector3(1, 0, 0);
  private main: GainNode; private outside: BiquadFilterNode; private echo: ConvolverNode; private echoIn: GainNode;
  private last = new Map<string, number>(); private rng = new Rng(77); private space = ''; private v = new Vector3();

  constructor(readonly ctx: BaseAudioContext, readonly bank: Bank, public settings: Settings) {
    const c = ctx;
    this.main = c.createGain(); this.main.gain.value = 0;
    // The browser's compressor adds its own make-up gain, (1 / gain at full level) ^ 0.6. Take it back off.
    const squash = c.createDynamicsCompressor(), T = -5, R = 12;
    squash.threshold.value = T; squash.ratio.value = R; squash.knee.value = 0; squash.attack.value = 0.002; squash.release.value = 0.14;
    const trim = c.createGain(); trim.gain.value = db(T * (1 - 1 / R) * 0.6);
    // Last stop at -2 dB, which keeps the true peak under -1: straight up to 0.6, then bends, so it can never crackle.
    const stop = c.createWaveShaper(), top = db(-2), n = 4097, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 4 - 2, a = Math.abs(x), y = a < 0.6 ? a : 0.6 + (top - 0.6) * Math.tanh((a - 0.6) / (top - 0.6)); curve[i] = Math.sign(x) * y; }
    stop.curve = curve; stop.oversample = '2x';
    const half = c.createGain(); half.gain.value = 0.5;
    this.main.connect(squash).connect(trim).connect(half).connect(stop).connect(c.destination);
    this.outside = c.createBiquadFilter(); this.outside.type = 'lowpass'; this.outside.frequency.value = 20000; this.outside.Q.value = 0.4; this.outside.connect(this.main);
    this.musicTone = c.createBiquadFilter(); this.musicTone.type = 'lowpass'; this.musicTone.frequency.value = 20000; this.musicTone.connect(this.main);
    for (const b of BUSES) {
      const input = c.createGain(), duck = c.createGain(), vol = c.createGain();
      vol.gain.value = level(settings.volume[SLIDER[b]]);
      input.connect(duck).connect(vol).connect(b === 'music' ? this.musicTone : OUTSIDE.includes(b) ? this.outside : this.main);
      this.bus[b] = { input, duck, vol, ducks: [] };
    }
    this.echoIn = c.createGain(); this.echo = c.createConvolver(); this.echo.normalize = false;
    this.echoIn.connect(this.echo).connect(this.bus.world.vol);
    this.main.gain.setTargetAtTime(level(settings.volume.all), c.currentTime, 0.02);
  }
  get now() { return this.ctx.currentTime; }

  /** A map, or 'room' while you are indoors on foot. */
  setSpace(map: string) {
    const id = map === 'canyon' ? 'space.canyon' : map === 'snow' ? 'space.snow' : map === 'compound' ? 'space.compound' : map === 'room' ? 'space.room' : 'space.islands';
    if (id !== this.space) { this.space = id; this.echo.buffer = this.bank.echo(id, 0); }
  }
  /** Turn a group down by `by` dB for `sec` seconds. Overlapping ducks do not add up: the deepest wins. */
  duck(b: BusName, by: number, sec: number, tau = 0.012) {
    const bus = this.bus[b], now = this.now;
    bus.ducks = bus.ducks.filter((d) => d.until > now);
    bus.ducks.push({ by: Math.abs(by), until: now + sec });
    glide(bus.duck.gain, db(-Math.max(...bus.ducks.map((d) => d.by))), now, tau);
  }
  duckBelow(rank: BusName[], by: number, sec: number, tau?: number) { for (const b of BUSES) if (!rank.includes(b)) this.duck(b, by, sec, tau); }

  play(name: string, o: PlayOptions = {}): Voice | null {
    const id = ALIAS[name] ?? name, m = metaOf(id), c = this.ctx, start = this.now + (o.after ?? 0);
    if (!m || m.loop) return null;
    if (this.log.push(id) > 400) this.log.splice(0, 200);
    // Never the same take twice running.
    const prev = this.last.get(id) ?? -1, n = this.bank.takes(id), take = n < 2 ? 0 : (prev + 1 + this.rng.int(n - 1)) % n;
    this.last.set(id, take);
    const base = m.gain * (o.gain ?? 1), far = o.pos ? this.ear.distanceTo(o.pos) : 0;
    const heard = base * (o.pos ? this.fade(far, m.reach) : 1);
    if (heard < 0.004) return null;
    if (!this.room(m.rank, heard, id)) return null;
    const buffer = this.bank.get(id, take);
    if (!buffer) return null;
    const src = c.createBufferSource(), amp = c.createGain(), pan = c.createStereoPanner(), rate = (o.pitch ?? 1) * (1 + (this.rng.next() * 2 - 1) * m.jitter);
    src.buffer = buffer; src.playbackRate.value = rate;
    let tone: BiquadFilterNode | null = null;
    if (o.pos) { tone = c.createBiquadFilter(); tone.type = 'lowpass'; src.connect(tone).connect(amp); } else src.connect(amp);
    amp.connect(pan).connect(this.bus[m.bus].input);
    if (m.echo && this.echo.buffer) { const send = c.createGain(); send.gain.value = m.echo; amp.connect(send).connect(this.echoIn); }
    const v: Voice = { id, src, amp, pan, tone, rank: m.rank, start, end: start + buffer.duration / rate, base, reach: m.reach, pos: o.pos ? o.pos.clone() : null };
    amp.gain.value = heard;
    if (v.pos) this.place(v, true);
    src.start(start);
    src.onended = () => { src.disconnect(); amp.disconnect(); pan.disconnect(); };
    this.voices.push(v);
    return v;
  }
  /** Makes room for one more, or says no when everything playing matters more. */
  private room(rank: number, heard: number, id: string): boolean {
    const now = this.now;
    for (let i = this.voices.length - 1; i >= 0; i--) if (this.voices[i].end < now) this.voices.splice(i, 1);
    const same = this.voices.filter((v) => v.id === id);
    if (same.length >= 5) this.stop(same[0]);
    let live = 0;
    for (const h of this.held.values()) if (!h.off) live++;
    while (this.voices.length + live >= MOST) {
      const worst = this.voices.reduce((a, b) => (b.rank < a.rank || (b.rank === a.rank && b.amp.gain.value < a.amp.gain.value) ? b : a), this.voices[0]);
      if (!worst || worst.rank > rank || (worst.rank === rank && worst.amp.gain.value > heard)) return false;
      this.stop(worst);
    }
    return true;
  }
  stop(v: Voice, sec = 0.02) { const now = this.now; v.amp.gain.cancelScheduledValues(now); v.amp.gain.setTargetAtTime(0, now, sec / 3); try { v.src.stop(Math.max(now, v.start) + sec); } catch { /* already over */ } const i = this.voices.indexOf(v); if (i >= 0) this.voices.splice(i, 1); }
  fade(d: number, reach: number) { return 1 / (1 + (d / reach) ** 1.5); }
  side(p: Vector3) { const d = this.v.copy(p).sub(this.ear), l = d.length(); return l < 1 ? 0 : (d.dot(this.right) / l) * 0.85 * Math.min(1, l / 12); }
  private place(v: Voice, now = false) {
    const d = this.ear.distanceTo(v.pos!), g = v.base * this.fade(d, v.reach), f = clamp(19000 / (1 + d / (v.reach * 1.5)), 450, 19000), p = this.side(v.pos!);
    if (now) { v.amp.gain.value = g; v.tone!.frequency.value = f; v.pan.pan.value = p; }
    else { glide(v.amp.gain, g, this.now); glide(v.tone!.frequency, f, this.now); glide(v.pan.pan, p, this.now); }
  }

  /** Hold a loop at a level. `key` lets one sound be held several times, one for each jet. */
  hold(name: string, on: boolean, o: { gain?: number; pitch?: number; pan?: number; tone?: number; key?: string; tau?: number } = {}) {
    const id = ALIAS[name] ?? name, m = metaOf(id), key = o.key ? `${id}@${o.key}` : id, now = this.now;
    if (!m?.loop) return;
    let h = this.held.get(key);
    const want = on ? m.gain * (o.gain ?? 1) : 0;
    if (want < 0.0015) { if (h && !h.off) { glide(h.amp.gain, 0, now, o.tau ?? 0.04); h.off = now + 0.4; } return; }
    if (!h) {
      const buffer = this.bank.get(id, 0);
      if (!buffer) return;
      const c = this.ctx, src = c.createBufferSource(), amp = c.createGain(), pan = c.createStereoPanner(), tone = c.createBiquadFilter();
      src.buffer = buffer; src.loop = true; amp.gain.value = 0; tone.type = 'lowpass'; tone.frequency.value = o.tone ?? 20000;
      src.playbackRate.value = o.pitch ?? 1;
      src.connect(tone).connect(amp).connect(pan).connect(this.bus[m.bus].input);
      src.start(now, this.rng.next() * buffer.duration);
      h = { src, amp, pan, tone, off: 0 }; this.held.set(key, h);
      if (this.log.push(id) > 400) this.log.splice(0, 200);
    }
    h.off = 0;
    const tau = o.tau ?? 0.04;
    glide(h.amp.gain, want, now, tau); glide(h.src.playbackRate, o.pitch ?? 1, now, tau); glide(h.pan.pan, o.pan ?? 0, now, tau); glide(h.tone.frequency, o.tone ?? 20000, now, tau);
  }
  /** Every frame. `inside` 0..1 is how shut in the listener is. */
  frame(cam: Camera, inside: number) {
    const now = this.now, vol = this.settings.volume, e = cam.matrixWorld.elements;
    this.ear.set(e[12], e[13], e[14]); this.right.set(e[0], e[1], e[2]).normalize();
    glide(this.main.gain, level(vol.all), now, 0.03);
    glide(this.outside.frequency, 20000 * (1500 / 20000) ** inside, now, 0.06);
    for (const b of BUSES) {
      const bus = this.bus[b];
      glide(bus.vol.gain, level(vol[SLIDER[b]]), now, 0.03);
      if (bus.ducks.length) { const n = bus.ducks.length; bus.ducks = bus.ducks.filter((d) => d.until > now); if (n !== bus.ducks.length) glide(bus.duck.gain, bus.ducks.length ? db(-Math.max(...bus.ducks.map((d) => d.by))) : 1, now, 0.18); }
    }
    for (let i = this.voices.length - 1; i >= 0; i--) { const v = this.voices[i]; if (v.end < now) this.voices.splice(i, 1); else if (v.pos) this.place(v); }
    for (const [k, h] of this.held) if (h.off && h.off < now) { h.src.stop(); h.amp.disconnect(); h.pan.disconnect(); this.held.delete(k); }
  }
  /** Let go of everything that belongs to a match. */
  clear() { for (const k of [...this.held.keys()]) this.hold(k.split('@')[0], false, { key: k.split('@')[1], tau: 0.12 }); for (const v of [...this.voices]) if (v.pos || v.rank === 3) this.stop(v, 0.3); }
}
