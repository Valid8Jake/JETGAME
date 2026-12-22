/**
 * Every sound in the game. Play one with `sound.play(id, { pos })`, hold one with `sound.loop(id, on)`.
 *
 * MOST SOUNDS PLAY THEMSELVES. Do not call these, or they are heard twice:
 *  - from the event bus: guns, launches, hits, kills, flares, explosions, falling trees and buildings, spawns, win and lose
 *  - from the jet's state: engines, wind, lock growl, missile warning, too low, low boost, low hull, air brake, G strain, sonic thump, catapult, arrestor hook
 *  - from the page: every <button>, slider, switch and Escape. Change one with `data-sound="menu.tab"`, or silence it with `data-sound="none"`
 *  - on foot: rifle and pistol shots, rounds going past, other people's steps, glass, the siren and getting in and out of the helicopter
 *  - music, which follows menu, cruise, fight, bomb run and landing by itself. A mode can insist with play('music.fight'), and hand back with play('music.auto')
 *
 * CALL THESE YOURSELF (nothing else knows they happened):
 *  - time trials: trial.beep x5, trial.go, trial.gate with a pitch from step(n) so clean runs climb the scale, the rest of trial.*, medal.*
 *  - hangar: hangar.*, on foot: ground.*      - lobby: lobby.join, lobby.ready, lobby.start      - key binding: bind.*
 *  - mission radio: radio.line, once for each line of text; { gain: 0 } still ducks the music
 *  - volume sliders: test.kills, test.guns, test.engines, test.warnings, test.radio, test.menus, test.music
 */

/** Where a sound sits in the mix. Each bus belongs to one of the player's volume sliders. */
export type BusName = 'kill' | 'world' | 'guns' | 'engine' | 'others' | 'wind' | 'warn' | 'radio' | 'menu' | 'music';
export const SLIDER: Record<BusName, string> = {
  kill: 'kills', world: 'kills', guns: 'guns', engine: 'engines', others: 'engines', wind: 'engines', warn: 'warnings', radio: 'radio', menu: 'menus', music: 'music',
};
/** Order of importance, 9 first. When 32 sounds are playing, the lowest gives way. */
const RANK: Record<BusName, number> = { kill: 9, warn: 8, radio: 7, guns: 6, engine: 5, menu: 5, others: 4, world: 4, wind: 3, music: 2 };

export interface SoundMeta {
  bus: BusName; gain: number; rank: number;
  /** Takes baked. Never the same one twice running. */
  takes: number;
  /** Random pitch, plus or minus this part. */
  jitter: number;
  /** Metres at which it has lost half its level. */
  reach: number;
  /** How much is sent to the map's echo, 0..1. */
  echo: number;
  loop?: boolean;
  /** A file in real/ instead of a recipe. Silent until it has loaded. */
  file?: string;
}
const s = (bus: BusName, gain: number, takes = 1, o: Partial<SoundMeta> = {}): SoundMeta =>
  ({ bus, gain, takes, rank: RANK[bus], jitter: takes > 1 ? 0.04 : 0, reach: 150, echo: 0, ...o });
const loop = (bus: BusName, gain: number, o: Partial<SoundMeta> = {}) => s(bus, gain, 1, { loop: true, ...o });

