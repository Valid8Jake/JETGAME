/** Sound lab, dev only: npm run dev, then open /src/audio/lab.html. Also renders to samples for the checks. */
import { PerspectiveCamera } from 'three';
import type { Settings } from '@/contracts';
import { SOUNDS } from './ids';
import { createSound } from './index';
import type { Mood } from './music/score';
import { createMoments, createRaid, createScene, MOMENTS_LENGTH, RAID_LENGTH, SCENE_LENGTH } from './scene';

const settings = { volume: { all: 8, kills: 10, guns: 8, engines: 7, warnings: 8, radio: 8, menus: 6, music: 5 } } as unknown as Settings;
const $ = (id: string) => document.getElementById(id)!;
/** Renders seconds of sound as fast as the machine can, 50 updates a second. */
let rate = 44100;
async function render(sec: number, start: (s: ReturnType<typeof createSound>) => (dt: number, t: number) => void) {
  const ctx = new OfflineAudioContext(2, Math.ceil(sec * rate), rate), s = createSound(settings, ctx);
  await s.baked;
  const step = start(s);
  for (let t = 0.02; t < sec; t += 0.02) void ctx.suspend(t).then(() => { try { step(0.02, t); } finally { void ctx.resume(); } });
  const b = await ctx.startRendering(), out = new Int16Array(b.length * 2);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) out[i * 2 + c] = Math.max(-1, Math.min(1, d[i])) * 32767; }
  let str = ''; const u = new Uint8Array(out.buffer);
  for (let i = 0; i < u.length; i += 32768) str += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(str);
}
const cam = new PerspectiveCamera();
Object.assign(window, {
  labRate: (hz: number) => { rate = hz; },
  labMoments: () => render(MOMENTS_LENGTH, (s) => { const sc = createMoments(s, settings); return (dt) => sc.step(dt); }),
  labRaid: () => render(RAID_LENGTH, (s) => { const sc = createRaid(s, settings); return (dt) => sc.step(dt); }),
  labIds: Object.keys(SOUNDS),
  labScene: (o?: object) => render(SCENE_LENGTH, (s) => { const sc = createScene(s, settings, o); return (dt) => sc.step(dt); }),
  labMusic: (mood: Mood, sec: number, lift = 0) => render(sec, (s) => { let done = false; s.desk()!.music.drive = 0.8; return (_dt, t) => { const d = s.desk()!; d.mixer.frame(cam, 0); d.music.set(mood); if (lift && t > lift && !done) { done = true; s.kill(3); } d.music.update(); }; }),
  /** Fires each id in turn, `gap` seconds apart. */
  labSounds: (ids: string[], gap: number) => render(ids.length * gap + 1, (s) => { let n = 0; return (_dt, t) => { const d = s.desk()!; d.mixer.frame(cam, 0); if (n < ids.length && t >= n * gap + 0.05) { const id = ids[n++], loops = (SOUNDS as Record<string, { loop?: boolean }>)[id]?.loop; if (n > 1) d.mixer.hold(ids[n - 2], false); if (loops) d.mixer.hold(id, true); else if (id === 'KILL') s.kill(n); else s.play(id); } }; }),
});

const sound = createSound(settings);
let scene: { step(dt: number): void; time: number } | null = null, length = SCENE_LENGTH, mood = 'menu', streak = 0, then = performance.now();
const button = (label: string, f: (b: HTMLButtonElement) => void, cls = '') => { const b = document.createElement('button'); b.textContent = label; b.className = cls; b.dataset.sound = 'none'; b.onclick = () => void sound.unlock().then(() => f(b)); return b; };
$('top').append(
  button('Kill', () => { sound.kill(++streak); $('state').textContent = `${streak} in a row`; }, 'big'), button('Miss: start the row again', () => { streak = 0; }),
  button('Dogfight, 44 seconds', () => { scene = createScene(sound, settings); length = SCENE_LENGTH; }, 'big'), button('Big moments, 40 seconds', () => { scene = createMoments(sound, settings); length = MOMENTS_LENGTH; }, 'big'), button('On foot, 30 seconds', () => { scene = createRaid(sound, settings); length = RAID_LENGTH; }, 'big'), button('Same, red canyon', () => { scene = createScene(sound, settings, { map: 'canyon', jet: 'f16' }); length = SCENE_LENGTH; }), button('Stop', () => { scene = null; }),
);
for (const m of ['menu', 'cruise', 'race', 'fight', 'hold', 'home', 'none']) $('music').append(button({ menu: 'Menu', cruise: 'Cruise', race: 'Time trial', fight: 'Fight', hold: 'Bomb run', home: 'Coming home', none: 'Off' }[m]!, () => { mood = m; }));
for (const k of Object.keys(settings.volume)) { const l = document.createElement('label'), i = document.createElement('input'); i.type = 'range'; i.min = '0'; i.max = '10'; i.value = String(settings.volume[k]); i.setAttribute('aria-label', k); i.oninput = () => { settings.volume[k] = Number(i.value); }; l.append(k, i); $('volume').append(l); }
const groups = new Map<string, HTMLElement>();
for (const [id, m] of Object.entries(SOUNDS) as [string, { loop?: boolean }][]) {
  const name = id.split('.')[0];
  if (!groups.has(name)) { const h = document.createElement('h2'), d = document.createElement('div'); h.textContent = name; d.className = 'row'; $('all').append(h, d); groups.set(name, d); }
  groups.get(name)!.append(button(m.loop ? `${id} (hold)` : id, (b) => { if (m.loop) { const on = b.classList.toggle('on'); sound.loop(id, on); } else sound.play(id); }));
}
const loop = (now: number) => {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - then) / 1000); then = now;
  if (scene) { scene.step(dt); if (scene.time > length) scene = null; }
  else { const d = sound.desk(); if (d) { sound.update(dt, null, cam); d.music.set(mood as Mood); } }
};
requestAnimationFrame(loop);
