/**
 * Watch the guards without the rest of the game: npm run dev, then /src/ai/foot/lab.html
 * Drag to look, WASD to walk the player about. `?map=yard` uses the plain test level. `?step` leaves the clock to window.step(seconds).
 */
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { Game } from '@/contracts';
import { createSim } from '@/ai';
import { createFx } from '@/fx';
import { newSoldier } from '@/raid';
import { createRenderer } from '@/render';
import { SITE } from '@/world/compound';
import { facing } from './body';
import { createGuards, createSoldierViews, createTestLevel, peek } from './index';

const q = new URLSearchParams(location.search), sim = createSim(SITE.level), plain = q.get('map') === 'yard' ? createTestLevel(sim.game.world.look) : null;
const g = Object.assign(sim.game, plain ? { world: plain.world } : {}) as Game, site = plain?.site ?? SITE;
const canvas = document.querySelector('canvas')!, text = document.querySelector<HTMLElement>('#t')!, r = createRenderer(canvas), cam = new PerspectiveCamera(70, 1, 0.1, 16000);
r.setLook(g.world.look, false);
Object.assign(g, { fx: createFx(g.world.scene, r, () => {}) });
const start = plain ? { x: 0, y: 0, z: 14, yaw: 0 } : { x: 0, y: SITE.ground, z: 14, yaw: 0 };
const squad = createGuards(g, { site, seed: Number(q.get('seed') ?? 3), skill: (q.get('skill') as 'normal') ?? 'normal', mates: ['mate-foot'] }), views = createSoldierViews(g);
const me = newSoldier({ id: 'p1-foot', team: 'blue', kind: 'player', at: start, local: true }), mate = newSoldier({ id: 'mate-foot', team: 'blue', kind: 'mate', at: { ...start, x: start.x - 2, z: start.z + 2 }, local: true });
g.soldiers.set(me.id, me); g.soldiers.set(mate.id, mate); squad.order('mate-foot', { do: 'follow', who: me.id });
g.world.scene.add(views.root);
g.bus.on((e) => { if (e.t === 'hit' && e.target === me.id) me.health = Math.max(1, me.health - e.dmg); });
const keys = new Set<string>(), eye = new Vector3(me.pos.x + 9, me.pos.y + 5, me.pos.z + 8), look = { yaw: 0.7, pitch: -0.25 };
addEventListener('keydown', (e) => keys.add(e.code)); addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('pointermove', (e) => { if (e.buttons) { look.yaw -= e.movementX * 0.004; look.pitch -= e.movementY * 0.004; } });
const TICK = 1 / 60, turn = new Quaternion(), up = new Vector3(0, 1, 0), side = new Vector3(1, 0, 0);
const tick = () => {
  const v = facing(look.yaw), go = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), over = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  me.vel.set((v.x * go - v.z * over) * 5, 0, (v.z * go + v.x * over) * 5); me.pos.addScaledVector(me.vel, TICK); eye.addScaledVector(me.vel, TICK);
  if (go || over) me.yaw = look.yaw;
  squad.tick(TICK); g.time += TICK;
};
const draw = (dt: number) => {
  for (const s of g.soldiers.values()) { s.viewPos.copy(s.pos); s.viewYaw = s.yaw; }
  views.frame(dt, null);
  cam.position.copy(eye); cam.quaternion.setFromAxisAngle(up, look.yaw).multiply(turn.setFromAxisAngle(side, look.pitch));
  cam.updateMatrixWorld(); g.world.update(dt, cam); g.fx.update(dt, cam); r.resize(innerWidth, innerHeight); r.render({ scene: g.world.scene, camera: cam });
  text.textContent = [...peek(squad).guards.values()].map((x) => `${x.s.id}  ${x.state} ${x.state === 'fight' ? x.sub : ''}  ${Math.round(x.s.health)}`).join('\n');
};
Object.assign(window, { g, squad, me, mate, eye, look, views, step: (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) { tick(); if (i % 3 === 0) { for (const s of g.soldiers.values()) { s.viewPos.copy(s.pos); s.viewYaw = s.yaw; } views.frame(0.05, null); g.fx.update(0.05, cam); } } draw(0.016); } });
if (!q.has('step')) { let then = performance.now(), acc = 0; const loop = (now: number) => { const dt = Math.min(0.1, (now - then) / 1000); then = now; acc += dt; while (acc > TICK) { tick(); acc -= TICK; } draw(dt); requestAnimationFrame(loop); }; requestAnimationFrame(loop); } else draw(0.016);