export const SOUNDS = {
  /* The kill, played in layers by kill(). */
  'kill.tick': s('kill', 0.75), 'kill.crack': s('kill', 0.7, 5, { jitter: 0.06 }), 'kill.boom': s('kill', 1.15, 5, { jitter: 0.06, echo: 0.1 }),
  'kill.break': s('kill', 0.65, 5, { jitter: 0.06, echo: 0.15 }), 'kill.chime': s('kill', 0.42, 1, { echo: 0.2 }), 'kill.roll': s('kill', 0.4, 5, { jitter: 0.06, echo: 1 }),
  'kill.secondBang': s('kill', 0.7, 3, { reach: 500, echo: 0.6 }),

  'kill.suck': s('kill', 0.5, 3), 'kill.sub': s('kill', 0.5, 1), 'kill.debris': s('kill', 0.42, 4, { jitter: 0.06, echo: 0.4 }),

  /* The world breaking. */
  'boom.small': s('world', 0.5, 5, { reach: 90, echo: 0.2 }), 'boom.mid': s('world', 0.8, 5, { reach: 260, echo: 0.45 }), 'boom.big': s('world', 1, 4, { reach: 480, echo: 0.6 }),
  'boom.deep': s('world', 1.1, 3, { reach: 700, echo: 0.7, rank: 7 }), 'splash.small': s('world', 0.4, 4, { reach: 80 }), 'splash.big': s('world', 0.7, 4, { reach: 260, echo: 0.2 }),
  'break.tree': s('world', 0.6, 5, { reach: 110, jitter: 0.08, echo: 0.1 }), 'break.wood': s('world', 0.6, 4, { reach: 130, echo: 0.15 }), 'break.brick': s('world', 0.75, 4, { reach: 200, echo: 0.25 }),
  'break.concrete': s('world', 0.95, 4, { reach: 380, echo: 0.4 }), 'break.metal': s('world', 0.7, 4, { reach: 260, echo: 0.35 }), 'break.dirt': s('world', 0.45, 4, { reach: 140 }),
  'break.ice': s('world', 0.8, 4, { reach: 350, echo: 0.4 }), 'wave': loop('world', 0.8, { reach: 500 }),

  'break.glass': s('world', 0.6, 5, { reach: 60, jitter: 0.08, echo: 0.2 }),
  /* Layers of the big ones, played by listen.ts. */
  'boom.suck': s('world', 0.4, 2, { reach: 300 }), 'boom.debris': s('world', 0.5, 4, { reach: 170, jitter: 0.06, echo: 0.2 }), 'boom.tail': s('world', 0.6, 4, { reach: 900, jitter: 0.06, echo: 0.7 }),
  /* Made from real recordings (see CREDITS.md). Always under one of our own, so nothing is missing if a file fails to load. */
  'real.kill': s('kill', 0.6, 1, { file: 'blast', jitter: 0.08, echo: 0.2 }), 'real.blast': s('world', 0.75, 1, { file: 'blast', jitter: 0.1, reach: 480, echo: 0.4 }), 'real.near': s('world', 0.65, 1, { file: 'near', jitter: 0.12, reach: 220, echo: 0.3 }),
  'real.far': s('world', 0.8, 1, { file: 'far', jitter: 0.1, reach: 1100, echo: 0.4 }), 'real.thunder': s('world', 0.8, 1, { file: 'thunder', jitter: 0.08, reach: 1600, echo: 0.3 }), 'real.crack': s('world', 0.9, 1, { file: 'crack', jitter: 0.08, reach: 1300, echo: 0.3 }),
  'real.rocket': s('guns', 0.55, 1, { file: 'rocket', jitter: 0.08, reach: 380, echo: 0.4 }), 'real.rifle': s('guns', 0.5, 1, { file: 'rifle', jitter: 0.06, reach: 120, echo: 0.3 }),
  'dam.crack': s('world', 0.9, 2, { reach: 1200, echo: 0.6, rank: 8 }), 'dam.groan': s('world', 0.5, 2, { reach: 1000, echo: 0.4, rank: 8 }), 'dam.slabs': s('world', 1.1, 2, { reach: 1300, echo: 0.6, rank: 8 }), 'dam.flood': s('world', 1, 1, { reach: 1500, echo: 0.3, rank: 8 }),

  /* Your jet. */
  'engine.rumble': loop('engine', 0.66), 'engine.body': loop('engine', 0.66), 'engine.whine': loop('engine', 0.66), 'engine.burner': loop('engine', 0.66), 'engine.rotor': loop('engine', 0.66),
  'jet.boost': s('engine', 0.8, 4), 'jet.boostEnd': s('engine', 0.35, 3), 'jet.brake': loop('engine', 0.5), 'jet.sonic': s('engine', 1, 3, { echo: 0.5, rank: 6 }),
  'jet.cobra': s('engine', 0.7, 3), 'jet.creak': s('engine', 0.35, 5, { jitter: 0.1 }), 'jet.breath': s('engine', 0.35, 4), 'jet.spawn': s('engine', 0.45, 2), 'jet.gear': s('engine', 0.5, 2),
  'wind.air': loop('wind', 1), 'wind.ground': loop('wind', 0.8), 'jet.pass': s('others', 0.9, 5, { reach: 130, jitter: 0.08, echo: 0.2 }),

  'boost.rise': s('engine', 0.4, 2), 'boost.sub': s('engine', 0.8), 'boost.tail': s('engine', 0.55, 3, { echo: 0.5 }),
  'engine.howl': loop('engine', 0.5), 'rotor.wash': loop('wind', 0.7), 'pass.wake': s('others', 0.9, 3, { reach: 160, jitter: 0.06, echo: 0.5 }),

  /* Weapons. */
  'launch.hit': s('guns', 0.7, 3, { reach: 260, echo: 0.3 }), 'launch.tail': s('guns', 0.6, 3, { reach: 420, echo: 0.6 }),
  'missile.motor': loop('guns', 0.5), 'cruise.motor': loop('guns', 0.45), 'bomb.fall': loop('guns', 0.5),
  'gun.low': loop('guns', 0.34), 'gun.heavy': loop('guns', 0.6), 'gun.cannon': s('guns', 0.6, 5, { reach: 240, echo: 0.25 }), 'gun.tail': s('guns', 0.34, 3, { echo: 0.7 }),
  'gun.fire': loop('guns', 0.44), 'gun.burst': s('guns', 0.44), 'gun.start': s('guns', 0.4, 4), 'gun.stop': s('guns', 0.5, 4, { echo: 0.35 }), 'gun.far': loop('guns', 0.7, { reach: 220 }), 'gun.empty': s('guns', 0.4, 4), 'gun.cases': s('guns', 0.14, 4),
  'hit.tick': s('guns', 0.42, 4, { rank: 8, jitter: 0 }), 'hit.me': s('guns', 0.75, 5, { rank: 8 }), 'gun.ricochet': s('guns', 0.3, 5, { reach: 60, jitter: 0.1 }),
  'fire.heat': s('guns', 0.75, 4, { reach: 200, echo: 0.25 }), 'fire.radar': s('guns', 0.8, 4, { reach: 220, echo: 0.3 }), 'fire.long': s('guns', 0.85, 2, { reach: 260, echo: 0.35 }),
  'fire.swarm': s('guns', 0.75, 2, { reach: 180, echo: 0.2 }), 'fire.rocket': s('guns', 0.46, 5, { reach: 150, echo: 0.2 }), 'fire.tank': s('guns', 0.8, 2, { reach: 200, echo: 0.25 }),
  'fire.antirad': s('guns', 0.8, 2, { reach: 220, echo: 0.3 }), 'fire.cruise': s('guns', 0.8, 2, { reach: 220, echo: 0.3 }), 'fire.laser': s('guns', 0.75, 3, { reach: 120 }), 'fire.bunker': s('guns', 0.65, 3, { reach: 120 }),
  'fire.sam': s('guns', 0.85, 3, { reach: 450, echo: 0.5 }), 'missile.pass': s('guns', 0.7, 4, { reach: 90, rank: 8 }), 'flare': s('guns', 0.6, 4, { reach: 110 }), 'lase': loop('warn', 0.18), 'weapon.swap': s('guns', 0.32, 3),

  /* On foot. src/foot plays these; a rifle or pistol shot plays itself. */
  'fire.rifle': s('guns', 0.6, 5, { reach: 70, echo: 0.3, rank: 7 }), 'fire.pistol': s('guns', 0.55, 5, { reach: 60, echo: 0.28, rank: 7 }), 'fire.grenade': s('guns', 0.4, 3, { reach: 20 }), 'fire.charge': s('guns', 0.5, 2, { reach: 25 }),
  'foot.out': s('guns', 0.4, 3), 'foot.in': s('guns', 0.45, 3), 'foot.bolt': s('guns', 0.45, 3), 'foot.empty': s('guns', 0.4, 3), 'foot.draw': s('guns', 0.36, 3), 'foot.windup': s('guns', 0.3, 2),
  'foot.bounce': s('guns', 0.45, 4, { reach: 18, echo: 0.2 }), 'foot.beep': s('guns', 0.35, 1, { reach: 25, rank: 8 }), 'foot.bang': s('world', 1.1, 4, { reach: 110, echo: 0.6, rank: 8 }),
  'foot.hurt': s('guns', 0.6, 4, { rank: 8 }), 'foot.down': s('guns', 0.8, 2, { rank: 9 }), 'foot.up': s('guns', 0.5, 2, { rank: 7 }), 'foot.snap': s('guns', 0.5, 5, { reach: 30, jitter: 0.1 }),
  'foot.step': s('guns', 0.22, 5, { reach: 9, jitter: 0.07, echo: 0.12, rank: 4 }), 'foot.step.sand': s('guns', 0.22, 5, { reach: 8, jitter: 0.07, rank: 4 }), 'foot.step.snow': s('guns', 0.24, 5, { reach: 8, jitter: 0.07, rank: 4 }),
  'raid.alarm': s('world', 0.15, 1, { reach: 300, echo: 0.5, rank: 7 }), 'raid.file': s('guns', 0.4), 'raid.board': s('guns', 0.6, 2, { reach: 25 }),

  /* Cockpit. */
  'warn.lock': loop('warn', 0.3), 'warn.locked': loop('warn', 0.22), 'warn.sample': s('warn', 0.3), 'warn.missile': s('warn', 0.36), 'warn.low': s('warn', 0.32), 'warn.boost': s('warn', 0.3), 'warn.hull': s('warn', 0.36), 'warn.seen': s('warn', 0.34),

  /* On the ground and on deck. */
  'ground.boot.concrete': s('menu', 0.5, 5), 'ground.boot.snow': s('menu', 0.5, 5), 'ground.boot.steel': s('menu', 0.5, 5), 'ground.switch': s('menu', 0.45, 5), 'ground.arm': s('menu', 0.55, 4),
  'deck.wind': loop('wind', 0.5), 'deck.catapult': s('world', 1, 2, { reach: 300, rank: 8 }), 'deck.hook': s('world', 0.95, 2, { reach: 300, rank: 8 }), 'deck.bolter': s('world', 0.6, 2, { rank: 7 }), 'deck.net': s('world', 0.9, 1, { rank: 8 }),

  /* Radio. No voices: a squelch and a hiss under the words on screen. */
  'radio.line': s('radio', 0.4, 4), 'radio.click': s('radio', 0.4, 3),

  /* Time trials. */
  'trial.beep': s('menu', 0.6, 1, { rank: 8 }), 'trial.go': s('menu', 0.95, 1, { rank: 8 }), 'trial.gate': s('menu', 0.62, 1, { rank: 8, echo: 0.12 }), 'trial.miss': s('menu', 0.7, 2, { rank: 8 }), 'trial.lap': s('menu', 0.7, 1, { rank: 8 }),
  'trial.false': s('menu', 0.65, 1, { rank: 8 }), 'trial.finish': s('menu', 0.85, 1, { rank: 9 }), 'trial.fail': s('menu', 0.7, 1, { rank: 9 }), 'trial.restart': s('menu', 0.5, 2, { rank: 8 }), 'trial.gust': s('wind', 0.8, 4), 'trial.alarm': s('warn', 0.36), 'trial.avalanche': loop('world', 1),
  'trial.ahead': s('menu', 0.45, 1, { rank: 8 }), 'trial.behind': s('menu', 0.45, 1, { rank: 8 }),

  /* Menus. */
  'menu.move': s('menu', 0.3, 5, { jitter: 0 }), 'menu.pick': s('menu', 0.6, 4, { jitter: 0.02 }), 'menu.back': s('menu', 0.55, 4, { jitter: 0.02 }), 'menu.denied': s('menu', 0.5, 2), 'menu.tab': s('menu', 0.45, 4), 'menu.slide': s('menu', 0.35, 3, { jitter: 0 }),
  'menu.on': s('menu', 0.5, 3), 'menu.off': s('menu', 0.5, 3), 'menu.wake': s('menu', 0.9), 'menu.pause': s('menu', 0.5), 'menu.resume': s('menu', 0.5),
  'hangar.jet': s('menu', 0.8, 3), 'hangar.skin': s('menu', 0.45, 3), 'hangar.weapon': s('menu', 0.6, 4), 'hangar.locked': s('menu', 0.5, 2),
  'bind.done': s('menu', 0.55, 2), 'bind.clash': s('menu', 0.5, 2), 'bind.swapped': s('menu', 0.55, 2),
  'lobby.join': s('menu', 0.6), 'lobby.ready': s('menu', 0.65), 'lobby.start': s('menu', 1),
  'medal.bronze': s('menu', 0.6), 'medal.silver': s('menu', 0.66), 'medal.gold': s('menu', 0.74), 'medal.purple': s('menu', 0.82), 'unlock': s('menu', 0.8), 'win': s('menu', 0.85, 1, { rank: 9 }), 'lose': s('menu', 0.65, 1, { rank: 9 }),
} satisfies Record<string, SoundMeta>;
export type KnownSound = keyof typeof SOUNDS;
export const metaOf = (id: string): SoundMeta | undefined => (SOUNDS as Record<string, SoundMeta>)[id];

