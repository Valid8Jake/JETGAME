import { Group, Quaternion, Scene, Vector3 } from 'three';
import type { App, Boom, Game, HudModel, Input, JetModel, JetState, Mode, MatchSetup, Pilot, ViewInput } from '@/contracts';
import { createPilot } from '@/ai';
import { createCameraRig } from '@/camera';
import { createCockpit } from '@/cockpit';
import { createCombat } from '@/combat';
import { newJet, resetJet, stepJet } from '@/flight';
import { createFx } from '@/fx';
import { createTrails, type Trails } from '@/fx/trails';
import { blankFoot, blankInput, blankView } from '@/input/defaults';
import { buildJet } from '@/jets';
import { createHud } from '@/ui/hud';
import { createWorld } from '@/world';
import { createBus } from './bus';
import { modes } from './content';

export const TICK = 1 / 60;

export interface Match { game: Game; mode: Mode; paused: boolean; /** `draw` false runs the match without a picture, for an online game in a hidden tab. */
  frame(dt: number, draw?: boolean): void; dispose(): void }

/** Owns one match: builds the level, runs the 60 Hz simulation, smooths and draws it. */
export function createMatch(app: App, setup: MatchSetup, stage: HTMLElement): Match {
  const def = modes.get(setup.mode);
  const world = createWorld(def.level(setup));
  const mode = def.create(setup);
  const scene: Scene = world.scene;
  const bus = createBus();
  const actors = new Group();
  scene.add(actors);
  world.thud = (p, size, colour) => fx.chunks(p, new Vector3(0, 6, 0), colour, Math.min(3, size * 0.2), 4);
  const fx = createFx(scene, app.renderer, (n) => rig.shake(n * (app.profile.settings.shake / 7)));
  const rig = createCameraRig(app.input);
  const drawn = new Map<string, { model: JetModel; prevPos: Vector3; prevQuat: Quaternion; ammo: string; gear: boolean | null; trails: Trails }>();
  const pilots = new Map<string, Pilot>();
  const view: ViewInput = blankView();
  // A solo flight decides everything itself, also while still connected to a friend.
  const pair = app.session.role !== 'solo' && setup.players.filter((p) => !p.bot).length > 1, host = !pair || app.session.role === 'host';
  let booms = 0;

  const game: Game = {
    phase: 'play', settings: app.profile.settings, sound: app.sound, shots: new Map(), rule: setup.rule, soldiers: new Map(),
    world, me: undefined as unknown as JetState, jets: new Map(), targets: new Map(), bus, time: 0, footInput: blankFoot(), isHost: host, setup, fx,
    online: pair, booms: [], timeScale: 1, goggles: app.goggles,
    rules: { boostRefill: true, brake: true, groundAssist: true, wind: new Vector3(), holdInverted: false },
    boom(b) {
      if (host) bus.emit({ t: 'boom', boom: { ...b, seq: ++booms } });
      else bus.emit({ t: 'boomAsk', boom: { ...b, seq: 0 } });
    },
    resetWorld() {
      if (game.online) return;
      world.reset(); game.booms.length = 0; booms = 0; early.clear();
    },
    addJet(o) {
      const local = o.local ?? (o.id === setup.me || (!!o.bot && game.isHost));
      const s = newJet(o.id, o.team, o.loadout, local, !!o.bot);
      game.jets.set(o.id, s);
      const model = buildJet(o.loadout.jet, o.loadout.skin);
      model.setStores?.(o.loadout.stations, s.ammo);
      actors.add(model.root);
      drawn.set(o.id, { model, prevPos: s.pos.clone(), prevQuat: s.quat.clone(), ammo: '', gear: null, trails: createTrails(scene, model.wingtips, model.root) });
      if (o.bot && local) pilots.set(o.id, createPilot(o.skill ?? app.profile.settings.difficulty));
      if (o.id === setup.me) game.me = s;
      return s;
    },
    removeJet(id) {
      const d = drawn.get(id);
      if (d) { actors.remove(d.model.root); d.trails.dispose(); }
      drawn.delete(id); pilots.delete(id); game.jets.delete(id);
    },
    model: (id) => drawn.get(id)?.model ?? null,
    respawn(id, pos, quat, speed) {
      const s = game.jets.get(id);
      if (!s) return;
      resetJet(s, pos, quat, speed);
      const d = drawn.get(id);
      if (d) { d.prevPos.copy(pos); d.prevQuat.copy(quat); d.trails.cut(); }
      s.viewPos.copy(pos); s.viewQuat.copy(quat);
      if (id === setup.me) rig.cut();
      bus.emit({ t: 'spawn', id, pos: pos.toArray(), quat: quat.toArray() });
    },
    finish(screen, params) { leaving = { screen, params }; },
  };
  let leaving: { screen: string; params?: Record<string, unknown> } | null = null;

  /** Booms can arrive early online, so hold any that skip a number. */
  const early = new Map<number, Boom>();
  const applyBoom = (boom: Boom) => {
    if (boom.seq !== game.booms.length + 1) { if (boom.seq > game.booms.length) early.set(boom.seq, boom); return; }
    game.booms.push(boom);
    const broken = world.apply(boom);
    bus.emit({ t: 'broken', boom, broken });
    const next = early.get(boom.seq + 1);
    if (next) { early.delete(next.seq); applyBoom(next); }
  };
  bus.on((e, remote) => {
    if (e.t === 'boom') applyBoom(e.boom);
    else if (e.t === 'boomAsk' && host && remote) bus.emit({ t: 'boom', boom: { ...e.boom, seq: ++booms } });
    else if (e.t === 'spawn' && remote) {
      const s = game.jets.get(e.id);
      if (s) { resetJet(s, new Vector3().fromArray(e.pos), new Quaternion().fromArray(e.quat), s.speed); }
    }
  });

  if (mode.scenery) scene.add(mode.scenery);
  mode.start(game);
  if (!game.me) throw new Error(`mode ${setup.mode} did not add a jet for ${setup.me}`);
  if (mode.scenery && !mode.scenery.parent) scene.add(mode.scenery);
  app.renderer.setLook(world.look, !!world.spec.night);
  const combat = createCombat(game);
  const cockpit = createCockpit(setup.players.find((p) => p.id === setup.me)?.loadout.jet ?? 'f22');
  scene.add(cockpit.root);
  const hud = createHud(stage);
  const detach = app.session.attach(game);
  rig.cut();

  const scratch: Input = blankInput();
  let handsOff = 0;
  const tick = () => {
    for (const [id, d] of drawn) { const s = game.jets.get(id)!; d.prevPos.copy(s.pos); d.prevQuat.copy(s.quat); }
    for (const s of game.jets.values()) {
      s.safe = Math.max(0, s.safe - TICK);
      if (!s.local) continue;
      const p = pilots.get(s.id);
      if (p) p.think(game, s, TICK, s.input);
      else if (s.id === setup.me) {
        if (mode.onFoot) { Object.assign(s.input, blankInput(), { throttle: 0 }); app.input.readFoot(game.footInput, scratchView); if (match.paused) Object.assign(game.footInput, blankFoot()); }
        else app.input.read(s.input, scratchView);
        for (const k of Object.keys(view) as (keyof ViewInput)[]) view[k] = k === 'lookBehind' || k === 'lookTarget' ? scratchView[k] : view[k] || scratchView[k];
        // With a stick controller left and right is on `roll`, see Input.stick.
        game.ride = rig.missile?.full && !match.paused && !mode.onFoot ? { x: s.input.stick ? s.input.roll : s.input.aimX, y: s.input.aimY } : null;
        // The hand that steered the missile is still pushing when it hits. The jet flies itself until the stick has been near the middle, or two seconds.
        if (game.ride) handsOff = 2;
        else if (handsOff > 0) {
          handsOff = Math.max(s.input.stick ? Math.abs(s.input.roll) : Math.abs(s.input.aimX), Math.abs(s.input.aimY)) < 0.15 || mode.onFoot ? 0 : handsOff - TICK;
          if (handsOff > 0 && s.alive) { Object.assign(scratch, blankInput()); autoFly.think(game, s, TICK, scratch); const { aimX, aimY, roll, throttle, stick } = scratch; Object.assign(s.input, { aimX, aimY, roll, throttle, stick }); }
        }
        if (!mode.onFoot && (match.paused || rig.missile?.full)) { Object.assign(scratch, blankInput()); autoFly.think(game, s, TICK, scratch); scratch.fireHeld = s.input.fireHeld; Object.assign(s.input, scratch); }
      }
      if (s.alive && !mode.fly?.(s, TICK)) stepJet(game, s, s.input, TICK);
    }
    combat.tick(TICK);
    mode.tick(TICK);
    game.time += TICK;
    app.session.tick?.(TICK);
  };
  const autoFly = createPilot('normal', true);
  const scratchView = blankView();

  const leave = () => { if (leaving) { const l = leaving; app.quit(); app.go(l.screen, l.params); } };
  let acc = 0, worn = false;
  const match: Match = {
    game, mode, paused: false,
    frame(dt, draw = true) {
      const sim = match.paused && !game.online ? 0 : Math.min(dt, 0.1) * (game.online ? 1 : game.timeScale);
      acc += sim;
      while (acc >= TICK && !leaving) { tick(); acc -= TICK; }
      if (view.pause) { view.pause = false; app.pause(!match.paused); }
      if (!draw) { leave(); return; }
      const a = acc / TICK;
      for (const [id, d] of drawn) {
        const s = game.jets.get(id)!;
        s.viewPos.lerpVectors(d.prevPos, s.pos, a);
        s.viewQuat.slerpQuaternions(d.prevQuat, s.quat, a);
        d.model.root.position.copy(s.viewPos);
        d.model.root.quaternion.copy(s.viewQuat);
        d.model.root.visible = s.alive && !(id === setup.me && rig.view === 'cockpit' && !rig.missile?.full);
        d.model.setBurn(s.alive ? (s.input.boost && s.boost > 0 ? 1 : Math.max(0, s.input.throttle) * 0.5) : 0);
        const gear = s.gear || s.onDeck;
        if (d.gear !== gear) { d.gear = gear; d.model.setGear?.(gear); }
        const ammo = s.ammo.join();
        if (ammo !== d.ammo) { d.ammo = ammo; d.model.setStores?.(s.loadout.stations, s.ammo); }
      }
      if (app.goggles.on && !worn) { rig.view = 'cockpit'; rig.cut(); }
      worn = app.goggles.on;
      if (view.recentre) app.goggles.recentre();
      rig.update(sim, game, view, app.goggles.pose);
      const placed = !!mode.eye?.(rig.camera, sim);
      if (placed) { rig.camera.updateMatrixWorld(); const own = drawn.get(setup.me); if (own) own.model.root.visible = game.me.alive; }
      const eye = rig.camera.position;
      for (const [id, d] of drawn) { const s = game.jets.get(id)!; d.trails.show(d.model.root.visible); if (sim) d.trails.update(sim, eye, s.g > 2.2 || s.speed > 300 ? 1 : 0); }
      view.view = view.recentre = view.missileCam = false;
      combat.frame(sim); mode.frame?.(sim); fx.update(sim, rig.camera); world.update(sim, rig.camera);
      cockpit.root.visible = !placed && rig.view === 'cockpit' && game.me.alive && !rig.missile?.full;
      if (cockpit.root.visible) cockpit.update(sim, game);
      const main = rig.missile?.full ? rig.missile.camera : rig.camera;
      if (!rig.hold) app.renderer.render({ scene, camera: main }, rig.missile && !rig.missile.full ? { scene, camera: rig.missile.camera } : null);
      const m: HudModel = mode.hud();
      hud.update(dt, game, m, rig, app.input);
      app.sound.update(dt, game, rig.camera);
      leave();
    },
    dispose() { detach(); mode.stop(); combat.dispose(); cockpit.dispose(); hud.dispose(); fx.dispose(); world.dispose(); },
  };
  return match;
}
