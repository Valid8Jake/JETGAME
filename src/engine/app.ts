import { PerspectiveCamera } from 'three';
import type { App, MatchSetup, MapId } from '@/contracts';
import { createSound } from '@/audio';
import { createGoggles } from '@/goggles';
import { createInput } from '@/input';
import { createSession } from '@/net';
import { createRenderer } from '@/render';
import { h } from '@/ui/kit';
import { screens } from './content';
import { createMatch, type Match } from './match';
import { loadProfile, saveProfile } from './profile';
import { createUpdates } from './update';

export const STAGE_W = 1440, STAGE_H = 810;

/** Said on the menu, so a screenshot is enough to find the fault. */
const why = (e: unknown) => String((e as Error)?.message ?? e).slice(0, 110);

export function createApp(canvas: HTMLCanvasElement, stage: HTMLElement): App & { freeFlight(map: string): MatchSetup } {
  const profile = loadProfile();
  let match: Match | null = null, last: MatchSetup | null = null, overlay: HTMLElement | null = null;
  let cleanup: void | (() => void), current: HTMLElement | null = null;
  const trail: { id: string; params: Record<string, unknown> }[] = [];
  const menuCam = new PerspectiveCamera(), updates = createUpdates(() => app.session.role !== 'solo');

  const close = () => { cleanup?.(); cleanup = undefined; current?.remove(); current = null; };
  const open = (id: string, params: Record<string, unknown>) => {
    close();
    const root = h('div'); root.className = 'screen'; root.dataset.screen = id;
    stage.append(root);
    current = root;
    try { cleanup = screens.get(id).mount(root, app, params); updates.opened(id, root); }
    catch (e) { console.error(e); if (id !== 'main') { trail.length = 0; app.go('main', { message: 'That screen would not open. Back at the menu.' }); } }
  };

  const app: App & { freeFlight(map: string): MatchSetup } = {
    profile, session: createSession(), sound: createSound(profile.settings), input: createInput(canvas, profile.settings), renderer: createRenderer(canvas),
    goggles: undefined as unknown as App['goggles'],
    get game() { return match?.game ?? null; },
    go(id, params = {}) { if (id === 'main') trail.length = 0; trail.push({ id, params }); open(id, params); },
    back() {
      // Settings opened from pause returns to the paused match.
      if (trail.length > 1) { trail.pop(); const t = trail[trail.length - 1]; open(t.id, t.params); }
      else if (match) { trail.length = 0; close(); if (match.paused) openPause(); }
      else app.go('main');
    },
    async play(setup) {
      app.quit(); close(); trail.length = 0; last = structuredClone(setup);
      try { match = createMatch(app, setup, stage); app.input.capture(true); }
      catch (e) { console.error(e); match = null; for (const x of stage.querySelectorAll('[data-hud]')) x.remove(); app.go('main', { message: `That level would not start. ${why(e)}` }); }
    },
    pause(on) {
      if (!match) return;
      match.paused = on;
      app.input.capture(!on);
      if (on) openPause(); else { close(); trail.length = 0; overlay?.remove(); overlay = null; }
    },
    restart() {
      if (!last) return;
      // The friend has gone home since: a bot flies their jet. Mine carries what is picked now, so a new loadout counts at once.
      // So does the friend's: their machine sends every change.
      const me = last.me, solo = app.session.role === 'solo', mate = app.session.mate;
      last.players = last.players.map((p) => (p.id === me ? { ...p, loadout: { ...profile.loadout, callsign: p.loadout.callsign } } : solo ? { ...p, bot: true } : p.id === mate?.id ? { ...p, loadout: { ...mate.loadout, callsign: p.loadout.callsign } } : p));
      void app.play(last);
    },
    quit() { match?.dispose(); match = null; app.input.capture(false); },
    save() {
      saveProfile(profile);
      if (app.session.state === 'connected' && !match) app.session.setReady(profile.loadout, false);
      app.renderer.apply(profile.settings); app.input.apply(profile.settings);
    },
    freeFlight: (map) => ({ mode: 'free', map: map as MapId, seed: 7, me: 'p1', players: [{ id: 'p1', team: 'blue', loadout: profile.loadout, bot: false }] }),
  };
  app.goggles = createGoggles(app);
  app.session.onStray?.((setup) => void app.play(setup));
  const openPause = () => { trail.length = 0; app.go('pause'); };

  const fit = () => {
    const k = Math.min(innerWidth / STAGE_W, innerHeight / STAGE_H), on = app.goggles.on, w = on ? STAGE_W * k : innerWidth, ht = on ? STAGE_H * k : innerHeight;
    stage.style.transform = `translate(${(innerWidth - STAGE_W * k) / 2}px, ${(innerHeight - STAGE_H * k) / 2}px) scale(${k})`;
    // The goggles picture is always 16:9, centred in the screen.
    Object.assign(canvas.style, on ? { left: `${(innerWidth - w) / 2}px`, top: `${(innerHeight - ht) / 2}px`, width: `${w}px`, height: `${ht}px` } : { left: '', top: '', width: '', height: '' });
    app.renderer.resize(w, ht);
  };
  addEventListener('resize', fit);
  document.addEventListener('visibilitychange', () => { if (document.hidden && match && !match.game.online && !match.paused) app.pause(true); });
  app.renderer.apply(profile.settings);
  fit();

  let then = performance.now(), worn = false;
  const step = (now: number, draw = true) => {
    const dt = Math.min(0.25, (now - then) / 1000);
    then = now;
    if (app.goggles.on !== worn) {
      worn = app.goggles.on;
      app.renderer.setGoggles(worn);
      // Style rule: the HUD keeps to the middle 80%, because the edges are hard to see in the goggles.
      stage.toggleAttribute('data-goggles', worn);
      fit();
    }
    try { if (match) match.frame(dt, draw); else app.sound.update(dt, null, menuCam); }
    catch (e) { console.error(e); if (match) { try { app.quit(); } catch { match = null; } app.go('main', { message: `The match stopped. ${why(e)}` }); } }
  };
  /** Tests step the clock by hand: window.__step(ms). */
  if (new URLSearchParams(location.search).has('step')) {
    let t = then;
    (window as unknown as { __step: (ms: number) => void }).__step = (ms) => step((t += ms));
  } else {
    const loop = (now: number) => { requestAnimationFrame(loop); step(now); };
    requestAnimationFrame(loop);
    // Browsers stop drawing in a hidden tab. An online match has to go on for the friend, so a worker keeps the clock.
    try {
      const clock = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 40)'], { type: 'text/javascript' })));
      clock.onmessage = () => { if (document.hidden && match?.game.online) step(performance.now(), false); };
    } catch { /* no workers here: a hidden online match waits */ }
  }
  return app;
}
