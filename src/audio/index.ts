import type { Camera } from 'three';
import type { Game, Settings, Sound } from '@/contracts';
import { createBank } from './bank';
import { Engines } from './engines';
import { ALIAS, metaOf, step } from './ids';
import { Ears, walker } from './listen';
import { listenToMenus } from './menus';
import { Mixer, type Voice } from './mixer';
import { Music } from './music/player';

/** Volume sliders play these when moved. */
const TEST: Record<string, string> = { kills: 'boom.mid', guns: 'gun.burst', engines: 'jet.boost', warnings: 'warn.sample', radio: 'radio.line', menus: 'menu.pick', music: 'win', all: 'menu.pick' };
interface Desk { mixer: Mixer; music: Music; ears: Ears; engines: Engines }

/** `offline` renders to a file instead of the speakers: used by the lab page and the checks. */
export function createSound(settings: Settings, offline?: BaseAudioContext): Sound & { desk(): Desk | null; ready(): number; baked: Promise<void>; kill(streak: number): void } {
  let ctx: BaseAudioContext | null = offline ?? null, desk: Desk | null = null, game: Game | null = null;
  let time = -1, stillFor = 0, menuAt = -1, danger = -99, ended = -99;
  const bank = createBank(() => ctx);
  const build = () => {
    if (!ctx || desk) return;
    const mixer = new Mixer(ctx, bank, settings), music = new Music(mixer, bank);
    desk = { mixer, music, ears: new Ears(mixer, music), engines: new Engines(mixer) };
  };
  if (offline) build();

  const unlock = async () => {
    if (!ctx) {
      const make = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!make) return;
      try { ctx = new make({ latencyHint: 'interactive' }); build(); sound.play('menu.wake'); }
      catch (e) { ctx = null; desk = null; console.info('No sound on this machine:', e); return; }
    }
    if (ctx instanceof AudioContext && ctx.state !== 'running' && ctx.state !== 'closed' && !document.hidden) await ctx.resume().catch(() => {});
  };

  /** Screens, the shared menu keys and the page listener may all report one press. One press makes one sound, and the most particular wins. */
  let press: { id: string; at: number; turn: number; voice: Voice | null } | null = null, walk = 0, turn = 0;
  /** Still the same press: a slow screen can take longer than 50 ms to open, but it all happens in one go. */
  const again = (now: number) => !!press && (press.turn === turn || now - press.at < 0.05);
  const plain = (id: string) => /^menu\.(pick|back|move)$/.test(id);
  const menu = (mixer: Mixer, id: string, o?: Parameters<Sound['play']>[1]) => {
    const now = mixer.now, same = again(now) ? press : null;
    if (same && (same.id === id || (plain(id) && !(same.id === 'menu.move')))) return;
    if (same && plain(same.id) && same.voice) mixer.stop(same.voice);
    if (/^(win|lose)$/.test(id) && now - ended < 12) return;
    if (press?.turn !== turn) setTimeout(() => turn++);
    press = { id, at: now, turn, voice: mixer.play(id, id === 'menu.move' ? { pitch: step(walk++ % 5), ...o } : o) };
    menuAt = now;
  };

  const sound: ReturnType<typeof createSound> = {
    desk: () => desk, ready: bank.ready, baked: bank.all, unlock,
    kill: (n) => desk?.ears.kill(n),
    play(name, o) {
      if (!desk) return;
      const { mixer, music, engines } = desk, id = ALIAS[name] ?? name;
      if (id.startsWith('music.')) return music.force(id.slice(6));
      if (id.startsWith('test.')) { const g = id.slice(5); if (mixer.now - menuAt > 0.12) { menuAt = mixer.now; mixer.play(TEST[g] ?? 'menu.pick'); } return; }
      if (/^deck\.(catapult|hook)$/.test(id) && !engines.allow(id, mixer.now)) return;
      if (name === 'music') return void mixer.play('win', { gain: 0.6 });
      if (metaOf(id)?.bus === 'menu' && !/^(ground|trial)\./.test(id)) return menu(mixer, id, o);
      if (id === 'radio.line') { mixer.duck('music', 5, 2.2, 0.08); mixer.duck('engine', 2.5, 2.2, 0.08); mixer.duck('wind', 3, 2.2, 0.08); }
      if (id === 'foot.step' && game && !o?.pos) { const s = walker(game); if (s) return desk.ears.step(game, s, o?.gain); }
      mixer.play(id, o);
      if (id === 'foot.bang') mixer.play('real.near', o);
    },
    loop(name, on, o) {
      if (!desk) return;
      if (name.startsWith('music.')) return desk.music.force(on ? name.slice(6) : 'auto');
      desk.mixer.hold(name, on, o);
    },
    duck(group, by, ms) {
      if (!desk) return;
      const { mixer } = desk, sec = ms / 1000;
      if (group === 'all') return mixer.duckBelow(['kill'], by, sec);
      const alias: Record<string, string> = { kills: 'world', engines: 'engine', warnings: 'warn', menus: 'menu' }, b = alias[group] ?? group;
      if (b in mixer.bus) mixer.duck(b as keyof typeof mixer.bus, by, sec);
    },
    update(dt: number, g: Game | null, cam: Camera) {
      if (!desk) return;
      const { mixer, music, ears, engines } = desk;
      if (g !== game) { mixer.clear(); engines.reset(); ears.attach(g); if (g) g.bus.on((e) => { if (e.t === 'end') ended = mixer.now; }); music.leave(); if (g) mixer.setSpace(g.world.map); game = g; time = -1; stillFor = 0; danger = -99; }
      mixer.settings = g?.settings ?? settings;
     
      if (g) {
        // The clock stands still on pause. The kill's 60 ms freeze is too short to count.
        stillFor = g.time === time ? stillFor + dt : 0;
        const still = stillFor > 0.25 && !g.online;
        time = g.time;
        cam.updateMatrixWorld();
        mixer.frame(cam, engines.update(dt, g, cam, still));
        ears.frame(g, dt, still);
        const foot = walker(g);
        mixer.setSpace(foot?.inside ? 'room' : g.world.map);
        if (ears.heat > danger) danger = ears.heat;
        const me = g.me;
        if (!foot && me.alive && (me.threat || me.lock.progress > 0.05)) danger = mixer.now;
        if (me.alive && !foot) for (const j of g.jets.values()) if (j.team !== me.team && j.alive && j.pos.distanceToSquared(me.pos) < 2600 ** 2) danger = mixer.now;
        const agl = me.pos.y - g.world.height(me.pos.x, me.pos.z);
        music.drive += ((me.alive ? Math.min(1, me.speed / 330) * 0.6 + Math.max(0, 1 - agl / 150) * 0.4 : 0) - music.drive) * Math.min(1, dt * 0.8);
        music.follow(foot ? 'foot' : g.setup.mode, g.setup.mode !== 'trial' && mixer.now - danger < 8);
        mixer.musicTone.frequency.setTargetAtTime(still ? 500 : 20000, mixer.now, 0.08);
      } else {
        mixer.frame(cam, 0);
        music.set('menu');
        mixer.musicTone.frequency.setTargetAtTime(20000, mixer.now, 0.2);
      }
      music.update();
    },
  };

  // Sound must never stop a match or a menu: after an error the game goes on in silence.
  if (!offline) {
    const mute = (e: unknown) => {
      console.error('Sound is off after an error:', e);
      desk = null;
      if (ctx instanceof AudioContext) void ctx.close().catch(() => {});
    };
    for (const k of ['kill', 'play', 'loop', 'duck', 'update'] as const) {
      const f = sound[k] as (...a: unknown[]) => void;
      (sound as unknown as Record<string, unknown>)[k] = (...a: unknown[]) => { try { f(...a); } catch (e) { mute(e); } };
    }
  }

  if (!offline && typeof document !== 'undefined') {
    // The first press of anything turns sound on, and any press brings it back after a call or a lock screen.
    for (const t of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(t, () => void unlock(), { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (ctx instanceof AudioContext) void (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {}); });
    listenToMenus((id, o) => { if (desk) try { menu(desk.mixer, id, o); } catch (e) { console.error(e); } }, () => !!desk && again(desk.mixer.now), () => desk?.mixer.now ?? 0, () => !!game && stillFor < 0.25);
  }
  return sound;
}
