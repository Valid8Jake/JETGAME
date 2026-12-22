/** On foot alone, in the raid's map with paper guards: npm run dev, then /src/foot/lab.html. `?step` hands the clock to a test. */
import '@fontsource/jersey-10';
import '@fontsource/vt323';
import '@/ui/style.css';
import { PerspectiveCamera, Vector3 } from 'three';
import type { App, Boom, Game } from '@/contracts';
import { createSound } from '@/audio';
import { blankFoot, createInput } from '@/input';
import { blankView } from '@/input/defaults';
import { createBus } from '@/engine/bus';
import { loadProfile } from '@/engine/profile';
import { createFx } from '@/fx';
import { newSoldier } from '@/raid/soldier';
import type { Usable } from '@/raid/types';
import { createRenderer } from '@/render';
import { SITE } from '@/world/compound';
import { createWorld } from '@/world';
import { createFoot, figure, OUTFITS, type Figure } from './index';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!, stage = document.querySelector<HTMLElement>('#stage')!, q = new URLSearchParams(location.search);
const settings = loadProfile().settings, renderer = createRenderer(canvas), input = createInput(canvas, settings), sound = createSound(settings), world = createWorld(SITE.level), bus = createBus(), camera = new PerspectiveCamera(62, 16 / 9, 0.25, 16000);
const fx = createFx(world.scene, renderer, () => {});
let seq = 0;
const g = {
  phase: 'play', settings, sound, shots: new Map(), soldiers: new Map(), jets: new Map(), targets: new Map(), world, bus, time: 0, isHost: true, online: false, fx, booms: [] as Boom[], footInput: blankFoot(), timeScale: 1,
  boom(b: Omit<Boom, 'seq'>) { const boom = { ...b, seq: ++seq }; g.booms.push(boom); bus.emit({ t: 'boom', boom }); bus.emit({ t: 'broken', boom, broken: world.apply(boom) }); },
} as unknown as Game;
renderer.apply(settings); renderer.setLook(world.look, false);
world.thud = (p, size, colour) => fx.chunks(p, new Vector3(0, 4, 0), colour, Math.min(0.4, size * 0.1), 3);
const app = { input, sound, renderer, game: g, pause() {}, profile: { settings } } as unknown as App;
Object.assign(window, { app, lab: { g, camera, world, SITE, input: g.footInput } });

const front = SITE.doors[0], uses: Usable[] = [{ id: 'front', pos: [front.x, front.y + 1.3, front.z], reach: 2.6, label: 'Breach', hold: 0, done: (by) => { g.boom({ kind: 'blast', x: front.x, y: front.y + 1.3, z: front.z, radius: 1.4, dig: 0, power: 2, by: by.id }); uses.length = 0; } }];
const foot = createFoot(g, { site: SITE, uses: () => uses });
stage.append(foot.hud);
const start = SITE.pads[0], bodies = new Map<string, Figure>();
foot.spawn('p1-foot', { ...start, z: start.z - 6 });
for (const p of SITE.posts) { const s = newSoldier({ id: p.id, team: 'red', kind: p.kind === 'tower' ? 'tower' : p.kind === 'target' ? 'target' : 'guard', at: p, local: true }); g.soldiers.set(p.id, s); }
if (q.has('mate')) { const m = newSoldier({ id: 'mate-foot', team: 'blue', kind: 'mate', at: { ...start, x: start.x - 2.5, z: start.z - 11 }, local: true }); g.soldiers.set(m.id, m); if (q.get('mate') === 'down') { m.alive = false; m.down = 1; } }
bus.on((e) => {
  const s = e.t === 'hit' ? g.soldiers.get(e.target) : e.t === 'raid' && e.do === 'pickup' ? g.soldiers.get(e.id) : null;
  if (!s || s.kind === 'player') return;
  if (e.t === 'raid') { s.alive = true; s.down = 0; return; }
  if (e.t !== 'hit' || !s.alive) return;
  s.health -= e.dmg;
  if (s.health <= 0) { s.alive = false; s.down = 0.01; bus.emit({ t: 'fell', target: s.id, by: e.by, weapon: e.weapon ?? '', head: false, pos: s.pos.toArray() }); }
});
const fit = () => { const k = Math.min(innerWidth / 1440, innerHeight / 810); stage.style.transform = `translate(${(innerWidth - 1440 * k) / 2}px, ${(innerHeight - 810 * k) / 2}px) scale(${k})`; renderer.resize(innerWidth, innerHeight); };
addEventListener('resize', fit); fit(); input.capture(true);

const TICK = 1 / 60, view = blankView();
let acc = 0;
const step = (dt: number, draw = true) => {
  for (acc += Math.min(dt, 0.1); acc >= TICK; acc -= TICK) {
    input.readFoot(g.footInput, view);
    const forced = (window as unknown as { force?: object }).force;
    if (forced) Object.assign(g.footInput, forced);
    foot.tick(TICK, g.footInput); g.time += TICK;
    for (const s of g.soldiers.values()) if (!s.alive && s.kind !== 'player') s.down += TICK;
  }
  foot.frame(dt, camera);
  for (const s of g.soldiers.values()) {
    if (s.kind === 'player') continue;
    let f = bodies.get(s.id);
    if (!f) { f = figure(s.team === 'blue' ? OUTFITS.blue : s.kind === 'target' ? OUTFITS.target : OUTFITS.guard); bodies.set(s.id, f); world.scene.add(f.root); }
    f.root.position.copy(s.pos); f.root.rotation.y = s.yaw; f.pose({ speed: 0, strafe: 0, aim: s.aiming ? 1 : 0, crouch: s.crouch ? 1 : 0, down: s.alive ? 0 : 1, pitch: s.pitch }, dt);
  }
  fx.update(dt, camera); world.update(dt, camera); sound.update(dt, null, camera);
  if (draw) renderer.render({ scene: world.scene, camera });
};
if (q.has('step')) (window as unknown as { __step: typeof step }).__step = step;
else { let then = performance.now(); const loop = (now: number) => { requestAnimationFrame(loop); step((now - then) / 1000); then = now; }; requestAnimationFrame(loop); }