/** Short names other modules may reach for. */
export const ALIAS: Record<string, KnownSound> = {
  'ui-move': 'menu.move', 'ui-pick': 'menu.pick', 'ui-no': 'menu.denied', 'ui-back': 'menu.back', 'ui-tab': 'menu.tab', 'ui-tick': 'menu.slide', 'ui-on': 'menu.on', 'ui-off': 'menu.off', 'ui-bound': 'bind.done', 'ui-clash': 'bind.clash', 'ui-swapped': 'bind.swapped', 'ui-win': 'win', 'ui-lose': 'lose',
  explosion: 'boom.mid', gun: 'gun.burst', boost: 'jet.boost', lock: 'warn.sample', music: 'win', 'weapon-hang': 'hangar.weapon', 'jet-land': 'hangar.jet',
  move: 'menu.move', hover: 'menu.move', pick: 'menu.pick', click: 'menu.pick', select: 'menu.pick', back: 'menu.back', denied: 'menu.denied', tab: 'menu.tab', slider: 'menu.slide', on: 'menu.on', off: 'menu.off',
  beep: 'trial.beep', go: 'trial.go', gate: 'trial.gate', miss: 'trial.miss', lap: 'trial.lap', ahead: 'trial.ahead', behind: 'trial.behind', catapult: 'deck.catapult', hook: 'deck.hook', net: 'deck.net', radio: 'radio.line',
  boot: 'ground.boot.concrete', step: 'ground.boot.concrete', skin: 'hangar.skin', weapon: 'hangar.weapon', join: 'lobby.join', ready: 'lobby.ready', start: 'lobby.start',
};
/** Every loose sound in tune with the music: D minor pentatonic, in semitones above D. */
export const SCALE = [0, 3, 5, 7, 10];
export const step = (n: number) => 2 ** ((SCALE[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5)) / 12);
